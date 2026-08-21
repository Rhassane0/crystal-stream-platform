import {
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import Redis from 'ioredis';

export interface PlayerSession {
  accountId: string;
  deviceId: string;
  subscriptionId: string;
  expiresAt: Date;
}

export interface ValidatedPlayerSession extends PlayerSession {
  expiresInSeconds: number;
}

interface MemorySession extends PlayerSession {
  state: 'active' | 'revoked';
  idleExpiresAt: number;
}

interface MemoryRateLimit {
  count: number;
  expiresAt: number;
}

export interface PlayerSessionStoreStatus {
  backend: 'redis' | 'memory';
  configured: boolean;
  counters: Record<string, number>;
}

const ACTIVATE_SCRIPT = `
local previous = redis.call('GET', KEYS[1])
if previous and previous ~= ARGV[1] then
  redis.call('HSET', ARGV[2] .. previous, 'state', 'revoked', 'revokeReason', 'session_rotated')
  redis.call('EXPIRE', ARGV[2] .. previous, 60)
  redis.call('SREM', ARGV[8], previous)
end
redis.call('HSET', KEYS[2],
  'accountId', ARGV[3],
  'deviceId', ARGV[4],
  'subscriptionId', ARGV[5],
  'hardExpiresAt', ARGV[6],
  'state', 'active')
redis.call('EXPIRE', KEYS[2], ARGV[7])
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[7])
redis.call('SADD', ARGV[8], ARGV[1])
local accountTtl = redis.call('TTL', ARGV[8])
if accountTtl < tonumber(ARGV[7]) then redis.call('EXPIRE', ARGV[8], ARGV[7]) end
return previous
`;

const VALIDATE_SCRIPT = `
local values = redis.call('HMGET', KEYS[1], 'accountId', 'deviceId', 'subscriptionId', 'hardExpiresAt', 'state')
if not values[1] then return {0, 'missing'} end
if values[5] ~= 'active' then return {0, 'revoked'} end
local active = redis.call('GET', ARGV[1] .. values[1] .. ':device:' .. values[2] .. ':active')
if active ~= ARGV[2] then return {0, 'replaced'} end
local remaining = math.floor((tonumber(values[4]) - tonumber(ARGV[3])) / 1000)
if remaining <= 0 then
  redis.call('HSET', KEYS[1], 'state', 'revoked', 'revokeReason', 'expired')
  redis.call('DEL', ARGV[1] .. values[1] .. ':device:' .. values[2] .. ':active')
  redis.call('SREM', ARGV[1] .. values[1] .. ':tokens', ARGV[2])
  return {0, 'expired'}
end
local ttl = math.min(remaining, tonumber(ARGV[4]))
redis.call('EXPIRE', KEYS[1], ttl)
redis.call('EXPIRE', ARGV[1] .. values[1] .. ':device:' .. values[2] .. ':active', ttl)
return {1, values[1], values[2], values[3], values[4], ttl}
`;

const REVOKE_SCRIPT = `
local active = redis.call('GET', KEYS[1])
if active then
  redis.call('HSET', ARGV[1] .. active, 'state', 'revoked', 'revokeReason', ARGV[2])
  redis.call('EXPIRE', ARGV[1] .. active, 60)
  redis.call('SREM', KEYS[2], active)
  redis.call('DEL', KEYS[1])
end
return active
`;

const REVOKE_ACCOUNT_SCRIPT = `
local tokens = redis.call('SMEMBERS', KEYS[1])
for _, token in ipairs(tokens) do
  local sessionKey = ARGV[1] .. token
  local deviceId = redis.call('HGET', sessionKey, 'deviceId')
  redis.call('HSET', sessionKey, 'state', 'revoked', 'revokeReason', ARGV[2])
  redis.call('EXPIRE', sessionKey, 60)
  if deviceId then
    redis.call('DEL', ARGV[3] .. ':device:' .. deviceId .. ':active')
  end
end
redis.call('DEL', KEYS[1])
return #tokens
`;

const RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count
`;

@Injectable()
export class PlayerSessionStore implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly ttlSeconds: number;
  private readonly memorySessions = new Map<string, MemorySession>();
  private readonly memoryActiveByDevice = new Map<string, string>();
  private readonly memoryTokensByAccount = new Map<string, Set<string>>();
  private readonly memoryRateLimits = new Map<string, MemoryRateLimit>();
  private readonly counters = new Map<string, number>();
  private readonly sessionPrefix = 'player:session:';
  private readonly accountPrefix = 'player:account:';

  constructor(config: ConfigService) {
    this.ttlSeconds = config.get<number>('PLAYER_SESSION_TTL_SECONDS') ?? 120;
    const redisUrl = config.get<string>('REDIS_URL');
    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        enableOfflineQueue: false,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      this.redis.on('error', () => undefined);
    }
  }

  async activate(rawToken: string, session: PlayerSession): Promise<void> {
    const tokenHash = this.hash(rawToken);
    const ttl = this.effectiveTtl(session.expiresAt);
    if (ttl <= 0) throw new UnauthorizedPlayerSessionError('expired');

    if (!this.redis) {
      this.activateInMemory(tokenHash, session, ttl);
      this.increment('activations');
      return;
    }

    await this.withRedis(() =>
      this.redis!.eval(
        ACTIVATE_SCRIPT,
        2,
        this.deviceKey(session.accountId, session.deviceId),
        this.sessionKey(tokenHash),
        tokenHash,
        this.sessionPrefix,
        session.accountId,
        session.deviceId,
        session.subscriptionId,
        session.expiresAt.getTime().toString(),
        ttl.toString(),
        this.accountTokensKey(session.accountId),
      ),
    );
    this.increment('activations');
  }

  async validateAndRefresh(rawToken: string): Promise<ValidatedPlayerSession> {
    const tokenHash = this.hash(rawToken);
    if (!this.redis) {
      const result = this.validateInMemory(tokenHash);
      this.increment('validations');
      return result;
    }

    const result = await this.withRedis(() =>
      this.redis!.eval(
        VALIDATE_SCRIPT,
        1,
        this.sessionKey(tokenHash),
        this.accountPrefix,
        tokenHash,
        Date.now().toString(),
        this.ttlSeconds.toString(),
      ),
    );
    const values = result as Array<number | string>;
    if (Number(values[0]) !== 1) {
      this.increment(`rejections.${String(values[1] ?? 'invalid')}`);
      throw new UnauthorizedPlayerSessionError(String(values[1] ?? 'invalid'));
    }
    this.increment('validations');
    return {
      accountId: String(values[1]),
      deviceId: String(values[2]),
      subscriptionId: String(values[3]),
      expiresAt: new Date(Number(values[4])),
      expiresInSeconds: Number(values[5]),
    };
  }

  async revokeAccount(
    accountId: string,
    reason = 'device_replaced',
  ): Promise<void> {
    if (!this.redis) {
      const tokens = this.memoryTokensByAccount.get(accountId);
      if (tokens) {
        for (const token of tokens) {
          const session = this.memorySessions.get(token);
          if (session) {
            session.state = 'revoked';
            this.memoryActiveByDevice.delete(
              this.memoryDeviceKey(accountId, session.deviceId),
            );
          }
        }
        this.memoryTokensByAccount.delete(accountId);
      }
      this.increment('revocations');
      return;
    }
    await this.withRedis(() =>
      this.redis!.eval(
        REVOKE_ACCOUNT_SCRIPT,
        1,
        this.accountTokensKey(accountId),
        this.sessionPrefix,
        reason,
        this.accountPrefix + accountId,
      ),
    );
    this.increment('revocations');
  }

  async revokeDevice(
    accountId: string,
    deviceId: string,
    reason = 'device_replaced',
  ): Promise<void> {
    if (!this.redis) {
      const deviceKey = this.memoryDeviceKey(accountId, deviceId);
      const active = this.memoryActiveByDevice.get(deviceKey);
      if (active) {
        const session = this.memorySessions.get(active);
        if (session) session.state = 'revoked';
        this.memoryActiveByDevice.delete(deviceKey);
        const tokens = this.memoryTokensByAccount.get(accountId);
        tokens?.delete(active);
        if (tokens?.size === 0) this.memoryTokensByAccount.delete(accountId);
      }
      this.increment('revocations');
      return;
    }
    await this.withRedis(() =>
      this.redis!.eval(
        REVOKE_SCRIPT,
        2,
        this.deviceKey(accountId, deviceId),
        this.accountTokensKey(accountId),
        this.sessionPrefix,
        reason,
      ),
    );
    this.increment('revocations');
  }

  async consumeRateLimit(
    scope: string,
    subject: string,
    limit: number,
    windowSeconds: number,
  ): Promise<boolean> {
    const key = this.rateLimitKey(scope, subject);
    if (!this.redis) {
      const now = Date.now();
      const current = this.memoryRateLimits.get(key);
      if (!current || current.expiresAt <= now) {
        this.memoryRateLimits.set(key, {
          count: 1,
          expiresAt: now + windowSeconds * 1000,
        });
        return true;
      }
      current.count += 1;
      const allowed = current.count <= limit;
      if (!allowed) this.increment('rateLimitRejections');
      return allowed;
    }
    const count = await this.withRedis(() =>
      this.redis!.eval(RATE_LIMIT_SCRIPT, 1, key, windowSeconds.toString()),
    );
    const allowed = Number(count) <= limit;
    if (!allowed) this.increment('rateLimitRejections');
    return allowed;
  }

  async getStatus(): Promise<PlayerSessionStoreStatus> {
    if (!this.redis) {
      return {
        backend: 'memory',
        configured: false,
        counters: Object.fromEntries(this.counters),
      };
    }
    await this.withRedis(() => this.redis!.ping());
    return {
      backend: 'redis',
      configured: true,
      counters: Object.fromEntries(this.counters),
    };
  }

  async getPrometheusMetrics(): Promise<string> {
    const status = await this.getStatus();
    const lines = [
      '# HELP player_session_store_up Whether the player session store is reachable.',
      '# TYPE player_session_store_up gauge',
      'player_session_store_up 1',
      '# HELP player_session_store_backend Backend selected for player sessions (1 means selected).',
      '# TYPE player_session_store_backend gauge',
      `player_session_store_backend{backend="${status.backend}"} 1`,
      '# HELP player_session_ttl_seconds Configured idle TTL for player sessions.',
      '# TYPE player_session_ttl_seconds gauge',
      `player_session_ttl_seconds ${this.ttlSeconds}`,
    ];
    for (const [counter, value] of Object.entries(status.counters)) {
      lines.push(
        `# TYPE player_session_${counter.replaceAll(/([A-Z])/g, '_$1').toLowerCase()} counter`,
        `player_session_${counter.replaceAll(/([A-Z])/g, '_$1').toLowerCase()} ${value}`,
      );
    }
    if (status.backend === 'memory') {
      lines.push(
        '# HELP player_session_memory_active_sessions Active sessions in the local fallback.',
        '# TYPE player_session_memory_active_sessions gauge',
        `player_session_memory_active_sessions ${this.memoryActiveByDevice.size}`,
      );
    }
    return `${lines.join('\n')}\n`;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') await this.redis.quit();
    else this.redis?.disconnect();
  }

  private activateInMemory(
    tokenHash: string,
    session: PlayerSession,
    ttl: number,
  ) {
    const deviceKey = this.memoryDeviceKey(session.accountId, session.deviceId);
    const previous = this.memoryActiveByDevice.get(deviceKey);
    if (previous) {
      const oldSession = this.memorySessions.get(previous);
      if (oldSession) oldSession.state = 'revoked';
      this.memoryTokensByAccount.get(session.accountId)?.delete(previous);
    }
    this.memorySessions.set(tokenHash, {
      ...session,
      state: 'active',
      idleExpiresAt: Date.now() + ttl * 1000,
    });
    this.memoryActiveByDevice.set(deviceKey, tokenHash);
    const accountTokens =
      this.memoryTokensByAccount.get(session.accountId) ?? new Set<string>();
    accountTokens.add(tokenHash);
    this.memoryTokensByAccount.set(session.accountId, accountTokens);
  }

  private validateInMemory(tokenHash: string): ValidatedPlayerSession {
    const session = this.memorySessions.get(tokenHash);
    if (!session || session.state !== 'active') {
      throw new UnauthorizedPlayerSessionError('revoked');
    }
    const deviceKey = this.memoryDeviceKey(session.accountId, session.deviceId);
    if (this.memoryActiveByDevice.get(deviceKey) !== tokenHash) {
      throw new UnauthorizedPlayerSessionError('replaced');
    }
    const ttl = this.effectiveTtl(session.expiresAt);
    if (ttl <= 0 || session.idleExpiresAt <= Date.now()) {
      this.memoryActiveByDevice.delete(deviceKey);
      const accountTokens = this.memoryTokensByAccount.get(session.accountId);
      accountTokens?.delete(tokenHash);
      if (accountTokens?.size === 0) {
        this.memoryTokensByAccount.delete(session.accountId);
      }
      throw new UnauthorizedPlayerSessionError('expired');
    }
    session.idleExpiresAt = Date.now() + ttl * 1000;
    return { ...session, expiresInSeconds: ttl };
  }

  private async withRedis<T>(operation: () => Promise<T>): Promise<T> {
    try {
      if (this.redis!.status === 'wait') await this.redis!.connect();
      return await operation();
    } catch {
      throw new ServiceUnavailableException(
        'Player session store is unavailable',
      );
    }
  }

  private effectiveTtl(expiresAt: Date): number {
    return Math.min(
      this.ttlSeconds,
      Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    );
  }

  private hash(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private sessionKey(tokenHash: string): string {
    return `${this.sessionPrefix}${tokenHash}`;
  }

  private deviceKey(accountId: string, deviceId: string): string {
    return `${this.accountPrefix}${accountId}:device:${deviceId}:active`;
  }

  private accountTokensKey(accountId: string): string {
    return `${this.accountPrefix}${accountId}:tokens`;
  }

  private memoryDeviceKey(accountId: string, deviceId: string): string {
    return `${accountId}:${deviceId}`;
  }

  private rateLimitKey(scope: string, subject: string): string {
    const subjectHash = createHash('sha256')
      .update(scope)
      .update('\0')
      .update(subject)
      .digest('hex');
    return `player:rate:${scope}:${subjectHash}`;
  }

  private increment(counter: string): void {
    this.counters.set(counter, (this.counters.get(counter) ?? 0) + 1);
  }
}

export class UnauthorizedPlayerSessionError extends Error {}

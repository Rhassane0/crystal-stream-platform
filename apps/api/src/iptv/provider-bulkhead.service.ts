import {
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import Redis from 'ioredis';

interface ProviderGate {
  active: number;
  waiting: Array<() => void>;
}

@Injectable()
export class ProviderBulkheadService implements OnModuleDestroy {
  private readonly gates = new Map<string, ProviderGate>();
  private readonly maxConcurrent: number;
  private readonly maxWaiting: number;
  private readonly waitTimeoutMs: number;
  private readonly leaseMs: number;
  private readonly redis?: Redis;

  constructor(config: ConfigService) {
    this.maxConcurrent =
      config.get<number>('IPTV_PROVIDER_MAX_CONCURRENT') ?? 2;
    this.maxWaiting = config.get<number>('IPTV_PROVIDER_MAX_WAITING') ?? 20;
    this.waitTimeoutMs =
      config.get<number>('IPTV_PROVIDER_WAIT_TIMEOUT_MS') ?? 30_000;
    this.leaseMs = config.get<number>('IPTV_PROVIDER_LEASE_MS') ?? 300_000;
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

  async run<T>(providerUrl: string, operation: () => Promise<T>): Promise<T> {
    const key = new URL(providerUrl).hostname.toLocaleLowerCase('en-US');
    const gate = this.gates.get(key) ?? { active: 0, waiting: [] };
    this.gates.set(key, gate);

    if (gate.active >= this.maxConcurrent) {
      if (gate.waiting.length >= this.maxWaiting) {
        throw new ServiceUnavailableException(
          'IPTV provider is busy; retry later',
        );
      }
      await new Promise<void>((resolve) => gate.waiting.push(resolve));
    } else {
      gate.active += 1;
    }
    let leaseToken: string | undefined;
    try {
      leaseToken = await this.acquireDistributed(key);
      return await operation();
    } finally {
      await this.releaseDistributed(key, leaseToken);
      const next = gate.waiting.shift();
      if (next) next();
      else gate.active -= 1;
      if (gate.active === 0 && gate.waiting.length === 0)
        this.gates.delete(key);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') await this.redis.quit();
    else this.redis?.disconnect();
  }

  private async acquireDistributed(host: string): Promise<string | undefined> {
    if (!this.redis) return undefined;
    const key = this.redisKey(host);
    const token = randomUUID();
    const deadline = Date.now() + this.waitTimeoutMs;
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      while (Date.now() < deadline) {
        const now = Date.now();
        const acquired = await this.redis.eval(
          "redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]); " +
            "if redis.call('ZCARD',KEYS[1]) < tonumber(ARGV[2]) then " +
            "redis.call('ZADD',KEYS[1],ARGV[3],ARGV[4]); redis.call('PEXPIRE',KEYS[1],ARGV[5]); return 1 end; return 0",
          1,
          key,
          now,
          this.maxConcurrent,
          now + this.leaseMs,
          token,
          this.leaseMs,
        );
        if (Number(acquired) === 1) return token;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new ServiceUnavailableException(
        'IPTV provider concurrency limit reached; retry later',
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'Provider coordination is temporarily unavailable',
      );
    }
  }

  private async releaseDistributed(
    host: string,
    token: string | undefined,
  ): Promise<void> {
    if (!this.redis || !token) return;
    try {
      await this.redis.zrem(this.redisKey(host), token);
    } catch {
      // The bounded lease expires automatically if explicit release fails.
    }
  }

  private redisKey(host: string): string {
    const hostHash = createHash('sha256').update(host).digest('hex');
    return `catalog:provider-bulkhead:v1:${hostHash}`;
  }
}

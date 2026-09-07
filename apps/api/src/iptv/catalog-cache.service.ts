import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { CatalogSnapshot } from './domain/catalog';

interface CachedCatalog {
  provider: CatalogSnapshot['provider'];
  fetchedAt: string;
  categories: CatalogSnapshot['categories'];
  items: CatalogSnapshot['items'];
}

interface CachedCatalogPage extends CachedCatalog {
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

@Injectable()
export class CatalogCacheService implements OnModuleDestroy {
  private static readonly FRESH_TTL_SECONDS = 300;
  private static readonly STALE_TTL_SECONDS = 1_800;
  private readonly redis?: Redis;
  private readonly memory = new Map<
    string,
    { value: unknown; expiresAt: number }
  >();
  private readonly memoryLocks = new Set<string>();
  private readonly health = new Map<
    string,
    { successAt?: string; failureAt?: string; failures: number }
  >();

  constructor(config: ConfigService) {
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

  async getFresh(subscriptionId: string): Promise<CatalogSnapshot | null> {
    const cached = await this.read<CachedCatalog>(
      this.key(subscriptionId, 'fresh'),
    );
    return cached ? this.toSnapshot(cached) : null;
  }

  async getStale(subscriptionId: string): Promise<CatalogSnapshot | null> {
    const cached = await this.read<CachedCatalog>(
      this.key(subscriptionId, 'stale'),
    );
    return cached ? { ...this.toSnapshot(cached), stale: true } : null;
  }

  async set(subscriptionId: string, snapshot: CatalogSnapshot): Promise<void> {
    const value: CachedCatalog = {
      provider: snapshot.provider,
      fetchedAt: snapshot.fetchedAt.toISOString(),
      categories: snapshot.categories,
      items: snapshot.items,
    };
    await Promise.all([
      this.write(
        this.key(subscriptionId, 'fresh'),
        value,
        CatalogCacheService.FRESH_TTL_SECONDS,
      ),
      this.write(
        this.key(subscriptionId, 'stale'),
        value,
        CatalogCacheService.STALE_TTL_SECONDS,
      ),
    ]);
  }

  async getPage(
    subscriptionId: string,
    kind: string,
    categoryId: string,
    offset: number,
    limit: number,
  ): Promise<CatalogSnapshot | null> {
    const cached = await this.read<CachedCatalogPage>(
      this.pageKey(subscriptionId, kind, categoryId, offset, limit),
    );
    return cached ? this.toSnapshot(cached) : null;
  }

  async setPage(
    subscriptionId: string,
    kind: string,
    categoryId: string,
    snapshot: CatalogSnapshot,
  ): Promise<void> {
    await this.write(
      this.pageKey(
        subscriptionId,
        kind,
        categoryId,
        snapshot.offset ?? 0,
        snapshot.limit ?? snapshot.items.length,
      ),
      {
        provider: snapshot.provider,
        fetchedAt: snapshot.fetchedAt.toISOString(),
        categories: snapshot.categories,
        items: snapshot.items,
        offset: snapshot.offset ?? 0,
        limit: snapshot.limit ?? snapshot.items.length,
        total: snapshot.total ?? snapshot.items.length,
        hasMore: snapshot.hasMore ?? false,
      } satisfies CachedCatalogPage,
      1_800,
    );
  }

  async withRefreshLock<T>(
    subscriptionId: string,
    operation: () => Promise<T>,
  ): Promise<T | null> {
    const lockKey = this.key(subscriptionId, 'lock');
    const token = randomUUID();
    let acquired = false;
    if (!this.redis) {
      if (this.memoryLocks.has(lockKey)) return null;
      this.memoryLocks.add(lockKey);
      acquired = true;
    } else {
      try {
        if (this.redis.status === 'wait') await this.redis.connect();
        acquired =
          (await this.redis.set(lockKey, token, 'EX', 120, 'NX')) === 'OK';
        if (!acquired) return null;
      } catch {
        // A distributed lock failure must fail closed. Pretending that the lock
        // was acquired lets every API instance stampede the same provider.
        return null;
      }
    }
    try {
      return await operation();
    } finally {
      if (!this.redis) {
        this.memoryLocks.delete(lockKey);
      } else {
        try {
          await this.redis.eval(
            "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
            1,
            lockKey,
            token,
          );
        } catch {
          // The short lock TTL is the recovery mechanism if release fails.
        }
      }
    }
  }

  recordSuccess(subscriptionId: string): void {
    const current = this.health.get(subscriptionId) ?? { failures: 0 };
    this.health.set(subscriptionId, {
      ...current,
      successAt: new Date().toISOString(),
    });
  }

  recordFailure(subscriptionId: string): void {
    const current = this.health.get(subscriptionId) ?? { failures: 0 };
    this.health.set(subscriptionId, {
      ...current,
      failureAt: new Date().toISOString(),
      failures: current.failures + 1,
    });
  }

  getHealth(subscriptionId: string) {
    return this.health.get(subscriptionId) ?? { failures: 0 };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') await this.redis.quit();
    else this.redis?.disconnect();
  }

  private async read<T>(key: string): Promise<T | null> {
    if (!this.redis) {
      const entry = this.memory.get(key);
      if (!entry || entry.expiresAt <= Date.now()) {
        this.memory.delete(key);
        return null;
      }
      return entry.value as T;
    }
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      const value = await this.redis.get(key);
      return value ? (JSON.parse(value) as T) : null;
    } catch {
      return null;
    }
  }

  private async write<T>(
    key: string,
    value: T,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.redis) {
      this.memory.set(key, {
        value,
        expiresAt: Date.now() + ttlSeconds * 1000,
      });
      return;
    }
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache failure must not block provider access or return an auth failure.
    }
  }

  private key(
    subscriptionId: string,
    freshness: 'fresh' | 'stale' | 'lock',
  ): string {
    return `catalog:${subscriptionId}:v1:${freshness}`;
  }

  private pageKey(
    subscriptionId: string,
    kind: string,
    categoryId: string,
    offset: number,
    limit: number,
  ): string {
    return `catalog:${subscriptionId}:v1:page:${kind}:${encodeURIComponent(categoryId)}:${offset}:${limit}`;
  }

  private toSnapshot(value: CachedCatalog): CatalogSnapshot {
    return { ...value, fetchedAt: new Date(value.fetchedAt) };
  }
}

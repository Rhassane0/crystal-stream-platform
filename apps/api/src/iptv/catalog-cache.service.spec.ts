import { ConfigService } from '@nestjs/config';
import { CatalogCacheService } from './catalog-cache.service';

describe('CatalogCacheService', () => {
  it('stores fresh and stale snapshots in the local fallback', async () => {
    const cache = new CatalogCacheService(new ConfigService());
    const snapshot = {
      provider: 'm3u' as const,
      fetchedAt: new Date(),
      categories: [{ id: 'news', name: 'News', kind: 'live' as const }],
      items: [
        {
          id: '1',
          title: 'News',
          kind: 'live' as const,
          streamUrl: 'https://provider.test/news',
        },
      ],
    };

    await cache.set('subscription-1', snapshot);

    await expect(cache.getFresh('subscription-1')).resolves.toEqual(snapshot);
    await expect(cache.getStale('subscription-1')).resolves.toEqual({
      ...snapshot,
      stale: true,
    });
    await cache.onModuleDestroy();
  });

  it('returns null for an unknown subscription', async () => {
    const cache = new CatalogCacheService(new ConfigService());
    await expect(cache.getFresh('missing')).resolves.toBeNull();
    await cache.onModuleDestroy();
  });

  it('allows only one local refresh for the same subscription', async () => {
    const cache = new CatalogCacheService(new ConfigService());
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = cache.withRefreshLock('subscription-1', async () => {
      await blocked;
      return 'first';
    });
    await Promise.resolve();
    await expect(
      cache.withRefreshLock('subscription-1', async () => 'second'),
    ).resolves.toBeNull();
    release();
    await expect(first).resolves.toBe('first');
    await cache.onModuleDestroy();
  });

  it('fails closed and never runs a refresh when the distributed lock is unavailable', async () => {
    const cache = new CatalogCacheService(new ConfigService());
    const operation = jest.fn(async () => 'unsafe-refresh');
    Object.defineProperty(cache, 'redis', {
      value: {
        status: 'ready',
        set: jest.fn().mockRejectedValue(new Error('redis unavailable')),
        quit: jest.fn(),
      },
    });

    await expect(
      cache.withRefreshLock('subscription-1', operation),
    ).resolves.toBeNull();
    expect(operation).not.toHaveBeenCalled();
    await cache.onModuleDestroy();
  });
});

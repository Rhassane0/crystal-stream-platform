import { ConfigService } from '@nestjs/config';
import { CatalogCacheService } from './catalog-cache.service';
import { CatalogSyncService } from './catalog-sync.service';
import { M3uProviderAdapter } from './m3u-provider.adapter';
import { XtreamProviderAdapter } from './xtream-provider.adapter';

const enabled = process.env.RUN_LIVE_IPTV_TEST === 'true';
const liveTest = enabled ? it : it.skip;

describe('authorized live IPTV validation', () => {
  liveTest(
    'ingests Xtream and caches its normalized catalog without printing credentials',
    async () => {
      const host = process.env.TEST_IPTV_HOST!;
      const username = process.env.TEST_IPTV_USERNAME!;
      const password = process.env.TEST_IPTV_PASSWORD!;
      expect(host && username && password).toBeTruthy();

      const xtream = new XtreamProviderAdapter(globalThis.fetch);
      const xtreamSnapshot = await xtream.fetchCatalog({
        type: 'xtream',
        host,
        username,
        password,
      });
      expect(xtreamSnapshot.items.length).toBeGreaterThan(0);
      expect(xtreamSnapshot.items.some((item) => item.kind === 'live')).toBe(
        true,
      );

      const cache = new CatalogCacheService(
        new ConfigService({ REDIS_URL: process.env.REDIS_URL }),
      );
      const catalog = {
        refreshCatalog: jest.fn(async () => {
          await cache.set(subscriptionId, xtreamSnapshot);
          return xtreamSnapshot;
        }),
      };
      const sync = new CatalogSyncService(catalog as never, cache);
      const subscriptionId = '00000000-0000-4000-8000-000000000099';
      const result = await sync.refresh({
        accountId: '00000000-0000-4000-8000-000000000098',
        subscriptionId,
        deviceId: '00000000-0000-4000-8000-000000000097',
        expiresAt: new Date(Date.now() + 60_000),
      });
      expect(result?.items.length).toBe(xtreamSnapshot.items.length);
      expect((await cache.getFresh(subscriptionId))?.items.length).toBe(
        xtreamSnapshot.items.length,
      );
      await cache.onModuleDestroy();
    },
    180_000,
  );

  liveTest(
    'ingests the provider M3U endpoint',
    async () => {
      const m3uUrl = new URL('/get.php', `${process.env.TEST_IPTV_HOST}/`);
      m3uUrl.searchParams.set('username', process.env.TEST_IPTV_USERNAME!);
      m3uUrl.searchParams.set('password', process.env.TEST_IPTV_PASSWORD!);
      m3uUrl.searchParams.set('type', 'm3u_plus');
      m3uUrl.searchParams.set('output', 'mpegts');
      const snapshot = await new M3uProviderAdapter(
        globalThis.fetch,
      ).fetchCatalog({
        type: 'm3u',
        url: m3uUrl.toString(),
      });
      expect(snapshot.items.length).toBeGreaterThan(0);
    },
    60_000,
  );
});

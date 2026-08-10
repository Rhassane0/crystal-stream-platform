import { PayloadTooLargeException } from '@nestjs/common';
import { M3uProviderAdapter } from './m3u-provider.adapter';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';
import { ProviderUrlPolicyService } from './provider-url-policy.service';

describe('M3uProviderAdapter', () => {
  const urlPolicy = {
    assertAllowed: jest.fn(async (input: string | URL) =>
      input instanceof URL ? input : new URL(input),
    ),
  } as unknown as ProviderUrlPolicyService;
  const adapter = (fetcher: typeof fetch) =>
    new M3uProviderAdapter(
      fetcher,
      new ProviderCircuitBreakerService(),
      urlPolicy,
    );
  const credential = {
    type: 'm3u' as const,
    url: 'https://provider.example/playlist.m3u',
  };

  it('parses EXTINF metadata and skips malformed entries', async () => {
    const playlist = [
      '#EXTM3U',
      '#EXTINF:-1 tvg-id="news" tvg-name="News HD" tvg-logo="https://provider.example/news.png" group-title="News",Ignored title',
      'https://provider.example/live/news.m3u8',
      '#EXTINF:-1 group-title="Sports",Sports HD',
      'file:///not-allowed',
      '#EXTINF:-1 group-title="Movies",Movie stream',
      'https://provider.example/movie.mp4',
    ].join('\n');
    const fetcher = jest.fn(
      async () => new Response(playlist, { status: 200 }),
    );

    const catalog = await adapter(fetcher).fetchCatalog(credential);

    expect(catalog.provider).toBe('m3u');
    expect(catalog.categories).toEqual([
      { id: 'News', name: 'News', kind: 'live', itemCount: 1 },
      { id: 'Movies', name: 'Movies', kind: 'live', itemCount: 1 },
    ]);
    expect(catalog.items).toEqual([
      expect.objectContaining({
        title: 'News HD',
        categoryId: 'News',
        streamUrl: 'https://provider.example/live/news.m3u8',
        logoUrl: 'https://provider.example/news.png',
      }),
      expect.objectContaining({
        title: 'Movie stream',
        categoryId: 'Movies',
        streamUrl: 'https://provider.example/movie.mp4',
      }),
    ]);
  });

  it('keeps the same provider group name separate across media kinds', async () => {
    const playlist = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="Premium",Premium Live',
      'https://provider.example/live/demo/1.ts',
      '#EXTINF:-1 group-title="Premium",Premium Movie',
      'https://provider.example/movie/demo/2.mp4',
    ].join('\n');
    const fetcher = jest.fn(
      async () => new Response(playlist, { status: 200 }),
    );

    const catalog = await adapter(fetcher).fetchCatalog(credential);

    expect(catalog.categories).toEqual([
      { id: 'Premium', name: 'Premium', kind: 'live', itemCount: 1 },
      { id: 'Premium', name: 'Premium', kind: 'vod', itemCount: 1 },
    ]);
  });

  it('rejects playlists over the bounded download size', async () => {
    const fetcher = jest.fn(
      async () =>
        new Response('small body', {
          status: 200,
          headers: { 'content-length': String(11 * 1024 * 1024) },
        }),
    );
    await expect(
      adapter(fetcher).fetchCatalog(credential),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });
});

import { ForbiddenException } from '@nestjs/common';
import { IptvController } from './iptv.controller';

describe('IptvController debug preview', () => {
  const snapshot = {
    provider: 'xtream' as const,
    fetchedAt: new Date('2026-08-10T12:00:00Z'),
    categories: [
      { id: 'live-1', name: 'Live', kind: 'live' as const },
      { id: 'unused', name: 'Unused', kind: 'vod' as const },
    ],
    items: [
      {
        id: 'channel-1',
        title: 'Channel 1',
        kind: 'live' as const,
        categoryId: 'live-1',
        streamUrl: 'https://provider.example/live/channel-1',
      },
    ],
  };
  const catalog = {
    getCatalog: jest.fn(),
    getCatalogPage: jest.fn(),
    withCategoryCovers: jest.fn(
      (_session: unknown, snapshot: { categories: unknown[] }) =>
        Promise.resolve(snapshot.categories),
    ),
    getSeriesDetail: jest.fn(),
  };
  const xtream = {
    fetchPreviewCatalog: jest.fn(() => Promise.resolve(snapshot)),
    fetchCatalogPage: jest.fn(() => Promise.resolve(snapshot)),
    fetchSeriesDetail: jest.fn(
      (
        _credential: unknown,
        seriesId: string,
      ): Promise<{ seriesId: string; episodes: never[] }> =>
        Promise.resolve({ seriesId, episodes: [] }),
    ),
  };
  const m3u = {
    fetchCatalog: jest.fn(() =>
      Promise.resolve({
        ...snapshot,
        provider: 'm3u' as const,
      }),
    ),
  };
  let controller: IptvController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new IptvController(
      catalog as never,
      xtream as never,
      m3u as never,
      { record: jest.fn() } as never,
      {
        getRails: jest.fn().mockResolvedValue({
          trending: [],
          latest: [],
          recommended: [],
        }),
        record: jest.fn(),
      } as never,
    );
  });

  it('loads a bounded Xtream preview from manual credentials', async () => {
    const result = await controller.previewManualPlaylist({
      type: 'xtream',
      host: 'https://provider.example',
      username: 'viewer',
      password: 'secret',
    });

    expect(xtream.fetchPreviewCatalog).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'xtream',
        host: 'https://provider.example',
        username: 'viewer',
        password: 'secret',
      }),
      150,
    );
    expect(result.items).toHaveLength(1);
    expect(result.categories).toEqual(snapshot.categories);
  });

  it('reuses a short-lived preview for identical credentials', async () => {
    const input = {
      type: 'xtream' as const,
      host: 'https://provider.example',
      username: 'viewer',
      password: 'secret',
    };

    await controller.previewManualPlaylist(input);
    await controller.previewManualPlaylist(input);

    expect(xtream.fetchPreviewCatalog).toHaveBeenCalledTimes(1);
  });

  it('uses the equivalent Xtream API for a standard get.php M3U URL', async () => {
    await controller.previewManualPlaylist({
      type: 'm3u',
      url: 'http://provider.example:8080/get.php?username=viewer&password=secret&type=m3u_plus',
    });

    expect(xtream.fetchPreviewCatalog).toHaveBeenCalledWith(
      {
        type: 'xtream',
        host: 'http://provider.example:8080',
        username: 'viewer',
        password: 'secret',
      },
      150,
    );
    expect(m3u.fetchCatalog).not.toHaveBeenCalled();
  });

  it('uses the M3U adapter for non-Xtream playlist URLs', async () => {
    await controller.previewManualPlaylist({
      type: 'm3u',
      url: 'https://provider.example/playlist.m3u',
    });

    expect(m3u.fetchCatalog).toHaveBeenCalledWith({
      type: 'm3u',
      url: 'https://provider.example/playlist.m3u',
    });
    expect(xtream.fetchPreviewCatalog).not.toHaveBeenCalled();
  });

  it('pages a manual preview within a provider category', async () => {
    await controller.previewManualPlaylistPage(
      { kind: 'live', categoryId: 'live-1', offset: 150, limit: 100 },
      {
        type: 'xtream',
        host: 'https://provider.example',
        username: 'viewer',
        password: 'secret',
      },
    );

    expect(xtream.fetchCatalogPage).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'viewer' }),
      'live',
      'live-1',
      150,
      100,
    );
  });

  it('pages the configured debug preview without placing credentials in Android', async () => {
    const previous = {
      host: process.env.TEST_IPTV_HOST,
      username: process.env.TEST_IPTV_USERNAME,
      password: process.env.TEST_IPTV_PASSWORD,
    };
    process.env.TEST_IPTV_HOST = 'https://provider.example';
    process.env.TEST_IPTV_USERNAME = 'viewer';
    process.env.TEST_IPTV_PASSWORD = 'secret';
    try {
      await controller.getConfiguredDebugPreviewPage({
        kind: 'live',
        categoryId: 'live-1',
        offset: 150,
        limit: 100,
      });
      expect(xtream.fetchCatalogPage).toHaveBeenCalledWith(
        {
          type: 'xtream',
          host: 'https://provider.example',
          username: 'viewer',
          password: 'secret',
        },
        'live',
        'live-1',
        150,
        100,
      );
    } finally {
      for (const [key, value] of Object.entries({
        TEST_IPTV_HOST: previous.host,
        TEST_IPTV_USERNAME: previous.username,
        TEST_IPTV_PASSWORD: previous.password,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('loads manual Xtream series details without a player session', async () => {
    await expect(
      controller.getManualDebugSeries('42', {
        type: 'xtream',
        host: 'https://provider.example',
        username: 'viewer',
        password: 'secret',
      }),
    ).resolves.toEqual({ seriesId: '42', episodes: [] });
  });

  it('returns a bounded page for one catalog kind', async () => {
    catalog.getCatalog.mockResolvedValue({
      ...snapshot,
      categories: [
        { id: 'live-1', name: 'Live', kind: 'live' as const },
        { id: 'live-2', name: 'Sports', kind: 'live' as const },
        { id: 'vod-1', name: 'Movies', kind: 'vod' as const },
      ],
      items: [
        {
          id: 'live-1',
          title: 'One',
          kind: 'live' as const,
          categoryId: 'live-1',
        },
        {
          id: 'live-2',
          title: 'Two',
          kind: 'live' as const,
          categoryId: 'live-2',
        },
        {
          id: 'live-3',
          title: 'Three',
          kind: 'live' as const,
          categoryId: 'live-1',
        },
        {
          id: 'vod-1',
          title: 'Movie',
          kind: 'vod' as const,
          categoryId: 'vod-1',
        },
      ],
    });

    const result = await controller.getCatalog({ playerSession: {} } as never, {
      kind: 'live',
      offset: 1,
      limit: 1,
    });

    expect(result.items).toEqual([
      expect.objectContaining({ id: 'live-2', title: 'Two' }),
    ]);
    expect(result.total).toBe(3);
    expect(result.hasMore).toBe(true);
    expect(result.categories).toEqual([
      { id: 'live-1', name: 'Live', kind: 'live' },
      { id: 'live-2', name: 'Sports', kind: 'live' },
    ]);
  });

  it('uses provider-native paging when a managed category is selected', async () => {
    catalog.getCatalogPage.mockResolvedValue({
      ...snapshot,
      offset: 0,
      limit: 100,
      total: 1,
      hasMore: false,
    });

    const result = await controller.getCatalog({ playerSession: {} } as never, {
      kind: 'live',
      categoryId: 'live-1',
      offset: 0,
      limit: 100,
    });

    expect(catalog.getCatalogPage).toHaveBeenCalledWith(
      {},
      'live',
      'live-1',
      0,
      100,
    );
    expect(catalog.getCatalog).not.toHaveBeenCalled();
    expect(result.total).toBe(1);
  });

  it('searches titles and metadata before applying the bounded page', async () => {
    catalog.getCatalog.mockResolvedValue({
      ...snapshot,
      categories: [
        { id: 'live-1', name: 'News', kind: 'live' as const },
        { id: 'live-2', name: 'Sports', kind: 'live' as const },
      ],
      items: [
        {
          id: '1',
          title: 'Al Jazeera HD',
          kind: 'live' as const,
          categoryId: 'live-1',
        },
        {
          id: '2',
          title: 'Sports One',
          kind: 'live' as const,
          categoryId: 'live-2',
          description: 'Arabic commentary',
        },
        {
          id: '3',
          title: 'Morning News',
          kind: 'live' as const,
          categoryId: 'live-1',
          year: '2026',
        },
      ],
    });

    const result = await controller.getCatalog({ playerSession: {} } as never, {
      kind: 'live',
      offset: 0,
      limit: 1,
      search: '  ARABIC  ',
    });

    expect(result.items).toEqual([
      expect.objectContaining({ id: '2', title: 'Sports One' }),
    ]);
    expect(result.total).toBe(1);
    expect(result.hasMore).toBe(false);
    expect(result.categories).toEqual([
      { id: 'live-2', name: 'Sports', kind: 'live' },
    ]);
  });

  it('requires the configured staging key in production', async () => {
    const previous = {
      nodeEnv: process.env.NODE_ENV,
      enabled: process.env.IPTV_REMOTE_PREVIEW_ENABLED,
      key: process.env.IPTV_REMOTE_PREVIEW_KEY,
    };
    process.env.NODE_ENV = 'production';
    process.env.IPTV_REMOTE_PREVIEW_ENABLED = 'true';
    process.env.IPTV_REMOTE_PREVIEW_KEY = 'p'.repeat(32);
    try {
      await expect(
        controller.previewManualPlaylist({
          type: 'xtream',
          host: 'https://provider.example',
          username: 'viewer',
          password: 'secret',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        controller.previewManualPlaylist(
          {
            type: 'xtream',
            host: 'https://provider.example',
            username: 'viewer',
            password: 'secret',
          },
          'p'.repeat(32),
        ),
      ).resolves.toEqual(expect.objectContaining({ provider: 'xtream' }));
    } finally {
      for (const [key, value] of Object.entries({
        NODE_ENV: previous.nodeEnv,
        IPTV_REMOTE_PREVIEW_ENABLED: previous.enabled,
        IPTV_REMOTE_PREVIEW_KEY: previous.key,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

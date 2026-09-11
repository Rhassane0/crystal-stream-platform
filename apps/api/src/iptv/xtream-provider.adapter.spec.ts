import { XtreamProviderAdapter } from './xtream-provider.adapter';
import { ProviderCircuitBreakerService } from './provider-circuit-breaker.service';
import { ProviderUrlPolicyService } from './provider-url-policy.service';

describe('XtreamProviderAdapter', () => {
  const urlPolicy = {
    assertAllowed: jest.fn(async (input: string | URL) =>
      input instanceof URL ? input : new URL(input),
    ),
  } as unknown as ProviderUrlPolicyService;
  const adapter = (fetcher: typeof fetch) =>
    new XtreamProviderAdapter(
      fetcher,
      new ProviderCircuitBreakerService(),
      urlPolicy,
    );
  const credential = {
    type: 'xtream' as const,
    host: 'https://provider.example',
    username: 'demo-user',
    password: 'demo-password',
  };

  const requestUrl = (input: RequestInfo | URL) =>
    new URL(
      input instanceof URL
        ? input.href
        : typeof input === 'string'
          ? input
          : input.url,
    );

  it('normalizes Xtream categories and media into one catalog', async () => {
    const actions: string[] = [];
    const fetcher = jest.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      const action = url.searchParams.get('action') ?? 'auth';
      actions.push(action);
      const responses: Record<string, unknown> = {
        auth: { user_info: { auth: 1, status: 'Active' } },
        get_live_categories: [{ category_id: 1, category_name: 'News' }],
        get_live_streams: [
          { stream_id: 10, name: 'Channel 10', category_id: 1 },
        ],
        get_vod_categories: [{ category_id: 2, category_name: 'Movies' }],
        get_vod_streams: [
          {
            stream_id: 20,
            name: 'Film 20',
            category_id: 2,
            container_extension: 'mp4',
          },
        ],
        get_series_categories: [{ category_id: 3, category_name: 'Drama' }],
        get_series: [{ series_id: 30, name: 'Series 30', category_id: 3 }],
      };
      return Promise.resolve(
        new Response(JSON.stringify(responses[action]), { status: 200 }),
      );
    });

    const catalog = await adapter(fetcher).fetchCatalog(credential);

    expect(actions).toEqual(
      expect.arrayContaining([
        'auth',
        'get_live_categories',
        'get_live_streams',
        'get_vod_categories',
        'get_vod_streams',
        'get_series_categories',
        'get_series',
      ]),
    );
    expect(catalog.categories).toHaveLength(3);
    expect(catalog.categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: '1', kind: 'live', itemCount: 1 }),
        expect.objectContaining({ id: '2', kind: 'vod', itemCount: 1 }),
        expect.objectContaining({ id: '3', kind: 'series', itemCount: 1 }),
      ]),
    );
    expect(catalog.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: '10',
          kind: 'live',
          title: 'Channel 10',
        }),
        expect.objectContaining({ id: '20', kind: 'vod', title: 'Film 20' }),
        expect.objectContaining({
          id: '30',
          kind: 'series',
          title: 'Series 30',
          streamUrl: undefined,
        }),
      ]),
    );
    expect(catalog.items.find((item) => item.id === '10')?.streamUrl).toBe(
      'https://provider.example/live/demo-user/demo-password/10.ts',
    );
    expect(catalog.items.find((item) => item.id === '20')?.streamUrl).toBe(
      'https://provider.example/movie/demo-user/demo-password/20.mp4',
    );
  });

  it('uses Xtream series cover fields when stream_icon is absent', async () => {
    const fetcher = jest.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      const action = url.searchParams.get('action');
      const body =
        action === 'get_series'
          ? [{ series_id: 42, name: 'Covered series', category_id: 3, cover: 'https://img.example/series.jpg' }]
          : action?.endsWith('_categories')
            ? [{ category_id: 3, category_name: 'Series' }]
            : action === null
              ? { user_info: { auth: 1, status: 'Active' } }
              : [];
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const catalog = await adapter(fetcher).fetchCatalog({
      type: 'xtream',
      host: 'https://provider.example',
      username: 'user',
      password: 'secret',
    });

    expect(catalog.items.find((item) => item.kind === 'series')).toMatchObject({
      id: '42',
      logoUrl: 'https://img.example/series.jpg',
    });
  });

  it('does not expose a disabled credential as valid', async () => {
    const fetcher = jest.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ user_info: { auth: 0, status: 'Disabled' } }),
          { status: 200 },
        ),
      ),
    );
    await expect(adapter(fetcher).validateCredential(credential)).resolves.toBe(
      false,
    );
  });

  it('reads the provider expiry and connection allowance without exposing credentials', async () => {
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + 3600;
    const fetcher = jest.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            user_info: {
              auth: 1,
              status: 'Active',
              exp_date: String(expiresAtSeconds),
              max_connections: '1',
            },
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(
      adapter(fetcher).inspectCredential(credential),
    ).resolves.toEqual({
      active: true,
      expiresAt: new Date(expiresAtSeconds * 1000),
      maxConnections: 1,
    });
  });

  it('pages one provider category and reports its complete item count', async () => {
    const fetcher = jest.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      const action = url.searchParams.get('action') ?? 'auth';
      const responses: Record<string, unknown> = {
        auth: { user_info: { auth: 1, status: 'Active' } },
        get_vod_categories: [
          { category_id: 22, category_name: 'Provider | Movies' },
        ],
        get_vod_streams: [
          { stream_id: 201, name: 'Film 1', category_id: 22 },
          { stream_id: 202, name: 'Film 2', category_id: 22 },
          { stream_id: 203, name: 'Film 3', category_id: 22 },
        ],
      };
      if (action === 'get_vod_streams') {
        expect(url.searchParams.get('category_id')).toBe('22');
      }
      return Promise.resolve(
        new Response(JSON.stringify(responses[action]), { status: 200 }),
      );
    });

    const page = await adapter(fetcher).fetchCatalogPage(
      credential,
      'vod',
      '22',
      1,
      1,
    );

    expect(page.categories).toEqual([
      expect.objectContaining({ id: '22', kind: 'vod', itemCount: 3 }),
    ]);
    expect(page.items).toEqual([
      expect.objectContaining({ id: '202', title: 'Film 2' }),
    ]);
    expect(page).toEqual(
      expect.objectContaining({ offset: 1, limit: 1, total: 3, hasMore: true }),
    );
  });

  it('normalizes series seasons into playable episodes', async () => {
    const fetcher = jest.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      expect(url.searchParams.get('action')).toBe('get_series_info');
      expect(url.searchParams.get('series_id')).toBe('30');
      return Promise.resolve(
        new Response(
          JSON.stringify({
            episodes: {
              '1': [
                {
                  id: 301,
                  episode_num: 1,
                  title: 'Pilot',
                  container_extension: 'mkv',
                  info: { plot: 'First episode', duration_secs: 2700 },
                },
              ],
            },
          }),
          { status: 200 },
        ),
      );
    });

    await expect(
      adapter(fetcher).fetchSeriesDetail(credential, '30'),
    ).resolves.toEqual({
      seriesId: '30',
      episodes: [
        expect.objectContaining({
          id: '301',
          title: 'Pilot',
          season: 1,
          episode: 1,
          streamUrl:
            'https://provider.example/series/demo-user/demo-password/301.mkv',
        }),
      ],
    });
  });
});

import { XtreamProviderAdapter } from './xtream-provider.adapter';

describe('XtreamProviderAdapter', () => {
  const credential = {
    type: 'xtream' as const,
    host: 'https://provider.example',
    username: 'demo-user',
    password: 'demo-password',
  };

  it('normalizes Xtream categories and media into one catalog', async () => {
    const actions: string[] = [];
    const fetcher = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      const action = url.searchParams.get('action') ?? 'auth';
      actions.push(action);
      const responses: Record<string, unknown> = {
        auth: { user_info: { auth: 1, status: 'Active' } },
        get_live_categories: [{ category_id: 1, category_name: 'News' }],
        get_live_streams: [
          { stream_id: 10, name: 'Channel 10', category_id: 1 },
        ],
        get_vod_categories: [{ category_id: 2, category_name: 'Movies' }],
        get_vod_streams: [{ stream_id: 20, name: 'Film 20', category_id: 2 }],
        get_series_categories: [{ category_id: 3, category_name: 'Drama' }],
        get_series: [{ series_id: 30, name: 'Series 30', category_id: 3 }],
      };
      return new Response(JSON.stringify(responses[action]), { status: 200 });
    });

    const catalog = await new XtreamProviderAdapter(fetcher).fetchCatalog(
      credential,
    );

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
    expect(catalog.items.find((item) => item.id === '10')?.streamUrl).toContain(
      '/live/demo-user/demo-password/10',
    );
  });

  it('does not expose a disabled credential as valid', async () => {
    const fetcher = jest.fn(
      async () =>
        new Response(
          JSON.stringify({ user_info: { auth: 0, status: 'Disabled' } }),
          { status: 200 },
        ),
    );
    await expect(
      new XtreamProviderAdapter(fetcher).validateCredential(credential),
    ).resolves.toBe(false);
  });

  it('normalizes series seasons into playable episodes', async () => {
    const fetcher = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      expect(url.searchParams.get('action')).toBe('get_series_info');
      expect(url.searchParams.get('series_id')).toBe('30');
      return new Response(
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
      );
    });

    await expect(
      new XtreamProviderAdapter(fetcher).fetchSeriesDetail(credential, '30'),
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

import { ConfigService } from '@nestjs/config';
import { Neo4kPanelClient } from './neo4k-panel.client';

describe('Neo4kPanelClient', () => {
  const originalFetch = global.fetch;
  const config = new ConfigService({ NEO4K_PANEL_API_KEY: 'private-test-key' });
  const client = new Neo4kPanelClient(config);

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('reads reseller status without exposing the key in its result', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          { status: 'true', username: 'reseller', credits: '20', enabled: '1' },
        ]),
    });
    global.fetch = fetchMock;
    await expect(client.reseller()).resolves.toEqual({
      username: 'reseller',
      credits: 20,
      enabled: true,
    });
    const url = (fetchMock.mock.calls as unknown[][])[0][0] as URL;
    expect(url.searchParams.get('action')).toBe('reseller');
  });

  it('accepts the live panel response shape for package IDs and unknown enabled state', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              status: 'true',
              username: 'reseller',
              credits: 113,
              enabled: null,
            },
          ]),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve([{ id: 46576, name: 'Sre3' }]),
      });
    await expect(client.reseller()).resolves.toEqual({
      username: 'reseller',
      credits: 113,
      enabled: null,
    });
    await expect(client.bouquets()).resolves.toEqual([
      { id: '46576', name: 'Sre3' },
    ]);
  });

  it('accepts only documented month durations for line creation', async () => {
    global.fetch = jest.fn();
    await expect(
      client.createM3u({
        months: 0 as 1,
        bouquetId: '132',
        reference: 'order-id',
      }),
    ).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('parses a successful M3U creation response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          {
            status: 'true',
            user_id: '5000',
            url: 'https://provider.example/get.php?username=u&password=p',
          },
        ]),
    });
    global.fetch = fetchMock;
    await expect(
      client.createM3u({ months: 1, bouquetId: '132', reference: 'order-id' }),
    ).resolves.toEqual({
      userId: '5000',
      url: 'https://provider.example/get.php?username=u&password=p',
    });
    const url = (fetchMock.mock.calls as unknown[][])[0][0] as URL;
    expect(url.searchParams.get('sub')).toBe('1');
    expect(url.searchParams.get('pack')).toBe('132');
  });
});

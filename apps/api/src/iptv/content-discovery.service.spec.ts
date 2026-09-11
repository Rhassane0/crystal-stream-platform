import { ContentDiscoveryService } from './content-discovery.service';

describe('ContentDiscoveryService', () => {
  const session = {
    accountId: '00000000-0000-4000-8000-000000000001',
    deviceId: '00000000-0000-4000-8000-000000000002',
    subscriptionId: '00000000-0000-4000-8000-000000000003',
    expiresAt: new Date('2026-10-01T00:00:00Z'),
  };

  it('builds all rails and falls back to trending for a cold user', async () => {
    const store = {
      getRankedItems: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'popular' }])
        .mockResolvedValueOnce([{ id: 'new' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'live-popular' }]),
    };
    const service = new ContentDiscoveryService(
      {} as never,
      store as never,
      {} as never,
    );
    const rails = await service.getRails(session);
    expect(rails.recommended).toEqual([{ id: 'popular' }]);
    expect(rails.popularLive).toEqual([{ id: 'live-popular' }]);
    expect(store.getRankedItems).toHaveBeenCalledTimes(4);
  });

  it('accepts an idempotent bounded checkpoint and verifies completion ratio', async () => {
    const query = jest.fn().mockResolvedValue({ rowCount: 1, rows: [] });
    const service = new ContentDiscoveryService(
      { query } as never,
      {} as never,
      { consumeRateLimit: jest.fn().mockResolvedValue(true) } as never,
    );
    await service.record(session, {
      eventId: '00000000-0000-4000-8000-000000000004',
      kind: 'vod',
      itemId: 'movie-1',
      started: false,
      watchSeconds: 30,
      positionMs: 90_000,
      durationMs: 100_000,
      completed: true,
      platform: 'android',
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      '00000000-0000-4000-8000-000000000004',
      session.accountId,
      session.deviceId,
      session.subscriptionId,
      'vod',
      'movie-1',
      false,
      30,
      90_000,
      100_000,
      true,
      'android',
    ]);
  });
});

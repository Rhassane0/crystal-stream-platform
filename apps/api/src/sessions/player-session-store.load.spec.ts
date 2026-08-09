import { ConfigService } from '@nestjs/config';
import { PlayerSessionStore } from './player-session-store.service';

describe('PlayerSessionStore load smoke test', () => {
  it('validates and refreshes a sustained heartbeat burst in memory', async () => {
    const store = new PlayerSessionStore(
      new ConfigService({ PLAYER_SESSION_TTL_SECONDS: 120 }),
    );
    await store.activate('load-token', {
      accountId: '10000000-0000-4000-8000-000000000001',
      deviceId: '30000000-0000-4000-8000-000000000001',
      subscriptionId: '20000000-0000-4000-8000-000000000001',
      expiresAt: new Date(Date.now() + 120_000),
    });

    const results = await Promise.all(
      Array.from({ length: 2_000 }, () =>
        store.validateAndRefresh('load-token'),
      ),
    );

    expect(results).toHaveLength(2_000);
    expect(results.every((result) => result.deviceId.startsWith('3000'))).toBe(
      true,
    );
    await store.onModuleDestroy();
  });
});

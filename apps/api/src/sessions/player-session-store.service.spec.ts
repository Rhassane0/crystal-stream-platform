import { ConfigService } from '@nestjs/config';
import {
  PlayerSessionStore,
  UnauthorizedPlayerSessionError,
} from './player-session-store.service';

describe('PlayerSessionStore', () => {
  let store: PlayerSessionStore;

  beforeEach(() => {
    store = new PlayerSessionStore(
      new ConfigService({ PLAYER_SESSION_TTL_SECONDS: 120 }),
    );
  });

  const session = (deviceId: string) => ({
    accountId: '10000000-0000-4000-8000-000000000001',
    deviceId,
    subscriptionId: '20000000-0000-4000-8000-000000000001',
    expiresAt: new Date(Date.now() + 60_000),
  });

  it('refreshes an active player session without a database lookup', async () => {
    await store.activate('first-token', session('first-device'));

    const refreshed = await store.validateAndRefresh('first-token');
    expect(refreshed.deviceId).toBe('first-device');
    expect(refreshed.expiresInSeconds).toBeGreaterThan(0);
  });

  it('keeps sessions for different activated devices independent', async () => {
    await store.activate('first-token', session('first-device'));
    await store.activate('second-token', session('second-device'));

    await expect(
      store.validateAndRefresh('first-token'),
    ).resolves.toMatchObject({ deviceId: 'first-device' });
    await expect(
      store.validateAndRefresh('second-token'),
    ).resolves.toMatchObject({
      deviceId: 'second-device',
    });
  });

  it('atomically rotates the previous session for the same device', async () => {
    await store.activate('first-token', session('first-device'));
    await store.activate('second-token', session('first-device'));

    await expect(
      store.validateAndRefresh('first-token'),
    ).rejects.toBeInstanceOf(UnauthorizedPlayerSessionError);
    await expect(
      store.validateAndRefresh('second-token'),
    ).resolves.toMatchObject({ deviceId: 'first-device' });
  });

  it('revokes one device without interrupting another device', async () => {
    await store.activate('first-token', session('first-device'));
    await store.activate('second-token', session('second-device'));
    await store.revokeDevice(session('first-device').accountId, 'first-device');

    await expect(
      store.validateAndRefresh('first-token'),
    ).rejects.toBeInstanceOf(UnauthorizedPlayerSessionError);
    await expect(
      store.validateAndRefresh('second-token'),
    ).resolves.toMatchObject({ deviceId: 'second-device' });
  });

  it('propagates account revocation immediately', async () => {
    await store.activate('first-token', session('first-device'));
    await store.revokeAccount(session('first-device').accountId);

    await expect(
      store.validateAndRefresh('first-token'),
    ).rejects.toBeInstanceOf(UnauthorizedPlayerSessionError);
  });

  it('enforces a bounded per-subject rate limit', async () => {
    await expect(
      store.consumeRateLimit('heartbeat', 'account-1', 2, 60),
    ).resolves.toBe(true);
    await expect(
      store.consumeRateLimit('heartbeat', 'account-1', 2, 60),
    ).resolves.toBe(true);
    await expect(
      store.consumeRateLimit('heartbeat', 'account-1', 2, 60),
    ).resolves.toBe(false);
    await expect(
      store.consumeRateLimit('heartbeat', 'account-2', 2, 60),
    ).resolves.toBe(true);
  });

  it('fails closed when a configured Redis store is unavailable', async () => {
    const unavailable = new PlayerSessionStore(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:1',
        PLAYER_SESSION_TTL_SECONDS: 120,
      }),
    );
    await expect(
      unavailable.consumeRateLimit('heartbeat', 'account-1', 2, 60),
    ).rejects.toThrow('Player session store is unavailable');
    await unavailable.onModuleDestroy();
  });

  it('exports scrapeable metrics without exposing account or token data', async () => {
    await store.activate('metrics-token', session('metrics-device'));
    await store.validateAndRefresh('metrics-token');

    const metrics = await store.getPrometheusMetrics();
    expect(metrics).toContain('player_session_store_up 1');
    expect(metrics).toContain('player_session_activations 1');
    expect(metrics).toContain('player_session_validations 1');
    expect(metrics).not.toContain('metrics-token');
    expect(metrics).not.toContain(session('metrics-device').accountId);
  });
});

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { DatabaseService } from '../database/database.service';
import { DevicesService } from './devices.service';
import { PlayerSessionStore } from '../sessions/player-session-store.service';
import { ConfigService } from '@nestjs/config';
import { CatalogQueueService } from '../iptv/catalog-queue.service';

jest.setTimeout(30_000);

describe('DevicesService', () => {
  const userId = '10000000-0000-4000-8000-000000000001';
  let database: PGlite;
  let service: DevicesService;
  let sessionStore: PlayerSessionStore;

  beforeEach(async () => {
    database = new PGlite();
    await database.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create schema auth;
      create table auth.users (
        instance_id uuid,
        id uuid primary key,
        aud varchar(255),
        role varchar(255),
        email text,
        encrypted_password varchar(255),
        email_confirmed_at timestamptz,
        confirmation_token varchar(255),
        recovery_token varchar(255),
        email_change_token_new varchar(255),
        email_change varchar(255),
        email_change_token_current varchar(255),
        reauthentication_token varchar(255),
        phone_change text,
        phone_change_token varchar(255),
        raw_app_meta_data jsonb,
        raw_user_meta_data jsonb,
        created_at timestamptz,
        updated_at timestamptz,
        phone text
      );
      create table auth.identities (
        id uuid primary key default gen_random_uuid(),
        provider_id text not null,
        user_id uuid not null references auth.users(id) on delete cascade,
        identity_data jsonb not null,
        provider text not null,
        last_sign_in_at timestamptz,
        created_at timestamptz,
        updated_at timestamptz,
        unique (provider_id, provider)
      );
    `);
    const root = join(__dirname, '..', '..', '..', '..');
    const migrationsDirectory = join(root, 'supabase', 'migrations');
    const migrationFiles = (await readdir(migrationsDirectory))
      .filter((name) => name.endsWith('.sql'))
      .filter((name) => !name.includes('app_download'))
      .sort();
    for (const migrationFile of migrationFiles) {
      await database.exec(
        await readFile(join(migrationsDirectory, migrationFile), 'utf8'),
      );
    }
    await database.exec(
      await readFile(join(root, 'supabase', 'seed.sql'), 'utf8'),
    );

    const adapter = {
      query: (text: string, values: readonly unknown[] = []) =>
        database.query(text, [...values]),
      withTransaction: async <T>(
        operation: (client: { query: typeof database.query }) => Promise<T>,
      ) => {
        await database.exec('begin');
        try {
          const result = await operation({
            query: (text: string, values: readonly unknown[] = []) =>
              database.query(text, [...values]),
          });
          await database.exec('commit');
          return result;
        } catch (error) {
          await database.exec('rollback');
          throw error;
        }
      },
    } as unknown as DatabaseService;
    sessionStore = new PlayerSessionStore(
      new ConfigService({ PLAYER_SESSION_TTL_SECONDS: 120 }),
    );
    service = new DevicesService(
      adapter,
      sessionStore,
      {
        enqueue: jest.fn(),
      } as unknown as CatalogQueueService,
      { record: jest.fn() } as never,
    );
  });

  afterEach(async () => {
    await database.close();
  });

  it('disconnects the first device when the subscription moves to a second device', async () => {
    const first = await service.bootstrap({
      installationId: 'android-device-first-1234',
      platform: 'android',
      name: 'First Android phone',
      appVersion: '0.1.0',
      osVersion: '15',
    });
    const firstActivation = await service.activateForUser(userId, first);
    expect(firstActivation.status).toBe('active');
    const firstSession = await service.issueSession(userId, first);
    expect(firstSession.accessToken).toHaveLength(43);

    const second = await service.bootstrap({
      installationId: 'android-device-second-5678',
      platform: 'android',
      name: 'Second Android phone',
      appVersion: '0.1.0',
      osVersion: '15',
    });
    const secondActivation = await service.activateForUser(userId, second);
    expect(secondActivation.disconnectedDevices).toBe(1);
    await expect(service.issueSession(userId, first)).rejects.toThrow(
      'Device is not activated',
    );
    await expect(
      service.issueSession(undefined, second),
    ).resolves.toMatchObject({
      status: 'active',
      sourceType: 'xtream',
    });
    await expect(
      service.issueSession('20000000-0000-4000-8000-000000000001', second),
    ).rejects.toThrow('Device is not activated');

    const activeBindings = await database.query<{ device_id: string }>(`
      select device_id from app_private.subscription_devices where revoked_at is null
    `);
    expect(activeBindings.rows).toEqual([{ device_id: second.deviceId }]);
    const firstStoredSession = await database.query<{
      revoked_at: Date | null;
    }>(
      `select ds.revoked_at
         from app_private.device_sessions ds
         join app_private.subscription_devices sd on sd.id = ds.subscription_device_id
        where sd.device_id = $1
        order by ds.created_at desc
        limit 1`,
      [first.deviceId],
    );
    expect(firstStoredSession.rows[0].revoked_at).not.toBeNull();
  });

  it('treats activation of the same device as an idempotent verification', async () => {
    const device = await service.bootstrap({
      installationId: 'android-device-idempotent-1234',
      platform: 'android',
      name: 'Idempotent Android phone',
    });

    const first = await service.activateForUser(userId, device);
    const second = await service.activateForUser(userId, device);

    expect(second).toMatchObject({
      bindingId: first.bindingId,
      disconnectedDevices: 0,
      deviceId: device.deviceId,
    });
    const bindings = await database.query<{ count: number }>(
      `select count(*)::integer as count
         from app_private.subscription_devices
        where subscription_id = $1 and revoked_at is null`,
      [first.subscriptionId],
    );
    expect(bindings.rows[0].count).toBe(1);
  });

  it('honors max_devices and replaces only the oldest device at capacity', async () => {
    await database.query(
      `update app_private.plans
          set max_devices = 2
        where id = '20000000-0000-4000-8000-000000000001'`,
    );
    const first = await service.bootstrap({
      installationId: 'android-device-capacity-first',
      platform: 'android',
      name: 'First capacity phone',
    });
    const firstActivation = await service.activateForUser(userId, first);
    const firstSession = await service.issueSession(undefined, first);
    await database.query(
      `update app_private.subscription_devices
          set activated_at = now() - interval '1 hour'
        where id = $1`,
      [firstActivation.bindingId],
    );

    const second = await service.bootstrap({
      installationId: 'android-device-capacity-second',
      platform: 'android_tv',
      name: 'Second capacity device',
    });
    const secondActivation = await service.activateForUser(userId, second);
    const secondSession = await service.issueSession(undefined, second);

    expect(secondActivation.disconnectedDevices).toBe(0);
    await expect(
      sessionStore.validateAndRefresh(firstSession.accessToken),
    ).resolves.toMatchObject({ deviceId: first.deviceId });
    await expect(
      sessionStore.validateAndRefresh(secondSession.accessToken),
    ).resolves.toMatchObject({ deviceId: second.deviceId });

    const third = await service.bootstrap({
      installationId: 'android-device-capacity-third',
      platform: 'android',
      name: 'Third capacity phone',
    });
    const thirdActivation = await service.activateForUser(userId, third);

    expect(thirdActivation.disconnectedDevices).toBe(1);
    await expect(service.issueSession(undefined, first)).rejects.toThrow(
      'Device is not activated',
    );
    await expect(service.issueSession(undefined, third)).resolves.toMatchObject(
      { status: 'active' },
    );
    await expect(
      sessionStore.validateAndRefresh(firstSession.accessToken),
    ).rejects.toBeInstanceOf(Error);
    await expect(
      sessionStore.validateAndRefresh(secondSession.accessToken),
    ).resolves.toMatchObject({ deviceId: second.deviceId });

    const activeBindings = await database.query<{ device_id: string }>(
      `select device_id
         from app_private.subscription_devices
        where revoked_at is null
        order by device_id`,
    );
    expect(activeBindings.rows.map((row) => row.device_id).sort()).toEqual(
      [second.deviceId, third.deviceId].sort(),
    );
  });

  it('bounds repeated bootstrap writes for one installation identity', async () => {
    const input = {
      installationId: 'android-device-bootstrap-rate-limit',
      platform: 'android' as const,
      name: 'Rate-limited Android phone',
    };

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const result = await service.bootstrap(input);
      expect(typeof result.virtualMac).toBe('string');
    }
    await expect(service.bootstrap(input)).rejects.toMatchObject({
      status: 429,
    });
  });

  it('registers a hidden installation during authenticated mobile login and rejects overflow', async () => {
    const first = await service.openMobileSession(userId, {
      installationId: 'ott-mobile-installation-first',
      platform: 'android',
      name: 'Customer phone',
    });
    expect(first).toMatchObject({
      status: 'active',
      sourceType: 'xtream',
    });
    expect(first.accessToken).toHaveLength(43);
    expect(first.refreshToken).toHaveLength(43);

    const repeated = await service.openMobileSession(userId, {
      installationId: 'ott-mobile-installation-first',
      platform: 'android',
      name: 'Renamed customer phone',
    });
    expect(repeated.deviceId).toBe(first.deviceId);

    await expect(
      service.openMobileSession(userId, {
        installationId: 'ott-mobile-installation-second',
        platform: 'android',
        name: 'Second phone',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DEVICE_LIMIT_REACHED' }),
      status: 409,
    });
  });

  it('revokes the mobile session on logout without releasing the hardware assignment', async () => {
    const installationId = 'ott-mobile-shared-installation';
    const first = await service.openMobileSession(userId, {
      installationId,
      platform: 'android',
      name: 'Shared phone',
    });

    await expect(
      service.closeMobileSession(userId, { installationId }),
    ).resolves.toEqual({ status: 'signed_out' });

    const retained = await database.query<{
      user_id: string | null;
      active_bindings: number;
      active_sessions: number;
    }>(
      `select d.user_id,
              count(distinct sd.id) filter (where sd.revoked_at is null)::integer as active_bindings,
              count(distinct ds.id) filter (where ds.revoked_at is null)::integer as active_sessions
         from app_private.devices d
         left join app_private.subscription_devices sd on sd.device_id = d.id
         left join app_private.device_sessions ds on ds.subscription_device_id = sd.id
        where d.id = $1
        group by d.id`,
      [first.deviceId],
    );
    expect(retained.rows[0]).toEqual({
      user_id: userId,
      active_bindings: 1,
      active_sessions: 0,
    });

    await expect(
      service.openMobileSession(userId, {
        installationId: 'ott-mobile-different-hardware-after-logout',
        platform: 'android',
        name: 'Different phone',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DEVICE_LIMIT_REACHED' }),
      status: 409,
    });
  });

  it('transfers a stale installation owner during authenticated account login', async () => {
    const installationId = 'ott-mobile-stale-owner-installation';
    const first = await service.openMobileSession(userId, {
      installationId,
      platform: 'android',
      name: 'Previously owned phone',
    });
    const previousOwner = '10000000-0000-4000-8000-000000000099';
    await database.query(
      `insert into auth.users (id, email) values ($1, 'previous@example.invalid')`,
      [previousOwner],
    );
    await database.query(
      `insert into app_private.profiles (id) values ($1)`,
      [previousOwner],
    );
    await database.query(
      `update app_private.devices set user_id = $1 where id = $2`,
      [previousOwner, first.deviceId],
    );

    await expect(
      service.openMobileSession(userId, {
        installationId,
        platform: 'android',
        name: 'New account on phone',
      }),
    ).resolves.toMatchObject({ status: 'active', deviceId: first.deviceId });
  });

  it('limits customer-requested hardware switches to five per subscription', async () => {
    for (let switchNumber = 0; switchNumber < 5; switchNumber += 1) {
      const session = await service.openMobileSession(userId, {
        installationId: `ott-switch-installation-${switchNumber}`,
        platform: 'android',
        name: `Switch phone ${switchNumber}`,
      });
      const switched = await service.switchSubscriptionDevice(
        userId,
        session.subscriptionId,
        session.deviceId,
      );
      expect(switched.switchCount).toBe(switchNumber + 1);
      expect(switched.switchesRemaining).toBe(4 - switchNumber);
    }

    const sixth = await service.openMobileSession(userId, {
      installationId: 'ott-switch-installation-sixth',
      platform: 'android',
      name: 'Sixth switch phone',
    });
    await expect(
      service.switchSubscriptionDevice(
        userId,
        sixth.subscriptionId,
        sixth.deviceId,
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'DEVICE_SWITCH_LIMIT_REACHED',
      }),
      status: 409,
    });
  });

  it('reports an expired subscription before evaluating device capacity', async () => {
    await database.query(
      `update app_private.subscriptions
          set starts_at = now() - interval '2 days',
              ends_at = now() - interval '1 day'
        where user_id = $1`,
      [userId],
    );

    await expect(
      service.openMobileSession(userId, {
        installationId: 'expired-subscription-device',
        platform: 'android',
        name: 'Expired subscription phone',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SUBSCRIPTION_INACTIVE' }),
      status: 409,
    });
  });

  it('rotates an authenticated mobile player refresh token', async () => {
    const first = await service.openMobileSession(userId, {
      installationId: 'ott-refresh-installation',
      platform: 'android',
      name: 'Refresh phone',
    });
    const refreshed = await service.refreshMobileSession(userId, {
      installationId: 'ott-refresh-installation',
      refreshToken: first.refreshToken,
    });
    expect(refreshed.accessToken).not.toBe(first.accessToken);
    expect(refreshed.refreshToken).not.toBe(first.refreshToken);
    await expect(
      service.refreshMobileSession(userId, {
        installationId: 'ott-refresh-installation',
        refreshToken: first.refreshToken,
      }),
    ).rejects.toThrow('Invalid or expired player refresh token');
  });
});

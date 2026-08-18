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

  beforeAll(async () => {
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
    service = new DevicesService(
      adapter,
      new PlayerSessionStore(
        new ConfigService({ PLAYER_SESSION_TTL_SECONDS: 120 }),
      ),
      { enqueue: jest.fn() } as unknown as CatalogQueueService,
    );
  });

  afterAll(async () => {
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
});

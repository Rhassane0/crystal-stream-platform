import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { DatabaseService } from '../database/database.service';
import { CustomersService } from './customers.service';

jest.setTimeout(30_000);

describe('CustomersService', () => {
  const userId = '10000000-0000-4000-8000-000000000001';
  let database: PGlite;
  let service: CustomersService;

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
    for (const file of (await readdir(migrationsDirectory))
      .filter((name) => name.endsWith('.sql'))
      .filter((name) => !name.includes('app_download'))
      .sort()) {
      await database.exec(
        await readFile(join(migrationsDirectory, file), 'utf8'),
      );
    }
    await database.exec(
      await readFile(join(root, 'supabase', 'seed.sql'), 'utf8'),
    );
    service = new CustomersService({
      query: (text: string, values: readonly unknown[] = []) =>
        database.query(text, [...values]),
    } as unknown as DatabaseService);
  });

  afterAll(async () => database.close());

  it('returns only the authenticated customer dashboard data', async () => {
    await database.exec(`
      update app_private.plans
         set max_devices = 2
       where id = '20000000-0000-4000-8000-000000000001';

      insert into app_private.devices (
        id, user_id, platform, name, identifier_hash, virtual_mac,
        device_key_hash, claimed_at
      ) values
        (
          '70000000-0000-4000-8000-000000000001',
          '${userId}', 'android', 'Living room phone', decode(repeat('71', 32), 'hex'),
          '02:71:00:00:00:01', decode(repeat('81', 32), 'hex'), now()
        ),
        (
          '70000000-0000-4000-8000-000000000002',
          '${userId}', 'android_tv', 'Living room TV', decode(repeat('72', 32), 'hex'),
          '02:72:00:00:00:02', decode(repeat('82', 32), 'hex'), now()
        );

      insert into app_private.subscription_devices (
        subscription_id, device_id, activated_by_user_id
      ) values
        (
          '60000000-0000-4000-8000-000000000001',
          '70000000-0000-4000-8000-000000000001', '${userId}'
        ),
        (
          '60000000-0000-4000-8000-000000000001',
          '70000000-0000-4000-8000-000000000002', '${userId}'
        );
    `);
    const dashboard = await service.getDashboard(userId);

    expect(dashboard.profile.display_name).toBe('Demo Customer');
    expect(dashboard.subscriptions).toHaveLength(1);
    expect(dashboard.subscriptions[0]).toMatchObject({
      status: 'active',
      plan_name_en: 'Fake Xtream 30-day plan',
      max_devices: 2,
      devices: [
        expect.objectContaining({ name: 'Living room phone' }),
        expect.objectContaining({ name: 'Living room TV' }),
      ],
    });
    expect(dashboard.orders).toHaveLength(1);
    expect(dashboard.orders[0]).toMatchObject({
      status: 'fulfilled',
      currency: 'MAD',
      amount_minor: 9900,
    });

    await expect(
      service.getDashboard('20000000-0000-4000-8000-000000000099'),
    ).resolves.toMatchObject({ subscriptions: [], orders: [] });
  });

  it('reports elapsed subscriptions as expired and excludes their devices', async () => {
    await database.exec(`
      update app_private.subscriptions
         set status = 'active',
             starts_at = now() - interval '2 days',
             ends_at = now() - interval '1 day'
       where id = '60000000-0000-4000-8000-000000000001';
    `);

    const dashboard = await service.getDashboard(userId);

    expect(dashboard.subscriptions[0]).toMatchObject({
      status: 'expired',
      devices: [],
    });
  });
});

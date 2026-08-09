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
    await database.exec(`create role anon nologin; create role authenticated nologin; create schema auth; create table auth.users (id uuid primary key, email text, phone text);`);
    const root = join(__dirname, '..', '..', '..', '..');
    const migrationsDirectory = join(root, 'supabase', 'migrations');
    for (const file of (await readdir(migrationsDirectory)).filter((name) => name.endsWith('.sql')).sort()) {
      await database.exec(await readFile(join(migrationsDirectory, file), 'utf8'));
    }
    await database.exec(await readFile(join(root, 'supabase', 'seed.sql'), 'utf8'));
    service = new CustomersService({
      query: (text: string, values: readonly unknown[] = []) => database.query(text, [...values]),
    } as unknown as DatabaseService);
  });

  afterAll(async () => database.close());

  it('returns only the authenticated customer dashboard data', async () => {
    const dashboard = await service.getDashboard(userId);

    expect(dashboard.profile.display_name).toBe('Demo Customer');
    expect(dashboard.subscriptions).toHaveLength(1);
    expect(dashboard.subscriptions[0]).toMatchObject({ status: 'active', plan_name_en: 'Fake Xtream 30-day plan' });
    expect(dashboard.orders).toHaveLength(1);
    expect(dashboard.orders[0]).toMatchObject({ status: 'fulfilled', currency: 'MAD', amount_minor: 9900 });

    await expect(service.getDashboard('20000000-0000-4000-8000-000000000099')).resolves.toMatchObject({ subscriptions: [], orders: [] });
  });
});

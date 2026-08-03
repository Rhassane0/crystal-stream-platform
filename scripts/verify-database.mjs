import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const root = process.cwd();
const migrationsDirectory = join(root, 'supabase', 'migrations');
const migrationFiles = (await readdir(migrationsDirectory))
  .filter((name) => name.endsWith('.sql'))
  .sort();

if (migrationFiles.length === 0) {
  throw new Error('No Supabase migrations were found');
}

const database = new PGlite();

try {
  await database.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (
      id uuid primary key,
      email text,
      phone text
    );
  `);

  for (const migrationFile of migrationFiles) {
    const migration = await readFile(
      join(migrationsDirectory, migrationFile),
      'utf8',
    );
    await database.exec(migration);
  }

  const seed = await readFile(join(root, 'supabase', 'seed.sql'), 'utf8');
  await database.exec(seed);

  const tables = await database.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'app_private'
    order by table_name
  `);

  if (tables.rows.length < 15) {
    throw new Error(`Expected at least 15 private tables, found ${tables.rows.length}`);
  }

  const unsecuredTables = await database.query(`
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app_private'
      and c.relkind = 'r'
      and (not c.relrowsecurity or not c.relforcerowsecurity)
  `);

  if (unsecuredTables.rows.length > 0) {
    throw new Error(
      `Private tables without forced RLS: ${unsecuredTables.rows
        .map((row) => row.relname)
        .join(', ')}`,
    );
  }

  const plans = await database.query(
    `select code, duration_days, is_active from app_private.plans`,
  );
  if (plans.rows.length !== 1 || plans.rows[0].code !== 'demo_30_days') {
    throw new Error('The local seed plan was not applied correctly');
  }

  process.stdout.write(
    `Verified ${migrationFiles.length} migration(s), ${tables.rows.length} private tables, forced RLS, and seed data.\n`,
  );
} finally {
  await database.close();
}

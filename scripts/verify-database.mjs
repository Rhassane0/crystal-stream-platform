import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const migrationsDirectory = join(root, "supabase", "migrations");
const migrationFiles = (await readdir(migrationsDirectory))
  .filter((name) => name.endsWith(".sql"))
  // Supabase owns the storage schema. PGlite verifies the application schema
  // only; Storage bucket migrations are verified against hosted Supabase.
  .filter((name) => !name.includes("app_download"))
  .sort();

if (migrationFiles.length === 0) {
  throw new Error("No Supabase migrations were found");
}

const database = new PGlite();

try {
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

  for (const migrationFile of migrationFiles) {
    const migration = await readFile(
      join(migrationsDirectory, migrationFile),
      "utf8",
    );
    await database.exec(migration);
  }

  const seed = await readFile(join(root, "supabase", "seed.sql"), "utf8");
  await database.exec(seed);

  const tables = await database.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'app_private'
    order by table_name
  `);

  if (tables.rows.length < 17) {
    throw new Error(
      `Expected at least 17 private tables, found ${tables.rows.length}`,
    );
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
        .join(", ")}`,
    );
  }

  const deviceBindingIndexes = await database.query(`
    select indexname
      from pg_indexes
     where schemaname = 'app_private'
       and tablename = 'subscription_devices'
  `);
  const deviceBindingIndexNames = new Set(
    deviceBindingIndexes.rows.map((row) => row.indexname),
  );
  for (const requiredIndex of [
    "subscription_devices_one_active_pair_idx",
    "subscription_devices_one_active_subscription_idx",
    "subscription_devices_active_capacity_idx",
  ]) {
    if (!deviceBindingIndexNames.has(requiredIndex)) {
      throw new Error(`Missing device binding index: ${requiredIndex}`);
    }
  }
  if (
    deviceBindingIndexNames.has("subscription_devices_one_active_device_idx")
  ) {
    throw new Error(
      "Legacy one-device-per-subscription index is still present",
    );
  }

  const tizenPlatform = await database.query(`
    select 'tizen_tv'::app_private.device_platform::text as platform
  `);
  if (tizenPlatform.rows[0]?.platform !== "tizen_tv") {
    throw new Error("Tizen device platform migration was not applied");
  }
  const platformConstraint = await database.query(`
    select pg_get_constraintdef(oid) as definition
    from pg_constraint
    where conrelid = 'app_private.content_viewing_events'::regclass
      and conname = 'content_viewing_events_platform_check'
  `);
  if (!platformConstraint.rows[0]?.definition.includes("tizen_tv")) {
    throw new Error("Viewing events do not accept the Tizen platform");
  }
  const plans = await database.query(
    `select code, duration_days, is_active from app_private.plans`,
  );
  if (!plans.rows.some((plan) => plan.code === "demo_30_days")) {
    throw new Error("The local seed plan was not applied correctly");
  }

  const fakeSubscription = await database.query(`
    select s.status, c.status as credential_status, o.status as order_status
      from app_private.subscriptions s
      join app_private.iptv_credentials c on c.id = s.credential_id
      join app_private.orders o on o.id = s.order_id
     where s.id = '60000000-0000-4000-8000-000000000001'
  `);
  if (
    fakeSubscription.rows.length !== 1 ||
    fakeSubscription.rows[0].status !== "active" ||
    fakeSubscription.rows[0].credential_status !== "assigned" ||
    fakeSubscription.rows[0].order_status !== "fulfilled"
  ) {
    throw new Error("The fake activation subscription is inconsistent");
  }

  process.stdout.write(
    `Verified ${migrationFiles.length} migration(s), ${tables.rows.length} private tables, forced RLS, plan-based device indexes, fake subscription data, and seed data.\n`,
  );
} finally {
  await database.close();
}

create schema if not exists app_private;

comment on schema app_private is
  'Backend-only application data. This schema must never be exposed through the Supabase Data API.';

revoke all on schema app_private from public, anon, authenticated;
alter default privileges in schema app_private revoke all on tables from public, anon, authenticated;
alter default privileges in schema app_private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema app_private revoke execute on functions from public, anon, authenticated;

create type app_private.device_platform as enum (
  'web',
  'ios',
  'tvos',
  'android',
  'android_tv',
  'fire_tv'
);

create type app_private.iptv_source_type as enum (
  'xtream',
  'm3u',
  'direct_url'
);

create type app_private.credential_status as enum (
  'available',
  'reserved',
  'assigned',
  'active',
  'suspended',
  'expired',
  'quarantined'
);

create type app_private.order_status as enum (
  'pending',
  'awaiting_payment',
  'paid',
  'fulfilling',
  'fulfilled',
  'cancelled',
  'refunded',
  'failed'
);

create type app_private.payment_status as enum (
  'pending',
  'authorized',
  'paid',
  'failed',
  'cancelled',
  'partially_refunded',
  'refunded',
  'disputed'
);

create type app_private.subscription_status as enum (
  'pending',
  'active',
  'suspended',
  'expired',
  'cancelled',
  'refunded'
);

create type app_private.notification_channel as enum ('email', 'whatsapp');
create type app_private.notification_status as enum (
  'pending',
  'processing',
  'sent',
  'delivered',
  'failed',
  'cancelled'
);

create table app_private.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  timezone text not null default 'Africa/Casablanca',
  whatsapp_opt_in_at timestamptz,
  terms_accepted_at timestamptz,
  privacy_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app_private.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_private.profiles (id) on delete cascade,
  platform app_private.device_platform not null,
  name text not null check (char_length(name) between 1 and 120),
  identifier_hash bytea not null,
  token_version integer not null default 1 check (token_version > 0),
  app_version text,
  os_version text,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, identifier_hash)
);

create table app_private.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  name_ar text not null,
  name_en text not null,
  description_ar text,
  description_en text,
  duration_days integer not null check (duration_days > 0),
  max_devices smallint not null default 1 check (max_devices > 0),
  max_connections smallint not null default 1 check (max_connections > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app_private.plan_prices (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references app_private.plans (id) on delete cascade,
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (plan_id, country_code, currency)
);

create table app_private.iptv_providers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  name text not null,
  adapter_type text not null,
  is_active boolean not null default false,
  encrypted_config_ciphertext bytea,
  encrypted_config_iv bytea,
  encrypted_config_auth_tag bytea,
  encryption_key_version smallint check (encryption_key_version is null or encryption_key_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (encrypted_config_ciphertext is null and encrypted_config_iv is null and encrypted_config_auth_tag is null)
    or
    (encrypted_config_ciphertext is not null and octet_length(encrypted_config_iv) = 12 and octet_length(encrypted_config_auth_tag) = 16)
  )
);

create table app_private.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references app_private.profiles (id) on delete set null,
  plan_id uuid not null references app_private.plans (id),
  status app_private.order_status not null default 'pending',
  customer_email text not null,
  customer_phone text,
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor >= 0),
  plan_snapshot jsonb not null,
  checkout_expires_at timestamptz,
  paid_at timestamptz,
  fulfilled_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index orders_user_created_idx on app_private.orders (user_id, created_at desc);
create index orders_status_created_idx on app_private.orders (status, created_at);

create table app_private.iptv_credentials (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references app_private.iptv_providers (id),
  source_type app_private.iptv_source_type not null,
  status app_private.credential_status not null default 'available',
  credential_fingerprint bytea not null unique,
  encrypted_payload_ciphertext bytea not null,
  encrypted_payload_iv bytea not null check (octet_length(encrypted_payload_iv) = 12),
  encrypted_payload_auth_tag bytea not null check (octet_length(encrypted_payload_auth_tag) = 16),
  encryption_key_version smallint not null check (encryption_key_version > 0),
  username_hint text,
  host_hint text,
  provider_expires_at timestamptz,
  reserved_order_id uuid references app_private.orders (id) on delete set null,
  reserved_until timestamptz,
  assigned_at timestamptz,
  batch_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'reserved' and reserved_order_id is not null and reserved_until is not null)
    or status <> 'reserved'
  )
);

create index iptv_credentials_available_idx
  on app_private.iptv_credentials (provider_id, created_at)
  where status = 'available';

create table app_private.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references app_private.orders (id),
  provider text not null,
  provider_payment_id text not null,
  status app_private.payment_status not null default 'pending',
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor >= 0),
  authorized_at timestamptz,
  paid_at timestamptz,
  refunded_amount_minor bigint not null default 0 check (refunded_amount_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_payment_id)
);

create table app_private.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  signature_verified boolean not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique (provider, provider_event_id)
);

create table app_private.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_private.profiles (id),
  order_id uuid not null unique references app_private.orders (id),
  plan_id uuid not null references app_private.plans (id),
  credential_id uuid not null unique references app_private.iptv_credentials (id),
  status app_private.subscription_status not null default 'pending',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  suspended_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index subscriptions_user_status_idx
  on app_private.subscriptions (user_id, status, ends_at desc);

create table app_private.redemption_codes (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  code_hash bytea not null unique,
  encrypted_code_ciphertext bytea not null,
  encrypted_code_iv bytea not null check (octet_length(encrypted_code_iv) = 12),
  encrypted_code_auth_tag bytea not null check (octet_length(encrypted_code_auth_tag) = 16),
  encryption_key_version smallint not null check (encryption_key_version > 0),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_device_id uuid references app_private.devices (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  check (redeemed_at is null or redeemed_device_id is not null)
);

create table app_private.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_private.profiles (id) on delete cascade,
  subscription_id uuid references app_private.subscriptions (id) on delete cascade,
  source_type app_private.iptv_source_type not null,
  name text not null check (char_length(name) between 1 and 120),
  encrypted_source_ciphertext bytea not null,
  encrypted_source_iv bytea not null check (octet_length(encrypted_source_iv) = 12),
  encrypted_source_auth_tag bytea not null check (octet_length(encrypted_source_auth_tag) = 16),
  encryption_key_version smallint not null check (encryption_key_version > 0),
  source_fingerprint bytea not null,
  is_default boolean not null default false,
  is_active boolean not null default true,
  sync_status text not null default 'pending' check (sync_status in ('pending', 'syncing', 'ready', 'failed', 'disabled')),
  last_synced_at timestamptz,
  next_sync_at timestamptz,
  last_sync_error text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_fingerprint)
);

create unique index playlists_one_default_per_user_idx
  on app_private.playlists (user_id)
  where is_default and is_active;

create table app_private.playlist_preferences (
  playlist_id uuid not null references app_private.playlists (id) on delete cascade,
  user_id uuid not null references app_private.profiles (id) on delete cascade,
  favorites jsonb not null default '[]'::jsonb,
  hidden_groups jsonb not null default '[]'::jsonb,
  group_order jsonb not null default '[]'::jsonb,
  parental_controls jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (playlist_id, user_id)
);

create table app_private.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references app_private.profiles (id) on delete set null,
  order_id uuid references app_private.orders (id) on delete set null,
  channel app_private.notification_channel not null,
  template_key text not null,
  destination_ciphertext bytea not null,
  destination_iv bytea not null check (octet_length(destination_iv) = 12),
  destination_auth_tag bytea not null check (octet_length(destination_auth_tag) = 16),
  encryption_key_version smallint not null check (encryption_key_version > 0),
  template_data jsonb not null,
  status app_private.notification_status not null default 'pending',
  attempts smallint not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notification_outbox_pending_idx
  on app_private.notification_outbox (available_at, created_at)
  where status in ('pending', 'failed');

create table app_private.audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_kind text not null check (actor_kind in ('customer', 'admin', 'system')),
  action text not null,
  resource_type text not null,
  resource_id text,
  ip_hash bytea,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_resource_idx
  on app_private.audit_log (resource_type, resource_id, created_at desc);

create function app_private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function app_private.touch_updated_at() from public, anon, authenticated;

create trigger profiles_touch_updated_at before update on app_private.profiles
  for each row execute function app_private.touch_updated_at();
create trigger devices_touch_updated_at before update on app_private.devices
  for each row execute function app_private.touch_updated_at();
create trigger plans_touch_updated_at before update on app_private.plans
  for each row execute function app_private.touch_updated_at();
create trigger plan_prices_touch_updated_at before update on app_private.plan_prices
  for each row execute function app_private.touch_updated_at();
create trigger iptv_providers_touch_updated_at before update on app_private.iptv_providers
  for each row execute function app_private.touch_updated_at();
create trigger orders_touch_updated_at before update on app_private.orders
  for each row execute function app_private.touch_updated_at();
create trigger iptv_credentials_touch_updated_at before update on app_private.iptv_credentials
  for each row execute function app_private.touch_updated_at();
create trigger payments_touch_updated_at before update on app_private.payments
  for each row execute function app_private.touch_updated_at();
create trigger subscriptions_touch_updated_at before update on app_private.subscriptions
  for each row execute function app_private.touch_updated_at();
create trigger playlists_touch_updated_at before update on app_private.playlists
  for each row execute function app_private.touch_updated_at();
create trigger notification_outbox_touch_updated_at before update on app_private.notification_outbox
  for each row execute function app_private.touch_updated_at();

alter table app_private.profiles enable row level security;
alter table app_private.devices enable row level security;
alter table app_private.plans enable row level security;
alter table app_private.plan_prices enable row level security;
alter table app_private.iptv_providers enable row level security;
alter table app_private.orders enable row level security;
alter table app_private.iptv_credentials enable row level security;
alter table app_private.payments enable row level security;
alter table app_private.payment_events enable row level security;
alter table app_private.subscriptions enable row level security;
alter table app_private.redemption_codes enable row level security;
alter table app_private.playlists enable row level security;
alter table app_private.playlist_preferences enable row level security;
alter table app_private.notification_outbox enable row level security;
alter table app_private.audit_log enable row level security;

alter table app_private.profiles force row level security;
alter table app_private.devices force row level security;
alter table app_private.plans force row level security;
alter table app_private.plan_prices force row level security;
alter table app_private.iptv_providers force row level security;
alter table app_private.orders force row level security;
alter table app_private.iptv_credentials force row level security;
alter table app_private.payments force row level security;
alter table app_private.payment_events force row level security;
alter table app_private.subscriptions force row level security;
alter table app_private.redemption_codes force row level security;
alter table app_private.playlists force row level security;
alter table app_private.playlist_preferences force row level security;
alter table app_private.notification_outbox force row level security;
alter table app_private.audit_log force row level security;

comment on table app_private.iptv_credentials is
  'Encrypted IPTV credentials. Plaintext usernames, passwords, hosts, M3U URLs, and direct URLs must never be stored.';
comment on column app_private.payment_events.payload is
  'Sanitized provider webhook payload. Never persist PAN, CVV, access tokens, or unneeded personal data.';

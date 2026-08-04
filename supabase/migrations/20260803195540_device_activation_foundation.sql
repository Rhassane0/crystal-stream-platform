alter table app_private.devices
  alter column user_id drop not null,
  add column virtual_mac text,
  add column device_key_hash bytea,
  add column claimed_at timestamptz,
  add constraint devices_virtual_mac_format_check
    check (virtual_mac is null or virtual_mac ~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$'),
  add constraint devices_identity_pair_check
    check (
      (virtual_mac is null and device_key_hash is null)
      or (virtual_mac is not null and device_key_hash is not null)
    );

create unique index devices_identifier_hash_unique_idx
  on app_private.devices (identifier_hash);

create unique index devices_virtual_mac_unique_idx
  on app_private.devices (virtual_mac)
  where virtual_mac is not null;

create unique index devices_device_key_hash_unique_idx
  on app_private.devices (device_key_hash)
  where device_key_hash is not null;

create table app_private.subscription_devices (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  device_id uuid not null references app_private.devices (id) on delete cascade,
  activated_by_user_id uuid not null references app_private.profiles (id),
  activated_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now(),
  check ((revoked_at is null and revoke_reason is null) or revoked_at is not null)
);

create unique index subscription_devices_one_active_device_idx
  on app_private.subscription_devices (subscription_id)
  where revoked_at is null;

create unique index subscription_devices_one_active_subscription_idx
  on app_private.subscription_devices (device_id)
  where revoked_at is null;

create index subscription_devices_device_history_idx
  on app_private.subscription_devices (device_id, activated_at desc);

create table app_private.device_sessions (
  id uuid primary key default gen_random_uuid(),
  subscription_device_id uuid not null references app_private.subscription_devices (id) on delete cascade,
  token_hash bytea not null unique,
  token_version integer not null default 1 check (token_version > 0),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  check ((revoked_at is null and revoke_reason is null) or revoked_at is not null)
);

create index device_sessions_active_binding_idx
  on app_private.device_sessions (subscription_device_id, expires_at desc)
  where revoked_at is null;

alter table app_private.subscription_devices enable row level security;
alter table app_private.subscription_devices force row level security;
alter table app_private.device_sessions enable row level security;
alter table app_private.device_sessions force row level security;

comment on table app_private.subscription_devices is
  'History of subscription-to-device bindings. Partial unique indexes enforce one active device and one active subscription per device.';

comment on table app_private.device_sessions is
  'Hashed, revocable player sessions. Raw bearer tokens are returned once and are never stored.';

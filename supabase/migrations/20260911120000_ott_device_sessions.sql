alter table app_private.device_sessions
  add column refresh_token_hash bytea,
  add column refresh_token_family_id uuid,
  add column refresh_expires_at timestamptz,
  add column last_refreshed_at timestamptz;

create unique index device_sessions_refresh_token_hash_idx
  on app_private.device_sessions (refresh_token_hash)
  where refresh_token_hash is not null;

create index device_sessions_active_refresh_family_idx
  on app_private.device_sessions (refresh_token_family_id, created_at desc)
  where revoked_at is null and refresh_token_family_id is not null;

comment on column app_private.devices.identifier_hash is
  'One-way application installation fingerprint. Raw platform identifiers are never stored.';

comment on column app_private.device_sessions.refresh_token_hash is
  'SHA-256 hash of the opaque rotating player refresh token. The raw token is returned once.';

comment on column app_private.device_sessions.refresh_token_family_id is
  'Groups refresh-token rotations so reuse can revoke the complete player session family.';

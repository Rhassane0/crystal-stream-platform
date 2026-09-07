alter table app_private.orders
  add column idempotency_key uuid,
  add column request_fingerprint bytea,
  add column payment_provider text,
  add column provider_checkout_id text,
  add column provider_checkout_url text,
  add constraint orders_idempotency_pair_check check (
    (idempotency_key is null and request_fingerprint is null)
    or
    (idempotency_key is not null and octet_length(request_fingerprint) = 32)
  ),
  add constraint orders_payment_provider_check check (
    payment_provider is null or payment_provider ~ '^[a-z][a-z0-9_]{0,31}$'
  );

create unique index orders_user_idempotency_key_idx
  on app_private.orders (user_id, idempotency_key)
  where user_id is not null and idempotency_key is not null;

create unique index orders_provider_checkout_idx
  on app_private.orders (payment_provider, provider_checkout_id)
  where payment_provider is not null and provider_checkout_id is not null;

comment on column app_private.orders.idempotency_key is
  'Client-generated UUID reused for retries of one logical order creation attempt.';
comment on column app_private.orders.request_fingerprint is
  'SHA-256 of the canonical provider-neutral purchase parameters; prevents reusing a key for a different purchase.';
comment on column app_private.orders.provider_checkout_url is
  'Private provider redirect URL returned only to the authenticated owner during idempotent checkout creation.';

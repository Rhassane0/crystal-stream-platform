insert into app_private.plans (
  code,
  name_ar,
  name_en,
  description_ar,
  description_en,
  duration_days,
  max_devices,
  max_connections,
  is_active
)
values (
  'demo_30_days',
  'خطة تجريبية لمدة 30 يومًا',
  '30-day demo plan',
  'بيانات تجريبية محلية فقط، وليست للبيع.',
  'Local development data only; not for sale.',
  30,
  2,
  1,
  false
)
on conflict (code) do nothing;

-- Fake activation data for local tests only. No value below is a real IPTV account.
-- Local browser login: demo@crystal-stream.invalid / LocalDemo!2026
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, reauthentication_token, phone_change,
  phone_change_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '00000000-0000-0000-0000-000000000000',
  '10000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'demo@crystal-stream.invalid',
  '$2a$06$cc9dLDTlG0QI1uXFbYe16uGyozDevxkT39U8jIsAJLA0Wplnx1OAK',
  now(),
  '',
  '',
  '',
  '',
  '',
  '',
  '',
  '',
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
)
on conflict (id) do update set
  instance_id = excluded.instance_id,
  aud = excluded.aud,
  role = excluded.role,
  email = excluded.email,
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = excluded.email_confirmed_at,
  confirmation_token = excluded.confirmation_token,
  recovery_token = excluded.recovery_token,
  email_change_token_new = excluded.email_change_token_new,
  email_change = excluded.email_change,
  email_change_token_current = excluded.email_change_token_current,
  reauthentication_token = excluded.reauthentication_token,
  phone_change = excluded.phone_change,
  phone_change_token = excluded.phone_change_token,
  raw_app_meta_data = excluded.raw_app_meta_data,
  raw_user_meta_data = excluded.raw_user_meta_data,
  updated_at = excluded.updated_at;

insert into auth.identities (
  provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
values (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000001',
    'email', 'demo@crystal-stream.invalid',
    'email_verified', true
  ),
  'email',
  now(),
  now(),
  now()
)
on conflict (provider_id, provider) do update set
  identity_data = excluded.identity_data,
  updated_at = excluded.updated_at;

insert into app_private.profiles (id, display_name, locale)
values ('10000000-0000-4000-8000-000000000001', 'Demo Customer', 'ar')
on conflict (id) do nothing;

insert into app_private.plans (
  id, code, name_ar, name_en, duration_days, max_devices, max_connections, is_active
)
values (
  '20000000-0000-4000-8000-000000000001',
  'fake_xtream_30_days',
  'خطة Xtream تجريبية',
  'Fake Xtream 30-day plan',
  30,
  1,
  1,
  true
)
on conflict (code) do nothing;

insert into app_private.iptv_providers (id, code, name, adapter_type, is_active)
values (
  '30000000-0000-4000-8000-000000000001',
  'fake_provider',
  'Fake local provider',
  'xtream',
  true
)
on conflict (code) do nothing;

insert into app_private.orders (
  id, user_id, plan_id, status, customer_email, locale, currency,
  amount_minor, plan_snapshot, paid_at, fulfilled_at
)
values (
  '40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'fulfilled',
  'demo@crystal-stream.invalid',
  'ar',
  'MAD',
  9900,
  '{"code":"fake_xtream_30_days","fake":true}'::jsonb,
  now(),
  now()
)
on conflict (id) do nothing;

insert into app_private.iptv_credentials (
  id, provider_id, source_type, status, credential_fingerprint,
  encrypted_payload_ciphertext, encrypted_payload_iv,
  encrypted_payload_auth_tag, encryption_key_version,
  username_hint, host_hint, provider_expires_at, assigned_at, metadata
)
values (
  '50000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  'xtream',
  'assigned',
  decode(repeat('11', 32), 'hex'),
  decode(repeat('22', 32), 'hex'),
  decode(repeat('33', 12), 'hex'),
  decode(repeat('44', 16), 'hex'),
  1,
  'fake-user',
  'https://fake-iptv.invalid',
  now() + interval '60 days',
  now(),
  '{"fake":true,"never_contact":true}'::jsonb
)
on conflict (id) do nothing;

insert into app_private.subscriptions (
  id, user_id, order_id, plan_id, credential_id, status, starts_at, ends_at
)
values (
  '60000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  'active',
  now(),
  now() + interval '30 days'
)
on conflict (id) do nothing;

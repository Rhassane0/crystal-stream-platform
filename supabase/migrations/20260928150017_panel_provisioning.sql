-- A plan is mapped explicitly before the API may ask Neo4K to create a line.
create table app_private.panel_plan_mappings (
  plan_id uuid primary key references app_private.plans(id) on delete cascade,
  bouquet_id text not null check (bouquet_id ~ '^[0-9]+$'),
  duration_months smallint not null check (duration_months in (1, 3, 6, 12)),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The API deliberately permits only one automatic create attempt per paid
-- order. Neo4K does not document idempotent creation or lookup by our order ID.
-- An uncertain outcome requires human reconciliation before another call.
create table app_private.panel_provisioning_attempts (
  order_id uuid primary key references app_private.orders(id),
  status text not null check (status in ('requested', 'uncertain', 'completed')),
  panel_user_id text,
  credential_id uuid unique references app_private.iptv_credentials(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'completed' or (panel_user_id is not null and credential_id is not null))
);

create index panel_provisioning_attempts_status_idx
  on app_private.panel_provisioning_attempts(status, created_at);

alter table app_private.panel_plan_mappings enable row level security;
alter table app_private.panel_plan_mappings force row level security;
alter table app_private.panel_provisioning_attempts enable row level security;
alter table app_private.panel_provisioning_attempts force row level security;

revoke all on app_private.panel_plan_mappings from anon, authenticated;
revoke all on app_private.panel_provisioning_attempts from anon, authenticated;

-- Demo-only selling terms supplied by the project owner. These are shown only
-- when PANEL_CHECKOUT_ENABLED is explicitly enabled with Stripe test mode.
insert into app_private.plans
  (code, name_ar, name_en, description_en, duration_days,
   max_devices, max_connections, is_active)
values
  ('nova_1_month', 'شهر واحد', 'One month', 'Demo-priced monthly plan', 30, 1, 1, true),
  ('nova_3_months', 'ثلاثة أشهر', 'Three months', 'Demo-priced plan', 90, 1, 1, true),
  ('nova_6_months', 'ستة أشهر', 'Six months', 'Demo-priced plan', 180, 1, 1, true),
  ('nova_12_months', 'سنة كاملة', 'Twelve months', 'Demo-priced plan', 365, 1, 1, true)
on conflict (code) do nothing;

insert into app_private.plan_prices
  (plan_id, country_code, currency, amount_minor, is_active)
select p.id, null, 'SAR', demo.amount_minor, true
  from (values
    ('nova_1_month', 800::bigint),
    ('nova_3_months', 1800::bigint),
    ('nova_6_months', 3200::bigint),
    ('nova_12_months', 5000::bigint)
  ) as demo(code, amount_minor)
  join app_private.plans p on p.code = demo.code
on conflict (plan_id, country_code, currency) do nothing;

insert into app_private.panel_plan_mappings
  (plan_id, bouquet_id, duration_months, enabled)
select p.id, '46576', demo.months, true
  from (values
    ('nova_1_month', 1::smallint),
    ('nova_3_months', 3::smallint),
    ('nova_6_months', 6::smallint),
    ('nova_12_months', 12::smallint)
  ) as demo(code, months)
  join app_private.plans p on p.code = demo.code
on conflict (plan_id) do nothing;

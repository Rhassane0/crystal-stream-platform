create table app_private.catalog_sync_runs (
  job_id text primary key,
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed')),
  attempts smallint not null default 0 check (attempts >= 0),
  provider text,
  item_count integer,
  available_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index catalog_sync_runs_subscription_idx on app_private.catalog_sync_runs (subscription_id, created_at desc);
create index catalog_sync_runs_status_idx on app_private.catalog_sync_runs (status, available_at);
create trigger catalog_sync_runs_touch_updated_at before update on app_private.catalog_sync_runs for each row execute function app_private.touch_updated_at();
alter table app_private.catalog_sync_runs enable row level security;
alter table app_private.catalog_sync_runs force row level security;
comment on table app_private.catalog_sync_runs is 'Durable provider catalog refresh attempts. Never stores IPTV credentials or stream URLs.';

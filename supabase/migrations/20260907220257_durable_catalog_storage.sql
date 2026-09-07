create table app_private.catalog_snapshots (
  subscription_id uuid primary key references app_private.subscriptions (id) on delete cascade,
  generation_id uuid not null,
  provider text not null check (provider in ('xtream', 'm3u')),
  fetched_at timestamptz not null,
  item_count integer not null default 0 check (item_count >= 0),
  category_count integer not null default 0 check (category_count >= 0),
  updated_at timestamptz not null default now()
);

create table app_private.catalog_categories (
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  generation_id uuid not null,
  kind text not null check (kind in ('live', 'vod', 'series')),
  category_id text not null,
  name text not null,
  item_count integer check (item_count is null or item_count >= 0),
  ordinal integer not null check (ordinal >= 0),
  primary key (subscription_id, generation_id, kind, category_id)
);

create table app_private.catalog_items (
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  generation_id uuid not null,
  kind text not null check (kind in ('live', 'vod', 'series')),
  item_id text not null,
  category_id text,
  title text not null,
  logo_url text,
  description text,
  release_year text,
  stream_url_ciphertext bytea,
  stream_url_iv bytea,
  stream_url_auth_tag bytea,
  stream_url_key_version smallint,
  ordinal integer not null check (ordinal >= 0),
  primary key (subscription_id, generation_id, kind, item_id),
  check (
    (stream_url_ciphertext is null and stream_url_iv is null and stream_url_auth_tag is null and stream_url_key_version is null)
    or
    (stream_url_ciphertext is not null and stream_url_iv is not null and stream_url_auth_tag is not null and stream_url_key_version is not null)
  )
);

create index catalog_categories_page_idx
  on app_private.catalog_categories (subscription_id, generation_id, kind, ordinal);
create index catalog_items_page_idx
  on app_private.catalog_items (subscription_id, generation_id, kind, category_id, ordinal);
create index catalog_items_title_search_idx
  on app_private.catalog_items (subscription_id, generation_id, kind, lower(title) text_pattern_ops);

create table app_private.performance_samples (
  id bigint generated always as identity primary key,
  metric text not null check (metric in ('login', 'home_load', 'category_load', 'catalog_sync', 'playback_start')),
  duration_ms integer not null check (duration_ms >= 0 and duration_ms <= 3600000),
  outcome text not null check (outcome in ('success', 'failure', 'preparing', 'stale')),
  provider text,
  platform text,
  created_at timestamptz not null default now()
);

create index performance_samples_metric_time_idx
  on app_private.performance_samples (metric, created_at desc);

alter table app_private.catalog_snapshots enable row level security;
alter table app_private.catalog_snapshots force row level security;
alter table app_private.catalog_categories enable row level security;
alter table app_private.catalog_categories force row level security;
alter table app_private.catalog_items enable row level security;
alter table app_private.catalog_items force row level security;
alter table app_private.performance_samples enable row level security;
alter table app_private.performance_samples force row level security;

comment on table app_private.catalog_items is
  'Durable private catalog metadata. Credential-bearing stream URLs are AES-GCM encrypted by the API.';
comment on table app_private.performance_samples is
  'Low-cardinality operational timings; never stores account, device, credential, URL, title, or subscription identifiers.';

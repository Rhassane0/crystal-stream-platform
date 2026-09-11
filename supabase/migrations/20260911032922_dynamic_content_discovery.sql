create table app_private.catalog_item_discovery (
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  kind text not null check (kind in ('live', 'vod', 'series')),
  item_id text not null,
  first_discovered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (subscription_id, kind, item_id)
);

create table app_private.content_viewing_events (
  event_id uuid primary key,
  user_id uuid not null references app_private.profiles (id) on delete cascade,
  device_id uuid not null references app_private.devices (id) on delete cascade,
  subscription_id uuid not null references app_private.subscriptions (id) on delete cascade,
  kind text not null check (kind in ('vod', 'series')),
  item_id text not null,
  started boolean not null default false,
  watch_seconds integer not null default 0 check (watch_seconds between 0 and 120),
  position_ms bigint not null default 0 check (position_ms >= 0),
  duration_ms bigint check (duration_ms is null or duration_ms > 0),
  completed boolean not null default false,
  platform text not null check (platform in ('android', 'android_tv', 'ios')),
  occurred_at timestamptz not null default now()
);

insert into app_private.catalog_item_discovery
  (subscription_id, kind, item_id, first_discovered_at, last_seen_at)
select i.subscription_id, i.kind, i.item_id, s.fetched_at, s.fetched_at
  from app_private.catalog_items i
  join app_private.catalog_snapshots s
    on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
on conflict (subscription_id, kind, item_id) do nothing;

create index catalog_item_discovery_latest_idx
  on app_private.catalog_item_discovery (subscription_id, first_discovered_at desc)
  where kind in ('vod', 'series');
create index content_viewing_events_trending_idx
  on app_private.content_viewing_events (subscription_id, occurred_at desc, kind, item_id);
create index content_viewing_events_personal_idx
  on app_private.content_viewing_events (user_id, subscription_id, occurred_at desc);

alter table app_private.catalog_item_discovery enable row level security;
alter table app_private.catalog_item_discovery force row level security;
alter table app_private.content_viewing_events enable row level security;
alter table app_private.content_viewing_events force row level security;

comment on table app_private.catalog_item_discovery is
  'Stable first-seen timestamps retained across replaceable catalog generations; powers Recently Added.';
comment on table app_private.content_viewing_events is
  'Private, authenticated, idempotent playback checkpoints used for popularity and personalized recommendations.';

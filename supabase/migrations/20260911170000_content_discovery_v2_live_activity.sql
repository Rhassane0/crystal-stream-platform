alter table app_private.content_viewing_events
  drop constraint if exists content_viewing_events_kind_check;

alter table app_private.content_viewing_events
  add constraint content_viewing_events_kind_check
  check (kind in ('live', 'vod', 'series'));

comment on table app_private.content_viewing_events is
  'Private, authenticated, idempotent playback checkpoints for live, VOD, and series popularity plus personalized recommendations.';

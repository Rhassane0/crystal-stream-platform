alter table app_private.content_viewing_events
  drop constraint content_viewing_events_platform_check;
alter table app_private.content_viewing_events
  add constraint content_viewing_events_platform_check
  check (platform in ('android', 'android_tv', 'ios', 'tizen_tv'));

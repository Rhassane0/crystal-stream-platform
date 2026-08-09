alter table app_private.payment_events
  add column processing_started_at timestamptz;

create index payment_events_unprocessed_idx
  on app_private.payment_events (received_at)
  where processed_at is null;

comment on column app_private.payment_events.processing_started_at is
  'Worker claim timestamp. Stale claims are eligible for retry.';

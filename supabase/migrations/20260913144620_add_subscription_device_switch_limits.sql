alter table app_private.subscriptions
  add column device_switch_count smallint not null default 0,
  add column last_device_switch_at timestamptz,
  add constraint subscriptions_device_switch_count_check
    check (device_switch_count between 0 and 5);

comment on column app_private.subscriptions.device_switch_count is
  'Customer-requested hardware replacements used by this subscription. Account changes on the same installation do not consume this allowance.';

comment on column app_private.subscriptions.last_device_switch_at is
  'Timestamp of the latest customer-requested hardware replacement.';

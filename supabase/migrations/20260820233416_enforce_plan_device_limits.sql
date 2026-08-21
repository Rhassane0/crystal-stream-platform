drop index app_private.subscription_devices_one_active_device_idx;

create unique index subscription_devices_one_active_pair_idx
  on app_private.subscription_devices (subscription_id, device_id)
  where revoked_at is null;

create index subscription_devices_active_capacity_idx
  on app_private.subscription_devices (subscription_id, activated_at, id)
  where revoked_at is null;

comment on table app_private.subscription_devices is
  'History of subscription-to-device bindings. The API locks the subscription row and enforces plans.max_devices transactionally; partial indexes prevent duplicate active bindings and keep one active subscription per device.';

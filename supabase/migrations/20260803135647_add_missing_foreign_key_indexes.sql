-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

CREATE INDEX audit_log_actor_user_idx ON app_private.audit_log (actor_user_id);

CREATE INDEX iptv_credentials_reserved_order_idx ON app_private.iptv_credentials (reserved_order_id)
  WHERE reserved_order_id IS NOT NULL;

CREATE INDEX notification_outbox_user_idx ON app_private.notification_outbox (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX notification_outbox_order_idx ON app_private.notification_outbox (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX orders_plan_idx ON app_private.orders (plan_id);

CREATE INDEX payments_order_idx ON app_private.payments (order_id);

CREATE INDEX playlist_preferences_user_idx ON app_private.playlist_preferences (user_id);

CREATE INDEX playlists_subscription_idx ON app_private.playlists (subscription_id)
  WHERE subscription_id IS NOT NULL;

CREATE INDEX redemption_codes_device_idx ON app_private.redemption_codes (redeemed_device_id)
  WHERE redeemed_device_id IS NOT NULL;

CREATE INDEX redemption_codes_subscription_idx ON app_private.redemption_codes (subscription_id);

CREATE INDEX subscriptions_plan_idx ON app_private.subscriptions (plan_id);

-- Separate enum extension from migrations that consume the added value.
alter type app_private.device_platform add value if not exists 'tizen_tv';

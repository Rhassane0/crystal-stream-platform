-- Abandoned checkouts leaked inventory.
--
-- reserveForCheckout sets status='reserved' with a reserved_until window, but
-- nothing ever read reserved_until to undo it: the allocation query only looks
-- at status='available', and the sole reclaim path was the credential re-import
-- upsert. A buyer who opened checkout and closed the tab took that credential
-- out of circulation permanently.
--
-- The sweep that fixes this lives in InventoryService.releaseExpiredReservations.
-- This index keeps it cheap enough to run opportunistically on every checkout,
-- which avoids needing a scheduled job on serverless.
create index if not exists iptv_credentials_expired_reservation_idx
  on app_private.iptv_credentials (reserved_until)
  where status = 'reserved';

-- The allocation query filters on provider_expires_at and orders by
-- (provider_expires_at nulls last, created_at), but the only partial index was
-- iptv_credentials_available_idx on (provider_id, created_at). The ordering was
-- therefore never index-served, so every checkout paid for a sort while holding
-- a row lock. This matches the query's actual shape.
create index if not exists iptv_credentials_allocation_idx
  on app_private.iptv_credentials (provider_expires_at nulls last, created_at)
  where status = 'available';

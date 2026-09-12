# +Nova data model requirements

Status: accepted product scope. The hosted staging schema implements the foundation; items marked partial or missing require later migrations and application work before production.

## Security and ownership rules

- Supabase Auth owns website identities and password hashes. +Nova must never store a user's plaintext password or a second password hash.
- Mobile and TV playback clients use Supabase account login, silently bind a generated installation identity, and receive short-lived revocable player sessions backed by rotating long-lived refresh tokens. Virtual MAC/Device Key endpoints remain only for temporary legacy-client compatibility.
- A Virtual MAC is a display/lookup identifier, not proof of possession. Store the Device Key and installation identifier only as hashes.
- Xtream passwords and credential-bearing M3U/direct URLs must be recoverable by the server, so store them with authenticated encryption. Keep encryption keys outside Postgres, client apps, logs, and Git.
- Browser/mobile roles receive no direct access to `app_private`; the API enforces ownership and business rules.
- Local fake seed data must never be applied to staging or production.

## Required records and current coverage

| Requirement | Current coverage | Required follow-up |
| --- | --- | --- |
| Website users and login | Supabase Auth plus `profiles` | Production email delivery, recovery, optional MFA, admin-role model, account deletion flow |
| Profile and consent | Locale/timezone and acceptance timestamps exist | Add versioned consent ledger for Terms/Privacy versions and withdrawal where applicable |
| Plans and prices | `plans`, `plan_prices` | Admin publishing workflow and immutable snapshots on purchase |
| Orders and payments | `orders`, `payments`, `payment_events` | Complete refunds, chargebacks, disputes, reconciliation, and webhook operations |
| IPTV inventory | `iptv_providers`, encrypted `iptv_credentials` | Admin import batches, validation status/history, key rotation runbook, provider-expiry reconciliation |
| Subscriptions | `subscriptions` | Renewal/extension history, grace periods, suspension reasons, refund/cancellation effects |
| Device identity | `devices` with Virtual MAC, identifier hash, Device Key hash | Add replacement counters/cooldowns and user-visible device naming/history |
| Subscription-device binding | `subscription_devices` with activation/revocation history; the API now locks the subscription and enforces each plan's `max_devices`, replacing the oldest active device only at capacity | Add customer-controlled removal/naming and configurable replacement cooldowns |
| Activation security | Device Key verification plus Redis-backed activation/session/bootstrap throttling with hashed rate-limit subjects | Add bounded durable attempt records, IP hashes, adaptive lockouts, and alerts |
| Player sessions | Hashed/revocable `device_sessions` | Enforce `max_connections`, add active stream leases, stale-session cleanup, and immediate global revocation |
| Playlist sources | Encrypted `playlists`; managed credential relation exists | Decide production policy for bring-your-own Xtream/M3U and explicit cloud-sync consent |
| Favorites/settings | `playlist_preferences` JSON | Normalize favorites, hidden groups, and per-title resume progress when sync/query volume requires it |
| Catalog operations | `catalog_sync_runs` and cache layer | Provider health history, retry state, capacity metrics, and cache invalidation; do not duplicate huge catalogs per user |
| Discovery and recommendations | Stable `catalog_item_discovery` first-seen records plus private `content_viewing_events`; live Trending/Latest/Recommended V1 queries | Define event retention/rollups, recommendation explainability controls, and privacy/export/deletion policy before production |
| Notifications | Encrypted `notification_outbox` | Template versions, delivery preferences, unsubscribe/consent rules, provider retention cleanup |
| Audit/security history | Append-oriented `audit_log` | Define event taxonomy, retention period, admin viewer, export, and tamper/erasure policy |
| Data lifecycle | Cascades cover several owner records | Document retention by record type, anonymization, account export/deletion, backups, and legal holds |
| Administration | Business tables exist | Add separate administrator authorization, least-privilege operations, approval for sensitive credential actions |

## Device replacement behavior

1. A new install generates a stable installation identity. Compatibility identifiers (Virtual MAC and Device Key) may also be derived internally but are not shown in the current OTT login UI.
2. The signed-in customer activates that device from the website.
3. The API checks the subscription's device allowance and replacement policy in one database transaction.
4. If replacement is allowed, the selected previous binding and all associated player/stream sessions are revoked.
5. The historical binding remains for customer support and abuse investigation; it is not treated as an active device.
6. Factory reset, cleared app data, or reinstallation is handled as replacement, not by trying to recover a hardware MAC.

## IPTV source modes

- **Managed subscription:** inventory is assigned after purchase/fulfillment. The app receives no reusable Xtream password or full credential-bearing M3U URL.
- **Bring your own playlist:** credentials may remain encrypted locally on the device. Cloud synchronization must be an explicit product feature with customer consent, server-side encryption, deletion controls, and no credential logging.

The debug Xtream/M3U preview is not automatically a production product commitment. Release behavior must explicitly select one or both modes.

## Environment policy

- Local Supabase plus Docker remains the reproducible development/test environment for migrations, fake fixtures, destructive resets, and offline work.
- Hosted staging is used for cloud Auth, silent account-to-device registration, legacy activation compatibility, integration tests, and real-device QA.
- Hosted production is a separate future project with no fake seed data and stricter secrets, email, network, backup, monitoring, and retention controls.
- Docker does not need to run continuously. When application runtime is configured for hosted staging, it can be stopped to free CPU/RAM and started only for local database work.

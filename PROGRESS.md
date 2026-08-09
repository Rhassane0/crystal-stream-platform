# Crystal Stream Progress

## Completed Tasks
- Built the current web prototype around `apps/web/public/crystal-stream.html` with pages for downloads, manage playlist/device activation, support, legal, and contact.
- Added Android mobile prototype using a WebView that loads `apps/android/app/src/main/assets/crystal_stream_mobile.html`.
- Added device identity logic so each Android install exposes a stable Virtual MAC and Device Key.
- Added backend device activation foundation with API routes for device bootstrap, activation, and session polling.
- Added Supabase/Postgres migration and fake seed data for testing subscription activation without real IPTV credentials.
- Verified core DB/API activation flow with fake data and confirmed the emulator can run the mobile UI.
- Added Supabase JWT verification to the NestJS API. Device activation and player-session issuance now require a customer bearer token and are bound to that token's user ID.
- Kept `x-demo-user-id` support only for explicitly enabled local development; it is rejected in production. Added API tests for valid JWT validation and prevention of cross-account device-session issuance.
- Connected the web device-management page to Supabase email/password sign-in and sign-up. It retrieves the Supabase access token from the browser session and sends it as a bearer token when activating a device.
- Connected the Android prototype to native Supabase email/password sign-in outside the WebView. The native client passes the access token to the protected device-session endpoint; the WebView receives no credential bridge.
- Increased the waiting-for-activation retry interval from 5 seconds to 30 seconds to limit unnecessary control-plane load until the Redis session/heartbeat layer is implemented.
- Removed the hard-coded demo-user header from the public web template. Its activation form now directs customers to the authenticated device-management page.
- Added a protected customer dashboard API at `GET /v1/me/dashboard`. It returns only the authenticated customer's non-sensitive profile, subscription status/history, active device summary, and latest 50 orders.
- Added the web customer dashboard at `/dashboard` with Arabic/English presentation, subscription expiry/status, active-device state, purchase history, currency formatting, device activation navigation, password reset, and sign-out.
- Successful web sign-in now opens the dashboard. Sign-up supports email-confirmation redirects, logged-out customers can request password reset, and `/reset-password` completes the password update.
- Added Android Keystore-backed AES-GCM storage for Supabase access and refresh tokens. Android sessions now survive app restarts without storing plaintext tokens in preferences.
- Added automatic Android refresh-token rotation before access-token expiry and after an API authentication rejection. Rotated access/refresh tokens replace the previous encrypted session atomically.
- Added native Android sign-out that attempts Supabase server revocation, always clears the encrypted local session, cancels stale polling generations, and returns to sign-in.
- Changed the protected device-session endpoint to return `409 Conflict` while a valid customer/device is waiting for activation, reserving `401` for authentication refresh handling. Android now polls activation every 30 seconds without confusing it with an expired customer token.
- Added production authentication configuration enforcement: Supabase and optional JWKS URLs must use HTTPS, local symmetric JWT secrets are forbidden, and demo authentication cannot be enabled when `NODE_ENV=production`.
- Added HTTP-level authorization tests for the customer dashboard. Anonymous, forged-token, and demo-header requests are rejected; a valid signed customer token scopes the dashboard lookup to its verified subject and email.
- Fixed the API end-to-end runner for the ESM JWT library and updated the stale root-health expectation. API unit and HTTP end-to-end suites now run independently and pass.
- Added the first Redis session slice with `ioredis`: atomic per-account active-session pointers, short-lived hashed player-session records, hard subscription-expiry checks, heartbeat TTL refresh, and immediate cached revocation when a device is replaced.
- Added `POST /v1/device-sessions/heartbeat`, protected by a player-session guard and designed to validate/refresh from Redis without a PostgreSQL lookup. Local development and unit tests use an explicit in-memory fallback when `REDIS_URL` is absent; production configuration now requires a Redis URL.
- Added Redis/in-memory session replacement and revocation tests. API typecheck and all 24 unit tests pass after the session-layer changes.
- Added atomic per-account rate limiting for device activation, player-session issuance, and player heartbeats. Redis-backed rate-limit failures return 503 rather than silently bypassing protection; local/test fallback remains deterministic in memory.
- Added rate-limit and configured-Redis outage tests. API typecheck, 26 unit tests, and 3 HTTP end-to-end tests pass after this checkpoint.
- Added session-store operational status to `/v1/health/ready`, including Redis availability or explicit local-memory fallback and session validation/activation/revocation/rate-limit counters.
- Added a 2,000-concurrent heartbeat validation smoke test for the local session path and disabled Redis reconnect loops in tests/configured outage scenarios.
- Added `/v1/health/metrics` with Prometheus-compatible session-store availability, backend, TTL, and operation-counter metrics. The metrics test confirms that session tokens and account identifiers are never exported.
- Added the first real provider adapter: `XtreamProviderAdapter` validates Xtream credentials, fetches live/VOD/series categories and entries, applies timeouts/no-redirect requests, and normalizes them into one catalog contract.
- Added authenticated `GET /v1/device-sessions/catalog`. It scopes the active subscription to the player session's account, decrypts the IPTV credential only inside the API, and delegates provider-specific catalog work without exposing the credential vault.
- Added mocked Xtream and catalog-service tests; no real IPTV subscription is required for this stage.
- Added Android catalog and heartbeat models plus authenticated `BackendApiClient` methods. After device-session issuance, Android fetches the normalized catalog and maintains the player session with heartbeat calls; the player token remains native-memory-only and the WebView receives only catalog counts.
- Replaced the mobile WebView's active live/VOD/series rows with display-safe normalized catalog metadata when the API catalog is available; the existing demo rows now act only as offline/empty fallback content.
- Added native Media3/ExoPlayer playback for playable live and VOD catalog entries through a full-screen `PlayerView`. The WebView sends only an item ID through a narrow bridge; provider stream URLs remain in native memory and are never injected into JavaScript.
- Added player-session-scoped Xtream series details at `GET /v1/device-sessions/catalog/series/:seriesId`. Seasons and episodes are normalized with safe container extensions and native-only playable episode URLs.
- Connected Android series selection to native episode retrieval and playback. Added Media3 buffering indication, playback-error recovery, and automatic pause when the app enters the background.
- Increased the PGlite customer-dashboard test timeout to match the existing integration-test timeout because migration setup can exceed Jest's 5-second default on slower runs.
- Added `M3uProviderAdapter` with a 10 MiB bounded downloader, timeout/no-redirect behavior, HTTP(S)-only stream validation, stable hashed IDs, `#EXTINF` title/logo/group parsing, and malformed-entry skipping. M3U catalogs now route through the same normalized catalog endpoint as Xtream.
- Added `CatalogCacheService`: fresh normalized snapshots are cached for 5 minutes, stale snapshots are retained for 30 minutes for provider-outage fallback, Redis is used when configured, and local tests use an in-memory fallback.
- Catalog cache tests cover fresh/stale reads and unknown subscriptions. The API suite now passes 36 unit tests after this synchronization checkpoint.
- Added idempotent catalog refresh locking with Redis `SET NX` and a short TTL, preventing duplicate refreshes for the same subscription across API instances. Added `CatalogSyncService` as the worker-facing refresh boundary and per-subscription provider success/failure health state.
- Added a Redis-backed catalog sync queue and worker using the existing `ioredis` dependency. Device-session issuance enqueues a deduplicated refresh job; successful jobs schedule the next five-minute refresh, failures retry with exponential backoff up to five attempts, and the worker is disabled when Redis is not configured.
- Added durable `app_private.catalog_sync_runs` persistence for queued/running/succeeded/failed attempts, retry counts, provider/item summaries, timestamps, and bounded error text. Status writes are best-effort so a database status outage does not stop provider refresh execution.
- No public operator endpoint was added because the API does not yet have an admin authorization model; exposing sync status will wait for the admin-auth/dashboard boundary.
- Confirmed project direction: operational catalog/queue status will be consumed by the owner-provided control panel later; no admin dashboard is planned for the customer web interface.
- Added a provider-neutral payment webhook inbox. Verified events are size-bounded and idempotently inserted into the existing `payment_events` table; provider-specific signature verification and payment mapping remain intentionally unimplemented until the owner selects a payment method.
- Added provider-independent `AuditLogService` writing to the existing audit table. Metadata is recursively sanitized for passwords, tokens, secrets, ciphertext, auth tags, and private keys; metadata and user-agent lengths are bounded and covered by tests.
- Added bounded database configuration: `DB_POOL_MAX` defaults to 10 and `DB_QUERY_TIMEOUT_MS` defaults to 15 seconds; both are applied to PostgreSQL pool/query/statement settings and validated by configuration tests.
- Added `DB_LOCK_TIMEOUT_MS` (default 5 seconds) to bound PostgreSQL lock waits, and added Fastify `x-request-id` response correlation for API request tracing.

## Execution Order Alignment
- Phase 1 — Foundation: session hashes, account ownership indexes, TTLs, Lua activation, Redis guards, heartbeat refresh, rate limiting, Prometheus metrics, and request ID correlation are implemented. Redis high availability deployment and heartbeat coalescing remain deployment/observability work.
- Phase 2 — Database protection: smaller configurable pools, query/statement timeouts, and lock timeouts are implemented. Pooler transaction mode, index/lock review, activation/fulfillment load tests, and production tuning remain.
- Phase 3 — Provider resilience: Xtream and M3U adapters, bounded requests, stale-cache rules, catalog synchronization, refresh locks, and provider health tracking are implemented. Circuit breakers, bulkheads, token prefetching, and provider failure/load tests remain.
- Phase 4 — Asynchronous processing: a Redis-backed durable catalog queue, retries, deduplication, PostgreSQL sync-run persistence, payment-event idempotency, and audit logging are implemented. BullMQ was not used because this workspace blocks its native build dependency; transactional outbox, dead letters, replay tools, and separate worker deployment remain.
- Phase 5 — Client optimization: authenticated catalog data, native token handling, Media3/ExoPlayer live/VOD/series playback, buffering, error recovery, and background pause are implemented. Video-start measurement, token-refresh coordination metrics, Android TV focus, and low-memory optimization remain.
- Phase 6 — Capacity validation: not started. Requires k6 traffic tests, Redis/provider/PostgreSQL failure tests, p95/p99 tuning, capacity limits, and scaling runbooks.

## Current State
- Branch: `main`.
- Current work is uncommitted. Do not overwrite or discard existing local changes.
- Modified/new areas:
  - `apps/web/public/crystal-stream.html`: web template with manage playlist/device activation changes.
  - `apps/web/public/crystal-stream-mobile.html`: browser preview of mobile UI.
  - `apps/web/src/app/manage-playlist/page.tsx`: Supabase customer sign-in/sign-up and authenticated device activation.
  - `apps/web/src/app/dashboard/page.tsx`: authenticated subscription, device, and order-history dashboard.
  - `apps/web/src/app/reset-password/page.tsx`: password recovery completion page.
  - `apps/web/src/lib/supabase/browser.ts`: browser-only Supabase client factory.
  - `apps/android/app/src/main/assets/crystal_stream_mobile.html`: actual Android WebView mobile UI.
  - `apps/android/app/src/main/java/com/example/mediaplayer/MainActivity.kt`: loads mobile UI, injects device identity, performs native sign-in, and polls the protected API.
  - `apps/android/app/src/main/java/com/example/mediaplayer/auth/SecureAuthSessionStore.kt`: Android Keystore AES-GCM session encryption and recovery.
  - `apps/android/core/network/`: authenticated API request support and Supabase password-grant client.
  - `apps/android/core/model/`: normalized catalog and player-heartbeat response models.
  - `apps/android/app/src/main/java/com/example/mediaplayer/device/`: stable device identity generation.
  - `apps/api/src/devices/`: backend activation/session and database-free heartbeat logic.
  - `apps/api/src/sessions/`: Redis-backed player sessions, active-account indexes, heartbeat guard, and local/test fallback.
  - `apps/api/src/iptv/`: encrypted credential vault, normalized catalog types, Xtream adapter, and player-session-scoped catalog endpoint.
  - `apps/api/src/auth/`: Supabase JWT verification and customer request guard.
  - `apps/api/src/customers/`: protected customer dashboard endpoint and customer-data isolation test.
  - `apps/api/src/config/environment.ts`: optional local Supabase JWT secret configuration.
  - `apps/api/test/customer-auth.e2e-spec.ts`: HTTP authorization boundary coverage for customer data.
  - `.env.example`: documents local JWT verification plus optional local Redis and player-session TTL settings.
  - `supabase/migrations/20260803195540_device_activation_foundation.sql`: device activation schema.
  - `supabase/seed.sql`: fake test IPTV subscription data.

## Next Steps
1. Finish Phase 1/2 validation: Redis HA/failover, heartbeat coalescing, trace correlation, pooler transaction mode, index/lock review, and activation/fulfillment load tests.
2. Finish Phase 3 resilience: circuit breaker, bulkhead limits, provider failure tests, and token prefetching where provider behavior requires it.
3. Finish Phase 4 operations: transactional outbox, dead-letter/replay handling, durable payment-event processing, credential provisioning, and notifications. Payment-provider adapter work waits for the owner's selected method.
4. Finish Phase 5 client optimization: video-start timing, refresh coordination metrics, Android TV focus, and low-memory behavior.
5. Execute Phase 6 capacity validation with k6, failure injection, p95/p99 tuning, capacity documentation, backups, disaster recovery, and deployment hardening.
6. Before release, run browser email-confirmation and password-recovery end-to-end tests against the configured production-like Supabase email provider, and permanently remove the local demo-auth path.

## Active Context
- Website runs with: `pnpm --filter @iptv/web dev` then open `http://localhost:3000`.
- API runs with: `$env:ALLOW_DEMO_AUTH="true"` then `pnpm --filter @iptv/api dev`.
- For local Supabase JWT verification, set `SUPABASE_JWT_SECRET` to the local Auth JWT secret. Production rejects this variable and verifies through the HTTPS `SUPABASE_JWKS_URL` override or the configured Supabase project's default JWKS endpoint.
- Web authentication requires `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_API_URL` (see `.env.example`).
- Android authentication requires Gradle properties `CRYSTAL_SUPABASE_URL` and `CRYSTAL_SUPABASE_PUBLISHABLE_KEY`. These are public client settings, never service-role keys. Access and refresh tokens are encrypted with an Android Keystore AES-GCM key; valid sessions are restored and refreshed after app restart.
- Local DB runs with: `pnpm supabase start --ignore-health-check`.
- Browser preview verification: the website is running at `http://localhost:3000/` and the mobile WebView preview is available at `http://localhost:3000/mobile-preview`; both were opened and visually verified in the in-app browser. The mobile preview still reports one non-blocking `MutationObserver` error when an optional node is absent and should be hardened before release.
- Redis session settings: `REDIS_URL` is optional locally and required in production; `PLAYER_SESSION_TTL_SECONDS` defaults to 120 seconds and is bounded to 30–3600 seconds.
- Device activation endpoints:
  - `POST /v1/devices/bootstrap`
  - `POST /v1/device-activations` — requires `Authorization: Bearer <Supabase access token>`; local demo header is allowed only when `ALLOW_DEMO_AUTH=true` outside production.
  - `POST /v1/device-sessions` — requires the same customer bearer token plus the device's Virtual MAC and Device Key; the subscription must belong to that customer.
- Customer account endpoint:
  - `GET /v1/me/dashboard` — requires `Authorization: Bearer <Supabase access token>` and returns only that customer's dashboard data; IPTV credentials and raw session tokens are never included.
- Business rule: one active device per subscription; activating another device should disconnect the first.
- Mobile app now renders normalized Xtream and M3U catalog metadata and uses Media3/ExoPlayer for live, VOD, and resolved series-episode playback. Demo data remains only as an offline/empty fallback.
- Keep fake data for now; do not use real IPTV subscription data until the flow is validated.
- Last verified: API typecheck, 42 API unit tests, 3 API HTTP end-to-end tests, and API build pass after durable queue-status persistence, the payment webhook inbox, audit logging, database timeouts, lock timeout, and request correlation. Android `:app:compileDebugKotlin`, `:app:testDebugUnitTest`, `:core:network:test`, and `:core:player:test` remain passing; the mobile HTML scripts also pass a JavaScript parse check. No real IPTV subscription or payment provider was used.

## Payment, email, and live-provider checkpoint (2026-08-09)
- Added Stripe SDK configuration and raw-body signature verification at `POST /v1/payments/webhook`.
- Verified Stripe success events are reduced to safe payment records, deduplicated by event ID, and processed by a retryable worker that validates order totals before fulfillment.
- Added Resend delivery for encrypted subscription-activation notification outbox rows. Supabase local Auth SMTP is configured for signup confirmation and password-reset capture/delivery.
- Added provider circuit breaking and bounded/sequential Xtream catalog retrieval for large responses.
- Authorized live validation confirmed the supplied Xtream account is active and returned 81,073 normalized items; the catalog cache/sync contract passed using the local in-memory fallback because Docker/Redis is not running.
- The supplied provider's direct M3U endpoint returned nonstandard HTTP 885/444 responses from this machine, so M3U ingestion remains unverified against this account.
- Large live catalogs exceed the Android client's current 2 MiB response limit; catalog pagination/segmentation is still required before production use with large providers.
- `STRIPE_WEBHOOK_SECRET` is intentionally blank until the local Stripe CLI listener supplies its signing secret. All supplied test values are in the ignored local `.env` only.
- Added local-only authenticated `POST /v1/payments/test-checkout` and a dashboard button for creating a Stripe test Checkout Session tied to a fresh order. The supplied IPTV test credential is sealed into local inventory at checkout time and is never returned to the browser.

## Local integration test checkpoint (2026-08-09)

- Verified the local Stripe test flow with Stripe test cards and Stripe CLI webhook delivery. The webhook listener initially targeted a stopped API; after restarting the API and replaying the completed event, the local order became `paid`/`fulfilled`, the subscription became active, and Resend delivered the subscription activation email.
- Verified the supplied IPTV account authenticates through the provider's Xtream API. The provider's direct `get.php` M3U endpoint returned non-standard HTTP `885`/`444` responses from this machine, so the local preview uses the equivalent authenticated Xtream catalog for the same account.
- Added a development-only Android preview button, `Preview test IPTV playlist`, which bypasses payment, website account login, and device activation. It calls `/v1/device-sessions/debug/iptv-preview`, uses local `TEST_IPTV_*` configuration only, returns a bounded preview, and is disabled when `NODE_ENV=production`.
- The preview endpoint now loads a bounded sample by provider category and returned 257 real items during validation: 26 live channels, 81 VOD items, and 150 series. Android renders these through the existing catalog rows and native Media3/ExoPlayer path; provider URLs remain native-side for playback.
- Restored Xtream and direct-M3U input tabs in the Android UI and removed the website/Supabase customer-account login and native sign-out overlay from the managed mobile flow. Managed activation uses the device's Virtual MAC and Device Key.
- Rebuilt the API and Android debug APK successfully. The emulator was started and the APK installed manually with ADB; Gradle install can fail transiently when the emulator is still booting.

## Still needed after the local preview

- The Android preview currently shows `can't load playlist` in some emulator runs and needs final UI/network diagnosis. Check emulator logs, the preview button request, and catalog rendering on the installed APK; the API endpoint itself returned the bounded catalog successfully during the latest validation.
- The direct M3U path is not yet independently usable for this provider because its `get.php` endpoint returns non-standard HTTP responses. Keep the Xtream fallback for local validation and add a provider-specific M3U compatibility mode only after confirming the provider's expected request headers/endpoint behavior.
- Xtream/M3U manual tabs currently validate input and enter the UI flow; they do not yet independently create a native provider session and load a catalog. Wire those tabs to an authenticated backend import/preview endpoint before treating them as complete login modes.
- Add a proper production catalog pagination/segmentation API. The full live account contains roughly 81,000 normalized items and exceeds the Android client's 2 MiB response limit; the debug preview is intentionally bounded and is not a production solution.
- Add an explicit production/admin authorization boundary for provider diagnostics and remove all local-only preview configuration and test inventory before release.
- Re-run the full API unit/e2e suite, Android unit tests, live-provider tests, payment webhook replay, email confirmation/reset tests, and a real emulator playback test after the preview UI issue is fixed.

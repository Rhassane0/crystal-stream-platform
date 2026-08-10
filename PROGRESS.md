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
  - `POST /v1/device-sessions` — exchanges a previously bootstrapped and web-activated Virtual MAC/Device Key pair for a short-lived player session. The subscription ownership check occurs during the signed-in web activation; IPTV credentials are never sent to the device.
- Customer account endpoint:
  - `GET /v1/me/dashboard` — requires `Authorization: Bearer <Supabase access token>` and returns only that customer's dashboard data; IPTV credentials and raw session tokens are never included.
- Business rule: one active device per subscription; activating another device should disconnect the first.
- Mobile app now renders normalized Xtream and M3U catalog metadata and uses Media3/ExoPlayer for live, VOD, and resolved series-episode playback. Demo data remains only as an offline/empty fallback.
- Keep real provider credentials only in ignored local test configuration; committed seeds remain fake.
- Last verified: root API/admin/web typecheck, 56 passing API unit tests (2 intentionally skipped), 3 API HTTP end-to-end tests, web production build, Android unit tests and debug APK assembly, mobile HTML JavaScript parsing, complete provider-category paging, and native Media3 live playback. Managed activation still needs the local Supabase/PostgreSQL stack running.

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

- The `can't load playlist` response-reader defect and manual-tab wiring are resolved. The remaining local connectivity requirement is operational: the emulator debug build needs the API running on host port 3002.
- This provider's raw `get.php` response remains non-standard, but standard credential-bearing `get.php` URLs now use the equivalent working Xtream API automatically.
- Catalog paging by kind/category is implemented. Production still needs load/capacity validation against the full roughly 81,000-item catalog, client paging polish, and server-side search before claiming complete large-provider browsing.
- Add an explicit production/admin authorization boundary for provider diagnostics and remove all local-only preview configuration and test inventory before release.
- API unit/e2e, Android unit/build, live-provider catalog, and emulator playback checks now pass. Payment webhook replay, email confirmation/reset, and managed web activation still need a running local Supabase/PostgreSQL stack.

## Live preview and activation diagnosis (2026-08-10)

- Re-tested the newly supplied Xtream account. The account is active through 2026-08-11 11:56 UTC; the Xtream API returned live, VOD, and series metadata successfully. The direct `get.php` M3U URL returned provider-specific HTTP 885 with no playlist body from this machine.
- Fixed the Android API response reader: Okio `readByteArray(limit)` was incorrectly used as an upper bound, so every normal response smaller than 2 MiB raised `EOFException` and surfaced as `couldn't load playlist`. Responses are now streamed with an enforced upper bound and covered by an Android regression test.
- Added development-only manual Xtream/M3U preview POST routes. Standard credential-bearing `get.php` URLs are recognized and routed through the equivalent Xtream API, which makes this provider usable through either mobile input tab without downloading its failing direct playlist.
- Added native Android bridge methods for the manual tabs, safe loading/error states, bounded catalog rendering, and debug series-detail retrieval. Provider URLs and credentials remain native/API-side; the WebView receives only safe catalog metadata.
- Fixed a fresh-install activation race: session polling now retries after bootstrap/registration races, temporary API errors, and rate limits. Catalog loading waits for real data before opening the home screen and retries transient catalog failures.
- Fixed API background workers so a stopped local PostgreSQL/Supabase instance no longer crashes the API process. Payment, notification, and catalog workers back off and retry while the health/preview endpoints remain available.
- Emulator verification: the debug APK loaded the real provider catalog into the mobile WebView (257 items: 26 live, 81 VOD, 150 series; 42,532-byte response) and the direct `get.php` input produced the same catalog. No app crash or new WebView console error was observed. The emulator itself showed intermittent System UI stalls, so deterministic WebView inspection was used for the final state check.

## Remaining release work after this checkpoint

- Managed website activation still requires a running Supabase/PostgreSQL stack, a customer account, and a paid/fulfilled subscription row. The new live test credential is intentionally used only by the development preview and is not provisioned into production inventory.
- The production catalog endpoint now has kind/category paging. It still needs server-side search/segmentation load tests for very large subscriptions, provider SSRF/network-policy controls for arbitrary M3U URLs, and a proper authenticated provider-import flow. Debug preview routes and local `TEST_IPTV_*` configuration must be removed before release.
- Release playback of cleartext provider stream URLs needs a server-side proxy or explicitly approved per-provider network policy; the debug emulator permits cleartext only for local testing.
- Re-run full API/Android suites, payment/email flows, and a managed activation test with Docker/Supabase running before release.

## Catalog UX and connectivity checkpoint (2026-08-10, follow-up)

- The screenshot's `Cannot reach the local API` state occurred while the debug APK was pointed at `http://10.0.2.2:3002`; that endpoint works only while the host Nest API is running. A clean-install retry also exposed that the same generic message was used for slow-provider socket timeouts. Timeout errors now have a separate message, the catalog call allows 120 seconds, and identical development previews are cached for five minutes. The supplied credentials authenticate successfully; this was not an emulator-MAC failure.
- Expanded bounded Xtream preview retrieval from the provider's first category to the first four categories per media kind. The supplied account now returns 450 real preview items (150 live, 150 VOD, 150 series) through both Xtream fields and the equivalent standard `get.php` M3U URL.
- Added catalog paging metadata and `kind/categoryId/offset/limit` query support to the managed catalog endpoint and development manual-preview endpoint. The Android bridge can request additional category pages after the initial bounded page without exposing provider stream URLs to the WebView. A live emulator check selected an initially unloaded provider category and expanded the in-memory preview from 450 to 645 items, including all 195 channels in that category.
- Reworked the Android catalog screen into explicit provider-backed groups: Home contains live channels, movies, and series; the Live, Movies, and Series tabs group items by IPTV category. Cards use lazy image decoding, local visual fallbacks, smaller bounded rows, and lighter screen/navigation effects to reduce WebView redraw cost on an emulator.
- Emulator verification after the update showed the Live tab with category chips and real provider channels, with 150 live items reported in the preview. The local API, API typecheck/build, controller tests, Android network tests, Kotlin compilation, and debug APK assembly passed.
- Fixed Xtream playback URL construction to preserve VOD container extensions and add the provider-required `.ts` suffix for live streams when its API omits an extension. The provider returned MPEG-TS successfully and Media3 playback no longer produced the earlier HTTP 512 source error in the emulator check.
- The local API is intentionally left as a required runtime dependency for manual preview. A packaged release must point `CRYSTAL_API_URL` at the deployed HTTPS API; `10.0.2.2:3002` is only the Android-emulator development default.

## Complete provider package index checkpoint (2026-08-10)

- Reviewed `C:/Users/Rhassane/Desktop/playlist_packages.txt`: it contains 216 named entitlement/bouquet rows (147 live/other, 40 VOD, and 29 series) plus a separator. These are provider-admin package names, not a complete playable catalog by themselves.
- Confirmed the supplied Xtream account currently exposes 1,380 provider categories through the standard API: 706 live, 424 VOD, and 250 series. The bounded preview still starts with 450 real items (150 per kind), so the WebView does not try to render the full subscription at once.
- Added optional `itemCount` metadata to the normalized catalog contract. Full Xtream and M3U snapshots report category totals; a paged Xtream response reports the complete total for the selected category. Android forwards counts without forwarding provider credentials or stream URLs.
- Replaced the old 80-chip accessibility ceiling with a complete provider index. Live TV, Movies, and Series now show a Crystal Stream gold/blue “All playlist packages” panel with package totals, loaded totals, generic family badges, provider-order/A–Z sorting, search, and 60-row batches. Every provider category remains reachable without creating hundreds of heavy poster cards on the home screen.
- Package labels are normalized generically: numeric prefixes and decorative symbols are cleaned for display, pipe-delimited prefixes become family badges, and the raw provider name remains the searchable source. No host-specific country, language, or bouquet names are hard-coded, so a different Xtream host or a normal M3U group-title scheme can use the same browser.
- Fixed M3U category identity so the same group-title can exist independently in Live, Movie, and Series catalogs, with separate counts.
- Added a credential-safe configured debug paging route (`GET /v1/device-sessions/debug/iptv-preview/page`) so the test-preview button can page categories without putting the test username/password into the Android/WebView. Manual Xtream/M3U paging continues to use the POST route.
- Emulator verification after the final build: the Live index displayed 706 packages; searching “AUSTRIA” reached the provider category `|AT| ✪ AUSTRIA`, fetched its page, and displayed 47 real channels. API provider counts, targeted API tests (16), API typecheck/build, Android unit tests, and debug APK assembly passed.

### What the provider API cannot provide yet

- Xtream’s public player API gives category IDs/names and streams, but not the IPTV panel’s private entitlement/bouquet-to-category mapping. Therefore Crystal Stream can reliably display every playable provider category and infer generic families, but it cannot promise to recreate the exact 216-row admin package panel from `playlist_packages.txt` for every host. An exact bouquet view would require an owner-supplied provider export/API or a separate package mapping import.
- Before release, test at least one additional Xtream host and one conventional M3U playlist, verify category names with Unicode/duplicate group titles, add server-side search/segmentation for very large catalogs, and tune poster loading on low-memory Android devices. Keep debug preview routes/configuration local-only and point production APKs at the deployed HTTPS API.

## Package separation, client optimization, and playback diagnosis (2026-08-10)

- Live TV, Movies, and Series now keep independent package indexes and counts. The current provider exposes 706 live, 424 movie/VOD, and 250 series packages; switching sections filters the complete provider index by media kind instead of mixing identically named categories.
- Fixed category selection after adding provider totals: a package now requests its category page whenever the number of loaded items is lower than the provider-reported total. This prevents known-but-not-yet-loaded categories near the end of a very large subscription from appearing empty.
- Re-verified the French TNT package in the installed emulator build. All 175 channels loaded, while the WebView mounted only the first 48 cards and offered local 48-item increments. This removes the earlier 175-card render spike without hiding provider content.
- Added provider-neutral quality labels inferred from item titles (`4K/UHD`, `FHD`, `HEVC`, `HD`, and `SD`) instead of displaying every stream as HD. No provider-specific country, package, or host list is used.
- Tuned native Media3 buffering to retain a larger live-stream buffer (15-second minimum, 60-second maximum, 8-second rebuffer target) and added playback-state/error logging for repeatable diagnostics.
- Playback is reaching the provider and native decoder. The tested HD channel was H.264/AAC at 1920x1080; the tested 4K channel was 10-bit HEVC at 3840x2160. The Android emulator's `goldfish` HEVC decoder reported that the 4K format exceeded its capabilities. Even the H.264 HD test recorded 274/274 janky frames, 150 ms median frame time, repeated 55-65-frame skips, and frequent decoder/render state stalls.
- Therefore the remaining video lag is primarily an emulator codec/GPU limitation, not missing playlist data or the category WebView. A physical Android device is required for a meaningful release-performance test; provider bandwidth and stream uptime must also be measured separately on that device.
- Confirmed that activation does not require a physical network-interface MAC. Android and the API deterministically derive a locally administered Virtual MAC plus Device Key from the stable installation ID. Both test suites now assert the same exact cross-platform fixture so identifier drift will fail CI.
- The IPTV-only preview API intentionally runs without `DATABASE_URL`, so `/v1/devices/bootstrap` returns 500 in that limited test process while playlist preview remains available. Real web-to-mobile activation requires the Supabase/PostgreSQL stack and migrations; the displayed Virtual MAC and Device Key are otherwise valid on an emulator.
- Final verification for this checkpoint: 56 API unit tests passed (2 skipped), 3 API HTTP end-to-end tests passed, all API/admin/web TypeScript checks passed, the web production build generated all 12 routes, Android unit tests and phone/TV debug APK assembly passed, and both embedded UI scripts parsed successfully.

### Next provider compatibility checkpoint

- Test a second Xtream subscription on a different host through the same preview and package browser. Confirm live/VOD/series category totals, far-end category paging, Unicode labels, duplicate names, quality badges, stream URL/container handling, and native playback.
- Then test one conventional M3U playlist whose server returns a standards-compliant body. Confirm `group-title` classification, duplicate group names separated by media kind, missing logo/title fallbacks, malformed-entry skipping, and bounded paging.
- Do not claim universal provider compatibility until those tests pass. The current logic is host-neutral and supports Xtream plus standard M3U, but providers can still have nonstandard authentication, HTTP status codes, stream extensions, or private bouquet mappings that require an explicit adapter.
- Run managed activation end to end with local Supabase/PostgreSQL (device bootstrap -> signed-in web activation -> Android session issuance -> catalog), then repeat on the deployed HTTPS API before release.
- Run playback on a real ARM Android phone or TV box. Capture startup time, rebuffer count, dropped frames, H.264/HEVC hardware-decoder selection, and behavior on Wi-Fi and mobile data. Keep the 48-card render cap and add server-side search before loading very large libraries on low-memory hardware.

## Second-provider compatibility checkpoint (2026-08-10)

- Tested the second host supplied for this checkpoint. Xtream authentication returned HTTP 200 with an active account and exposed 390 Live, 251 VOD/movie, and 170 Series categories (811 total). The catalog contains extensive Unicode/Arabic names and no duplicate category names within a media kind.
- The provider's direct `get.php?type=m3u` endpoint returned HTTP 884 with no playlist body. This is provider behavior, not an app parser failure. The credential-bearing M3U input was recognized and routed through the same working Xtream API automatically.
- Both Android input modes produced an equivalent normalized preview: provider `xtream`, 447 bounded items (150 live, 150 VOD, 147 series), identical category names/IDs, and identical item IDs. No credentials or stream URLs were passed into the WebView.
- Far-end paging passed across all media kinds: the 390th Live category (`KU| KURDISH KIDS`) returned 10 channels; the 251st VOD category (`WWE مصارعة حرة`) returned 14 movies; the 170th Series category (`DANSK SERIE`) returned 164 series; and a 523-movie Russian category loaded in two pages (300 + 223).
- The installed Android UI exposed separate package indexes of 390/251/170 rows, fetched the far-end Live category, and loaded all 523 items in the large VOD category while keeping only 48 cards mounted. Direct M3U preview reproduced the same package/index counts.
- The compatibility test found and fixed a series-detail display defect: episode cards had been written into hidden fallback rows. Episodes now render in the visible provider catalog area, remain capped/batched, and include a Back to all series control. The Danish series detail path returned an episode and the corrected UI displayed it visibly.
- A representative 720p H.264 live stream from this host reached Media3 `READY`/`isPlaying=true` without a source error. The emulator still reported repeated buffer/render stalls and 148/148 janky frames (300 ms median), confirming the earlier emulator GPU/codec limitation across providers rather than a host-specific catalog problem.
- After the episode-view fix, the embedded UI scripts parsed and Android unit tests/debug APK assembly passed again. The next remaining provider test is a standards-compliant M3U host; this provider's nonstandard 884 response cannot validate the raw M3U parser itself.

## Search and provider-network hardening checkpoint (2026-08-11)

- Added a bounded `search` query to the authenticated catalog endpoint. Searches normalize Unicode/case and match title, description, and year before applying the existing kind/category/offset/limit bounds, so large cached subscriptions do not require the full library to be transferred to Android.
- Added the same query to the native Android API client and bridge. Live TV, Movies, and Series now expose a futuristic search field; managed sessions query the complete server-side catalog in 300-item pages, while the debug preview searches the already-loaded safe preview locally. Results stay native URL-safe: JavaScript receives display metadata only, and native memory retains playable stream URLs.
- Search results are rendered as one bounded result group with 48 mounted cards, local “show more” increments, and a server “load next results” control when more matches exist. Navigation/category changes clear search state to prevent stale result mixing.
- Added `ProviderUrlPolicyService` to Xtream and M3U adapters. API-side provider fetches now reject loopback, LAN, link-local, cloud-metadata, documentation, multicast, and mixed public/private DNS targets by default. `IPTV_ALLOW_PRIVATE_NETWORKS=true` is available only outside production for deliberate LAN-provider tests; deployment egress firewalls remain required for DNS rebinding protection.
- Added unit coverage for public/private IP ranges, DNS failures, the development-only override, adapter integration, API search filtering, and Android query encoding. Validation passed: 67 API unit tests (2 skipped), 3 API HTTP end-to-end tests, API typecheck, embedded HTML JavaScript parsing, Android unit tests, and debug APK assembly.

### Still blocked or pending

- Managed web-to-device activation still needs the local Supabase/PostgreSQL/Docker engine available for an end-to-end bootstrap → web activation → player session → catalog run. The deterministic virtual MAC/device-key contract is implemented; an emulator's missing hardware MAC is not the cause of the earlier playlist failures.
- A standards-compliant M3U host and real ARM Android hardware are still required for the final provider/playback matrix. The tested second host's direct M3U endpoint returned a provider-specific HTTP 884/no-body response and was correctly handled through Xtream fallback.
- Before release, run search capacity tests on very large subscriptions, enforce deployment-level egress restrictions, complete EPG/subtitles/audio/favorites, remove debug preview routes/configuration, and finish production auth/payments/legal/store gates.

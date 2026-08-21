# Crystal Stream Progress

## Hosted staging checkpoint (2026-08-20)

- Created separate Vercel staging projects for the Nest API and Next.js web app
  under the `Digi Fallah` team.
- Provisioned `crystal-stream-staging-cache` on the free 30 MB Redis plan in
  `dub1` and connected it only to the API production/preview environments.
- Deployed the API to `https://crystal-stream-staging-api.vercel.app` with
  hosted Supabase, Redis sessions/cache, production JWKS verification, disabled
  demo auth, and request-driven workers disabled for serverless execution.
- Deployed the no-index website to
  `https://crystal-stream-staging-web.vercel.app` and verified all primary
  static routes, CORS, `robots.txt`, and security/privacy headers.
- Fixed the Vercel CommonJS runtime boundary by loading the ESM-only `jose`
  package dynamically. API typecheck and all 70 active tests pass.
- Built and signature-verified cloud-configured mobile and Android TV debug
  APKs. They can run on another PC/device without this repository or local
  services.
- No commit or push was made for this checkpoint.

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

## Visual refinement checkpoint (2026-08-11)

- Refined the web shell without changing the Crystal Stream navy/gold palette or page structure: sticky glass header, clearer navigation pills, stronger focus states, restrained card lift/shadows, improved form focus treatment, and more consistent responsive spacing.
- Added a responsive secondary-site menu for tablet/mobile widths so hidden navigation is still reachable; aligned secondary-page metadata, download copy, and footer branding with Crystal Stream.
- Refined the embedded mobile shell with a calmer hero treatment, stronger card framing, an active bottom-navigation state, reduced visual noise, and an optional compact-catalog mode for smaller screens.
- Implemented a functional mobile Settings page with Virtual MAC/device-key display, activation-state messaging, copy-to-clipboard actions, and persisted Reduce motion, Compact catalog, High contrast, and reset controls. Settings remain presentation/local-preference only; managed activation still depends on the existing API/Supabase flow.
- This checkpoint was edited only; the app, emulator, builds, tests, and Git push were intentionally not run so the changes can be reviewed first.

## Player feature completion checkpoint (2026-08-11)

- Expanded the native Media3 player chrome while keeping the navy/gold visual language. The real playback screen now exposes explicit Favorite, Audio, Subtitles, Fit/Zoom/Fill, Close, built-in transport/seek controls, title metadata, and provider-guide text; the controls follow the Media3 controller visibility instead of permanently covering video.
- Added embedded audio/subtitle track discovery and native track-selection dialogs. Track controls disable themselves when a stream does not contain the corresponding track, so missing provider tracks are reported honestly rather than simulated.
- Added provider-scoped persistent favorites and resume progress. Xtream item IDs can repeat across hosts, so local state is scoped by managed subscription ID or a hashed debug-provider identity. Movie/episode cards show favorite state and saved progress, Home gains a Favorites row, completed items clear their resume marker, and Settings can disable automatic resume.
- Added bounded Xtream short-EPG support through the API, managed player-session route, debug preview routes, Android network/model layer, and native player information panel. Standard M3U sources without a supplied/implemented XMLTV guide correctly show that programme data is unavailable; XMLTV ingestion remains a separate provider feature.
- This player pass is now compile-validated: 67 API unit tests passed (2 skipped), all 3 API HTTP end-to-end tests passed, API/web typechecks and production builds passed, all 12 Next.js routes generated, Android unit tests plus phone/TV debug APK assembly passed, changed IPTV files and the web app passed lint, and both embedded UI files passed inline-script parsing.
- The repository-wide API lint still reports an older 128-error backlog outside the changed IPTV files after the 20 formatting findings in the new Xtream parser were fixed. Most are Prettier findings, with a small set of existing strict-TypeScript test/service findings; this remains cleanup work rather than a build/test blocker.
- The phone debug APK was also installed and cold-launched on the configured Android 15 emulator. The login/upload-device screen and the new Settings surface rendered, the generated Virtual MAC/device key appeared, and the app process had no fatal exception or app ANR. The emulator's own System UI briefly stopped responding during its slow headless boot, matching the previously observed emulator performance limitation.
- Manual player-control/short-EPG playback interaction, real-device performance, and a standards-compliant raw-M3U/XMLTV provider remain pending. No commit or push was made during this validation.

## Android TV completion checkpoint (2026-08-11)

- Replaced the TV placeholder screen with a native Compose for TV client that preserves the Crystal Stream navy/gold visual language and is designed around 10-foot remote navigation.
- Added TV device bootstrap and stable Virtual MAC/Device Key presentation for the website activation flow, plus an activation refresh action that issues a managed player session and loads the normalized catalog.
- Added Xtream username/host/password and direct M3U preview forms. Preview and managed results use the same provider-neutral package model, with separate Live TV, Movies, and Series sections, category/package filtering, bounded card rendering, and refresh/change-provider actions.
- Added a native Media3 player surface with TV-sized metadata, transport controls, Back handling, and focusable cards. Added a TV Settings screen for connection status and provider switching.
- TV validation passed: `:tv:compileDebugKotlin`, `:tv:testDebugUnitTest` (no TV tests were present), and `:tv:assembleDebug`. Real leanback AVD/physical-TV focus, remote key, and long-playback testing remain pending. No commit or push was made.

## Android TV Leanback QA and session/series completion (2026-08-17)

- Installed the official Android 16 Android TV x86_64 system image, created a 1080p Leanback AVD, installed the TV debug APK, and cold-launched the native `TvActivity`.
- Verified the real Compose accessibility/focus tree with ADB: activation refresh receives initial focus, D-pad Down moves to Xtream, Right moves to M3U, and Select switches the provider form while retaining focus. No app fatal exception or app ANR was recorded.
- Fixed cold-launch focus auto-scrolling that hid the Crystal Stream header. The connection screen now explicitly focuses the activation action and restores the list to the top after focus settles, keeping the full branded header and activation panel visible.
- Completed TV series playback navigation. Series cards now resolve seasons/episodes through the existing managed-session or debug-preview series-detail endpoint, render a remote-focusable episode grid, and play the selected episode through the shared Media3 engine.
- Added lifecycle-bound managed-session heartbeats to the TV client. Transient network failures retry after 10 seconds; a revoked or expired player session clears sensitive in-memory state and returns the TV to activation.
- Rebuilt and reinstalled the TV APK after the fixes. `:tv:compileDebugKotlin`, `:tv:testDebugUnitTest` (no TV tests present), and `:tv:assembleDebug` pass. Physical Android TV remote QA, long-playback/codec performance, and live provider-backed episode selection remain pending. No commit or push was made.

## Mobile live-playlist test setup (2026-08-18)

- Rebuilt the current mobile debug APK and launched it on the Android 15 phone emulator. The provider screen displays the generated Virtual MAC/Device Key and the Xtream/M3U inputs.
- Hardened the embedded mobile page against a missing/slow Tailwind CDN: the optional `tailwind.config` assignment no longer aborts the page when the CDN has not initialized. The WebView now reaches the interactive provider screen without the earlier blank-screen `ReferenceError`.
- Started the local API on port 3002 for emulator testing. The app uses `10.0.2.2:3002` and is ready for a real M3U URL or Xtream credential test. No commit or push was made.

## Mobile and Android TV live-provider playback QA (2026-08-18)

- Validated a new temporary Xtream subscription through the development-only manual preview without storing its credentials in the repository. The provider returned the full bounded 450-item preview: 150 Live, 150 VOD, and 150 Series entries, with 1,381 provider categories available for paging.
- Reorganized the phone player chrome into one navy/gold information card with a readable title/description/EPG area, explicit playback state, a large Close action, equal-width Save/Audio/Subtitles/Fit controls, and a retained error panel with a Retry action. Playback errors now distinguish provider HTTP rejection/offline streams, network timeouts, unsupported codecs, and malformed containers instead of immediately closing the player.
- Hardened the shared Media3 engine for provider streams with explicit connection/read timeouts, redirects, a Crystal Stream user agent, bounded retry policy, decoder fallback, and MPEG-TS-friendly buffering. Both phone and TV clients receive these changes.
- Phone playback was verified with a VOD using the emulator HEVC decoder and a live H.264/AAC channel. Both reached `READY`, displayed video, and played audio/video data. The emulator repeatedly rebuffered and logged codec-thread contention; the earlier 98% jank result plus Android system-app ANRs confirm this PC/emulator is a major performance bottleneck. A real ARM phone remains necessary before blaming all stalls on app/provider behavior.
- Launched the visible 1080p Android TV AVD, loaded the same 450-item subscription, navigated the catalog with D-pad input, and played a live 3840x2160 HEVC transport stream. Media3 reported that the profile exceeded the emulator decoder's advertised capability, but decoder fallback still rendered the channel.
- Upgraded the TV playback overlay with title/description, live playback state, Back, audio-track cycling, subtitle enable/disable, Fit/Zoom/Fill, classified playback errors, and Retry. The revised TV APK was rebuilt, reinstalled, and visually verified while the live 4K channel was rendering.
- Validation passed with `:app:assembleDebug`, `:tv:assembleDebug`, and all Android debug unit-test tasks. The phone and TV emulators were exercised against the live provider. No commit or push was made.

## Emulator performance and TV playback refinement (2026-08-18)

- Switched the phone and TV AVDs from software/automatic rendering to the host Intel GPU and increased each AVD to 3 GB RAM. The phone AVD was reduced from 1080x2400 to 720x1600 while preserving approximately the same density-independent viewport. Only one emulator was run at a time to avoid host codec/CPU contention.
- Phone catalog jank improved from the earlier ~98% baseline to 50% in the reduced-resolution host-GPU profile. A 1920x1080 H.264/AAC stream still produced 54% janky frames during playback and repeated Android `AudioTrack` device-stall corrections, so the remaining emulator playback lag is not evidence of an IPTV parser or network failure.
- Removed the runtime Tailwind CDN compiler from the embedded mobile WebView and checked in a minified static stylesheet. Iconify now loads with `defer`, Google Fonts no longer block initial rendering, the deliberately long 4.5-second splash was reduced to 1.4 seconds, and fallback catalog images now lazy-load and decode asynchronously.
- Corrected the TV bootstrap platform identifier from `android-tv` to the API contract value `android_tv`. The IPTV-only development API still returns HTTP 500 for device bootstrap because its database-backed activation stack is not running; the independent provider-preview route remains healthy.
- Revalidated the temporary provider on the host-GPU Android TV AVD: the preview returned 450 items and a 3840x2160 HEVC/AAC live channel rendered successfully through the Goldfish HEVC decoder. The emulator still recorded 75% janky UI frames and repeated audio-clock stall corrections while playing this 4K stream.
- Improved the TV player overlay with an explicit Play/Pause action. Once playback is stable, the information/control panel hides after five seconds; the first remote key restores it without triggering an accidental playback action. Brief emulator audio-buffer transitions no longer keep the large overlay permanently visible.
- Final validation passed for mobile inline JavaScript syntax, `:app:assembleDebug`, `:app:testDebugUnitTest`, `:tv:assembleDebug`, and `:tv:testDebugUnitTest` (the TV module currently has no unit-test sources). The latest TV APK is installed and left running on the live channel. No credentials were written to the repository, and no commit or push was made.

## Emulator cutoff and managed activation checkpoint (2026-08-18)

- Stopped the Android TV emulator after its terminal logs confirmed host-emulator rendering/decoding failures: missing `ColorBuffer` surfaces, unsupported Vulkan YCbCr conversion for decoded video, harmless `nvcuda.dll` probing on an Intel-GPU host, and HEVC missing-reference-frame errors. These explain the corrupted/lagging playback and are emulator/host GPU-codec limitations rather than an IPTV playlist parser failure or an app crash.
- Started Docker Desktop and the local Supabase stack, reset all five migrations plus the fake seed, and re-ran the database verifier. Verification passes with 18 private tables, forced RLS, and the expected fake fulfilled subscription.
- Upgraded the fake Supabase seed user into a real local email/password identity so the browser/API activation flow can use a genuine Supabase bearer token instead of the development demo-auth shortcut.
- Added an explicit `fake: true` plus `never_contact: true` catalog fixture path for non-production seed credentials. It returns three deterministic metadata-only titles and never decrypts the dummy credential or contacts an IPTV provider; the real provider path and production behavior are unchanged.
- Completed the full authenticated local smoke path: Supabase password login → device bootstrap → website-style activation → player-session issuance → managed catalog → session heartbeat. Activation and heartbeat remained active, the catalog returned three safe fixture items with no external stream URLs, and no previous device needed disconnecting.
- Validation passed with 68 API unit tests (2 skipped), 3 API HTTP end-to-end tests, API typecheck, focused IPTV lint, and `pnpm db:verify`. The local API health endpoint and web `/manage-playlist` page both return HTTP 200.
- The emulator is intentionally stopped. Local Supabase, API, and web services are left running for the next installed-client managed-activation check. No temporary IPTV subscription credentials were added to tracked files, and no commit or push was made.

## Hosted Supabase staging migration checkpoint (2026-08-18)

- Connected to the user-created `crystal-stream-staging` project in `Rhassane0's Org` (`eu-west-1`, Postgres 17) and applied the existing platform migrations without uploading `supabase/seed.sql`.
- The hosted database contains 18 empty `app_private` tables. All 18 have RLS enabled and forced, `anon`/`authenticated` have zero table grants in the private schema, and cloud Auth/users, IPTV credentials, and subscriptions remain empty.
- Supabase's performance advisor found one missing foreign-key index for `subscription_devices.activated_by_user_id`. Added `20260818181824_add_subscription_devices_activator_index.sql`, verified it through a complete local reset and `pnpm db:verify`, then applied it to staging.
- The remaining security-advisor notices are informational `RLS enabled, no policy` notices. This is deliberate for the API-only private schema: browser/mobile roles have no schema/table access and no direct policies. Empty-database `unused index` notices are expected and should be reassessed only after representative staging traffic.
- Hosted Supabase is not yet wired into the running clients. The web, API database connection, API Supabase/JWKS configuration, and APK API base URL must switch together; pointing only the browser at cloud Auth would create users that the still-local API database cannot resolve.
- No fake account, fake IPTV credential, real provider credential, Git commit, or Git push was added during the hosted migration.
- Accepted the expanded production data scope in `docs/data-model-requirements.md`. The document maps existing coverage and required follow-up for accounts, encrypted IPTV inventory, plans/orders/payments, subscription lifecycle, device replacement, plan-based device limits, concurrent streams, activation abuse controls, preferences/progress, provider health, notifications, audit, retention/deletion, and administrator access.
- Identified a concrete schema follow-up: the current partial unique index permits only one active device per subscription even though plans expose `max_devices`. Before multi-device plans are sold, replace that index with transactional plan-limit enforcement and keep binding history for replacement/revocation.
- Configured the ignored local runtime for the hosted staging database, Supabase URL, publishable key, and JWKS endpoint. Corrected a duplicated connection-string scheme and percent-encoded its URL-reserved password characters without printing or tracking the password.
- Cloud database traffic uses the Supavisor session pooler with encrypted client mode. Removed the API's development-only `ssl: false` override so a hosted `DATABASE_URL` controls its required transport security instead of silently disabling it.
- Fixed optional hosted-JWKS configuration so a blank `SUPABASE_JWT_SECRET` is normalized to unset rather than failing startup. Added regression coverage and upgraded the two PGlite service fixtures to match the local Supabase Auth seed schema.
- Live staging runtime smoke passed: the API started against hosted Postgres, `/v1/health/ready` returned HTTP 200, and the hosted Supabase JWKS endpoint returned HTTP 200. Remote verification still reports 18 private/forced-RLS tables, zero browser/mobile grants, zero cloud users, and zero IPTV credentials.

## Staging website discovery/auth/download checkpoint (2026-08-20)

- Added a server-only, hourly cached TMDB trending endpoint and connected the Arabic homepage to ten current movies and ten current TV shows. Browser responses contain only normalized public metadata; the TMDB read token is stored as a sensitive Vercel environment variable and is never exposed through a `NEXT_PUBLIC_` variable.
- Replaced misleading mock “exclusive” content copy with clearly labelled movie/TV discovery rows. Cards open TMDB information pages rather than implying that Crystal Stream supplies or streams those titles. The homepage includes the approved TMDB logo and required non-endorsement notice.
- The device activation form now renders only after Supabase confirms a signed-in session. While the session is loading or signed out, the Virtual MAC and Device Key fields are absent; the API continues to require a valid bearer token independently of the UI.
- Published the existing cloud-configured Android mobile and Android TV debug APKs on the staging downloads page. The deployed files match the locally signature-verified artifacts byte-for-byte: mobile 16,943,452 bytes and TV 21,230,286 bytes.
- Web typecheck, ESLint, test command, local production build, Vercel production build, live trending/API checks, signed-out initial HTML check, and full cloud APK hash checks passed. The staging alias is `https://crystal-stream-staging-web.vercel.app`.
- This remains a test deployment. The pasted TMDB credential must be rotated, and a commercial TMDB license/approval plus content-rights review is required before a client-facing commercial launch. No Git commit or push was made.
- Consolidated the homepage after review: removed the duplicate activation form, duplicate APK controls, repeated detailed price cards, fake checkout/login modals, inactive search/social links, and the mock live-channel row. Activation, Downloads, and Subscriptions are now concise overview panels that link to their dedicated pages.
- Added top-level iframe navigation so internal homepage links update the real browser route instead of trapping a full site page inside the homepage iframe. The hero, desktop/mobile navigation, footer, activation preview, Downloads preview, and Subscriptions preview now use real destinations; showcase-only controls are no longer interactive buttons.
- Reduced the desktop splash delay from 4.5 seconds to 1.4 seconds. Live verification passed for the consolidated homepage, all six linked internal routes, and both Android APK files. No Git commit or push was made.
- Split the signed-out device-management experience into distinct Sign in and Create account tabs. Registration now has its own email, new-password, and password-confirmation fields, blocks mismatched passwords locally, preserves Supabase email verification/redirect behavior, and displays errors separately from success notices.
- Restyled the shared React page header to match the homepage navigation language: a full-width translucent navy bar, compact stacked Crystal Stream brand, centered rounded navigation pill, language control, and outlined account icon. Removed duplicate Account and Contact links from the primary pill; both remain reachable through their dedicated account action/footer locations.
- Web typecheck, ESLint, test command, local/Vercel production builds, live bundled-registration checks, shared-header asset checks, and all five primary routes passed. No fake Supabase user was created during validation, and no Git commit or push was made.

## Plan-based device enforcement checkpoint (2026-08-21)

- Replaced the database's one-active-device-per-subscription index with a unique active subscription/device pair plus a partial capacity index. The API now locks the selected subscription row and enforces `plans.max_devices` inside the activation transaction.
- Re-activating the same device is idempotent and refreshes verification without rotating its binding. A plan can keep multiple devices active up to its configured limit; adding another device at capacity revokes only the oldest binding and preserves the remaining devices.
- Changed the Redis/in-memory player-session index from one token per customer account to one token per activated device. Session rotation now affects only the same device, targeted replacement immediately revokes only the removed device, and account-wide revocation remains available. Rate-limit subjects are SHA-256 hashed before becoming Redis keys.
- Added bounded bootstrap throttling to reduce repeated device-registration writes. Existing activation, session issuance, and heartbeat limits remain in place.
- Changed the customer dashboard contract to return one subscription with an ordered `devices` list rather than duplicating the subscription row for every active device. The website now shows active-device usage against the plan limit and lists each device/platform.
- Added regression coverage for idempotent activation, two-device plans, deterministic oldest-device replacement, targeted versus account-wide session revocation, bootstrap throttling, dashboard grouping, and required migration indexes.
- Validation passed locally: 75 API unit tests (2 skipped), 3 API HTTP end-to-end tests, API typecheck/build/focused lint, web typecheck/lint/test/production build, and a clean seven-migration PGlite rebuild through `pnpm db:verify`.
- The migration `20260820233416_enforce_plan_device_limits.sql` was locally validated before deployment. `plans.max_connections` still needs playback-bound stream leases; device-session count is intentionally not treated as proof of simultaneous playback.

## Hosted multi-device and download delivery checkpoint (2026-08-21)

- Applied `enforce_plan_device_limits` to hosted Supabase and verified the new active-pair/capacity indexes. Hosted staging had zero existing device bindings, so no customer binding was displaced.
- Deployed the matching API to Vercel production before the web app. `GET /v1/health/ready` returned HTTP 200 with hosted PostgreSQL available and Redis configured/available.
- Created the public `app-downloads` Supabase Storage bucket with a 50 MiB per-file limit and uploaded the mobile and TV debug APKs. Both public objects return HTTP 200, their expected byte sizes, and the Android package MIME type. The exact-name anonymous seed policy existed only during upload and was removed immediately afterward.
- Changed the Downloads page to use stable Supabase Storage object URLs, so APK delivery no longer depends on retaining binaries in every Vercel source deployment. The unused large social image was removed from the deployment payload and metadata now reuses the deployed brand logo.
- Deployed the matching web app to Vercel production. The homepage, Downloads page, and dashboard return HTTP 200; the rendered Downloads page contains both Storage links; Vercel reported no API or web runtime errors in the post-deployment window.
- Supabase advisors reported only expected informational unused-index/RLS notices for the empty private staging schema and the existing warning that leaked-password protection is disabled. No new migration-specific warning appeared.
- No Docker service, emulator, local server, or local build/test suite was started. Only lightweight file packaging and HTTPS uploads/checks ran on the PC. Real signed-in activation/provider playback remains intentionally deferred to physical-device QA. No commit or push was made.

## Hosted Stripe sandbox and physical-device activation checkpoint (2026-08-21)

- Provisioned an unclaimed Stripe sandbox through the Vercel Marketplace and connected it only to the staging API production environment. No live Stripe account, real card, payout account, or live charge is involved.
- Added an explicitly gated hosted test checkout for the existing confirmed staging customer. Checkout validates the temporary Xtream account, stores its runtime input only in sensitive API environment variables, seals it into `app_private.iptv_credentials` only when checkout begins, and never returns or emails provider credentials.
- Added a signed Stripe webhook for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and asynchronous failure notification. Verified paid events now run payment recording and idempotent fulfillment inside the request, which is safe for Vercel serverless execution. The authenticated return page independently retrieves and verifies the Checkout Session as an idempotent recovery path.
- Added customer/order ownership and amount/currency verification before fulfillment. Checkout cannot reset an assigned credential, cannot create a second active subscription for the same staging customer, and releases its reservation if Stripe Session creation fails.
- The temporary provider reported active status, one connection, and expiry at `2026-08-22T15:50:34Z`. Fulfillment now caps the subscription end at the earlier of plan duration and provider expiry rather than advertising unusable time.
- Updated Support and dashboard copy to state that customers activate with Virtual MAC and Device Key and never receive reusable Xtream/M3U credentials. The sandbox payment button is shown only while the account has no subscription and explicitly states that there is no real charge.
- Disabled hosted remote IPTV preview. The preview key embedded in the existing debug APK now receives HTTP 403, so physical-device QA must use the paid/fulfilled managed activation path.
- Deployed final hardened API `dpl_FFUS46cT7FzrdsFoKvqFpLJHAUMK` and web `dpl_2uetY2suV4kHcR5V4j8xqWtwHfoA`; the obsolete remote-preview key was removed before the final API deployment. API readiness reports hosted PostgreSQL available and Redis active; dashboard, Downloads, both APKs, webhook rejection, and production error-log scans passed.
- Validation passed with API typecheck/build/focused lint, 79 passing API tests (2 intentionally skipped), web typecheck/lint/test, remote Next.js production build, seven application-schema migrations through PGlite, and `git diff --check`. Supabase Storage migrations are intentionally excluded from PGlite because the managed `storage` schema exists only in Supabase; their hosted state remains verified separately.
- Hosted business state remains empty until the customer starts Stripe Checkout: zero profile, orders, subscriptions, credentials, and payment events for the test account. No commit or push was made.

## Physical Android playback and rotation fix checkpoint (2026-08-21)

- Completed the real-phone staging path successfully: Stripe sandbox payment, fulfilled order, active subscription, website MAC/Device Key activation, managed catalog loading, and provider-backed playback all worked without playback lag. Hosted state now shows one paid/fulfilled order, one active subscription, one active device binding, and one currently valid player session.
- Reproduced the reported rotation symptom from screenshots and traced it to Android recreating `MainActivity`. Each recreation destroyed the WebView/player, returned the embedded UI to its splash/login state, fetched the catalog again, and rotated the same device's player-session token. The hosted session history showed 13 issued sessions but only the latest one valid, consistent with repeated activity recreation rather than failed activation.
- Declared phone orientation/screen-size configuration changes on `MainActivity`, so rotation now resizes the existing WebView and native Media3 surface instead of destroying their catalog, navigation, and playback state.
- Added a short-screen landscape layout rule that removes the portrait-width demo frame and uses the full physical viewport. Portrait behavior is unchanged.
- Android unit tests and the staging debug APK build passed. The merged APK manifest contains the configuration-change mask, the retired remote-preview key is blank, and no emulator, Docker service, or development server was started.
- Replaced only `app-downloads/crystal-stream-mobile-debug.apk` in Supabase Storage. Three exact-object temporary upload policies existed only during the upload and were removed immediately afterward. The public object is 16,943,380 bytes and matches the local SHA-256 `81F7A474AE001686D286EC0373A0F100A2C0101FBD8483BEF2F75AD2140E6F0A`; the TV APK was untouched.
- The updated APK still requires an install-over update before the rotation fix can be verified on hardware. Uninstalling is unnecessary and would regenerate the device identity because Android backup is disabled. No Git commit or push was made.

## Recording reset and personal-playlist mode checkpoint (2026-08-21)

- Reset only the existing staging customer's prior QA purchase state so the Stripe sandbox payment and website device-activation sequence can be recorded again. The confirmed Auth account, customer profile, and registered phone identity were preserved; hosted verification shows zero orders, zero subscriptions, zero active device bindings, and one available test credential.
- Kept managed activation unchanged and added an independent personal-playlist mode to the Android mobile app. A customer can now use their own Xtream host/username/password or direct M3U URL without buying from Crystal Stream or activating a device on the website.
- Personal provider requests run directly from the phone and are not sent to the Crystal Stream API. Personal credentials are held only in the active native process, are not persisted, are not logged, and are cleared when switching modes or signing out.
- Removed third-party executable resources from the credential-entry WebView and blocked navigation away from the packaged page. Stream URLs containing Xtream credentials remain in native memory and are not serialized into WebView catalog payloads.
- Added bounded on-device Xtream catalog/category/search/series/short-EPG loading and bounded 10 MiB M3U downloading/parsing. Staging debug builds permit both HTTP and HTTPS providers for real-world QA; release builds continue to require HTTPS until a deliberate cleartext-security policy is approved.
- Added unit coverage for M3U parsing, relative stream resolution, unsafe schemes/malformed artwork, HTTP policy, and URLs containing embedded user information. Android debug unit tests and APK assembly passed, and inline mobile JavaScript syntax was validated.
- Replaced only the mobile APK in Supabase Storage. The public object is 16,977,051 bytes and matches local SHA-256 `14C633F5783C5E78A6392E7DEB2C924DDF4B6F440C801C5E979211876CEAD14C`; the TV APK was untouched. Exact-object temporary upload policies were removed and hosted verification reports zero remaining temporary policies.
- Fixed the icon regression introduced when the external Iconify runtime was removed. Login/logout, navigation, catalog, settings, playback, status, and activation icons now render through a bundled SVG renderer with no CDN or third-party executable dependency.
- The temporary provider expires at `2026-08-22T15:50:34Z` and permits one concurrent connection, so the managed and personal demonstrations must not play that same account simultaneously. This checkpoint is included in the current feature-branch publication.

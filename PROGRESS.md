# +Nova Progress and Project Handoff

> **Read this section first when starting a new chat.** It is the authoritative
> current-state summary. The chronological implementation log is intentionally
> preserved below as evidence, but older “current state,” “next step,” test-count,
> deployment, and one-device statements may have been superseded by this section.

## Handoff metadata

### TV/M3U reliability release (2026-09-11)

- Fixed direct M3U/Xtream compatibility in distributed APKs by allowing the HTTP provider endpoints commonly used by IPTV services in release builds, while keeping +Nova account/API traffic on HTTPS. Copied M3U URLs now tolerate angle brackets and Markdown-escaped query separators.
- Android TV now defaults to Arabic with a persisted English/Arabic switch on both connection and Settings surfaces.
- TV personal Xtream/M3U credentials are encrypted with an Android Keystore AES-GCM key and restored after process restart; explicit Change Provider still clears them.
- TV player setup and focus requests are guarded so a missing/malformed stream URL becomes an in-player error instead of an uncaught process-ending exception.
- Phone/TV unit tasks and hosted-API debug APK assembly pass. The hosted Supabase live-activity migration is applied and verified.

### Content discovery V2 (2026-09-11, local uncommitted work)

- Extended authenticated viewing checkpoints to live channels on Android phone and TV, and added a dedicated `popularLive` rail so channel popularity is driven by real starts, distinct viewers, and accumulated watch time rather than provider order.
- Reweighted Trending with 24-hour/7-day/30-day time decay, stronger unique-viewer weighting, watch-time and completion signals, plus artwork/year quality tie-breakers for cold catalogs.
- Personalized results now require actual 180-day account history, fall back to Trending for cold accounts, penalize already-watched titles, and apply category/media diversity so the first screen is not dominated by one package.
- Home hero selection now prefers personalized, then Trending, then Latest candidates with usable artwork/metadata instead of selecting the provider's first movie or series.
- Applied and verified the `content_discovery_v2_live_activity` migration on hosted Supabase staging; live viewing checkpoints are now accepted by the private activity table.
- Focused discovery tests, API typecheck, all database migrations through the PGlite verifier, Android phone/TV Kotlin compilation, inline mobile JavaScript syntax, and whitespace checks pass.

### Dynamic discovery and personalization (2026-09-11, local uncommitted work)

- Added a private catalog discovery registry whose first-seen timestamp survives catalog generation replacement. Existing current-catalog items are backfilled from their snapshot timestamp, and every later catalog sync upserts `last_seen_at` without changing `first_discovered_at`; Recently Added is therefore ordered by actual platform discovery time rather than provider/manual order.
- Added authenticated, idempotent mobile/TV playback checkpoints. The API accepts only current-catalog VOD/series identifiers, caps each watch-time increment at 120 seconds, rate-limits devices, and independently verifies the 90% completion threshold.
- Trending is calculated live over the rolling prior 30 days from starts/views, distinct viewers, accumulated watch time, and completions. No manual sort field or static title list participates in its ranking.
- Recommended for You V1 builds a per-account 180-day category/genre affinity from watch time, starts, and completions, then ranks the current catalog using that affinity. Cold accounts fall back to the same activity-based Trending feed.
- The managed catalog response now includes `trending`, `latest`, and `recommended` rails. Android phone renders them on Home and reports starts plus 30-second watch heartbeats; Android TV has a dedicated Home/Discover surface using the same rails and reports the same playback signals, including series episode activity against the parent series.
- Verification passes: 97 API tests (2 skipped), API build/typecheck and focused lint, Android phone/TV unit tasks and both debug APK assemblies. Supabase SQL lint could not run because the local Docker/Postgres service was not running.

### Authenticated OTT device-session foundation (2026-09-11, local uncommitted work)

- Added an authenticated `POST /v1/mobile/session` flow that accepts the app's hidden installation identity, silently registers or re-verifies the device, selects the active subscription, enforces `plans.max_devices` under a subscription row lock, and issues the managed player session in one transaction.
- New-device overflow no longer silently evicts the oldest device in this flow. It returns a structured `DEVICE_LIMIT_REACHED` conflict with the current device list so the future account/device-management UI can require an explicit customer choice. The legacy MAC/key activation endpoints remain temporarily available for older clients.
- Added rotating, hashed player refresh tokens and `POST /v1/mobile/session/refresh`. Player access tokens expire after 15 minutes, refresh tokens after at most 90 days, and both are capped by subscription expiry; rotated raw tokens are never stored.
- Android phone managed login now uses its existing Supabase email/password authentication and encrypted Supabase refresh-token store, passes the installation ID silently to the new API, and automatically reopens the managed player session after access expiry. The normal phone flow no longer bootstraps or polls a visible Virtual MAC/Device Key.
- Android TV now uses the same Supabase email/password and hidden-installation flow as phone, persists the account session with Android Keystore, restores it on launch, and silently reopens expired player sessions. Its MAC/key activation panel has been removed.
- Customer-facing branding is now `+Nova` across the website, Android phone, Android TV, email copy, splash/loading surfaces, and launcher/TV assets. The established navy/gold logo artwork is unchanged; it now replaces the Android template launcher and TV placeholder icons. Compatibility-sensitive internal keys, package IDs, URLs, headers, and bridge names retain their existing identifiers.
- Verification passes: all 95 API tests (2 skipped), API typecheck/build, device migration execution through PGlite, web lint/typecheck/production build, Android debug unit tests, and phone plus TV debug APK assembly.

### Compact cached home and freshness window (2026-09-11)

- Mobile and TV now read a bounded Room first-paint snapshot: at most 24 saved titles and 12 categories per Live/VOD/Series kind. This keeps the native-to-UI payload small even when a provider exposes hundreds of packages and thousands of titles.
- Personal Xtream repeat login still validates the credentials and refreshes the three category indexes. When the saved catalog is no more than 15 minutes old, mobile retains its cached title previews and skips the expensive provider-wide Live/VOD/Series list requests; stale or incomplete caches continue through the existing refresh path.
- The provider identity scope still excludes the password, so authentication is never skipped: an expired or mistyped password cannot be accepted merely because Room contains an older catalog.
- N15 verification against the largest of the three temporary test providers showed the compact Room snapshot read in 43ms and all 72 title nodes rendered in about 287ms. Logs confirmed `fresh=true`, successful authentication/category validation, and no Live/VOD/Series stream-list request. The earlier equivalent repeat display was about 8.0s on the same heavily janky emulator.

### Three-provider Android compatibility and timing QA (2026-09-11)

- Tested three authorized one-day Xtream subscriptions on the `NPlayer_Android15` phone emulator, covering o7tv, Eagle, and Atlas-derived hosts. Credentials were supplied ephemerally, were not written to project files, and must not be copied into logs or documentation.
- All three providers authenticated and loaded through the real Android Xtream path. Cold end-to-end catalog display was approximately 6.0s, 5.7s, and 8.5s respectively. The initial coherent previews contained Live/VOD/Series together (107, 114, and 144 items) rather than exposing the earlier Live-only/coverless intermediate home state.
- The equivalent standard `get.php` URL also succeeded through the app's Direct M3U login for all three hosts. As designed, these URLs are recognized and routed through the bounded Xtream APIs instead of relying on the providers' raw playlist download. Repeat display was approximately 2.6s, 4.3s, and 8.0s; the largest provider remained dominated by its 3.7MB/9,111-item VOD response and emulator rendering.
- Provider timing telemetry separated network/parse work from UI lag. Authentication took roughly 0.13-1.49s, category requests ran concurrently, and the largest individual catalog phase was the Atlas-derived VOD response at about 3.1s including roughly 0.57s parsing. This evidence confirms that PC/emulator rendering does not invalidate the provider timing measurements.
- Series detail retrieval passed on all three providers, returning 2, 62, and 10 episodes for the sampled series. Sampled live streams from all three reached Media3 `READY` and `isPlaying=true`; observed startup was about 5.3s for o7tv, 4.9s for Eagle, and 16s for the Atlas-derived sample.
- Raw `get.php` download probes remain provider-dependent: two hosts returned the nonstandard HTTP status 884 and Eagle did not return headers inside 30 seconds. This does not break the app's standard Direct M3U login because `get.php` is converted to Xtream before loading; ordinary non-Xtream `.m3u` URLs still use the streaming parser and require a separate real-file provider test when one is available.
- Emulator frame data recorded 69.73% janky frames (96.30% by the legacy metric), 36ms median, 133ms p95, and 300ms p99. Use these results for functional state/startup validation only; playback smoothness and final UI performance still require physical ARM phone/TV hardware.

### Deferred owner decisions and external dependencies (2026-09-07)

- The owner has not yet selected the final hosting/deployment platform, production database/Redis arrangement, payment provider or webhook contract, or IPTV control-panel integration. Do not invent these contracts or bind core business logic to a vendor before the owner supplies details.
- If the control panel will provision subscriptions automatically, obtain its API/authentication, webhook, error-code, rate-limit, package, renewal, suspension, and external-reference/idempotency documentation. If management will be manual, expose the existing server-side inventory operations through a separately authorized admin boundary instead.
- The dedicated catalog worker is implemented but intentionally not deployed because no continuously running worker host has been selected. Vercel continues serving the API with request-path catalog refresh enabled; do not disable it until a worker is deployed and observed healthy.
- Multi-provider IPTV compatibility remains pending until an active authorized test subscription from another provider is available. Never encode Eagle-specific assumptions into shared parsing, authentication, or playback logic.

### Catalog resilience, durable storage, and telemetry foundation (2026-09-07, local uncommitted work)

- Distributed catalog refresh locking now fails closed when Redis is unavailable; an API instance no longer pretends it acquired the lock and contacts the provider during a Redis fault.
- Added a bounded per-host provider bulkhead with configurable active/waiting limits, Redis-backed cross-replica leases, fail-closed coordination, hashed hostname keys, and regression tests.
- Split catalog queue production from timer-worker execution. A serverless API can keep `CATALOG_QUEUE_ENABLED=true` while `BACKGROUND_WORKERS_ENABLED=false`, and a continuously running process can consume the same Redis queue through the new `start:catalog-worker` entry point.
- Added a staged `CATALOG_REQUEST_REFRESH_ENABLED=false` mode. With a healthy dedicated worker, an uncached managed first login returns HTTP 202 `Catalog preparing` rather than synchronously performing a long provider refresh; mobile retries after three seconds and TV keeps retrying while showing any saved Room catalog.
- Expanded cache-first managed behavior on both Android clients. Mobile and TV now render their saved subscription-scoped Room snapshot before checking the API, then replace it after a successful refresh.
- Added the `durable_catalog_storage` migration with private forced-RLS catalog snapshot/category/item tables and indexed SQL paging. Stream URLs are AES-256-GCM encrypted with purpose-bound AAD before Postgres storage; 500-row staging inserts plus a short atomic generation-pointer promotion avoid exposing partial catalogs or holding a long transaction during encryption/import.
- Redis remains the fresh/hot-page layer. Managed catalog reads now fall back to the durable Postgres index/page before contacting a provider.
- Added low-cardinality performance samples and Prometheus p50/p95/p99 output for login/home/category/catalog-sync/playback-start metrics. Catalog timings are recorded server-side; managed mobile and TV report playback startup without sending account IDs, subscription IDs, titles, URLs, or credentials.
- Added focused lock-failure, provider-bulkhead, first-login 202, and Android preparing-response regression tests plus a `test:load` command. API typecheck, 87 API tests (2 skipped), PGlite migration verification, Android network tests, and mobile/TV Kotlin compilation pass. No emulator was run.
- The `durable_catalog_storage` migration was applied to hosted Supabase staging on 2026-09-07 and verified with all four private catalog/telemetry tables under forced RLS. The clean committed API was deployed to Vercel staging as `dpl_2BYLg5LgXw8LzDQkMtAFckBAh2J9`; liveness/readiness pass with PostgreSQL available and Redis active. The dedicated worker still needs a continuously running host and observation before request-path refresh is disabled. See `docs/catalog-worker.md`.
- Documented a SwiftUI path in `docs/ios-swiftui-architecture.md`: managed HTTP/JSON contracts are directly reusable, while Media3/Room/WorkManager and personal Xtream/M3U execution need native Apple equivalents or a Kotlin Multiplatform extraction.

### Provider-neutral order idempotency (2026-09-07, local uncommitted work)

- Checkout creation now requires a client-generated UUID in the `Idempotency-Key` header. The profile keeps one key in session storage across network failures and clears it only after paid-session confirmation succeeds.
- Added provider-neutral private order fields for the key, SHA-256 purchase fingerprint, payment-provider name, provider checkout reference, and private redirect URL. A unique `(user_id, idempotency_key)` index is the final database race guard.
- Order creation is serialized per customer with a transaction-scoped PostgreSQL advisory lock, preventing two simultaneous requests—even with different retry keys—from both passing the open-checkout check.
- Reusing a key with the same canonical provider/plan/amount/currency/quantity/customer reference returns the original order and checkout URL. Reusing it for a different purchase returns HTTP 409.
- Stripe receives a deterministic hashed provider idempotency key. Ambiguous provider/network failures preserve the order and inventory reservation so the same request can safely recover the original Stripe Checkout Session instead of creating or cancelling competing orders.
- The shared `PaymentIdempotencyService` is not Stripe-specific; future payment adapters should reuse the same API/database contract and pass its derived key to providers that support native idempotency.
- The `provider_neutral_order_idempotency` migration was applied to hosted Supabase staging on 2026-09-07. Hosted verification confirmed the new columns and both uniqueness indexes. The API deployment above and clean committed web deployment `dpl_H8s4ww3or8u9WLbgpoj5LEFb9NXB` now serve the implementation on staging.
- Provider-independent verification after deployment passed all 3 synthetic load/failure/bulkhead tests and all 6 checkout-idempotency tests. No live IPTV-provider test was possible because no active test subscription was available.
- Final provider-independent release gate passed on 2026-09-07: 93 API tests (2 skipped), API typecheck/build, all 9 database migrations, web lint/typecheck/production build, and Android debug unit tests plus mobile/TV APK assembly across 173 Gradle tasks. No emulator or live IPTV subscription was used. The two prior React effect lint findings were fixed, and a tracked-file credential scan found no test host credentials, GitHub token, Supabase service-role token, or private key.

### Android catalog-cache foundation (2026-09-02, local uncommitted work)

- Added a shared `core:catalog` Android module using Room 2.8.4 and WorkManager 2.11.2 for both mobile and Android TV.
- Personal catalog indexes and fetched package pages are persisted under a one-way provider scope; raw Xtream passwords and credential-bearing M3U URLs are not stored in Room or WorkManager.
- Repeat provider connections now show the saved package index before the foreground provider refresh completes. Cached package reads use indexed SQL `LIMIT`/`OFFSET` queries rather than Kotlin `drop`/`take`.
- Xtream category-index refreshes preserve previously cached package pages. Foreground package responses are upserted for later phone/TV reuse.
- Added unique, network-constrained WorkManager scheduling infrastructure, but deliberately left the worker credential-free until a managed-session resolver or an explicit encrypted personal-credential opt-in exists.
- M3U downloads now parse directly from Okio's `BufferedSource`, retain only the first UI preview plus category counters, and insert normalized items into Room in bounded 500-row chunks. Completed imports are atomically promoted from a temporary generation; failures delete the partial generation and preserve the last-known-good catalog.
- Direct M3U input now tolerates Markdown-escaped separators and automatically uses Xtream endpoints when the URL is a compatible `get.php` playlist. Raw M3U refreshes retain ETag/Last-Modified validators for conditional requests.
- Xtream category indexes are fetched concurrently, followed by one concurrent preview package per Live/VOD/Series kind. The home screen is published only as one coherent three-kind snapshot, preventing the temporary Live-only or coverless states seen after login.
- Provider timing telemetry measures authentication, category, package, and M3U download/parse phases without logging credentials. N15 cold-login verification against the temporary test subscription improved the critical catalog path from roughly 6–7 seconds to about 3.6 seconds.
- The phone series detail screen now uses a vertical, cover-backed episode list. Returning to all series restores the exact category, preview limit, and scroll position; this was visually verified on the N15 Android 15 emulator.
- Refined the phone series detail spacing so the return action is visually separated from episode one. Rebuilt the native player chrome around dark navy translucent panels, a contained close action, clearer transport hierarchy, and a matching navy/gold settings sheet instead of the platform-gray dialog.
- Added persistent Arabic/English selection to both login and in-app Settings. The mobile shell switches RTL/LTR and localizes authentication, navigation, catalog controls, settings, episode labels, native player actions/status, track dialogs, programme-guide states, and playback errors. Arabic and English login plus the English player/settings flow were visually verified on N15.
- Completed the mobile bilingual audit for catalog search, package-browser counts/pagination, empty states, provider loading, and playlist error paths. Dynamic provider titles remain provider-supplied rather than translated. The language choice is stored locally and passed to the native player without persisting credentials.
- Final no-emulator verification passed: inline mobile JavaScript syntax, Android mobile and TV debug APK assembly, network unit tests, and `git diff --check`. No test subscription URL, credentials, or GitHub token is present in tracked changes.
- Full Android debug unit tests and mobile/TV APK assembly pass across 173 tasks. The next optimization slice is evidence-led tuning from provider timings, especially slow hosts and very large raw M3U playlists.

- Last consolidated: **2026-08-31**.
- Repository: `Rhassane0/crystal-stream-platform`.
- Current branch: `main`.
- Local and remote `main` matched commit `3f70e3a80e488fc47f1106df4a6a2808e78c2b8f` before this handoff update.
- The temporary feature branch `codex/hosted-activation-rotation` was fully merged, verified tree-identical to `main`, and safely deleted locally and remotely.
- The current mobile catalog/player work is committed and pushed to `main` in `50436b4` and `3f70e3a`.
- The production API deployment for `3f70e3a` is `dpl_PM5u3qXJY3Uvq6p8hSBiAdTtArpB`; the stable staging API alias is ready and reports PostgreSQL plus Redis available.
- The worktree was clean before this `PROGRESS.md` handoff update. Temporary phone screenshots and one-off verification scripts are not project artifacts and must not be committed.

## Product definition

+Nova is an Arabic-first IPTV media-player platform with:

1. A customer website for accounts, sandbox/ future real purchases, subscription status, downloads, and device activation.
2. A managed subscription mode where +Nova assigns an encrypted IPTV credential after payment but never emails or exposes reusable Xtream/M3U credentials to the customer.
3. A bring-your-own-playlist mode where a user can use personal Xtream credentials or a direct M3U URL without purchasing from +Nova or activating through the website.
4. Android phone and Android TV clients with native Media3 playback.
5. A NestJS/Fastify control-plane API backed by PostgreSQL/Supabase and Redis.

+Nova is a player/control platform, not a content owner. Commercial release remains blocked on content-rights evidence, provider/payment approval, legal documents, security review, operational readiness, and store/distribution policy.

## Current system map

| Area | Current implementation | Important boundary |
| --- | --- | --- |
| Website | Next.js app in `apps/web`; copyright-safe Arabic-first public player showcase plus Downloads, signed-in package previews/subscriptions, Manage Playlist/device activation, customer dashboard, Support, legal/contact, signup/signin and password recovery | Public `/` presents +Nova only as a media player and shows no catalog, activation form, or package prices; TMDB metadata previews and commercial/account controls are separated into authenticated customer surfaces |
| API | NestJS 11 + Fastify in `apps/api`; health, auth, customers, devices, sessions, IPTV, orders, payments, notifications and audit modules | Business rules belong in the API/domain layer and must remain portable across hosting providers |
| Database/Auth | Hosted Supabase staging plus reproducible local Supabase migrations/fake seed | `app_private` is server-only, RLS is enabled/forced, and browser/mobile roles have no table grants |
| Sessions/cache | Redis via `ioredis`, with deterministic in-memory fallback only for local tests/development | Production requires Redis; raw player tokens are hashed and never persisted in plaintext |
| Mobile | Android WebView shell with narrow native bridges plus Media3 player | WebView receives display metadata/item IDs only; native memory retains playable URLs and managed session tokens |
| Android TV | Native Compose for TV activation/catalog/player/settings flow | Physical-TV remote, codec and long-playback QA are still required |
| Payments | Stripe sandbox checkout, signed webhook, authenticated return confirmation and idempotent fulfillment | No live card, real payout or production payment workflow is enabled |
| APK delivery | Public `app-downloads` bucket in Supabase Storage | Stable public object links; temporary upload policies must be exact-object policies and removed immediately after uploads |

## Deployment and environment state

- Test website: `https://crystal-stream-staging-web.vercel.app`.
- Test API: `https://crystal-stream-staging-api.vercel.app`.
- API readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`.
- Hosted database/Auth: Supabase project `crystal-stream-staging` (`kccccpvtzuurxjfttkry`, `eu-west-1`, PostgreSQL 17).
- Hosted Redis: Vercel Marketplace Redis in `dub1`, currently a small free test plan.
- Mobile/TV downloads are served from the Supabase Storage `app-downloads` bucket through the website Downloads page.
- The website/API are intentionally `noindex` test deployments. Vercel is acceptable for the current staging phase but is not the intended permanent worker/runtime platform.
- The current website and API are deployed from `main`; confirm the exact website deployment revision in Vercel before making unrelated release changes.
- Local Supabase/Docker remains the reproducible environment for migration verification, fake fixtures and destructive resets. Docker, local API and local web do not need to run for hosted staging or installed cloud-configured APKs.
- Hosted staging and a future production environment must remain separate. Never apply `supabase/seed.sql` or local fake credentials to hosted production.

### Last verified hosted business state

- On 2026-08-21 the existing staging customer's previous QA order/subscription/binding was deliberately reset so the Stripe sandbox → fulfillment → website activation → app playback flow could be recorded again.
- The Auth user, customer profile and registered phone identity were preserved.
- Immediately after that reset, hosted verification showed zero orders, zero subscriptions, zero active device bindings, one available test IPTV credential and zero temporary APK-upload policies.
- Treat those counts as the **last verified checkpoint**, not a permanent invariant; query hosted state again before another destructive reset or recording.
- The temporary provider was reported to expire at `2026-08-22T15:50:34Z` with one concurrent connection. Revalidate it before further QA and assume it is unusable after that timestamp.

### Last verified mobile APK delivery

- Latest explicitly uploaded mobile debug APK: 17,775,840 bytes.
- SHA-256: `C7DA0D1AADA34E541819CB5B4DE6A94E083C550052C23AC2D3FF55ECEBE07CD3`.
- This APK contains managed activation, personal Xtream/M3U playback, rotation preservation, the compositor-safe locally bundled rounded icon font, the complete searchable package index, provider-native category paging, in-app page caching, branded missing-artwork fallbacks, and the compact native vector player controls.
- Install updates over the existing app. Do not uninstall during device-identity QA because Android backup is disabled and uninstalling regenerates the installation identity, Virtual MAC and Device Key.

## Implemented user flows

### Managed subscription flow — verified on a real Android phone

1. Customer signs into the staging website with Supabase Auth.
2. Customer starts Stripe sandbox Checkout using test payment data; no real charge occurs.
3. Signed webhook and/or authenticated return confirmation records payment and fulfills the order idempotently.
4. A reserved encrypted IPTV credential is assigned to an active subscription. Its end is capped at the earlier of plan duration and provider expiry.
5. The app generates/displays a stable installation Virtual MAC and secret Device Key.
6. The signed-in customer enters that pair on the website activation page.
7. The API transaction enforces the plan's `max_devices` rule and creates/refreshes the binding.
8. The app exchanges the activated identity for a short-lived revocable player session.
9. The app receives a normalized managed catalog and plays provider-backed Live/VOD/series streams natively.

This complete path has passed on a physical phone, including smooth playback. Provider credentials are not emailed or returned to the website. Stream URLs remain native-side and are not injected into the WebView, although a sufficiently modified client can still inspect URLs delivered to the native app; strict anti-extraction would require provider-issued short-lived URLs or an expensive streaming proxy.

### Personal media-player flow — implemented in the mobile APK

- A user can select Xtream and enter a personal host, username and password, or select M3U and enter a direct URL.
- No +Nova account, purchase, subscription or website device activation is required.
- Requests go directly from Android to the provider through `PersonalIptvClient`; credentials are held only in active native process memory, are not logged/persisted, and are cleared when modes change or the user signs out.
- Personal Xtream supports authentication, catalogs, categories, paging, search, series episodes, short EPG and playback.
- Personal M3U supports bounded 10 MiB download, parsing, categories, paging/search and playback.
- The debug APK permits HTTP/HTTPS providers because many test IPTV services use cleartext HTTP. Release builds currently require HTTPS until an explicit release cleartext policy is approved.
- The credential-entry WebView no longer loads third-party executable scripts. The previous external Iconify dependency was replaced with a bundled local SVG renderer.

## Core business and security rules

### Identity and authorization

- Supabase Auth owns website password hashes. +Nova must never store a second customer password or plaintext password.
- Website customer endpoints require a verified Supabase bearer token and scope all reads/writes to its subject.
- `ALLOW_DEMO_AUTH` and the demo header are local-only and forbidden in production.
- Mobile/TV managed playback does not require entering the customer's website password on the device. It uses installation identity + Virtual MAC + Device Key + short-lived player session.
- Virtual MAC is a display/lookup identifier, not proof of possession. Device Key and installation identifiers are stored only as hashes.

### Subscription and device rules

- Subscription time begins at payment/fulfillment, not first playback.
- `plans.max_devices` is enforced transactionally while locking the subscription row.
- Same-device activation is idempotent.
- Multiple devices are allowed up to the plan limit. At capacity, activating a new device revokes only the oldest active binding/session and preserves binding history.
- The old historical “one active device per subscription” rule is superseded.
- `plans.max_connections` is **not yet enforced as playback concurrency**. Device sessions must not be counted as active streams.

### Credentials and catalog security

- Managed Xtream/M3U inventory is encrypted with AES-256-GCM using a random 12-byte IV, authentication tag and purpose-bound AAD. The current database format stores `encryption_key_version`, but application encryption always writes version `1` and decryption still uses only the single configured key; **production key rotation is therefore not implemented yet**.
- Deterministic keyed fingerprints support duplicate detection without plaintext comparison.
- Private provider credentials, credential-bearing URLs, raw player tokens, encryption keys and service-role keys must never appear in browser payloads, logs, Git or email.
- Local development keys may exist only in an ignored local `.env`. Staging may use the deployment platform's encrypted secret store. Production encryption/fingerprint keys must not be committed, baked into images, stored in deployable `.env` files or broadly visible to developers.
- Production should obtain keys through an external secrets manager or KMS using workload identity and least-privilege permissions. Human access should be denied by default; any necessary break-glass access must be time-limited and audited. The API/worker workload must have only the exact decrypt operations it requires, and key access must be monitored without logging plaintext or key material.
- Implement a real key lifecycle before production: identify keys by version/ID, encrypt new records with the active version, retain previous versions only for controlled decryption, re-encrypt old records gradually, rotate the HMAC fingerprint key separately, back up/escrow encryption capability safely and document compromise/recovery/revocation procedures.
- Preferred stronger design: envelope encryption. Keep a non-exportable root key in KMS/HSM, use short-lived AES-GCM data-encryption keys in application memory, and store only ciphertext, IV, tag, encrypted data key and key ID with each record. A secrets manager alone reduces accidental/human exposure but does not protect data from an attacker already executing with the API workload's decrypt permission.
- Do not place the application master key beside its ciphertext in the same PostgreSQL/Supabase trust boundary merely for convenience. Supabase Vault can serve database-side secret use cases, but the managed IPTV root key should remain in an external security boundary.
- Provider URLs are checked against loopback, LAN, link-local, metadata, multicast, documentation and mixed public/private DNS targets. Deployment-level egress controls are still required for DNS rebinding defense.
- Debug remote IPTV preview is disabled in hosted staging; the personal mobile mode is a separate direct-on-device path.

### Payments and fulfillment

- Stripe webhook signatures and payload bounds are implemented.
- Event idempotency is already implemented through unique `(provider, provider_event_id)` storage plus `ON CONFLICT DO NOTHING`.
- Payment/order totals and customer ownership are verified; payment upsert, order row locks and fulfillment are idempotent.
- A durable payment worker with `FOR UPDATE SKIP LOCKED` exists, but timer workers are disabled on Vercel serverless. Production still needs a continuously running worker, dead-letter/replay tools, reconciliation, refunds, disputes and chargeback handling.

### Sessions, heartbeat and rate limiting

- Player-session activation, validation, idle-TTL refresh, same-device rotation, targeted device revocation and account-wide revocation are implemented in Redis Lua scripts.
- Heartbeats already validate/refresh Redis state without a PostgreSQL write on every ping.
- Bootstrap, activation, session issuance and heartbeat rate limits use hashed subjects in Redis; configured Redis failures fail closed rather than silently bypassing enforcement.
- The missing connection-control feature is a playback-bound Redis lease, not another session heartbeat implementation.

### Catalog caching and background work

- Xtream and M3U adapters, bounded requests, paging/search, series details, short Xtream EPG, provider circuit breaking and URL policy are implemented.
- Fresh catalogs are cached for 5 minutes and stale fallback for 30 minutes.
- Redis `SET NX` refresh locking already prevents the ordinary same-subscription cache stampede.
- A custom Redis sorted-set queue, deduplication key, retries/backoff, worker loop and durable `catalog_sync_runs` records already exist.
- BullMQ is therefore not a missing first implementation. It is a possible future replacement when dedicated workers are deployed, mainly for visibility timeouts, crash recovery, observability, concurrency and dead-letter behavior.
- Hosted Vercel background workers are disabled, so the current managed request path is still only partially decoupled: a fresh cache is returned immediately; on a miss, one lock winner may synchronously fetch/parse the provider catalog while other requests receive stale data or an in-progress error. This avoids the normal 1,000-fetch stampede while Redis is healthy, but the winning request can still time out on a cold/large catalog.
- There is a specific Redis-outage risk to correct: the current refresh-lock fallback proceeds as though the lock was acquired after a Redis error. Multiple API instances could therefore refresh the same provider concurrently during a Redis outage. Production must serve stale/fail safely or use a durable fallback lock; it must not allow every request instance to contact the provider.
- Production target: provider fetch/parse happens only in a dedicated worker. Fulfillment/activation and jittered refresh-ahead scheduling enqueue one deduplicated job. The API reads fresh cache, otherwise returns a last-known-good stale snapshot and enqueues refresh, or returns `202 Catalog preparing` plus `Retry-After` when no snapshot has ever succeeded. A customer request must not wait for a full provider synchronization.
- Refresh schedules must use jitter rather than putting every catalog on identical 15-minute boundaries. Credentials/subscriptions must still be checked for expiry/revocation before serving stale metadata, and revocation/replacement must invalidate related catalog state.
- Full catalogs are currently serialized into Redis. This is acceptable for staging but not optimal at scale or on the current 30 MiB plan; durable indexed catalog storage and hot-page caching remain future work.

## Current uncommitted Android UI/player checkpoint (2026-08-22)

The following ideas are present locally but are **not yet accepted as complete**:

- Picture-in-Picture declaration and automatic entry when the user leaves during active playback.
- Cleaner package-browser counts instead of raw “loaded +N” debug wording.
- An English/Arabic toggle on the device-activation screen.
- Automatic recovery from Media3 `ERROR_CODE_BEHIND_LIVE_WINDOW` by seeking to the live edge.

Required corrections before commit/build/upload:

1. Restore `playerChrome.visibility` after leaving PiP, verify `onStop` ordering, use appropriate Android 12+ auto-enter behavior/aspect ratio and test Home/Back/rotation/PiP on a real phone.
2. Consolidate error handling. `MediaPlayerEngine` currently retries behind-live-window while `MainActivity` has a second listener that can display an error at the same time; the new `onError` callback is currently unused. Add bounded recovery so a permanently bad stream cannot retry forever.
3. Replace the partial inline activation translation with one centralized translation dictionary, persist the selected locale, update `dir`, translate all activation instructions/statuses and avoid overwriting live native status with generic copy. The current code references a missing `activation-instructions` ID.
4. Make package counts media-aware. The current label says “Channels” for Live, Movies and Series; use the correct localized noun or a neutral localized “items” label.
5. Run inline-JavaScript validation, Android unit tests, Kotlin compilation and APK assembly, then perform physical-phone visual/PiP/playback QA before publishing another APK.

## Backend improvement judgment and portable target

| Proposed improvement | Actual status | Optimal next action |
| --- | --- | --- |
| Move NestJS away from Vercel | Correct eventual direction; not urgent for staging | Keep Vercel for current tests. Add a deployment-neutral Docker image and separate API/worker entry points before selecting Render, Railway, ECS or another container host |
| BullMQ catalog synchronization | Custom Redis queue, refresh lock, retries and durable run records already exist | Do not duplicate it now. Later adopt BullMQ or harden the custom queue in a dedicated worker; add crash-safe claims, jitter, concurrency, dead-letter/replay and metrics |
| Redis-backed heartbeats | Already implemented; heartbeats do not write every ping to PostgreSQL | Implement separate playback stream leases for `max_connections` using atomic Redis Lua + TTL + best-effort release |
| Stripe webhook idempotency | Already implemented at database, webhook, payment and fulfillment layers | Move accepted events to a continuously running worker; add reconciliation, retry/dead-letter/replay, refund/dispute handling and admin visibility |

The desired future runtime is:

```text
Next.js website
      |
      v
Stateless NestJS API containers
      |--------------------|
      v                    v
PostgreSQL/Supabase       Redis
      ^                    |
      |                    v
Dedicated worker containers
  - catalog sync
  - payment fulfillment/recovery
  - notification delivery
```

- API and worker should use the same image with different startup commands.
- Timer workers must not run inside autoscaled request-serving API replicas.
- Standard HTTP is sufficient for the current app; WebSockets are not required merely to leave Vercel.
- Keep Postgres/Supabase and Redis behind interfaces/environment configuration so hosting can change without rewriting business logic.
- Isolate the optional `@vercel/functions` database-pool hook; it must not become a permanent runtime dependency.

## Prioritized next work

### Phase 0 — protect and finish current local work

1. Review/fix the four Android UI/player issues listed above without touching unrelated user changes.
2. Validate JavaScript syntax, Android unit tests, Kotlin compilation and debug APK assembly.
3. Install over the existing phone app and test activation, personal Xtream/M3U, portrait/landscape, PiP entry/exit, live-window recovery, controls and 30–60 minute playback.
4. Revalidate or replace the expired/expiring temporary provider before attempting another paid-flow recording.
5. Only after successful QA: update this file/current status, commit to `main`, push, rebuild with hosted public config, replace the mobile Storage object with temporary exact-file policies, remove those policies, and verify the public hash byte-for-byte.

### Phase 1 — enforce real playback concurrency

1. Add a Redis playback-lease service separate from player sessions.
2. Atomically acquire a lease at playback start against plan `max_connections`.
3. Refresh only while actually playing, release on stop best-effort, and rely on TTL after crashes/network loss.
4. Revoke leases on device/subscription/account revocation.
5. Add Lua concurrency/race tests, multi-device tests, Redis outage behavior and metrics.
6. Document that direct provider URLs make this soft client enforcement unless the provider supports short-lived tokens or +Nova proxies the stream. Do not introduce a bandwidth-heavy proxy without an explicit business/legal decision.

### Phase 2 — make the backend hosting-neutral before migrating

1. Add a multi-stage production Dockerfile and non-root runtime.
2. Split `main.ts` API startup from a `worker.ts` process that owns catalog/payment/notification loops.
3. Ensure serverless staging uses `BACKGROUND_WORKERS_ENABLED=false`; container workers use an explicit worker role rather than timers hidden in API replicas.
4. Add graceful shutdown, liveness/readiness, structured JSON logs, request/job correlation, metrics and resource limits.
5. Isolate Vercel-specific pool attachment and document a portable deployment contract.
6. Test the same image locally before choosing a permanent host. The initial host can be simple; architecture should remain portable to ECS/Kubernetes later.

### Phase 3 — harden catalog scale and workers

1. Decide whether to harden the custom queue or replace it with BullMQ in the dedicated worker.
2. Add visibility/processing leases so a worker crash cannot lose a claimed job.
3. Make provider synchronization worker-only in the production/container deployment. Warm the catalog from fulfillment/activation and enqueue refresh-ahead jobs with randomized jitter.
4. Change the API contract to fresh → stale + deduplicated refresh → `202 Catalog preparing` + `Retry-After`; never make a production customer request wait for full provider fetch/parsing.
5. Fix Redis-outage locking so multiple API instances cannot stampede the provider. Define whether the safe fallback is durable locking, stale-only service or temporary `503`.
6. Add bounded concurrency/bulkheads per provider, dead-letter/replay, operator metrics, explicit invalidation on credential revocation/replacement and subscription/provider-expiry checks around stale responses.
7. Stop treating complete serialized catalogs in small Redis as the long-term durable catalog store. Design indexed durable categories/items keyed by credential/source, store safe stream locators where possible, and use Redis for hot pages/locks rather than every full catalog.
8. Run capacity tests with very large catalogs, search/paging, simultaneous cold starts, provider timeouts, worker crashes, Redis loss and database pressure.
9. Add standard-M3U XMLTV ingestion only when an explicit guide source is available.

### Phase 4 — production payments, inventory and operations

1. Run webhook acceptance quickly and process durable events in the payment worker.
2. Add retry limits, dead-letter/replay, reconciliation, refunds, disputes, chargebacks and provider-expiry reconciliation.
3. Build a separately authorized admin boundary for inventory import/validation/reservation/revocation, provider health, sync runs, payment events and audit history.
4. Complete notification templates, delivery preferences, consent/unsubscribe rules and retention cleanup.
5. Introduce a deployment-neutral `KeyProvider` boundary so local/staging secrets and the future production KMS implementation do not leak into credential-domain logic.
6. Implement real encryption-key version selection/decryption, staged re-encryption, separately versioned fingerprint keys and startup validation that fails closed when managed credential/payment features are enabled without valid keys.
7. For production, use workload identity with an external secrets manager/KMS, least-privilege decrypt permissions, access auditing and a documented break-glass procedure. Prefer envelope encryption with a non-exportable root key.
8. Add key/secrets rotation drills, compromise recovery, secure encryption-key backup/escrow, database backup/restore tests, disaster recovery and audit/retention runbooks.

### Phase 5 — client/product completion and release gates

1. Complete Arabic/English runtime i18n, accessibility, RTL review and real-TV remote/focus QA.
2. Complete long-playback, low-memory, codec, short-EPG, subtitle/audio and standards-compliant M3U/XMLTV QA on real ARM phone/TV hardware.
3. Add customer device naming/removal/history and replacement cooldowns.
4. Decide production policy for personal playlist credential persistence/sync; cloud sync requires explicit consent, encryption and deletion controls.
5. Finish account deletion/export, versioned Terms/Privacy consent, production email recovery/MFA decision and administrator authorization.
6. Complete copyright/licensing evidence, TMDB commercial approval/token rotation, payment-provider approval, privacy/retention/legal/support copy, final domains/package IDs/signing keys and store/distribution decisions.
7. Run production security review, egress/firewall controls, load/failure tests, monitoring/alerts and launch rollback plan before accepting real money or publishing store builds.

## Validation baseline and cautions

- The hosted managed flow has passed end-to-end on a physical Android phone: sandbox payment, fulfillment, website activation, managed catalog and playback.
- Rotation preservation and short-landscape layout were fixed and an updated APK was uploaded; later PiP changes still need physical verification.
- Personal Xtream/M3U client unit tests, mobile Kotlin compilation, debug APK assembly and inline-script validation passed before the current uncommitted UI edits.
- API validation has previously included unit/e2e suites, typecheck/build, focused lint and PGlite migration verification. Exact historical test counts vary by checkpoint; rerun current suites rather than relying on an old number.
- Web validation has previously included typecheck, lint, tests, production builds and live route checks.
- `git diff --check` passed at the last published checkpoint. Run it again before every commit.
- Android emulator codec/GPU jank is not a reliable physical-device performance result. Real ARM hardware is the release target.
- Do not run destructive hosted resets by broad user/account assumptions. Resolve exact target records first and use transactions.
- Never commit provider credentials, Stripe secrets, Supabase service keys, encryption keys, Redis URLs or temporary environment files.

## New-chat operating instructions

When continuing this project in a new chat:

1. Read this authoritative section, then `docs/current-status.md`, `docs/data-model-requirements.md` and only the relevant chronological checkpoints below.
2. Run `git status --short --branch` before editing. Preserve all dirty-worktree changes unless the user explicitly identifies them as disposable.
3. Confirm whether the task is local source work, hosted staging work, database work, APK publishing or production planning; do not infer permission for unrelated deployments/mutations.
4. For Supabase work, inspect current hosted state and migrations before any mutation. For APK upserts, use exact-object temporary INSERT/SELECT/UPDATE policies and remove/verify them immediately afterward.
5. For Git publication, stage only explicitly reviewed files, run relevant tests and `git diff --check`, commit to `main` only when requested, push without force and verify local/remote hashes.
6. Keep Vercel-specific deployment details out of core business logic. The future API/worker container split and domain rules must remain provider-neutral.

---

# Chronological implementation log (preserved)

The checkpoints below explain how the project reached its current state. They are
valuable for debugging and provenance, but their “current,” “pending,” branch,
deployment, provider-expiry and test-count statements are historical snapshots.

## Android UI/UX & Player Enhancements (2026-08-22, uncommitted draft)

- Added an initial native Picture-in-Picture implementation to the Android client. It still needs the lifecycle/controller restoration corrections and real-phone tests listed above.
- Replaced raw package-browser debug wording with a first user-facing count format. The current draft incorrectly says “Channels” for Movies and Series and must become media-aware/localized.
- Added an initial English/Arabic toggle to the device-activation screen. It is partial and must be replaced with centralized, persisted translation handling before acceptance.
- Added initial `ERROR_CODE_BEHIND_LIVE_WINDOW` recovery in `MediaPlayerEngine.kt`. It must be consolidated with `MainActivity` error presentation and bounded before acceptance.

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
- Replaced the old 80-chip accessibility ceiling with a complete provider index. Live TV, Movies, and Series now show a +Nova gold/blue “All playlist packages” panel with package totals, loaded totals, generic family badges, provider-order/A–Z sorting, search, and 60-row batches. Every provider category remains reachable without creating hundreds of heavy poster cards on the home screen.
- Package labels are normalized generically: numeric prefixes and decorative symbols are cleaned for display, pipe-delimited prefixes become family badges, and the raw provider name remains the searchable source. No host-specific country, language, or bouquet names are hard-coded, so a different Xtream host or a normal M3U group-title scheme can use the same browser.
- Fixed M3U category identity so the same group-title can exist independently in Live, Movie, and Series catalogs, with separate counts.
- Added a credential-safe configured debug paging route (`GET /v1/device-sessions/debug/iptv-preview/page`) so the test-preview button can page categories without putting the test username/password into the Android/WebView. Manual Xtream/M3U paging continues to use the POST route.
- Emulator verification after the final build: the Live index displayed 706 packages; searching “AUSTRIA” reached the provider category `|AT| ✪ AUSTRIA`, fetched its page, and displayed 47 real channels. API provider counts, targeted API tests (16), API typecheck/build, Android unit tests, and debug APK assembly passed.

### What the provider API cannot provide yet

- Xtream’s public player API gives category IDs/names and streams, but not the IPTV panel’s private entitlement/bouquet-to-category mapping. Therefore +Nova can reliably display every playable provider category and infer generic families, but it cannot promise to recreate the exact 216-row admin package panel from `playlist_packages.txt` for every host. An exact bouquet view would require an owner-supplied provider export/API or a separate package mapping import.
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

- Refined the web shell without changing the +Nova navy/gold palette or page structure: sticky glass header, clearer navigation pills, stronger focus states, restrained card lift/shadows, improved form focus treatment, and more consistent responsive spacing.
- Added a responsive secondary-site menu for tablet/mobile widths so hidden navigation is still reachable; aligned secondary-page metadata, download copy, and footer branding with +Nova.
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

- Replaced the TV placeholder screen with a native Compose for TV client that preserves the +Nova navy/gold visual language and is designed around 10-foot remote navigation.
- Added TV device bootstrap and stable Virtual MAC/Device Key presentation for the website activation flow, plus an activation refresh action that issues a managed player session and loads the normalized catalog.
- Added Xtream username/host/password and direct M3U preview forms. Preview and managed results use the same provider-neutral package model, with separate Live TV, Movies, and Series sections, category/package filtering, bounded card rendering, and refresh/change-provider actions.
- Added a native Media3 player surface with TV-sized metadata, transport controls, Back handling, and focusable cards. Added a TV Settings screen for connection status and provider switching.
- TV validation passed: `:tv:compileDebugKotlin`, `:tv:testDebugUnitTest` (no TV tests were present), and `:tv:assembleDebug`. Real leanback AVD/physical-TV focus, remote key, and long-playback testing remain pending. No commit or push was made.

## Android TV Leanback QA and session/series completion (2026-08-17)

- Installed the official Android 16 Android TV x86_64 system image, created a 1080p Leanback AVD, installed the TV debug APK, and cold-launched the native `TvActivity`.
- Verified the real Compose accessibility/focus tree with ADB: activation refresh receives initial focus, D-pad Down moves to Xtream, Right moves to M3U, and Select switches the provider form while retaining focus. No app fatal exception or app ANR was recorded.
- Fixed cold-launch focus auto-scrolling that hid the +Nova header. The connection screen now explicitly focuses the activation action and restores the list to the top after focus settles, keeping the full branded header and activation panel visible.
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
- Hardened the shared Media3 engine for provider streams with explicit connection/read timeouts, redirects, a +Nova user agent, bounded retry policy, decoder fallback, and MPEG-TS-friendly buffering. Both phone and TV clients receive these changes.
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
- Replaced misleading mock “exclusive” content copy with clearly labelled movie/TV discovery rows. Cards open TMDB information pages rather than implying that +Nova supplies or streams those titles. The homepage includes the approved TMDB logo and required non-endorsement notice.
- The device activation form now renders only after Supabase confirms a signed-in session. While the session is loading or signed out, the Virtual MAC and Device Key fields are absent; the API continues to require a valid bearer token independently of the UI.
- Published the existing cloud-configured Android mobile and Android TV debug APKs on the staging downloads page. The deployed files match the locally signature-verified artifacts byte-for-byte: mobile 16,943,452 bytes and TV 21,230,286 bytes.
- Web typecheck, ESLint, test command, local production build, Vercel production build, live trending/API checks, signed-out initial HTML check, and full cloud APK hash checks passed. The staging alias is `https://crystal-stream-staging-web.vercel.app`.
- This remains a test deployment. The pasted TMDB credential must be rotated, and a commercial TMDB license/approval plus content-rights review is required before a client-facing commercial launch. No Git commit or push was made.
- Consolidated the homepage after review: removed the duplicate activation form, duplicate APK controls, repeated detailed price cards, fake checkout/login modals, inactive search/social links, and the mock live-channel row. Activation, Downloads, and Subscriptions are now concise overview panels that link to their dedicated pages.
- Added top-level iframe navigation so internal homepage links update the real browser route instead of trapping a full site page inside the homepage iframe. The hero, desktop/mobile navigation, footer, activation preview, Downloads preview, and Subscriptions preview now use real destinations; showcase-only controls are no longer interactive buttons.
- Reduced the desktop splash delay from 4.5 seconds to 1.4 seconds. Live verification passed for the consolidated homepage, all six linked internal routes, and both Android APK files. No Git commit or push was made.
- Split the signed-out device-management experience into distinct Sign in and Create account tabs. Registration now has its own email, new-password, and password-confirmation fields, blocks mismatched passwords locally, preserves Supabase email verification/redirect behavior, and displays errors separately from success notices.
- Restyled the shared React page header to match the homepage navigation language: a full-width translucent navy bar, compact stacked +Nova brand, centered rounded navigation pill, language control, and outlined account icon. Removed duplicate Account and Contact links from the primary pill; both remain reachable through their dedicated account action/footer locations.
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
- Kept managed activation unchanged and added an independent personal-playlist mode to the Android mobile app. A customer can now use their own Xtream host/username/password or direct M3U URL without buying from +Nova or activating a device on the website.
- Personal provider requests run directly from the phone and are not sent to the +Nova API. Personal credentials are held only in the active native process, are not persisted, are not logged, and are cleared when switching modes or signing out.
- Removed third-party executable resources from the credential-entry WebView and blocked navigation away from the packaged page. Stream URLs containing Xtream credentials remain in native memory and are not serialized into WebView catalog payloads.
- Added bounded on-device Xtream catalog/category/search/series/short-EPG loading and bounded 10 MiB M3U downloading/parsing. Staging debug builds permit both HTTP and HTTPS providers for real-world QA; release builds continue to require HTTPS until a deliberate cleartext-security policy is approved.
- Added unit coverage for M3U parsing, relative stream resolution, unsafe schemes/malformed artwork, HTTP policy, and URLs containing embedded user information. Android debug unit tests and APK assembly passed, and inline mobile JavaScript syntax was validated.
- Replaced only the mobile APK in Supabase Storage. The public object is 16,977,051 bytes and matches local SHA-256 `14C633F5783C5E78A6392E7DEB2C924DDF4B6F440C801C5E979211876CEAD14C`; the TV APK was untouched. Exact-object temporary upload policies were removed and hosted verification reports zero remaining temporary policies.
- Fixed the icon regression introduced when the external Iconify runtime was removed. Login/logout, navigation, catalog, settings, playback, status, and activation icons now render through a bundled SVG renderer with no CDN or third-party executable dependency.
- The temporary provider expires at `2026-08-22T15:50:34Z` and permits one concurrent connection, so the managed and personal demonstrations must not play that same account simultaneously. This checkpoint is included in the current feature-branch publication.

## Public player and signed-in cinematic redesign checkpoint (2026-08-30)

- Replaced the root-page iframe with a native responsive Next.js public homepage based directly on the supplied `crystalnew2.html` design language. After visual review, the opening viewport was corrected to reproduce the reference composition rather than a loose interpretation: the same Alexandria/Readex Pro/Inter typography, source font sizes, Solar icon family, star field, oversized two-line headline, proof row, feature ticker, floating 4K/speed/privacy chips, and detailed phone player with SMPTE bars, waveform, LIVE/4K badges, progress/control row, thumbnail strip, and bottom navigation. The remaining public sections retain the matching navy/gold palette, three-step workflow, performance features, device support, download/login calls to action, bilingual runtime copy, and existing shared footer.
- Kept the public homepage deliberately copyright-safe. It presents +Nova as a player for user-supplied or licensed playlists and does not display movie/series catalogs, package prices, a device-activation form, watch controls, or claims that +Nova owns, hosts, or supplies content.
- Added a signed-in cinematic dashboard showcase adapted from the supplied `crystal3.html` direction. It preserves the existing customer dashboard, Stripe sandbox checkout, subscription/device usage, activation links, password reset, sign-out, and order history instead of replacing those working flows with static template behavior.
- Corrected the authenticated journey after review. Successful sign-in now routes to `/dashboard`; visiting `/` with an existing Supabase session also routes to `/dashboard` instead of continuing to show the public `crystalnew2` landing page. The activation form remains on its dedicated `/manage-playlist` route and is reached as an account feature after profile/subscription review.
- Rebuilt the signed-in first viewport much more closely from `crystal3.html`: fixed translucent navigation, full-height TMDB backdrop, the same Alexandria/Readex Pro/Inter typography, Solar icons, gold/4K/Dolby metadata badges, oversized cinematic title, metadata/actions, desktop 3D poster card, ranked horizontal rows, and the original navy/gold spacing and surface language.
- Separated the authenticated surfaces after review. `/dashboard` is now the Crystal 3-style member homepage only, while `/profile` is the dedicated account page with profile identity and controls, active subscription/device usage, device activation, and order history. Header/profile links and password-reset return navigation now target `/profile`; no working API/data contract was replaced by static template behavior.
- Added the Crystal 3 opening animation as a dedicated full-screen member loader: orbiting crystal core, shards, star field, flare, staged CRYSTAL/STREAM lettering, Arabic tagline, progress bar, and cinematic exit transition. It runs before the signed-in dashboard appears and does not expose protected account content while Supabase session verification is pending.
- Recreated the Crystal 3 subscription presentation as reusable cinema-ticket cards with top/bottom notches, dashed price stubs, barcode details, gold featured plan, hover shine, popular badge, Solar ticket/crown/group/check/shield icons, and responsive stacking. The same design is used on both the member dashboard and authenticated `/subscriptions` page while retaining the project's existing plan durations and prices.
- Added Crystal 3-style device-activation, application-download, and support sections to the signed-in dashboard. These are visual entry points into the existing `/manage-playlist`, `/downloads`, `/profile`, and `/support` routes and do not duplicate or replace their working behavior.
- The cinematic rows request normalized movie and TV metadata only after the customer dashboard has confirmed a valid Supabase session. Cards link to TMDB information pages, are labelled as metadata previews rather than playable titles, and include the required TMDB non-endorsement/availability notice.
- Added an attributed reference-data fallback based on the supplied `crystal3.html` metadata for local review when the private server-side TMDB token is not present. It uses TMDB image delivery and links every card back to TMDB search; deployed environments with `TMDB_READ_ACCESS_TOKEN` continue to use the live normalized trending endpoint.
- Removed four stale fallback poster paths that returned HTTP 404, retained the valid TV references, and added six verified movie references so every cinematic row remains full without broken artwork. All fallback poster URLs used by the dashboard were checked directly against TMDB image delivery.
- Audited every Solar icon identifier used by the React pages. Five identifiers copied from the reference templates currently return 404 from Iconify (`hd-display`, `wifi-router`, `tv-minimalistic`, `playlist-add`, and `wand-2`, plus the obsolete diamond marker), so they were mapped to live equivalents from the same Solar family. Browser verification now reports 53 rendered landing-page icons, zero empty masks, and zero broken images; the 4K, playlist, Wi-Fi, TV-thumbnail, feature, and activation icons are visible.
- Extended the server-side trending normalization with a validated TMDB backdrop URL and allowed only `image.tmdb.org/t/p/**` through Next.js image configuration. The TMDB token remains server-only and no private IPTV or Supabase service credential is exposed to the browser.
- Gated the existing `/subscriptions` price cards behind a Supabase session. Signed-out visitors receive a login prompt instead of package details; device activation remains independently protected by both the signed-in UI and API bearer-token enforcement.
- Updated site metadata and social copy to describe +Nova as a professional media player for personal/licensed playlists rather than as an IPTV content catalog. The existing social image was preserved.
- Validation passed after the dashboard/profile separation with workspace TypeScript checking, web ESLint, and a complete Next.js 16.2.12 production build covering `/dashboard`, `/profile`, `/subscriptions`, and the remaining application routes. Browser verification confirmed the public reference layout, all landing-page images/icons, the full startup animation, protected redirect for a signed-out `/dashboard` visit, meaningful signed-out login content, and no framework overlay or browser console errors. Full post-loader member-page visual verification still requires a fresh customer sign-in because the test browser session is signed out. The workspace-wide lint command remains blocked by 11 pre-existing API-spec lint errors; the web package lint passes. `git diff --check` is blocked only by pre-existing trailing whitespace in the user's unrelated Android HTML change.
- The local Next.js development server is running at `http://localhost:3000`, and the local API is running at `http://localhost:3002` with the repository root environment loaded; its readiness endpoint reports the hosted database available. A fresh sign-in is required after the resumed Supabase project invalidated the browser's stale session. These changes are not present on the Vercel staging site yet. No Git commit, push, Vercel deployment, database mutation, Supabase mutation, API mutation, or Android change was made as part of this checkpoint.

## Expiry correction, reusable sandbox inventory, and mobile QA checkpoint (2026-08-30)

- Extended the +Nova opening animation to the public root route. The shared full-screen loader now appears while Supabase checks the session, then sends an authenticated customer to `/dashboard` or reveals the copyright-safe public player page for a signed-out visitor. Local browser verification captured the animated crystal/orbit opening, found meaningful post-loader content, and reported no framework overlay or console error.
- Corrected the stale active-label defect shown on the profile screenshot. Customer-dashboard queries now derive an effective `expired` status whenever `ends_at <= now()`, and active-device rows require both an active status and a future end timestamp. The profile independently applies the same time-aware calculation, reports zero active subscriptions/devices for elapsed plans, labels the historical card as expired, and offers a new sandbox checkout even when expired history exists.
- Reconciled the hosted staging row that ended on 2026-08-22 from `active` to `expired`. Read-only API/browser verification now shows the historical plan as expired, zero active devices, and no active badge. Playback and activation were already protected by their existing future-`ends_at` checks, so the old label did not grant a usable entitlement.
- Validated both newly supplied one-day provider accounts through the Xtream player API and imported them into `app_private.iptv_credentials` as encrypted, non-disclosed staging inventory. No reusable provider URL, username, or password was added to Git or returned to the website/app. Hosted verification reports two available eligible credentials; each permits one connection and expires on 2026-08-31.
- Changed sandbox checkout provisioning to reserve an eligible encrypted inventory record first and use the legacy single environment credential only as a fallback. This lets the user and client complete separate Stripe sandbox purchases without resetting or overwriting one shared credential while preserving the existing row-locking, reservation, ownership, amount/currency, webhook, and idempotent fulfillment protections.
- Added an explicitly gated staging credential-import operation. It accepts temporary process input, validates the provider before storage, encrypts the credential with the existing AES-256-GCM vault and fingerprint keys, emits only safe status/expiry metadata, and is unavailable unless `ALLOW_STAGING_CREDENTIAL_IMPORT=true`.
- Corrected the pending mobile UI/rotation work: activation instructions now participate in the language switch, catalog totals use the neutral label “items,” Android picture-in-picture preserves the existing activity/player state, Android 12+ auto-enter behavior is configured, returning from PiP restores the player chrome, and behind-live-window recovery is handled once by the activity's existing player-error path instead of by a duplicate listener.
- Android debug unit tests plus phone/TV assembly passed across 184 Gradle tasks. The mobile debug APK was rebuilt with the staging HTTPS API and hosted Supabase configuration, then replaced in the public `app-downloads` bucket. The public object is 16,977,977 bytes and matches local SHA-256 `42257DE941B556C5BE601554992C0A1CF94C07F23FF20D648435343CCF72DD53`; all exact-object temporary upload policies were removed after verification. The TV APK was unchanged.
- Final local validation passed: web typecheck, ESLint, and Next.js production build; API typecheck/build, 81 unit tests (2 intentionally skipped), 3 HTTP end-to-end tests, and seven-migration database verification; Android debug tests/assembly; Prettier on changed TypeScript/React/CSS files; and `git diff --check`. The signed-in browser profile showed the elapsed plan as expired and the sandbox checkout recovery action with no browser error.
- A real final Stripe form submission was intentionally not consumed during automated verification because it would assign one of the two one-day credentials intended for the user's and client's fresh accounts. The checkout, signed webhook, paid-session verification, idempotent fulfillment, subscription assignment, device-capacity enforcement, and managed activation paths remain covered by the passing API tests and the earlier physical-device sandbox run. The two fresh inventory records remain available for the requested account-level tests.

## Samsung A04 post-activation blank-screen fix (2026-08-30)

- Reproduced the reported blank navy/blue screen on the connected physical Samsung SM-A045F and captured the running application through ADB, Android logcat, a device screenshot, and the live WebView debugging protocol. The Android process remained alive; there was no Java/Kotlin crash or WebView JavaScript exception.
- Confirmed the complete managed backend path succeeded before the display failure: the hosted subscription was active, one device binding existed, a valid player session was issued, and the phone's live DOM contained the active home screen plus 600 loaded playlist items. The failure was therefore isolated to rendering rather than Stripe fulfillment, activation, authentication, player-session issuance, or catalog retrieval.
- Android logged 126 skipped frames and PowerVR render-surface buffer errors while the catalog UI mounted. The live DOM reported the home screen as visible even though the physical display showed only the WebView background, identifying a hardware WebView compositor failure on this low-memory GPU/device combination.
- Moved only the HTML/WebView shell to Android's software-composition path. Native Media3 video keeps its separate hardware-accelerated SurfaceView, so the workaround targets the failing catalog interface without disabling hardware video decoding.
- Enabled WebView debugging for debug builds and added sanitized native logging for WebView console messages, managed session issuance, catalog item/category counts, and catalog request failures. No provider credentials, stream URLs, access tokens, MAC address, or device key are logged.
- Android debug unit tests and phone/TV assembly passed across 184 Gradle tasks. The rebuilt staging mobile APK is 16,978,628 bytes with SHA-256 `1605EF2F1436A1218EAABC31487ADB9B76B14AE25909A909FD7E58BC0CAF728E`. Physical install-over verification remains pending only because the USB connection dropped after evidence capture; installing over the existing app preserves the activation identity and application data.

## Android WebView rendering-regression correction (2026-08-31)

- Reproduced the blue/blank catalog screen deterministically on the `NPlayer_Android15` emulator. The software-composited build logged repeated Chromium `tile memory limits exceeded, some content may not draw` warnings and blanked after the catalog mounted; the prior software-layer workaround is therefore superseded and has been removed.
- Built and compared the exact `a12e3a5` and `de57ad1` Android checkpoints in isolated worktrees. The `a12e3a5` home/catalog screen rendered correctly, while `de57ad1` reproduced the partial/blank layer. Rotation was added after this regression and was not its cause.
- Isolated the regression to the runtime icon implementation: the combination of globally styled `.iconify` layout containers and injected SVG descendants corrupted Android WebView's hardware-composited home layer. Removing only the SVG nodes did not recover the layer; removing the icon layout/runtime restored the complete screen.
- Restored the proven hardware WebView path and replaced runtime SVG injection with static, bundled text glyphs in the existing icon positions. All 38 packaged icon positions now contain a local symbol, including activation, upload, status, search, logout, playback, catalog, settings, device, copy, security and bottom-navigation controls. No icon CDN or executable third-party runtime is required.
- Inactive app screens, the package browser and the HTML player overlay now use `display:none`, so hidden login/player/icon trees do not participate in Android painting. Only the active screen is composited.
- The final current build passed Android debug unit tests and APK assembly. A controlled emulator catalog containing 900 items rendered 90 cards across three home rows with zero empty icon positions, no fatal exception and no Chromium tile-memory warning.
- Emulator rotation verification preserved the same application PID (`6900`) through portrait → landscape → portrait, retained the loaded catalog, and rendered both orientations. This confirms the existing configuration-change rotation fix remains active alongside the rendering correction.
- Replaced only `app-downloads/crystal-stream-mobile-debug.apk` in Supabase Storage with the emulator-verified build. The public object is 16,984,254 bytes and matches the local SHA-256 `7FA786C9BBFF5CB8F74E1B300F5C0B11A85AA55EA4E7BC442A131F7A0006DDFA`; three exact-object anonymous policies existed only for the upsert and hosted verification reports zero remaining temporary policies. The TV APK and hosted customer data were untouched.

## Android package-index and 4K capability correction (2026-08-31)

- Inspected the active managed catalog on the connected Samsung SM-A045F. The provider-backed API returned 1,389 categories and 309,139 total items, while the intentionally bounded first response contained 900 preview items (300 live, 300 VOD and 300 series). The provider was not hiding packages; the confusing behavior came from the app showing only the first 11 category chips and 18 preview rows without making the complete index prominent enough.
- Kept bounded card rendering to protect the Samsung's low-memory WebView, but made every provider category reachable through a prominent searchable package index. The live section now reports 713 packages, full provider total and preview count separately; an explicit remainder chip/button opens the complete index in 60-row batches.
- Verified the complete-index path against the physical phone by selecting the final live package (713 of 713). Its category page loaded all 30 of 30 items, with no Android runtime, Chromium rendering or catalog request error.
- Refined the mobile catalog UI with smaller rounded artwork cards, clamped titles, clearer row headings, a more legible library summary, dynamic hero quality, and dedicated gold `4K/UHD` badges derived from provider titles instead of presenting every title as 4K/HDR.
- Confirmed the tested 4K channel is a genuine 3840×2160 HEVC Main 10 stream. The Samsung A04 decoder reports `NO_EXCEEDS_CAPABILITIES` and fails that profile, while HD/FHD streams play normally. 4K remains listed and playable on capable devices; incompatible-device errors now explain the hardware/profile limit and direct the customer to the provider's HD/FHD variant instead of incorrectly referring to an emulator.
- Android debug unit tests and APK assembly passed across 101 tasks. The install-over update succeeded on the physical phone, preserved activation data, loaded the real 1,389-package catalog and remained stable. The resulting mobile APK is 16,985,067 bytes with SHA-256 `5B926F0C8F5CED143005B58D598A5E55FEE6F49BE525B66987CBD99F8AFA373E`.
- Replaced only `app-downloads/crystal-stream-mobile-debug.apk` with that phone-verified build. The public object matches the local byte count and SHA-256; three exact-object policies existed only during the upsert and hosted verification reports zero remaining temporary policies. The TV APK and customer/provider records were unchanged.

## Android package speed, artwork, icons, and player polish checkpoint (2026-08-31)

- Traced the slow non-preview packages to the authenticated API path: every category request previously deserialized and filtered the complete cached 309,139-item catalog. Managed category requests now use the provider's native category paging whenever `kind` and `categoryId` are supplied without a search query; non-Xtream sources retain the safe full-catalog fallback.
- Added a 30-minute Redis/in-memory category-page cache keyed by subscription, media kind, category, offset, and limit. The Android client also keeps fetched category pages in process for immediate revisits and clears that cache when a new full catalog/session is loaded. The first request for an unusually slow provider category can still be limited by the upstream IPTV host; repeat requests no longer repeat that provider work.
- Added an explicit shimmer/loading card while a package page is being fetched. On the connected Samsung SM-A045F, a previously unloaded three-channel package completed in approximately 1.6 seconds and reopening it rendered from the app cache in 7.1 ms.
- Reworked missing artwork handling without contacting an unrelated image service. Items with no valid provider logo now receive deterministic branded LIVE/MOVIE/SERIES tiles with title initials and quality badges; valid provider logos load lazily above the fallback and remove themselves cleanly on error.
- Refined catalog cards, typography, spacing, quality treatment, and the complete-package browser while preserving the 48-card render bound and the static local glyph strategy proven not to trigger the Samsung WebView blue-screen regression. Every packaged icon position remains populated without a CDN, runtime SVG injection, or third-party executable script.
- Redesigned the native Media3 menu as a rounded navy/gold glass panel with clearer title/status typography and consistent two-line Save, Audio, Subtitles, and Fit controls. Existing playback, favorites, track selection, aspect modes, retries, rotation, PiP, and native video rendering were left intact.
- Physical-phone inspection confirmed the branded artwork fallbacks and native player panel render correctly. A genuine 3840x2160 HEVC Main 10 channel correctly reaches playback but is rejected by the Samsung A04 hardware decoder; the app now explains that device/profile limitation and recommends the provider's HD/FHD variant instead of blanking or showing a blue screen.
- API validation passed with three focused suites and 17 tests, including provider-native category routing; API typecheck passed. Android debug unit tests and APK assembly passed across 101 Gradle tasks, and the rebuilt APK installed over the activated phone without losing application data.
- Commits `50436b4` (`feat: refine Android catalog and player UI`) and `3f70e3a` (`perf: cache Android package pages`) were pushed to `main`. API deployment `dpl_PM5u3qXJY3Uvq6p8hSBiAdTtArpB` is ready at the stable staging alias, whose readiness check reports database available and Redis configured.
- Replaced only `app-downloads/crystal-stream-mobile-debug.apk` with the final phone-verified build. The public object is 16,985,663 bytes and matches SHA-256 `2391FB887E6E8038D7EB06D326780B08D1F9A750BE39930FC59FBE3C3C22028C`; exact-object INSERT/SELECT/UPDATE policies existed only during the upsert and hosted verification reports zero temporary policies remaining. The TV APK and customer/provider data were untouched.

## Android icon-system and watching-interface correction (2026-08-31)

- Replaced the visibly undersized Unicode substitutes used for Live TV, Movies, Series, Home, Settings, search, logout, activation, copy, security, package navigation, catalog favorites, and missing-artwork media kinds with the locally bundled Material Icons Round font. The font is packaged with its Apache 2.0 license, requires no runtime network/CDN, and does not inject SVG descendants into the WebView.
- Preserved the hardware-composited WebView path that fixed the Samsung blue screen. Physical-phone verification found no Chromium tile-memory warning, compositor error, JavaScript exception, fatal Android exception, or empty icon text; all 108 rendered/hidden icon slots use the same font family, while primary navigation icons render at 27 px and artwork media-kind icons at 18 px.
- Rebuilt the native watching interface with seven Android vector drawables rather than text glyphs. The player now uses a translucent metadata strip with programme/status information, a separate centered floating dock for Save, Audio, Subtitles, and Fit, readable disabled states, a vector close action, and a vector retry action. Existing Media3 transport/progress/settings controls remain native and unobstructed.
- Verified the new interface on the connected Samsung SM-A045F with a real HD channel in portrait and landscape. Video played behind the overlay, rotation preserved playback, the new controls rendered at consistent sizes, and the controller still auto-hid normally.
- Inline mobile JavaScript parsing passed. Android debug unit tests and final APK assembly passed across 101 Gradle tasks. The final hosted-config APK was rebuilt after packaging the third-party license.
- Replaced only `app-downloads/crystal-stream-mobile-debug.apk`. The public object is 17,775,840 bytes and matches SHA-256 `C7DA0D1AADA34E541819CB5B4DE6A94E083C550052C23AC2D3FF55ECEBE07CD3`; exact-object INSERT/SELECT/UPDATE policies existed only during the upsert and hosted verification reports zero temporary policies remaining.

# +Nova — current project status

Last reviewed: 2026-08-21
Branch: `codex/hosted-activation-rotation`
Status: working prototype with a public no-index Vercel staging website/API,
hosted Supabase, managed Redis, validated Xtream/M3U ingestion, and Android
playback; not production-ready and not published to the stores.

## What has been built

### Web platform

- Next.js web app in `apps/web`, with Arabic-first customer UI and English-ready page structure.
- Main browser experience is the +Nova branded template in `apps/web/public/crystal-stream.html`.
- Current sections include home, downloads, Manage Playlist/device activation, support, legal/terms, contact, and subscription call-to-actions.
- Manage Playlist now means device activation: the customer enters the Virtual MAC and Device Key shown by the app. Local development calls `http://localhost:3002`; hosted staging calls `https://crystal-stream-staging-api.vercel.app`.
- `/mobile-preview` embeds `crystal-stream-mobile.html` so the mobile flow can be reviewed in a browser without building an APK.
- Placeholder legal, support, contact, download, and payment content is intentionally temporary and must be reviewed before launch.

### Android mobile and TV clients

- Android project is under `apps/android`; modules are `app`, `tv`, `core:model`, `core:network`, and `core:player`.
- The Android mobile prototype loads `apps/android/app/src/main/assets/crystal_stream_mobile.html` and injects the device identity into the page.
- The prototype UI is Arabic-first and accepts Xtream (`username/password/host`) and M3U/direct URL input through native-only provider calls. Valid catalogs are normalized into separate Live TV, Movies, and Series indexes with searchable package browsing, category paging, quality badges, persistent provider-scoped favorites/resume state, and native Media3 playback with audio/subtitle/aspect controls.
- A “subscribe now”/website route is present conceptually so a user without a subscription can purchase on the web.
- `DeviceIdentityProvider` derives a stable locally-administered virtual MAC and device key from the Android installation identifier. It is designed to remain stable for the same app installation and is covered by unit tests.
- `MainActivity` supports two independent paths: managed +Nova activation/session polling and personal direct-provider playback. Personal Xtream/M3U use does not require a website purchase or device activation, and personal credentials are not sent to the +Nova API or persisted by the app.
- Android 15 emulator testing was completed against two real Xtream hosts. Catalog loading, far-end category paging, series episode retrieval, and native live/VOD/episode playback are implemented. The emulator's goldfish codec/GPU path is not a valid release-performance target; real ARM hardware testing remains required.
- The Android TV module now has a native Compose for TV flow: device bootstrap/activation identity, Xtream and direct-M3U preview, managed catalog refresh/heartbeat, package-scoped Live TV/Movies/Series browsing, series episode resolution, Settings/provider switching, focusable remote navigation, and a shared Media3 player screen. The TV debug APK compiles and assembles, and its initial focus plus Down/Right/Select navigation were verified on an Android 16 1080p Leanback AVD. Physical-TV remote and long-playback QA remain required.

### API and business logic

- NestJS/Fastify API lives in `apps/api` and has health, environment, IPTV security, orders/fulfillment, and devices modules.
- Device endpoints currently exposed:
  - `POST /v1/devices/bootstrap` — register/resolve a device identity and find the paid subscription fixture.
  - `POST /v1/device-activations` — activate a subscription for a Virtual MAC + Device Key.
  - `POST /v1/device-sessions` — issue/poll a revocable player session.
- Activation checks subscription/order status, expiry, matching device identity, and the selected plan's `max_devices` limit. Same-device activation is idempotent; when capacity is reached, only the oldest active device binding and its player session are revoked.
- Subscription start/expiry is tied to payment/fulfillment, not first app use.
- Order inventory reservation and fulfillment services model transactional, idempotent allocation of one IPTV credential per paid order.
- `ALLOW_DEMO_AUTH=true` is supported only for local fake-data testing; the default is false.

### Database and local test data

- Supabase/Postgres migrations are in `supabase/migrations`.
- The private `app_private` schema contains accounts, orders, IPTV credentials, subscriptions, device bindings/sessions, notifications, and audit-oriented data structures.
- Private tables have RLS enabled and forced; indexes and foreign-key indexes were added for expected lookup paths.
- `supabase/seed.sql` contains fake credentials and a fulfilled subscription for local tests only. It contains no real customer/provider data.
- `scripts/verify-database.mjs` checks migrations, private-table protection, forced RLS, and seed consistency.
- The hosted `crystal-stream-staging` Supabase project has all ten current migrations and 18 private tables. The prior physical-device QA purchase was reset for a clean recording: the account/profile/device identity remain, while orders, subscriptions, and active bindings are empty and one credential is available. The local fake seed was not uploaded. Plan-based multi-device enforcement is live, and the public staging API passes readiness checks against hosted Postgres and managed Redis, so cloud-configured APKs do not depend on the development PC/LAN.
- The staging website is deployed at `https://crystal-stream-staging-web.vercel.app`. Its server-only TMDB route supplies cached public trending metadata, signed-out users cannot see device-activation inputs, and the Downloads page serves the cloud-configured Android mobile and TV debug APKs from the public `app-downloads` Supabase Storage bucket.
- Hosted staging now has an unclaimed Stripe sandbox with a signed webhook and an authenticated return-confirmation recovery path. A confirmed test payment provisions the temporary provider credential into the encrypted private inventory, fulfills a one-day/one-device subscription, and caps access at the provider-reported expiry. Provider credentials are never emailed or returned to the browser/client.
- The complete hosted flow has passed on a real Android phone: sandbox payment, fulfillment, website device activation, managed catalog, and provider playback. Its business state is currently reset so the same sandbox flow can be recorded again without creating a second test account.
- Remote IPTV preview remains disabled on hosted staging. The mobile APK in Supabase Storage preserves the active WebView/native-player state across rotation, uses the full viewport on short landscape screens, and also connects directly from the phone to a customer's own Xtream/M3U provider; the TV APK was not changed.
- The accepted production data scope and its implemented/partial/missing status are tracked in `docs/data-model-requirements.md`. It explicitly includes device replacement, plan device limits, connection enforcement, activation throttling, consent/retention, administrator authorization, provider health, and preference/progress synchronization.

### Security already implemented

- Environment validation prevents starting with malformed required configuration.
- IPTV payloads and notification destinations have an AES-256-GCM encryption foundation with purpose binding, key versioning, and separate deterministic fingerprints for duplicate detection.
- Raw player bearer tokens are intended to be returned once; sessions are stored as hashes and can be revoked.
- Credential inventory is reserved and fulfilled transactionally to avoid double-selling the same subscription.
- Sensitive business tables are not exposed through the public schema; client apps must not receive the Supabase service key or database URL.
- Android backup is disabled because device/session data is sensitive.
- Fake credentials are clearly isolated to development fixtures; no real IPTV subscription has been added to Git.

## Known limitations / not implemented yet

- Customer authentication, account recovery, MFA, JWT/session exchange, and authorization guards are not production-complete.
- Demo auth must be removed/disabled in every production environment; current local endpoints are not an internet-facing security boundary.
- Xtream API integration (auth, live/VOD/series categories and streams), bounded M3U parsing, direct-URL validation, catalog caching, provider paging, bounded authenticated title/metadata search, short EPG, provider fallback behavior, and circuit breaking are implemented. Standard-M3U XMLTV guide ingestion remains pending because an M3U playlist does not always include an EPG source.
- Media3/ExoPlayer playback, buffering/error handling, series episode retrieval, embedded audio/subtitle selection, aspect modes, favorites, and resume progress are implemented in the Android client. Managed activation, catalog loading, and smooth playback now pass on a real phone; the updated APK still needs a hardware rotation/reinstall retest plus longer stability testing. TV remote focus and playback pass emulator interaction but still need physical-TV QA. Short-EPG content validation also remains pending.
- The mobile catalog is no longer static when a personal playlist or managed catalog is available; static rows remain only as an offline/empty fallback. Personal IPTV is direct from Android and deliberately bypasses +Nova purchasing/activation. Distributed phone and TV builds allow provider HTTP endpoints because many Xtream/M3U services still require them; +Nova account and platform API traffic remains HTTPS.
- A Stripe sandbox checkout, signed/idempotent webhook, authenticated return recovery, and one-time staging fulfillment path are implemented for QA. Production payment-provider selection, live checkout, refunds, chargebacks, reconciliation, durable worker/replay operations, and WhatsApp/email delivery remain pending.
- Admin dashboard and protected admin workflows for importing, validating, assigning, revoking, and auditing IPTV inventory are pending.
- Basic Redis-backed activation, bootstrap, player-session, and heartbeat rate limits are implemented with hashed subjects. Durable abuse history, adaptive lockouts, CSRF/CORS review, request validation hardening, complete audit coverage, secret rotation, HTTPS/HSTS, monitoring, backups, disaster recovery, and load testing for 10,000+ concurrent viewers are pending. Provider URL checks reject private/loopback/link-local targets by default; an outbound firewall is still required to cover DNS rebinding and deployment-level egress policy.
- Arabic/English runtime i18n, accessibility, RTL QA, and Android TV remote-focus QA on real hardware need completion.
- iOS/tvOS projects, signing, entitlements, App Store/Apple TV packaging, store review, and direct-download policy decisions are pending.
- Copyright/licensing evidence, payment-provider approval, privacy policy, retention policy, and final legal/support copy must be completed before accepting real payments or content.
- TMDB attribution is present on staging, but the client/commercial release still needs TMDB commercial approval. The staging token shared during setup must also be rotated before further distribution.

## Exact next implementation sequence

1. Install the updated mobile APK over the current app, record the reset Stripe sandbox → fulfillment → website activation → managed playback sequence, and verify portrait → landscape → portrait while browsing and during playback. The catalog/player must remain active with no login/splash reset.
2. On the same phone, verify the independent personal Xtream and standards-compliant direct-M3U paths without a purchase, then run the category/paging/search/series/playback matrix and a 30–60 minute stability test. Do not play the one-connection test provider through managed and personal modes simultaneously.
3. Without requiring physical hardware, add playback-bound concurrent-stream leases for `plans.max_connections`, standard-M3U XMLTV ingestion, server-side search/capacity tests, deployment egress controls, and production observability/backup runbooks.
4. On real devices, validate player controls, short EPG, audio/subtitle availability, TV remote focus, playback start time, long-playback stability, and low-memory behavior.

After those steps, add playback-bound concurrent-stream leases for `plans.max_connections`, implement payments/webhooks and delivery, the admin inventory dashboard, production security/observability/load tests, and then iOS/tvOS/store distribution.

## Local run and validation

```powershell
cd "C:\Users\Rhassane\Documents\media player"
pnpm --filter @iptv/web dev
# web: http://localhost:3000
# mobile browser preview: http://localhost:3000/mobile-preview

$env:ALLOW_DEMO_AUTH="true"
pnpm --filter @iptv/api dev
# API: http://localhost:3002

# Optional debug preview uses ignored local TEST_IPTV_* values or the Android
# Xtream/M3U form; never commit provider credentials.

# Android: open apps/android in Android Studio, start an Android 15 emulator,
# then run the app module. The emulator reaches the host API at 10.0.2.2:3002.
```

Docker/Supabase is needed for database verification and backend integration, but not for the static web/mobile previews. Do not start the Docker Compose group from the IDE; use the documented Supabase commands and verify the Docker engine is running first.

## Release gate

Do not accept real payments, real IPTV credentials, or publish store builds until content rights are verified, the security review is complete, production auth/payments are enabled, legal documents are approved, package IDs/domains/signing keys are final, and a load test confirms the chosen architecture.

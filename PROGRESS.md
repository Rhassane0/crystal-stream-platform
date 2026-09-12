# +Nova progress and agent handoff

Last reviewed: 2026-09-12

Branch: `main`

Status: hosted staging prototype; not production-ready or store-published.

Read this file first, then `docs/current-status.md`, `docs/architecture.md`, and
the relevant runbook. This document contains current state only. Use Git history
for the chronological implementation record; do not restore old status logs here.

## Product map

- `apps/web`: Next.js customer website and Downloads page.
- `apps/admin`: private operations-dashboard foundation.
- `apps/api`: NestJS/Fastify account, subscription, device, catalog, playback,
  order, and fulfillment API.
- `apps/android/app`: Android phone client with Media3 playback.
- `apps/android/tv`: Android TV client with remote-first Compose UI and Media3.
- `supabase`: reproducible schema migrations. Hosted Supabase is the normal
  staging database/Auth/Storage environment; local Supabase is optional for
  isolated migration and seed testing.

## Hosted staging

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- Readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`
- Supabase project: `kccccpvtzuurxjfttkry` (`crystal-stream-staging`).
- The website Downloads page links to the current phone and TV APK objects in
  the public `app-downloads` Storage bucket.

Confirm the deployed Git revision and APK object hashes before describing any
local change as deployed. Never infer hosted state from a successful local build.

## Authentication and provider entry

- Phone and TV use the same +Nova Supabase email/password account flow.
- `POST /v1/mobile/session` silently registers the installation, selects the
  active subscription, and enforces `plans.max_devices` transactionally.
- Device-limit overflow is an explicit HTTP 409. No-active-subscription is an
  HTTP 404 rendered by both apps as a purchase-subscription instruction.
- Player access tokens are short lived. Rotating refresh tokens are hashed in
  storage, expire after at most 90 days, and cannot outlive the subscription.
- Account and provider sessions are remembered with Android Keystore protection.
- Virtual MAC/Device Key endpoints remain for legacy compatibility only and are
  not displayed in the current phone or TV account-login flow.
- Direct Xtream and M3U login remain available on both Android clients. Provider
  credentials stay on the device and are not sent through the +Nova API.

## Catalog and discovery

- Xtream and bounded streaming-M3U ingestion normalize Live TV, Movies, Series,
  categories, episodes, short EPG, artwork, and playable references.
- Recently Added is ordered by durable first-discovered time.
- Trending uses rolling starts, distinct viewers, watch time, completions, and
  recency decay. Popular Live uses real live-viewing events.
- Recommended for You V1 uses 180-day account category/genre affinity, watch
  time, and completions with diversity and watched-item penalties. Cold accounts
  fall back to activity-based Trending.
- Authenticated, rate-limited checkpoints accept `live`, `vod`, and `series`.
  The private events table has enabled and forced RLS.
- Room supplies bounded cached first paint, Redis is the hot shared cache, and
  encrypted private PostgreSQL catalog tables are the durable fallback.

## Current Android behavior

- Branding is `+Nova`; the established navy/gold logo design is unchanged.
- Phone and TV are Arabic-first and persist an English/Arabic selection.
- Home, Live, Movies, Series, Favorites, Recently Watched, search,
  notifications, package paging, View All, and navigation selection are wired.
- Live, Movies, and Series have cover heroes with scroll-collapsing headers.
- The WebView imitation status bar is removed; Android owns system status UI.
- Mobile playback supports landscape presentation, manual rotate, aspect ratio,
  tracks, favorites, resume, retry, and picture-in-picture controls.
- TV guards malformed/missing streams and retains credentials after playback
  failures rather than returning to an empty connection screen.
- Cleartext HTTP is permitted only for third-party IPTV provider endpoints that
  require it. +Nova account/API traffic remains HTTPS.

## Latest verification checkpoint

- Content-discovery V2 and live-viewing migrations are applied to hosted
  Supabase. The event-kind constraint accepts `live`, `vod`, and `series`; both
  RLS flags verify true.
- Temporary APK upload policies were removed; the follow-up query returned zero.
- Hosted liveness/readiness and the website Downloads page returned HTTP 200.
- The 2026-09-12 phone Storage object matches the hosted-configured local APK
  (24,450,829 bytes; SHA-256
  `16bc737f71ec1f04d835be2fff580398e1d35fe89ac48ee7fd8293ab32a9c9e2`).
  The TV Storage object remains the previously verified 2026-09-11 build.
- The latest Android verification after UI fixes passed 173 Gradle tasks,
  including phone/TV unit tests and debug APK assembly. Those Android changes
  are deployed in the 2026-09-12 phone APK; commit and record the corresponding
  Git revision before treating this staging artifact as a formal release.
- An earlier cold-cache fix preloaded four Xtream package rows per media
  kind, prefers usable provider artwork on the Home live rail, and recognizes
  wrapped HTTP 404 responses as an inactive +Nova subscription. The phone unit
  tests and debug assembly passed (121 tasks); it is included in the published
  phone release recorded below.
- Pre-optimization rollback checkpoint (2026-09-12): Eagle Xtream/M3U promotion
  currently shows artwork, playback, and continuously primed package rows. Atlas
  authenticates and plays supported streams, but its separate artwork origin has
  returned HTTP 503 for sampled logo URLs; provider artwork cannot be displayed
  while that origin is unavailable. Atlas also remains the regression provider
  for categories whose `itemCount` is unknown: Live, Movies, and Series must keep
  loading rows without requiring package-browser interaction.
- The next Android-only performance pass is intentionally scoped to staged
  Xtream first paint, batching catalog-page UI updates, and avoiding translation
  scans of generated catalog cards. Provider request normalization, catalog
  ordering/row targets, artwork URLs, authentication, and playback behavior are
  rollback boundaries and must remain unchanged.
- Performance pass verified locally (2026-09-12): cold Xtream first paint waits
  for one category per kind (three parallel requests) and then retains the
  existing eight-row background target; page callbacks are merged for 120 ms so
  paired results cause one DOM rebuild; generated catalog/package trees skip the
  redundant translation observer traversal; only the first visible rail eagerly
  requests artwork; and Xtream page mapping constructs only the requested window
  instead of every object in very large provider categories. Successfully
  queried empty/irregular categories are remembered so row priming advances
  instead of retrying the same package.
- Current Atlas diagnosis (2026-09-12): the account API and sampled Live/VOD/
  Series category endpoints respond. Six sampled Live artwork URLs on the
  provider's `51.158.145.100` artwork origin returned HTTP 503. Six sampled VOD
  and six sampled Series covers on `image.tmdb.org` returned HTTP 200; those
  kinds should display provider covers, while exact Live logos require the Atlas
  artwork origin to recover (the app continues to show generated fallbacks).
- Verification passed `:core:network:testDebugUnitTest`,
  `:app:testDebugUnitTest`, `:app:assembleDebug`, embedded-JavaScript parsing,
  and `git diff --check` (126 Gradle tasks). The hosted-API debug APK is installed
  on `emulator-5554` and copied to its Downloads folder; 24,450,829 bytes,
  SHA-256 `321807836a1563ccfa8267f699918103b2b3eb3232a029e6cfa762e4c17cd3b4`.
  The emulator currently reports no network connection, so the Atlas end-to-end
  UI check still requires network restoration or a physical-device test.
- Release published 2026-09-12: Android/provider/UI source commit `aa76ffc` is
  pushed to GitHub `main`; Git integration deployed that exact commit to both
  staging Vercel projects with status `READY`. Hosted API readiness reports
  `ready`, database `available`, and Redis configured. The Downloads page and
  public phone APK return HTTP 200. The phone Storage object was replaced and
  downloaded again for byte-for-byte verification against the tested local APK;
  its size and SHA-256 match the values above. The TV APK was not replaced.

## Known remaining work

- Physical-device M3U clipboard regression (2026-09-12): a downloaded phone APK
  can reach Eagle/Atlas through the Xtream form but may treat the equivalent
  `get.php` M3U URL as a raw playlist and hit the 128 MiB safety limit. Emulator
  entry promotes the URL correctly. Preserve the raw-playlist size guard; make
  `get.php` promotion tolerate invisible RTL/bidirectional clipboard characters
  and copied Markdown/link wrappers, with regression tests, before republishing.
  The local fix now strips Unicode direction/zero-width formatting before URI
  parsing and extracts a URL copied as a Markdown link. Both regression tests,
  the shared-network suite, phone unit tests, and debug assembly pass (126
  Gradle tasks). The candidate APK is 24,450,829 bytes with SHA-256
  `16bc737f71ec1f04d835be2fff580398e1d35fe89ac48ee7fd8293ab32a9c9e2`;
  source commit `98fcb2e` is pushed to GitHub `main`, and the public phone APK
  was replaced and downloaded again for byte-for-byte verification. The TV APK
  and Supabase database/schema were not changed.
- Physical phone/TV remote, codec, rotation, low-memory, and long-playback QA.
- A second standards-compliant raw-M3U/XMLTV provider test.
- Dedicated continuously running catalog-worker hosting and observation before
  disabling request-path refresh.
- Production egress/DNS-rebinding controls, monitoring, backups, and load tests.
- Playback-bound provider `max_connections` leases.
- Production payment/refund/reconciliation and protected admin operations.
- Final application IDs, release signing, approved self-hosted assets, legal and
  content-rights approval, and store distribution.
- Native iOS/tvOS projects.
- Neo4K panel integration is in discovery; see
  `docs/neo4k-panel-integration.md`. Do not implement against guessed endpoints.

## Security rules

- `app_private` is server-only, with RLS enabled and forced.
- Only the Supabase URL and publishable key may reach browser/native clients.
- Supabase secret/service keys, database URLs, IPTV credentials, payment keys,
  signing keys, panel API keys, and customer data never belong in Git or APKs.
- Keep provider/control-panel integrations behind server-side adapters and store
  external identifiers plus encrypted credentials only where required.

## Documentation authority

1. `PROGRESS.md`: short active handoff and latest verification boundary.
2. `docs/current-status.md`: detailed current product state.
3. `docs/architecture.md` and `docs/data-model-requirements.md`: system contracts.
4. `docs/runbook.md`, `docs/staging-deployment.md`, and
   `docs/local-development.md`: operations.
5. `docs/image-to-code/**`: visual reconstruction evidence, not runtime truth.

The `apps/*/AGENTS.md` and matching `CLAUDE.md` files are active framework-agent
instructions. The `.codex/skills` and `.agents/skills` Markdown files are tool
instructions and must not be treated as project status or deleted as stale docs.

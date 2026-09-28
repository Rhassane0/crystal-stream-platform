# +Nova progress and agent handoff

Last reviewed: 2026-09-28

Branch: `main`

Status: hosted staging prototype; not production-ready or store-published.

## Admin dashboard redesign (2026-09-28)

The +Nova admin dashboard now defaults to Arabic with an English
switch, a clearer credit/active-subscription/issued-line/offer KPI group, and
focused sales, bouquet, order, subscription, and provisioning sections. The
"for sale" query now includes only active plans with active Neo4K mappings and
prices, excluding the unrelated one-day staging tests. The Neo4K API reports
113 reseller credits but no documented stock count or credit cost per plan;
do not interpret credits as a count of subscriptions. The first complete
payment-to-panel create test remains pending.

## Admin panel connection correction (2026-09-28)

The deployed admin overview incorrectly showed Neo4K as unavailable: the live
`reseller` endpoint returns a single JSON object, but the client accepted only
arrays. A parser correction and live-shape test are in progress. The overview
also needs to distinguish reseller credits from sellable subscription stock;
the documented API has no stock-count or per-line credit-cost endpoint. The
admin dashboard now displays +Nova's active subscription and panel-created
line counts, plan prices, bouquet, and credits with explicit labels. No live
panel create call has been made.

## Latest checkpoint — Neo4K monthly checkout integration (2026-09-28)

Commit `f52d139` deployed a protected +Nova `/admin` console, plan-to-bouquet
configuration, Stripe **test-mode** monthly checkout, and paid-order Neo4K M3U
provisioning. A successful panel response is sealed in the credential vault and
fulfilled into the customer's existing +Nova profile. The new checkout is
disabled by default in source; hosted API has `PANEL_CHECKOUT_ENABLED=true` with a server-only panel key and Stripe test checkout. Hosted staging migration
`20260928150017_panel_provisioning.sql` is applied and seeds 8/18/32/50 SAR
for 1/3/6/12 months on bouquet 46576. The requested admin account is verified;
its UUID is now allowlisted in the hosted API configuration. No live line has
been created or checkout completed. A panel create timeout/ambiguous result is recorded as uncertain
and not retried automatically. One-day trials remain outside this flow.
Read [the panel integration handoff](docs/neo4k-panel-integration.md) before
running a checkout. Verification: API/web/admin builds, 155 passing API tests, hosted
migration inspection, and production Vercel API/web deployments READY on
`f52d139`. Live `/v1/payments/panel-offers` returns four seeded SAR offers;
anonymous `/v1/admin/overview` returns 401. Full API lint still has unrelated
pre-existing test errors; no browser end-to-end payment run.

## Latest checkpoint — owner panel API discovery (2026-09-28)

The owner-supplied Neo 4K API PDF documents reseller/bouquet reads and M3U
creation with 1/3/6/12-month durations. It has no documented one-day trial,
sandbox, idempotency, or webhook. Read-only live calls with the owner's key
returned 113 reseller credits and one bouquet, `46576` (`Sre3`); the enabled
field was null. The server-only client now accepts the live numeric ID shape.
No panel line has been created. See [panel integration](docs/neo4k-panel-integration.md).
The current Stripe test checkout still uses preloaded one-day credentials.

**Switching agents:** start with [the Tizen handoff](docs/TIZEN-AGENT-HANDOFF.md).
The Tizen app is committed on `new-android-design` (`apps/tizen`).

## Agent handoff rules

Before making a change, read this file, `docs/current-status.md`,
`docs/architecture.md`, the relevant runbook, and the repository README/GitHub
description when available. Then inspect the working tree and recent Git history;
documentation is context, not permission to overwrite another person's changes.

Update this file in the same change set before declaring meaningful work complete.
Record the current verification boundary: changed behavior, deployment or APK
identity, migrations, tests run, unresolved risk, and any rollback boundary.
Never call a local build deployed until the deployed revision or Storage object
hash has been independently verified.

Keep the current state and latest checkpoint above the fold. Preserve repeatable
past failures below as durable lessons (cause, guard, and regression test), not
as old status updates that can be mistaken for today's state. Use Git history for
the full chronological record.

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
- Device-switch correction is deployed from the current working tree in Vercel
  deployment `dpl_FQPN5Esfu97ZSBXLGwpeVYStMmXG`: normal app logout revokes player
  sessions but retains the hardware assignment, while an account change on the
  same installation transfers that assignment without consuming a manual
  switch. The web Profile action is the explicit hardware release and remains
  limited to five per subscription. The matching hosted Supabase migration is
  `20260913144620_add_subscription_device_switch_limits.sql`.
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
- TV login and library navigation now show the existing TV-optimized copy of
  the same styled gold `N` artwork used by web/mobile beside the `+Nova` name.
  The TV logout action uses a dedicated fixed-height, centered card so its
  Arabic/English label cannot disappear through the generic rail-row layout.
- Commit `3476034` is the pushed rollback checkpoint on `origin/main`; it
  contains the last accepted TV UI/player/provider state, including the visible
  logout action and shared styled `N` branding.
- A newer local, deliberately uncommitted TV home experiment replaces only the
  home discovery composition with an edge-to-edge navy/gold cinematic hero,
  black artwork gradients, compact text navigation, foreground Play/My List
  controls, and compact lazy portrait rails sized to keep roughly seven titles
  visible on a 1080p TV. Focus uses a restrained border with no zoom animation.
  The home header now isolates the `+Nova` wordmark from Arabic bidi reordering,
  removes the duplicated branded hero eyebrow, tightens its navigation rhythm,
  and uses a compact transparent Arabic/English selector with only subtle focus
  chrome. Focus changes hero metadata without
  autoplay or scaling; artwork remains downsampled and Reduced Visuals still
  disables remote imagery. Lazy Xtream catalogs populate the hero with at most
  six existing one-item cover probes under the established two-request
  concurrency cap, never full-package preload. Player, Live split-view, auth,
  provider parsing, caching, and saved-session code are unchanged.
- The experimental TV debug APK is 18,423,646 bytes with SHA-256
  `7e08eb20e0ac11572d4bf70f2dbb428b594d11e14958b4dbcb4a06b834792e3c`.
  `:tv:assembleDebug` passed on 2026-09-13. It is not committed, pushed, or
  uploaded. It installed and rendered the populated cinematic home on the API
  36 TV emulator with a live process and no fatal log; real-TV artwork, focus,
  RTL, memory, and playback QA remain required.
- Phone and TV are Arabic-first and persist an English/Arabic selection.
- Home, Live, Movies, Series, Favorites, Recently Watched, search,
  notifications, package paging, View All, and navigation selection are wired.
- Live, Movies, and Series have cover heroes with scroll-collapsing headers.
- The WebView imitation status bar is removed; Android owns system status UI.
- Mobile playback supports landscape presentation, manual rotate, aspect ratio,
  tracks, favorites, resume, retry, and picture-in-picture controls.
- The current local Android follow-up remembers successfully decoded mobile
  artwork URLs across catalog DOM rebuilds so returning to a row does not flash
  its fallback while WebView decodes the same cover again. The shared Media3
  HTTP source now uses conventional VLC-compatible request identification and
  accept metadata for IPTV origins that reject generic application user agents;
  stream URLs and playback ownership are unchanged.
- Current hosted-configured mobile APK: 24,052,994 bytes, SHA-256
  `fb1edd76fa8182ed84700d218fd786941d5575e39bd61b75bcf8b899c599dc50`.
- TV guards malformed/missing streams and retains credentials after playback
  failures rather than returning to an empty connection screen.
- Cleartext HTTP is permitted only for third-party IPTV provider endpoints that
  require it. +Nova account/API traffic remains HTTPS.

## Latest verification checkpoint

- Device switching (2026-09-13, deployed): API and website deployment for
  Git commit `545cd8e45ff68b65359671e4e991d1508a2444cc` are both READY. API
  readiness returned `ready` with database and Redis available. API typecheck,
  full API tests (106 passed, 2 skipped), web typecheck/lint/build, and Android
  phone/TV debug assembly passed before deployment. The mobile debug APK was
  installed and opened on `NPlayer_Android15`; real account-A/account-B
  switching remains the requested manual test. This commit intentionally
  excludes the uncommitted TV cinematic-home experiment below.
- TV native follow-up (2026-09-12, local/uncommitted): fixed the Room
  main-thread crash while caching a selected package, then verified Atlas
  Xtream import (598 packages), Live package loading (175 channels), and VOD
  playback on the TV emulator. The current candidate adds persistent recently
  opened packages, a session Continue Watching rail, season/episode TV UI,
  classic Live channel rows, a right-side mini-player when leaving fullscreen,
  lifecycle pausing when the TV app backgrounds, provider-change stopping, and
  clearer decoder-specific playback messages. It also makes the pre-filled
  Xtream/M3U Connect control reachable with remote Down navigation. A TV-only
  visual follow-up adds package/item covers from already-loaded catalog artwork,
  forces Coil requests to decode at their rendered card size, automatically
  defaults Android low-RAM devices to a no-remote-artwork mode, and exposes a
  persistent Reduced Visuals override in Settings. Missing/failed artwork keeps
  the existing branded fallback and does not gate catalog or playback. Opening a
  Live package now switches to a classic 34/66 browser: a virtualized channel
  list on the left and the single existing Media3 player on the right. D-pad
  focus is browsing-only; OK explicitly selects and starts a channel, so moving
  across other rows leaves the chosen stream playing. Right navigation from a
  channel targets the Full Screen action, which expands the same player, while
  Back returns without restarting it. Live viewing checkpoints begin only after a
  three-second dwell. The activity now applies `LocalView.keepScreenOn` only
  while the player intends to play and is buffering/ready; pause, stop, end,
  background, and disposal release it without requiring a wake-lock permission.
  The startup failure was reproduced on the Android 16 TV emulator. The prior
  build had the literal string `$env:SUPABASE_URL` compiled into BuildConfig,
  causing `SupabaseAuthClient` to throw `Invalid server URL` before rendering.
  The corrected build loads its actual HTTPS Supabase URL from the local build
  environment; the build now rejects a non-HTTPS/missing value before Gradle.
  It installed and launched on the TV emulator with a live process and no fatal
  logcat entries. Native TV changes require no Vercel/API/Supabase deployment.
  The hosted-config debug APK build passed 111 Gradle tasks;
  `:tv:testDebugUnitTest` also completed but has no TV unit-test sources.
  The Home destination is now named Recently Watched and starts with original
  Live/Movies/Series gateway tiles inspired by the supplied references; Movies
  and Series use a five-column poster layout. No screenshot assets were copied.
  Coil now includes its OkHttp network module, fixing the missing remote-image
  fetcher while retaining exact-size decoding and the low-RAM Reduced Visuals
  fallback. The updated APK cold-launched on the Android TV emulator, remained
  alive, and produced no fatal startup or Coil logcat entries.
  Candidate APK: `apps/android/tv/build/outputs/apk/debug/tv-debug.apk`,
  A follow-up aligns the dashboard tiles with the website/mobile navy, slate,
  cream, and gold palette; adds a persistent Arabic/English toggle to the
  library header and Settings; localizes the primary library, player, series,
  empty-state, and settings controls; compacts the search field to a localized
  Search label; and makes the navigation rail fit without clipping Favorites.
  Saved direct Xtream/M3U providers now restore automatically after process
  restart and are cleared only by explicit Log out. Visible package cards with
  no artwork perform bounded one-item cover probes with at most two concurrent
  provider requests; opening a package still performs its normal full load.
  A second UI/state follow-up centers the dashboard glyphs and labels, removes
  its focus zoom, raises/compacts Search, adds an always-visible rail Log out,
  and exposes favorite actions in Live preview, Series detail, and full-screen
  playback. Series/episode labels now follow Arabic. Full-screen playback now
  synchronizes the existing Media3 state as soon as its listener attaches, so
  an already-ready stream cannot remain visually stuck on Preparing. Recently
  opened package cards now navigate to their owning Live/Movies/Series section
  before selecting the category; this fixes category cards that appeared to do
  nothing from Home. Package cards use centered text and a branded kind-specific
  fallback when the provider has no usable artwork, while real provider artwork
  still takes priority.
  The latest layout normalization moves Log out into the fixed navigation stack so its
  Arabic/English label cannot be squeezed out by the flexible footer. The three
  Home gateway cards now have equal width. Package/category cards, Movies,
  Series, and Favorites use the same five-column 286 dp portrait footprint;
  package artwork and its branded fallback crop to that geometry. Focus uses a
  restrained border without card enlargement, preserving stable grid spacing.
  18,372,267 bytes, SHA-256
  `2d2554254124c4d0b82dd8a34362cff745b93a570f752a393307b16f1e7f9ff7`.
  Run physical-TV QA of
  explicit channel selection, split/fullscreen/Back continuity, cover loading,
  error-state
  recovery, cover loading and rapid scrolling in both visual modes, background
  pause, memory stability, and provider codec variants before committing or
  calling it a formal release.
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

## Durable lessons and regression boundaries

- **Provider URLs are untrusted clipboard input.** A copied `get.php` M3U link
  may include Markdown wrappers or invisible RTL/bidirectional characters. Strip
  formatting before URI parsing, promote compatible `get.php` URLs to Xtream,
  and keep the bounded raw-playlist size guard. Cover wrapped-link and invisible
  character cases with unit tests; never replace this with a provider-specific
  host allowlist.
- **A provider failure is not automatically an app failure.** Atlas Live artwork
  can fail independently of its catalog and streams (the sampled artwork origin
  returned HTTP 503 while TMDB VOD/Series artwork returned HTTP 200). Retain
  usable generated fallbacks, log the failing origin, and test catalog, artwork,
  and playback independently before changing provider normalization.
- **Unknown category counts are valid.** Lazy provider categories can omit
  `itemCount`; Live, Movies, and Series must continue priming/loading rows and
  must not require the user to open a package or search before the remaining rows
  appear.
- **TV cache access is strictly off the main thread.** Room reads and writes,
  including a selected-package cache write, belong on `Dispatchers.IO`. A
  main-thread cache call previously crashed TV playback navigation; preserve the
  emulator package-load regression check when touching that path.
- **Player ownership is explicit.** Starting another item replaces the previous
  playback; leaving full player intentionally uses the mini-player, and app
  backgrounding pauses playback. Do not create a second engine or leave a player
  alive without a visible ownership path.
- **Codec capability is device and stream-profile specific.** A 4K television
  does not guarantee support for every provider codec/profile. Keep Media3
  decoder fallback enabled, report actionable codec/stream errors, and test a
  lower-quality variant before claiming a decoder issue is fixed.
- **Release claims require artifact proof.** A successful Gradle build does not
  update Vercel, Supabase Storage, or a real device. Record the exact commit,
  object path, byte count, and SHA-256 after downloading the published APK.
- **Never document secrets.** Provider URLs, account passwords, tokens, and
  service keys stay out of source, APKs, committed logs, and handoff notes.

## Known remaining work

- The Stripe sandbox one-day checkout uses a dedicated encrypted inventory
  pool (`staging_test_provider`, pool version `one_day_v1`). Four user-supplied
  single-connection accounts were verified active on 2026-09-28 and expire on
  2026-09-29 around 17:35 UTC. Their URLs exist only in the API's protected
  Vercel secret; none are committed. Allocation is provider-scoped, atomic,
  single-use, and begins the one-day +Nova subscription only after Stripe test
  payment confirmation. Neo4K checkout is disabled while this pool is used, so
  this test flow cannot consume reseller credit. Replace the pool secret with
  fresh accounts after expiry before testing again.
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

1. `PROGRESS.md`: required entry point; current handoff, latest verification
   boundary, and durable regression lessons. Update it for every meaningful
   completed change.
2. `docs/current-status.md`: detailed current product state. Keep it aligned
   with `PROGRESS.md`; neither document should preserve stale status as current.
3. `docs/architecture.md` and `docs/data-model-requirements.md`: system contracts.
4. `docs/runbook.md`, `docs/staging-deployment.md`, and
   `docs/local-development.md`: operations.
5. `docs/image-to-code/**`: visual reconstruction evidence, not runtime truth.

The `apps/*/AGENTS.md` and matching `CLAUDE.md` files are active framework-agent
instructions. The `.codex/skills` and `.agents/skills` Markdown files are tool
instructions and must not be treated as project status or deleted as stale docs.

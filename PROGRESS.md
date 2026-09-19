# +Nova progress and agent handoff

Last reviewed: 2026-09-19

Branch: `main` (this checkpoint's phone/TV redesign work lives on
`new-android-design`, pushed, not merged into `main`)

Status: hosted staging prototype; not production-ready or store-published.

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
- That experimental TV build passed `:tv:assembleDebug` on 2026-09-13 and
  rendered the populated cinematic home on the API 36 TV emulator with a live
  process and no fatal log; real-TV artwork, focus, RTL, memory, and playback QA
  remain required. Its local size and hash are not recorded here: it was
  superseded before reaching Storage, and quoting them invited the confusion
  described under "Published APK objects re-verified" above. The served objects
  and their verification date are in the latest checkpoint.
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

- Checkout inventory leak closed (2026-09-19, `main` + `new-android-design`,
  pushed as `e06cc18` / `67e9280`). `reserveForCheckout` set `reserved_until`
  but nothing read it back: allocation only matches `status = 'available'` and
  the sole reclaim path was the credential re-import upsert, so every abandoned
  cart removed a credential permanently.
  `InventoryService.releaseExpiredReservations()` now sweeps them back at the
  start of each checkout — opportunistic rather than scheduled because Vercel
  gives no cron, and outside the checkout transaction so it cannot lengthen the
  buyer's lock or fail their purchase.
  The guard conditions are the load-bearing part: `fulfillment.lockCredential`
  matches on `reserved_order_id` **without** checking `reserved_until`, so a
  late payment still fulfils. A credential is therefore reclaimed only when its
  reservation lapsed 60+ minutes ago, its order is not `paid`/`fulfilling`/
  `fulfilled`, and no payment for it ever reached `paid`.
  Migration `20260919183000_reclaim_expired_credential_reservations.sql` adds a
  partial index for the sweep and one matching the allocation query's real shape
  — it filters `provider_expires_at` and orders by
  `(provider_expires_at nulls last, created_at)`, while the only prior partial
  index was `(provider_id, created_at)`, so every checkout sorted while holding
  a row lock. Applied to `crystal-stream-staging` on 2026-09-19 via the SQL
  editor. **The sweep is correct without these indexes**, only slower, so a
  database that has not run them is not broken.
  Verification: `apps/api` suite 115 passed / 2 skipped (9 new in
  `inventory.service.spec.ts`), `nest build` clean, staging
  `/v1/health/ready` returned `database: available`, `sessionStore.backend:
  redis` after deploy. Not load-tested against the write path.

- Published APK objects re-verified (2026-09-19) by downloading each Storage
  object and hashing the bytes: `app-downloads/tv-debug.apk` is 19,009,876 bytes
  (`c26ae9d039c9f2db566b0598d1f6e52bb00efe70369d7c08d9b3f00cb0ab7b1f`, uploaded
  2026-09-15 18:15 UTC) and `app-downloads/mobile-debug.apk` is 24,809,983 bytes
  (`2dda4107d84f01c997afa3521879b643d52648f817dc5587397fb5725a9ed49f`, uploaded
  2026-09-15 18:53 UTC). Both this file and `docs/current-status.md` had
  previously recorded 18,423,646 and 18,506,241 as the live TV APK; neither ever
  matched the served object.

- Read-only load harness added (`scripts/loadtest/`, `6f529d8` / `258c525`).
  Against staging, `/v1/health/live` (no database) stayed clean to 20 concurrent
  at 224 rps; `/v1/health/ready` (one pooled `select 1`) was clean at 10 but
  returned 59% HTTP 503 at 50 and 76% at 100, with p50 flat at ~82 ms — failing
  fast, i.e. connections refused rather than a slow database. Those numbers
  describe free-tier Supabase through the session-mode pooler
  (`pooler.supabase.com:5432`), not the intended production stack; the
  transferable result is that the ceiling is connection management, not NestJS.
  Not yet run against the checkout path.

- iOS/tvOS plan of record added at `docs/ios-tvos-implementation-plan.md`
  (`new-android-design`); `docs/ios-swiftui-architecture.md` is now a pointer to
  it. No Apple code exists yet.

- Phone frontend redesign (2026-09-15, branch `new-android-design`, pushed;
  built as local branch `redesign/nova-frontend`): the WebView UI follows the original +Nova design (full-bleed
  section heroes under a floating header, quick-access tiles, reference home
  rails with emoji glyphs — Last watched, Continue watching, Most watched,
  Best in 4K, Sports, Kids, Favorites, Recommended, Latest movies, Series,
  Live channels, Recently added — a browse screen behind every "See all",
  index card with stats/search and the gold "open all N packages" CTA, a
  numbered package list with provider/A–Z sort and 60-per-page paging where
  the chosen package leads the section rails, live tiles that show the
  provider logo over a colour-matched blur, poster episode cards, cinematic
  promo banner, and device-derived in-app notifications with an unread
  badge) and the native ExoPlayer chrome is an edge-anchored layout with one
  gold play button. Native contract: unchanged except one additive callback,
  `window.onPlaybackEnded(itemId, kind)` posted on `Player.STATE_ENDED`,
  which drives the Settings "autoplay next episode" toggle. Verified: JS
  parses, every screen reviewed at 412×915 in headless Edge through
  `apps/android/tools/web-preview` (AR and EN), `:app:assembleDebug` built
  against staging Supabase/API, installed and launched on the
  `NPlayer_Android15` emulator; login, splash and language switch confirmed
  on device. Not verified: authenticated screens and the rebuilt player have
  not been exercised on a device with a real account, autoplay-next has only
  been exercised with a simulated end-of-stream callback. There is no
  backend notification feed and no push transport; in-app notifications are
  local (new titles diffed against `rails.latest`, resume reminders, session
  summary, playlist errors). `main` is untouched and remains the rollback.
- Android TV redesign (2026-09-15, branch `new-android-design`, pushed; built
  as local branch `new-android-tv-design`): the Compose TV app is rebuilt in the Netflix/OSN+ TV
  idiom on the +Nova navy/gold palette — an icon sidebar that expands to
  labels only while focused (Search, Home, Live, Movies, Series, My List,
  Settings), a cinematic Home hero with a blurred backdrop, crisp poster and
  Play/My list actions that follows the focused card and, while the hero
  itself has focus, rotates through up to four spotlight titles every seven
  seconds with indicator dots; Live/Movies/Series package walls (4-column
  landscape tiles over a recent-packages row); package content grids; the
  34/66 Live split browser; a series page with season pills and numbered
  episode cards; a full-screen player with a gold play/pause transport and
  track pills; the right-side mini-player; a provider search screen (local
  hits first, then Xtream/M3U results per kind); a two-column Settings page;
  and a split connect screen. Package tiles get real covers through a bounded
  probe (two concurrent provider requests; whole category fetched once, cached
  to Room, only 12 items kept in memory, up to three candidate poster URLs
  persisted per package in `crystal-tv-covers` so later launches cost nothing);
  Home additionally asks for the cached item slice so its hero/rails are never
  empty after a relaunch. BACK walks package → section → Home → exit; the
  search field hands D-pad focus to the sidebar instead of trapping it. RTL
  gradients use logical start/end helpers so Arabic and English mirror
  correctly. Debug builds accept an `--es debug_m3u_url` launch extra so the
  emulator can be driven without the TV keyboard. Player, Live split
  telemetry, auth, provider parsing, caching, and saved-session code are
  unchanged. Verified on the API 36 Android TV AVD with the Eagle M3U test
  playlist, in Arabic and English: connect, Home hero rotation and rails,
  Live/Movies/Series walls fully covered (including rows primed on scroll),
  Live preview → full screen → BACK → mini-player, series detail, MENU-key
  save to My List, search results with package covers, Settings, sidebar
  expand/collapse, and the BACK chain. `:tv:assembleDebug` built against
  hosted staging: 19,009,876 bytes, SHA-256
  `36fe7071861a3b2c7c33f5cc78ae40323794843184631abfaed411b97fbeff9a`, not
  uploaded. Not verified: physical TV remotes, low-RAM Reduced Visuals mode,
  the +Nova account path (only direct M3U/Xtream was exercised), Xtream
  category-count edge cases, and long-session memory. `main` is untouched and
  remains the rollback.
- TV follow-up (2026-09-15, same branch): three fixes from the first
  real-TV session. Covers: "Reduced visuals" is no longer switched on by
  default for devices that report `isLowRamDevice` (most retail Android TV
  sets do), which had blanked every tile; low-RAM sets now keep covers with a
  smaller Coil memory cache, and package covers are also primed for +Nova
  account sessions through the catalog API. Playback: the shared Media3
  engine gains `recoverFromDecoderError` — when a hardware decoder accepts a
  stream and then rejects its data (`ERROR_CODE_DECODING_FAILED`, the "decoder
  rejected the stream data" message seen on the TV), it excludes that decoder
  and re-prepares on the next one, or drops an audio track no decoder can
  handle so video continues; both TV player listeners use it and show a
  codec-named notice. Sessions: a saved Xtream/M3U or +Nova session now opens
  the cached library on Home at once, a failed refresh only leaves a status
  line (with quiet bounded retries when nothing is cached yet), and the
  session is dropped only when the provider reports the credential
  inactive/401/403 or the +Nova API answers 401/403 — never for a timeout or
  missing network. Verified on the API 36 AVD with the new Eagle test sub:
  connect, relaunch → Home directly, relaunch with Wi-Fi off → Home from
  cache, five VOD titles played (emulator decoders are software, so the
  decoder fallback itself is not exercised here), `:app:compileDebugKotlin`
  still passes. Not verified: decoder fallback and audio-drop on a real TV,
  a genuinely expired credential (the panel still reports the older test sub
  Active), account-session restore against hosted staging.
- Phone follow-up (2026-09-15, branch `new-android-design`): the TV
  stay-connected rule now applies to the phone. A direct Xtream/M3U playlist
  is persisted (Android Keystore-encrypted, same store as the account
  session) once it loads and reconnects by itself on the next launch — the
  cached library opens first, a failed refresh only posts an in-app
  notification, and quiet bounded retries run when nothing is cached yet.
  The WebView holds its splash while native reports `restoring` instead of
  flashing the login form. The playlist is forgotten only by Sign out or when
  the provider reports the credential inactive / HTTP 401/403; whichever of
  playlist or +Nova account was used last is the one restored. Account
  sign-in, playback, catalog, and bridge contracts are unchanged. Verified on
  the `NPlayer_Android15` AVD with the Eagle test sub: M3U connect → force
  stop → relaunch opens the library directly; relaunch with Wi-Fi/data off
  opens the cached library with the offline notification; Sign out clears the
  stored provider and the next launch shows the login form. Hosted-staging
  `:app:assembleDebug`: 24,809,983 bytes, SHA-256
  `2dda4107d84f01c997afa3521879b643d52648f817dc5587397fb5725a9ed49f`, not
  uploaded. Not verified: an expired playlist credential (the panel still
  reports both test subs Active), account-session restore against staging.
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

- **A reservation column nobody reads back is a slow leak.** `reserved_until`
  existed and was set correctly from the first schema, but no query ever used it
  to undo a reservation, so abandoned checkouts drained inventory silently and
  would only surface as "IPTV inventory is currently unavailable" under real
  traffic. When adding a state with an expiry, add the path that acts on the
  expiry in the same change. Before writing such a sweep, check what else reads
  that state: `fulfillment.lockCredential` deliberately ignores `reserved_until`
  so late payments still fulfil, so an eager reclaim would have taken credentials
  from paying customers.

- **Vercel Attack Challenge Mode breaks every native client.** Turning it on
  makes the API answer non-browser requests with HTTP 429 and an HTML
  `Vercel Security Checkpoint` page carrying `X-Vercel-Mitigated: challenge`.
  Browsers solve the JavaScript challenge and appear fine; OkHttp, URLSession and
  `curl` cannot, so the phone and TV apps fail while the website looks healthy.
  Enable it only during an actual attack, and verify with a non-browser client
  (`curl -sI <api>/v1/health/ready`) rather than a browser tab. Sustained load
  testing against a Vercel project can trigger the firewall on its own — allowlist
  the test source first; `scripts/loadtest/run.mjs` aborts when more than a fifth
  of responses are 403/429 for this reason.

- **An APK size or hash with no verification date is a guess.** Three different
  TV APK sizes were recorded across this file and `docs/current-status.md`, and
  the object Storage actually served matched none of them: local build numbers
  were written down as though they were deployed. Record published artifacts only
  after downloading the object and hashing the bytes, and keep the date beside
  the value.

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
- Push or server-sent notifications for the phone app (FCM transport plus an
  API feed); the redesign branch ships device-derived in-app notifications
  only.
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

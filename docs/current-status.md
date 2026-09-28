# +Nova — current project status

Last reviewed: 2026-09-28 (Neo4K integration and hosted migration)

Branch: `new-android-design`; hosted staging deploys the API from `main`.

Status: hosted staging prototype; not production-ready or store-published.

The admin page now defaults to Arabic, has an English toggle, and separates
reseller credits from +Nova active subscriptions, issued panel lines, and
active monthly offers. One-day staging test plans are excluded from its
"for sale" list. Neo4K does not provide a credit-to-subscription conversion
in the owner-supplied API documentation.

The Neo4K admin connection indicator in the first deployment was wrong because
the live `reseller` endpoint returns one object, not an array. The parser now
accepts this response, and the dashboard distinguishes credits from subscription counts.

## Neo4K monthly checkout integration (2026-09-28)

The admin site now has a Supabase login and API-enforced allowlist, an overview
of orders/subscriptions and panel credits/bouquets, and a plan configuration
form. A new Stripe test checkout can sell configured 1/3/6/12-month offers;
verified payment starts at most one automatic Neo4K M3U create request. The
returned line is vaulted and assigned through existing fulfillment. Uncertain
outcomes stop for manual reconciliation. The hosted staging migration is applied
with demo prices 8/18/32/50 SAR for 1/3/6/12 months and bouquet 46576. The
requested admin account is verified and allowlisted in hosted API configuration.
The hosted API enables Stripe test checkout with the server-only panel key;
no paid-order end-to-end run or live create has occurred. One-day trials
are still pending a documented API contract. See
[the panel handoff](neo4k-panel-integration.md).

## Owner panel API discovery (2026-09-28)

The owner-supplied Neo 4K Panel API PDF documents reseller and bouquet reads
and M3U creation for 1, 3, 6, or 12 months. A server-only client and mocked
contract tests are local on this branch. Read-only live calls returned 113
reseller credits and one bouquet, `46576` (`Sre3`); `enabled` was null. There is
no documented one-day panel trial or safe retry contract. No new line has been created. The existing
Stripe test checkout still assigns a preloaded IPTV credential. Details and
remaining integration gates are in [neo4k-panel-integration.md](neo4k-panel-integration.md).

This file is the detailed current-state source of truth. Start every task with
`PROGRESS.md`, then read this file, `docs/architecture.md`, the relevant runbook,
and the repository README/GitHub description when available. `PROGRESS.md` is
the required concise handoff: it records the latest verification boundary and
durable lessons from past regressions. Update it, and this document when its
detail changes, in the same change set before declaring meaningful work complete.
Old implementation states belong in Git history; only reusable cause/guard/test
lessons belong in the handoff documents.

## Tizen TV real-provider checkpoint (2026-09-27)

The Tizen client has real PC tests with the second user-supplied subscription:
99 live categories, 27 movie categories and 24 series categories. Native/HLS.js
live playback, movie and series playback, pause/seek/resume, cached search, saved
favorite resolution and live preview/fullscreen continuity have been exercised.
Startup no longer repeats authentication/categories. Artwork loading is bounded
and public TMDB covers are resized; search indexes are reused and yield while
processing. Series and favorites have bounded pages, TV-style series details,
hold-OK favorites and auto-hiding player controls. Explicit channel-page requests
work during playback, while background catalog work remains paused.

Full/Light browser checks and sanitized timings are in
`docs/tizen-pc-full-metrics.json`, `docs/tizen-pc-lite-metrics.json`, and
`docs/tizen-improvements-2026-09-27.md`. No physical-TV result or deployment is
implied. Managed-account integration, Samsung signing, secure storage on real
hardware, broad codec/EPG/track/subtitle coverage and long-play soak remain open.

## Tizen TV local implementation checkpoint (2026-09-26)

`codex/tizen-tv` now has a local `apps/tizen` client and additive API/schema
compatibility changes. The visual reference is current Android TV source,
not Android phone layout. Catalog loading follows category-first startup,
cached first paint, encrypted disk reuse, bounded paging/DOM windows and
cancelled background provider work during playback. Arabic/English fixtures
and Performance Mode are available in the browser preview.

Client tests/build/typecheck, affected API tests/typecheck and schema checks
are verified locally. No backend deployment, remote migration, signed WGT,
Samsung hardware result exists. Real-provider PC testing is recorded above.
Read [the client README](../apps/tizen/README.md) for
commands and remaining performance/integration/release work. 2021+ full mode
and 2018–2020 compatibility are targets, not certified support.

## Previous Tizen TV planning checkpoint (2026-09-26)

The `new-android-design` branch now has a local documentation-only Samsung
Tizen TV plan in [tizen-tv-implementation-plan.md](tizen-tv-implementation-plan.md),
based on Android TV source at `79dd6d4`. No Tizen implementation, backend/schema
change, deployment or hardware verification has been performed. Proposed target:
Tizen 6.0 / 2021+ pending the user's TV model. First gates are native AVPlay,
installed-widget provider/API access and secure persistence. Historical Android
UI descriptions in this document are not the redesign branch's design authority.

The user requests full design on 2021+ TVs and a lighter mode on older models.
The plan now includes a provisional 2018–2020 compatibility tier with identical
screen/layout goals and lower rendering costs; all hardware support is unverified.

## Hosted staging

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- Readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`
- Database/Auth and APK Storage: hosted Supabase project
  `kccccpvtzuurxjfttkry` (`crystal-stream-staging`).
- The website Downloads page links directly to the public `app-downloads`
  Supabase Storage objects `mobile-debug.apk` and `tv-debug.apk` for the current
  mobile and Android TV builds. Both public object URLs returned HTTP 200 on
  2026-09-19. Commit `511fb0e` is pushed to `origin/main`; the live staging
  Downloads page was fetched after deployment and contains both renamed paths.

## Authentication and devices

- Mobile and Android TV use the same +Nova Supabase email/password account.
- After authentication, `POST /v1/mobile/session` silently registers or
  re-verifies the installation identity, chooses an active paid subscription,
  enforces `plans.max_devices`, and returns short-lived player credentials.
- Player access tokens last 15 minutes. Rotating refresh tokens are stored only
  as hashes server-side, expire after at most 90 days, and never outlive the
  subscription. Supabase account refresh tokens are encrypted by Android
  Keystore so remembered accounts survive app restarts.
- A new device beyond the plan limit returns HTTP 409; it is not silently
  substituted for another device. An account without an active subscription
  returns HTTP 404 and the apps show a direct instruction to purchase one.
- The logout correction is deployed from the current working tree as Vercel
  deployment `dpl_FQPN5Esfu97ZSBXLGwpeVYStMmXG`: normal app logout revokes the
  player session but retains the subscription's
  hardware assignment. A cross-account sign-in on that same installation
  transfers the assignment safely without consuming a switch. Web Profile is
  the explicit hardware-release path and is capped at five per subscription,
  so logging out cannot bypass the replacement allowance.
- Virtual MAC/Device Key bootstrap, activation, and session endpoints remain
  only for legacy-client compatibility. They are not shown in the current
  mobile or TV account-login flow.
- Personal Xtream and direct-M3U tabs remain available on both Android clients.
  Those connections go directly from the device to the provider and do not send
  provider credentials through the +Nova API.

## Catalog, discovery, and playback

- Xtream and bounded M3U ingestion normalize Live TV, Movies, Series,
  categories, episodes, short EPG, artwork, and stream references.
- Recently Added uses the durable first-discovered timestamp, not provider or
  manual ordering.
- Trending uses rolling starts, distinct viewers, watch time, completions, and
  recency decay. Popular Live is based on the same real viewing events.
- Recommended for You V1 uses the signed-in account's 180-day category/genre
  affinity, watch time, and completions, with diversity and already-watched
  penalties. Cold accounts fall back to activity-based Trending.
- Mobile and TV report authenticated, rate-limited playback checkpoints for
  `live`, `vod`, and `series`. The private event table accepts exactly those
  kinds and retains enabled + forced RLS.
- Room provides a bounded cached first paint; Redis is the hot distributed
  cache and private encrypted PostgreSQL catalog tables are the durable fallback.
- Media3 handles native live/VOD/episode playback. Mobile includes landscape
  playback, manual rotate, aspect, audio, subtitle, favorites, resume, retry,
  and picture-in-picture controls. TV uses a remote-focusable native player.
- A local compatibility follow-up identifies shared Media3 stream requests as a
  conventional VLC client and sends broad Accept/ICY metadata headers for IPTV
  origins that reject generic application user agents. Provider URL generation
  and player ownership are unchanged. Mobile WebView catalog rebuilds also
  remember decoded artwork URLs and eagerly reuse the HTTP/bitmap cache, avoiding
  the brief fallback-cover flash when scrolling back or changing sections.
- Release APKs allow cleartext only for third-party IPTV providers that still
  require HTTP. +Nova account and API traffic remains HTTPS.

## Current Android UI state

- Branding is `+Nova`; the existing navy/gold logo design is retained.
- Mobile is Arabic-first with a persistent English switch. TV also defaults to
  Arabic and persists its English/Arabic choice.
- Home, Live, Movies, Series, Favorites, Recently Watched, search, notifications,
  package paging, View All, and bottom-navigation state are wired to runtime data.
- Live, Movies, and Series have dedicated cover heroes. Their header hides once
  content scrolls, matching Home. The fake HTML time/Wi-Fi/battery strip has been
  removed because native Android already owns system UI.
- The mobile login header keeps its +Nova wordmark adjacent to the logo in both
  RTL and LTR. The reconstructed search icon now has a transparent background.
- The local TV candidate displays provider artwork on packages, Live rows,
  title cards, and series details through card-sized Coil decode requests and
  Coil's OkHttp network fetcher.
  Android low-RAM devices default to Reduced Visuals, which can also be toggled
  persistently in Settings; artwork failures retain the existing card fallback
  and do not block catalog navigation or playback. Live packages use a classic
  34/66 split with a lazy channel list and the existing single Media3 player.
  D-pad focus only browses; OK explicitly selects a channel and leaves it playing
  while focus moves elsewhere. Right from a channel row targets the Full Screen
  action; expanding and returning reuse the same engine without restarting it.
  The first library destination is named Recently Watched and uses original
  Live/Movies/Series gateway tiles inspired by the supplied visual references;
  Movies and Series now use a five-column poster presentation. No screenshot
  content or assets were copied.
  During intended playback and buffering, the activity uses the Compose root
  view's `keepScreenOn` property; it releases that state on pause, stop, end,
  background, and disposal. A real startup crash was reproduced on the Android
  TV emulator: an earlier build had the literal `$env:SUPABASE_URL` in its
  BuildConfig, causing `Invalid server URL` before rendering. The current build
  embeds the verified HTTPS staging URL, was installed/launched on the emulator,
  and left no fatal logcat entry.
  The latest TV follow-up uses the website/mobile navy/slate/gold palette,
  exposes a persistent Arabic/English toggle in the library header and Settings,
  localizes the primary TV browsing/player controls, compacts Search, and sizes
  the rail so Favorites is not clipped. Securely saved direct Xtream/M3U
  providers restore automatically after app restart and clear only on explicit
  Log out. Missing visible package artwork is primed through bounded one-item
  provider probes with two-request maximum concurrency; a normal package open
  still performs the full package load.
  The latest follow-up centers dashboard content without focus zoom, compacts
  and raises Search, adds visible favorite controls and rail Log out, completes
  Arabic Series/episode labels, synchronizes an already-ready Media3 player so
  Preparing cannot remain stale, and routes Recently Opened package cards to
  their real content section before category selection. Package cards retain
  remote artwork when available and otherwise render a branded centered
  kind-specific fallback.
  Log out is now inside the fixed navigation stack so its label remains visible.
  The follow-up replaces that generic logout row with a dedicated fixed-height,
  centered Arabic/English action and places the bundled TV-optimized version of
  the web/mobile styled gold `N` beside `+Nova` on login and library navigation.
  Home gateway cards have equal width, while package/category, Movie, Series,
  and Favorites grids share one five-column 286 dp portrait card geometry with
  stable border-only focus and matching artwork/fallback crops.
  Commit `3476034` is pushed to `origin/main` as the accepted rollback point.
  A later local/uncommitted experiment changes only TV home discovery to an
  edge-to-edge cinematic hero, black artwork gradients, compact text navigation,
  foreground actions, and virtualized compact portrait rails that keep roughly
  seven titles visible on a 1080p TV. Cards use a restrained border-only focus
  state with no zoom animation. The header preserves the literal `+Nova`
  wordmark in Arabic layout, removes its duplicated hero eyebrow, tightens the
  navigation spacing, and uses a compact transparent Arabic/English selector
  with subtle focus feedback. Focus updates the hero without
  autoplay or card scaling; existing downsampling and Reduced Visuals
  behavior remain active. Lazy provider indexes use at most six existing
  one-item cover probes under the two-request concurrency cap to seed the hero,
  never full-package preload. That build passed `:tv:assembleDebug` on
  2026-09-13 and installed and rendered a populated home hero and first rail on
  the API 36 TV emulator with a live process and no fatal log. Physical-TV
  artwork, focus, RTL, memory, navigation, and playback regression QA remain.
  Its local APK size and hash are deliberately not recorded here: that build is
  no longer what Storage serves. See "Published APK artifacts" below for the
  live objects.
  A subsequent visual-only follow-up applies the same black cinematic shell and
  compact active-section top navigation to Live, Movies, Series, My List, and
  Settings, and moves the language selector exclusively into Settings. It does
  not change the existing category/package grids or any catalog, playback,
  favorites, provider, or session callbacks. That was followed by a UI-only
  Xtream feedback correction: provider connection status is rendered in the
  provider card and its Connect label becomes a spinner while the existing
  request runs. Initial Xtream Live/Movie/Series category calls are serialized
  to avoid provider-side connection-limit HTTP 512 responses. On the API 36
  Android TV AVD the supplied Eagle Xtream account authenticated, returned all
  three category indexes with HTTP 200, and rendered a populated Home.
  Physical-device QA remains with the user.

### Published APK artifacts

Verified against public Storage on 2026-09-19 by downloading each object and
hashing the bytes, not from a local build:

| Object | Size | SHA-256 | Uploaded |
| --- | --- | --- | --- |
| `app-downloads/tv-debug.apk` | 19,009,876 | `c26ae9d039c9f2db566b0598d1f6e52bb00efe70369d7c08d9b3f00cb0ab7b1f` | 2026-09-15 18:15 UTC |
| `app-downloads/mobile-debug.apk` | 24,809,983 | `2dda4107d84f01c997afa3521879b643d52648f817dc5587397fb5725a9ed49f` | 2026-09-15 18:53 UTC |

Earlier revisions of this file and of `PROGRESS.md` recorded TV APK sizes of
18,423,646 and 18,506,241 bytes. Both predate the artifact now being served, and
neither matched what was live. Treat any APK size or hash here as stale unless
it carries a verification date, per the handoff rule in `PROGRESS.md`: confirm
the deployed revision and object hashes before describing a local build as
deployed.

## Security boundary

- Business data lives under `app_private`; no business tables are exposed in
  `public`. Private tables have RLS enabled and forced and are accessed only by
  the trusted API/worker boundary.
- Browser/native clients receive the Supabase URL and publishable key only.
  Supabase secret/service keys, database URLs, IPTV credentials, payment keys,
  signing keys, and customer data must never be committed or embedded in APKs.
- IPTV credential payloads and durable catalog stream URLs use purpose-bound
  AES-256-GCM encryption. Session/token database values are hashed.

## Verified release state

- The staging API supports a protected one-day test inventory pool. Its four
  accounts were verified active on 2026-09-28, are encrypted before database
  storage, and may each be assigned only once after a confirmed Stripe sandbox
  checkout. Inventory selection is restricted to `staging_test_provider` and
  never calls Neo4K. The current accounts expire on 2026-09-29 around 17:35 UTC.
  Their URLs and credentials are intentionally absent from source and docs.
- `PANEL_CHECKOUT_ENABLED` is false in the staging API while the one-day pool is
  being tested, preserving the Neo4K reseller balance.
- Content discovery V2 and the live-viewing migration are applied on hosted
  Supabase. The `content_viewing_events_kind_check` constraint permits
  `live`, `vod`, and `series`; RLS and forced RLS both verify as true.
- Temporary exact-object APK upload policies were removed and the follow-up
  policy query returned zero rows.
- The hosted API liveness/readiness endpoints and Downloads page return HTTP 200.
- The 2026-09-11 mobile and TV Storage objects matched their local SHA-256
  hashes, and the mobile APK was installed on `NPlayer_Android15`.

## Remaining release work

- Physical Android phone/TV remote, codec, rotation, low-memory, and long-playback
  testing; a second standards-compliant raw-M3U/XMLTV provider test.
- Dedicated continuously running catalog worker hosting, outbound egress/DNS
  rebinding controls, production monitoring/backups, capacity/load testing, and
  playback-bound `max_connections` leases.
- Production payment/refund/reconciliation workflows and protected admin
  inventory operations.
- Final package IDs, signing, self-hosted approved visual assets, legal/licensing
  approval, and production secret rotation.
- Native iOS/tvOS projects and store packaging.

Do not accept real payments, distribute unlicensed content, or publish store
builds until these release gates are complete.
## Android personal IPTV verification (2026-09-28)

- The Android mobile app was verified in the local Android 15 emulator using a supplied M3U subscription.
- It receives the complete provider package index and lazily pages package contents for performance. A package count means every package is navigable; it does not mean every item has been downloaded during login.
- Direct M3U series paths are classified as Series, and initial Xtream package requests are sequential for subscriptions limited to one provider connection.
- Unknown provider-wide item totals display `—`; the UI no longer presents the cached item count as a full-provider total.
- A separately supplied Xtream host was unavailable with Cloudflare HTTP 523 during verification.
## First managed-account login (2026-09-28)

- A newly activated +Nova subscription may return HTTP 202 while its first catalogue snapshot is prepared. The Android client treats this as progress, retries automatically, and enters the app when the catalogue becomes ready.
- The login form shows the current loading message with a spinner and disables repeat submissions. A post-authentication connection timeout also retries automatically without discarding the authenticated session.
## Android Settings account email (2026-09-28)

- Settings displays the signed-in +Nova email in the profile card for managed accounts. The value is sourced locally from the encrypted auth session or its existing access token and is not shown for personal-provider sessions.

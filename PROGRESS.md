# +Nova progress and agent handoff

Last reviewed: 2026-09-28

Branch: `new-android-design` (Android/TV redesign, Apple clients and the Tizen
app), pushed, not merged into hosted `main`.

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

## Latest checkpoint — Android navigation/Home polish and provider scheme fallback (2026-09-28)

Local changes prepared for `new-android-design` cover three related areas:

- **Android mobile:** the Arabic Home shortcut now says "الأحدث"; large Home
  "See all" lists mount 60 titles at a time as the user scrolls; a series opened
  from one of those lists returns to that same list and its remembered position.
- **Android TV:** Home now uses a six-title sliding hero carousel consistent with
  the Tizen presentation. The hero rotates every seven seconds while visible and
  supports D-pad progression. Re-selecting the active sidebar destination hands
  focus back to remembered content, collapsing the sidebar instead of trapping focus.
- **Personal IPTV on Android mobile, Android TV and Tizen TV:** when a pasted
  `https://` provider address fails with a connection/TLS or Cloudflare 52x error,
  the client retries the same request once over `http://` and remembers the working
  form. Credentials and the remainder of the URL are unchanged. Ordinary 4xx,
  503 and read-timeout failures do not trigger the downgrade. Provider 52x errors
  now explain the likely provider/network issue in Arabic and English.

The fallback has Android core tests and a Tizen unit test. No deployment, remote
migration or store release is part of this checkpoint. Verification passed Android
`:core:network:testDebugUnitTest`, `:app:testDebugUnitTest`, `:tv:testDebugUnitTest`,
`:app:assembleDebug`, `:tv:assembleDebug`, embedded JavaScript syntax checks, and
Tizen typecheck, 31 tests and unsigned build.

## Previous checkpoint — same Home, covers and search for every sign-in (2026-09-28)

Commits on `new-android-design`: `f346d31` (API) and `5fdbd8e` (Tizen), pushed
as Rhassane0. The API change is also on `main` as `25360f8` (same diff, applied
onto `5000aee`); Vercel deploys `main`, but the deployed revision was **not
verified** after the push.

- **API — package covers in the Home catalog:** `GET /v1/device-sessions/catalog`
  (no kind/category) now returns `categories[].coverUrl`, the first artwork of
  each package (`CatalogStoreService.getCategoryCovers`: one lateral index seek
  per category on `catalog_items_page_idx`; falls back to the snapshot's titles;
  a lookup failure never fails the Home load). Why: the Home snapshot holds only
  150 titles per kind, so apps asked for a page per package to find its cover,
  and each cold page could make the API fetch the whole package from the
  provider (bulkhead 2). No migration. Tests: `jest src/iptv` 58 passed, eslint
  on the touched files. The SQL was not run against a real database.
- **Tizen — account walls** use `coverUrl` (seeded into `categoryCovers` on
  every render). Verified with the real API host intercepted in headless Chrome
  (fake replies, 30 s per package page): all 30 covers at once, no per-package
  requests. **Not verified against the live API:** the test account
  is at its device limit ("maximum number of devices"), and each
  fresh headless profile registers a new device.
- **Tizen — playlist (Xtream/M3U) Home** builds the account's rows on the device
  (`playlistRails`: Trending by rating, Top picks from the viewer's packages,
  New this week by `added`, Most watched live, then Movies/Series with the rest)
  from `categoryHead` warm-ups (first 20 titles of 6 movie + 6 series packages,
  12 of 2 live; Lite keeps 2/2/1), read as a stream and cut early.
- **Tizen — playlist covers:** `categoryCover` streams live lists too (stops at
  the first logo); the backlog interleaves live/movies/series, waits while Home
  warms (`homeWarming`), retries failures forever with backoff (except 401/403),
  and `primedCovers` keeps covers whose links cannot be stored (they carry the
  playlist credentials, `storableArt`) — they used to vanish on the next render.
- **Tizen — search** (Xtream) streams each list entry by entry (`streamRows`,
  120 s timeout, up to 200k entries). The old path used `request()` (12 MB cap)
  and rejected lists over 25,000 rows, so it failed on large providers.
- **Tizen — also:** sign-in fields survive a failed attempt (`connectDraft`,
  memory only); Settings shows the connected account (+Nova email, or only the
  playlist server hostname); heartbeat keeps 30 s when a reply has no usable
  `nextHeartbeatInSeconds` (NaN made it loop).
- **Verified (real Xtream test line, headless 1920×1080 Full):** Home in 3 s with
  all rows; wall covers 16/16 on screen by 30 s, ~71/72 per wall by 60 s;
  search "batman" 72 results in 23 s cold (68 MB of lists), then instant; heap
  36 MB after the search index. `pnpm test` 30/30, typecheck; WGT rebuilt
  (unsigned). pc-live-check was not re-run for this change.
- **Open:** confirm the Vercel deploy of `25360f8` and account-mode covers on a
  real sign-in; the API's own search path (`search=` on the catalog endpoint)
  was not reviewed; the search index memory (up to ~200k compact entries) is
  unmeasured on real TV hardware. IPTV test lines expire after one day — check
  `user_info.auth` before blaming the app.

## Previous checkpoint — staging deployment for Tizen accounts; iOS session diagnosis (2026-09-27)

- **Hosted Supabase (staging):** the two Tizen migrations were applied in the SQL
  editor, in two separate runs (enum value first). Verified by query:
  `app_private.device_platform` = {web,ios,tvos,android,android_tv,fire_tv,tizen_tv};
  `content_viewing_events_platform_check` allows android, android_tv, ios,
  tizen_tv. They are the repo's `20260926183915`/`20260926183923` files;
  whether the hosted migration-history table records them was not checked.
- **API deployed from `main` at `e747dd9`** ("Accept Tizen TV devices in the API
  and schema": the same change as `4b095c9` on this branch, cherry-picked onto
  `main` `cddd35d`; no redesign code on `main`). Before push: API typecheck,
  125 tests (2 skipped), `pnpm db:verify` over 16 migrations. Vercel reported
  success for staging-api and staging-web; `/v1/health/live` and
  `/v1/health/ready` 200; an unauthenticated `tizen_tv` login now gets 401
  (was 400 because the deployed DTO rejected `tizen_tv`). A signed-in Tizen
  login against the new deployment is still to be confirmed.
  Browser-preview testing may additionally need `TIZEN_CORS_ORIGINS`.
- **iOS +Nova-account kick-outs (diagnosed from Vercel logs, not fixed):** the
  iOS app never calls its heartbeat or session refresh, so the player session
  idles out after `PLAYER_SESSION_TTL_SECONDS` (120 s) and the next 401 signs
  the user out; it also fires ~4 catalog requests at once, and one hit a
  `pg-pool` connect timeout (500) on the serverless API. The Mac-side work order
  is `docs/ios-managed-session-fix.md`.

## Previous checkpoint — missing covers root cause, hero fade (2026-09-27)

- Letters on titles that do have art: `publicItems()` (correctly) stores the
  saved library without any URL, so after a relaunch My List / history /
  Continue-watching titles had no `logoUrl`. Fix keeps `publicItems` URL-free
  (test unchanged) and stores a separate artwork-only map
  `nova-tv-logos:<scope>`, restored onto saved items in `selectScope`.
- Security rule for plain storage: every artwork cache (`logos`, `covers`,
  `art`, `posters`) goes through `storableArt()`, which rejects URLs containing
  the Xtream username/password or the M3U query. Verified: no localStorage key
  contains the provider password. Keys are removed on sign-out.
- Poster repair (Full mode only): movie/series cards with no or failed art look
  up the details poster (`vodInfo`/`seriesInfo` → `poster`), 2 at a time,
  remembered per account. Provider data check: 89 of 11,701 movie rows have no
  list image and almost none have a details poster either, so letters remain
  correct for those.
- Hero slides dissolve into the page (long eased bottom gradient, no lower edge
  or shadow); slides already shown are hidden so only the next one peeks.
- Verified: 28/28 tests, build; pc-live-check full/lite 7/7 (p95 17.1/17.1 ms,
  heap 8/5–9 MB); Brave: favourite → reload → My List keeps its poster.

## Previous checkpoint — horizontal hero carousel, no empty covers (2026-09-27)

- Hero is now a horizontal carousel (`heroMarkup`/`heroSlide`/`showSlide`):
  1480×580 rounded landscape slides, title/meta/actions over the artwork, next
  slide peeking (scaled 0.94, copy hidden), track moved by a compositor
  transform. Right past "My List" / Left before "Play" change slide; only the
  active slide's buttons are focusable. Backdrops upgrade a slide in place
  (`applyHeroArt`); poster-only slides show the sharp poster with a masked edge.
  No focus-follow from rails any more (carousel owns the hero).
- No empty covers on Home: rails and the carousel only take titles with usable
  artwork (`hasArt`); any image `error` adds its URL to `brokenArt` and Home
  refreshes in place (debounced) without that title.
- Until the viewer presses an arrow, a fresh Home hands focus to the hero Play
  (`homeTouched`), so the first screen opens at the top.
- M3U placeholder now shows the Xtream get.php form over http.
- Verified: 28/28 tests, build; pc-live-check full/lite 7/7 (p95 17.1/16.9 ms,
  heap 9/8 MB); Brave EN/AR screenshots; jump repros still 0 jumps.

## Previous checkpoint — cinematic Home hero (2026-09-27)

- The hero no longer uses the blurred 32×18 canvas wash. Full mode fetches the
  title's landscape backdrop (`vodInfo(id, false)` / `seriesInfo(id)`, one at a
  time, background, cached per account in `nova-tv-art:<scope>` including
  "none", next spotlight title pre-warmed) and shows it sharp at TMDB w1280;
  otherwise (and always in Light mode) the poster stands sharp on the far side.
  Images fade into the page at the bottom and toward the copy, fade in on load
  and get a 16 s push-in (compositor transform; off in Light mode).
- Verified: 28/28 tests, build; pc-live-check full/lite 7/7 (p95 17.1/16.8 ms,
  heap 7/6–9 MB); Brave screenshots EN/AR with real backdrops, preview poster.

## Previous checkpoint — Home jump root cause, cover backlog, movie details (2026-09-27)

- Home "jump to top" root cause: with the page scrolled by mouse/wheel, focus
  stays on the hero; the 7 s spotlight rotation re-focused the hero button and
  the browser scrolled it into view. Rotation now requires the hero on screen,
  and every programmatic re-focus uses `focusInPlace` (no scroll). Repro script
  (wheel to 900 px, wait 20 s) and a 265-press down/right session: no jumps.
- Cover backlog starts when Home first renders, interleaved vod/series/live
  (first 16 each, Full mode only). Movies/Series walls opened after 15 s on
  Home: 13/16 covers present, 16/16 within 3 s (was 4–6/16).
- Priming calls `page(..., retain=false)` so it never evicts the viewer's
  categories from the two-entry resident cache (it had broken cached reopen:
  773 ms + refetch; now 77 ms, 0 requests).
- New movie details screen (Xtream `get_vod_info`: plot, genre, rating, runtime,
  director, cast, backdrop), Resume from mm:ss / Start over, remaining-time bar,
  "More like this" rail; hero Play and Continue-watching play directly
  (`data-direct`). Back from movie/series details returns to the opening card.
- Cards show a resume progress bar (`preferences.lengths`, scoped and pruned
  with `resume`).
- Verified: typecheck, 28/28 tests, build; pc-live-check full/lite 7/7 (p95
  16.8/17.0 ms, heap 13/7 MB); Brave: movie details → play → resume → back.

## Previous checkpoint — Tizen loader, Home stability, player rebuild (2026-09-27)

- `ArtworkLoader` (artwork.ts) no longer uses IntersectionObserver: nested
  scroll containers (page + rails) clipped its margin, so nothing preloaded.
  It now ranks pending images by distance from the viewport, loads within
  1 screen (0.5 Light) at 4 (2 Light) concurrent, and re-assigns already
  loaded URLs instantly on re-render (screen switches no longer re-queue).
- Home warm-ups call `refreshHome()` (rails only, focus/rail scroll/page scroll
  kept) instead of a full render; same-view renders restore positions and
  refocus within the same rail (`captureView`/`railTarget`). Up/Down never
  enters the sidebar (Android behaviour).
- Covers: whole wall primed nearest-first at 3 (Light: visible only, 1), plus
  a post-Home background backlog of the first live/vod/series rows (Full only).
- Episodes without a still fall back to the series backdrop/poster.
- Full-screen player rebuilt: thumb, series/episode subline, clock, scrubbable
  timeline (←/→ 10 s, chained seeks allowed in browser), unmirrored transport,
  captioned tools (mute, audio/subtitles, Fit/Fill, My List, retry, stop),
  Next episode, error card. Mute uses `tvaudiocontrol` on TV (new `tv.audio`
  privilege) and is always released on stop/hide/exit.
- Verified: typecheck, 28/28 tests, build; pc-live-check full/lite 7/7 (p95
  17.3/17.5 ms, heap 10/9-10 MB); Brave: every player control exercised,
  Home browsed during warm-up without focus loss, wall/next-screen preload.

## Previous checkpoint — Tizen covers, series episodes, browser HLS fallback (2026-09-27)

- Package walls prime covers for *visible* tiles (2 in flight, 1 in Light mode,
  never during playback) like `primePackageCover`; results, including "no
  artwork", persist in `nova-tv-covers:<scope>` and are cleared on sign-out.
  Live package covers render as centred logos. First visit to a large VOD wall
  is download-bound (one provider category was 2.2 MB / 5,640 titles).
- Series: Xtream `get_series_info` now supplies episode stills, runtime, air
  date, and series backdrop/genre/rating/cast (`SeriesInfo`). New 16:9 episode
  cards, provider-prefixed episode titles cleaned, "Continue S E" from history,
  resume progress bars.
- Desktop only: when a Chromium build claims native HLS but rejects a stream,
  the player retries once through HLS.js (AbortError race covered by a test).
  In Brave, 7 of 10 sampled live packages played; the failures were provider
  side (PPV "NO EVENT" slots, beIN AFC returning an empty playlist).
- Clock on sidebar screens, accented home rail titles, one pulsing live dot.
- Verification: typecheck, 28/28 tests, build; pc-live-check full/lite 7/7
  (p95 focus 17.3/17.1 ms, heap 8/8 MB). Brave: live, episode playback and
  resume UI exercised. Samsung hardware still unverified.

## Previous checkpoint — Tizen UI redesign to Android TV parity (2026-09-27)

Local `codex/tizen-tv`: `apps/tizen` view layer (`main.ts` view functions) and
`public/app.css` rebuilt from the Android TV Compose sources at exactly 2× dp.
Sign-in now mirrors `TvConnect.kt` (46% brand panel with `assets/banner.png` =
`nova_tv_banner.png`, chips, language toggle; pill tabs; glass form). Inside:
expanding sidebar with Android nav icons, focus-following hero with a poster
"wash" (32×18 canvas upscale instead of CSS blur), Android rails, poster/channel
cards with tint+monogram fallbacks, package tiles, live split, series detail,
full-screen player chrome, settings cards, modals. Every `data-action`,
`data-focus`, id and logic path is unchanged except: initial focus honours
`data-primary`/skips `data-secondary`, choice pills pass explicit values to
`language`/`performance`/`reduced`, and an undefined focus key no longer
matches elements without `data-focus`. No `gap`/grid/logical insets (Chrome 56).

Verification: typecheck, 27/27 tests, build; `pc-live-check` full and lite both
7/7 against the new test subscription (full: p95 focus 17.2 ms, 502 DOM nodes,
6 MB heap; lite: 17.4 ms, 286 nodes). Real PC run: M3U sign-in, movie/series/live
browsing, live HLS playback in split view and full screen, controls auto-hide.
Home time (1.7 s full) is a different provider/network than earlier samples.
Not verified on Samsung hardware.

## Previous checkpoint — Tizen performance and real-provider improvements (2026-09-27)

Local `codex/tizen-tv` now reuses sign-in categories, bounds artwork loading to
two near-screen requests, resizes public TMDB artwork, reuses search indexes,
allows explicit channel paging during playback, and tolerates cache write failures.
Series details now match Android TV's backdrop/poster/season/four-column layout,
with bounded episode and favorites pages, restored saved-item resolution, scoped
episode IDs, hold-OK favorites, and hiding fullscreen controls. Desktop HLS uses
native support or lazy HLS.js; Samsung remains on AVPlay. Browser autoplay rejection
is a paused state, not a codec failure. AVPlay late callbacks cannot overwrite errors.

The new private subscription exposes 99 live, 27 movie and 24 series categories.
Actual PC playback passed for live HD, a movie, and a series episode; pause,
seek/resume, fullscreen/preview continuity, cached search and saved favorite
resolution were exercised. Both native and HLS.js live playback worked; an HLS.js
sample counted 1,742 frames with one dropped frame. Full/Light benchmark scripts
record bounded DOM/artwork, one authentication, focus latency and sanitized results.
All 27 client tests, typecheck and unsigned build pass. Both browser modes pass
the seven repeatable checks, including six-column movie layout. See
`docs/tizen-improvements-2026-09-27.md` and `docs/tizen-pc-*-metrics.json`.

No backend deployment, remote migrations, signing, store release or Samsung hardware
verification was performed. Managed login still needs the previously prepared API
and schema changes deployed. Subscription credentials remain only in ignored local
configuration. These are PC observations, not TV performance guarantees.

## Previous checkpoint — Tizen TV local implementation (2026-09-26)

Branch `codex/tizen-tv`, based on `new-android-design` at `79dd6d4`. Added
`apps/tizen`: packaged TV web client with current Android **TV** tokens/layout,
AR/EN sidebar/Home/packages/grids/Live split/search/favorites/series/settings,
managed/direct-provider adapters, single AVPlay controller, secure-session
adapter, encrypted IndexedDB cache, worker JSON processing, category-first
loading, deduplicated cached paging and bounded mounted windows. Performance
Mode retains artwork/layout while reducing animation/window/cache budgets.
Provider catalog requests are cancelled/paused during playback.

Added local `tizen_tv` device/event validation, explicit optional CORS origins,
two additive migrations and schema verification. Public staging variables were
read from the user's external setup note into ignored `.env.local`; Mac setup
instructions and secret server variables were not used. No deployment or push.

Verification: client typecheck/tests/build; affected API typecheck and 20 tests;
`pnpm db:verify` verifies 16 migrations and forced RLS. Browser fixture checks
exercise both languages, artwork, navigation, Live split, series episodes,
search, favorites and Performance Mode. Exact Android screenshot parity,
signed WGT/install, actual Samsung codec/network/storage/lifecycle/performance
results and live managed integration remain unverified. The subsequent real-provider
PC results are documented in the latest checkpoint above. See `apps/tizen/README.md` for the
complete remaining boundary, including image decode sizing and large M3U cache.

Rollback: remove the new client and revert local API/CORS changes; neither
migration has been applied remotely. Older-model support is a provisional target.

## Previous checkpoint — Tizen TV planning (2026-09-26)

Fetched and checked out `origin/new-android-design` at `79dd6d4` in the new
Windows workspace. Added `docs/tizen-tv-implementation-plan.md`: Android TV
source-based design parity, packaged Samsung TV web client with AVPlay,
`tizen_tv` backend compatibility work, phased delivery and functional test gates.

Planning only: no application code, migration, build, deployment or hardware
test. Checked the existing source/contracts and official Samsung documentation;
`git diff --check` is the documentation validation. Target TV model/year remains
to be confirmed; Tizen 6.0 / 2021+ is provisional. Direct provider widget access,
KeyManager persistence and real-TV playback are the first feasibility gates.
Current TV source takes precedence over older layout descriptions below.

The user requests the full 2021+ experience plus older-TV Performance Mode,
with no specific test device available. The plan targets a 2018–2020
compatibility assessment while retaining design/layout and reducing rendering
cost. Hardware support remains unverified; 2015–2017 is a separate assessment.

## Previous checkpoint — Apple clients (2026-09-20)

`apps/apple/` now holds native SwiftUI iPhone and Apple TV clients built to
`docs/ios-tvos-implementation-plan.md`. Branch `new-android-design`, local only,
nothing pushed or deployed. See `apps/apple/README.md` for the full picture.

**Changed behavior.** New directory only. No Android, API, web or Supabase file
was touched; there is no migration and no deployment. Rollback is deleting
`apps/apple/`.

**Fourteenth pass — the black-screen channels, measured (2026-09-25).**

- **"A lot of 4K items play black" is not about 4K. It is HEVC on AVPlayer.**
  Built four synthetic streams and played each through the app on the
  simulator, reading the rendered frame's brightness rather than eyeballing it:

  | stream | engine | result |
  |---|---|---|
  | 4K H.264 over HLS | AVPlayer | renders (109) |
  | **1080p HEVC over HLS** | AVPlayer | **black (0.0)** |
  | **4K HEVC over HLS** | AVPlayer | **black (0.0)** |
  | 4K HEVC as `.ts` | VLCKit | renders (111) |

  Resolution is irrelevant; the codec is everything. **HEVC in MPEG-2 TS is not
  a combination Apple's HLS implementation supports** — it wants HEVC in
  fragmented MP4 — and AVFoundation says nothing about it: instrumented, it
  reports `presentationSize` of `.zero` and **no video track at all**, one
  track, the audio, while happily playing the sound. No error is raised, so
  nothing error-driven ever fires. That is the sound-over-black report exactly,
  and it is a platform limit, not a simulator quirk.

  Two changes, belt and braces. `preferredForAvailableEngines()` no longer
  rewrites a live `.ts` to `.m3u8` when the title says HEVC or 4K — the
  provider labels these itself, which is the same text the quality badge reads
  — so those channels go straight to VLCKit. Verified end to end: the run
  requests only the `.ts`, never an `.m3u8`, and renders at 9 s with no black
  period at all. And for a mislabelled channel,
  `PlaybackController.videoOutputDeadline` (7 s) catches "playing, no video
  output" and escalates to VLCKit: verified black (0.0) → escalation → **131.7,
  rendering**. The trade is Picture in Picture on those channels, against
  showing nothing.
- **The sign-out dialog appeared at the top of the screen.** A confirmation
  dialog anchors to the view it is a modifier on, and recent iOS renders it as
  a popover with a tail. Hung off the `List` it pointed at the list's top edge,
  floating over the Library rows at the other end of the screen from the button
  that opened it — screenshotted. Moved onto the button, where it now points at
  the Sign out row.
- **Series never appeared in "Last watched".** `play(episode:seriesTitle:)`
  recorded nothing at all — the one playback path that skipped
  `library.recordWatch`, which is the rule the whole `play()` funnel exists to
  enforce. It records the **series**, not the episode: that is the thing
  someone wants to get back to, and an episode has no artwork of its own.
- **Opening a series refetched its episodes every time.** `get_series_info` is
  a full round trip and nothing remembered the answer, so going back to a
  series cost it again, spinner and all. Bounded in-memory cache (40 series,
  dropped on sign-out); the cached list paints immediately and a refresh runs
  behind it, and a failed refresh no longer throws away what was on screen.

Verification boundary: 75 NovaKit tests pass (5 new on the HEVC routing and the
video-output deadline); NovaPhone and NovaTV build clean. The playback findings
were measured on the iPhone Air simulator against streams generated locally with
ffmpeg and served over HTTP, with the frame brightness read programmatically and
the server's access log confirming which variant was fetched. **Not verified:**
none of this has run against a real panel or on device, and the title heuristic
assumes the provider labels its HEVC channels — a channel that lies about its
codec falls to the 7 s watchdog instead, which is slower but still correct.

**Thirteenth pass — the scroll freeze, found by measuring (2026-09-25).**

- **Live/Movies/Series froze on a fast scroll, and it was the quality badge.**
  `CatalogPresentation.quality(for:)` was four regex literals over an
  `uppercased()` copy of the title, called once per card drawn — a couple of
  hundred times per render pass, and a SwiftUI body re-evaluates whenever
  observed state changes, which during paging and the warm-up is constantly.
  Benchmarked: **27.75 ms per render pass on a Mac**, against a 16.7 ms frame
  budget, on hardware several times faster than a phone. The patterns are
  literal alternations with word boundaries, so a UTF-8 byte scan does the same
  job, case-folded on the fly with no allocation: **0.088 ms, a 316× speedup**,
  with zero parity mismatches on the sample. `QualityMatchingTests` pins the
  boundary cases a plain `contains` would get wrong ("4KIDS", "SDTV",
  "CHANNEL 1080I", "قناة4K"). `packageDisplayName` — five regex replacements,
  called per rail header per render — is memoised behind an `NSCache`.
- **The rail look-ahead was re-sorting the warm-up queue four times per rail.**
  Each call is a linear scan of a queue holding every category the provider
  has, and on a fast scroll rails appear in a burst. Only the rail on screen
  does it now; the look-ahead already has its page request in flight, which is
  the part that mattered.
- **Series detail showed no covers.** `artwork` scanned `allItems`, which is
  capped per kind for Home's benefit and built only from `catalog.items` and
  loaded `pages` — so a series opened from a search result, or from a package
  beyond the cap, resolved to nil and the hero *and every episode thumbnail*
  rendered empty. It is an O(1) `itemsByKey` lookup now
  (`CatalogStore.item(kind:id:)`).
- **Search could not find everything, and now can.** The local corpus is a
  prefix of each category — the warm-up fetches 300 items and `CatalogCache`
  stores at most 300 per page — so the tail of a large package was never
  searchable. The provider pass now always runs, but *behind* the local results
  rather than instead of them: local answers appear immediately, the provider
  fills in underneath, and `isSearchRefining` says so. The kinds run
  sequentially on purpose — concurrently, three multi-megabyte listings are
  live at once and the client's listing LRU thrashes so none survives the next
  keystroke. Once the provider answer lands it is a complete set, so further
  characters refine it locally instead of asking again.
- **The index card's field now filters packages, not items.** It ran a second,
  different item search and swapped the rails out for a grid of results, inside
  a card whose every other control is about packages — which is what "the
  package search should be isolated from the other search" is. Item search has
  its own screen, one tap away on the same card. (The package *picker* sheet
  was already isolated; its field only ever filtered the category list.)
- **Dismissing the keyboard, third time.** A tap gesture is back, but attached
  to a layer *behind* the content, never above it. An ancestor gesture wins
  hit-testing against everything underneath — which is how it broke `List` rows
  and then swallowed the second tap of a double-tap. A background only ever
  receives a tap nothing in front of it wanted, so fields, buttons and rows
  keep their own behaviour and empty space dismisses.
- **A mute button**, on both engines and carried across the `.ts`/`.m3u8`
  fallback. Deliberately not "disable the audio track", which VLCKit offers and
  this app refuses: that one is hard to undo and loses the selection.
- **Audio over a black screen.** A hardware decoder can accept a stream and
  then quietly produce no pictures — VLC raises no error, the clock advances,
  and `hasVideoOut` just stays false, so nothing in an error-driven chain ever
  fires. `VLCPlaybackEngine` now watches for exactly that and, once per item,
  re-opens with `:avcodec-hw=none`, keeping the viewer's place and saying what
  changed via a new `.notice` event.

Verification boundary: 70 NovaKit tests pass (8 new on quality matching);
NovaPhone and NovaTV build clean; the Live section and the package filter were
screenshotted on the iPhone Air simulator against a local test playlist. The
316× figure is a microbenchmark of the two implementations, not an on-device
frame trace. **Not verified:** the black-screen fix cannot be reproduced here —
the simulator decodes in software, so `hasVideoOut` is always true — and the
mute button, the keyboard dismissal and the package filter have not been
tapped, because this Xcode ships no Simulator.app. None of it has run against a
real panel.

**Twelfth pass — interaction fixes and two loading wins (2026-09-25).**

- **Double-tapping a text field dismissed the keyboard** instead of opening the
  system Cut/Copy/Paste menu. The tap-anywhere-to-dismiss gesture added in
  `79dd6d4` swallowed the second tap, and there is no way to hand that
  interaction back once a gesture has taken it. The gesture is gone entirely —
  it had already had to be removed from Settings for breaking `NavigationLink`
  rows, which was the same fault wearing a different hat. Every screen with a
  field is a scrolling one, so `scrollDismissesKeyboard` covers it;
  `PackagePickerSheet` was missing it and now has it.
- **Search was a sheet, and playing a result had to dismiss it.** The player is
  a `fullScreenCover` owned by `RootView`, and presenting one while a sheet is
  up tears the sheet down — verified on the simulator against a local test
  playlist: the player opened over the sheet, and closing it landed on Home
  with the query gone. Search is now pushed onto the section's own navigation
  stack, so there is nothing to conflict with; verified the same way, closing
  the player returns to the results.
- **"Shows under All but not under its own kind."** `CatalogCache.search` spent
  one shared match budget across the kinds asked for, so a search across
  everything could spend it all on whichever kind owned the most recently
  written pages. It is a budget *per kind* now, which makes narrowing to one
  kind provably a superset of what "All" showed for it. It also filters on the
  item's own `kind` rather than the page's, because the grouping downstream
  keys on the item's.
- **Signing out asks first.** It forgets the playlist, clears the on-disk
  catalogue and takes favourites and watch history with it, none of which come
  back — too much for one tap on a row you might be scrolling past.
- **Dead artwork was retried forever.** Roughly a fifth of provider cover URLs
  never return an image, and `NovaRemoteImage.didFail` is `@State` — a recycled
  card is a new view, so every scroll-back re-issued two requests and a 700 ms
  pause for a URL that has never worked, holding a prefetch slot and competing
  with the catalogue. `NovaImageLoader` now keeps a bounded 10-minute negative
  cache, and the memory-cache hit returns without creating a task at all.
- **Home's first paint primes a round at a time.** It was twelve strictly
  serial provider calls on the reasoning that a panel allows one connection;
  the third pass already measured that reading as wrong (the limit is on
  concurrent *streams*, and `ProviderGate` enforces the real one and narrows
  itself when a panel says 512). Now the first round is one package from each
  kind at once — a live, a movies and a series rail before a fourth live one.

Verification boundary: 63 NovaKit tests pass (2 new on the per-kind search
budget and item-kind filtering); NovaPhone and NovaTV build clean; the search
push and its survival across playback were exercised on the iPhone Air
simulator against a local test playlist, with no presentation errors in the log.
**Not verified:** the double-tap paste menu and the sign-out dialog have not
been tapped — this Xcode has no Simulator.app, so taps cannot be scripted — and
nothing here has been run against a real panel.

**Eleventh pass — the sign-in screen (2026-09-25).** Rebuilt as one fixed
composition rather than a page you scroll.

- **The artwork was a quarter ellipse struck off the top-right corner with a
  gold rim riding the curve.** The rim drew a hard line across the screen and
  the clip boxed the image into a fraction of it, so it never dissolved into
  the ground the way it was meant to. It is now a full-bleed rectangle down the
  top 82% of the screen, bleeding off three sides so there is only one edge to
  hide, and a vertical mask takes it to *transparent* — not to a colour, which
  is what lets the gold and horizon blooms in `novaGround()` show through and
  the two read as one surface. `CornerArc` is gone.
- **It no longer scrolls.** The content is pinned to the height of the screen
  with the form centred in it, and `scrollBounceBehavior(.basedOnSize)` means a
  view that fits does not move at all. It stays a `ScrollView` for one reason:
  with the keyboard up the content no longer fits, and on a short phone the
  Connect button would otherwise be unreachable.
- **The login options are three tiles, not a segmented control** — an icon and
  a name each, with the gold selection sliding between them
  (`matchedGeometryEffect`). The activation code moved behind "I have an
  activation code": it is an alternative to email and password, not a third
  thing to fill in, and showing all three at once hid that.
- **A language toggle, at last reachable before signing in.** The app is
  Arabic-first and remembers the choice, but the only switch was in Settings —
  behind sign-in. Someone who could not read the form had no way to reach the
  control that fixes it. Because the root is re-keyed on the language, the
  form's contents had to move onto `NovaAppModel.ConnectDraft`; in `@State`
  they were thrown away by the re-key, so using the new switch would have wiped
  a half-typed form. Cleared on a successful connect.

Verification boundary: screenshotted on the iPhone Air simulator in both
Arabic (RTL) and English, `NovaPhone` and `NovaTV` build clean, 61 NovaKit
tests pass. **Not verified:** the keyboard case (simulator taps cannot be
scripted from here, and no sub-6" simulator is installed, which is the layout
most at risk), the method tiles and the language switch actually being tapped,
and a real sign-in.

**Tenth pass — search, paging latency, and two dead rows (2026-09-25).**
Three reported faults, each with a different cause.

- **Search took tens of seconds.** Personal-mode search asked the provider,
  and for Xtream "ask the provider" means `get_live_streams` with **no**
  `category_id` — the entire stream list, tens of thousands of objects and
  tens of megabytes, per kind. Searching everything therefore downloaded the
  whole catalogue three times over. It is the one request the section screens
  go out of their way never to make, and it also evicted the paging LRU on its
  way out. A query is now answered locally first: in-memory `pages`, published
  immediately so results appear while the customer is still typing, then the
  warmed on-disk cache (bounded: only the kinds asked for, at most 1,200 page
  files, stops at 240 matches, cancelled when the next keystroke lands), and
  only if *nothing* local matched does it fall back to the provider — which is
  what a search in the first minute of a fresh install still needs. Extending a
  query refines the previous result set instead of re-walking the cache.
  Managed mode is untouched: the backend has a real server-side search.
- **Items at the bottom of a section were slow to fill.** Two causes. The
  120 ms page debounce ran *before* the disk-cache lookup, so every warmed rail
  held its skeleton for an extra 120 ms — the debounce exists to stop a fast
  scroll fanning out *provider* requests and a file read is not one; the cache
  is consulted first now. And a rail only asked for its page when it was built,
  which in a `LazyVStack` is the moment it comes into view, so the reader
  arrived and *then* waited. `CatalogStore.prefetchFirstPages` primes the two
  packages below the one on screen and moves them up the warm-up queue behind
  it. Note `cancelPage` has no callers, so the debounce was never coalescing
  anything for a single key — `loadPage` already guards on `.loading`.
- **Favourites and Recently watched in Settings did nothing.** Also two causes
  that presented as one. The root view carried
  `.simultaneousGesture(TapGesture())` for tap-to-dismiss-keyboard (added in
  `79dd6d4`), and a gesture recogniser above a UIKit-backed `List` wins the
  arbitration against the row's own selection tap — so the two `NavigationLink`s
  did nothing while the plain `Button` in the same list kept working, which is
  what made it look like a navigation bug. The gesture is now applied per
  screen and Settings, which has no keyboard, does not get it. Separately,
  favourites persisted **ids only** and resolved them against the catalogue in
  memory, so on a cold launch the destination was an empty screen and the Home
  rail was missing; the item is now stored beside the id, the way watch history
  already did it. `ItemListView` also resolves its own items — a
  `NavigationLink` builds its destination with the row, so the old spelling
  decoded the watch history out of `UserDefaults` on every render of Settings.

Verification boundary: `NovaKit` 61 tests pass (9 new, covering the on-disk
search's scope/limit/miss behaviour and favourite persistence across a cold
read); `NovaPhone` builds for the iOS 26 simulator and `NovaTV` for tvOS, both
clean; the app installs and launches. **Not verified on a device with a real
provider** — this machine's simulator has no saved session, so the Settings
rows, the search latency and the rail look-ahead have not been exercised
against a live panel. The favourites migration is additive (`nova-favorites`
still records membership), so a favourite saved by an older build still counts
but only reappears once its package is loaded.

**Playback and artwork pass (2026-09-20).** Engineering notes for these areas
now live in `apps/apple/AGENT-NOTES.md`; the measurements are there in full.

- *Some live channels never played.* `preferredForAvailableEngines()` rewrites
  every live `.ts` to `.m3u8` so PiP works. Probing 40 live channels on the
  panel: 29 serve both, **4 serve `.ts` but hang on `.m3u8`**, 3 the reverse,
  4 are dead either way. A hang raises no error, so the existing error-driven
  fallback chain never fired — the channel just sat there. Added
  `PlaybackController.liveOpenDeadline` (6 s), armed only for live and only
  while another variant is untried, cancelled on the first frame.
- *Cards showing a letter.* Mostly the provider's data: 9% of live items carry
  no cover URL and only ~80% of the URLs present return an image (dead hosts,
  hotlink protection, HTML error pages). Two causes were ours. `safeMediaURL`
  dropped 248 live covers that merely needed percent-encoding — **59 of 60
  sampled return a real image once repaired**. And `NovaImageLoader` treated a
  403/429 as success, feeding the HTML body to the decoder and, under
  `.returnCacheDataElseLoad`, serving it from disk forever after; it now checks
  the status, evicts non-2xx, and retries once on 429/5xx.
- A User-Agent fix was tried and **rejected on measurement**: Wikimedia 403s a
  request with no UA, but URLSession's default CFNetwork UA is accepted and a
  browser UA tested worse. Recorded so it is not re-attempted.

Verification boundary: the probes above ran against the live panel from this
machine; the app-side effect of the URL repair is verified by unit test and by
probing the repaired URLs, not by counting covers on a device. The 6 s deadline
is not yet confirmed against one of the four hanging channels on hardware.

**Player pass (2026-09-20).** Five defects in the playback chrome, all found
on the iPhone 17 simulator driven by `-debug_play_first`:

- *Spinner stuck over playing video.* VLCKit keeps emitting `esAdded` as it
  discovers elementary streams **after** the picture is up. The previous pass
  raised the loader on that state, and nothing cleared it. `esAdded` now only
  buffers when `!isPlaying`, and `PlaybackController` treats any `.position`
  event as proof frames are arriving — clearing `isBuffering` and leaving
  `.loading`. Three regression tests cover it, including the case the loader
  was added for (a genuine stall before the first frame still shows it).
- *Scrubber pinned full next to "0:00".* An unknown length was clamped to
  `max(duration, 1)`, collapsing the slider range to `0...1`, so any real
  position pinned the thumb to the end. Unknown length now renders a flat rule
  and `--:--` (or `LIVE`), and the VLC engine publishes the length when it
  resolves rather than only at `.playing` time.
- *Audio could be disabled but not restored.* The picker was a
  `confirmationDialog` over whatever the engine listed, which on VLCKit
  includes a "Disable" row; it dismissed on first tap and never showed the
  current selection. Replaced with `TrackPickerSheet`, which marks the active
  track, stays open, and does not offer to disable audio at all — muting
  belongs to the volume control. The tvOS `cycleAudio` skips the same row.
- *Startup latency.* `network-caching` was carrying ExoPlayer's 15 s
  `minBufferSeconds`, but VLC's is time-to-first-frame, not playback-ahead.
  Now 2 s live / 3 s file. Measured first frame at roughly 4–5 s from launch,
  including session restore and catalog load.
- *Losing your place on closing the player.* The mini player was a conditional
  `tabViewBottomAccessory`; switching it on changed the `TabView`'s identity
  and rebuilt the tab subtree. It is now a conditional `.overlay`, which leaves
  the hierarchy alone.

Verification boundary: simulator only, and the debug flag resolves to a
different catalogue item per run, so "some items never play" is still
unreproduced — every stream sampled plays at source. Not verified on the
user's device, on tvOS hardware, or against a hardware decoder refusal.

**What works, and how it was verified.**

- P0–P2 complete. Both targets build against the iOS 27 / tvOS 27 SDKs with
  Xcode 27 and launch navy + gold in bundled Cairo, right-to-left by default.
- 48 offline contract tests pass (`cd apps/apple/NovaKit && swift test`). They
  mirror the sixteen Kotlin cases in §10 of the plan case for case, including
  the shared device-identity fixture `7A:91:BD:DD:7C:EB` /
  `CS-2705-7720-440B-ABF7` that `DeviceIdentityProviderTest.kt` and the API test
  also assert.
- The Swift `BackendAPIClient` round-trips against hosted staging: device
  bootstrap returns an identity, is idempotent per installation id, and an
  invalid session token comes back as a status the UI branches on.
- The personal-playlist path was exercised against a real 2.4 MB public
  playlist: 11,000 entries streamed and parsed in ~1.2 s into 182 groups,
  bounded to a 450-item first window with the rest paged on demand.
- HLS playback was verified on the iOS simulator through the AVPlayer engine.
- The phone app was driven end to end against a live Xtream panel: sign-in,
  575 live / 156 vod / 125 series categories, per-package rails, populated hero
  and Home rails, correct `packageDisplayName` and card badges, in Arabic RTL.

**Live TV now plays, and the library opens from cache.** Second pass against
the same panel:

- **Live playback works without VLCKit.** Panels advertise their output formats
  (`allowed_output_formats: ["m3u8", "ts"]`), and AVPlayer reads the HLS
  variant natively. `PlaybackRequest.preferredForAvailableEngines()` rewrites a
  live `.ts` URL to `.m3u8` whenever VLCKit is absent, and flips back
  automatically once it is linked. Verified: a real channel decoding 1080p
  H.264 on the simulator. A panel that offers only `.ts` still needs VLCKit,
  and VideoLAN remains unreachable from this machine.
- **Playback must own the provider connection.** With `max_connections: 1`, the
  background catalog prefetch took the only slot and the panel answered the
  player's *segment* requests with 403 — which AVPlayer shows as a stall on a
  black screen, not an error. `CatalogStore.setPrefetchSuspended(_:)` pauses
  prime and page loads while the player is open and replays deferred loads
  afterwards. This was the entire difference between a black player and live TV.
- **On-device cache.** `CatalogCache` (the Room/`StreamingReplace` counterpart)
  keeps the catalog and its pages on disk: one small file per category page
  rather than a whole-catalog blob, oldest-first eviction past 80 files, keyed
  by a SHA-256 fingerprint of the provider rather than its credentials, cleared
  on sign-out. A cold start went from roughly 30 seconds of waiting to the full
  library on screen in about 3.
- **Layout direction was frozen at launch.** `.environment(\.layoutDirection,)`
  was read inside the **Scene** body, which does not re-evaluate when an
  `@Observable` changes — so the first switch to English kept an RTL layout
  until relaunch. Moved onto a View in both apps.
- **Full-bleed heroes.** Home and the Live/Movies/Series sections now start
  their artwork at the top of the screen with the header floating over it, the
  `position: absolute` header from `crystal_stream_mobile.css`. The section
  heroes use the Android `section-heroes/*.png` artwork, downsampled to @2x/@3x.
- **The tvOS app now runs.** A tvOS 27 simulator runtime became available, and
  the TV app was exercised against the real panel: sidebar collapse, gold focus
  ring and hero-follows-focus all behave. It needed one fix — `defaultFocus`
  resolves before the catalog arrives, so focus is moved to the first card by
  item id once the rails exist, otherwise the sidebar keeps focus and stays
  expanded over the hero. Remaining tvOS work: hero artwork scaling, the hero
  title clipping behind the first rail, and minor card baseline misalignment.

Note for future sessions: with both an iPhone and an Apple TV simulator booted,
`xcrun simctl ... booted` is ambiguous and silently targets one of them. Two
rounds of "the player is black" were screenshots of the wrong device. Use
explicit UDIDs.

**Deployment target lowered to iOS / tvOS 17.0** (was 26.0), so the apps install
on iPhone XS / XR (2018) and later; the Android clients sit at `minSdk = 26`
(Android 8, 2017) for comparison. 17.0 is a hard floor: the state layer is built
on the Observation framework, which does not back-deploy. Liquid Glass, the
value-based `Tab` API, the tab-bar mini player and the scroll edge effects are
all gated with `#available`, with equivalent fallbacks, so a modern device is
unchanged and an older one gets a plainer but complete app. The fallback path is
compile-verified only — no runtime older than iOS 27 is installed on this
machine, so it must be exercised on a real pre-26 device before shipping.

**Ninth pass — section state, and restrained playback nudges.**

- **"Items at the bottom disappear when switching screens."** Nothing was
  unloading: `SectionView` kept the chosen package and the scroll position in
  `@State`, and a tab switch recreates the view, so returning to Live landed
  back at the top of the default package order. Everything scrolled to was
  simply out of view again. Both now live on the app model
  (`NovaAppModel.SectionState`) and the list scrolls back to the rail that was
  on screen — the `rememberScroll()` behaviour the web app has and this port
  never had.
- **The start watchdogs were too eager.** The VLCKit one retried `play()` every
  500 ms up to twelve times, which disrupts a stream that is simply slow to
  open rather than one whose first `play()` was dropped. It now waits, tries
  twice, and only when no time has elapsed at all. The AVPlayer nudge likewise
  fires only on `.paused`, never on `waitingToPlayAtSpecifiedRate`, where
  AVPlayer is already handling it.
- The series hero now dissolves into the page like every other hero.

On Picture in Picture working "on some lives only": PiP needs an
`AVPlayerLayer`, so it exists for channels served over HLS and not for ones the
panel only offers as `.ts`, which go to VLCKit. That is a platform limit rather
than a bug — the control is hidden rather than shown dead — but it does mean
coverage depends on what each channel offers.

**Eighth pass — start-up reliability, and an empty capsule.**

- **The empty glass capsule above the tab bar** was mine: to stop the player
  being torn down I had made `tabViewBottomAccessory` unconditional, and iOS
  reserves its space even with no content. Reverted to applying it only while
  something is playing — safe now, because playback is stopped by the cover's
  `onDismiss` rather than by `PlayerView.onDisappear`, so a rebuild re-presents
  instead of killing the session. Verified the player still survives.
- **VLCKit got the same start watchdog as AVPlayer.** `play()` arrives before
  the media is open, and a dropped first call had nothing retrying it — the
  viewer saw a first frame or black until they hit pause and play, which is
  just a second `play()`.

On "almost all items aren't playable": every stream sampled straight from the
panel plays — six live channels and five VOD titles, probed sequentially, all
returning video. In the app, items played on repeated runs and one traced item
reported ready with a 99-minute duration. The index-based debug flag resolves to
a different item on each run (page order varies), so the two black screens seen
earlier were probably different, still-loading titles rather than a systematic
failure. Unreproduced, and the play-before-ready fix above is the most likely
cause of what was reported. Note the simulator decodes HEVC poorly and several
of this provider's UHD channels are HEVC — worth keeping in mind when a channel
fails there but not on device.

**Seventh pass — the player, properly traced.**

Instrumented the lifecycle rather than reasoning about it, which settled three
things at once:

- **The app was not frozen — it was unreachable.** `PlayerSurfaceView` had
  `isUserInteractionEnabled` at its default of true, and VLCKit adds its render
  subviews to the drawable. Those sat above the SwiftUI tap gesture, so once the
  chrome auto-hid after four seconds nothing could be tapped and the only way
  out was force-quitting. The surface is a render target and now takes no
  touches (including anything VLCKit adds later), and a swipe down always
  leaves.
- **The player closed itself a moment after opening.** Starting playback flipped
  `NowPlayingAccessoryModifier` from "no accessory" to "accessory", which
  changes the TabView's identity and rebuilt the subtree the player's
  `fullScreenCover` hangs off. `PlayerView.onDisappear` then tore playback down.
  The modifier is now always applied with conditional *content*, and playback is
  stopped from the cover's `onDismiss`, which only fires on a real dismissal.
- **My own debug flag caused two false reports.** `-debug_play_first` was nested
  inside the `-debug_m3u_url` handler, so runs that restored a saved session
  never played anything — and the resulting screenshots of Home were twice
  reported as "the player closes itself". Decoupled.

Also:

- **Live did not start until pause then play.** `play()` is called as soon as an
  item is handed over, which is before it is ready; AVPlayer ignores that and
  nothing retried. The engine now remembers the intent and plays when the item
  reports ready, and again after a stall clears.
  `automaticallyWaitsToMinimizeStalling` is left on for live too.
- **Live prefers HLS.** `.ts` means VLCKit, which renders into a plain view with
  no `AVPlayerLayer` — ruling out Picture in Picture and AirPlay and costing
  battery. Where a panel offers `m3u8`, AVPlayer is the better citizen on iOS,
  so live asks for it; a TS-only panel is unaffected and a failed HLS attempt
  still falls back to VLCKit. This is why PiP never appeared and why audio kept
  playing in the background with no PiP window.

**Sixth pass — the player froze the app.**

Three compounding faults, all on the same path:

1. **The video surface re-attached on every render.** `updateUIView` runs
   whenever SwiftUI re-evaluates, and the player re-evaluated on every position
   tick — several times a second. Each pass reassigned
   `vlcEngine.mediaPlayer.drawable`, tearing down and rebuilding VLCKit's video
   output continuously. `PlayerSurfaceView.attach` is now idempotent: it only
   touches the wiring when the engine itself changes.
2. **The spinner never cleared.** VLCKit reports `.buffering` continuously while
   a live stream fills, not only while stalled, so the overlay sat on top of
   playing video. The engine now only reports buffering when nothing is
   actually playing, and `PlaybackController` clears it on any position tick —
   frames advancing means it cannot still be buffering.
3. **Position updates flooded the main actor.** Every `mediaPlayerTimeChanged`
   (~4/second) hopped to the main actor and mutated observable state. Positions
   are now published only when the whole second changes, which is all the UI
   shows.

Also in this pass:

- **Picture in Picture** (`NovaPhone/PictureInPicture.swift`). It is built on
  `AVPictureInPictureController`, which needs an `AVPlayerLayer`, so it works
  for HLS and MP4 through AVPlayer and is impossible for a VLC-backed MPEG-TS
  channel — the control is hidden rather than shown dead when the active engine
  is VLC. The `picture-in-picture` background mode is already declared.
- **Heroes dissolve into the ground.** They painted a gradient *to* `Nova.ink`
  over themselves, which only matches where the ground is flat ink; everywhere
  the violet bloom showed, the hero ended on a visible horizontal seam.
  `novaHeroFade()` masks them to transparent instead, so the real background
  shows through and there is no edge.

Still open: the player closes itself after roughly 30–40 seconds and returns to
Home. Seen repeatedly while verifying this pass, not yet diagnosed.

**Fifth pass — rails were re-paging on every appearance.**

`loadPage` guarded only `hasMore` and "not already loading", so every time a
rail scrolled back into view, a tab was revisited or a package sheet was
dismissed, it fetched the **next** page of that category — pulling whole
categories off the panel to append items a twenty-item rail never shows. Added
`CatalogStore.loadFirstPageIfNeeded`, which does nothing once a category has
items; paging beyond page one belongs to the grid behind "See all". This is the
main reason moving around the app kept costing requests.

Also:

- **A debug hook was on a customer path.** `-debug_packages` was checked inside
  the section's `.task`, which runs whenever the selected package changes —
  reported as "choosing Live/Movies/Series opens the catalogue by itself".
  Removed; testing hooks must not sit on a path a customer walks.
- `NovaImageLoader.prefetch` warms covers for the first twelve items of a rail
  as soon as its page lands, skipping anything already cached or in flight, so a
  rail is not decoding artwork under the user's thumb.
- The package catalogue's scroll restore moved from `onAppear` to a `task` with
  a one-hop delay: the rows are in a `LazyVStack` and did not exist yet when the
  sheet appeared, so the scroll target was silently dropped.

**Fourth pass — nothing was ever persisted.**

Every Keychain write had been failing with **OSStatus −34018,
`errSecMissingEntitlement`**, and `try?` swallowed it, so the app discarded the
playlist and every token on each launch and asked for credentials again. The app
had no entitlements file at all, so the Security framework had no keychain
access group to write into. Found by instrumenting `Keychain.set` rather than
reasoning about it; the restore path itself was correct all along.

Two changes:

- `NovaPhone.entitlements` / `NovaTV.entitlements` declare
  `keychain-access-groups`, wired through `CODE_SIGN_ENTITLEMENTS`.
- `KeychainFileFallback` handles the case where the Keychain is genuinely
  unavailable (an unsigned simulator build resolves `$(AppIdentifierPrefix)` to
  nothing, so the entitlement is empty). It keeps the session inside the app
  container with `.completeUntilFirstUserAuthentication`, matching
  `kSecAttrAccessibleAfterFirstUnlock`. **It is a fallback, not the primary
  path** — weaker than the Keychain, and it does not survive a reinstall — and
  the Keychain is always attempted first. Verified: relaunching with no debug
  flag now restores the library instead of showing the login form.

Also in this pass:

- Artwork seeds from the memory cache **synchronously in `init`**, so a card
  recycled back into view is already drawn rather than flashing a placeholder
  and fading in — which is what "items unload at the bottom" was. The memory
  cache also grew to 1,500 entries / 192 MB, since a section recycles well over
  a thousand cards.
- The package catalogue is a numbered list with a `ScrollViewReader` that
  returns to the package you last opened; browsing past the first screenful of
  575 was impossible when it reset to the top.
- The family line is hidden when it merely repeats the start of the package
  name, which it does for most providers.

**Third pass — the loading limit was self-inflicted.**

`user_info.max_connections` is commonly 1, and `ProviderGate` was serialising
every provider request on that basis. Measured against the live panel, that
reading is wrong: four concurrent `player_api.php` calls all returned 200 and
finished in **0.8 s against 1.7 s serially**, with 6–19 KB responses. The limit
applies to concurrent *streams*, not to the API. Serialising it is what made the
fourth and fifth package rail on a screen take many seconds to fill. The gate now
starts at four and narrows to one for the rest of the session only if a panel
actually answers with a connection-limit status (512) — measured, not assumed.
The disappear-cancellation added in the previous pass was removed with it, since
it was discarding in-flight pages on a tab switch and restarting from a skeleton.

Also in this pass:

- **Series reported "0 ready" and looked broken.** A series deliberately carries
  no `streamUrl` — its episodes do — and the index card counted only items with
  one. Verified the client itself was fine by testing it against the panel
  first: 62 episodes, `.mkv` stream URLs, which is also a reminder that series
  playback needs VLCKit.
- **Live covers were cropped.** Channel logos are square with their own padding,
  so filling a 16:9 card cut the channel name off. They now fit inside the card
  over the tint; posters still fill.
- **Choosing a package no longer replaces the screen.** It rotates the rail list
  so the chosen package leads and the ones after it follow in provider order.
  The full item list stays one tap away behind "See all".
- **Changing the language dropped you back on Home**, because the root is
  re-keyed on the language to fix the mirrored layout and that discards
  `@State`. The selected tab moved onto the app model so it survives.
- The index card and the selected rail gained a gold cinematic edge, and the
  package catalogue became a numbered list with family and counts rather than
  a tile grid.

**Second performance and UI pass (phone).**

- **The freezing was quadratic layout, not networking.** Three places recomputed
  `CatalogPresentation.cardShape(for:)` — an O(n) scan of the whole rail — once
  per card drawn: `HomeRail.cardShape` as a computed property, `CatalogGrid`, and
  `CategoryRail`. A 300-item rail therefore did ~90,000 comparisons per render.
  The shape is now computed once per rail and passed down, and `heroPool()` is
  memoised alongside `allItems` and `homeRails()`.
- **Endless spinners on lower packages.** Rails showed a lone spinner in a tall
  empty gap, and a dozen of them queued behind the panel's single connection, so
  the rail on screen waited behind ones scrolled past. Rails now draw skeleton
  cards that hold the real layout, and cancel their page request on disappear
  (`CatalogStore.cancelPage`) so the visible rail reaches the front.
- **"See all" rendered as one column.** `CatalogGrid` used
  `GridItem(.adaptive(minimum:))` at the channel-card width (208 pt), which
  collapses to a single column on a 390 pt phone. It now asks for a fixed column
  count — 2 for channels, 3 for posters — and the cards fill their column.
- Heroes enlarged (Home 440 pt, sections 300 pt), a masked grid pattern added to
  the ground for the futuristic look, and the package catalogue rebuilt as a
  searchable, sortable tile grid instead of a plain list.

**Xcode could not open the VLCKit packages** — "Cannot open X as a Swift Package
Dependency because it is already open as a Folder". XcodeGen emits a folder
reference beside every local package, so packages nested under a shared parent
(`VLCKitBinary/MobileVLCKit`) ended up inside their parent's folder reference.
They are now top-level siblings (`MobileVLCKitBinary/`, `TVVLCKitBinary/`), the
same shape as NovaKit and NovaDesign, which is why those always worked. Two
earlier guesses at this — a stale `.swiftpm` directory, then the platform split —
were wrong; the split is still correct and kept, but it was not the cause.

**Performance and UI pass (phone).**

- **The lag had two causes, both fixed.** `CatalogPresentation` built a fresh
  `Regex` for the Sports/Kids keyword match **per catalog item**, and
  `rawCategoryName` linearly scanned all 575 provider categories **per item** —
  inside `homeRails()`, which a SwiftUI body calls on every render. Keyword
  matching is now plain substring tests against static arrays, category lookup
  is an O(1) index built when the catalog is applied, sports and kids are
  derived in one pass, and both `allItems` and `homeRails()` are memoised behind
  a content-version counter.
- **Artwork had no cache.** `AsyncImage` keeps nothing between appearances and
  decodes at full size, so scrolling a rail back re-downloaded and re-decoded
  1000 px posters into 124 pt cards. Added `NovaImageLoader`: an `NSCache` of
  decoded images keyed by URL *and* target size, a 256 MB on-disk `URLCache`, and
  downsampling via `CGImageSourceCreateThumbnailAtIndex`. Each call site passes
  the size it actually draws at.
- **Cached pages came back under the wrong key.** `CatalogCache` stored a bare
  `[CatalogItem]` and recovered the category from `items.first?.categoryId` when
  restoring — which does not round-trip, so a rail could show another category's
  items and count (an 18-item package reported 300). Pages now carry their own
  `kind`, `categoryId` and provider `total`.
- **Language switching rendered the UI mirrored** — glyphs reversed, not merely
  right-aligned — until relaunch. Changing `layoutDirection` on a hierarchy that
  is already on screen leaves UIKit-backed content (the Settings `List`) with a
  stale flip. The root view is now re-keyed on the language, which rebuilds the
  tree the way relaunching did by hand.
- **Header, heroes and the section index.** The floating header was ~90 pt of
  full-width glass sitting on the content; it is now a compact wordmark pill
  plus circular actions. Live/Movies/Series gained the "LIVE TV INDEX" card from
  the +Nova design — package/loaded/ready counts, a search field over the loaded
  library, and one gold button into the full package list. Series detail was
  rebuilt with a hero, a real season selector and episode rows carrying artwork,
  synopsis, duration and a resume bar.
- The app ground is now a deep vertical fall with gold, violet and signal blooms
  rather than flat navy — gradients only, no blur or offscreen pass, because it
  sits behind every scrolling screen.

Not verified here: the in-app language toggle and "See all → grid" both need a
tap, and `simctl` cannot drive one. Both are wired and build; confirm on device.

**Four defects found and fixed while testing against a real panel.**

1. **App Transport Security blocked every provider call.**
   `NSAllowsArbitraryLoadsForMedia` covers AVFoundation media only, so the
   `URLSession` call to `player_api.php` failed with `NSURLErrorDomain -1022`.
   Worse, that key *suppresses* `NSAllowsArbitraryLoads` on iOS 10+, so setting
   both looked right and did nothing. The Info.plists now declare
   `NSAllowsArbitraryLoads` alone, matching the Android clients, which ship
   `usesCleartextTraffic=true` in the release manifest and construct
   `PersonalIptvClient(allowCleartext = true)` at `MainActivity.kt:184`. The
   +Nova API and Supabase stay HTTPS-only through `EndpointPolicy`.
2. **A failed connect said nothing.** The connect screen reappeared with no
   message because it only rendered `statusMessage`, never the `.failed` state.
   It now shows the reason.
3. **Concurrent provider requests tripped the panel.** Panels report
   `max_connections` (this one: 1) and answer a concurrent call with HTTP 512
   and an empty body. A Swift `actor` does not prevent this — actors are
   reentrant, so a call suspended on `await` lets the next one through. Added
   `ProviderGate`, which holds the slot across the suspension.
4. **An Xtream Home was empty on arrival.** Connecting returns the category
   index only. Added a bounded sequential `primeHome()` (first two categories
   per kind) and made each section render a rail per package that pages itself —
   the `renderSection` behaviour in `js/render.js`. Without the per-package
   rails, the section screen asked the panel for an entire kind with no
   `category_id`, which pulls every stream it has to fill one screen.

Note that HTTP 512 is ambiguous: a panel returns it both for a credential it
will not accept and for one connection too many. It therefore does **not**
invalidate a saved playlist, and the user-facing message names both causes.

**Unresolved risk.**

1. **VLCKit is linked — P3 is closed.** VLCKit 3.7.3 (MobileVLCKit for iOS,
   TVVLCKit for tvOS) is vendored as local SPM binary targets and a real live
   MPEG-TS channel was verified decoding on the simulator. `download.videolan.org`
   is still unreachable from this machine, so the official remote SPM package
   cannot be used — a remote `binaryTarget` that cannot be fetched fails package
   resolution and breaks the whole build. The same official artifacts come from
   `artifacts.videolan.org` via `apps/apple/Scripts/fetch-vlckit.sh`, which also
   strips the armv7/armv7s/i386 slices the iOS 17 floor can never run: the
   Release `.app` is 43 MB rather than 102 MB. The frameworks (~1.5 GB) are not
   in git. **VLCKit is LGPL-2.1-or-later and dynamically linked; its COPYING.txt
   must appear in the app's acknowledgements before shipping.**

   The xcframeworks are vendored as **one SPM package per platform**
   (`VLCKitBinary/MobileVLCKit`, `VLCKitBinary/TVVLCKit`). A single package
   holding both resolved fine from the command line but failed to load in Xcode
   for a physical-device destination — the tvOS binary target has no iOS slice,
   so the graph was rejected and both products vanished, surfacing as
   "Couldn't load project VLCKitBinary" / "Missing package product". The
   `.swiftpm/xcode` directory Xcode leaves behind in that state is a symptom,
   not the cause; deleting it alone does not fix anything.
2. **tvOS has had one pass, not a finished one.** It now runs against real data
   and its focus language is correct, but the hero artwork scaling, the hero
   title clipping behind the first rail, and card baseline alignment still need
   work. The BACK ladder has not been exercised with a remote.
3. Series detail and short EPG are still covered by unit tests only — the live
   panel was exercised for auth, categories, paging and stream URLs, but not for
   those two calls.
4. P6 is not started: no background refresh, heartbeat loop, viewing-progress
   reporting or local notifications yet.

**Bug found in the Android client while porting.** `PersonalIptvClient.kt`
splits an `#EXTINF` line on the first comma anywhere
(`parseExtInf`, `line.indexOf(',')`). Real playlists carry a
`http-user-agent="… (KHTML, like Gecko) …"` attribute whose value contains a
comma, so the channel name becomes a fragment of the user-agent string — it is
visible on screen. The Swift port splits on the first comma outside quotes and
has regression tests for it. **The Android client still has the original
behaviour and should get the same fix.**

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
## 2026-09-28 — Android personal-provider catalogue verification

- Reproduced personal-provider login in the Android 15 `NPlayer_Android15` emulator with the supplied Eagle M3U subscription. The app authenticated and rendered the home and catalogue screens.
- Provider/API and device logs agreed on the complete package indexes: 574 Live, 156 Movie, and 125 Series packages. +Nova retains every package index and loads package contents in 300-item pages instead of downloading the full 52,000+ item library at login.
- The separate TGR Xtream host returned HTTP 523 for authentication and every catalogue endpoint from this PC; this failure occurs before credential validation and is a provider/origin routing failure.
- Changed initial Xtream package loading from three concurrent requests to one-at-a-time for single-connection subscriptions.
- Corrected direct M3U `/series/` entries so they remain in the Series catalogue instead of Movies.
- Catalogue KPI cards now show an em dash when the provider does not publish totals for every package; the previous fallback incorrectly labelled the currently cached count as the provider's complete total.
- Verification: `:core:network:testDebugUnitTest` and `:app:assembleDebug` passed; the corrected APK was installed and exercised on Android 15.
## 2026-09-28 — First +Nova login preparation UX

- Production logs confirmed the first managed login succeeded immediately, then returned catalogue-preparing `202` responses for about ten seconds before the first `200`. This is expected for a newly assigned subscription.
- Android now keeps a visible Arabic/English loading card and spinner on the login screen for sign-in, session connection, and first catalogue preparation. The sign-in button stays disabled so users do not need to submit twice.
- A transient network timeout after successful account authentication now preserves the signed-in session and retries managed-session creation automatically instead of presenting a terminal login failure.
## 2026-09-28 — Android Settings account identity

- The mobile Settings profile card now shows the authenticated +Nova account email for managed-account sessions.
- Remembered emails are stored inside the existing AES-GCM encrypted auth-session payload. Existing signed-in installations can derive the email from the authenticated JWT, so the field works without forcing a new login.
- Personal Xtream/M3U sessions keep the account-email row hidden.

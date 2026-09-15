# +Nova — agent notes

Read `PROGRESS.md` first (handoff rules, hosted staging, verification boundary).
This file only covers the things that are easy to break when touching the
Android phone or TV app UI.

## Branches

- `main` — the shipped design (single-file `crystal_stream_mobile.html`),
  committed and pushed. Do not modify it for redesign work.
- `new-android-design` (pushed to origin; was `new-mobile-design`, before that
  `redesign/nova-frontend`; the TV redesign from `new-android-tv-design` is
  merged in here too). Holds the redesigned phone frontend + native player
  chrome, and the redesigned Compose TV app. Not merged into `main`; the old
  mobile front is `main` (tagged `mobile-design-v1`).

## Phone app frontend (`apps/android/app/src/main/assets/`)

| File | Role | Safe to restyle? |
|---|---|---|
| `crystal_stream_mobile.html` | markup + inline SVG icon sprite | yes — but keep every `id`, `data-section`, `data-goto`, `data-tab`, `data-panel`, `data-lang`, `data-open-packages`, `data-pk-sort` |
| `crystal_stream_mobile.css` | the whole visual system (tokens at the top) | yes, presentation only |
| `js/i18n.js` | AR/EN swap via `data-ar`/`data-en` (+ `data-ar-ph`/`data-en-ph` for placeholders) | logic — leave |
| `js/bridge.js` | **the only file** that calls `CrystalPlayer.*` or defines `window.on*` callbacks | **do not touch** — native contract |
| `js/render.js` | builds cards, rails, index stats, package list, episodes, navigation | markup strings are fair game; keep the `Bridge.*` calls and `filters[section]` semantics |
| `js/notify.js` | in-app notifications derived on-device (new titles via `rails.latest`, resume reminders, session, playlist errors); localStorage-backed | logic — extend via `Notify.push` |
| `js/app.js` | boot + event wiring | keep listener names |

Design tokens (CSS `:root`): navy ground `--ink #0B1526`, panels `--panel /
--panel-2`, gold `--gold #F2C14E` (+ `--gold-hi`, `--gold-deep`, `--gold-ink`
for text on gold), `--alert` red reserved for LIVE. One typeface: Cairo.

Layout facts that renderers rely on:

- `#app-body` is the single scroll container (infinite scroll listens on it).
  The header is `position:absolute` over it; sections without a hero use
  `.section-plain` for the top padding, sections with a hero start at 0.
- Card corners are physical, not logical: quality badge top-left, heart
  top-right, LIVE pill bottom-left, year bottom-right (matches the original
  +Nova design in both AR and EN).
- Forward arrows/chevrons use `.icon-flip-ltr` (asset points left = forward in
  RTL); back arrows use `.icon-flip-rtl`.
- Package names come through `packageDisplayName()` (strips the provider's
  `"12 - "` prefix and `|` separators) everywhere they are shown.
- Home rails are generated in `renderHome()` from the catalog (rails + title/category keyword matching for Sports/Kids/4K); `buildRail()` owns the markup. Every "See all" opens the browse screen (`data-section="browse"`, `openBrowse()`), which pages provider categories through `Bridge.loadCatalogPage`.
- A rail/grid uses one card shape: all-live lists get the landscape channel card, mixed lists get poster cards (live items as `.card-poster-live`).
- "Last watched" is a local watch history (`nova-watch-history` in localStorage) written by `playItem()` / `playEpisode()` in render.js — route every play through those, never `Bridge.play` directly from UI code.
- `goSection()` restores a remembered scroll position (`rememberScroll()` is called by `openBrowse`/`openPackages`); the package list re-reveals the selected row.
- Grids need `grid-auto-rows:max-content`: a grid inside the scrolling flex panel otherwise divides its height across rows (this was the clipped header-search bug).
- The package list screen (`data-section="packages"`) is a different view over
  `Bridge.state.catalog.categories`; picking a row sets the same
  `filters[section]` the chip bar uses, then `goSection(section)`.

Review in a browser without building the APK:
`node apps/android/tools/web-preview/server.js` → http://localhost:8765/mock/phone.html
(fake `CrystalPlayer` + fake catalog; see that folder's README). Headless screenshots/measurements without the Chrome extension: `node apps/android/tools/web-preview/cdp.js <url> out.png [js-expr]`.

## Native player chrome (`MainActivity.kt`)

There is no XML controller. The chrome is built in `onCreate` (from
`// Native player chrome.` down to `playerView.setOnClickListener`) plus three
builders: `createPlayerActionButton`, `createPlayerTransportButton`,
`createPlayerSkipButton`. Playback logic only ever touches the `lateinit`
fields, so a visual rebuild must keep these names **and types**:

`playerView: PlayerView`, `playerChrome: FrameLayout`, `playerCloseButton: Button`,
`playerTitleView/ playerGuideView/ playerStatusView/ playerTimeView/ playerLiveBadge: TextView`,
`playerFavoriteButton/ playerAudioButton/ playerSubtitleButton/ playerAspectButton/
playerRotateButton/ playerRetryButton: Button`, `playerErrorRow: LinearLayout`,
`playerPlayPauseButton/ playerPreviousButton/ playerNextButton: ImageButton`,
`playerRewindWrap/ playerForwardWrap: FrameLayout`, `playerSeekBar: SeekBar` (max 1000).

Also keep: favorite icon set via top compound drawable
(`ic_player_favorite[_border]`), play/pause via `setImageResource(ic_player_play|pause)`,
`updateLiveModeGating()` visibility contract, every `R.color.nova_*` and
`R.dimen.player_*` name, and `crystal_player_view.xml` rooted at `PlayerView`
with `use_controller="false"` / `surface_type="texture_view"`.

Staying connected (phone): a direct Xtream/M3U playlist is persisted in
`SecureAuthSessionStore.saveProvider` once it loads and `last-session-mode`
records whether a playlist or the +Nova account was used last; `onPageFinished`
restores that one with `loadPersonalPlaylist(saved, restore = true)` (cached
library first, quiet bounded retries when nothing is cached) and native sends
`setAuthenticationState('restoring')` so `app.js` holds the splash instead of
flashing the login form. The playlist is forgotten only by Sign out or a
`ProviderCredentialInactiveException` / HTTP 401/403 from the provider.

Compile check without keys:
`./gradlew :app:compileDebugKotlin --offline -q -PCRYSTAL_SUPABASE_URL=https://placeholder.supabase.co -PCRYSTAL_SUPABASE_PUBLISHABLE_KEY=placeholder`
(`JAVA_HOME` = Android Studio's `jbr`). A real APK needs the values in
`docs/staging-deployment.md` §7.

## TV app (`apps/android/tv/src/main/java/com/example/mediaplayer/tv/`)

Jetpack Compose + `androidx.tv:tv-material`; Arabic (RTL) is the default. The
1080p TV canvas is 960×540 dp, so everything is sized for that.

| File | Role | Safe to restyle? |
|---|---|---|
| `TvActivity.kt` | all state, provider/auth/cache calls, player ownership, `primePackageCover`, the `TvScreen` enum | logic — leave; it only composes the screens below |
| `TvDesign.kt` | `NovaTv` tokens (Ink/Panel/Gold/…, sidebar + card sizes), `Artwork`, `FocusSurface`, buttons, chips, `GlassPanel`, `NovaInput`, `startFade`/`startToEnd`, `novaGround()` | yes |
| `TvShell.kt` | sidebar + section switch, the BACK chain (package → section → Home → exit), `coverMap` | keep the callbacks |
| `TvSidebar.kt` | `NovaSidebar` (68 dp icons, expands to 212 dp while focused) | yes |
| `TvHome.kt` | hero (focus-follows + spotlight rotation while the hero has focus), rails, recent packages | yes |
| `TvBrowse.kt` | package walls, package content grids, `LiveSplitScreen`, Favorites, Search | keep the `LivePreview` listener/telemetry block as is |
| `TvCards.kt` | `PosterCard`, `ChannelTile`, `PackageTile` (walks `a|b|c` cover candidates on error), `ChannelRow`, `ItemRail` | yes |
| `TvSeries.kt`, `TvPlayer.kt`, `TvConnect.kt`, `TvSettings.kt` | one screen each; `TvPlayer` also holds `MiniPlayer` | yes — but see the player note |

Things that bite:

- Compose brushes are not mirrored in RTL. Use `startFade`/`startToEnd` from
  `TvDesign.kt` for any gradient that must sit on the "text side".
- Media3's `PlayerView` uses a SurfaceView that punches a hole through the
  Compose tree: overlays/scrims must be *parents* of the control rows, not
  sibling Boxes under them, or they render as nothing.
- Package covers: `primePackageCover(category, withItems)` is bounded
  (Semaphore(2), one whole-category fetch cached to Room, 12 items kept in
  memory, up to three poster URLs persisted in the `crystal-tv-covers` prefs).
  Walls call it cover-only from `onFocus`/visible-key priming; Home calls it
  with `withItems = true` for its first six vod/series packages — that is what
  keeps the hero populated after a relaunch, so don't short-circuit it.
- Sidebar expansion is focus-driven: every screen must give something focus on
  entry (first tile, first card, the search field, the empty note) or the
  sidebar stays expanded over the header.
- `FocusSurface` maps long-press / MENU / BOOKMARK to `onLongClick` (My List).
- Reduced visuals is opt-in on every device. Many real Android TVs report
  `isLowRamDevice`; that only trims Coil's memory cache (set in
  `TvActivity.onCreate`), it must never switch covers off by itself.
- Staying connected: `loadPreview(restore = true)` / `loadManaged()` at startup
  open the cached library on Home immediately, retry quietly (bounded backoff)
  when there is nothing cached yet, and only drop the session on
  `ProviderCredentialInactiveException`, HTTP 401/403 from the playlist, or
  401/403 from the +Nova API. Every other failure is a status line, never the
  connect screen.
- Decoder failures: both player listeners call
  `engine.recoverFromDecoderError(error)` first. The shared engine
  (`core/player/MediaPlayerEngine.kt`) excludes the decoder that rejected the
  data and re-prepares on the next candidate (usually software), or disables an
  audio track no decoder on the device can handle; the UI shows a notice with
  `codecLabel(mime)`. The emulator cannot reproduce hardware refusals — verify
  on a real TV.
- Debug builds accept `--es debug_m3u_url <url>` so the emulator can be driven
  with `adb shell input keyevent` without the TV keyboard.

Build (`JAVA_HOME` = Android Studio's `jbr`):
`./gradlew :tv:assembleDebug --offline -q -PCRYSTAL_API_URL=… -PCRYSTAL_SUPABASE_URL=… -PCRYSTAL_SUPABASE_PUBLISHABLE_KEY=…`
(values in `docs/staging-deployment.md` §7). AVD: `Crystal_TV_API36`.

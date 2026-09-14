# +Nova — agent notes

Read `PROGRESS.md` first (handoff rules, hosted staging, verification boundary).
This file only covers the things that are easy to break when touching the
Android phone app's UI.

## Branches

- `main` — the shipped design (single-file `crystal_stream_mobile.html`),
  committed and pushed. Do not modify it for redesign work.
- `new-mobile-design` (pushed to origin; was `redesign/nova-frontend`). Holds the
  redesigned phone frontend + native player chrome. Not merged into `main`;
  the old mobile front is `main` (tagged `mobile-design-v1`).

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

Compile check without keys:
`./gradlew :app:compileDebugKotlin --offline -q -PCRYSTAL_SUPABASE_URL=https://placeholder.supabase.co -PCRYSTAL_SUPABASE_PUBLISHABLE_KEY=placeholder`
(`JAVA_HOME` = Android Studio's `jbr`). A real APK needs the values in
`docs/staging-deployment.md` §7.

# +Nova iOS & tvOS — implementation plan

Working document for building the iOS phone app and the Apple TV app on a Mac.
Branch: `new-android-design` (holds the redesigned phone frontend and the
redesigned Compose TV app — both are the design reference).

Read `CLAUDE.md` for the Android UI facts and `PROGRESS.md` for the handoff and
verification rules. This file supersedes `docs/ios-swiftui-architecture.md`.

---

## 0. The five facts that decide everything

Before planning anything, know what the Android apps actually are. Two of these
are routinely guessed wrong.

1. **The phone app is a WebView, not Compose.** The entire phone design lives in
   `apps/android/app/src/main/assets/` — ~2,600 lines of HTML/CSS/JS
   (`crystal_stream_mobile.html`, `.css`, `js/render.js`, `js/app.js`,
   `js/i18n.js`, `js/notify.js`). `MainActivity.kt` (2,323 lines) is only the JS
   bridge plus the native ExoPlayer chrome. `MobileHomeScreen.kt` is vestigial.
   There is no Compose phone UI to port.
2. **The TV app is genuinely native Compose.** `apps/android/tv/` — 12 files,
   4,213 lines, `androidx.tv.material3`, its own design system in `TvDesign.kt`.
3. **Live streams are raw MPEG-TS, not HLS.** `MediaPlayerEngine.kt:33` is tuned
   for *"Provider MPEG-TS streams arrive in bursts"*; `MainActivity.kt:1530`
   shows live URLs default to `.ts` and only fall back to `.m3u8` *after* a
   playback error. The engine also sends a `VLC/3.0.21` user-agent because some
   origins reject generic clients (`MediaPlayerEngine.kt:42`).
   **AVPlayer cannot play progressive MPEG-TS.** This is the single biggest risk
   in the port; see §6.
4. **Arabic is the default language and RTL is the default direction.**
   `js/i18n.js` reads `localStorage['nova-language'] || 'ar'`. The apps are
   RTL-first with an EN toggle, not LTR-first with Arabic bolted on.
5. **There are two independent data paths.**
   - *Managed*: the +Nova API (`apps/api`, NestJS) — platform-neutral HTTP/JSON,
     15 endpoints. Fully reusable by iOS and tvOS with **zero backend changes**.
   - *Personal Xtream / M3U*: runs entirely on-device and **bypasses the API**
     (`PersonalIptvClient.kt`, 666 lines). There is no backend to reuse here —
     it must be rewritten in Swift. Never tunnel personal IPTV credentials
     through the +Nova backend to avoid that work; it changes the privacy and
     scaling model of personal-playlist mode.

---

## 1. Decisions already made

Do not re-open these on the Mac. They are the plan.

| Question | Decision | Why |
|---|---|---|
| Phone UI | **Native SwiftUI.** Do not ship the WebView. | The goal is an iOS-adapted design, not a pixel copy of an Android web view. Also avoids App Store guideline 4.2 (minimum functionality) risk. |
| Is the WebView useless then? | **No — it is the design spec.** | `crystal_stream_mobile.css` `:root` is the authoritative palette; `render.js` is the authoritative behaviour spec for rails, cards, pagination, browse and search. Read them, port the *rules*, not the markup. |
| Shared logic | **One Swift package, `NovaKit`,** used by both app targets. | The Kotlin core is only ~2,400 lines across `core:model / network / player / catalog`. Writing it once in Swift is the main "build fast, no mistakes" lever. |
| KMP? | **No.** | It would add Gradle + interop to a Windows/Mac split workflow to save ~2,400 lines of a well-specified rewrite. Not worth it. Revisit only if provider-parsing logic starts drifting between platforms. |
| Player | **Two engines behind one protocol:** VLCKit for `.ts`/`.mkv`/`.avi`, AVPlayer for `.m3u8`/`.mp4`. | AVPlayer cannot do MPEG-TS or Matroska. AVPlayer is still better where it works (battery, AirPlay, PiP, native tvOS transport). See §6. |
| tvOS UI | **Native SwiftUI + focus engine.** | tvOS has no WKWebView at all — WebKit UI does not exist on that platform. A native rewrite is the only option regardless. |
| Palette | **Identical to Android.** Navy `#0B1526` + gold `#F2C14E`. | It is the brand. Adapt *layout and interaction* to Apple idioms, never the colours. |

---

## 2. Target layout

Create `apps/apple/` as a sibling of `apps/android/`.

```
apps/apple/
  Nova.xcodeproj                 (or Nova.xcworkspace if CocoaPods for VLCKit)
  NovaKit/                       Swift package — ALL shared logic, no UI
    Sources/NovaKit/
      Models/                    Codable mirrors of core:model
      Backend/                   BackendAPIClient  (mirrors BackendApiClient.kt)
      Personal/                  PersonalIPTVClient (mirrors PersonalIptvClient.kt)
      Session/                   Keychain, device identity, session lifecycle
      Store/                     Favorites, playback progress, watch history
      Catalog/                   Paging, search, rail derivation
      Playback/                  PlaybackEngine protocol + AVPlayer/VLC impls
    Tests/NovaKitTests/          Contract tests against shared fixtures
  NovaDesign/                    Swift package — tokens, type, icons, cards
  NovaPhone/                     iOS app target (SwiftUI)
  NovaTV/                        tvOS app target (SwiftUI)
  Fixtures/                      Shared JSON fixtures (see §10)
```

`NovaKit` and `NovaDesign` must not import phone-only or tvOS-only APIs without
`#if os(...)`. Both app targets depend on both packages.

---

## 3. Phase order

Build in this order. Each phase has a checkpoint you can actually verify —
do not start the next phase until the checkpoint passes.

| Phase | Deliverable | Checkpoint |
|---|---|---|
| **P0** | Xcode project, two targets, two packages, bundled Cairo fonts, palette tokens | Both targets launch to a navy screen with gold "+Nova" in Cairo, RTL by default |
| **P1** | `NovaKit` models + `BackendAPIClient` + device identity + Keychain | Unit tests decode every fixture in §10; bootstrap → session round-trips against staging |
| **P2** | `PersonalIPTVClient` (Xtream + M3U, streaming parse, paging, search) | Same fixture-driven tests as the Kotlin client; same item counts |
| **P3** | `PlaybackEngine` + VLCKit/AVPlayer routing | A `.ts` live URL and an `.mp4` VOD URL both play on device and on Apple TV |
| **P4** | **iOS phone** — shell, Home, sections, browse, search, series, player, settings | Side-by-side against the Android phone build |
| **P5** | **tvOS** — sidebar, Home, sections, browse, series, player, settings | Side-by-side against the Android TV build on a real Apple TV |
| **P6** | Background refresh, heartbeats, telemetry, notifications, polish | Session survives relaunch; heartbeat honoured; no leaked player sessions |

P1–P3 are shared. P4 and P5 can then be done in either order or in parallel,
because all the hard parts are already behind `NovaKit`.

**Provider credentials are only needed from P3 onward.** The test subscription is
short-lived (~24 h), so do not acquire it on day one. P0–P2 are fully testable
against fixtures and the staging API; P3 is the first phase that needs a live
provider. If playback tests start failing with `ProviderCredentialInactive` or
HTTP 401/403, suspect an expired subscription before suspecting the port.

---

## 4. NovaKit — the shared core

### 4.1 Models

Direct Codable mirrors of `apps/android/core/model/src/main/java/com/mediaplayer/core/model/`.
Keep the **same field names** so the same JSON fixtures test both sides.

Required types: `CatalogItem`, `CatalogCategory`, `CatalogSnapshot`,
`CatalogRails`, `CatalogEpisode`, `SeriesDetail`, `EpgProgramme`, `ChannelEpg`,
`ViewingProgress`, `PerformanceSample`, `PlaylistSummary`, `Channel`,
`DeviceBootstrapRequest/Result`, `DeviceSessionRequest/Result`,
`MobileSessionRequest/Result`, `MobileSessionRefreshRequest`,
`MobileSessionLogoutRequest/Result`, `ActivationRequest/Result`,
`IptvPreviewRequest`, `PlayerHeartbeatResult`, `SupabaseSession`,
`LoginMethod`.

Watch the snake_case ones — Kotlin marks them with `@SerialName`:
`stream_url`, `logo_url`, `expires_at`, `access_token`, `refresh_token`,
`expires_in`, `token_type`, `device_id`, `device_type`.
`CatalogItem.categoryId / streamUrl / logoUrl` are **camelCase on the wire**
despite carrying `@SerialName` — do not blanket-apply
`.convertFromSnakeCase`. Use explicit `CodingKeys` per type.

### 4.2 BackendAPIClient

`URLSession` + `Codable`, mirroring `BackendApiClient.kt`. Endpoints:

```
POST /v1/devices/bootstrap
POST /v1/device-sessions
POST /v1/device-sessions/heartbeat
GET  /v1/device-sessions/catalog/series/{seriesId}
GET  /v1/device-sessions/catalog/live/{streamId}/epg
POST /v1/device-sessions/viewing/progress
POST /v1/device-sessions/telemetry/performance
POST /v1/device-activations/redeem
GET  /v1/me/dashboard
POST /v1/mobile/session
POST /v1/mobile/session/refresh
POST /v1/mobile/session/logout
     /v1/device-sessions/debug/iptv-preview            (+ /epg/{id}, /series/{id})
```

Mirror `ApiException` with the status code preserved — the UI branches on 401/403.

### 4.3 Device identity — read this, it is an easy bug

Android gets `virtualMac` + `deviceKey` from `/v1/devices/bootstrap`, keyed by a
stable `installationId`.

On iOS, **do not use `identifierForVendor` as the installationId directly.** IDFV
resets once every app from the vendor is uninstalled, which orphans the device
row server-side. Instead:

1. On first launch generate a UUID.
2. Store it in the **Keychain** with `kSecAttrAccessibleAfterFirstUnlock`
   (Keychain survives app reinstall; `UserDefaults` does not).
3. Use that as `installationId` forever.

`platform` should be `"ios"` / `"tvos"`; `name` from `UIDevice.current.name`.

Store `virtualMac`, `deviceKey`, access/refresh tokens and the saved personal
playlist in the Keychain too — that is the iOS equivalent of
`SecureAuthSessionStore.kt`. Use `kSecAttrAccessibleAfterFirstUnlock`, not
`WhenUnlocked`, or background refresh (§9) cannot read them.

### 4.4 PersonalIPTVClient

Port of `PersonalIptvClient.kt` (666 lines — the largest single piece of work in
NovaKit). Must preserve:

- Xtream endpoints: `player_api.php` actions for categories/streams/series/EPG,
  and the `/live/{u}/{p}/{id}.{ext}` stream URL shape.
- M3U: `#EXTINF` attribute parsing (`tvg-logo`, `tvg-id`, `group-title`), and
  **streaming parse** — playlists run to hundreds of MB, never load into memory.
  Use `URLSession.bytes(for:)` and parse line by line.
- Kind inference from the URL path: `/movie/` and `/series/` → `vod`, else `live`
  (`PersonalIptvClient.kt:306`).
- Conditional GET / `notModified` handling and the `ProviderTiming` telemetry.
- Error parity: `ProviderCredentialInactiveException` and
  `PlaylistProviderHttpException` → Swift error cases the UI treats the same way
  (sign-out on inactive credential or 401/403; retry otherwise).

Search in personal mode is **client-side over already-loaded items**, not a
network call — see `bridge.js` `searchCatalog`. Managed mode calls the backend.
Keep that split.

### 4.5 Three small files that took real iteration — port them literally

These look trivial and are not. They encode fixes for actual user-reported
failures, and a clean-room rewrite will drop every one of them.

**`PersonalPlaylistRequest.kt` — `optimizePersonalPlaylistRequest()`.**
Users paste playlist URLs from WhatsApp, Telegram and email, so the input is
rarely a clean URL. This function normalises it before anything else touches it:

- strips invisible Unicode formatting — `U+200B–200F`, `U+202A–202E`,
  `U+2060–206F`, `U+FEFF`. **RTL users hit this constantly**: copying a URL in
  an Arabic context embeds direction markers that silently break parsing.
- unwraps Markdown links `](...)`, angle brackets `<url>`, and un-escapes
  `&amp;`, `\&`, `\_`
- trims whitespace *and* non-breaking spaces (`U+00A0`)
- **promotes `get.php` M3U exports to the lighter Xtream API** — if the path
  ends in `/get.php` and the query has `username` + `password`, it rewrites the
  request to `type: "xtream"` with a reconstructed host. This is a large
  performance win: the Xtream JSON API is far cheaper than downloading a full
  M3U export.
- for Xtream, trims host/username/password and strips a trailing `/`

Six of the sixteen Kotlin tests cover this one function. Port it line by line
and port its tests with it.

**`EndpointPolicy.kt`.** Security policy, 20 lines: HTTPS is required, except
`http` to `127.0.0.1` / `localhost` / `10.0.2.2` when local HTTP is explicitly
allowed (staging/debug only). Embedded credentials in the URL (`user:pass@host`)
are rejected outright. Mirror exactly — including the local-host allowlist,
which on iOS should also cover the simulator's loopback. `App Transport Security`
already enforces much of this, but keep the explicit check so failures are
legible instead of appearing as opaque network errors.

**`CatalogCache.kt` + `StreamingReplace`.** The on-device catalog cache (Room on
Android). The important part is `StreamingReplace`: catalogs are written in
**bounded insertion batches**, never as one transaction, so a 100k-item provider
does not spike memory or block the UI. Whatever you pick on iOS — GRDB or
SwiftData — keep the batching. `CatalogRefreshScheduler` is the WorkManager
entry point; its iOS counterpart is the `BGAppRefreshTask` in §9.

---

## 5. NovaDesign — the design system

### 5.1 Palette (identical on both platforms, from `crystal_stream_mobile.css:16`)

```swift
enum Nova {
  static let ink       = Color(hex: 0x0B1526)  // page ground
  static let inkDeep   = Color(hex: 0x070E1B)  // nav bar, hero fade target
  static let panel     = Color(hex: 0x111D33)  // cards, inputs
  static let panel2    = Color(hex: 0x172742)  // raised cards
  static let line      = Color(hex: 0x22334F)
  static let paper     = Color(hex: 0xF5F7FB)  // primary text
  static let mist      = Color(hex: 0x9AAAC8)  // secondary text
  static let mist2     = Color(hex: 0x6F82A6)  // tertiary text
  static let gold      = Color(hex: 0xF2C14E)  // accent
  static let goldHi    = Color(hex: 0xFFD874)
  static let goldDeep  = Color(hex: 0xC99A2E)
  static let goldInk   = Color(hex: 0x1B1300)  // text ON gold
  static let alert     = Color(hex: 0xE5484D)  // reserved for LIVE only
  static let good      = Color(hex: 0x5FCB8E)
  static let signal    = Color(hex: 0x6FB1E6)
}
```

tvOS uses slightly deeper grounds (`TvDesign.kt:66`): `Ink #060A12`,
`Ink2 #0B1220`, `Panel #111A2E`, `Panel2 #182338`, `Line #243250`. Keep that
distinction — TVs are viewed in dark rooms at 3 m.

Radii: 10 / 14 / 18 / 24 / pill. Spacing scale: 4 8 12 16 20 24 32 40.
Phone gutter 18pt, header 72pt.

The app is **dark-only**. Set `.preferredColorScheme(.dark)` and
`UIUserInterfaceStyle = Dark` in Info.plist. Do not build a light theme.

### 5.2 Typography

One family: **Cairo** (Google Fonts, OFL). Android pulls it from
`fonts.googleapis.com` (`crystal_stream_mobile.css:13`) — a native app must
**bundle the TTFs**. Add weights 400/500/600/700/800/900 to both targets and
register them in `Info.plist` under `UIAppFonts`.

Wrap it so Dynamic Type still works on iOS:
`Font.custom("Cairo-SemiBold", size: 17, relativeTo: .body)`.
On tvOS, sizes are fixed — no Dynamic Type.

### 5.3 Iconography

Android uses a Material Round icon font plus an inline SVG sprite. On Apple,
**use SF Symbols** — it is the single biggest "feels native" win and it handles
RTL mirroring, Dynamic Type and focus states for free. Keep the bespoke brand
marks (logo, section heroes) as bundled assets.

### 5.4 Cards — keep the corner contract

From `CLAUDE.md`, card corners are **physical, not logical**, and must stay that
way in both AR and EN:

- quality badge → top-left
- heart → top-right
- LIVE pill → bottom-left
- year → bottom-right

In SwiftUI, an `.overlay(alignment: .topLeading)` flips under RTL. Pin these
with `.environment(\.layoutDirection, .leftToRight)` on the badge overlay
container, or compute alignment explicitly. **This will be wrong by default.**

One shape rule, from `CLAUDE.md`: an all-live list uses the landscape channel
card; a mixed list uses poster cards with live items as the "poster-live"
variant. Never mix shapes in one rail.

Dimensions — phone: poster 2:3, channel card 16:9.
tvOS (`TvDesign.kt:84`): poster 106×152, wide 172×97, sidebar 68 collapsed /
212 expanded, content starts at 92.

### 5.5 RTL

Arabic is the **default**. Drive it from a single `@AppStorage("nova-language")`
defaulting to `"ar"`, and set `.environment(\.layoutDirection, .rightToLeft)`.

- Forward chevrons need mirroring, back arrows do not (Android does this with
  `.icon-flip-ltr` / `.icon-flip-rtl`). SF Symbols mostly handle it; verify each.
- Gradients do **not** auto-mirror — the same problem `TvDesign.kt:96` solves
  with `startToEnd` / `startFade`. Port those helpers to SwiftUI.
- Test every screen in both languages before calling it done.

---

## 6. Playback — the risky part

### 6.1 Why two engines

| Container | Source | Engine |
|---|---|---|
| `.ts` (MPEG-TS) | most live channels — **the default** | **VLCKit** |
| `.m3u8` (HLS) | live fallback, some providers | AVPlayer |
| `.mp4` | most VOD | AVPlayer |
| `.mkv`, `.avi` | some VOD | **VLCKit** |

AVPlayer supports neither progressive MPEG-TS nor Matroska. Since `.ts` is the
*default* live path, an AVPlayer-only app would fail on most live channels.

### 6.2 The abstraction

```swift
public protocol PlaybackEngine: AnyObject {
  func load(_ url: URL, title: String, headers: [String: String])
  func play(); func pause(); func stop()
  func seek(to: TimeInterval)
  var position: TimeInterval { get }
  var duration: TimeInterval { get }
  var audioTracks: [TrackOption] { get }
  var subtitleTracks: [TrackOption] { get }
  func selectAudio(_ id: Int); func selectSubtitle(_ id: Int)
  var events: AsyncStream<PlaybackEvent> { get }
}
```

`PlaybackEngineFactory.engine(for: url)` picks by extension, defaulting to
VLCKit when unknown. Route **all** playback through the factory.

### 6.3 Port the `.ts → .m3u8` fallback

`MainActivity.kt:1530`: on a live playback error, if the URL ends in `.ts` and
no fallback has been tried, rewrite to `.m3u8` and retry once. Keep this — it is
why some channels work at all. Combined with the engine factory, the retry also
switches VLCKit → AVPlayer, which is a bonus.

### 6.4 Headers

The engine sends `User-Agent: VLC/3.0.21 LibVLC/3.0.21`, `Accept: */*`,
`Icy-MetaData: 1` (`MediaPlayerEngine.kt:42`). Some licensed origins reject
generic clients, so this is load-bearing.

- VLCKit: `:http-user-agent=` media option.
- AVPlayer: there is **no supported API** for custom headers on HLS.
  `AVURLAssetHTTPHeaderFieldsKey` is private — do not ship it. If a stream needs
  the header and AVPlayer cannot send it, route that stream to VLCKit.

### 6.5 Integration notes

- Pods: `MobileVLCKit` (iOS), `TVVLCKit` (tvOS). VLCKit 4.x offers SPM;
  CocoaPods is the proven path today. Expect a large binary — rely on app
  thinning and check the final IPA size early, not at submission time.
- VLCKit is **LGPL**. Link dynamically and include the licence. Keep this in
  mind before any static-link shortcut.
- **PiP only works with AVPlayer** (`AVPictureInPictureController` needs an
  `AVPlayerLayer`). VLCKit-backed live has no PiP. Hide the PiP control when
  the active engine is VLCKit rather than showing a dead button.
- Set `AVAudioSession` category `.playback` and enable the
  `audio` + `airplay` + `picture-in-picture` background modes.
- Buffering: Android uses 15s min / 60s max / 3s start / 8s rebuffer with
  time-over-size prioritised (`MediaPlayerEngine.kt:33`). Mirror those in
  VLCKit's `network-caching`.

### 6.6 Player chrome

Rebuild natively; do not port `MainActivity.kt`'s view hierarchy. But keep the
**behaviour** contract:

- `updateLiveModeGating()` — live hides seek/scrub and the transport skips.
- Favourite, audio track, subtitle track, aspect, rotate, retry controls.
- Seek bar resolution 1000 steps.
- Resume position honoured unless `autoResume` is off.
- On tvOS use the Siri Remote idioms: swipe to scrub, play/pause button,
  a `.focusSection()` transport row, and the standard info panel on swipe-down.

---

## 7. iOS phone app

### 7.1 Screens

Port the ten sections from `crystal_stream_mobile.html` (`data-section`):

`home`, `live`, `movies`, `series`, `series-detail`, `browse`, `packages`,
`favorites`, `recent`, `settings`.

iOS adaptation:

- **Tab bar** for Home / Live / Movies / Series / Settings (replaces the Android
  bottom nav). `favorites` and `recent` become rails on Home plus entries in a
  Settings/Library list — do not give them their own tabs.
- **`NavigationStack`** for `browse`, `packages`, `series-detail` instead of the
  web app's section-swap. Real back-swipe comes free.
- **`.searchable`** on the section screens instead of the custom header search.
- **Sheets** for filters and the package picker.

### 7.2 Behaviour rules worth copying exactly

These are in `js/render.js` and are the part people get wrong:

- Home rails come from `rails` (trending / latest / recommended / popularLive)
  plus title/category keyword matching for Sports / Kids / 4K.
- Every "See all" opens the browse screen, which pages provider categories.
- `packageDisplayName()` strips the provider's `"12 - "` prefix and `|`
  separators **everywhere a package name is shown**. Port this helper.
- "Last watched" is local watch history written on every play — route all
  playback through one store call, never straight to the engine from a view.
- Scroll position is remembered per section and restored on return.
  `ScrollViewReader` + a saved anchor id.
- Catalog pages are de-duplicated by `"kind:id"` and merged, and page loads are
  coalesced on a ~120 ms timer (`bridge.js` `flushPendingPages`). Keep the
  de-duplication; the timer becomes a debounce on the store.

### 7.3 State

One `@Observable` `CatalogStore` in `NovaKit` replacing `Bridge.state`:
`catalog`, `itemsById`, `categoryPageState`, `loadingCategories`, `favoriteIds`,
`playbackProgress`, `playerSettings`, `currentSeries`, `searchQuery`,
`searchResults`. Views observe it; nothing else holds catalog state.

### 7.4 What the bridge tells you

You are **not** implementing the bridge — you are replacing it. But
`js/bridge.js` is the cleanest existing spec of the app's full surface, so use
it as the checklist. Fifteen calls in:

`setAppLanguage`, `signIn`, `signOut`, `useManagedActivation`,
`loadPersonalXtream`, `loadPersonalM3u`, `loadCatalogPage`, `searchCatalog`,
`getFavoriteIds`, `toggleFavorite`, `getPlaybackProgress`, `getPlayerSettings`,
`setAutoResume`, `play`, `openSeries`.

Twelve events out: `onCatalogLoaded`, `onCatalogPageLoaded`,
`onCatalogPageFailed`, `onCatalogSearchLoaded`, `onCatalogSearchFailed`,
`onSeriesLoaded`, `onSeriesLoadFailed`, `onNativeFavoriteChanged`,
`onPlaybackEnded`, `onPlaybackProgressUpdated`, `onPlaylistLoadState`,
`onSignedOut` — plus `setDeviceIdentity`, `setNativeCapabilities`,
`setAuthenticationState`.

If `CatalogStore` covers all twenty-seven, the port is functionally complete.

### 7.5 Staying signed in

Mirror the phone behaviour in `CLAUDE.md`: persist the provider once a playlist
loads, record whether the last session was a playlist or the +Nova account,
restore it on launch (cached library first, quiet bounded retries when nothing
is cached), and hold the splash during restore instead of flashing the login
form. Forget the playlist **only** on explicit sign-out or on
`ProviderCredentialInactive` / HTTP 401 / 403.

---

## 8. tvOS app

### 8.1 Screens

`TvScreen` (`TvActivity.kt:124`): `CONNECT`, `HOME`, `SEARCH`, `LIVE`, `MOVIES`,
`SERIES`, `FAVORITES`, `SETTINGS`, plus series detail and the full-screen player
rendered above the shell without the sidebar.

### 8.2 The sidebar

`TvSidebar.kt:51` — a thin icon strip that widens to reveal labels while any
item has focus, floating over the content with a scrim, **never pushing it**.
Collapsed 68, expanded 212, content starts at 92.

In SwiftUI: an `HStack` with the sidebar in a `.focusSection()`, width driven by
`@FocusState` with a 180 ms animation, content in a `ZStack` underneath.

### 8.3 Focus

This is the whole tvOS UX. Budget real time for it.

- `@FocusState` + `.focusSection()` for each rail, the sidebar, and the
  transport row.
- Focused cards scale up with a gold border and glow — match `TvDesign.kt`'s
  focus language exactly; it is the app's visual signature.
- `.prefersDefaultFocus(in:)` to set the landing focus per screen.
- Preserve the **BACK ladder** from `TvShell.kt:75`:
  package → section → Home → exit. Do not let Back dump straight out of a
  category.
- Focus must never land on an offscreen item after a rail reloads. Re-anchor by
  item id, not index.

### 8.4 tvOS-specific

- **No WKWebView.** No WebKit UI at all on tvOS. Everything native.
- Layered App Icon (`.brandassets`) and a Top Shelf extension. Top Shelf showing
  "continue watching" from the shared watch history is a cheap, high-impact win.
- Memory is tight on older Apple TV HD. The Android TV app already handles this
  (`ab70d2c`: keep covers on low-RAM sets, recover from decoder refusals) —
  expect to cap the image cache and downsample artwork.
- Use `.searchable` — tvOS gives a real keyboard/dictation surface for free;
  do not rebuild `TvConnect.kt`'s custom text field.

---

## 9. Background, telemetry, notifications

- **Heartbeat.** `POST /v1/device-sessions/heartbeat` returns
  `nextHeartbeatInSeconds` — honour the server's interval, do not hard-code one.
  Stop on background, resume on foreground, and always close the player session
  on teardown so sessions are not leaked.
- **Viewing progress.** `POST /v1/device-sessions/viewing/progress` with
  `platform` set to `ios` / `tvos`.
- **Performance telemetry.** `POST /v1/device-sessions/telemetry/performance`.
  Keep the same metric names the Android apps use so dashboards stay comparable.
- **Background refresh (iOS only).** `BGAppRefreshTask` for catalog refresh —
  the `WorkManager` equivalent. tvOS has no background refresh; refresh on
  foreground instead.
- **Notifications.** `js/notify.js` derives them **on-device** (new titles via
  `rails.latest`, resume reminders, session and playlist errors) — there is no
  push infrastructure. Port as local notifications; do not add a push backend.

---

## 10. Contract tests — how "no mistakes" actually happens

The highest-value thing in this plan. Put shared JSON fixtures in
`apps/apple/Fixtures/`, captured from the real provider and the real API, and
assert the Swift clients produce the **same parse results as the Kotlin ones**:

- an Xtream `player_api.php` categories + streams response
- an M3U playlist with awkward `#EXTINF` attributes
- a `CatalogSnapshot` page, a `SeriesDetail`, a `ChannelEpg`
- an inactive-credential error and a 401

Kotlin already has the counterpart tests: `PersonalIptvClientTest.kt` (169
lines), `BackendApiClientTest.kt`, `SupabaseAuthClientTest.kt`,
`EndpointPolicyTest.kt`. Mirror their cases one for one. If the Swift and Kotlin
clients agree on every fixture, the rest of the port is just UI.

Note the Kotlin tests use **inline fixtures**, not JSON files — so "mirror the
cases" means porting the test bodies, not loading shared files. Capture real
JSON fixtures separately for the decoding tests.

The sixteen existing cases, as the Swift checklist:

```
BackendApiClient
  short catalog responses are read without requiring the full size limit
  catalog search is encoded and scoped to the requested kind
  catalog preparing response is exposed as retryable status, not decoded as a catalog
PersonalPlaylistRequest  (§4.5)
  normalizes copied Xtream fields without provider-specific rules
  promotes copied get.php M3U links to Xtream requests
  promotes RTL clipboard URLs containing invisible direction markers
  promotes M3U URLs copied as Markdown links
  keeps ordinary M3U links normalized
PersonalIptvClient
  streams large M3U input in bounded insertion batches
  parses direct M3U entries without sending them through the platform API
  ignores unsupported playlist schemes and malformed logos
EndpointPolicy
  production policy requires HTTPS while staging debug can use HTTP providers
  rejects embedded URL user info
SupabaseAuthClient
  sign-in refresh rotation and logout send the required credentials
DeviceIdentity
  identity is stable and formatted for the same device id
  different device ids do not share identity
```

"catalog preparing response is exposed as retryable status" is worth calling
out: the backend can answer with a *preparing* state rather than a catalog, and
the client must surface it as retryable instead of trying to decode it as a
snapshot. Miss this and the app shows a hard error while the catalog is still
warming up.

---

## 11. Pitfalls

Ranked by how likely they are to cost a day.

1. **AVPlayer and MPEG-TS.** Settle §6 in P3, before any UI work. Discovering it
   at P4 means rebuilding the player layer with screens already on top of it.
2. **VLCKit binary size and LGPL.** Check IPA size at P3, not at submission.
3. **Card corner overlays flipping under RTL.** They will flip by default. §5.4.
4. **Gradients not mirroring.** Port `startToEnd` / `startFade`. §5.5.
5. **Keychain accessibility.** `WhenUnlocked` silently breaks background
   refresh. Use `AfterFirstUnlock`. §4.3.
6. **IDFV as installation id.** Orphans device rows on reinstall. §4.3.
7. **Blanket `.convertFromSnakeCase`.** `CatalogItem` is camelCase on the wire.
   Explicit `CodingKeys` per type. §4.1.
8. **Loading a large M3U into memory.** Stream it. §4.4.
9. **tvOS focus landing offscreen after a reload.** Re-anchor by id. §8.3.
10. **App Store review.** IPTV apps draw scrutiny under guideline 5.2.3 (rights
    to the content). Have the managed-subscription story ready, and be prepared
    to explain that personal-playlist mode is user-supplied. Budget review time.

---

## 12. Windows vs Mac — what can be done where

**A Mac is required to build either app.** Not a preference — Xcode, the iOS and
tvOS SDKs, the simulators, SwiftUI, AVFoundation, the Keychain (`Security`
framework), code signing and TestFlight are all macOS-only and none of them has
a Windows equivalent. No CI or cross-compiler changes this.

Three things people expect to be blockers and are not:

- **The +Nova API needs no Apple work at all.** `apps/api` is NestJS/TypeScript,
  it is already deployed, and both Apple apps are just new HTTP clients for it.
  There is no "tvOS backend" to build. Keep developing the API on Windows.
- **tvOS does not get a separate backend from Android TV.** Same 15 endpoints,
  same device-scoped sessions. `platform` is the only field that differs.
- **Swift itself runs on Windows** (swift.org toolchain, SwiftPM, XCTest). But
  the portable slice of `NovaKit` is small — models, the `§4.5` normalisation
  helpers, URL construction, M3U line parsing — and everything else needs
  Foundation/URLSession behaviour, Keychain or AVFoundation. Setting up a
  Windows Swift toolchain to cover a few hundred lines is usually not worth it.

### Worth doing on Windows before the Mac session

This is the real answer to "how do I go faster on the Mac." All of it is
Windows-friendly and all of it is on the critical path:

1. **Capture the §10 fixtures.** Pure JSON/text capture against the real
   provider and the staging API — no Swift needed. This is the single highest
   -leverage prep task, and it unblocks P1–P2 immediately.
2. **Export the Cairo TTFs** (weights 400–900) into `apps/apple/Fonts/` so P0 is
   not blocked on a font download.
3. **Export the brand assets** — logo, section heroes, nav icons — from
   `apps/android/app/src/main/assets/` at @2x/@3x, plus tvOS sizes.
4. **Write down the staging base URL and test credentials** somewhere the Mac
   session can reach (not committed).
5. **Read `js/render.js` and note the rail/browse rules** (§7.2) — that reading
   can happen anywhere, and it is the part most often got wrong.

### On the Mac, in order

`git pull origin new-android-design` → read this file and `CLAUDE.md` → P0.
Install Xcode, then CocoaPods if VLCKit comes in that way (§6.5). An Apple
Developer account is needed before anything runs on a physical Apple TV — start
that enrolment early, it is not instant.

---

## 13. Definition of done

- Every screen renders correctly in **Arabic (RTL, default)** and English.
- A live `.ts` channel, an HLS channel, an `.mp4` VOD and a series episode all
  play on iPhone and on Apple TV.
- Managed sign-in, Xtream sign-in and M3U sign-in all work, and each survives a
  relaunch without showing the login form.
- Favourites, resume position and watch history persist and agree with what the
  Android app shows for the same account.
- Heartbeats honour the server interval and sessions are closed on teardown.
- Side-by-side screenshots against the Android phone and TV builds, in both
  languages, reviewed before sign-off.

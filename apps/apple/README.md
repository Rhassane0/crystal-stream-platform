# +Nova — iOS & Apple TV

Native SwiftUI clients for iPhone/iPad and Apple TV, built to
`docs/ios-tvos-implementation-plan.md`. Arabic (RTL) is the default language,
the palette is the Android one, and the app is dark-only.

```
apps/apple/
  project.yml          XcodeGen spec — Nova.xcodeproj is generated, not committed
  Config/              xcconfig; Nova.local.xcconfig holds the three public values
  Fonts/               bundled Cairo faces (OFL, see Fonts/OFL.txt)
  NovaKit/             Swift package — all shared logic, no UI
  NovaDesign/          Swift package — palette, type, glass, cards
  NovaPhone/           iOS app target
  NovaTV/              tvOS app target
  Shared/              app model, strings, App Intents (both targets)
```

Working on playback, artwork or the player chrome? Read `AGENT-NOTES.md`
first — it records the provider behaviour those areas are built around, with
the measurements behind each decision.

## Getting started

```bash
cd apps/apple
cp Config/Nova.xcconfig.example Config/Nova.local.xcconfig   # then fill it in
xcodegen generate
open Nova.xcodeproj
```

`Nova.xcodeproj` is generated from `project.yml` and is gitignored — edit the
spec, not the project. Re-run `xcodegen generate` after adding files.

Command line:

```bash
xcodebuild -project Nova.xcodeproj -scheme NovaPhone \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
xcodebuild -project Nova.xcodeproj -scheme NovaTV \
  -destination 'generic/platform=tvOS Simulator' build
```

## Deployment target — iOS / tvOS 17.0

The apps run on **iOS 17 and tvOS 17**, which covers iPhone XS / XR (2018) and
later. For comparison the Android clients set `minSdk = 26` (Android 8, 2017).

**17.0 is a hard floor, not a preference.** The entire state layer —
`CatalogStore`, `PlaybackController`, `NovaAppModel` — is built on the
Observation framework (`@Observable` / `@Bindable`), which shipped in iOS 17 and
does not back-deploy. Going lower means replacing that with
`ObservableObject` / `@Published` across those three types and the six view
files that bind to them, plus roughly a dozen other call sites
(`.scrollClipDisabled`, `.symbolEffect`, `navigationDestination(item:)`,
two-parameter `.onChange`, `.toolbarTitleDisplayMode`). That is a real piece of
work, not a settings change.

Everything newer than 17 is gated at runtime, so a modern device keeps the
modern treatment and an older one still gets a working app:

| Feature | Needs | Below that |
|---|---|---|
| Liquid Glass surfaces (`NovaGlassSurface`) | iOS/tvOS 26 | `.ultraThinMaterial` + the same brand tint and hairline |
| `Tab(_:systemImage:value:)` | iOS 18 | `.tabItem` + `.tag`, identical behaviour |
| Mini player in the tab bar | iOS 26 | the same control as a bottom safe-area inset |
| Soft scroll edge, background extension, minimized search, minimizing tab bar | iOS 26 | omitted; layout is unchanged |

The `#available` checks live in `NovaDesign/NovaAvailability.swift` and
`NovaGlass.swift` rather than in the screens, so view code reads the same on
both paths and there is one place to delete from when the floor rises.

The pre-26 path is compile-verified; only an iOS 27 simulator runtime is
installed on this machine, so it has not been *run* here. Test it on a device
older than iOS 26 before shipping.

## Configuration

`Config/Nova.local.xcconfig` is gitignored and carries exactly three values,
which reach the device through `Info.plist` and are read by
`NovaConfiguration.fromBundle()`:

| Key | Why it is safe |
|---|---|
| `CRYSTAL_API_URL` | public endpoint |
| `CRYSTAL_SUPABASE_URL` | public endpoint |
| `CRYSTAL_SUPABASE_PUBLISHABLE_KEY` | designed to ship in clients; already in the released APK |

**Never** add `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`,
`IPTV_ENCRYPTION_KEY` or `IPTV_FINGERPRINT_KEY` to an Apple target. They are
server-side only.

`CRYSTAL_STAGING_PREVIEW_KEY` is optional, staging-only, and should be rotated
or deleted straight after a testing session.

## Tests

```bash
cd NovaKit
swift test                                   # 33 offline contract tests

# opt-in, hits the network
NOVA_STAGING_API=https://crystal-stream-staging-api.vercel.app swift test --filter Staging
NOVA_TEST_M3U=https://iptv-org.github.io/iptv/index.m3u swift test --filter PersonalPlaylistIntegration
```

The offline suite mirrors the sixteen Kotlin cases listed in §10 of the plan,
case for case, including the shared device-identity fixture
(`7A:91:BD:DD:7C:EB` / `CS-2705-7720-440B-ABF7`) that the Kotlin test and the
API test both assert. If those two values ever differ between platforms, the
clients have diverged and devices will not match server-side.

## Debug launch arguments

Debug builds only, compiled out of release. The counterpart of the Android
`--es debug_m3u_url <url>` affordance:

```bash
xcrun simctl launch booted com.crystalstream.nova \
  -debug_m3u_url "http://panel.example/get.php?username=U&password=P&type=m3u_plus" \
  -debug_section live \
  -debug_play_first
```

| Flag | Effect |
|---|---|
| `-debug_m3u_url <url>` | connects that playlist at launch; a `get.php` link is promoted to Xtream first |
| `-debug_section live\|movies\|series\|settings` | opens straight to that tab |
| `-debug_play_first` | plays the first playable item, for the P3 checkpoint |

## Playback: two engines

Live channels play through **AVPlayer over HLS**. Xtream panels expose the same
channel under two extensions and say so in `user_info.allowed_output_formats`
(typically `["m3u8", "ts"]`). Android asks for `.ts` because ExoPlayer reads
progressive MPEG-TS directly; AVPlayer cannot open that container at all, so
`PlaybackRequest.preferredForAvailableEngines()` rewrites live `.ts` to `.m3u8`
whenever VLCKit is absent. Once VLCKit is linked the preference flips back
automatically, and the error-driven `.ts ↔ .m3u8` retry from
`MainActivity.kt:1530` still applies in both directions.

With VLCKit linked the preference stays on `.ts`, which is the lower-latency
path and what Android uses. The HLS rewrite is the safety net for a build
without VLCKit.

## VLCKit

**Linked and working.** Live MPEG-TS plays through VLCKit; HLS and MP4 continue
to go through AVPlayer. `Settings → Playback engine` reports which engines the
running build has.

### Why it is vendored rather than a remote SPM dependency

`github.com/videolan/VLCKit` does publish a `Package.swift`, but its
`binaryTarget` is hosted on `download.videolan.org`, which is not reachable from
every network — it is blocked from the machine this was set up on, while
`artifacts.videolan.org` is not. A remote binary target that cannot be fetched
fails package **resolution**, which breaks the entire project build, not just
VLC playback. So the same official builds are vendored as local binary targets:

```
VLCKitBinary/
  MobileVLCKit/Package.swift   iOS only  -> product MobileVLCKitBinary
  MobileVLCKit/Frameworks/     MobileVLCKit.xcframework
  TVVLCKit/Package.swift       tvOS only -> product TVVLCKitBinary
  TVVLCKit/Frameworks/         TVVLCKit.xcframework
  COPYING.txt                  LGPL text, must ship in acknowledgements
```

**One package per platform, deliberately.** A single package holding both
xcframeworks resolves fine on the command line but fails to load in Xcode when
the destination is a physical iPhone: the tvOS binary target has no iOS slice,
so the package graph is rejected for that platform and *both* products
disappear. Xcode reports it as

```
Couldn't load project "VLCKitBinary"
Couldn't load project "xcode" from ".../VLCKitBinary/.swiftpm"
Missing package product 'MobileVLCKitBinary'
```

which points at the wrong thing — the `.swiftpm` directory is a half-created
side effect, not the cause. Keeping each platform in its own package means every
target in a package is always buildable for whatever is being built.

This is still SPM — `binaryTarget(name:path:)` — just pinned and offline.
It also pins an exact version (3.7.3, the current stable release) instead of
tracking a branch.

### Setup

The xcframeworks are ~1.5 GB and are **not in git**:

```bash
cd apps/apple
./Scripts/fetch-vlckit.sh     # downloads, extracts, strips unused architectures
xcodegen generate
```

The script is idempotent — it skips anything already present.

**Run it before opening Xcode.** A `binaryTarget` whose path does not exist yet
makes the package fail to load, and Xcode caches that failure: it then reports

```
Couldn't load project "VLCKitBinary" from ".../apps/apple"
Couldn't load project "xcode" from ".../VLCKitBinary/.swiftpm"
Missing package product 'MobileVLCKitBinary'
```

even after the frameworks arrive, because the stale package graph and a
half-created `.swiftpm/xcode` are still on disk. Re-running
`./Scripts/fetch-vlckit.sh` clears both and re-resolves — **quit and reopen
Xcode afterwards**, since it also holds the package graph in memory. The
`.swiftpm` scratch directories are gitignored.

### Architecture stripping

The published xcframeworks still carry `armv7`, `armv7s` and `i386` slices from
the 32-bit era. The apps require iOS/tvOS 17, which is arm64-only on device, so
those slices can never run and are most of the weight. The fetch script removes
them and fixes up the xcframework's `SupportedArchitectures` to match:

| | before | after |
|---|---|---|
| iOS device binary | 93 MB | 34 MB |
| Release `.app` (unthinned) | 102 MB | **43 MB** |

Simulator slices keep `x86_64` alongside `arm64`, so Intel Macs still work.

### Where the engine lives

`VLCPlaybackEngine` is in `Shared/`, compiled into the **app** targets, not into
NovaKit. NovaKit stays VLC-free so the contract tests still build and run on a
machine that has not downloaded the frameworks; the app hands the engine over at
launch with `PlaybackEngineFactory.registerVLCEngine(_:)`. When VLCKit is absent
that registration is a no-op, `isVLCAvailable` stays false, and live falls back
to asking the provider for HLS.

### Licence

VLCKit is LGPL-2.1-or-later. These are dynamically linked shared libraries,
which is what the LGPL requires here. `VLCKitBinary/COPYING.txt` must be
included in the app's acknowledgements before shipping.

## Known divergences from the Kotlin client

**`#EXTINF` title parsing.** `PersonalIptvClient.kt` splits the title on
`line.indexOf(',')` — the first comma anywhere on the line. Real playlists
break that: a `http-user-agent="… (KHTML, like Gecko) …"` attribute contains a
comma, so the channel name becomes a fragment of the user-agent string. The
Swift parser splits on the first comma **outside** quotes
(`PersonalIPTVClient.titleSeparatorIndex`), with regression tests built from a
real public playlist. The Android client still has the original behaviour and
should get the same fix.

## Platform status

| Phase | State |
|---|---|
| P0 project, fonts, palette, RTL | done — both targets launch navy + gold in Cairo, RTL by default |
| P1 models, API client, Keychain, identity | done — contract tests pass, bootstrap round-trips against staging |
| P2 personal Xtream / M3U | done — verified against a live panel (575 live / 156 vod / 125 series categories) and an 11,000-entry public M3U |
| P3 player | **done** — VLCKit 3.7.3 linked on both platforms; a real live MPEG-TS channel verified decoding on the simulator, and HLS/MP4 through AVPlayer. Release `.app` 43 MB |
| P4 iOS phone UI | first pass done — home, sections (per-package rails), browse, series, search, settings, player; verified against a live panel |
| P5 tvOS UI | first pass done — now **runs** on the tvOS 27 simulator with real provider data: sidebar collapse, gold focus ring, hero-follows-focus all correct. Hero artwork scaling, hero title clipping behind the first rail, and minor card baseline misalignment still need a layout pass |
| P6 background refresh, heartbeats, telemetry | not started |

**Use explicit simulator UDIDs.** With both an iPhone and an Apple TV booted,
`xcrun simctl ... booted` is ambiguous and silently picks one — which is easy to
mistake for a broken build.

## Caching

`CatalogCache` keeps the library on disk so it opens immediately and refreshes
behind. Against a real panel this took a cold start from roughly 30 seconds of
waiting to the full library on screen in about 3. It is keyed by a SHA-256
fingerprint of the provider (never the credentials), writes one small file per
category page rather than a whole-catalog blob, evicts oldest-first past 80
page files, and is cleared on sign-out.

## Siri

App Intents, not SiriKit media intents: the catalog is user-specific and in
personal-playlist mode never leaves the device, so the entity query has to run
in-process. App Intents also need no Siri entitlement, which keeps the app
buildable without a paid team.

Three intents, with Arabic and English phrases (`Shared/NovaIntents.swift`):
play a named title, resume watching, open a section.

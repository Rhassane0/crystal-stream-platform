# +Nova Samsung Tizen TV

Local development implementation on `codex/tizen-tv`. The layout reference is
`apps/android/tv`, not the Android phone HTML/CSS. See
[the implementation plan](../../docs/tizen-tv-implementation-plan.md).

## Run and verify

From the repository root:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @iptv/tizen dev
```

Open `http://127.0.0.1:8766/?preview=1` for the explicitly labeled offline
catalog preview. Open without `?preview=1` for the real connection screen.
Arrow keys/Enter/Escape emulate D-pad/OK/Return. The F key or supported red/Menu
remote key toggles the focused title's favorite; holding OK also saves a title.
Playback media keys are handled
on TV; browser preview is not an AVPlay compatibility test.

```powershell
pnpm --filter @iptv/tizen typecheck
pnpm --filter @iptv/tizen test
pnpm --filter @iptv/tizen build
pnpm --filter @iptv/api typecheck
pnpm --filter @iptv/api test --runInBand --testPathPatterns="tizen-platform|cors-origins|devices.service"
pnpm db:verify
```

The build produces an **unsigned web bundle** in `apps/tizen/dist`. Import/package
that directory with Samsung TV tooling, a Samsung signing profile and a
developer-mode test TV. Tizen Studio/SDB and a signing profile were not available
in this workspace at this checkpoint; no signed WGT or installed-TV result exists.
The IDs/domain in `config.xml` are development placeholders.

## Configuration and credentials

Copy `.env.example` to ignored `.env.local` in this directory and set only:
`CRYSTAL_API_URL`, `CRYSTAL_SUPABASE_URL`, and
`CRYSTAL_SUPABASE_PUBLISHABLE_KEY`. The local setup note supplied staging public
configuration; no Mac setup instructions were used. The build embeds only those
three allowlisted public variables. It rejects secret keys and HTTP account
services. Enter provider/account credentials in the connection screen, never
in source files. Browser sessions intentionally disappear on reload because
browser localStorage is not used for credentials.

Backend compatibility changes are local only. Apply/review the two additive
Tizen migrations and deploy the matching API before managed Tizen login can
work against staging. For browser integration, optionally set
`TIZEN_CORS_ORIGINS=http://127.0.0.1:8766` on the API. It accepts explicit origins,
not wildcards or the literal `null`. The installed widget's real Origin behavior
must be measured before configuring its API access. Provider CORS/network policy
also needs installed-widget testing; personal credentials never go through the
+Nova API or debug-preview endpoints.

## Android TV design and catalog performance

- Current TV source tokens, expanding start-edge sidebar, focus-following hero,
  landscape live cards, portrait rails, four-column package walls and six-column
  title grids. Arabic is default and English is persisted. Artwork fallbacks and
  badge corners are physical in both layouts. Bundled branding/fonts/section
  artwork are shared assets; the phone's layout and bridge are not reused.
- Category-first Xtream startup; sequential initial category index requests.
  Sign-in reuses the initial category result instead of downloading it twice.
  Home opens before five optional live/VOD/series warmups finish. Each warmup retains
  twelve items in the UI. Focus cover work has at most two active requests.
- Deduplicated whole-category Xtream fetches, at most two resident categories,
  encrypted disk reuse for paging, 30-minute category freshness and explicit
  Refresh invalidation. Provider JSON decoding/cache serialization uses a worker.
- M3U is read incrementally with byte/item/line bounds and yields between chunks.
  ETag/Last-Modified revalidation and encrypted snapshot storage are supported.
- IndexedDB stores AES-GCM ciphertext. A random cache key and sessions are stored
  in the Tizen KeyManager adapter. Cache uses a count/byte budget and scoped keys;
  without secure persistence it stays memory-only. KeyManager/crypto/IndexedDB
  behavior still needs validation on the oldest supported hardware.
- Package and title windows cap DOM mounting. Light mode mounts 36 items rather
  than 72; previous/next controls keep earlier titles accessible. Light mode
  reduces animation/hero rotation and cache record count while retaining covers.
  Artwork uses two near-viewport loading slots, including older-browser fallback.
  Public TMDB posters use w342 in Light / w500 in Full, with w780 hero artwork.
  Signed URLs and other providers retain their original URLs, so their download
  and decode sizes cannot be guaranteed. Actual low-memory behavior needs hardware testing.
- Starting playback cancels provider catalog work and blocks further background
  category/search requests. One AVPlay controller owns preview and fullscreen;
  expanding the live player changes its rectangle without reopening the stream.
  Explicit channel-page requests remain available during playback. Search indexes
  are reused between queries and superseded searches stop before fetching further kinds.
- Series details follow the Android TV poster/backdrop, season chips and four-column
  episode layout. Episodes and favorites use bounded pages; saved library metadata
  survives restarts without persisting transport URLs in plaintext. Playback resolves
  saved items against their provider again. Fullscreen controls hide after four seconds
  and return on remote input. Episode IDs are scoped to their series.
- Desktop playback prefers the provider-advertised HLS URL for live TV. Native HLS
  is used when supported; otherwise local, pinned HLS.js loads only on first playback.
  Samsung AVPlay does not load that library. Browser autoplay blocking leaves a
  resumable paused player instead of reporting a codec failure.

## Repeatable private PC checks

Place `IPTV_TEST_URL=...` in the ignored repository-root `.env.iptv-test`. Do not
commit the subscription. With the preview running:

```powershell
node --experimental-transform-types apps/tizen/tools/live-catalog-test.mjs
node apps/tizen/tools/pc-live-check.mjs full
node apps/tizen/tools/pc-live-check.mjs lite
```

The Windows browser check uses agent-browser and reads credentials through stdin,
not shell arguments. It changes the local preview language to English and the
selected performance mode. Reports contain counts/timings, never transport URLs.
See [the improvement report](../../docs/tizen-improvements-2026-09-27.md) for live,
movie, series and performance observations. Browser sign-in is memory-only, so
reloads require entering the subscription again.

## Verification boundary and remaining work

Client unit/contract tests, affected API tests, typechecks, web build, migration
verification and browser fixture navigation are available. Browser checks cover
Arabic/English, artwork, Home, package/grid, Live split, series episodes, search,
favorites and settings/Performance Mode. The new provider has additionally been
tested for real live, movie and episode playback, search, paging, pause/seek/resume,
and saved-favorite resolution. This is not proof of Samsung codec compatibility
or exact Android screenshot parity.

Still required before release:

- Real managed account/device-limit/refresh/logout tests after staging deployment.
- Broader provider, raw M3U, EPG, alternate-track and subtitle integration tests.
  Both supplied get.php playlists use Xtream optimization; raw M3U integration
  and all provider codec variants have not been exhaustively tested.
- Physical 2018–2020 and 2021+ Samsung TV testing: firmware-specific AVPlay
  codecs/tracks/subtitles, HTTP/TLS/CORS, secure persistence, lifecycle, real
  remote focus/long-press/IME, screen saver, first-frame latency and long-play soak.
- Exact deterministic Android TV vs Tizen screenshot review. Current browser
  preview is the initial implementation, not a signed-off pixel parity result.
- Provider-independent artwork decoding; large-catalog/low-memory measurements;
  durable multi-page M3U storage for snapshots exceeding the current cache budget;
  richer artwork candidate fallback and catalog refresh scheduling.
- Signing, final package IDs, Samsung store validation and distribution.

Target support remains provisional: full 2021+ experience and a 2018–2020
compatibility mode. No physical Samsung model has been certified by these checks.

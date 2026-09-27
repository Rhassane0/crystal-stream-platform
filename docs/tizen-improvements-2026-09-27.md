# +Nova Tizen improvements and PC verification

Local branch: `codex/tizen-tv`, based on Android TV branch `new-android-design`.
Testing date: September 27, 2026 in Africa/Casablanca; JSON reports use UTC.
Subscription credentials are kept in ignored `.env.iptv-test`. No secret values
or provider transport URLs are included in source or reports.

## What changed

- Sign-in authenticates and downloads categories once, then renders Home before
  optional package warming. It previously repeated that complete request sequence.
- Search reuses compact per-kind indexes, yields during scans and normalization,
  and stops superseded queries before starting more category kinds. Repeated
  searches in the browser made zero additional provider requests.
- Artwork has two near-viewport loading slots with an older-browser fallback.
  Public TMDB posters use smaller Light/Full sizes; signed and other provider URLs
  are preserved. Detached images are cancelled; slow images have a bounded deadline.
- Category cache writes no longer block fresh results or cause playback/catalog
  failures when storage is full. Active categories get LRU touches; cache-key
  creation is single-flight. Light mode uses a smaller disk budget.
- Explicit channel paging remains available during playback. Background catalog
  work is still cancelled/paused. A live stream survived a page change without
  changing its source.
- Series details follow `apps/android/tv/.../TvSeries.kt`: backdrop, poster,
  synopsis, actions, season chips and four episode columns. Movie grids use six
  columns. A visual test caught and fixed doubled flex spacing on modern browsers.
- Episodes and favorites are bounded to 36 mounted items in Light and 72 in Full.
  Saved item metadata survives restart, with URLs resolved again when played.
  Episode identity includes its parent series, preventing series/episode collisions.
- Hold OK toggles a favorite without starting playback. Short OK still opens it.
  Empty screens give meaningful guidance. Fullscreen controls hide after four
  seconds and wake on remote input. Completed titles are omitted from Continue
  Watching. Late AVPlay callbacks cannot replace a terminal error.
- Desktop live playback uses the advertised HLS URL. Native HLS is preferred;
  local pinned HLS.js 1.7.3 loads only if needed. Samsung still uses AVPlay and
  never loads the HLS.js bundle. Browser autoplay rejection leaves a resumable
  paused state rather than a misleading codec error.

## Real subscription tests

The account exposed **99 live, 27 movie and 24 series categories**. The transport
baseline measured 1.47 seconds for authentication/categories, 333 ms for the first
live category, 399 ms each for the first movie/series category, and under 1 ms for
resident-cache reads with no network request. The first movie category contained
437 titles; its UI page held 72. Its series counterpart contained 133 titles.

Browser checks exercised:

| Flow | Evidence |
| --- | --- |
| Native HLS live HD | 1280×720 playback; first playing event in 3.77 seconds |
| Lazy HLS.js live HD | 1280-pixel-wide video; 1,742 decoded frames, one dropped frame in the sampled run |
| Live fullscreen/preview | Playback source preserved through expansion/collapse |
| Live Light-mode paging | 36 channels then seven remaining channels; source preserved and playback continued |
| Movie | 1792-pixel-wide decoded playback; duration 6,035.88 seconds |
| Pause, seek and resume | Paused, sought forward 15 seconds, reopened beyond the saved 36.68-second position |
| Series episode | 1920-pixel-wide decoded playback; duration 2,790.08 seconds |
| Favorites | Saved movie remained visible after fresh sign-in and resolved its playable source again |
| Search | 47 results for the first query; a related query reached 72 results with zero additional requests |
| Remote OK | Hold changed favorite without playback; a short Enter opened series detail |
| Series layout | Real 15-episode series displayed four columns and its season selector |

Native playback and the fallback decoder were tested sequentially. An automated
JS click initially hit Chrome autoplay restrictions; a trusted click played the
same source successfully. This exposed the now-fixed misleading error state.
Frame counts and media positions are short samples, not a long-play soak.

## Performance evidence

The repeatable Windows scripts and latest exact measurements are:

- `apps/tizen/tools/live-catalog-test.mjs` → `docs/tizen-live-performance.json`
- `apps/tizen/tools/pc-live-check.mjs full` → `docs/tizen-pc-full-metrics.json`
- `apps/tizen/tools/pc-live-check.mjs lite` → `docs/tizen-pc-lite-metrics.json`

Both PC modes loaded Home in approximately **1.2–1.4 seconds**, with one
authentication. Focus-to-next-frame at the 95th percentile was approximately
**17 ms** in the 40-event synthetic keyboard sample. Full mounted 72 movie cards;
Light mounted 36. At the measurement point, only 13 artwork images had started,
while 60/24 remained deferred. Cached category reopen made zero requests. The
measured interactions had no uncaught errors or tasks over 50 ms. The HLS library
was absent from startup. Exact timings vary by provider, network and PC load.

These benchmarks are unthrottled desktop Chrome observations, not a controlled
before/after TV comparison. Heap samples are garbage-collector-dependent and do
not establish the complete memory cost of media decoding or GPU surfaces.

## Verification and release boundary

- 27 client tests pass, including cache failure isolation, search reuse/cancellation,
  saved-item resolution, URL stripping, scoped IDs, HLS delegation and autoplay handling.
- TypeScript check and unsigned bundle build pass. Source/report credential scan
  found no subscription credential values. The private env file is Git-ignored.
- Full/Light browser checks cover one authentication, bounded cards, six movie
  columns, cached reopen, deferred playback library, focus timing and runtime errors.
- No managed-account staging deployment, remote migration, Samsung package signing
  or hardware test was performed. The earlier API/schema changes remain local.
- Still needed: physical older/2021+ Samsung testing, KeyManager/IndexedDB behavior,
  long-play soak, alternate codecs/tracks/subtitles, comprehensive EPG, large raw M3U
  integration and exact Android rendered-screenshot parity. Both supplied get.php
  sources use Xtream optimization, so they are not raw M3U integration tests.

Reference behavior was checked against [Samsung AVPlay documentation](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html),
[HLS.js documentation](https://github.com/video-dev/hls.js/blob/master/docs/API.md),
and [TMDB image URL documentation](https://developer.themoviedb.org/docs/image-basics).

# Tizen client: PC test with real IPTV subscription

Tested 2026-09-26 on Windows. Subscription credentials are in an ignored local file and are omitted from this report. Reproduce the transport measurements with `node --experimental-transform-types apps/tizen/tools/live-catalog-test.mjs` after supplying that private file.

## Measured results

Two sequential runs of the actual PersonalClient, without mocked provider responses:

| Operation | Result |
| --- | --- |
| Authentication plus all category lists | 2.10–2.14 seconds |
| Catalog available to this account | 574 live categories; zero VOD and series categories |
| First live category, cold | 287–362 ms; 18 channels |
| Same category, warm | Under 1 ms; zero network requests |
| One live stream, first data | HTTP 200, 602 ms, 2,674 bytes, video/mp2t |

The stream probe cancels after its first chunk. It does not measure sustained bitrate, decoded frames, buffer health, or long-session reliability. The subscription advertises TS and HLS output and permits one simultaneous connection. All stream requests were sequential.

## Browser verification

The app at http://127.0.0.1:8766 accepted the private M3U URL, converted it to category-first Xtream access, and displayed the real Home packages. The SD sports category displayed 34 channels in the live split view. Catalog requests succeeded with the provider's CORS headers. Artwork was partially loaded at the observation point; not all artwork was confirmed.

Selecting a live channel produced native Chrome media error 4 (unsupported source). The current PC adapter uses HTML video; the Tizen adapter uses Samsung AVPlay. TS stream delivery succeeded separately, but browser playback did not. This is not a Samsung playback result. A browser HLS adapter or Samsung TV emulator is needed for further PC playback testing. No emulator is installed on this PC at this checkpoint.

The test exposed pause/waiting events replacing a playback error with a paused/buffering status. Those events now preserve the error. A regression test covers this behavior. All 20 Tizen client tests, TypeScript checking, and the unsigned build pass.

## Remaining verification

- Sustained playback, tracks, channel switching, buffering, and resume with a compatible player.
- Browser loading-to-paint, focus latency, heap and long-task measurements in Full and Lite modes.
- Persistent encrypted cache on Samsung KeyManager; ordinary PC previews intentionally keep credentials in memory.
- Large-category and raw M3U behavior, and movie/series integration with an account that actually exposes those catalogs.
- Real older and 2021+ Samsung TVs: CPU, memory, codecs, focus, remote keys, secure storage and network behavior.

The detailed sanitized transport measurements are in `tizen-live-performance.json`. These PC timings are observations, not TV performance guarantees.

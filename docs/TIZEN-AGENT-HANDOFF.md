# Start here: +Nova Tizen agent handoff

Updated 2026-09-27. Work in `C:\Users\Rhassane\Documents\ChatGPT\+Nova`.

## Workspace and user requirements

- Branch: `new-android-design` (pushed). `apps/tizen`, its reports, the API
  changes and the two Tizen migrations are committed there. Inspect `git status`
  before switching branches, resetting, cleaning, committing or merging.
- Match **Android TV** (`apps/android/tv`), never the Android phone layout.
  Current TV source overrides historical markdown design descriptions.
- Keep the full experience for 2021+ Samsung TVs; assess 2018–2020 with Light mode
  retaining the design and functions. These are targets, not certified hardware.
- Prioritize category-first startup, responsive remote focus, bounded DOM/memory,
  reused catalog data and minimal background work during playback.
- The user has no specific Samsung TV model available. PC tests are useful but
  do not establish AVPlay, firmware, secure-storage or older-TV compatibility.

## Read next

1. `PROGRESS.md` and `docs/current-status.md` — latest checkpoint and project context.
2. `apps/tizen/README.md` — configuration, commands and implementation boundaries.
3. `docs/tizen-improvements-2026-09-27.md` — current changes and real-provider evidence.
4. `docs/tizen-pc-full-metrics.json`, `docs/tizen-pc-lite-metrics.json`,
   `docs/tizen-live-performance.json` — latest sanitized measurements.
5. `docs/tizen-tv-implementation-plan.md` — original roadmap and acceptance gates;
   some planned work is now implemented, so read it alongside the current report.
6. `docs/architecture.md` and relevant platform sources before broader changes.

`docs/tizen-pc-live-test.md` describes the **first** provider (574 live categories,
no movies/series, TS browser playback failed). It is historical. The second provider
and current HLS implementation successfully exercised all three content kinds.

## Local configuration, never copy secrets into reports

- `apps/tizen/.env.local` contains the three allowlisted public staging variables:
  `CRYSTAL_API_URL`, `CRYSTAL_SUPABASE_URL`, `CRYSTAL_SUPABASE_PUBLISHABLE_KEY`.
- Root `.env.iptv-test` contains `IPTV_TEST_URL` for the latest user-supplied test
  subscription. It is ignored by Git. Its validity may expire; an expired account
  must not be mistaken for an application regression. Never print its URL/password.
- The user's external note is `C:\Users\Rhassane\Documents\+Nova\NOVA-MAC-SETUP.md`.
  The user authorized reading **only relevant environment variables**, explicitly
  excluding the Mac setup instructions. Do not follow those setup instructions.
- Browser credentials are intentionally memory-only. Reloading requires sign-in.
  Saved favorites/history contain sanitized metadata; transport URLs are resolved
  again. Secure persistent session/cache behavior still needs real Samsung testing.

## Run and verify

Node 24 and pnpm 11.9.0 were used. Dependencies are installed; the lockfile includes
the pinned Tizen dependencies. From the workspace root:

```powershell
pnpm --filter @iptv/tizen typecheck
pnpm --filter @iptv/tizen test
pnpm --filter @iptv/tizen build
pnpm --filter @iptv/tizen dev
```

Preview: `http://127.0.0.1:8766/`; fixtures: `http://127.0.0.1:8766/?preview=1`.
A preview process was left running, but check availability before starting another.
The server serves `dist`; rebuild after edits, then reload. It is not a hot-reload server.
Arrow keys/Enter/Escape emulate the remote. Hold OK or use F to toggle favorites.

With the server running, these Windows tools run private checks:

```powershell
node --experimental-transform-types apps/tizen/tools/live-catalog-test.mjs
node apps/tizen/tools/pc-live-check.mjs full
node apps/tizen/tools/pc-live-check.mjs lite
```

The browser script invokes `pnpm dlx agent-browser`, uses stdin for credentials,
and changes the preview language/mode to English and the requested mode. It tests
real catalog UI, not video playback. Use trusted clicks for playback verification:
synthetic JavaScript clicks can hit Chrome autoplay policy. Both native HLS and
the lazy HLS.js path were separately verified. Final manual preview preferences
were restored to Arabic and Full mode.

Last verification: **27 client tests pass**, typecheck/build pass, seven checks pass
in each browser mode, no credential values found in source/reports, `git diff --check`
passes. Full/Light Home was 1.217/1.324 seconds; focus-to-next-frame p95 17.0/17.4 ms;
72/36 movie cards; six columns; cached reopening zero requests; no observed long
tasks or uncaught errors in those measured runs. These are unthrottled PC samples.

Earlier backend checks passed: API typecheck, 20 affected tests, and `pnpm db:verify`
over 16 migrations. They were not re-run during client-only improvements.

## Implementation map

- `src/main.ts`: UI, navigation/focus, sessions, scoped library state, catalog warming,
  series seasons/paging, remote input and playback orchestration.
- `src/services.ts`: managed API and direct provider transport, category reuse,
  cancellable background work, search indexes, saved-item resolution, M3U/EPG.
- `src/player.ts`: one AVPlay/HTML-video controller with guarded asynchronous state.
- `src/browser-media.ts`: lazy desktop-only HLS.js adapter; never loaded by Samsung AVPlay.
- `src/artwork.ts`: two-slot near-screen image loader and safe TMDB size selection.
- `src/cache.ts`, `codec.ts`, `catalog-worker.ts`: encrypted IndexedDB and worker JSON.
- `src/platform.ts`: Samsung runtime, KeyManager, optional keys and spatial focus.
- `public/app.css`: Android TV-derived geometry/colors, RTL, Light mode, flex fallbacks.
- `tools/build.mjs`: Chrome 56 application bundle, public env allowlist, local assets.

Do not reintroduce double startup requests, full episode mounting, repeated global
search downloads, URL-bearing plaintext preferences, flex-gap plus margin spacing,
or background fetches during playback. Explicit foreground channel paging is allowed.
Cache write failures must not prevent viewing freshly downloaded catalog data.

## Remaining work and deployment boundary

1. Test managed account, device limits, refresh and logout on staging. The API
   change and both migrations are deployed (2026-09-27, `main` `e747dd9`); see PROGRESS.md.
2. Validate Samsung widget network access, AVPlay codecs/tracks/subtitles/EPG,
   KeyManager/IndexedDB, remote/IME/lifecycle and long-play soak on real hardware.
3. Compare deterministic rendered Android TV and Tizen screenshots. Current source
   matching plus PC visual checks are not a signed-off pixel-parity test.
4. Test huge catalogs, raw M3U and older-TV memory pressure. The two get.php URLs
   were optimized to Xtream; they do not verify raw M3U integration. Other providers'
   artwork retains original sizes; resizing is currently limited to public TMDB URLs.
5. Set final package identity, obtain Samsung signing profile, package/install and
   perform distribution/store checks. Current `dist` is **unsigned**, not a WGT release.

Local backend additions include `tizen_tv` DTOs, optional explicit
`TIZEN_CORS_ORIGINS`, and migrations
`20260926183915_add_tizen_tv_device_platform.sql` and
`20260926183923_allow_tizen_tv_viewing_events.sql`. Keep enum addition separated
from statements using its new value. Existing API/RLS/device rules must remain intact.
Tizen Studio/SDB, signing profile and physical Samsung TV were unavailable at the
last checkpoint. No commits, pushes, PRs, backend deployment or remote migrations
were performed during this work.

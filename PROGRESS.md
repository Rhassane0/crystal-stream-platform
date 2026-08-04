# Crystal Stream Progress

## Completed Tasks
- Built the current web prototype around `apps/web/public/crystal-stream.html` with pages for downloads, manage playlist/device activation, support, legal, and contact.
- Added Android mobile prototype using a WebView that loads `apps/android/app/src/main/assets/crystal_stream_mobile.html`.
- Added device identity logic so each Android install exposes a stable Virtual MAC and Device Key.
- Added backend device activation foundation with API routes for device bootstrap, activation, and session polling.
- Added Supabase/Postgres migration and fake seed data for testing subscription activation without real IPTV credentials.
- Verified core DB/API activation flow with fake data and confirmed the emulator can run the mobile UI.

## Current State
- Branch: `codex/device-activation-foundation`.
- Not pushed yet; user requested keeping `main` intact until current work is reviewed.
- Modified/new areas:
  - `apps/web/public/crystal-stream.html`: web template with manage playlist/device activation changes.
  - `apps/web/public/crystal-stream-mobile.html`: browser preview of mobile UI.
  - `apps/android/app/src/main/assets/crystal_stream_mobile.html`: actual Android WebView mobile UI.
  - `apps/android/app/src/main/java/com/example/mediaplayer/MainActivity.kt`: loads mobile UI, injects device identity, polls API.
  - `apps/android/app/src/main/java/com/example/mediaplayer/device/`: stable device identity generation.
  - `apps/api/src/devices/`: backend activation/session logic.
  - `supabase/migrations/20260803195540_device_activation_foundation.sql`: device activation schema.
  - `supabase/seed.sql`: fake test IPTV subscription data.

## Next Steps
- Review and test the current website/mobile UI with the user, then commit only after approval.
- Replace static mobile playlist/player demo with real API-backed content flow and real player integration.

## Active Context
- Website runs with: `pnpm --filter @iptv/web dev` then open `http://localhost:3000`.
- API runs with: `$env:ALLOW_DEMO_AUTH="true"` then `pnpm --filter @iptv/api dev`.
- Local DB runs with: `pnpm supabase start --ignore-health-check`.
- Device activation endpoints:
  - `POST /v1/devices/bootstrap`
  - `POST /v1/device-activations`
  - `POST /v1/device-sessions`
- Business rule: one active device per subscription; activating another device should disconnect the first.
- Mobile app currently has visual fake Live TV / Movies / Series data; real Xtream/M3U parsing and Media3/ExoPlayer playback are not implemented yet.
- Keep fake data for now; do not use real IPTV subscription data until the flow is validated.

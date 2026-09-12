# +Nova runbook

This is the complete local workflow for the +Nova platform on Windows. It is intentionally split into a no-Docker UI preview, the full JavaScript/Supabase stack, and Android clients. Use only IPTV sources that you own or are licensed to test; never paste provider credentials into Git, screenshots, issue trackers, or chat logs.

## 1. Prerequisites

- Windows 10/11, Git, Node.js 24+, pnpm 11.9, and JDK 17 or 21.
- Docker Desktop using the Linux engine for the API/Supabase stack.
- Android Studio with SDK Platform 35+, Platform Tools, Emulator, and an x86_64 Google APIs image. A leanback/Android TV AVD or physical TV is required for the TV client.

From PowerShell:

```powershell
corepack enable
corepack prepare pnpm@11.9.0 --activate
git clone https://github.com/Rhassane0/crystal-stream-platform.git
Set-Location crystal-stream-platform
pnpm install --frozen-lockfile
```

## 2. UI-only preview (no Docker)

This starts the customer website and its legacy static browser mobile mock. It does not provide the current native authentication/player behavior, API authentication, catalog ingestion, or Supabase; use an Android build for authoritative app testing.

```powershell
pnpm --filter @iptv/web dev
```

Open `http://localhost:3000` and `http://localhost:3000/mobile-preview`.

To run the admin UI separately:

```powershell
pnpm --filter @iptv/admin dev
```

Open `http://localhost:3001`.

## 3. Full local stack

Create a local-only environment file. Never copy production secrets or real customer/provider data into it.

```powershell
Copy-Item .env.example .env
```

Before starting the API, fill the local encryption/fingerprint values in `.env` with two different random values. Keep payments and email disabled for local work (`PAYMENT_PROVIDER=disabled`, `EMAIL_PROVIDER=disabled`). `ALLOW_DEMO_AUTH=true` is allowed only for local fixture testing and must remain false in production.

Start and seed Supabase:

```powershell
pnpm supabase start
pnpm supabase status
pnpm supabase db reset
```

Use the local Supabase URL, anon/publishable key, service key, and JWT/JWKS values reported by `pnpm supabase status` to complete the corresponding `.env` entries. The expected local database URL is `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.

Start all JavaScript services in one terminal:

```powershell
pnpm dev
```

This runs:

- customer web: `http://localhost:3000`
- admin web: `http://localhost:3001`
- API/Swagger: `http://localhost:3002` (Swagger is available only when `ENABLE_SWAGGER=true`)
- Supabase services: use the URLs printed by `pnpm supabase status`

For easier debugging, run each service in its own terminal instead:

```powershell
pnpm --filter @iptv/api dev
pnpm --filter @iptv/web dev
pnpm --filter @iptv/admin dev
```

## 4. Android mobile

Set the API URL for a debug emulator build (the default is `http://10.0.2.2:3002`):

```powershell
Set-Location apps/android
.\gradlew.bat :app:assembleDebug -PCRYSTAL_API_URL=http://10.0.2.2:3002
```

Start a responsive Android phone AVD, then install:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb install -r app\build\outputs\apk\debug\app-debug.apk
& $adb shell am start -n com.example.mediaplayer/.MainActivity
```

The mobile client has two provider paths:

1. **+Nova account:** enter the same Supabase email/password used on the website. The client silently passes its installation identity to `POST /v1/mobile/session`; the API selects the active subscription, enforces its device limit, and issues protected player credentials.
2. **Personal Xtream or M3U:** enter a valid host/username/password or direct M3U URL. The Android client contacts that provider directly, normalizes its catalog, and keeps credentials out of the +Nova API.

Both paths remain available in distributed debug APKs. +Nova account/API traffic uses HTTPS; a personal provider may still use HTTP when that legacy service requires it.

## 5. Android TV

Build the native remote-first TV client:

```powershell
Set-Location apps/android
.\gradlew.bat :tv:assembleDebug -PCRYSTAL_API_URL=http://10.0.2.2:3002
```

Install `tv\build\outputs\apk\debug\tv-debug.apk` on a leanback AVD or Android TV device. The TV client uses the same +Nova account and silent installation-binding flow as mobile, retains personal Xtream/M3U login, separates Live TV/Movies/Series packages, and plays selected streams with Media3. Remote-focus behavior must be checked on TV hardware; a phone AVD is not a substitute.

## 6. Verification commands

Run from the repository root:

```powershell
pnpm db:verify
pnpm --filter @iptv/api typecheck
pnpm --filter @iptv/web typecheck
pnpm --filter @iptv/api test -- --runInBand
pnpm --filter @iptv/api test:e2e -- --runInBand
pnpm --filter @iptv/api build
pnpm --filter @iptv/web build
Set-Location apps/android
.\gradlew.bat testDebugUnitTest :app:assembleDebug :tv:assembleDebug
```

The repository-wide API lint currently contains older cleanup findings. For the IPTV changes, lint the changed files directly:

```powershell
Set-Location apps/api
pnpm exec eslint src/iptv/catalog.service.ts src/iptv/domain/catalog.ts src/iptv/iptv.controller.ts src/iptv/xtream-provider.adapter.ts
```

## 7. Managed account smoke test

Use the local stack and a local fulfilled subscription fixture only:

- Email: `demo@crystal-stream.invalid`
- Password: `LocalDemo!2026`

These credentials are deliberately fake, local-only seed data and must never be reused in production.

1. Ensure the account owns a fulfilled, unexpired subscription.
2. Sign in on mobile or TV with the same account email/password.
3. Confirm the device is registered silently and appears in the website account view.
4. Confirm a player session is issued, the catalog is returned, and a native stream starts.
5. Repeat on a second device to verify the plan limit and explicit HTTP 409 message.

If session issuance fails, check Docker/Supabase health, `.env` values, API logs, and whether the subscription is fulfilled and unexpired. An account with no active subscription returns HTTP 404 and the apps instruct the customer to purchase one.

## 8. Common problems

- **`Cannot reach the local API`:** start the API on port 3002, use `10.0.2.2` from an Android emulator, and use the computer's LAN address from a physical TV.
- **Empty or failed M3U preview:** try the provider's Xtream credentials. Some hosts return a nonstandard `get.php` response; the API can fall back to Xtream when credentials are embedded in the URL. A raw M3U must contain a standards-compliant `#EXTM3U`/`#EXTINF` body.
- **Provider URL rejected:** development blocks private/loopback/link-local targets by default. Only set `IPTV_ALLOW_PRIVATE_NETWORKS=true` for an intentional non-production LAN test.
- **Slow or black emulator playback:** goldfish GPU/codec stalls are an emulator limitation. Validate startup, buffering, and dropped frames on real ARM Android hardware before release.
- **Supabase cannot start:** Docker Desktop must be fully running with Linux containers enabled; rerun `pnpm supabase status` before restarting the API.

## 9. Stop and reset

Stop `pnpm dev` with `Ctrl+C`. To stop Supabase without deleting data:

```powershell
pnpm supabase stop
```

To recreate local schema and fixture data:

```powershell
pnpm supabase db reset
```

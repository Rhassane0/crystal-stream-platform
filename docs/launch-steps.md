# Crystal Stream staging launch steps

Use these steps to test the hosted staging system. Docker, local Supabase, the
Nest API, and the Next.js development server do not need to be running.

## Hosted services

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- API readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`
- Mobile APK: `https://crystal-stream-staging-web.vercel.app/downloads/crystal-stream-mobile-debug.apk`
- Android TV APK: `https://crystal-stream-staging-web.vercel.app/downloads/crystal-stream-tv-debug.apk`
- Database/Auth: hosted Supabase project `crystal-stream-staging`
- Sessions/cache: Vercel Marketplace Redis, free 30 MB plan in `dub1`

The website is deliberately blocked from search indexing while it is a test.
Use only licensed test playlists. Never commit provider credentials or staging
keys.

## 1. Check the cloud services

```powershell
Invoke-RestMethod "https://crystal-stream-staging-api.vercel.app/v1/health/ready"
Start-Process "https://crystal-stream-staging-web.vercel.app/manage-playlist"
```

Readiness must report `status: ready`, `database: available`, and Redis as the
session backend.

## 2. Test the website account flow

1. Open the manage-playlist URL above.
2. Create a new hosted staging account or sign in with an existing hosted user.
3. Confirm the email if Supabase email confirmation is enabled.
4. Open the dashboard and device activation page.

The former local test user is not in hosted Supabase. Hosted business tables
also start empty, so managed activation requires a staging subscription fixture
or the future checkout/fulfillment flow.

Before testing email confirmation or password recovery, add these entries under
Supabase Dashboard > Authentication > URL Configuration:

```text
Site URL: https://crystal-stream-staging-web.vercel.app
Redirect URL: https://crystal-stream-staging-web.vercel.app/**
```

## 3. Install the mobile APK

The current APK already contains the hosted API URL, hosted Supabase public
settings, and the temporary staging preview key. It does not need this source
repository or any process running on this PC.

APK:

```text
apps/android/app/build/outputs/apk/debug/app-debug.apk
```

Install with ADB when the phone is connected by USB debugging:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb install -r "C:\Users\Rhassane\Documents\media player\apps\android\app\build\outputs\apk\debug\app-debug.apk"
```

On another PC, copy only the APK and install it normally or use that PC's ADB.

## 4. Install the Android TV APK

TV APK:

```text
apps/android/tv/build/outputs/apk/debug/tv-debug.apk
```

Install with ADB:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb install -r "C:\Users\Rhassane\Documents\media player\apps\android\tv\build\outputs\apk\debug\tv-debug.apk"
```

An emulator can confirm navigation, but codec support, playback smoothness,
remote focus, and performance must be judged on real ARM phone/TV hardware.

## 5. Local development when needed

Hosted staging remains online without this PC. Run local services only when
developing or debugging code:

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player"
pnpm --filter @iptv/api dev
pnpm --filter @iptv/web dev
```

Docker is optional for local Supabase isolation and migration testing. It is not
required to use hosted staging.

## 6. End the temporary IPTV test

After real-device playlist testing:

1. Set `IPTV_REMOTE_PREVIEW_ENABLED=false` in the Vercel API project.
2. Delete or rotate `IPTV_REMOTE_PREVIEW_KEY`.
3. Redeploy the API and rebuild the debug APKs if another test key is needed.
4. Keep the website `noindex` until licensing, legal copy, security review, and
   client approval are complete.

# +Nova staging launch steps

Use these steps to test the hosted staging system. Docker, local Supabase, the
Nest API, and the Next.js development server do not need to be running.

## Hosted services

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- API readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`
- Mobile APK: `https://kccccpvtzuurxjfttkry.supabase.co/storage/v1/object/public/app-downloads/crystal-stream-mobile-debug.apk`
- Android TV APK: `https://kccccpvtzuurxjfttkry.supabase.co/storage/v1/object/public/app-downloads/crystal-stream-tv-debug.apk`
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
4. Open the dashboard and confirm the subscription/device summary.

Managed mobile/TV login requires an active staging subscription. A valid account
without one is authenticated but receives a purchase-subscription instruction.

### Stripe sandbox purchase

The staging dashboard now exposes a Stripe sandbox button only when the signed-in
account has no subscription. It never performs a live charge.

1. Sign in at `https://crystal-stream-staging-web.vercel.app/manage-playlist`.
2. Open the dashboard and select **Stripe sandbox payment — no real charge**.
3. On Stripe Checkout, use test card `4242 4242 4242 4242`, any future expiry,
   any three-digit CVC, and valid-looking billing details.
4. After Stripe redirects to the dashboard, wait for the fulfilled subscription
   to appear. Both the signed webhook and authenticated return confirmation are
   idempotent, so either may complete first without creating duplicates.
5. Do not expect or request managed Xtream/M3U credentials. They remain encrypted
   in the server-only private inventory. Sign into mobile/TV with the same +Nova
   email/password; the device is registered silently and the plan limit is
   enforced automatically.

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

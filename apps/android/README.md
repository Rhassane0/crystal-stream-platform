# Android clients

Native Kotlin clients for Android Mobile and Android TV. The application IDs are placeholders until the final brand and owned domain are confirmed; they must be finalized before any store release.

## Modules

- `app`: touch-first Android Mobile application.
- `tv`: remote-first Android TV application using Compose for TV.
- `core:model`: shared serializable account, activation, playlist, and channel models.
- `core:network`: hardened backend client and endpoint policy.
- `core:player`: shared Media3/ExoPlayer engine with HLS/DASH support, buffered native playback, metadata, and resume positioning. The mobile shell adds provider-scoped favorites, resume progress, embedded audio/subtitle selection, aspect controls, and Xtream short-EPG display; the TV shell uses the same engine with a native remote-friendly player surface.

## Shared account flow

Mobile and TV authenticate with the same +Nova Supabase email/password account. The installation identifier is sent silently to `POST /v1/mobile/session`; the API registers/re-verifies the device, enforces the active plan's device limit, and issues rotating player credentials. Account refresh tokens and remembered TV provider credentials are encrypted with Android Keystore. The current account flow does not display Virtual MAC or Device Key.

Both clients retain independent personal Xtream and direct-M3U entry. The `tv` module is a native Compose for TV client rather than a WebView wrapper and separates normalized Live TV, Movies, and Series packages. Series selection resolves a remote-friendly episode grid before native playback. Navigation targets, cards, episodes, Settings actions, and player controls are focusable with a TV remote.

The connection-screen focus path was smoke-tested on an Android 16 1080p Leanback AVD with real D-pad key events. Physical Android TV hardware is still required for final remote, codec, and long-playback validation.

The debug build defaults to `http://10.0.2.2:3002`; pass `-PCRYSTAL_API_URL=https://your-api.example.com` for a deployed API. Managed account login requires the API/Supabase/Redis deployment and a fulfilled subscription.

## Security defaults

- +Nova account/API endpoints must use HTTPS. Distributed builds permit cleartext only because some user-supplied IPTV provider endpoints still require HTTP.
- Backend URLs cannot contain embedded credentials.
- API error bodies and IPTV credentials must never be logged.
- App backup is disabled because device sessions and playlist credentials are sensitive.
- Remembered account/provider credentials use Android Keystore-backed encrypted storage.

Many legacy IPTV providers expose only cleartext HTTP endpoints. That provider traffic can expose usernames, passwords, and viewing activity on the network. Keep +Nova backend tokens isolated from provider requests and prefer HTTPS providers whenever available.

## Build

```powershell
.\gradlew.bat testDebugUnitTest :app:assembleDebug :tv:assembleDebug
```

The SDK location belongs in the ignored `local.properties` file. Never commit signing keys or production endpoints.

## Run the mobile app on an emulator

1. Open this `apps/android` directory in Android Studio.
2. In Device Manager, create a Pixel phone using API 35 or newer with a Google APIs x86_64 image.
3. Cold boot the emulator and wait until the Android launcher is responsive.
4. Select the `app` run configuration and press Run.

The first boot may show only the dark background for up to a minute while Google WebView initializes. The mobile HTML and brand logo are packaged in the APK; internet access is still needed for the prototype's remote fonts, icons, and poster images.

### Command-line install fallback

Some fresh Android 15 emulators reject Gradle's streamed install with an empty error. Build the APK, then use a non-streamed package-manager install:

```powershell
Set-Location apps/android
.\gradlew.bat :app:assembleDebug

$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb push app\build\outputs\apk\debug\app-debug.apk /data/local/tmp/crystal-stream.apk
& $adb shell pm install -r /data/local/tmp/crystal-stream.apk
& $adb shell am start -n com.example.mediaplayer/.MainActivity
```

If an AVD remains stuck before the launcher appears, delete it in Android Studio Device Manager and recreate it there. Do not reuse a manually generated AVD whose `config.ini` contains placeholder values such as `<build>` or `<temp>`.

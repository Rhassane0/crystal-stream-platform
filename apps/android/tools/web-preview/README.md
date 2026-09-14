# WebView UI preview (no Android build needed)

Serves `apps/android/app/src/main/assets` with a fake `CrystalPlayer` bridge and
a fake catalog so the phone UI can be reviewed in a desktop browser.

```powershell
node apps/android/tools/web-preview/server.js
# then open http://localhost:8765/mock/phone.html  (two phone frames)
# or     http://localhost:8765/                    (single full page)
# add #login to the URL to land on the sign-in screen
```

`mock.js` is the only place that talks to `window.*` callbacks; it mirrors the
real payload shapes documented in `assets/js/bridge.js`. Nothing here ships in
the APK.

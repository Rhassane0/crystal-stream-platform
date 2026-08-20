# Crystal Stream staging deployment

This runbook deploys two separate Vercel projects from the monorepo:

- `crystal-stream-staging-web`, rooted at `apps/web`
- `crystal-stream-staging-api`, rooted at `apps/api`

Hosted Supabase remains the database and Auth provider. A managed Redis database is required for device sessions, rate limits, and catalog caching.

## Current staging deployment (2026-08-20)

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- Redis: `crystal-stream-staging-cache`, free 30 MB RAM plan in `dub1`
- API workers: disabled; request-driven synchronous catalog refresh remains enabled
- Verification: database and Redis readiness pass; production CORS and no-index headers pass

These are production aliases inside staging-only Vercel projects. They are not
the client's final production environment.

## Architecture decision

Vercel is appropriate for the Next.js website and for a temporary NestJS staging API. The API runs as one request-driven Vercel Function, so its timer-based catalog/payment/notification workers must be disabled. Catalog requests can still refresh synchronously on cache misses.

For a later production launch, either move workers into durable queue/cron consumers or deploy the API and workers on a long-running container service.

## Safety rules

- Never upload `.env` or `.env.iptv-test`.
- Never expose `DATABASE_URL`, Supabase secret keys, Redis credentials, encryption keys, or IPTV credentials through `NEXT_PUBLIC_*` variables.
- The temporary remote IPTV preview key is embedded only in a debug APK. Rotate or delete it immediately after testing.
- Keep `IPTV_REMOTE_PREVIEW_ENABLED=false` for release builds and production customer traffic.
- The staging website sends `X-Robots-Tag: noindex, nofollow, noarchive`, publishes a blocking `robots.txt`, and uses only local Crystal Stream artwork.
- Use only IPTV sources and artwork that the operator owns or is licensed to test.

## 1. Connect the correct Vercel account

The Vercel workspace must belong to Rhassane or the client. Do not deploy this project into an unrelated organization.

Install/run a pinned CLI without adding it to the repository:

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player"
pnpm dlx vercel@59.1.4 login
```

## 2. Create managed Redis

The staging resource is already provisioned and connected to the API project.
Vercel injects its `REDIS_URL`; do not expose it to the web project.

## 3. API project settings

Set the Vercel project root directory to `apps/api`. Configure these server-only staging variables in the Vercel dashboard:

```text
NODE_ENV=production
WEB_ORIGIN=https://<staging-web-domain>
ADMIN_ORIGIN=https://<staging-web-domain>
DATABASE_URL=<hosted-Supabase-session-pooler-URL>
DB_POOL_MAX=2
DB_QUERY_TIMEOUT_MS=15000
DB_LOCK_TIMEOUT_MS=5000
REDIS_URL=<managed-rediss-URL>
PLAYER_SESSION_TTL_SECONDS=120
BACKGROUND_WORKERS_ENABLED=false
SUPABASE_URL=https://kccccpvtzuurxjfttkry.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_JWKS_URL=https://kccccpvtzuurxjfttkry.supabase.co/auth/v1/.well-known/jwks.json
IPTV_ENCRYPTION_KEY=<staging-encryption-key>
IPTV_FINGERPRINT_KEY=<different-staging-fingerprint-key>
ALLOW_DEMO_AUTH=false
ENABLE_SWAGGER=false
PAYMENT_PROVIDER=disabled
EMAIL_PROVIDER=disabled
IPTV_REMOTE_PREVIEW_ENABLED=true
IPTV_REMOTE_PREVIEW_KEY=<temporary-random-32-byte-key>
```

Do not configure `SUPABASE_JWT_SECRET` in production mode. The API verifies hosted Supabase JWTs through JWKS.

## 4. Deploy the staging API

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player\apps\api"
pnpm dlx vercel@59.1.4 link
pnpm dlx vercel@59.1.4 deploy --prod
```

Verify:

```powershell
Invoke-RestMethod "https://crystal-stream-staging-api.vercel.app/v1/health/ready"
```

Expected status: `ready`, database `available`, and Redis configured/available.

## 5. Web project settings

Set the second Vercel project's root directory to `apps/web`. Configure these browser-safe values:

```text
NEXT_PUBLIC_SITE_URL=https://<staging-web-domain>
NEXT_PUBLIC_API_URL=https://<staging-api-domain>
NEXT_PUBLIC_SUPABASE_URL=https://kccccpvtzuurxjfttkry.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
```

Configure the TMDB read token separately as a sensitive, server-only value:

```text
TMDB_READ_ACCESS_TOKEN=<TMDB-v4-read-token>
```

Never prefix the TMDB token with `NEXT_PUBLIC_`.

## 6. Deploy the staging website

The downloadable debug APKs are deliberately ignored by Git because they may
contain a temporary staging preview key. Build them using section 7, then copy
the verified artifacts into the website immediately before a manual Vercel
deployment:

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player"
New-Item -ItemType Directory -Force -Path "apps/web/public/downloads" | Out-Null
Copy-Item "apps/android/app/build/outputs/apk/debug/app-debug.apk" `
  "apps/web/public/downloads/crystal-stream-mobile-debug.apk" -Force
Copy-Item "apps/android/tv/build/outputs/apk/debug/tv-debug.apk" `
  "apps/web/public/downloads/crystal-stream-tv-debug.apk" -Force
```

Do not force-add these files to Git. The checked-in `.vercelignore` permits the
manual Vercel CLI upload even though the repository-level `.gitignore` excludes
APK artifacts.

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player\apps\web"
pnpm dlx vercel@59.1.4 link
pnpm dlx vercel@59.1.4 deploy --prod
```

Add the staging web URL to Supabase Auth's allowed redirect URLs before testing signup, confirmation, or password recovery.

After deployment, verify both direct downloads:

```powershell
Invoke-WebRequest -Method Head "https://crystal-stream-staging-web.vercel.app/downloads/crystal-stream-mobile-debug.apk"
Invoke-WebRequest -Method Head "https://crystal-stream-staging-web.vercel.app/downloads/crystal-stream-tv-debug.apk"
```

## 7. Build a temporary staging APK

Use the same temporary preview key configured on the API. It is intentionally not committed and must be rotated after the test.

```powershell
Set-Location "C:\Users\Rhassane\Documents\media player\apps\android"
.\gradlew.bat :app:assembleDebug `
  -PCRYSTAL_API_URL=https://<staging-api-domain> `
  -PCRYSTAL_SUPABASE_URL=https://kccccpvtzuurxjfttkry.supabase.co `
  -PCRYSTAL_SUPABASE_PUBLISHABLE_KEY=<publishable-key> `
  -PCRYSTAL_STAGING_PREVIEW_KEY=<temporary-preview-key>
```

The APK is written to `apps/android/app/build/outputs/apk/debug/app-debug.apk`.

Build Android TV with the same public API URL and temporary key:

```powershell
.\gradlew.bat :tv:assembleDebug `
  -PCRYSTAL_API_URL=https://<staging-api-domain> `
  -PCRYSTAL_STAGING_PREVIEW_KEY=<temporary-preview-key>
```

## 8. End the staging test

1. Set `IPTV_REMOTE_PREVIEW_ENABLED=false` in the API project.
2. Delete or rotate `IPTV_REMOTE_PREVIEW_KEY`.
3. Remove any temporary provider credential from staging.
4. Redeploy the API.
5. Keep the website `noindex` until legal copy, licensing evidence, domain ownership, and client approval are complete.

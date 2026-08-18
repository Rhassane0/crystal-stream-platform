# Crystal Stream Platform

Arabic-first foundation for a licensed IPTV subscription platform and player. This repository contains the customer website, administration dashboard, backend API, Supabase/PostgreSQL schema, and Android Mobile/TV clients.

> This codebase must only be used with content and distribution rights owned or licensed by the operator. No live IPTV credentials, payment keys, signing keys, or customer data belong in Git.

## Repository layout

| Path | Technology | Purpose |
| --- | --- | --- |
| `apps/web` | Next.js 16, React 19, TypeScript | Customer website and browser previews |
| `apps/admin` | Next.js 16, React 19, TypeScript | Private operations dashboard foundation |
| `apps/api` | NestJS 11, Fastify, TypeScript | Accounts, orders, inventory, device activation, and fulfillment |
| `apps/android/app` | Kotlin, Android WebView, Compose modules | Android mobile player prototype |
| `apps/android/tv` | Kotlin, Compose for TV, Media3 | Remote-first Android TV client |
| `supabase` | PostgreSQL migrations and local Supabase | Secure application data model |
| `docs` | Markdown | Architecture, setup, distribution, and project status |

## Quick UI preview (no Docker required)

Install [Node.js 24 or newer](https://nodejs.org/) and enable pnpm, then run:

```powershell
corepack enable
corepack prepare pnpm@11.9.0 --activate
pnpm install --frozen-lockfile
pnpm --filter @iptv/web dev
```

Open:

- `http://localhost:3000` — Crystal Stream customer website
- `http://localhost:3000/mobile-preview` — interactive mobile-player preview in the browser

Stop the server with `Ctrl+C`.

## Full local stack

Docker Desktop must be open and its Linux engine must be running.

```powershell
Copy-Item .env.example .env
# Fill local-only Stripe/Resend/provider values in `.env`; it is ignored by Git.
pnpm supabase start
pnpm supabase db reset
pnpm dev
```

Local services:

- Customer web: `http://localhost:3000`
- Admin: `http://localhost:3001`
- API and Swagger: `http://localhost:3002`
- Supabase Studio: shown by `pnpm supabase status`

The example environment file contains no usable secrets. Generate unique encryption and signing keys before testing credential fulfillment. For Stripe local webhooks, run `stripe listen --forward-to localhost:3002/v1/payments/webhook` and put its `whsec_...` value in `.env` as `STRIPE_WEBHOOK_SECRET`. Supabase local Auth captures signup-confirmation and password-reset mail in its local mail viewer; Resend SMTP/API is used for external delivery.

## Android mobile and TV clients

Open `apps/android` in Android Studio, let Gradle sync, create a phone emulator with API 35 or newer, select the `app` configuration, and press Run. The first emulator boot can take several minutes while Google WebView initializes.

The `tv` configuration is a native Compose for TV client. It bootstraps a stable Virtual MAC/device key, supports website-managed activation, previews Xtream and M3U providers, indexes Live TV/Movies/Series packages, and plays selected streams with the shared Media3 engine. Use a TV/leanback AVD or physical Android TV device for remote-focus QA.

Command-line build:

```powershell
Set-Location apps/android
.\gradlew.bat testDebugUnitTest :app:assembleDebug :tv:assembleDebug
```

Detailed emulator and installation troubleshooting is in [apps/android/README.md](apps/android/README.md).

## Verification

```powershell
pnpm db:verify
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Documentation

- [Current project status](docs/current-status.md)
- [Complete local runbook](docs/runbook.md)
- [Windows/new-PC setup](docs/local-development.md)
- [Architecture and security boundaries](docs/architecture.md)
- [Application distribution](docs/distribution.md)

## Important limitations

- Stripe webhook verification, idempotent payment recording, fulfillment-worker handoff, Resend subscription notices, Xtream/M3U adapters, catalog caching, native Media3 playback, provider-category paging, favorites/resume state, embedded audio/subtitle selection, Xtream short EPG, and the Live TV/Movies/Series catalog UI are connected in source. Managed device activation still requires a running Supabase/PostgreSQL stack and a fulfilled subscription.
- Valid Xtream credentials and standard credential-bearing M3U URLs are normalized through the same provider-neutral catalog contract. Providers whose `get.php` endpoint returns a nonstandard error may still work through the Xtream fallback, but a raw standards-compliant M3U host is still required to validate the standalone M3U parser against a second format.
- Large catalogs are paged by media kind/category, support bounded title/description/year search on the authenticated catalog endpoint, and the mobile UI caps mounted cards to reduce redraw cost. Capacity testing, outbound-firewall validation, and low-memory real-device validation remain release work. API-side provider URL checks reject private-network targets by default; production still needs an egress firewall to cover DNS changes between validation and connection.
- Xtream's public API exposes playable categories, not private panel bouquet/entitlement mappings; recreating an operator's exact package panel requires a provider export or an explicit mapping import.
- iOS and Apple TV source projects still need to be created on macOS with Xcode.
- The visual templates currently load some fonts/icons/posters from third-party CDNs. Production builds should self-host approved assets and compile Tailwind instead of using its browser CDN.

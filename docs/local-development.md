# Local development on a new Windows PC

## 1. Install prerequisites

- Git
- Node.js 24+
- Docker Desktop using Linux containers (optional; needed only for isolated
  local Supabase migration/seed testing)
- Android Studio, including Android SDK Platform 35+, Platform Tools, Emulator, and an x86_64 Google APIs system image
- JDK 17 or 21 (Android Studio's bundled JBR is sufficient)

Enable hardware virtualization in BIOS/UEFI and enable Windows Hypervisor Platform if the Android emulator requests it. iOS and Apple TV builds require a Mac with current Xcode and are not part of the Windows setup.

## 2. Clone and install

```powershell
git clone <repository-url>
Set-Location crystal-stream-platform
corepack enable
corepack prepare pnpm@11.9.0 --activate
pnpm install --frozen-lockfile
Copy-Item .env.example .env
```

Never copy a production `.env`, database dump, keystore, or IPTV credential into the repository.

## 3. Run only the UI previews

```powershell
pnpm --filter @iptv/web dev
```

Open `http://localhost:3000` and `http://localhost:3000/mobile-preview`. Docker is not required for these previews.

## 4. Run against hosted staging

The normal development path uses the configured hosted Supabase staging project.
Pull or set the approved development environment values outside Git, then run:

```powershell
pnpm dev
```

Do not substitute guessed local Supabase credentials when diagnosing hosted
authentication, subscription, Storage, or RLS behavior.

## 5. Optional isolated local Supabase

Open Docker Desktop and wait until it reports that the engine is running, then:

```powershell
pnpm supabase start
pnpm supabase db reset
pnpm supabase status
pnpm dev
```

If Supabase reports that `dockerDesktopLinuxEngine` cannot be found, Docker Desktop is closed or still starting. Start it, confirm Linux containers are enabled, wait for the engine, and rerun the command.

Never expose the local Supabase stack to the internet. Its development credentials are not production secrets or a hardened deployment.

## 6. Validate without Docker

```powershell
pnpm db:verify
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`db:verify` applies all migrations and seed data to an ephemeral PostgreSQL-compatible database, checks the schema, and confirms forced RLS.

## 7. Environment variables

For the optional isolated stack, use values from `pnpm supabase status`.
Generate independent random values for `IPTV_ENCRYPTION_KEY` and
`IPTV_FINGERPRINT_KEY`; never reuse one key for both purposes. Hosted staging
values and all secret keys must remain in approved secret stores, never Git.
Payment, WhatsApp, and email providers remain disabled until their server-side
integrations are implemented.

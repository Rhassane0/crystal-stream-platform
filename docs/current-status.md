# +Nova — current project status

Last reviewed: 2026-09-12

Branch: `main`

Status: hosted staging prototype; not production-ready or store-published.

This file is the current source of truth. `PROGRESS.md` starts with the same
current handoff and then preserves an explicitly historical implementation log.

## Hosted staging

- Website: `https://crystal-stream-staging-web.vercel.app`
- API: `https://crystal-stream-staging-api.vercel.app`
- Readiness: `https://crystal-stream-staging-api.vercel.app/v1/health/ready`
- Database/Auth and APK Storage: hosted Supabase project
  `kccccpvtzuurxjfttkry` (`crystal-stream-staging`).
- The website Downloads page links directly to the public `app-downloads`
  Supabase Storage objects for the current mobile and Android TV debug APKs.

## Authentication and devices

- Mobile and Android TV use the same +Nova Supabase email/password account.
- After authentication, `POST /v1/mobile/session` silently registers or
  re-verifies the installation identity, chooses an active paid subscription,
  enforces `plans.max_devices`, and returns short-lived player credentials.
- Player access tokens last 15 minutes. Rotating refresh tokens are stored only
  as hashes server-side, expire after at most 90 days, and never outlive the
  subscription. Supabase account refresh tokens are encrypted by Android
  Keystore so remembered accounts survive app restarts.
- A new device beyond the plan limit returns HTTP 409; it is not silently
  substituted for another device. An account without an active subscription
  returns HTTP 404 and the apps show a direct instruction to purchase one.
- Virtual MAC/Device Key bootstrap, activation, and session endpoints remain
  only for legacy-client compatibility. They are not shown in the current
  mobile or TV account-login flow.
- Personal Xtream and direct-M3U tabs remain available on both Android clients.
  Those connections go directly from the device to the provider and do not send
  provider credentials through the +Nova API.

## Catalog, discovery, and playback

- Xtream and bounded M3U ingestion normalize Live TV, Movies, Series,
  categories, episodes, short EPG, artwork, and stream references.
- Recently Added uses the durable first-discovered timestamp, not provider or
  manual ordering.
- Trending uses rolling starts, distinct viewers, watch time, completions, and
  recency decay. Popular Live is based on the same real viewing events.
- Recommended for You V1 uses the signed-in account's 180-day category/genre
  affinity, watch time, and completions, with diversity and already-watched
  penalties. Cold accounts fall back to activity-based Trending.
- Mobile and TV report authenticated, rate-limited playback checkpoints for
  `live`, `vod`, and `series`. The private event table accepts exactly those
  kinds and retains enabled + forced RLS.
- Room provides a bounded cached first paint; Redis is the hot distributed
  cache and private encrypted PostgreSQL catalog tables are the durable fallback.
- Media3 handles native live/VOD/episode playback. Mobile includes landscape
  playback, manual rotate, aspect, audio, subtitle, favorites, resume, retry,
  and picture-in-picture controls. TV uses a remote-focusable native player.
- Release APKs allow cleartext only for third-party IPTV providers that still
  require HTTP. +Nova account and API traffic remains HTTPS.

## Current Android UI state

- Branding is `+Nova`; the existing navy/gold logo design is retained.
- Mobile is Arabic-first with a persistent English switch. TV also defaults to
  Arabic and persists its English/Arabic choice.
- Home, Live, Movies, Series, Favorites, Recently Watched, search, notifications,
  package paging, View All, and bottom-navigation state are wired to runtime data.
- Live, Movies, and Series have dedicated cover heroes. Their header hides once
  content scrolls, matching Home. The fake HTML time/Wi-Fi/battery strip has been
  removed because native Android already owns system UI.
- The mobile login header keeps its +Nova wordmark adjacent to the logo in both
  RTL and LTR. The reconstructed search icon now has a transparent background.

## Security boundary

- Business data lives under `app_private`; no business tables are exposed in
  `public`. Private tables have RLS enabled and forced and are accessed only by
  the trusted API/worker boundary.
- Browser/native clients receive the Supabase URL and publishable key only.
  Supabase secret/service keys, database URLs, IPTV credentials, payment keys,
  signing keys, and customer data must never be committed or embedded in APKs.
- IPTV credential payloads and durable catalog stream URLs use purpose-bound
  AES-256-GCM encryption. Session/token database values are hashed.

## Verified release state

- Content discovery V2 and the live-viewing migration are applied on hosted
  Supabase. The `content_viewing_events_kind_check` constraint permits
  `live`, `vod`, and `series`; RLS and forced RLS both verify as true.
- Temporary exact-object APK upload policies were removed and the follow-up
  policy query returned zero rows.
- The hosted API liveness/readiness endpoints and Downloads page return HTTP 200.
- The 2026-09-11 mobile and TV Storage objects matched their local SHA-256
  hashes, and the mobile APK was installed on `NPlayer_Android15`.

## Remaining release work

- Physical Android phone/TV remote, codec, rotation, low-memory, and long-playback
  testing; a second standards-compliant raw-M3U/XMLTV provider test.
- Dedicated continuously running catalog worker hosting, outbound egress/DNS
  rebinding controls, production monitoring/backups, capacity/load testing, and
  playback-bound `max_connections` leases.
- Production payment/refund/reconciliation workflows and protected admin
  inventory operations.
- Final package IDs, signing, self-hosted approved visual assets, legal/licensing
  approval, and production secret rotation.
- Native iOS/tvOS projects and store packaging.

Do not accept real payments, distribute unlicensed content, or publish store
builds until these release gates are complete.

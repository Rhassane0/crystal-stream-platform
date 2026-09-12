# Architecture baseline

## Boundaries

- Customer web, admin, and native apps call the NestJS API.
- Supabase hosts PostgreSQL and Auth, but business tables live in `app_private` and are not exposed by the Data API.
- Payment callbacks, credential allocation, subscription fulfillment, and notification creation run only in the API/worker trust boundary.
- Video traffic goes from the native player to the licensed IPTV origin or its CDN. It does not pass through the account API.

## Credential types

The vault supports:

1. Xtream-style host, username, and password.
2. M3U URL.
3. Direct login/playback URL.

Credential payloads and notification destinations are encrypted with AES-256-GCM. Deterministic HMAC fingerprints detect duplicates without making the credential recoverable. The encryption and fingerprint keys must be different, stored outside the database, and rotated by version.

## Purchase invariant

The subscription begins at the successful payment timestamp. Silent device registration/re-verification and legacy device activation do not change `starts_at` or `ends_at`.

Before checkout, an available credential is reserved for a short window. Payment fulfillment uses one database transaction and row locks, so duplicate webhooks or simultaneous buyers cannot receive the same credential.

## Supabase boundary

The `public` schema remains free of business tables. `app_private` has no grants for `anon` or `authenticated`; all its tables have forced RLS as defense in depth. Native apps and browsers receive only the publishable Supabase key, never the secret/service key or the database URL.

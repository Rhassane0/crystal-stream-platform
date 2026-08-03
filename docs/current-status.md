# Current project status

Last reviewed: 2026-08-03

## Working now

- Crystal Stream customer web template at `/`.
- Interactive browser preview of the mobile player at `/mobile-preview`.
- Android mobile APK packages the same Arabic-first login/player prototype and runs on Android 15.
- Login UI supports Xtream credentials, M3U, and direct URL/file input at the prototype level.
- Android TV module and shared Media3, model, and network foundations compile.
- NestJS API foundation includes health checks, environment validation, encrypted credential-vault services, inventory reservation, and fulfillment domain code.
- Supabase migrations define private business tables, forced RLS, indexes, and seed fixtures.
- Database verification, unit tests, linting, type checking, and monorepo builds are available from root scripts.

## Still to implement

- Real customer authentication and secure device session exchange.
- Admin flows for importing, validating, reserving, revoking, and auditing IPTV credentials.
- Production playlist/provider adapter and Media3 playback screens.
- Checkout provider, idempotent payment webhook processing, refunds, and chargeback handling.
- WhatsApp and email delivery through approved providers and message templates.
- One-device activation enforcement using MAC/device key rules that match each store's privacy policies.
- Arabic/English localization across functional screens and accessible TV focus/navigation.
- Production observability, rate limiting, abuse controls, backups, disaster recovery, and load testing.
- iOS and Apple TV projects, signing, store review preparation, and App Store distribution.

## Product rules already represented in the design

- A paid subscription starts at payment confirmation even when the user has not opened the app.
- One credential may be allocated only once; reservations and fulfillment must be transactional and idempotent.
- Customers can watch assigned content but cannot create or edit provider playlists.
- Sensitive IPTV payloads stay encrypted server-side and must never appear in logs, analytics, Git, or client-visible database tables.
- The account API does not proxy video traffic. Playback goes directly to an authorized provider/CDN so API scaling is independent of concurrent viewers.

## Before any public release

Confirm content rights, payment-provider approval, privacy terms, data-retention rules, store policies, final package IDs/domains, signing-key custody, and a completed external security review. Replace prototype CDN assets and placeholder legal/support content before submission.

# Neo4K panel integration discovery

Status: official owner-supplied PDF received (Neo 4K Panel API v1.81, dated
2024-08-19). The integration connects the server-only panel client
to an opt-in Stripe test checkout and a protected +Nova admin console. Only
read-only live panel calls have been made; no line was created.

### What is implemented locally

- `apps/admin` and the deployed customer site's `/admin` route sign in using Supabase and call protected `/v1/admin/overview`
  and `/v1/admin/plans`. The API accepts UUIDs in `ADMIN_USER_IDS` or verified emails in `ADMIN_EMAILS`; it
  does not trust customer-editable metadata or the generic authenticated role.
- Admin can enter a named plan, one verified bouquet, documented month length,
  price and currency. `app_private.panel_plan_mappings` stores the association;
  customer clients receive only active offers, never the panel key.
- `PANEL_CHECKOUT_ENABLED=false` is the default. When enabled with a Stripe
  **test** secret and panel key, `/v1/payments/panel-checkout` creates a
  customer-owned order and sandbox checkout. A verified Stripe payment is
  matched to that order before the panel is called. The resulting M3U URL is
  encrypted in the existing credential vault and the subscription appears in
  the customer's profile and device apps through existing fulfillment.
- `panel_provisioning_attempts` records one outbound create attempt per order.
  If the response is lost or storage fails, it is marked `uncertain`. Webhook
  retries cannot send another create call; an operator must inspect the panel
  and reconcile the line manually. The admin overview shows these attempts.

### Setup and test boundary

Migration `20260928150017_panel_provisioning.sql` was applied to hosted staging on 2026-09-28.
It seeded active 1/3/6/12-month offers at 8/18/32/50 SAR, all mapped to bouquet 46576.
The requested admin account is a verified existing Supabase user; its UUID must be set in the API-only `ADMIN_USER_IDS` environment variable.
Configure the API-only `NEO4K_PANEL_API_KEY`, Stripe test
keys and webhook, and `PANEL_CHECKOUT_SUCCESS_URL` / cancel URL for the hosted
website. The customer site `/admin` uses its existing `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_API_URL` with the same
staging project. The seeded prices are demo values pending owner approval. Set
`PANEL_CHECKOUT_ENABLED=true`. The first checkout will consume real panel
credits even though the card payment is a Stripe test transaction. Use one
agreed demo account/order, inspect its created line and expiry in Neo4K, then
verify the +Nova profile and a signed-in player. No live create or end-to-end payment test has
been performed yet. Local Supabase is unavailable on this PC because Docker or
Podman is not installed/on PATH.

Read-only check on 2026-09-28 with the owner's API key: `reseller` returned
`status=true` and 113 credits. Its `enabled` field was null, so account enablement
cannot be inferred from that field. `bouquet` returned exactly one configured
package: ID `46576`, name `Sre3`. This is a bouquet, not proof of available
one-day lines, sale price, included channels, or credit cost. The live API
returns `reseller` as one object and bouquet IDs as numbers, although the PDF
examples differ; the client normalizes both. No credential-bearing response was
written to disk or Git.

The API does not expose a count of unsold subscriptions or the credit cost of
each duration. Neo4K creates a line on demand after a verified payment. The
+Nova admin page therefore shows current credits, configured offers, active
+Nova subscriptions, and lines created through this integration. The owner
would need to provide a documented stock/line-list or pricing endpoint to
display an upstream inventory or convert credits to a precise sellable count.
The admin "for sale" list is restricted to active priced plans with an enabled
Neo4K mapping; legacy one-day staging test plans remain in the database but
are excluded. The admin UI is Arabic by default with an English toggle.

The PDF documents `https://4k.online-cms.ru/api/api.php` with an API key in
the query string. `reseller` returns credits/enabled status, `bouquet` lists
package IDs, and `new&type=m3u` returns a line ID and credential-bearing M3U
URL. The listed `sub` values are **1, 3, 6, 12 months**. It does not document
a one-day trial, a sandbox, an idempotency key, or a webhook. Do not send
`sub=0` or create a line to guess: `new` may spend reseller credits. The API
key provided by the owner belongs only in `NEO4K_PANEL_API_KEY` on the API
server; keep it out of Git and browser configuration.
The project owner can create one-day tests in the panel UI, according to the
user; whether the reseller API exposes that operation remains unverified. Ask
the owner for the exact trial API action/parameters or updated documentation.
If it is UI-only, an owner-created test M3U line can be imported into the
existing staging inventory for a single demo checkout, but cannot be generated
automatically from a website payment.

The existing one-day Stripe **test-mode** checkout still uses preloaded IPTV
inventory. It is separate from the new monthly panel checkout. A
panel-generated one-day demo requires the owner to confirm an actual trial
endpoint/duration and its credit cost.

For monthly paid plans, the next integration step is to map website plan codes
to panel bouquet IDs and supported month durations, then provision a line
server-side after payment and store its M3U URL through the credential vault.
Because this API has no documented idempotency or external-reference lookup,
ambiguous network failures must be reconciled with the panel owner before any
automatic retry: a repeated `new` call could create a second billable line.
The website's advertised plan features and SAR prices must also be confirmed
against panel packages and the actual checkout currency before sale.

Do not assume that an unrelated Xtream/XUI panel API is compatible merely
because the resulting subscriptions use Xtream.

## Required owner material

Obtain all of the following from the panel owner or Neo4K support:

- exact panel API base URL and API version;
- official API documentation or one successful redacted cURL/Postman request;
- authentication scheme and required scopes/role;
- endpoints and response examples for creating, renewing, suspending, restoring,
  deleting, and reading a subscription/line;
- package, bouquet, duration, connection-limit, and credit identifiers/rules;
- whether client username/password may be supplied or are generated;
- external-reference or idempotency support;
- rate limits, error codes, retry rules, and request timeouts;
- webhook events/signature verification, or the recommended reconciliation API;
- test/sandbox account and explicit confirmation that automation is allowed.

The API key must be configured only as a server-side secret in the API runtime.
It must never be committed, exposed through `NEXT_PUBLIC_*`, embedded in Android,
logged, or sent to the browser.

## Intended architecture

Implement a provider-neutral `SubscriptionProvisioningPort` in `apps/api` and a
Neo4K adapter behind it. The payment/fulfillment domain should call the port with
an internal order/subscription ID and an idempotency key, not Neo4K-specific
fields. Persist the external line ID, package mapping, status, timestamps, and a
redacted response summary in `app_private`; encrypt any reusable IPTV credential.

The happy path is:

1. A verified payment marks an internal order ready for fulfillment.
2. A durable/idempotent job calls Neo4K to create or renew the line.
3. The adapter validates and encrypts returned provider credentials.
4. The internal subscription becomes active only after the external result is
   confirmed; retries reuse the same idempotency/external reference.
5. Signed webhooks or scheduled reconciliation repair ambiguous outcomes.
6. Suspend, cancel, refund, and expiry paths update both systems and write an
   immutable audit event.

Before production, use contract tests with redacted fixtures plus a sandbox
create/read/renew/suspend lifecycle. Never test destructive lifecycle operations
against a customer's live subscription.

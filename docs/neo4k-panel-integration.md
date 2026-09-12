# Neo4K panel integration discovery

Status: blocked on the panel's verified API contract. No Neo4K API calls or
credentials are currently integrated.

Public Neo4K pages describe reseller subscription management and advertise API
access for some partner tiers, but they do not publish enough technical detail
to safely implement provisioning. Do not assume that an unrelated Xtream/XUI
panel API is compatible merely because the resulting subscriptions use Xtream.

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

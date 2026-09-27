# Prompt: fix +Nova account sessions in the iPhone app (for Claude on the Mac)

Written 2026-09-27 on Windows, where the Apple targets cannot be built. Paste
everything below the line into Claude Code on the Mac, from the repository root.
Scope: the **iPhone app (NovaPhone) only**; the Apple TV app is left as it is.

---

You are working in the `crystal-stream-platform` monorepo, iPhone client in
`apps/apple`. Read `CLAUDE.md`, the top of `PROGRESS.md`,
`apps/apple/README.md` and `apps/apple/AGENT-NOTES.md` before changing anything.

**Scope: the iPhone app (NovaPhone) only.** Do not change the Apple TV app
(NovaTV) behaviour, the API, the database, Android, Tizen or the website, and do
not push to `main`. The session logic lives in the shared NovaKit package, which
NovaTV also uses: implement the fix there, but switch the new behaviour on only
for the iPhone app (an explicit option that NovaPhone enables when it creates the
store, or `#if os(iOS)`), so NovaTV behaves exactly as before and still builds.
Line numbers below are approximate; find the code by name.

## The problem (measured, not guessed)

Signing in with a **+Nova account** works on Android phone, Android TV and
Tizen, but the iOS app keeps kicking the user back to the login screen, and
sometimes shows only "API request failed with status 500".

Vercel logs of the staging API (`crystal-stream-staging-api`) on 2026-09-27:

| UTC      | request                                   | result |
|----------|-------------------------------------------|--------|
| 19:42:07 | `POST /v1/mobile/session`                  | 409 (device limit; the user then used "switch device" on the website) |
| 19:43:18 | `POST /v1/mobile/session`                  | 201, catalog loads 200 |
| 19:44:44 | last successful request from the iPhone    | 200 |
| 19:46:45 | 4 × `GET /v1/device-sessions/catalog` at once | **401** → the app signed the user out |
| 19:47:03 | `POST /v1/mobile/session` (signed in again) | 201 |
| 19:47:26 | `GET /v1/device-sessions/catalog`          | **500**: `pg-pool: timeout exceeded when trying to connect` in `ContentDiscoveryService.getRails` |
| 19:47:37 | last successful request                    | 200 |
| 19:50:17 | 4 × catalog at once                        | **401** → signed out again |

Root causes, verified in the code:

1. **No heartbeat, no refresh.** The API expires an idle player session after
   `PLAYER_SESSION_TTL_SECONDS` (120 s on staging). Android and Tizen call
   `POST /v1/device-sessions/heartbeat` every `nextHeartbeatInSeconds` (30 s)
   and refresh before expiry. In iOS, `BackendAPIClient.heartbeat(...)` and
   `BackendAPIClient.refreshMobileSession(...)` **exist but nothing calls
   them**. After ~2 minutes without a request the token dies.
2. **A 401 signs the user out immediately.** `CatalogStore.handleAuthFailure`,
   `loadManagedCatalog` and `resumeManagedSession` call `signOut()` on any
   401/403 from the player API, even though the Supabase customer session in
   the Keychain is still valid and a new player session could be opened
   silently.
3. **Bursts of parallel catalog requests.** Managed mode fires ~4 catalog
   requests at the same instant (see the identical timestamps). On the
   serverless API each can land on a cold instance that opens its own database
   connections, and one of them timed out → 500. Android and Tizen load one
   page at a time.
4. **Opaque errors.** Server errors carry a JSON body with a `code`
   (`DEVICE_LIMIT_REACHED`, `SUBSCRIPTION_INACTIVE`,
   `SUBSCRIPTION_SELECTION_REQUIRED`, `DEVICE_BOUND_TO_ANOTHER_SUBSCRIPTION`,
   `DEVICE_SWITCH_LIMIT_REACHED`). iOS shows only "API request failed with
   status N". Android maps them to readable messages
   (`apps/android/app/src/main/java/com/example/mediaplayer/MainActivity.kt`,
   around lines 2245–2260).

## What to change

Relevant code: `apps/apple/NovaKit/Sources/NovaKit/Store/CatalogStore.swift`
(`signIn`, `resumeManagedSession`, `loadManagedCatalog`, `handleAuthFailure`,
the `withTaskGroup` page loads and the warm-up), `Networking/BackendAPIClient.swift`,
`Networking/APIError.swift`, `Session/SessionStore.swift`,
`Models/SessionModels.swift` (`MobileSessionResult` has `accessToken`,
`refreshToken`, `expiresAt`, `refreshExpiresAt`), `Models/CatalogModels.swift`
(`PlayerHeartbeatResult` has `expiresInSeconds`, `nextHeartbeatInSeconds`).
Reference implementations: Android `MainActivity.kt` (`scheduleHeartbeat`,
`sendHeartbeat`, around line 858) and Tizen `apps/tizen/src/main.ts`
(`scheduleSessions`, `refreshSession`).

1. **Heartbeat.** While signed in with a +Nova account and the app is active,
   call `heartbeat(playerSessionToken:)` every `nextHeartbeatInSeconds`
   (default 30 s). Start after `openMobileSession`/refresh succeeds; stop on
   sign-out and when the app goes to the background; send one immediately when
   it returns to the foreground. One timer only: never stack loops.
2. **Refresh before expiry.** Store `refreshToken`/`expiresAt` from
   `MobileSessionResult` (Keychain, as the other session fields are) and call
   `refreshMobileSession` (`POST /v1/mobile/session/refresh` with
   `refreshToken` + `installationId`, customer access token from a refreshed
   Supabase session) about 60 s before `expiresAt`. Persist the new tokens.
3. **Recover instead of signing out.** On a 401/403 from a player-session call
   (catalog, series, EPG, heartbeat, viewing, playback resolution): first
   refresh the Supabase session if needed, then try `refreshMobileSession`, and
   if that fails `openMobileSession` again with the same device identity; then
   retry the failed request **once**. Only sign out when the Supabase refresh
   itself is rejected (400/401), or the retry fails with 401/403 again.
   Collapse concurrent failures into one recovery (single in-flight task that
   all callers await), so a burst of four 401s triggers one reconnect.
4. **No request bursts in managed mode.** Load managed catalog pages
   sequentially (or at most 2 at a time) and keep the first page small (the
   Tizen app asks for `limit=72`). Personal (Xtream/M3U) mode keeps its
   existing `ProviderGate`-limited concurrency; do not slow it down.
5. **Readable errors.** Decode the error body's `code` in `APIError` and show
   localized (AR/EN, like the rest of the app) messages for the codes above;
   for `DEVICE_LIMIT_REACHED` say the account's device limit is reached and
   that a device can be switched from the website account page. A 5xx should
   read "The +Nova service is busy. Try again in a moment." and keep the user
   signed in.

## Constraints

- Keep the API contract exactly as it is; the server was fixed and deployed
  separately (see `PROGRESS.md`, 2026-09-27).
- Only the Supabase **publishable** key may be in the app. No secrets in code,
  logs or commits. Do not log tokens.
- Match the surrounding Swift style; keep `bridge`/contract names used by other
  files; do not rename public NovaKit API without updating every caller.
- Heartbeats and refresh must pause in the background (no background network
  work) and must not run in personal-playlist mode.

## Verify before committing

- `swift test` in `apps/apple/NovaKit` passes. Add tests for: heartbeat
  scheduling uses `nextHeartbeatInSeconds`; a 401 triggers exactly one
  reconnect for several concurrent failures; sign-out only after a failed
  reconnect; `APIError` decodes `code` and maps the five codes.
- NovaPhone builds; NovaTV still compiles (no behaviour change, no need to test it).
- On a real iPhone (or the simulator) with the staging +Nova test account:
  sign in, leave the app idle on Home for **5 minutes**, then browse: no
  sign-out. Background the app for 3 minutes, return: still signed in. Check
  the Vercel logs show `POST /v1/device-sessions/heartbeat` about every 30 s
  and no burst of simultaneous catalog requests.
- Update `PROGRESS.md` (short dated checkpoint: what changed, tests, what was
  verified on device) and `apps/apple/AGENT-NOTES.md`, then commit on
  `new-android-design`. GitHub has newer commits on that branch (the Tizen app
  and this document), so run `git pull --rebase` before pushing and resolve any
  `PROGRESS.md` conflict by keeping both sides' entries.

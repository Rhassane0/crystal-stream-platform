# +Nova Samsung Tizen TV implementation plan

Prepared: 2026-09-26. Reference branch: `new-android-design`, commit
`79dd6d4`. Initial plan below is retained as the acceptance roadmap. Local
implementation now exists on `codex/tizen-tv`; see `apps/tizen/README.md` and
`PROGRESS.md` for the current verification boundary. No remote migration,
deployment, signed package or Samsung hardware verification has been performed.

## 1. Product and scope

+Nova is an Arabic-first subscription and IPTV player platform. The repository
contains a Next.js customer website and admin dashboard, a NestJS/Fastify API,
private PostgreSQL business data with Supabase Auth, Android phone/TV clients,
and SwiftUI iPhone/Apple TV clients. Managed subscriptions bind installations
to device-scoped rotating player sessions; personal Xtream/M3U connections
remain separate and device-to-provider. Discovery includes Live, Movies,
Series, categories, EPG, server-generated rails and viewing checkpoints.

Build a Samsung **Tizen TV** client in `apps/tizen`, matching the current
Android TV design and behavior. Tizen is distinct from Apple's tvOS, which
already has a client in `apps/apple`. Preserve the existing clients and backend
business rules. Implement and verify in phases after this plan is reviewed.

User preference: full experience for 2021+ TVs plus a lighter mode for older
TVs; no specific test model is currently available. Proposed tiers: full design
on Tizen 6.0 / 2021+ and a compatibility assessment for Tizen 4.0–5.5 /
2018–2020 in P0. These are targets, not verified compatibility claims.
2015–2017 support remains a separate feasibility decision. Windows supports
development and browser checks; physical Samsung TVs are required for final
acceptance, including borrowed hardware or remote device access if available.

### Older-TV performance mode

Keep the same screens, Arabic/English, colors, typography, card layout, artwork
and supported functions. Reduce artwork resolution, mounted/offscreen content,
cache budgets and background request concurrency. Replace expensive blur and
crossfades with matching static gradients; reduce transitions and disable idle
hero rotation. Keep focus-follows-hero and explicit Play actions.

Use conservative defaults for older model groups, capability detection, and a
persistent Performance Mode override. Do not silently turn off covers: Reduced
Visuals remains a separate opt-in. Compile against the oldest proposed engine
and feature-detect optional APIs. Performance mode cannot add missing codecs,
secure storage or web APIs. If a model fails the transport/security gates, mark
it unsupported instead of weakening the requirements.

Run the same functional and bilingual screenshot fixtures in both modes.
Measure input latency, first frame, resource bounds and soak stability on older
hardware. Add an older-TV hardware gate to P0 and P5; browser CPU throttling
is supplementary evidence. Publish supported model groups only after testing.

## 2. Design authority and exact matching

Use the source at the reference commit as the baseline. `PROGRESS.md` and
`docs/current-status.md` retain historical descriptions of top navigation,
five-column grids, and old Reduced Visuals behavior. Current `TvShell.kt`
actually uses a floating, focus-expanding sidebar and `TvBrowse.kt` uses
four-column package/live grids and six-column poster grids. Do not recreate
an older documented layout by accident.

Before implementation, capture a reproducible Android TV screenshot set with
sanitized, deterministic catalog data in Arabic and English. Freeze content,
hero selection, focus, scroll position and time for comparisons. Record the
Android commit/build identity. Source measurements below are verified by code
inspection; no rendered Android comparison was run during planning.

| Area | Android reference | Tizen target |
| --- | --- | --- |
| Canvas | 960 × 540 dp | 1920 × 1080 logical CSS canvas with 2× source dimensions; scale uniformly to the actual viewport |
| Ground/panels | Ink `#060A12`, Ink2 `#0B1220`, Panel `#111A2E`, Panel2 `#182338` | Same tokens, gradients, artwork crops and overlay contrast |
| Branding/focus | Gold `#F2C14E`, GoldHi `#FFD874`, GoldDeep `#C99A2E`, existing gold N and +Nova | Bundled approved assets; visible gold focus without card zoom |
| Text | Paper `#F5F7FB`, Mist `#9AAAC8`, Cairo brand type | Bundle font assets after verifying Android typography/weights and asset rights |
| Sidebar | 68 dp collapsed, 212 dp expanded; content start 92 dp | 136/424/184 logical px; expands while navigation owns focus; correct start edge in RTL |
| Rail cards | Poster 106 × 152 dp; wide 172 × 97 dp | 212 × 304 and 344 × 194 px; preserve per-screen overrides |
| Browsing | Four-column package/live grids; six-column VOD/series grids; content posters 124 × 178 dp | Same counts and geometry at 1080p; bounded mounted window |
| Home | Cinematic hero, foreground actions, recent packages, discovery/history rails | Hero follows card focus after 260 ms; 7-second rotation only while hero has focus; no focus autoplay |
| Live package | Channel list + preview, explicit OK selects channel | Mirror actual split proportions from source; one player survives expansion/collapse |
| Language | Arabic default; persistent English switch | Mirror layout/navigation/gradients; isolate literal +Nova from bidi reordering |

Read `TvDesign.kt`, `TvSidebar.kt`, `TvHome.kt`, `TvBrowse.kt`, `TvCards.kt`,
`TvConnect.kt`, `TvSeries.kt`, `TvSettings.kt`, and `TvPlayer.kt` while building
each counterpart. Capture exact spacing, radii, typography and screen-specific
card sizes in a token sheet rather than assuming all screens use rail sizes.
Keep quality top-left, favorite top-right, LIVE bottom-left, year bottom-right
in both languages. All-live rails use landscape cards; mixed rails use posters.
Preserve cleaned package names and branded artwork fallbacks.

## 3. Client architecture

Build a packaged HTML/CSS/TypeScript Samsung TV Web application, with a small
DOM-based view layer, a pinned bundler and no remote runtime libraries. This
keeps the platform adapter explicit and supports older embedded browsers.
Transpile against the selected oldest Samsung web engine, feature-detect web
APIs, and test actual CSS support. Do not embed the customer website or copy
the phone WebView bridge. Compose/Media3 cannot run inside this package.

Suggested structure:

```text
apps/tizen/
  config.xml
  package.json
  src/
    app/              # navigation, lifecycle, shared state
    ui/               # tokens, cards, shell, AR/EN strings and screens
    domain/           # catalog, series, EPG and playback contracts
    services/         # managed API, auth, direct Xtream/M3U, cache
    platform/         # AVPlay, remote keys, secure storage, application exit
  public/             # local logo, icons, fonts, approved hero assets
  tests/              # contract fixtures, navigation and player-state tests
  tools/              # deterministic preview and package verification
```

Browser preview uses mock platform adapters and an HTML video adapter for UI
checks. Shipping playback uses Samsung AVPlay. Keep one player controller
above screen navigation, with explicit states: idle, opening, preparing,
playing, paused, buffering, ended, error. Use request generation IDs to ignore
late callbacks from superseded streams. Hide platform-specific calls behind
interfaces that can be tested with deterministic fakes.

## 4. Backend compatibility work

The backend is reusable, but it does **not** currently accept Tizen:

- `apps/api/src/devices/devices.dto.ts`: device and managed-session platform list.
- `apps/api/src/iptv/iptv.dto.ts`: performance/viewing platform lists.
- `app_private.device_platform`: enum in the initial migration.
- Platform check in `20260911032922_dynamic_content_discovery.sql` and any later
  constraints/derived types found during the implementation audit.
- `apps/api/src/main.ts`: CORS currently allows customer/admin web origins only.

Add a distinct `tizen_tv` value through additive migrations and matching DTOs,
tests, telemetry types and platform presentation. Separate enum addition from
any SQL requiring immediate use of its new value where PostgreSQL transaction
rules require it. Audit every platform validator before deployment. Preserve
private schemas, grants, enabled/forced RLS, plan limits and subscription dates.

Capture the installed widget's actual Origin/preflight behavior on the TV.
Add only the required tested origin policy for API bearer requests; do not
blindly allow all origins with credentials. App network access declarations
and API CORS must both be evaluated. Verify Supabase Auth requests independently.

| Existing contract | Tizen usage |
| --- | --- |
| Supabase email/password + refresh | Same customer identity; publishable key only |
| `POST /v1/mobile/session` | Stable generated installation ID and `platform: tizen_tv`; no visible MAC/key activation flow |
| `POST /v1/mobile/session/refresh` | Atomic rotating player-token replacement |
| `POST /v1/mobile/session/logout` | Revoke session while retaining assigned hardware, as Android does |
| `GET /v1/device-sessions/catalog` | Bounded kind/category paging and search |
| `GET /v1/device-sessions/catalog/series/:id` | Series seasons/episodes |
| `GET /v1/device-sessions/catalog/live/:id/epg` | Short EPG |
| `POST /v1/device-sessions/heartbeat` | Respect returned interval; no duplicate timers |
| `POST /v1/device-sessions/telemetry/performance` | Sanitized Tizen performance observations |
| `POST /v1/device-sessions/viewing/progress` | Authenticated live/VOD/episode viewing checkpoints |

Port request/response shapes from `MediaModels.kt` and `BackendApiClient.kt`;
create fixture-based contract tests. Keep 404/no subscription and 409/device
limit as actionable account errors. Transient catalog/network failures retain
the saved session and cached library; re-authenticate only after refresh fails
with a confirmed authentication rejection. Playback failure never logs out.

## 5. Direct providers, storage and catalog behavior

Port semantics from `PersonalIptvClient.kt`, `PersonalPlaylistRequest.kt`, and
the Android catalog cache, not just their happy paths: URL normalization,
encoded credentials/path components, category scoping, series resolution,
short EPG decoding, relative M3U URLs, bounded incremental parsing, media-kind
inference and credential-bearing M3U-to-Xtream optimization.

Prove direct Xtream JSON, M3U, artwork, redirects and HTTP provider access from
an **installed widget** before building the whole catalog experience. Browser
preview behavior is not proof of widget access. Treat provider CORS, CSP,
network access policy, mixed content and TLS as separate observable issues.
Personal provider credentials must remain on the device. Do not route them
through existing backend debug-preview endpoints. If direct access fails,
document the measured failing condition and propose a separately reviewed
transport solution; do not introduce a credential proxy silently.

Evaluate `tizen.keymanager` for secrets on the oldest supported model. Store
refresh tokens and provider credentials through a secure-storage adapter; no
plaintext localStorage or hardcoded encryption key fallback. Until secure
persistence is verified, use memory-only sessions in the development build and
mark restart persistence incomplete. Keep the account password transient.

Use bounded IndexedDB/file cache storage for sanitized catalog metadata, and
secure/encrypted storage for cached credential-bearing stream references.
Key local data by provider/account fingerprint plus media kind and item ID;
cache must not reveal credentials in its key. Persist favorites, resume,
history, recent packages, language, Reduced Visuals, focus and section scroll
state. Current personal state is device-local; cross-device synchronization
is a separate feature, not an existing guarantee.

Restore cached first paint immediately, refresh quietly with bounded backoff,
cancel stale search/page requests and deduplicate pages. Bound artwork requests
and decode sizes. Match Android's two-request cover-priming cap and Home's first
six VOD/series package warmups; defer provider prefetch during active playback
where provider connection limits require it. Reduced Visuals remains opt-in.

## 6. Playback and remote behavior

Use AVPlay's documented open/listener/prepare/play sequence and legal API
states. Resize its display rectangle between Live preview and full screen
without reopening the stream. Support play/pause, VOD/episode seeking and resume,
audio/subtitle selection, aspect, retry, channel previous/next, series next
episode, favorites, buffering and localized errors. Hide unsupported controls;
unknown duration is not a seekable one-second file. System volume stays with
the TV. Mobile rotation, Android PiP and Media3 software-decoder recovery are
not promised on Tizen.

Test live TS, HLS, DASH where offered, MP4 and provider containers against the
selected model groups and Samsung specifications. A bounded startup watchdog
may try a provider-advertised alternative after a genuine failure/stall; do not
rewrite all live URLs to HLS or claim TS/codec coverage before hardware proof.
AVPlay support is model/firmware dependent and is not equivalent to Media3.
No first frame, audio-only, codec refusal, 403 and dead source need distinct
diagnostics, with all stream URLs/tokens redacted.

Own one remote dispatcher and deterministic focus graph. Handle arrows, OK,
Return, media keys, supported channel/menu keys and Samsung IME. Register
additional supported keys; basic navigation keys are delivered automatically.
Offer an explicit favorite action when long-press/Menu is unavailable. Restore
focus by stable item ID after paging, screen return and player dismissal; async
content arrival must move focus into content so the sidebar collapses.

Return walks modal/track picker/IME -> player chrome/fullscreen -> series or
package -> section -> Home. At Home follow Samsung's exit-confirmation policy;
long Return/Exit must retain platform termination behavior. Live list focus
only browses; OK changes the channel. Preserve the selected channel while
navigating, with an explicit Stop action. On background/suspend, save progress,
release or suspend playback according to the tested platform lifecycle, and
revalidate on foreground. Prevent screen saver only while playback is intended;
restore normal behavior on pause/stop/background/error teardown.

## 7. Implementation order and gates

| Phase | Deliverable | Exit gate |
| --- | --- | --- |
| P0 — feasibility and baseline | Android screenshot/token fixture set; target-model inventory; minimal signed widget; direct provider/API/Auth access, secure storage and AVPlay spikes | Real target TV opens package, plays a licensed test stream, receives remote keys, and records network/storage behavior; blockers resolved or explicitly recorded |
| P1 — client foundation | Workspace package, compiled offline assets, AR/EN shell, platform adapters, focus engine, logging redaction | All navigation reachable by remote; deterministic bilingual UI fixtures render; typecheck/build pass |
| P2 — managed sessions | Additive `tizen_tv` API/schema support, sign-in/refresh/logout, device registration and restore | Contract/API/migration tests pass; staging TV sign-in/restore/limits/logout verified after deployment identity is checked |
| P3 — providers and discovery | Xtream/M3U, bounded cache, Home, Live/Movies/Series packages, search, My List, history and settings | Managed and personal fixtures pass; real provider paging/cache/restart and bilingual screenshot comparisons pass |
| P4 — full player parity | Live preview/fullscreen, EPG, VOD/episodes, transport/tracks/aspect/resume, checkpoints, lifecycle | Stream/remote/lifecycle matrix passes on hardware; no duplicate players or connection-limit regression |
| P5 — release validation | Failure/performance soak, signed versioned WGT, install/update instructions, store-readiness checklist | No unresolved critical defects; signed artifact identity/checksum and model-specific results recorded |

P0 should precede expensive screen work. P1 can use mocks while backend work
is prepared; P2 staging integration depends on compatible deployed validation.
Backend changes require their own regression checks and migration verification
before rollout. Keep implementation changes in `codex/tizen-tv` branched from
this reference when implementation begins; no branch change is needed for this
planning checkpoint. Use reviewable phase commits and update the handoff each
time. Rollback to the preceding phase without removing historical migrations.

## 8. Functional verification matrix

For each row record: fixture/provider, model, firmware/Tizen version, app commit,
API revision, result, redacted evidence and defect ID. Use fixtures first and
licensed real sources for integration. Do not count mocked or browser playback
as a real-TV pass.

| Area | Required scenarios |
| --- | --- |
| Account | Valid/invalid login, no subscription, limit reached, account switch, token rotation/expiry, offline restore, confirmed revocation, logout/relogin without consuming hardware switches |
| Providers | Xtream, raw standards-compliant M3U, credential-bearing M3U, relative URLs, Unicode/escaped credentials, empty/malformed/oversized response, expired provider, redirects, HTTP/HTTPS and connection limits |
| Catalog | All kinds/categories, duplicate IDs across kinds/providers, paging, search/cancellation, episodes/seasons, EPG/missing EPG, correct real discovery rails, cached startup, refresh and eviction |
| Personal state | Favorites/resume/history/recent packages persist; no account/provider leakage; sign-out wipes sensitive data; language/reduced visuals and section focus/scroll restore |
| Visual parity | Every screen in AR/EN: login, populated/empty/loading/error Home, sidebar expanded/collapsed, packages, grids, Live split, search/IME, favorites, series/episodes, settings, player/track picker |
| Remote | Both Smart Remote and conventional remote where available; fast/repeated keys; focus during async loads; grid edges; Return hierarchy; exit confirmation; keyboard submit/cancel; hidden controls remain reachable |
| Playback | TS/HLS/DASH/MP4 as available, H.264/HEVC and available audio formats, 4K on capable TV, no-video/audio-only, tracks/subtitles, seek/resume, aspect, end/next episode, retry, preview expansion without restart |
| Lifecycle | Cold/warm start, network drop/recovery, sleep/wake, input/app switch, suspend/foreground, disconnect during prepare, successive rapid channel changes, logout while playing, progress saved on teardown |
| Resource use | Large catalog fixture, bounded DOM/cache, broken artwork, low-memory behavior, cold/cached launch, first-frame timing, channel switching and 2-hour live/VOD soak |
| Backend invariants | Correct platform in device/events, rate limits, heartbeat interval, valid `live/vod/series` kinds, device/connection limits, subscription dates unchanged, private schema and RLS retained |
| Distribution | Signed fresh install and upgrade retain allowed state; version mismatch handling; artifact size/hash; sanitized debug logs; release package contains no credentials/secret keys |

Use unit tests for contract normalization/parsing, auth transitions, storage
failure, focus transitions, retry/cancellation and AVPlay callback ordering.
Use browser automation for real UI flows and screenshot comparisons. Use
Samsung emulator for packaging/lifecycle smoke tests, then physical TVs for
codec/network/remote/storage acceptance. Test at least the oldest supported
model and a current model; untested years remain explicitly unverified.

Future verification commands should include Tizen lint/typecheck/unit/build
and browser suites, API tests for affected contracts, `pnpm db:verify`, and
applicable repository checks. No app tests were run for this documentation-only
checkpoint. Establish measured performance budgets in P0 on the oldest TV;
publish cold/cached launch, input latency, first frame and memory results in P5.

## 9. Packaging, inputs and definition of done

Use current Tizen Studio/TV tooling, Samsung certificate profile, developer-mode
TV access and local protected signing material. Create `config.xml` with TV
profile, entry point, required network/input/storage privileges and tested
CSP/access rules. Package bundled assets as a signed `.wgt`. A public WGT
download is not a general consumer installation route; prepare Samsung TV
Seller Office distribution separately from developer-mode sideload testing.

Needed for hardware gates: TV model/year and firmware, reachable developer-mode
device, Samsung signing profile/account, and privately supplied licensed test
sources covering managed account + Xtream + raw M3U. Development with sanitized
fixtures can begin before all of these are available.

Done means all listed features work in Arabic and English with reviewed
Android/Tizen screenshots, all three connection modes survive relaunch using
verified secure storage, resource bounds hold, playback passes the supported
stream/model matrix, device/subscription invariants hold, and the signed package
has a documented install/update path. Record unsupported codecs/providers/models
explicitly. Store submission and production deployment are separate milestones.

## 10. Official platform references

Checked 2026-09-26; recheck exact model support and API states during P0:

- [Samsung web engine specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html): choose compilation/CSS baseline by model year.
- [AVPlay API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html) and [playback guide](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html): stateful native playback within the web app.
- [Remote control](https://developer.samsung.com/smarttv/develop/guides/user-interaction/remote-control.html) and [termination policy](https://developer.samsung.com/smarttv/develop/guides/fundamentals/terminating-applications.html): key registration and Return/Exit behavior.
- [KeyManager](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/keymanager-api.html): proposed sensitive-data persistence; device verification required.
- [Web app configuration](https://developer.samsung.com/smarttv/develop/guides/fundamentals/configuring-tv-applications.html): access policy, CSP and privileges.
- [Application testing](https://developer.samsung.com/smarttv/develop/faq/application-testing.html) and [emulator installation policy](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-emulator/application-install-policy.html): hardware testing and Samsung certificate requirements.

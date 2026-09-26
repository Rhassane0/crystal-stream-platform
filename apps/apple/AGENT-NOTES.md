# +Nova — iOS & tvOS agent notes

The Apple counterpart to the repo-root `CLAUDE.md`. `README.md` covers layout
and how to build; this file covers **what breaks when you touch playback,
artwork or the player chrome**, and why the code looks the way it does.

Everything below was measured against the live Xtream panel, not reasoned
about. Where a number appears, it came from a probe run; re-measure before
trusting it, because the panel's catalogue changes.

---

## Playback: which URL to open

Xtream serves the same live channel under two extensions and advertises both in
`user_info.allowed_output_formats`. They are **not interchangeable**, and this
is the single biggest source of "some items won't play":

| Sampled 40 live channels | count |
|---|---|
| both `.ts` and `.m3u8` work | 29 |
| `.ts` works, `.m3u8` **hangs** | 4 |
| `.m3u8` works, `.ts` fails | 3 |
| neither works | 4 |

So roughly **10% of live channels break under an unconditional rewrite in
either direction**, and another 10% are dead at source no matter what the
client does.

`PlaybackRequest.preferredForAvailableEngines()` still prefers `.m3u8` for
live, and should: AVPlayer cannot open MPEG-TS at all, and VLCKit renders into
a plain view with no `AVPlayerLayer`, which rules out Picture in Picture and
AirPlay. HLS-first is what makes PiP work on live at all.

What makes it safe is the fallback chain in `PlaybackController`:

```
preferred (.m3u8, AVPlayer) → hlsFallback → transportStreamFallback (.ts, VLCKit)
```

**The deadline is load-bearing.** A hung `.m3u8` never raises an error, so an
error-driven chain never reaches the fallback — the channel just sits there
forever. `PlaybackController.liveOpenDeadline` (6 s) fails the attempt
deliberately so the other variant gets tried. Cancel it on the first frame, and
never arm it for VOD: a large movie on a slow provider legitimately takes
longer than six seconds and has no second variant to fall back to.

## Playback: buffering and the loader

- **VLC's `network-caching` is time-to-first-frame, not playback-ahead.** It is
  *not* ExoPlayer's `minBufferSeconds`. Carrying Android's 15 s across meant
  every item sat on a black screen for fifteen seconds. `PlaybackBuffering`
  keeps the two families of constant separate and commented for this reason —
  2 s live / 3 s file.
- **`esAdded` is not only a start-up state.** VLC keeps discovering elementary
  streams after the picture is up. Raising the loader on it leaves a spinner
  stuck over playing video, because no further state change arrives to clear
  it. Only buffer on it when `!isPlaying`.
- **Some streams never emit `.playing`.** `PlaybackController` therefore treats
  any `.position` event as proof frames are arriving: it clears `isBuffering`
  and leaves `.loading`. Without that the view's `state == .loading` branch
  keeps the spinner up over a playing stream.
- **A provider MPEG-TS has no length at `.playing` time.** VLC works it out a
  moment later, so the engine publishes duration when it resolves. Until then
  the scrubber must not render: clamping an unknown length to `max(duration, 1)`
  collapses the slider range to `0...1`, so any real position pins the thumb to
  the end — a full gold bar next to "0:00".

## Playback: tracks

VLCKit's audio track list **includes its own "Disable" row**. Offering it is a
trap: selecting it silences playback and the obvious way back does not exist,
because the dialog dismissed on first tap and never showed the current
selection. `TrackPickerSheet` filters `id < 0` and offers no audio "off" at all
— muting is the volume control's job. Subtitles keep their "Off". tvOS's
`cycleAudio` skips the same row.

## Artwork: why a card shows a letter

The letter is `CatalogPresentation.monogram` via `NovaArtwork.fallback`, shown
whenever the URL is nil **or the image fails to load**. Measured coverage:

| | live | vod | series |
|---|---|---|---|
| items with no cover URL at all | 9% | 2% | 0% |
| cover URLs that actually return an image | ~80% | — | — |

So most letters are **dead or hotlink-protected third-party hosts** — the
provider stores whatever URL it was given, including `tsn.ca`, `flosports.tv`
and `icon-tmdb.me` links that 403 or serve HTML. That is not fixable client-
side; do not go looking for a bug there.

Two parts *were* ours and are fixed:

- **`safeMediaURL` dropped repairable URLs.** `URLComponents(string:)` is
  strict RFC 3986, so a cover path with a literal space (145 live items) or an
  Arabic filename (111) parsed as nil. It now percent-encodes on the retry and
  strips the literal `TMDB_IMAGE` marker some panels prepend. Verified: **59 of
  60** previously-dropped URLs return a real image once repaired.
  The tests pin the thing that would silently break every working cover —
  an already-encoded `%20` must not become `%2520`.
- **`NovaImageLoader` cached error pages.** `URLSession.data(from:)` treats a
  403/429 as success, so the HTML body went to the decoder, failed, and — with
  `requestCachePolicy = .returnCacheDataElseLoad` — was served from disk on
  every later attempt. A transient rate-limit became a permanent letter. It now
  checks the status, evicts non-2xx from the URLCache, and retries once on
  429/5xx/timeout after a short pause.

Things that were checked and are **not** the problem, so nobody re-tries them:

- *User-Agent.* Wikimedia (2,269 live covers) 403s a request with **no** UA,
  which made this look promising, but URLSession always sends a CFNetwork UA
  and that one is accepted. A browser UA tested slightly *worse*.
- *ATS.* Arbitrary loads are already allowed; plain-`http` covers are not being
  blocked.

## Search: never ask an Xtream panel to search

Xtream has no server-side search. The only way to "search a kind" through the
provider is `get_live_streams` **with no `category_id`**, which returns the
entire stream list — tens of thousands of objects, tens of megabytes. That is
precisely the request `SectionView.categoryRails` exists to avoid, and doing it
once per kind is what made search take tens of seconds. It also blew the
`xtreamListings` LRU, so the paging cache was evicted every time somebody typed.

`CatalogStore.runSearch` therefore answers locally and only escalates:

1. **`pages`**, published immediately — results appear mid-keystroke.
2. **`CatalogCache.search`**, the catalogue the background warm-up has already
   written to disk. Bounded by kind (the filename is `<kind>-<hash>.json`, so
   the filter is a string compare, not a decode), by file budget, by match
   limit, and by `Task.isCancelled` when the next keystroke supersedes it.
3. **The provider**, only when nothing local matched at all — a search in the
   first minute of a fresh install, before the warm-up has covered anything.

Extending a query refines the last result set rather than re-walking the cache;
`invalidateDerived()` drops that, because a refinement can only narrow.

Managed mode skips all of this. The backend has a real search, and keeping the
split is a privacy boundary, not an optimisation.

## Paging: the cache comes before the debounce

`loadPage` consults the on-disk cache **before** its 120 ms debounce. Sleeping
first made every warmed rail below the fold hold its skeleton for an extra
120 ms for nothing: the debounce is there to stop a fast scroll fanning out
*provider* requests, and a file read is not one. Note also that `cancelPage` has
no callers, so for a single key the debounce coalesces nothing that
`loadPage`'s own `state != .loading` guard does not already handle.

Rails prime two packages ahead (`prefetchFirstPages`). A rail in a `LazyVStack`
only asks for its page when it is built, which is when it comes into view — so
without look-ahead the reader arrives at the bottom of the screen and *then*
waits.

## Presentation: the player is a cover, so nothing else may be one

`PlayerView` is a `fullScreenCover` owned by `RootView`. Presenting it while a
sheet from a descendant is up **tears that sheet down** — the cover appears over
it, and dismissing the cover lands back on the screen underneath with the sheet
and its state gone. Verified on the simulator, not reasoned about.

That is why **search is pushed, not presented**: on the section's own navigation
stack there is nothing for the cover to conflict with, so playing a result
leaves the results standing and closing the player returns to them. Any future
screen that can start playback has to follow the same rule.

`PackagePickerSheet` is still a sheet, and may stay one — nothing in it plays.

## Nothing regex-shaped may run per card

`CatalogPresentation.quality(for:)` is called once per card drawn — a couple of
hundred times per render pass on a section screen, and a SwiftUI body
re-evaluates whenever observed state changes, which during paging and the
warm-up is constantly. As four regex literals over an `uppercased()` copy it
measured **27.75 ms per render pass on a Mac**, against a 16.7 ms frame budget,
on hardware several times faster than the phone it ships to. That was the
"everything freezes when I scroll fast" report, and it is the third time a
`Regex` on a per-item path has been the answer — see the keyword rails above it.

It is a UTF-8 byte scan now, 316× faster, with `QualityMatchingTests` pinning the
word-boundary cases a plain `contains` gets wrong. `packageDisplayName` is five
regex replacements and is memoised behind an `NSCache` for the same reason.

**Before adding anything to a card body, ask what it costs × 240 × every
render.** Benchmark it; do not reason about it.

## Search: what "All" shows and what a kind shows must agree

`CatalogCache.search` budgets matches **per kind**, not once across all of them.
Shared, a search across everything spends its whole allowance on whichever kind
owns the most recently written pages, and an item can appear under "All" and be
missing when the customer narrows to the kind it belongs to. Per kind,
narrowing can only ever show more. It also filters on the *item's* `kind`, not
the page's, because `mergedByKind` groups on the item's.

## A tap gesture above a `List` eats its rows

**There is no tap-anywhere-to-dismiss-the-keyboard gesture, and there must not
be one.** It was tried and removed twice, for two different reasons:

- A gesture recogniser above a UIKit-backed `List` wins the arbitration against
  the row's own selection tap, so the Favourites and Recently-watched
  `NavigationLink`s in Settings stopped opening — while the plain `Button` in
  the same list kept working, which is what made it read as a navigation bug
  rather than a gesture one.
- A tap gesture anywhere above a text field swallows the **second** tap of a
  double-tap, so double-tapping a field dismissed the keyboard instead of
  opening the system Cut/Copy/Paste menu. There is no handing that back once
  the gesture has taken it.

Every screen with a field is a scrolling one, so `scrollDismissesKeyboard` does
the job without owning a gesture.

Related: **favourites persist the item, not just the id**
(`LocalLibraryStore.favoriteEntries`). Resolving ids against the in-memory
catalogue meant Favourites was an empty screen on a cold launch and the Home
rail was missing entirely. Watch history already stored the whole item; this is
the same shape. `CatalogStore.favoriteItems` prefers the catalogue's current
copy and falls back to the stored one.

And a `NavigationLink` builds its destination **with the row, not on tap** — so
never hand one a value that costs something to compute. `ItemListView` resolves
its own items for this reason; passing `library.watchHistory.map(\.item)` in
decoded JSON out of `UserDefaults` on every render of Settings.

## The sign-in screen

Three things about `ConnectView.swift` that are easy to undo by accident.

- **It is a fixed composition, not a page.** The card is centred in a frame the
  height of the screen and `scrollBounceBehavior(.basedOnSize)` keeps a view
  that fits from moving at all. The `ScrollView` is still there for the keyboard
  case only — take it away and the Connect button goes off the bottom of a short
  phone with no way back to it.
- **Centring it is fiddlier than it looks.** `frame(minHeight:)` sizes and
  aligns the *frame*; it does not stretch a `VStack` inside it, so a
  Spacer/card/Spacer layout leaves the spacers at their minimum and the card
  riding high. One child in the frame is what works. And the header is an
  `overlay`, not a `safeAreaInset`: as an inset it shifted the scroll view's
  content frame down while the height came from a `GeometryReader` outside it,
  so the card was centred against the wrong rectangle.
- **The form's contents live on `NovaAppModel.ConnectDraft`, not in `@State`.**
  The root is re-keyed on the language (see `NovaPhoneApp`), and this screen now
  carries a language switch — in `@State` the form would be wiped by the very
  control that is there to make it readable. Same reason as `selectedTab`.

Two searches, and they answer different questions: the field in the index card
filters **packages** (it is inside a card whose every other control is about
packages), and the header's magnifying glass opens **item** search. Do not merge
them back together.

The backdrop bleeds off three sides and masks to **transparent**, not to a
colour. Fading to `Nova.ink` only matches where the ground happens to be flat
ink; everywhere the gold or horizon bloom shows, it ends on a visible seam —
the same trap `novaHeroFade()` exists to avoid.

## Artwork: a dead URL must be remembered

About a fifth of provider cover URLs never return an image, and
`NovaRemoteImage.didFail` is `@State` — a recycled card is a new view, so
without a negative cache every scroll-back re-issues two requests and a 700 ms
retry pause for a URL that has never once worked, holding a prefetch slot and
competing with the catalogue for the radio. `NovaImageLoader.failures` is that
cache: bounded, and expiring after ten minutes so a host that was merely
rate-limiting comes back within the session.

## Playback: audio over a black screen

Two different causes, both of which raise **no error at all**, so an
error-driven fallback chain never fires. Same shape as the hung-`.m3u8`
problem, and the same answer: watch for the symptom directly.

### HEVC must never go to AVPlayer

Measured on the simulator by playing four synthetic streams through the app and
reading the rendered frame's brightness:

| stream | engine | result |
|---|---|---|
| 4K H.264 over HLS | AVPlayer | renders |
| **1080p HEVC over HLS** | AVPlayer | **black** |
| **4K HEVC over HLS** | AVPlayer | **black** |
| 4K HEVC as `.ts` | VLCKit | renders |

**Resolution is irrelevant; the codec is everything** — "4K is broken" is
really "HEVC is broken". HEVC in MPEG-2 TS is not a combination Apple's HLS
implementation supports (it wants fragmented MP4), and AVFoundation does not
say so: instrumented, it reports `presentationSize` of `.zero` and **no video
track at all**, while playing the audio.

So `PlaybackRequest.requiresTransportStreamDecoder` keeps a live `.ts` as `.ts`
when the title says HEVC or 4K, and `preferredForAvailableEngines()` honours it
whenever VLCKit is linked. The title is the only signal available before
anything is opened, and these providers label the channels themselves — the
same text the quality badge reads. Those channels give up Picture in Picture,
which is the trade against showing nothing.

`PlaybackController.videoOutputDeadline` (7 s) is the backstop for a channel
that is mislabelled: playing, no video output, escalate to VLCKit. Verified
black → escalation → rendering.

### A hardware decoder that accepts and then produces nothing

VLC's own case: the audio elementary stream decodes, the clock advances, and
`hasVideoOut` simply stays false.

`VLCPlaybackEngine.videoOutputWatchdog` does that, once per item, re-opening
with `:avcodec-hw=none` and keeping the viewer's place. A genuinely audio-only
stream costs one silent reload and is then left alone. It reports itself through
the `.notice` event, which is for things worth saying that are *not* failures —
the stream is still playing.

Note this is the *VLC* path; the AVPlayer one above is a separate mechanism.
VLCKit decodes 4K HEVC happily on the simulator, so reproducing this particular
one needs hardware that refuses a stream.

Muting is `PlaybackController.isMuted`, and it is carried across the
`.ts`/`.m3u8` fallback because that builds a new engine for the same item. It
is *not* the audio track's "Disable" row — see the track note above.

## Series

`openSeries` caches by series id, in memory and bounded. `get_series_info` is a
full round trip for every episode list and nothing was remembering it, so going
back to a series paid for it again. The cached list paints immediately and the
refresh runs behind it; a failed refresh keeps what is on screen.

Playing an episode records the **series** in watch history, not the episode —
`play(episode:seriesTitle:)` was the one playback path that recorded nothing,
which is why series never showed up in "Last watched". An episode has no
artwork of its own and no way back to the season list; the series is the thing
someone wants to return to.

## Player chrome

- The mini player is an `.overlay`, **not** `tabViewBottomAccessory`. That
  modifier has to be applied conditionally, and switching it on when playback
  starts changes the `TabView`'s identity, which rebuilds the whole tab subtree
  — recreating every section screen and losing the reader's scroll position.
  An unconditional one reserves an empty glass capsule instead.
- `PlayerSurfaceView` sets `isUserInteractionEnabled = false` and overrides
  `didAddSubview` to keep it false. VLCKit inserts its own subviews, and they
  swallow touches — once the chrome auto-hid, nothing on screen was tappable.
- `PlayerView`'s `.fullScreenCover` stops playback from `onDismiss`, not from
  `onDisappear`; `onDisappear` also fires on subtree rebuilds and killed
  playback that was meant to continue.

## Verifying without a device

`xcrun simctl launch <udid> com.crystalstream.nova -debug_play_first` boots
straight into the player. Note it resolves to a **different catalogue item per
run**, so a single black-screen observation proves nothing — sample repeatedly
before concluding a stream is broken, and probe the URL at source to separate a
client bug from a dead channel.

There is no Simulator.app in this Xcode install, so UI taps cannot be scripted;
chrome auto-hides a few seconds after the player opens, so screenshot in a
burst and pick a frame that still has it.

## Secrets

`SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`,
`IPTV_ENCRYPTION_KEY` and `IPTV_FINGERPRINT_KEY` are server-side only and must
never reach an Apple target. Provider credentials go through environment
variables in probes and tests, never into a file. `NOVA-MAC-SETUP.md` is
gitignored and must stay that way.

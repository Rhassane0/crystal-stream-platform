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

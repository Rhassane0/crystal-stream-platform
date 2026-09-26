import Foundation

/// The abstraction from §6.2 of the implementation plan.
///
/// Two engines sit behind it because AVPlayer supports neither progressive
/// MPEG-TS nor Matroska, and `.ts` is the *default* live container for these
/// providers — an AVPlayer-only app fails on most live channels. Route all
/// playback through `PlaybackEngineFactory`; never construct an engine directly
/// from a view.
@MainActor
public protocol PlaybackEngine: AnyObject {
  var kind: PlaybackEngineKind { get }

  func load(_ request: PlaybackRequest)
  func play()
  func pause()
  func stop()
  func seek(to position: TimeInterval)

  var position: TimeInterval { get }
  var duration: TimeInterval { get }
  var isPlaying: Bool { get }

  var audioTracks: [TrackOption] { get }
  var subtitleTracks: [TrackOption] { get }
  func selectAudio(_ id: Int)
  func selectSubtitle(_ id: Int)

  /// Silence, without touching the device volume or the audio session.
  ///
  /// Distinct from disabling the audio *track*, which VLCKit offers and this
  /// app deliberately does not: that one is hard to undo and loses which track
  /// was playing. See `TrackPickerSheet`.
  var isMuted: Bool { get set }

  /// Whether pictures are actually reaching the screen.
  ///
  /// Not the same question as "is it playing". A decoder can accept a stream
  /// and then produce nothing: the audio elementary stream decodes, the clock
  /// advances, no error is raised, and the viewer gets sound over black. This
  /// is the only way to see that from outside.
  var hasVideoOutput: Bool { get }

  /// Picture in Picture needs an `AVPlayerLayer`, so it exists only on the
  /// AVPlayer engine. Hide the control when this is false rather than showing
  /// a button that does nothing — a VLC-backed MPEG-TS channel cannot do it.
  var supportsPictureInPicture: Bool { get }

  var events: AsyncStream<PlaybackEvent> { get }
}

public enum PlaybackEngineKind: String, Sendable, Hashable {
  case avPlayer
  case vlc
}

public struct TrackOption: Identifiable, Hashable, Sendable {
  public let id: Int
  public let name: String
  public let languageCode: String?
  public let isSelected: Bool

  public init(id: Int, name: String, languageCode: String? = nil, isSelected: Bool = false) {
    self.id = id; self.name = name
    self.languageCode = languageCode; self.isSelected = isSelected
  }
}

public enum PlaybackEvent: Sendable, Equatable {
  case loading
  case buffering(Bool)
  case ready(duration: TimeInterval)
  case playing
  case paused
  case position(TimeInterval)
  case tracksChanged
  case ended
  case failed(PlaybackFailure)
  /// Something worth telling the viewer that is not a failure — the stream is
  /// still playing. Used when the decoder had to be changed under them.
  case notice(String)
}

public struct PlaybackFailure: Sendable, Equatable, LocalizedError {
  public let message: String
  /// True when a `.ts` → `.m3u8` retry is worth attempting.
  public let isRecoverable: Bool

  public init(message: String, isRecoverable: Bool = true) {
    self.message = message
    self.isRecoverable = isRecoverable
  }

  public var errorDescription: String? { message }
}

/// Everything an engine needs for one item.
public struct PlaybackRequest: Sendable, Hashable {
  public let url: URL
  public let title: String
  public let isLive: Bool
  public let headers: [String: String]
  public let startPosition: TimeInterval

  public init(
    url: URL,
    title: String,
    isLive: Bool,
    headers: [String: String] = PlaybackHeaders.provider,
    startPosition: TimeInterval = 0
  ) {
    self.url = url; self.title = title; self.isLive = isLive
    self.headers = headers; self.startPosition = startPosition
  }

  /// The `.ts → .m3u8` fallback from `MainActivity.kt:1530`. On a live playback
  /// error, a `.ts` URL is rewritten to `.m3u8` and retried exactly once — it is
  /// why some channels work at all. Combined with the engine factory the retry
  /// also swaps VLCKit for AVPlayer, which is a bonus rather than the point.
  public func hlsFallback() -> PlaybackRequest? {
    guard isLive, url.pathExtension.lowercased() == "ts" else { return nil }
    return rewritten(pathExtension: "m3u8")
  }

  /// The reverse: back to progressive MPEG-TS, for when HLS is the one that
  /// fails. Only useful in a build that actually has VLCKit.
  public func transportStreamFallback() -> PlaybackRequest? {
    guard isLive, url.pathExtension.lowercased() == "m3u8" else { return nil }
    return rewritten(pathExtension: "ts")
  }

  /// What to open *first*.
  ///
  /// Xtream panels expose the same live channel under two extensions and say so
  /// in `user_info.allowed_output_formats` — typically `["m3u8", "ts"]`. Android
  /// asks for `.ts` because ExoPlayer reads progressive MPEG-TS directly.
  ///
  /// On iOS the trade-off goes the other way. AVPlayer cannot open MPEG-TS at
  /// all, so `.ts` means VLCKit — and VLCKit renders into a plain view with no
  /// `AVPlayerLayer`, which rules out Picture in Picture and AirPlay, and costs
  /// battery. Where the panel offers HLS, AVPlayer is simply the better citizen
  /// on this platform, so live prefers `.m3u8`.
  ///
  /// Nothing is lost when a panel is TS-only: the request is unchanged, VLCKit
  /// takes it, and if HLS is offered but fails, `transportStreamFallback()`
  /// hands it back to VLCKit on the retry.
  @MainActor
  public func preferredForAvailableEngines() -> PlaybackRequest {
    guard isLive, url.pathExtension.lowercased() == "ts", let hls = hlsFallback() else {
      return self
    }
    // HEVC does not survive the rewrite, so do not make it.
    //
    // Preferring HLS for live is right in general — AVPlayer brings Picture in
    // Picture, AirPlay and far better battery than VLCKit. But **HEVC in
    // MPEG-2 TS is not a combination Apple's HLS implementation supports**; it
    // wants HEVC in fragmented MP4. Measured on the simulator against three
    // synthetic streams: 4K H.264 over HLS renders, 1080p HEVC over HLS is
    // black, 4K HEVC over HLS is black, and that same 4K HEVC played as `.ts`
    // through VLCKit renders. AVFoundation reports no video track and no error
    // — it just plays the audio.
    //
    // The title is the only signal available before opening anything, and it is
    // a good one: these providers label the channels themselves, which is what
    // the quality badge already reads. A channel labelled HEVC or 4K therefore
    // goes straight to VLCKit and gives up Picture in Picture, which is a
    // trade against showing nothing at all. A mislabelled one is caught a few
    // seconds later by `PlaybackController.videoOutputDeadline`.
    //
    // Only when there is something to prefer *to*: a build with no VLCKit has
    // HLS or nothing, and nothing is worse.
    guard requiresTransportStreamDecoder, PlaybackEngineFactory.isVLCAvailable else { return hls }
    return self
  }

  /// True when rewriting this live channel to HLS would lose its video.
  ///
  /// The title is the only signal available before anything is opened, and for
  /// these providers it is a reliable one — they label the channels themselves,
  /// which is the same text the quality badge reads.
  public var requiresTransportStreamDecoder: Bool {
    guard isLive else { return false }
    switch CatalogPresentation.quality(for: title) {
    case .hevc, .uhd: return true
    default: return false
    }
  }

  private func rewritten(pathExtension: String) -> PlaybackRequest {
    PlaybackRequest(
      url: url.deletingPathExtension().appendingPathExtension(pathExtension),
      title: title,
      isLive: isLive,
      headers: headers,
      startPosition: startPosition
    )
  }
}

/// Some licensed origins reject generic clients, so these headers are
/// load-bearing, not cosmetic (`MediaPlayerEngine.kt:42`).
public enum PlaybackHeaders {
  public static let userAgent = "VLC/3.0.21 LibVLC/3.0.21"

  public static let provider: [String: String] = [
    "User-Agent": userAgent,
    "Accept": "*/*",
    "Icy-MetaData": "1",
  ]
}

/// Buffering targets copied from `MediaPlayerEngine.kt:33`, where the comment
/// reads "Provider MPEG-TS streams arrive in bursts". Time-over-size is
/// prioritised deliberately.
public enum PlaybackBuffering {
  public static let minBufferSeconds = 15
  public static let maxBufferSeconds = 60
  public static let bufferForPlaybackSeconds = 3
  public static let bufferForRebufferSeconds = 8

  /// VLC's caches, which are **not** the same quantity as the ExoPlayer numbers
  /// above.
  ///
  /// `minBufferSeconds` is how far ahead ExoPlayer keeps during playback.
  /// VLC's `network-caching` is how long it fills *before it starts*, so
  /// carrying 15 s across meant every item sat on a black screen for fifteen
  /// seconds before the first frame. VLC's own defaults are 1000 ms for files
  /// and 1500 ms for live; these are a little above that for a provider on the
  /// open internet, and no more.
  public static let vlcLiveCachingMilliseconds = 2_000
  public static let vlcFileCachingMilliseconds = 3_000
}

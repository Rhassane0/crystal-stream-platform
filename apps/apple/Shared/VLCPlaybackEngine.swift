import Foundation

// VLCKit is the engine for MPEG-TS and Matroska — the containers AVPlayer
// cannot open, and `.ts` is the default live container for these providers.
//
// This file lives in the app targets rather than in NovaKit on purpose: the
// xcframeworks are ~1.7 GB, and keeping them out of NovaKit means the contract
// tests still build and run on a machine that has not downloaded them. The app
// hands the engine to NovaKit at launch via
// `PlaybackEngineFactory.registerVLCEngine(_:)`; when the module is absent
// `registerNovaVLCEngineIfAvailable()` does nothing and
// `PlaybackEngineFactory.isVLCAvailable` stays false, so the player explains a
// `.ts` failure honestly instead of showing a dead error.

import NovaKit

/// Registers the VLC engine when VLCKit is linked. Safe to call unconditionally.
@MainActor
func registerNovaVLCEngineIfAvailable() {
  #if canImport(VLCKit) || canImport(MobileVLCKit) || canImport(TVVLCKit)
  PlaybackEngineFactory.registerVLCEngine { VLCPlaybackEngine() }
  #endif
}
#if canImport(VLCKit)
import VLCKit
#elseif canImport(MobileVLCKit)
import MobileVLCKit
#elseif canImport(TVVLCKit)
import TVVLCKit
#endif

#if canImport(VLCKit) || canImport(MobileVLCKit) || canImport(TVVLCKit)

@MainActor
public final class VLCPlaybackEngine: NSObject, PlaybackEngine {
  public let kind: PlaybackEngineKind = .vlc
  public let mediaPlayer = VLCMediaPlayer()

  private var continuation: AsyncStream<PlaybackEvent>.Continuation?
  private var currentRequest: PlaybackRequest?
  private var hasReportedReady = false
  private var hasPublishedDuration = false
  private var lastPublishedSecond = -1
  private var shouldBePlaying = false
  private var startWatchdog: Task<Void, Never>?
  /// "I can hear it but the picture is black" — see `videoOutputWatchdog`.
  private var videoWatchdog: Task<Void, Never>?
  private var hasRetriedWithoutHardwareDecoding = false
  private var usesSoftwareDecoding = false
  private var muted = false

  public let events: AsyncStream<PlaybackEvent>

  public override init() {
    var escaped: AsyncStream<PlaybackEvent>.Continuation!
    events = AsyncStream(bufferingPolicy: .bufferingNewest(32)) { escaped = $0 }
    continuation = escaped
    super.init()
    mediaPlayer.delegate = self
  }

  public func load(_ request: PlaybackRequest) {
    // A fresh item gets a fresh decoding decision; a reload of the *same* item
    // by `retryWithSoftwareDecoding` keeps the one it just made.
    if currentRequest?.url != request.url {
      hasRetriedWithoutHardwareDecoding = false
      usesSoftwareDecoding = false
    }
    currentRequest = request
    hasReportedReady = false
    hasPublishedDuration = false
    videoWatchdog?.cancel()
    continuation?.yield(.loading)

    let media = VLCMedia(url: request.url)
    if usesSoftwareDecoding {
      // VideoToolbox accepted the stream and then produced no pictures. Take
      // the hardware path out of it entirely; software decoding is slower but
      // it draws.
      media.addOption(":avcodec-hw=none")
    }
    // Startup latency, not a playback-ahead target — see PlaybackBuffering.
    let caching = request.isLive
      ? PlaybackBuffering.vlcLiveCachingMilliseconds
      : PlaybackBuffering.vlcFileCachingMilliseconds
    media.addOption(":network-caching=\(caching)")
    media.addOption(":live-caching=\(PlaybackBuffering.vlcLiveCachingMilliseconds)")
    media.addOption(":file-caching=\(PlaybackBuffering.vlcFileCachingMilliseconds)")
    // Provider MPEG-TS arrives in bursts, so do not resync on clock drift.
    media.addOption(":clock-jitter=0")
    media.addOption(":clock-synchro=0")

    // Some licensed origins reject generic clients — this header is load-bearing.
    if let userAgent = request.headers["User-Agent"] {
      media.addOption(":http-user-agent=\(userAgent)")
    }
    for (name, value) in request.headers where name != "User-Agent" {
      media.addOption(":http-header=\(name): \(value)")
    }

    shouldBePlaying = false
    startWatchdog?.cancel()
    mediaPlayer.media = media
    if request.startPosition > 0, !request.isLive {
      mediaPlayer.time = VLCTime(number: NSNumber(value: Int(request.startPosition * 1000)))
    }
  }

  public func play() {
    shouldBePlaying = true
    mediaPlayer.audio?.isMuted = muted
    mediaPlayer.play()
    startWatchdogIfNeeded()
    videoOutputWatchdog()
  }

  /// Audio playing over a black screen.
  ///
  /// A hardware decoder can accept a stream and then quietly fail to produce
  /// pictures — most often on this provider's HEVC and on H.264 profiles the
  /// device does not really implement. VLC reports no error for it: the audio
  /// elementary stream decodes, the clock advances, and `hasVideoOut` simply
  /// stays false. Nothing in an error-driven chain ever fires, which is why
  /// those channels play as sound over black.
  ///
  /// So watch for it directly, once per item: if the stream is running and
  /// still has no video output after a generous grace period, re-open it with
  /// hardware decoding disabled and keep the viewer's place. A genuinely
  /// audio-only stream costs one silent reload and then stops being retried.
  private func videoOutputWatchdog() {
    videoWatchdog?.cancel()
    videoWatchdog = Task { [weak self] in
      // Long enough that a slow open is not mistaken for a dead decoder.
      try? await Task.sleep(for: .seconds(6))
      guard let self, !Task.isCancelled, self.shouldBePlaying else { return }
      guard self.mediaPlayer.isPlaying, !self.mediaPlayer.hasVideoOut else { return }

      if self.hasRetriedWithoutHardwareDecoding {
        // Software decoding did not help either. Say so — sound over a black
        // rectangle with no explanation is the worst version of this.
        self.continuation?.yield(
          .notice("This stream's video cannot be decoded on this device.")
        )
        return
      }
      self.retryWithSoftwareDecoding()
    }
  }

  private func retryWithSoftwareDecoding() {
    guard !hasRetriedWithoutHardwareDecoding, let request = currentRequest else { return }
    hasRetriedWithoutHardwareDecoding = true
    usesSoftwareDecoding = true

    let resumeAt = TimeInterval(mediaPlayer.time.intValue) / 1000
    continuation?.yield(.notice("Switching to software decoding for this stream."))
    var resumed = request
    if !request.isLive, resumeAt > 1 {
      resumed = PlaybackRequest(
        url: request.url,
        title: request.title,
        isLive: request.isLive,
        headers: request.headers,
        startPosition: resumeAt
      )
    }
    load(resumed)
    play()
  }

  /// The same guard the AVPlayer engine needs, for the same reason: `play()`
  /// arrives before the media is open, and if that first call is dropped
  /// nothing retries — the viewer sees a first frame or a black screen until
  /// they hit pause and play, which is simply a second `play()`.
  private func startWatchdogIfNeeded() {
    startWatchdog?.cancel()
    startWatchdog = Task { [weak self] in
      // Deliberately patient and few. Hammering `play()` at a stream that is
      // simply slow to open disrupts the open it is already doing; the point is
      // to catch a *dropped* first call, which shows up as no progress at all.
      for delay in [Duration.milliseconds(1_500), .milliseconds(3_000)] {
        try? await Task.sleep(for: delay)
        guard let self, !Task.isCancelled, self.shouldBePlaying else { return }
        // Any elapsed time means the open worked and it is just buffering.
        guard !self.mediaPlayer.isPlaying, self.mediaPlayer.time.intValue == 0 else { return }
        self.mediaPlayer.play()
      }
    }
  }

  public func pause() {
    shouldBePlaying = false
    startWatchdog?.cancel()
    if mediaPlayer.canPause { mediaPlayer.pause() }
    continuation?.yield(.paused)
  }

  public func stop() {
    shouldBePlaying = false
    startWatchdog?.cancel()
    startWatchdog = nil
    videoWatchdog?.cancel()
    videoWatchdog = nil
    mediaPlayer.stop()
    continuation?.finish()
    continuation = nil
  }

  public func seek(to position: TimeInterval) {
    guard mediaPlayer.isSeekable else { return }
    mediaPlayer.time = VLCTime(number: NSNumber(value: Int(position * 1000)))
  }

  public var position: TimeInterval {
    TimeInterval(mediaPlayer.time.intValue) / 1000
  }

  public var duration: TimeInterval {
    let value = mediaPlayer.media?.length.intValue ?? 0
    return value > 0 ? TimeInterval(value) / 1000 : 0
  }

  public var isPlaying: Bool { mediaPlayer.isPlaying }

  public var hasVideoOutput: Bool { mediaPlayer.hasVideoOut }

  /// PiP needs an `AVPlayerLayer`, which a VLC-rendered surface does not have.
  public var supportsPictureInPicture: Bool { false }

  public var audioTracks: [TrackOption] {
    tracks(names: mediaPlayer.audioTrackNames, indexes: mediaPlayer.audioTrackIndexes, current: mediaPlayer.currentAudioTrackIndex)
  }

  public var subtitleTracks: [TrackOption] {
    tracks(names: mediaPlayer.videoSubTitlesNames, indexes: mediaPlayer.videoSubTitlesIndexes, current: mediaPlayer.currentVideoSubTitleIndex)
  }

  public func selectAudio(_ id: Int) {
    mediaPlayer.currentAudioTrackIndex = Int32(id)
    continuation?.yield(.tracksChanged)
  }

  public func selectSubtitle(_ id: Int) {
    mediaPlayer.currentVideoSubTitleIndex = Int32(id)
    continuation?.yield(.tracksChanged)
  }

  /// Muting, not disabling the audio track — the selected track stays selected
  /// and comes back exactly as it was.
  public var isMuted: Bool {
    get { mediaPlayer.audio?.isMuted ?? muted }
    set {
      muted = newValue
      mediaPlayer.audio?.isMuted = newValue
    }
  }

  private func tracks(names: [Any], indexes: [Any], current: Int32) -> [TrackOption] {
    zip(names, indexes).compactMap { name, index in
      guard let title = name as? String, let identifier = (index as? NSNumber)?.intValue else { return nil }
      return TrackOption(id: identifier, name: title, isSelected: Int32(identifier) == current)
    }
  }
}

extension VLCPlaybackEngine: VLCMediaPlayerDelegate {
  public nonisolated func mediaPlayerStateChanged(_ aNotification: Notification) {
    Task { @MainActor in handleStateChange() }
  }

  public nonisolated func mediaPlayerTimeChanged(_ aNotification: Notification) {
    Task { @MainActor in publishPositionIfChanged() }
  }

  /// Only publish whole seconds. The UI shows seconds, and every publish is an
  /// observable mutation that re-renders the player.
  @MainActor
  private func publishPositionIfChanged() {
    // Time advancing is the one unambiguous signal that frames are reaching the
    // screen. Clear the spinner on it rather than trusting the state machine to
    // emit a final `.playing` — it does not always get one.
    if mediaPlayer.isPlaying {
      continuation?.yield(.buffering(false))
    }
    // A provider's MPEG-TS has no length at `.playing` time; VLC works it out a
    // moment later. Without this the scrubber kept the 0:00 it was born with.
    if !hasPublishedDuration, duration > 0 {
      hasPublishedDuration = true
      continuation?.yield(.ready(duration: duration))
    }
    let seconds = Int(position)
    guard seconds != lastPublishedSecond else { return }
    lastPublishedSecond = seconds
    continuation?.yield(.position(position))
  }

  @MainActor
  private func handleStateChange() {
    switch mediaPlayer.state {
    case .buffering:
      // VLCKit reports `.buffering` continuously while a live stream fills, not
      // only while it is stalled. Only call it buffering when nothing is
      // actually playing, or the spinner never goes away.
      continuation?.yield(.buffering(!mediaPlayer.isPlaying))
      if !hasReportedReady, mediaPlayer.isPlaying {
        hasReportedReady = true
        continuation?.yield(.ready(duration: duration))
        continuation?.yield(.tracksChanged)
      }
    case .playing:
      startWatchdog?.cancel()
      continuation?.yield(.buffering(false))
      if !hasReportedReady {
        hasReportedReady = true
        continuation?.yield(.ready(duration: duration))
        continuation?.yield(.tracksChanged)
      }
      continuation?.yield(.playing)
    case .opening, .esAdded:
      // Opening is the long part for a provider stream, and it emitted nothing
      // at all — so a slow channel showed a black screen with no indication
      // that anything was happening.
      //
      // `esAdded` is not only a start-up state: VLC keeps discovering
      // elementary streams (extra audio, late subtitles) *after* the picture is
      // up, and raising the spinner then left it stuck over playing video with
      // no further state change to clear it.
      if !mediaPlayer.isPlaying {
        continuation?.yield(.buffering(true))
      }
      if mediaPlayer.state == .esAdded {
        continuation?.yield(.tracksChanged)
      }
    case .paused:
      continuation?.yield(.paused)
    case .stopped, .ended:
      continuation?.yield(.ended)
    case .error:
      continuation?.yield(.failed(PlaybackFailure(message: "The stream could not be opened")))
    default:
      break
    }
  }
}

#endif

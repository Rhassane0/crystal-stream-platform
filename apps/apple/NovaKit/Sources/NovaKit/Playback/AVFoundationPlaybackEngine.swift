import AVFoundation
import Foundation

/// AVPlayer engine — HLS and MP4 only.
///
/// AVPlayer wins where it works: hardware decode with better battery, native
/// AirPlay, Picture in Picture, and the standard tvOS transport. It simply
/// cannot open progressive MPEG-TS or Matroska, which is why the VLC engine
/// exists alongside it.
///
/// Note on headers: there is **no supported API** for custom HTTP headers on an
/// HLS asset. `AVURLAssetHTTPHeaderFieldsKey` is private and must not ship. If
/// an origin requires the provider User-Agent, that stream has to be routed to
/// VLCKit instead.
@MainActor
public final class AVFoundationPlaybackEngine: PlaybackEngine {
  public let kind: PlaybackEngineKind = .avPlayer
  public private(set) var player: AVPlayer?

  private var continuation: AsyncStream<PlaybackEvent>.Continuation?
  private var timeObserver: Any?
  /// Kept here as well as on the player, so it survives a fallback that builds
  /// a new `AVPlayer` for the same item.
  private var muted = false
  private var statusObservation: NSKeyValueObservation?
  private var bufferEmptyObservation: NSKeyValueObservation?
  private var likelyToKeepUpObservation: NSKeyValueObservation?
  private var endObserver: (any NSObjectProtocol)?
  private var failureObserver: (any NSObjectProtocol)?
  private var pendingStartPosition: TimeInterval = 0
  private var hasAppliedStartPosition = false
  /// `play()` is called the moment an item is handed over, which is before the
  /// item is ready. AVPlayer ignores that, and nothing retried once it became
  /// ready — so a live channel sat on a still frame until the viewer hit pause
  /// and play, which is exactly what that does. Remember the intent and honour
  /// it when the item is actually ready.
  private var shouldBePlaying = false

  public let events: AsyncStream<PlaybackEvent>

  public init() {
    var escaped: AsyncStream<PlaybackEvent>.Continuation!
    events = AsyncStream(bufferingPolicy: .bufferingNewest(32)) { escaped = $0 }
    continuation = escaped
  }

  deinit {
    continuation?.finish()
  }

  public func load(_ request: PlaybackRequest) {
    teardownObservers()
    continuation?.yield(.loading)

    let asset = AVURLAsset(url: request.url)
    let item = AVPlayerItem(asset: asset)
    // Time-over-size buffering, matching the Android engine's intent.
    item.preferredForwardBufferDuration = TimeInterval(PlaybackBuffering.minBufferSeconds)

    let player = AVPlayer(playerItem: item)
    player.isMuted = muted
    // Left on for live as well: turning it off is a low-latency trade that also
    // means `play()` on a not-yet-ready item quietly does nothing.
    player.automaticallyWaitsToMinimizeStalling = true
    self.player = player

    pendingStartPosition = request.startPosition
    hasAppliedStartPosition = request.startPosition <= 0
    observe(item: item, player: player)
  }

  public func play() {
    shouldBePlaying = true
    player?.play()
    continuation?.yield(.playing)
  }

  public func pause() {
    shouldBePlaying = false
    player?.pause()
    continuation?.yield(.paused)
  }

  public func stop() {
    shouldBePlaying = false
    player?.pause()
    teardownObservers()
    player?.replaceCurrentItem(with: nil)
    player = nil
  }

  public func seek(to position: TimeInterval) {
    guard let player else { return }
    let time = CMTime(seconds: position, preferredTimescale: 600)
    player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero)
  }

  public var position: TimeInterval {
    guard let seconds = player?.currentTime().seconds, seconds.isFinite else { return 0 }
    return max(seconds, 0)
  }

  public var duration: TimeInterval {
    guard let seconds = player?.currentItem?.duration.seconds, seconds.isFinite else { return 0 }
    return max(seconds, 0)
  }

  public var isPlaying: Bool {
    guard let player else { return false }
    return player.timeControlStatus == .playing
  }

  public var supportsPictureInPicture: Bool { true }

  // MARK: - Tracks

  public var audioTracks: [TrackOption] { options(for: .audible) }
  public var subtitleTracks: [TrackOption] { options(for: .legible) }

  public func selectAudio(_ id: Int) { select(id, in: .audible) }
  /// `presentationSize` stays `.zero` until AVFoundation has a decoded video
  /// track to size, so a stream whose video never decodes never reports one.
  /// Whether AVFoundation has a video track it can actually render.
  ///
  /// Measured against a 1080p HEVC stream in MPEG-2 TS, which is what a
  /// provider's "4K"/HEVC live channels are: AVFoundation reports
  /// `presentationSize` of `.zero` and **no video track at all** — one track,
  /// the audio — while happily playing the sound. It raises no error, so
  /// nothing error-driven ever fires and the viewer gets audio over black.
  /// HEVC in MPEG-2 TS is not a combination Apple's HLS implementation
  /// supports; it wants HEVC in fragmented MP4.
  public var hasVideoOutput: Bool {
    guard let item = player?.currentItem else { return false }
    if item.tracks.contains(where: { $0.assetTrack?.mediaType == .video && $0.isEnabled }) {
      return true
    }
    let size = item.presentationSize
    return size.width > 0 && size.height > 0
  }

  public var isMuted: Bool {
    get { player?.isMuted ?? muted }
    set {
      muted = newValue
      player?.isMuted = newValue
    }
  }

  public func selectSubtitle(_ id: Int) { select(id, in: .legible) }

  private func options(for characteristic: AVMediaCharacteristic) -> [TrackOption] {
    guard let item = player?.currentItem,
          let group = item.asset.mediaSelectionGroup(forMediaCharacteristic: characteristic)
    else { return [] }
    let selected = item.currentMediaSelection.selectedMediaOption(in: group)
    return group.options.enumerated().map { index, option in
      TrackOption(
        id: index,
        name: option.displayName,
        languageCode: option.extendedLanguageTag,
        isSelected: option == selected
      )
    }
  }

  private func select(_ id: Int, in characteristic: AVMediaCharacteristic) {
    guard let item = player?.currentItem,
          let group = item.asset.mediaSelectionGroup(forMediaCharacteristic: characteristic)
    else { return }
    if id < 0 {
      item.select(nil, in: group)
    } else if group.options.indices.contains(id) {
      item.select(group.options[id], in: group)
    }
    continuation?.yield(.tracksChanged)
  }

  // MARK: - Observation

  private func observe(item: AVPlayerItem, player: AVPlayer) {
    statusObservation = item.observe(\.status, options: [.new]) { [weak self] item, _ in
      Task { @MainActor in
        guard let self else { return }
        switch item.status {
        case .readyToPlay:
          self.applyStartPositionIfNeeded()
          self.continuation?.yield(.ready(duration: self.duration))
          self.continuation?.yield(.tracksChanged)
          // The play() that arrived before the item was ready.
          if self.shouldBePlaying, self.player?.timeControlStatus != .playing {
            self.player?.play()
            self.continuation?.yield(.playing)
          }
        case .failed:
          let message = item.error?.localizedDescription ?? "Playback failed"
          self.continuation?.yield(.failed(PlaybackFailure(message: message)))
        default:
          break
        }
      }
    }

    bufferEmptyObservation = item.observe(\.isPlaybackBufferEmpty, options: [.new]) { [weak self] item, _ in
      Task { @MainActor in self?.continuation?.yield(.buffering(item.isPlaybackBufferEmpty)) }
    }

    likelyToKeepUpObservation = item.observe(\.isPlaybackLikelyToKeepUp, options: [.new]) { [weak self] item, _ in
      Task { @MainActor in
        guard let self, item.isPlaybackLikelyToKeepUp else { return }
        self.continuation?.yield(.buffering(false))
        // A stream that filled after a stall needs nudging back into play, but
        // only when it is genuinely stopped — `waitingToPlayAtSpecifiedRate`
        // means AVPlayer is already handling it.
        if self.shouldBePlaying, self.player?.timeControlStatus == .paused {
          self.player?.play()
        }
      }
    }

    timeObserver = player.addPeriodicTimeObserver(
      forInterval: CMTime(seconds: 1, preferredTimescale: 600), queue: .main
    ) { [weak self] time in
      guard time.seconds.isFinite else { return }
      MainActor.assumeIsolated { self?.continuation?.yield(.position(time.seconds)) }
    }

    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.continuation?.yield(.ended) }
    }

    failureObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main
    ) { [weak self] notification in
      // Read the non-Sendable notification here, then hand only the string across.
      let error = notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? Error
      let message = error?.localizedDescription ?? "Playback stalled"
      MainActor.assumeIsolated {
        self?.continuation?.yield(.failed(PlaybackFailure(message: message)))
      }
    }
  }

  private func applyStartPositionIfNeeded() {
    guard !hasAppliedStartPosition, pendingStartPosition > 0 else { return }
    hasAppliedStartPosition = true
    seek(to: pendingStartPosition)
  }

  private func teardownObservers() {
    statusObservation?.invalidate(); statusObservation = nil
    bufferEmptyObservation?.invalidate(); bufferEmptyObservation = nil
    likelyToKeepUpObservation?.invalidate(); likelyToKeepUpObservation = nil
    if let timeObserver { player?.removeTimeObserver(timeObserver) }
    timeObserver = nil
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = nil
    if let failureObserver { NotificationCenter.default.removeObserver(failureObserver) }
    failureObserver = nil
  }
}

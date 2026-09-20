import Foundation
#if canImport(AVFAudio)
import AVFAudio
#endif

/// Owns the active engine, the one-shot HLS fallback, and the progress stream.
///
/// Views talk to this, never to an engine. That keeps two invariants from the
/// Android app: every play is recorded in watch history, and a live playback
/// error gets exactly one `.ts` → `.m3u8` retry before it is shown as an error.
@MainActor
@Observable
public final class PlaybackController {
  public private(set) var engine: (any PlaybackEngine)?
  public private(set) var request: PlaybackRequest?
  public private(set) var state: State = .idle
  public private(set) var position: TimeInterval = 0
  public private(set) var duration: TimeInterval = 0
  public private(set) var isBuffering = false
  public private(set) var audioTracks: [TrackOption] = []
  public private(set) var subtitleTracks: [TrackOption] = []

  /// Each fallback is allowed once per item, exactly like `MainActivity.kt`.
  private var hasTriedHLSFallback = false
  private var hasTriedTransportStreamFallback = false
  private var eventTask: Task<Void, Never>?
  private var openDeadline: Task<Void, Never>?

  /// How long a live stream may sit without producing a frame before the other
  /// variant is tried. Measured against the live panel: 4 of 40 sampled
  /// channels serve `.ts` but let an `.m3u8` request hang, and 3 do the
  /// reverse. Neither extension is universally right, and a hang never raises
  /// an error — so without a deadline those channels simply never start.
  public static let liveOpenDeadline: Duration = .seconds(6)

  public var onProgress: (@MainActor (TimeInterval, TimeInterval) -> Void)?
  public var onEnded: (@MainActor () -> Void)?

  public enum State: Equatable, Sendable {
    case idle
    case loading
    case playing
    case paused
    case failed(PlaybackFailure)
  }

  public init() {}

  public var engineKind: PlaybackEngineKind? { engine?.kind }
  public var supportsPictureInPicture: Bool { engine?.supportsPictureInPicture ?? false }

  /// True when the item needs VLCKit and this build has not linked it. The UI
  /// says so plainly rather than showing a generic playback error.
  public var isUnplayableWithoutVLC: Bool {
    guard let request else { return false }
    return PlaybackEngineFactory.engineKind(for: request.url) == .vlc
      && !PlaybackEngineFactory.isVLCAvailable
  }

  public func start(_ request: PlaybackRequest) {
    hasTriedHLSFallback = false
    hasTriedTransportStreamFallback = false
    // Open the variant this build can actually decode; see
    // PlaybackRequest.preferredForAvailableEngines().
    let preferred = request.preferredForAvailableEngines()
    // Preferring HLS up front still counts as "the HLS attempt", so a failure
    // goes on to try progressive MPEG-TS rather than retrying the same URL.
    hasTriedHLSFallback = preferred.url != request.url
    load(preferred)
  }

  private func load(_ request: PlaybackRequest) {
    stopEngine()
    configureAudioSession()

    self.request = request
    state = .loading
    position = request.startPosition
    duration = 0

    let engine = PlaybackEngineFactory.engine(for: request)
    self.engine = engine
    observe(engine)
    engine.load(request)
    engine.play()
    startOpenDeadlineIfNeeded(for: request)
  }

  /// Only live, and only while a different variant is still untried — a VOD
  /// stream has nothing to fall back to, and the last attempt must be allowed
  /// to take as long as it needs rather than being cut short.
  private func startOpenDeadlineIfNeeded(for request: PlaybackRequest) {
    openDeadline?.cancel()
    openDeadline = nil
    guard request.isLive, hasUntriedVariant(for: request) else { return }
    openDeadline = Task { [weak self] in
      try? await Task.sleep(for: PlaybackController.liveOpenDeadline)
      guard !Task.isCancelled, let self else { return }
      guard self.state == .loading else { return }
      self.handleFailure(PlaybackFailure(message: "The stream did not start"))
    }
  }

  private func hasUntriedVariant(for request: PlaybackRequest) -> Bool {
    if !hasTriedHLSFallback, request.hlsFallback() != nil { return true }
    if !hasTriedTransportStreamFallback,
       PlaybackEngineFactory.isVLCAvailable,
       request.transportStreamFallback() != nil { return true }
    return false
  }

  public func play() {
    engine?.play()
    state = .playing
  }

  public func pause() {
    engine?.pause()
    state = .paused
  }

  public func togglePlayPause() {
    if state == .playing { pause() } else { play() }
  }

  public func seek(to position: TimeInterval) {
    // Live has no seekable window — the transport hides scrubbing entirely.
    guard request?.isLive != true else { return }
    engine?.seek(to: position)
    self.position = position
  }

  public func skip(by delta: TimeInterval) {
    guard request?.isLive != true else { return }
    seek(to: max(0, min(position + delta, duration > 0 ? duration : position + delta)))
  }

  public func selectAudio(_ id: Int) {
    engine?.selectAudio(id)
    refreshTracks()
  }

  public func selectSubtitle(_ id: Int) {
    engine?.selectSubtitle(id)
    refreshTracks()
  }

  public func stop() {
    stopEngine()
    request = nil
    state = .idle
    position = 0
    duration = 0
    deactivateAudioSession()
  }

  /// Manual retry from the player's error row.
  public func retry() {
    guard let request else { return }
    hasTriedHLSFallback = false
    hasTriedTransportStreamFallback = false
    load(request)
  }

  private func stopEngine() {
    eventTask?.cancel()
    eventTask = nil
    openDeadline?.cancel()
    openDeadline = nil
    engine?.stop()
    engine = nil
    isBuffering = false
    audioTracks = []
    subtitleTracks = []
  }

  private func observe(_ engine: any PlaybackEngine) {
    eventTask = Task { [weak self] in
      for await event in engine.events {
        guard let self else { return }
        self.handle(event)
      }
    }
  }

  /// Test seam: replay a single engine event through the same reducer the
  /// event loop uses, without standing up a real engine.
  func applyForTesting(_ event: PlaybackEvent) { handle(event) }

  private func handle(_ event: PlaybackEvent) {
    switch event {
    case .loading:
      state = .loading
    case .buffering(let active):
      isBuffering = active
    case .ready(let duration):
      self.duration = duration
      refreshTracks()
      state = .playing
    case .playing:
      isBuffering = false
      state = .playing
      openDeadline?.cancel()
    case .paused:
      state = .paused
    case .position(let value):
      position = value
      // Frames are advancing, so whatever the engine last said about buffering
      // is stale. This is what kept a spinner on top of playing video.
      if isBuffering { isBuffering = false }
      // Same reasoning for the coarse state: an engine that starts playing
      // without ever emitting `.ready` or `.playing` would otherwise sit in
      // `.loading` forever, and the view shows its loader for that too.
      if state == .loading { state = .playing }
      openDeadline?.cancel()
      onProgress?(value, duration)
    case .tracksChanged:
      refreshTracks()
    case .ended:
      onEnded?()
      state = .idle
    case .failed(let failure):
      handleFailure(failure)
    }
  }

  /// `MainActivity.kt:1530` — on a live error, rewrite `.ts` to `.m3u8` and try
  /// once. It is why some channels work at all; the engine swap from VLCKit to
  /// AVPlayer that comes with it is a bonus, not the reason.
  private func handleFailure(_ failure: PlaybackFailure) {
    if !hasTriedHLSFallback, let fallback = request?.hlsFallback() {
      hasTriedHLSFallback = true
      load(fallback)
      return
    }
    // If HLS was tried first and failed, progressive MPEG-TS is still worth one
    // attempt — but only in a build that can decode it.
    if !hasTriedTransportStreamFallback,
       PlaybackEngineFactory.isVLCAvailable,
       let fallback = request?.transportStreamFallback() {
      hasTriedTransportStreamFallback = true
      load(fallback)
      return
    }
    state = .failed(failure)
  }

  private func refreshTracks() {
    audioTracks = engine?.audioTracks ?? []
    subtitleTracks = engine?.subtitleTracks ?? []
  }

  // MARK: - Audio session

  private func configureAudioSession() {
    #if os(iOS) || os(tvOS)
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .moviePlayback, options: [])
      try session.setActive(true)
    } catch {
      // Not fatal: playback still works, it just will not mix or background-play well.
    }
    #endif
  }

  private func deactivateAudioSession() {
    #if os(iOS) || os(tvOS)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    #endif
  }
}

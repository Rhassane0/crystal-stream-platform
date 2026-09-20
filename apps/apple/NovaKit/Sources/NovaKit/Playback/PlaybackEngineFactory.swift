import Foundation

/// Picks the engine by container. Defaults to VLCKit when the extension is
/// unknown, because an unknown live URL from these providers is far more likely
/// to be MPEG-TS than anything AVPlayer can open.
public enum PlaybackEngineFactory {
  /// Containers AVPlayer handles natively.
  static let avPlayerExtensions: Set<String> = ["m3u8", "mp4", "m4v", "mov", "m4a", "aac", "mp3"]

  /// Containers AVPlayer cannot open at all.
  static let vlcExtensions: Set<String> = ["ts", "mkv", "avi", "mpegts", "m2ts", "flv", "wmv", "webm", "ogv", "mpg", "mpeg", "divx", "vob", "rmvb", "3gp"]

  public static func engineKind(for url: URL) -> PlaybackEngineKind {
    let ext = url.pathExtension.lowercased()
    if avPlayerExtensions.contains(ext) { return .avPlayer }
    if vlcExtensions.contains(ext) { return .vlc }

    // No usable extension. A path that looks like an Xtream live route is TS.
    let path = url.path.lowercased()
    if path.contains("/live/") { return .vlc }
    return .vlc
  }

  /// Supplies the VLC engine.
  ///
  /// VLCKit is linked by the *app* targets, not by NovaKit: keeping the
  /// dependency out of this package means the contract tests still build and run
  /// on a machine that has not downloaded 1.7 GB of xcframeworks. The app
  /// registers its engine at startup with `registerVLCEngine(_:)`.
  @MainActor
  private static var vlcEngineProvider: (() -> any PlaybackEngine)?

  /// Called once at launch by each app target.
  @MainActor
  public static func registerVLCEngine(_ provider: @escaping () -> any PlaybackEngine) {
    vlcEngineProvider = provider
  }

  /// Builds the engine for a request. Without a registered VLC engine this
  /// falls back to AVPlayer, and the caller learns from `isVLCAvailable` that
  /// MPEG-TS will not play.
  @MainActor
  public static func engine(for request: PlaybackRequest) -> any PlaybackEngine {
    switch engineKind(for: request.url) {
    case .avPlayer:
      return AVFoundationPlaybackEngine()
    case .vlc:
      return vlcEngineProvider?() ?? AVFoundationPlaybackEngine()
    }
  }

  /// False in a build that has not linked VLCKit. The player UI uses this to
  /// explain a `.ts` failure honestly instead of showing a generic error, and
  /// `PlaybackRequest.preferredForAvailableEngines()` uses it to decide whether
  /// to ask the provider for HLS instead.
  @MainActor
  public static var isVLCAvailable: Bool { vlcEngineProvider != nil }
}

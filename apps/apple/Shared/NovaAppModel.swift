import NovaKit
import Observation
import SwiftUI

/// One object the whole app observes: configuration, the catalog store, the
/// player, and the language toggle that drives layout direction.
public enum NovaTab: Hashable, Sendable {
  case home, live, movies, series, settings
}

@MainActor
@Observable
public final class NovaAppModel {
  public let configuration: NovaConfiguration
  public let store: CatalogStore
  public let playback = PlaybackController()
  public let library: LocalLibraryStore

  /// What the player is showing, so the chrome can offer the right favourite
  /// toggle without matching on title.
  public private(set) var nowPlaying: CatalogItem?

  /// Arabic is the default, so the app is right-to-left until told otherwise.
  public var language: String {
    didSet {
      guard language != oldValue else { return }
      library.language = language
    }
  }

  /// Where each section was left: which package was chosen, and which rail was
  /// on screen.
  ///
  /// `SectionView` holds this in `@State` otherwise, and a tab switch recreates
  /// the view — so returning to Live landed back at the top of the default
  /// package order. Nothing had actually unloaded, but everything scrolled to
  /// was gone from view, which reads as items disappearing. This is the
  /// `rememberScroll()` behaviour the web app has.
  public struct SectionState: Sendable, Equatable {
    public var selectedCategory: String?
    /// Id of the rail that was on screen, so the list can be put back.
    public var anchorRailId: String?
  }

  public var sectionState: [String: SectionState] = [:]

  public func sectionState(for kind: String) -> SectionState {
    sectionState[kind] ?? SectionState()
  }

  /// What has been typed on the sign-in screen.
  ///
  /// This lives here rather than in `ConnectView`'s `@State` for the same reason
  /// `selectedTab` does: the root is re-keyed on the language to fix the
  /// mirrored-layout bug, and a re-key throws `@State` away. That did not matter
  /// while the only language switch was in Settings, behind signing in — but the
  /// sign-in screen now has one of its own, and without this, using it would
  /// wipe a half-typed form. Cleared on a successful connect.
  ///
  /// `method` is the raw value of `ConnectView.Method`; the enum is phone-only
  /// and this type is shared with the TV app.
  public struct ConnectDraft: Sendable, Equatable {
    public var method = "account"
    /// The account tab asks for an activation code instead of email + password.
    public var usesActivationCode = false
    public var email = ""
    public var password = ""
    public var activationCode = ""
    public var host = ""
    public var username = ""
    public var providerPassword = ""
    public var playlistURL = ""

    public init() {}
  }

  public var connectDraft = ConnectDraft()

  /// Which tab is showing.
  ///
  /// Lives here rather than in `RootView` because the root is re-keyed on the
  /// language to fix the mirrored-layout bug, which throws away `@State`.
  /// Without this, changing the language in Settings dropped you back on Home.
  public var selectedTab: NovaTab = .home

  /// Set when configuration is missing, so the app can say so instead of
  /// failing later as an unexplained network error.
  public private(set) var configurationError: String?

  public var isArabic: Bool { language == "ar" }
  public var strings: NovaStrings { NovaStrings(isArabic: isArabic) }
  public var layoutDirection: LayoutDirection { isArabic ? .rightToLeft : .leftToRight }

  public init() {
    let library = LocalLibraryStore()
    self.library = library
    self.language = library.language

    let configuration: NovaConfiguration
    var failure: String?
    do {
      configuration = try NovaConfiguration.fromBundle()
    } catch {
      failure = error.localizedDescription
      // A placeholder keeps the object graph valid; every call fails loudly.
      configuration = NovaConfiguration(
        apiURL: "https://invalid.invalid",
        supabaseURL: "https://invalid.invalid",
        supabasePublishableKey: ""
      )
    }
    self.configuration = configuration
    self.configurationError = failure
    self.store = CatalogStore(
      configuration: configuration,
      library: library,
      session: SessionStore(keychain: configuration.keychain)
    )

    NovaWatchReporter.shared.configure(library: library)
  }

  // MARK: - Debug entry

  /// Debug builds accept `-debug_m3u_url <url>` so a simulator or a device can
  /// be driven without typing a playlist on screen. This is the counterpart of
  /// the Android debug affordance (`--es debug_m3u_url <url>`), and it is
  /// compiled out of release builds entirely.
  public func loadDebugPlaylistIfRequested() async -> Bool {
    #if DEBUG
    let arguments = ProcessInfo.processInfo.arguments

    // `-debug_language ar|en` starts in a given language, for checking layout
    // direction without driving Settings by hand.
    if let flag = arguments.firstIndex(of: "-debug_language"),
       arguments.index(after: flag) < arguments.endIndex {
      let value = arguments[arguments.index(after: flag)]
      if value == "ar" || value == "en" { language = value }
    }

    // `-debug_m3u_url` connects a playlist; without it the saved session is
    // restored as normal.
    if let flag = arguments.firstIndex(of: "-debug_m3u_url"),
       arguments.index(after: flag) < arguments.endIndex {
      let url = arguments[arguments.index(after: flag)]
      if !url.isEmpty { await store.loadPersonalM3U(url: url) }
    } else {
      return false
    }
    await startDebugPlaybackIfRequested()
    return true
    #else
    return false
    #endif
  }

  /// `-debug_play_first` starts the first playable item, which is how playback
  /// is verified without a tap. Deliberately separate from the playlist flag:
  /// nesting it inside meant a run that restored a saved session never played
  /// anything, and the resulting screenshots of Home were misread as the player
  /// closing itself.
  public func startDebugPlaybackIfRequested() async {
    #if DEBUG
    let arguments = ProcessInfo.processInfo.arguments
    guard arguments.contains("-debug_play_first") else { return }
    // `-debug_play_index N` picks a different item, so more than one can be
    // checked without tapping.
    var offset = 0
    if let flag = arguments.firstIndex(of: "-debug_play_index"),
       arguments.index(after: flag) < arguments.endIndex {
      offset = Int(arguments[arguments.index(after: flag)]) ?? 0
    }
    // The catalogue may still be arriving from cache or the network.
    for _ in 0..<40 {
      let playable = store.allItems.filter { $0.streamUrl != nil }
      if playable.count > offset {
        play(playable[offset])
        return
      }
      try? await Task.sleep(for: .milliseconds(250))
    }
    #endif
  }

  // MARK: - Playback entry point

  /// The single route into playback. Every play goes through here so watch
  /// history and resume positions are always written — the web app's
  /// `playItem()` rule, which exists because UI code used to call the engine
  /// directly and silently skipped history.
  public func play(_ item: CatalogItem, startAt: TimeInterval? = nil) {
    guard let streamUrl = item.streamUrl, let url = URL(string: streamUrl) else { return }

    let isLive = item.kind == "live"
    let resumePosition: TimeInterval = {
      guard !isLive, library.autoResume else { return 0 }
      if let startAt { return startAt }
      guard let progress = library.progress(for: item), progress.isResumable else { return 0 }
      return progress.positionSeconds
    }()

    nowPlaying = item
    library.recordWatch(item)
    // The player needs the provider's single connection to itself.
    store.setPrefetchSuspended(true)

    playback.onProgress = { [weak self] position, duration in
      guard let self, !isLive, duration > 0 else { return }
      self.library.record(
        progress: PlaybackProgress(positionSeconds: position, durationSeconds: duration),
        for: item.id
      )
    }
    playback.onEnded = { [weak self] in
      guard let self, !isLive else { return }
      self.library.record(
        progress: PlaybackProgress(positionSeconds: 0, durationSeconds: 1, updatedAt: Date()),
        for: item.id
      )
    }
    playback.start(
      PlaybackRequest(url: url, title: item.title, isLive: isLive, startPosition: resumePosition)
    )
  }

  public func play(episode: CatalogEpisode, seriesTitle: String) {
    guard let url = URL(string: episode.streamUrl) else { return }

    // Watch history records the **series**, not the episode.
    //
    // This path recorded nothing at all, which is why series never appeared in
    // "Last watched" while films and channels did. The series is the thing
    // someone wants to get back to — an episode card on Home would have no
    // artwork of its own and no way back to the season list.
    let series = store.item(kind: "series", id: episode.seriesId)
    nowPlaying = series
    if let series { library.recordWatch(series) }
    store.setPrefetchSuspended(true)
    let resume: TimeInterval = {
      guard library.autoResume,
            let progress = library.playbackProgress[episode.id], progress.isResumable
      else { return 0 }
      return progress.positionSeconds
    }()

    playback.onProgress = { [weak self] position, duration in
      guard let self, duration > 0 else { return }
      self.library.record(
        progress: PlaybackProgress(positionSeconds: position, durationSeconds: duration),
        for: episode.id
      )
    }
    playback.onEnded = nil
    playback.start(
      PlaybackRequest(
        url: url,
        title: "\(seriesTitle) · S\(episode.season)E\(episode.episode)",
        isLive: false,
        startPosition: resume
      )
    )
  }

  /// Called when the player closes: catalog work resumes and any page load
  /// deferred during playback is replayed.
  public func stopPlayback() {
    playback.stop()
    nowPlaying = nil
    store.setPrefetchSuspended(false)
  }

  public func progressFraction(for item: CatalogItem) -> Double? {
    guard let progress = library.progress(for: item), progress.isResumable else { return nil }
    return progress.fraction
  }
}

/// Bridge so App Intents can read watch history without owning the app model.
final class NovaWatchReporter: @unchecked Sendable {
  static let shared = NovaWatchReporter()
  private var library: LocalLibraryStore?
  private let lock = NSLock()

  func configure(library: LocalLibraryStore) {
    lock.lock(); defer { lock.unlock() }
    self.library = library
  }

  var recentItems: [CatalogItem] {
    lock.lock(); defer { lock.unlock() }
    return library?.watchHistory.map(\.item) ?? []
  }
}

import Foundation

/// Favourites, resume positions, watch history and player settings.
///
/// The web app keeps these in `localStorage` (`nova-watch-history`,
/// `nova-favorites`, …). Here they live in `UserDefaults` under the same
/// semantics, so the two clients behave identically for the same account.
public final class LocalLibraryStore: @unchecked Sendable {
  private let defaults: UserDefaults
  private let lock = NSLock()

  public init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
  }

  private enum Key {
    static let favorites = "nova-favorites"
    static let favoriteItems = "nova-favorite-items"
    static let progress = "nova-playback-progress"
    static let history = "nova-watch-history"
    static let autoResume = "nova-auto-resume"
    static let language = "nova-language"
  }

  /// Items are keyed `"kind:id"`, the same merge key the catalog pages use.
  public var favoriteIds: Set<String> {
    lock.lock(); defer { lock.unlock() }
    return Set(defaults.stringArray(forKey: Key.favorites) ?? [])
  }

  /// The favourited items themselves, newest first.
  ///
  /// The ids alone were not enough. `CatalogStore.favoriteItems` resolved them
  /// against the catalogue held in memory, so on a cold launch — before the
  /// package a favourite came from happens to have been loaded — Favourites was
  /// an empty screen and the Home rail was missing entirely. Watch history
  /// already stored the whole item for exactly this reason; favourites now do
  /// too.
  ///
  /// `Key.favorites` stays the record of membership, so a favourite saved by an
  /// older build still counts even though no item was kept beside it.
  public var favoriteEntries: [CatalogItem] {
    lock.lock(); defer { lock.unlock() }
    guard let data = defaults.data(forKey: Key.favoriteItems),
          let decoded = try? NovaJSON.decoder.decode([CatalogItem].self, from: data)
    else { return [] }
    return decoded
  }

  public func isFavorite(_ item: CatalogItem) -> Bool {
    favoriteIds.contains(item.mergeKey)
  }

  @discardableResult
  public func toggleFavorite(_ item: CatalogItem) -> Bool {
    lock.lock(); defer { lock.unlock() }
    var ids = Set(defaults.stringArray(forKey: Key.favorites) ?? [])
    var entries = (defaults.data(forKey: Key.favoriteItems)
      .flatMap { try? NovaJSON.decoder.decode([CatalogItem].self, from: $0) }) ?? []
    let key = item.mergeKey
    let added: Bool
    if ids.contains(key) {
      ids.remove(key)
      entries.removeAll { $0.mergeKey == key }
      added = false
    } else {
      ids.insert(key)
      entries.removeAll { $0.mergeKey == key }
      entries.insert(item, at: 0)
      added = true
    }
    defaults.set(Array(ids), forKey: Key.favorites)
    if let data = try? NovaJSON.encoder.encode(entries) {
      defaults.set(data, forKey: Key.favoriteItems)
    }
    return added
  }

  // MARK: - Resume positions

  public var playbackProgress: [String: PlaybackProgress] {
    lock.lock(); defer { lock.unlock() }
    guard let data = defaults.data(forKey: Key.progress),
          let decoded = try? NovaJSON.decoder.decode([String: PlaybackProgress].self, from: data)
    else { return [:] }
    return decoded
  }

  public func progress(for item: CatalogItem) -> PlaybackProgress? {
    playbackProgress[item.id]
  }

  public func record(progress: PlaybackProgress, for itemId: String) {
    lock.lock(); defer { lock.unlock() }
    var all = (defaults.data(forKey: Key.progress)
      .flatMap { try? NovaJSON.decoder.decode([String: PlaybackProgress].self, from: $0) }) ?? [:]
    // A finished item stops being a resume candidate.
    if progress.isComplete {
      all.removeValue(forKey: itemId)
    } else {
      all[itemId] = progress
    }
    if let data = try? NovaJSON.encoder.encode(all) {
      defaults.set(data, forKey: Key.progress)
    }
  }

  // MARK: - Watch history

  /// "Last watched" on Home. Written by every play — route playback through the
  /// controller so this is never bypassed, exactly as `playItem()` does on the
  /// web side.
  public var watchHistory: [WatchHistoryEntry] {
    lock.lock(); defer { lock.unlock() }
    guard let data = defaults.data(forKey: Key.history),
          let decoded = try? NovaJSON.decoder.decode([WatchHistoryEntry].self, from: data)
    else { return [] }
    return decoded
  }

  public func recordWatch(_ item: CatalogItem, limit: Int = 30) {
    lock.lock(); defer { lock.unlock() }
    var entries = (defaults.data(forKey: Key.history)
      .flatMap { try? NovaJSON.decoder.decode([WatchHistoryEntry].self, from: $0) }) ?? []
    entries.removeAll { $0.key == item.mergeKey }
    entries.insert(WatchHistoryEntry(item: item, watchedAt: Date()), at: 0)
    if entries.count > limit { entries = Array(entries.prefix(limit)) }
    if let data = try? NovaJSON.encoder.encode(entries) {
      defaults.set(data, forKey: Key.history)
    }
  }

  public func clearHistory() {
    lock.lock(); defer { lock.unlock() }
    defaults.removeObject(forKey: Key.history)
  }

  // MARK: - Player settings

  public var autoResume: Bool {
    get {
      lock.lock(); defer { lock.unlock() }
      return defaults.object(forKey: Key.autoResume) as? Bool ?? true
    }
    set {
      lock.lock(); defer { lock.unlock() }
      defaults.set(newValue, forKey: Key.autoResume)
    }
  }

  /// Arabic is the default — the apps are RTL-first with an EN toggle, not the
  /// other way round (`js/i18n.js`: `localStorage['nova-language'] || 'ar'`).
  public var language: String {
    get {
      lock.lock(); defer { lock.unlock() }
      return defaults.string(forKey: Key.language) ?? "ar"
    }
    set {
      lock.lock(); defer { lock.unlock() }
      defaults.set(newValue, forKey: Key.language)
    }
  }

  /// Sign-out clears the library but not the language choice.
  public func clearLibrary() {
    lock.lock(); defer { lock.unlock() }
    defaults.removeObject(forKey: Key.favorites)
    defaults.removeObject(forKey: Key.favoriteItems)
    defaults.removeObject(forKey: Key.progress)
    defaults.removeObject(forKey: Key.history)
  }
}

public struct PlaybackProgress: Codable, Hashable, Sendable {
  public let positionSeconds: Double
  public let durationSeconds: Double
  public let updatedAt: Date

  public init(positionSeconds: Double, durationSeconds: Double, updatedAt: Date = Date()) {
    self.positionSeconds = positionSeconds
    self.durationSeconds = durationSeconds
    self.updatedAt = updatedAt
  }

  public var fraction: Double {
    guard durationSeconds > 0 else { return 0 }
    return min(max(positionSeconds / durationSeconds, 0), 1)
  }

  /// Treated as finished past 95%, so the last credits do not linger in
  /// "Continue watching".
  public var isComplete: Bool { fraction >= 0.95 }

  /// Below 15 seconds there is nothing worth resuming.
  public var isResumable: Bool { positionSeconds > 15 && !isComplete }
}

public struct WatchHistoryEntry: Codable, Hashable, Sendable, Identifiable {
  public let item: CatalogItem
  public let watchedAt: Date

  public var id: String { item.mergeKey }
  public var key: String { item.mergeKey }

  public init(item: CatalogItem, watchedAt: Date) {
    self.item = item
    self.watchedAt = watchedAt
  }
}

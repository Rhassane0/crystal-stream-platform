import CryptoKit
import Foundation

/// On-device catalog cache — the iOS counterpart of `CatalogCache.kt` (Room).
///
/// The point is the same as on Android: open the library from disk immediately
/// and refresh behind it, rather than making the customer wait on a panel that
/// allows one connection at a time. Two properties carry over from
/// `StreamingReplace`:
///
/// * **Bounded writes.** Each category page is its own small file. A catalog is
///   never written as one large blob, so a 100k-item provider cannot spike
///   memory or block on a single giant serialisation.
/// * **Bounded footprint.** Page files are capped in count and evicted oldest
///   first, so the cache cannot grow without limit.
///
/// Credentials are never written here. The cache is keyed by a SHA-256
/// fingerprint of the request, which identifies the provider without being
/// reversible — the same trick the vault uses server-side.
public actor CatalogCache {
  private let root: URL
  private let fileManager = FileManager.default

  /// Sized for a warmed catalogue, not for a few opened rails.
  ///
  /// The background warm-up walks every category the provider has — 855 on the
  /// account this was measured against — so a cap of 80 meant it evicted 90% of
  /// its own work as it went and the next launch started cold anyway. At the
  /// typical page size here that ceiling is tens of megabytes in `Caches`,
  /// which iOS may purge under pressure. That is the correct trade: losing it
  /// costs a refetch, keeping it makes a relaunch instant.
  private static let maxPageFiles = 1_000
  private static let maxItemsPerPage = 300
  /// Directory walks are not free, and the warm-up writes hundreds of pages in
  /// a row. Count writes and only walk when one could plausibly have pushed the
  /// directory over the cap.
  private static let evictionCheckInterval = 50
  private var writesSinceEvictionCheck = 0

  public init(directoryName: String = "nova-catalog") {
    let base = fileManager.urls(for: .cachesDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSTemporaryDirectory())
    root = base.appending(path: directoryName, directoryHint: .isDirectory)
  }

  // MARK: - Keys

  /// A stable, non-reversible identifier for a provider. Two different accounts
  /// on the same host get different caches; the same account gets the same one
  /// across launches.
  public static func fingerprint(for request: IptvPreviewRequest) -> String {
    let material: String = switch request.type {
    case "xtream":
      "xtream|\(request.host ?? "")|\(request.username ?? "")"
    default:
      "m3u|\(request.url ?? "")"
    }
    return SHA256.hash(data: Data(material.utf8))
      .prefix(16)
      .map { String(format: "%02x", $0) }
      .joined()
  }

  private func providerDirectory(_ fingerprint: String) -> URL {
    root.appending(path: fingerprint, directoryHint: .isDirectory)
  }

  private func pagesDirectory(_ fingerprint: String) -> URL {
    providerDirectory(fingerprint).appending(path: "pages", directoryHint: .isDirectory)
  }

  /// `kind` and `categoryId` both reach the filesystem, so the id is hashed
  /// rather than interpolated — provider category ids are arbitrary strings.
  private func pageFile(_ fingerprint: String, kind: String, categoryId: String?) -> URL {
    let suffix = categoryId.map {
      SHA256.hash(data: Data($0.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
    } ?? "all"
    return pagesDirectory(fingerprint).appending(path: "\(kind)-\(suffix).json")
  }

  // MARK: - Catalog snapshot

  public func loadCatalog(fingerprint: String) -> CatalogSnapshot? {
    let url = providerDirectory(fingerprint).appending(path: "catalog.json")
    guard let data = try? Data(contentsOf: url) else { return nil }
    return try? NovaJSON.decoder.decode(CatalogSnapshot.self, from: data)
  }

  public func save(catalog: CatalogSnapshot, fingerprint: String) {
    let directory = providerDirectory(fingerprint)
    try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    // The category index is what makes the app usable offline; the item window
    // that came with it is small enough to keep alongside.
    guard let data = try? NovaJSON.encoder.encode(catalog) else { return }
    try? data.write(to: directory.appending(path: "catalog.json"), options: .atomic)
  }

  // MARK: - Pages

  /// A cached page carries its own identity.
  ///
  /// The first version stored a bare `[CatalogItem]` and tried to recover which
  /// category it belonged to from `items.first?.categoryId` when restoring.
  /// That does not round-trip — the filename hash is one-way, and an "all
  /// kinds" page has items from many categories — so pages came back under the
  /// wrong key and a rail would show another category's items and count.
  public struct CachedPage: Codable, Sendable {
    public let kind: String
    public let categoryId: String?
    /// The provider's total for this category, not the number cached here.
    public let total: Int
    public let items: [CatalogItem]
  }

  /// Whether this category is already cached and recent enough to leave alone.
  ///
  /// A `stat`, not a decode. The warm-up asks this once per category — 855
  /// times on a real account — so it has to stay off the expensive path, and
  /// on a relaunch with a full cache the whole walk costs almost nothing.
  public func hasFreshPage(
    fingerprint: String, kind: String, categoryId: String?, maxAge: TimeInterval = 86_400
  ) -> Bool {
    let url = pageFile(fingerprint, kind: kind, categoryId: categoryId)
    guard let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?
      .contentModificationDate
    else { return false }
    return Date().timeIntervalSince(modified) < maxAge
  }

  public func loadPage(fingerprint: String, kind: String, categoryId: String?) -> CachedPage? {
    let url = pageFile(fingerprint, kind: kind, categoryId: categoryId)
    guard let data = try? Data(contentsOf: url) else { return nil }
    return try? NovaJSON.decoder.decode(CachedPage.self, from: data)
  }

  public func save(
    page items: [CatalogItem],
    total: Int,
    fingerprint: String,
    kind: String,
    categoryId: String?
  ) {
    guard !items.isEmpty else { return }
    let directory = pagesDirectory(fingerprint)
    try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)

    let page = CachedPage(
      kind: kind,
      categoryId: categoryId,
      total: total,
      items: Array(items.prefix(Self.maxItemsPerPage))
    )
    guard let data = try? NovaJSON.encoder.encode(page) else { return }
    try? data.write(to: pageFile(fingerprint, kind: kind, categoryId: categoryId), options: .atomic)

    writesSinceEvictionCheck += 1
    if writesSinceEvictionCheck >= Self.evictionCheckInterval {
      writesSinceEvictionCheck = 0
      evictIfNeeded(in: directory)
    }
  }

  /// The most recently written pages, so the library opens from disk at launch.
  ///
  /// Bounded on purpose. Once the warm-up has run, this directory holds the
  /// whole catalogue — decoding all of it and inserting a quarter of a million
  /// items on the main actor would trade a fast launch for a frozen one. The
  /// newest pages cover Home and the sections the customer actually opened;
  /// anything else is read back one page at a time by `loadPage`, off the hot
  /// path, when a rail asks for it.
  public func loadAllPages(fingerprint: String, limit: Int = 48) -> [CachedPage] {
    let directory = pagesDirectory(fingerprint)
    guard let files = try? fileManager.contentsOfDirectory(
      at: directory, includingPropertiesForKeys: [.contentModificationDateKey]
    ) else { return [] }

    let newestFirst = files
      .filter { $0.pathExtension == "json" }
      .sorted { left, right in
        let leftDate = (try? left.resourceValues(forKeys: [.contentModificationDateKey]))?
          .contentModificationDate ?? .distantPast
        let rightDate = (try? right.resourceValues(forKeys: [.contentModificationDateKey]))?
          .contentModificationDate ?? .distantPast
        return leftDate > rightDate
      }
      .prefix(limit)

    return newestFirst.compactMap { url in
      guard let data = try? Data(contentsOf: url) else { return nil }
      return try? NovaJSON.decoder.decode(CachedPage.self, from: data)
    }
  }

  // MARK: - Local search

  /// Searches the warmed page files.
  ///
  /// This exists because the alternative was catastrophic. Xtream has no
  /// server-side search, so the store used to search a kind by asking for
  /// `get_live_streams` with **no** `category_id` — the provider's entire stream
  /// list, tens of thousands of objects and tens of megabytes, once per kind.
  /// That is the same request the section screens go out of their way never to
  /// make (see the note above `SectionView.categoryRails`), and it is why
  /// searching took tens of seconds.
  ///
  /// The background warm-up has already fetched every category and written it
  /// here, so the answer is almost always on disk. Reading it is bounded three
  /// ways: only the kinds asked for, at most `fileBudget` files, and it stops as
  /// soon as it has `limit` matches. Files are walked newest-first, so a budget
  /// that runs out still covers what the customer has been browsing.
  ///
  /// The walk is cancellable: a superseded query stops instead of finishing a
  /// scan nobody is waiting for any more.
  public struct SearchResult: Sendable {
    public let items: [CatalogItem]
    /// False when a budget ran out, so the caller knows the answer is a window
    /// over the matches rather than all of them.
    public let isComplete: Bool
  }

  public func search(
    fingerprint: String,
    kinds: [String],
    needle: String,
    limit: Int = 240,
    fileBudget: Int = 1_200
  ) -> SearchResult {
    guard !needle.isEmpty, !kinds.isEmpty else { return SearchResult(items: [], isComplete: true) }
    let directory = pagesDirectory(fingerprint)
    guard let files = try? fileManager.contentsOfDirectory(
      at: directory, includingPropertiesForKeys: [.contentModificationDateKey]
    ) else { return SearchResult(items: [], isComplete: true) }

    // `pageFile` names every page `<kind>-<hash>.json`, so the kind filter is a
    // string comparison rather than a decode of every file in the directory.
    let candidates = files
      .filter { url in
        url.pathExtension == "json" && kinds.contains { url.lastPathComponent.hasPrefix("\($0)-") }
      }
      .sorted { left, right in
        let leftDate = (try? left.resourceValues(forKeys: [.contentModificationDateKey]))?
          .contentModificationDate ?? .distantPast
        let rightDate = (try? right.resourceValues(forKeys: [.contentModificationDateKey]))?
          .contentModificationDate ?? .distantPast
        return leftDate > rightDate
      }
      .prefix(fileBudget)

    // A budget *per kind*, not one shared between them.
    //
    // Shared, a search across everything spends its whole allowance on whichever
    // kind happens to own the most recently written pages, and the other two
    // come back thin — so an item could show under "All" and be missing when the
    // customer narrowed to the one kind it belongs to, or the reverse. Per kind,
    // narrowing can only ever show more.
    let perKind = max(1, limit / kinds.count)
    let wanted = Set(kinds)
    var matches: [CatalogItem] = []
    var counts: [String: Int] = [:]
    var seen = Set<String>()
    var isComplete = candidates.count == files.count

    for url in candidates {
      if Task.isCancelled { return SearchResult(items: matches, isComplete: false) }
      guard let data = try? Data(contentsOf: url),
            let page = try? NovaJSON.decoder.decode(CachedPage.self, from: data)
      else { continue }
      for item in page.items where item.matches(needle: needle) {
        // The page's kind and the item's kind agree for every provider this
        // supports, but the grouping downstream keys on the item's own kind —
        // so filter on the same thing, or a mismatch would show an item under
        // "All" that its own kind's search drops.
        guard wanted.contains(item.kind) else { continue }
        guard counts[item.kind, default: 0] < perKind else {
          isComplete = false
          continue
        }
        guard seen.insert(item.mergeKey).inserted else { continue }
        counts[item.kind, default: 0] += 1
        matches.append(item)
      }
      if kinds.allSatisfy({ counts[$0, default: 0] >= perKind }) {
        return SearchResult(items: matches, isComplete: false)
      }
    }
    return SearchResult(items: matches, isComplete: isComplete)
  }

  /// Oldest-first eviction, so the cache stays bounded without a size walk on
  /// every write.
  private func evictIfNeeded(in directory: URL) {
    guard let files = try? fileManager.contentsOfDirectory(
      at: directory, includingPropertiesForKeys: [.contentModificationDateKey]
    ), files.count > Self.maxPageFiles else { return }

    let sorted = files.sorted { left, right in
      let leftDate = (try? left.resourceValues(forKeys: [.contentModificationDateKey]))?
        .contentModificationDate ?? .distantPast
      let rightDate = (try? right.resourceValues(forKeys: [.contentModificationDateKey]))?
        .contentModificationDate ?? .distantPast
      return leftDate < rightDate
    }
    for url in sorted.prefix(files.count - Self.maxPageFiles) {
      try? fileManager.removeItem(at: url)
    }
  }

  // MARK: - Lifecycle

  /// Sign-out drops everything. The cache holds a customer's library, so it must
  /// not survive them leaving.
  public func clear() {
    try? fileManager.removeItem(at: root)
  }

  public func clear(fingerprint: String) {
    try? fileManager.removeItem(at: providerDirectory(fingerprint))
  }
}

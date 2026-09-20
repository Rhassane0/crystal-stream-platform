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

  /// Roughly a few megabytes of JSON at typical item sizes.
  private static let maxPageFiles = 80
  private static let maxItemsPerPage = 300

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
    evictIfNeeded(in: directory)
  }

  /// Every page this provider has cached, so the whole library can be restored
  /// in one pass at launch.
  public func loadAllPages(fingerprint: String) -> [CachedPage] {
    let directory = pagesDirectory(fingerprint)
    guard let files = try? fileManager.contentsOfDirectory(
      at: directory, includingPropertiesForKeys: [.contentModificationDateKey]
    ) else { return [] }

    return files.compactMap { url in
      guard url.pathExtension == "json",
            let data = try? Data(contentsOf: url)
      else { return nil }
      return try? NovaJSON.decoder.decode(CachedPage.self, from: data)
    }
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

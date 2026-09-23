import CryptoKit
import Foundation

/// Port of `PersonalIptvClient.kt`.
///
/// Loads a customer-owned Xtream or M3U playlist directly on the device.
/// Credentials never pass through the +Nova API and are held in memory only —
/// tunnelling them through the backend would change the privacy and scaling
/// model of personal-playlist mode, so don't.
public actor PersonalIPTVClient {
  private let allowCleartext: Bool
  private let session: URLSession
  private let timingObserver: (@Sendable (ProviderTiming) -> Void)?

  private var cachedM3uRequest: IptvPreviewRequest?
  private var cachedM3uCatalog: CatalogSnapshot?

  /// Parsed Xtream listings, keyed by provider + kind + category.
  ///
  /// Xtream has no server-side pagination: `get_live_streams&category_id=X`
  /// returns the whole category every time, and some panels answer one category
  /// with 9,000+ objects and several megabytes. Paging used to re-issue that
  /// request for every 300-item window, so scrolling a large package downloaded
  /// and re-parsed the same payload once per page — which is what made a long
  /// scroll feel like it stalled.
  ///
  /// Fetch once, map once, serve every later window from memory. Mapping the
  /// whole array up front costs a few milliseconds and saves the download.
  private var xtreamListings: [String: XtreamListing] = [:]
  /// Least-recently-used first, so the memory bound evicts the coldest listing.
  private var xtreamListingOrder: [String] = []
  /// Coalesces concurrent requests for the same listing. An actor is
  /// re-entrant, so twelve rails appearing at once would otherwise each start
  /// their own copy of the same download.
  private var xtreamListingTasks: [String: Task<[CatalogItem], Error>] = [:]

  struct XtreamListing {
    let items: [CatalogItem]
    let storedAt: Date
  }
  /// Starts wide and narrows if this panel turns out to count API calls as
  /// connections; see ProviderGate.
  private let gate = ProviderGate(limit: 4)

  static let supportedKinds = ["live", "vod", "series"]
  private static let inactiveStatuses: Set<String> = ["disabled", "expired", "banned"]
  static let initialM3uItems = 450
  static let m3uInsertChunkSize = 500
  private static let maxPageSize = 500
  private static let maxJSONBytes = 128 * 1024 * 1024
  /// How long a parsed listing stays usable. A catalogue changes on the order
  /// of days; this only has to be short enough that a provider's own additions
  /// show up within a session.
  private static let listingTTL: TimeInterval = 600
  /// Total items held across all cached listings.
  ///
  /// Lowered once the store gained a background warm-up: that walks every
  /// category, so without a tighter bound this cache would sit permanently at
  /// its ceiling holding a second copy of items the store already has in
  /// `pages`. What it is actually for is deep paging inside a package the
  /// customer is reading right now, and the LRU keeps exactly that.
  private static let maxCachedListingItems = 25_000
  // M3U providers deliver one full export rather than Xtream's paged calls.
  // Keep the download bounded, but allow real provider playlists.
  private static let maxM3UBytes = 128 * 1024 * 1024

  public init(
    allowCleartext: Bool = false,
    session: URLSession? = nil,
    timingObserver: (@Sendable (ProviderTiming) -> Void)? = nil
  ) {
    self.allowCleartext = allowCleartext
    self.session = session ?? PersonalIPTVClient.defaultSession()
    self.timingObserver = timingObserver
  }

  public static func defaultSession() -> URLSession {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 180
    configuration.timeoutIntervalForResource = 240
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    return URLSession(configuration: configuration)
  }

  // MARK: - Catalog

  public func loadCatalog(
    _ request: IptvPreviewRequest,
    m3uBatchConsumer: (@Sendable ([CatalogItem]) -> Void)? = nil,
    m3uValidators: M3uValidators? = nil,
    m3uMetadataConsumer: (@Sendable (M3uResponseMetadata) -> Void)? = nil,
    timingConsumer: (@Sendable (ProviderTiming) -> Void)? = nil
  ) async throws -> CatalogSnapshot {
    switch request.type {
    case "xtream":
      return try await loadXtreamCatalog(request)
    case "m3u":
      let catalog = try await loadM3uCatalog(
        request,
        batchConsumer: m3uBatchConsumer,
        validators: m3uValidators,
        metadataConsumer: m3uMetadataConsumer,
        timingConsumer: timingConsumer
      )
      let initialItems = Array(catalog.items.prefix(Self.initialM3uItems))
      return CatalogSnapshot(
        provider: catalog.provider,
        fetchedAt: catalog.fetchedAt,
        categories: catalog.categories,
        items: initialItems,
        offset: catalog.offset,
        limit: initialItems.count,
        total: catalog.total,
        hasMore: catalog.items.count > initialItems.count
      )
    default:
      throw PersonalIPTVError.unsupportedPlaylistType
    }
  }

  public func loadCatalogPage(
    _ request: IptvPreviewRequest,
    kind: String,
    categoryId: String?,
    offset: Int,
    limit: Int
  ) async throws -> CatalogSnapshot {
    guard Self.supportedKinds.contains(kind), offset >= 0, (1...Self.maxPageSize).contains(limit) else {
      throw PersonalIPTVError.invalidPageRequest
    }
    if request.type == "m3u" {
      let catalog = try await loadM3uCatalog(request)
      return page(from: catalog, kind: kind, categoryId: categoryId, offset: offset, limit: limit)
    }

    // The listing is fetched and mapped once per category, then every window is
    // served from memory. See `xtreamListings`.
    let items = try await xtreamListing(request, kind: kind, categoryId: categoryId)
    let pageStart = min(offset, items.count)
    let pageEnd = min(pageStart + limit, items.count)
    return CatalogSnapshot(
      provider: "personal-xtream",
      fetchedAt: Self.timestamp(),
      items: Array(items[pageStart..<pageEnd]),
      offset: offset,
      limit: limit,
      total: items.count,
      hasMore: pageEnd < items.count
    )
  }

  /// Search in personal mode is client-side over already-loaded items — it is
  /// never a network call to the +Nova API. Managed mode uses the backend.
  public func searchCatalog(
    _ request: IptvPreviewRequest,
    kind: String,
    query: String,
    offset: Int,
    limit: Int
  ) async throws -> CatalogSnapshot {
    guard Self.supportedKinds.contains(kind), !query.novaIsBlank else {
      throw PersonalIPTVError.invalidPageRequest
    }
    let source: [CatalogItem]
    if request.type == "m3u" {
      source = try await loadM3uCatalog(request).items.filter { $0.kind == kind }
    } else {
      // Same cache as paging: searching a kind the customer has already been
      // browsing costs nothing on the network.
      source = try await xtreamListing(request, kind: kind, categoryId: nil)
    }
    let normalized = query.novaTrimmed().lowercased()
    let matches = source.filter { item in
      item.title.lowercased().contains(normalized)
        || (item.description?.lowercased().contains(normalized) ?? false)
    }
    let window = Array(matches.dropFirst(offset).prefix(limit))
    return CatalogSnapshot(
      provider: request.type == "m3u" ? "personal-m3u" : "personal-xtream",
      fetchedAt: Self.timestamp(),
      items: window,
      offset: offset,
      limit: limit,
      total: matches.count,
      hasMore: offset + window.count < matches.count
    )
  }

  // MARK: - Series and EPG

  public func seriesDetail(_ request: IptvPreviewRequest, seriesId: String) async throws -> SeriesDetail {
    guard request.type == "xtream" else { throw PersonalIPTVError.unsupportedPlaylistType }
    try BackendAPIClient.requireNumericIdentifier(seriesId, label: "series")

    let response = try await requestXtreamObject(
      request, action: "get_series_info", parameters: ["series_id": seriesId]
    )
    guard let seasons = response["episodes"] as? [String: Any] else {
      return SeriesDetail(seriesId: seriesId)
    }
    var episodes: [CatalogEpisode] = []
    for (seasonKey, value) in seasons {
      guard let entries = value as? [Any] else { continue }
      for element in entries {
        guard let episode = element as? [String: Any],
              let id = episode.novaString("id")
        else { continue }
        let containerExtension = Self.safeExtension(episode.novaString("container_extension"))
        let info = episode["info"] as? [String: Any]
        let rawTitle = episode.novaString("title")?.novaTrimmed() ?? ""
        let title = rawTitle.isEmpty
          ? "Episode \(episode.novaString("episode_num") ?? id)"
          : rawTitle
        episodes.append(
          CatalogEpisode(
            id: id,
            seriesId: seriesId,
            title: title,
            season: Int(seasonKey) ?? 0,
            episode: episode.novaString("episode_num").flatMap(Int.init) ?? 0,
            streamUrl: try streamURL(request, path: "series", id: id, extension: containerExtension),
            containerExtension: containerExtension.isEmpty ? nil : containerExtension,
            description: info?.novaString("plot"),
            durationSeconds: info?.novaString("duration_secs").flatMap(Int.init)
          )
        )
      }
    }
    return SeriesDetail(seriesId: seriesId, episodes: episodes)
  }

  public func shortEpg(_ request: IptvPreviewRequest, streamId: String) async throws -> ChannelEpg {
    guard request.type == "xtream",
          (try? BackendAPIClient.requireNumericIdentifier(streamId, label: "stream")) != nil
    else { return ChannelEpg(streamId: streamId) }

    let response = try await requestXtreamObject(
      request, action: "get_short_epg", parameters: ["stream_id": streamId, "limit": "4"]
    )
    let listings = response["epg_listings"] as? [Any] ?? []
    let programmes: [EpgProgramme] = listings.compactMap { element in
      guard let entry = element as? [String: Any],
            let title = Self.decodeEpgText(entry.novaString("title"))?.novaTrimmed(),
            !title.isEmpty
      else { return nil }
      return EpgProgramme(
        id: entry.novaString("id") ?? entry.novaString("epg_id"),
        title: title,
        description: Self.decodeEpgText(entry.novaString("description"))?.novaTrimmed(),
        start: entry.novaString("start"),
        end: entry.novaString("end"),
        startTimestamp: Self.normalizeTimestamp(entry.novaString("start_timestamp")),
        stopTimestamp: Self.normalizeTimestamp(entry.novaString("stop_timestamp"))
      )
    }
    .sorted { ($0.startTimestamp ?? 0) < ($1.startTimestamp ?? 0) }
    return ChannelEpg(streamId: streamId, programmes: programmes)
  }

  // MARK: - Xtream

  private func loadXtreamCatalog(_ request: IptvPreviewRequest) async throws -> CatalogSnapshot {
    try requireXtreamRequest(request)
    let auth = try await requestXtreamObject(request, action: "")
    let userInfo = auth["user_info"] as? [String: Any]
    let status = userInfo?.novaString("status")?.lowercased()
    if userInfo?.novaString("auth") == "0" || (status.map(Self.inactiveStatuses.contains) ?? false) {
      throw PersonalIPTVError.credentialInactive
    }

    // Several Xtream panels count simultaneous API calls as separate connections
    // and answer with non-standard 5xx responses (commonly 512). Keep the
    // category index requests sequential so connecting consumes one connection.
    var categories: [CatalogCategory] = []
    for kind in Self.supportedKinds {
      let values = try await requestXtreamArray(request, action: Self.categoryAction(for: kind), categoryId: nil)
      for element in values {
        guard let value = element as? [String: Any],
              let id = value.novaString("category_id"),
              let name = value.novaString("category_name")?.novaTrimmed(),
              !name.isEmpty
        else { continue }
        categories.append(CatalogCategory(id: id, name: name, kind: kind))
      }
    }
    return CatalogSnapshot(
      provider: "personal-xtream",
      fetchedAt: Self.timestamp(),
      categories: categories,
      // Provider-wide stream lists reach tens of megabytes. The UI asks for a
      // category page only once the user opens a section or package.
      items: [],
      offset: 0, limit: 0, total: 0, hasMore: false
    )
  }

  private func requestXtreamArray(
    _ request: IptvPreviewRequest, action: String, categoryId: String?
  ) async throws -> [Any] {
    let parameters = categoryId.map { ["category_id": $0] } ?? [:]
    let element = try await requestXtream(request, action: action, parameters: parameters)
    return element as? [Any] ?? []
  }

  private func requestXtreamObject(
    _ request: IptvPreviewRequest, action: String, parameters: [String: String] = [:]
  ) async throws -> [String: Any] {
    let element = try await requestXtream(request, action: action, parameters: parameters)
    return element as? [String: Any] ?? [:]
  }

  private func requestXtream(
    _ request: IptvPreviewRequest, action: String, parameters: [String: String]
  ) async throws -> Any {
    try requireXtreamRequest(request)
    var components = try xtreamComponents(request, pathSegments: ["player_api.php"])
    var queryItems = [
      URLQueryItem(name: "username", value: request.username),
      URLQueryItem(name: "password", value: request.password),
    ]
    if !action.novaIsBlank { queryItems.append(URLQueryItem(name: "action", value: action)) }
    for (key, value) in parameters.sorted(by: { $0.key < $1.key }) {
      queryItems.append(URLQueryItem(name: key, value: value))
    }
    components.queryItems = queryItems
    guard let url = components.url else { throw PersonalIPTVError.invalidPlaylistURL }

    let operation = action.novaIsBlank ? "xtream_auth" : action
    let started = DispatchTime.now()
    var urlRequest = URLRequest(url: url, timeoutInterval: 180)
    urlRequest.httpMethod = "GET"
    urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")

    let data = try await readBounded(urlRequest, maxBytes: Self.maxJSONBytes)
    let parseStarted = DispatchTime.now()
    guard let element = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) else {
      throw PersonalIPTVError.invalidProviderResponse
    }
    timingObserver?(
      ProviderTiming(
        operation: operation,
        parseMillis: Self.elapsedMillis(since: parseStarted),
        totalMillis: Self.elapsedMillis(since: started),
        bytesRead: Int64(data.count),
        itemCount: (element as? [Any])?.count ?? 0
      )
    )
    return element
  }

  // MARK: - Xtream listing cache

  /// The whole of one Xtream listing, mapped to models. Downloads once per
  /// category and serves every later page from memory.
  private func xtreamListing(
    _ request: IptvPreviewRequest, kind: String, categoryId: String?
  ) async throws -> [CatalogItem] {
    let key = Self.listingKey(request, kind: kind, categoryId: categoryId)

    if let cached = xtreamListings[key],
       Date().timeIntervalSince(cached.storedAt) < Self.listingTTL {
      touchListing(key)
      return cached.items
    }

    // A listing already on its way is awaited rather than started again. The
    // twelve rails a section opens with all want a different category, but a
    // rail and the "See all" grid behind it want the same one.
    if let existing = xtreamListingTasks[key] {
      return try await existing.value
    }

    // Inherits this actor's isolation, so the raw `[Any]` never crosses an
    // isolation boundary and nothing here needs to be Sendable.
    let task = Task<[CatalogItem], Error> {
      let values = try await self.requestXtreamArray(
        request, action: Self.action(for: kind), categoryId: categoryId
      )
      return self.mapListing(values, kind: kind, request: request)
    }
    xtreamListingTasks[key] = task
    defer { xtreamListingTasks[key] = nil }

    let items = try await task.value
    storeListing(items, forKey: key)
    return items
  }

  private func mapListing(
    _ values: [Any], kind: String, request: IptvPreviewRequest
  ) -> [CatalogItem] {
    values.compactMap { mapXtreamItem($0, kind: kind, request: request) }
  }

  /// Identifies a listing without carrying the password: the fingerprint is the
  /// same non-reversible one the on-disk cache uses.
  private static func listingKey(
    _ request: IptvPreviewRequest, kind: String, categoryId: String?
  ) -> String {
    "\(CatalogCache.fingerprint(for: request))|\(kind)|\(categoryId ?? "all")"
  }

  private func touchListing(_ key: String) {
    if let index = xtreamListingOrder.firstIndex(of: key) {
      xtreamListingOrder.remove(at: index)
    }
    xtreamListingOrder.append(key)
  }

  private func storeListing(_ items: [CatalogItem], forKey key: String) {
    xtreamListings[key] = XtreamListing(items: items, storedAt: Date())
    touchListing(key)

    // Evict coldest-first until the total is back under the ceiling. A provider
    // with hundreds of large packages must not be able to grow this without
    // bound just by being scrolled through.
    var total = xtreamListings.values.reduce(0) { $0 + $1.items.count }
    while total > Self.maxCachedListingItems, xtreamListingOrder.count > 1 {
      let coldest = xtreamListingOrder.removeFirst()
      total -= xtreamListings.removeValue(forKey: coldest)?.items.count ?? 0
    }
  }

  /// Drops every cached listing. Called when the customer reconnects, so a
  /// fresh sign-in never shows the previous provider's catalogue.
  public func clearListingCache() {
    xtreamListings.removeAll()
    xtreamListingOrder.removeAll()
    cachedM3uRequest = nil
    cachedM3uCatalog = nil
  }

  private func mapXtreamItem(_ element: Any, kind: String, request: IptvPreviewRequest) -> CatalogItem? {
    guard let value = element as? [String: Any],
          let id = value.novaString("stream_id") ?? value.novaString("series_id")
    else { return nil }
    let path: String? = switch kind {
    case "live": "live"
    case "vod": "movie"
    default: nil
    }
    var containerExtension = Self.safeExtension(value.novaString("container_extension"))
    if containerExtension.isEmpty { containerExtension = kind == "live" ? "ts" : "" }

    let rawTitle = value.novaString("name")?.novaTrimmed() ?? ""
    let logoCandidate = [
      value.novaString("stream_icon"), value.novaString("cover"), value.novaString("cover_big"),
    ]
      .compactMap { $0 }
      .first { !$0.novaIsBlank }

    return CatalogItem(
      id: id,
      title: rawTitle.isEmpty ? "Untitled \(kind) \(id)" : rawTitle,
      kind: kind,
      categoryId: value.novaString("category_id"),
      streamUrl: path.flatMap { try? streamURL(request, path: $0, id: id, extension: containerExtension) },
      logoUrl: logoCandidate.flatMap(Self.safeMediaURL),
      description: value.novaString("plot"),
      year: value.novaString("year") ?? value.novaString("releaseDate")
    )
  }

  /// `/live/{username}/{password}/{id}.{ext}` — the Xtream stream URL shape.
  private func streamURL(
    _ request: IptvPreviewRequest, path: String, id: String, extension containerExtension: String
  ) throws -> String {
    let suffix = containerExtension.isEmpty ? "" : ".\(containerExtension)"
    let components = try xtreamComponents(
      request,
      pathSegments: [path, request.username ?? "", request.password ?? "", "\(id)\(suffix)"]
    )
    guard let url = components.url else { throw PersonalIPTVError.invalidPlaylistURL }
    return url.absoluteString
  }

  private func xtreamComponents(
    _ request: IptvPreviewRequest, pathSegments: [String]
  ) throws -> URLComponents {
    guard let host = request.host else { throw PersonalIPTVError.missingXtreamCredentials }
    let endpoint = try EndpointPolicy.requirePersonalURL(host, allowCleartext: allowCleartext)
    guard var components = URLComponents(url: endpoint, resolvingAgainstBaseURL: false) else {
      throw PersonalIPTVError.invalidPlaylistURL
    }
    components.scheme = components.scheme?.lowercased()
    components.path = "/" + pathSegments.joined(separator: "/")
    components.query = nil
    components.fragment = nil
    return components
  }

  private func requireXtreamRequest(_ request: IptvPreviewRequest) throws {
    guard request.type == "xtream",
          let host = request.host, !host.novaIsBlank,
          let username = request.username, !username.novaIsBlank,
          let password = request.password, !password.novaIsBlank
    else { throw PersonalIPTVError.missingXtreamCredentials }
    _ = try EndpointPolicy.requirePersonalURL(host, allowCleartext: allowCleartext)
  }

  // MARK: - M3U

  private func loadM3uCatalog(
    _ request: IptvPreviewRequest,
    batchConsumer: (@Sendable ([CatalogItem]) -> Void)? = nil,
    validators: M3uValidators? = nil,
    metadataConsumer: (@Sendable (M3uResponseMetadata) -> Void)? = nil,
    timingConsumer: (@Sendable (ProviderTiming) -> Void)? = nil
  ) async throws -> CatalogSnapshot {
    guard request.type == "m3u", let playlistUrl = request.url, !playlistUrl.novaIsBlank else {
      throw PersonalIPTVError.unsupportedPlaylistType
    }
    if request == cachedM3uRequest, batchConsumer == nil, let cached = cachedM3uCatalog {
      return cached
    }
    let sourceURL = try EndpointPolicy.requirePersonalURL(playlistUrl, allowCleartext: allowCleartext)
    var urlRequest = URLRequest(url: sourceURL, timeoutInterval: 180)
    urlRequest.httpMethod = "GET"
    if let etag = validators?.etag { urlRequest.setValue(etag, forHTTPHeaderField: "If-None-Match") }
    if let lastModified = validators?.lastModified {
      urlRequest.setValue(lastModified, forHTTPHeaderField: "If-Modified-Since")
    }

    let parsed = try await executeM3u(
      urlRequest,
      sourceURL: sourceURL,
      batchConsumer: batchConsumer,
      metadataConsumer: metadataConsumer,
      timingConsumer: timingConsumer
    )
    guard parsed.total > 0 else { throw PersonalIPTVError.emptyPlaylist }

    let categories = parsed.categoryCounts.map { key, count -> CatalogCategory in
      let separator = key.firstIndex(of: ":") ?? key.startIndex
      let kind = String(key[key.startIndex..<separator])
      let name = String(key[key.index(after: separator)...])
      return CatalogCategory(id: name, name: name, kind: kind, itemCount: count)
    }
    let catalog = CatalogSnapshot(
      provider: "personal-m3u",
      fetchedAt: Self.timestamp(),
      categories: categories,
      items: parsed.items,
      offset: 0,
      limit: parsed.items.count,
      total: parsed.total,
      hasMore: parsed.total > parsed.items.count
    )
    cachedM3uRequest = request
    cachedM3uCatalog = catalog
    return catalog
  }

  private func executeM3u(
    _ request: URLRequest,
    sourceURL: URL,
    batchConsumer: (@Sendable ([CatalogItem]) -> Void)?,
    metadataConsumer: (@Sendable (M3uResponseMetadata) -> Void)?,
    timingConsumer: (@Sendable (ProviderTiming) -> Void)?
  ) async throws -> ParsedM3U {
    let started = DispatchTime.now()
    let (stream, response) = try await session.bytes(for: request)
    guard let http = response as? HTTPURLResponse else { throw TransportError.invalidResponse }

    let metadata = M3uResponseMetadata(
      etag: http.value(forHTTPHeaderField: "ETag"),
      lastModified: http.value(forHTTPHeaderField: "Last-Modified")
    )
    metadataConsumer?(metadata)

    if http.statusCode == 304 {
      timingConsumer?(
        ProviderTiming(operation: "m3u_refresh", totalMillis: Self.elapsedMillis(since: started), notModified: true)
      )
      throw PersonalIPTVError.notModified
    }
    guard (200..<300).contains(http.statusCode) else {
      throw PersonalIPTVError.providerHTTP(statusCode: http.statusCode)
    }
    if http.expectedContentLength > Int64(Self.maxM3UBytes) {
      throw PersonalIPTVError.responseTooLarge
    }

    let parseStarted = DispatchTime.now()
    // Playlists run to hundreds of megabytes. Parse the byte stream line by
    // line — never materialise the whole export.
    let parsed = try await Self.parseM3U(
      lines: stream.lines,
      sourceURL: sourceURL,
      batchConsumer: batchConsumer,
      maxBytes: Self.maxM3UBytes,
      allowCleartext: allowCleartext
    )
    timingConsumer?(
      ProviderTiming(
        operation: "m3u_download",
        parseMillis: Self.elapsedMillis(since: parseStarted),
        totalMillis: Self.elapsedMillis(since: started),
        bytesRead: Int64(parsed.consumedBytes),
        itemCount: parsed.total
      )
    )
    return parsed
  }

  /// Shared by the network path and the tests. `AsyncSequence` of lines in,
  /// bounded insertion batches out.
  static func parseM3U<Lines: AsyncSequence & Sendable>(
    lines: Lines,
    sourceURL: URL,
    batchConsumer: (@Sendable ([CatalogItem]) -> Void)?,
    maxBytes: Int,
    allowCleartext: Bool = true
  ) async throws -> ParsedM3U where Lines.Element == String {
    var retainedItems: [CatalogItem] = []
    var batch: [CatalogItem] = []
    batch.reserveCapacity(m3uInsertChunkSize)
    var categoryCounts: [String: Int] = [:]
    var categoryOrder: [String] = []
    var metadata: (title: String, attributes: [String: String])?
    var total = 0
    var consumedBytes = 0

    for try await raw in lines {
      consumedBytes += raw.utf8.count + 2
      if consumedBytes > maxBytes { throw PersonalIPTVError.responseTooLarge }
      let line = raw.novaRemovingPrefix("\u{FEFF}").novaTrimmed()

      if line.hasPrefix("#EXTINF:") {
        metadata = parseExtInf(line)
        continue
      }
      if line.isEmpty || line.hasPrefix("#") { continue }
      guard let current = metadata else { continue }
      metadata = nil

      guard let url = URL(string: line, relativeTo: sourceURL)?.absoluteURL,
            let scheme = url.scheme?.lowercased(),
            scheme == "http" || scheme == "https"
      else { continue }
      if scheme == "http" && !allowCleartext { continue }

      let tvgName = current.attributes["tvg-name"] ?? ""
      let title = tvgName.novaIsBlank ? current.title : tvgName
      if title.novaIsBlank { continue }

      // `/movie/` and `/series/` are VOD paths; everything else is live.
      let path = url.path.lowercased()
      let kind = (path.contains("/movie/") || path.contains("/series/")) ? "vod" : "live"

      let tvgId = current.attributes["tvg-id"] ?? ""
      let idSource = tvgId.novaIsBlank ? url.absoluteString : tvgId
      let item = CatalogItem(
        id: shortDigest(idSource),
        title: title,
        kind: kind,
        categoryId: current.attributes["group-title"],
        streamUrl: url.absoluteString,
        logoUrl: current.attributes["tvg-logo"].flatMap(safeMediaURL)
      )
      total += 1
      if let category = item.categoryId {
        let key = "\(item.kind):\(category)"
        if categoryCounts[key] == nil { categoryOrder.append(key) }
        categoryCounts[key, default: 0] += 1
      }
      if batchConsumer == nil || retainedItems.count < initialM3uItems {
        retainedItems.append(item)
      }
      if let batchConsumer {
        batch.append(item)
        if batch.count == m3uInsertChunkSize {
          batchConsumer(batch)
          batch.removeAll(keepingCapacity: true)
        }
      }
    }
    if !batch.isEmpty { batchConsumer?(batch) }

    let ordered = categoryOrder.map { (key: $0, count: categoryCounts[$0] ?? 0) }
    return ParsedM3U(
      items: retainedItems,
      categoryCounts: ordered,
      total: total,
      consumedBytes: consumedBytes
    )
  }

  private func page(
    from catalog: CatalogSnapshot, kind: String, categoryId: String?, offset: Int, limit: Int
  ) -> CatalogSnapshot {
    let source = catalog.items.filter { $0.kind == kind && (categoryId == nil || $0.categoryId == categoryId) }
    let window = Array(source.dropFirst(offset).prefix(limit))
    return CatalogSnapshot(
      provider: catalog.provider,
      fetchedAt: Self.timestamp(),
      categories: catalog.categories.filter { $0.kind == kind && (categoryId == nil || $0.id == categoryId) },
      items: window,
      offset: offset,
      limit: limit,
      total: source.count,
      hasMore: offset + window.count < source.count
    )
  }

  // MARK: - Reading

  private func readBounded(_ request: URLRequest, maxBytes: Int) async throws -> Data {
    do {
      return try await gate.run { try await self.readBoundedUngated(request, maxBytes: maxBytes) }
    } catch let error as PersonalIPTVError where error.indicatesConnectionLimit {
      // This panel does count API calls against its connection limit. Narrow
      // for the rest of the session and retry the request once, alone.
      await gate.narrowToSingleConnection()
      return try await gate.run { try await self.readBoundedUngated(request, maxBytes: maxBytes) }
    }
  }

  private func readBoundedUngated(_ request: URLRequest, maxBytes: Int) async throws -> Data {
    let (stream, response) = try await session.bytes(for: request)
    guard let http = response as? HTTPURLResponse else { throw TransportError.invalidResponse }
    guard (200..<300).contains(http.statusCode) else {
      throw PersonalIPTVError.providerHTTP(statusCode: http.statusCode)
    }
    if http.expectedContentLength > Int64(maxBytes) { throw PersonalIPTVError.responseTooLarge }

    var data = Data()
    for try await byte in stream {
      data.append(byte)
      if data.count > maxBytes { throw PersonalIPTVError.responseTooLarge }
    }
    return data
  }

  // MARK: - Small helpers, ported literally

  struct ParsedM3U: Sendable {
    let items: [CatalogItem]
    let categoryCounts: [(key: String, count: Int)]
    let total: Int
    let consumedBytes: Int
  }

  /// `#EXTINF:<duration> <attributes>,<title>`.
  ///
  /// The separator is the first comma **outside** a quoted attribute value.
  /// Kotlin's `line.indexOf(',')` takes the first comma anywhere, which real
  /// playlists break: a `http-user-agent="… (KHTML, like Gecko) …"` attribute
  /// contains a comma, so the channel name became a fragment of the user-agent
  /// string. This diverges from `PersonalIptvClient.kt` deliberately — see the
  /// note in apps/apple/README.md.
  static func titleSeparatorIndex(in line: String) -> String.Index? {
    var insideQuotes = false
    var index = line.startIndex
    while index < line.endIndex {
      let character = line[index]
      if character == "\"" {
        insideQuotes.toggle()
      } else if character == ",", !insideQuotes {
        return index
      }
      index = line.index(after: index)
    }
    // Unbalanced quotes: fall back to the first comma so a malformed line still
    // yields something rather than nothing.
    return line.firstIndex(of: ",")
  }

  static func parseExtInf(_ line: String) -> (title: String, attributes: [String: String]) {
    let comma = titleSeparatorIndex(in: line)
    let attributeText = comma.map { String(line[line.startIndex..<$0]) } ?? line
    let title = comma.map { String(line[line.index(after: $0)...]).novaTrimmed() } ?? ""

    var attributes: [String: String] = [:]
    let range = NSRange(attributeText.startIndex..<attributeText.endIndex, in: attributeText)
    for match in attributePattern.matches(in: attributeText, range: range) {
      guard let keyRange = Range(match.range(at: 1), in: attributeText),
            let valueRange = Range(match.range(at: 2), in: attributeText)
      else { continue }
      attributes[String(attributeText[keyRange]).lowercased()] =
        String(attributeText[valueRange]).novaTrimmed()
    }
    return (title, attributes)
  }

  /// First 12 bytes of SHA-256, hex — matches the Kotlin id derivation exactly.
  static func shortDigest(_ value: String) -> String {
    SHA256.hash(data: Data(value.utf8)).prefix(12).map { String(format: "%02x", $0) }.joined()
  }

  /// Artwork URLs as providers actually write them.
  ///
  /// `URLComponents(string:)` is strict RFC 3986, so a cover path containing a
  /// literal space or an Arabic filename parses as nil and the card falls back
  /// to its monogram. Measured against the live panel that is ~256 items whose
  /// artwork exists and is reachable — they were being thrown away here, not by
  /// the remote host. Encode first, then apply the same scheme/host check.
  static func safeMediaURL(_ value: String) -> String? {
    var candidate = value.novaTrimmed()
    guard !candidate.isEmpty else { return nil }

    // Some panels prepend a literal marker to the real URL.
    for marker in ["TMDB_IMAGE", "TMDB_IMAGES"] where candidate.hasPrefix(marker) {
      candidate = String(candidate.dropFirst(marker.count)).novaTrimmed()
      break
    }

    let components = URLComponents(string: candidate)
      ?? candidate
        .addingPercentEncoding(withAllowedCharacters: .urlFragmentAllowed)
        .flatMap(URLComponents.init(string:))

    guard let components,
          let scheme = components.scheme?.lowercased(),
          scheme == "http" || scheme == "https",
          let host = components.host, !host.isEmpty
    else { return nil }
    return components.url?.absoluteString
  }

  static func safeExtension(_ value: String?) -> String {
    guard let value, !value.isEmpty, value.count <= 8,
          value.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) })
    else { return "" }
    return value
  }

  /// Some panels base64-encode EPG text; others send it plain. Decode only when
  /// the value really looks like base64 and the result is clean UTF-8.
  static func decodeEpgText(_ value: String?) -> String? {
    guard let trimmed = value?.novaTrimmed(), !trimmed.isEmpty else { return nil }
    guard trimmed.count % 4 == 0, base64Pattern.firstMatch(
      in: trimmed, range: NSRange(trimmed.startIndex..<trimmed.endIndex, in: trimmed)
    ) != nil else { return trimmed }
    guard let data = Data(base64Encoded: trimmed),
          let decoded = String(data: data, encoding: .utf8)?.novaTrimmed(),
          !decoded.isEmpty, !decoded.contains("\u{FFFD}")
    else { return trimmed }
    return decoded
  }

  /// Providers send seconds or milliseconds; normalise to seconds.
  static func normalizeTimestamp(_ value: String?) -> Int64? {
    guard let timestamp = value.flatMap(Int64.init), timestamp > 0 else { return nil }
    return timestamp > 100_000_000_000 ? timestamp / 1_000 : timestamp
  }

  static func action(for kind: String) -> String {
    switch kind {
    case "live": "get_live_streams"
    case "vod": "get_vod_streams"
    default: "get_series"
    }
  }

  static func categoryAction(for kind: String) -> String {
    switch kind {
    case "live": "get_live_categories"
    case "vod": "get_vod_categories"
    default: "get_series_categories"
    }
  }

  static func timestamp() -> String {
    NovaInstant.string(from: Date())
  }

  static func elapsedMillis(since start: DispatchTime) -> Int64 {
    Int64((DispatchTime.now().uptimeNanoseconds &- start.uptimeNanoseconds) / 1_000_000)
  }

  private static let attributePattern = try! NSRegularExpression(pattern: #"([\w-]+)="([^"]*)""#)
  private static let base64Pattern = try! NSRegularExpression(pattern: "^[A-Za-z0-9+/]*={0,2}$")
}

/// `Instant.now().toString()` on the Kotlin side. `ISO8601DateFormatter` is not
/// `Sendable`, so this uses the value-type format style instead of a shared
/// formatter instance.
public enum NovaInstant {
  public static func string(from date: Date = Date()) -> String {
    date.formatted(.iso8601.time(includingFractionalSeconds: true))
  }

  /// Accepts both the fractional and whole-second spellings the API emits.
  public static func date(from value: String) -> Date? {
    if let parsed = try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true)) {
      return parsed
    }
    return try? Date(value, strategy: .iso8601)
  }
}

extension [String: Any] {
  /// Xtream panels are inconsistent about string vs number, so read both the way
  /// `jsonPrimitive.contentOrNull` does on the Kotlin side.
  func novaString(_ name: String) -> String? {
    switch self[name] {
    case let value as String: value
    case let value as NSNumber: value.stringValue
    default: nil
    }
  }
}

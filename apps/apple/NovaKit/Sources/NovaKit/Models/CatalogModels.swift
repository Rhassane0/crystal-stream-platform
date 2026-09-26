import Foundation

// Codable mirrors of apps/android/core/model/.../MediaModels.kt.
//
// Field names are kept identical to the Kotlin @SerialName values so the same
// JSON fixtures exercise both sides. Note the trap called out in the plan: the
// catalog types are camelCase on the wire even though Kotlin annotates them,
// while the auth/device types are snake_case. Every type therefore declares its
// own CodingKeys — never a blanket .convertFromSnakeCase on the decoder.

public enum LoginMethod: String, Codable, Sendable, CaseIterable {
  case activationCode = "ACTIVATION_CODE"
  case xtream = "XTREAM"
  case m3u = "M3U"
  case directURL = "DIRECT_URL"
}

/// The three catalog kinds the provider and the API agree on.
public enum CatalogKind: String, Codable, Sendable, CaseIterable {
  case live, vod, series
}

public struct PlaylistSummary: Codable, Hashable, Sendable {
  public let id: String
  public let name: String
  public let enabled: Bool
  public let expiresAt: String?

  enum CodingKeys: String, CodingKey {
    case id, name, enabled
    case expiresAt = "expires_at"
  }

  public init(id: String, name: String, enabled: Bool, expiresAt: String? = nil) {
    self.id = id; self.name = name; self.enabled = enabled; self.expiresAt = expiresAt
  }
}

public struct Channel: Codable, Hashable, Sendable {
  public let id: String
  public let name: String
  public let streamUrl: String
  public let logoUrl: String?
  public let category: String?

  enum CodingKeys: String, CodingKey {
    case id, name, category
    case streamUrl = "stream_url"
    case logoUrl = "logo_url"
  }

  public init(id: String, name: String, streamUrl: String, logoUrl: String? = nil, category: String? = nil) {
    self.id = id; self.name = name; self.streamUrl = streamUrl
    self.logoUrl = logoUrl; self.category = category
  }
}

public struct CatalogCategory: Codable, Hashable, Sendable, Identifiable {
  public let id: String
  public let name: String
  public let kind: String
  public let itemCount: Int?

  enum CodingKeys: String, CodingKey { case id, name, kind, itemCount }

  public init(id: String, name: String, kind: String, itemCount: Int? = nil) {
    self.id = id; self.name = name; self.kind = kind; self.itemCount = itemCount
  }
}

public struct CatalogItem: Codable, Hashable, Sendable, Identifiable {
  public let id: String
  public let title: String
  public let kind: String
  public let categoryId: String?
  public let streamUrl: String?
  public let logoUrl: String?
  public let description: String?
  public let year: String?

  // camelCase on the wire — see the note at the top of this file.
  enum CodingKeys: String, CodingKey {
    case id, title, kind, categoryId, streamUrl, logoUrl, description, year
  }

  public init(
    id: String,
    title: String,
    kind: String,
    categoryId: String? = nil,
    streamUrl: String? = nil,
    logoUrl: String? = nil,
    description: String? = nil,
    year: String? = nil
  ) {
    self.id = id; self.title = title; self.kind = kind
    self.categoryId = categoryId; self.streamUrl = streamUrl; self.logoUrl = logoUrl
    self.description = description; self.year = year
  }

  /// The de-duplication key the web bridge uses when merging catalog pages.
  public var mergeKey: String { "\(kind):\(id)" }

  /// Does this item match a search needle?
  ///
  /// One definition, shared by the in-memory pass, the on-disk pass and the
  /// provider pass, so a result set does not change shape depending on which of
  /// them produced it.
  ///
  /// `range(of:options:)` rather than `lowercased().contains(_:)`: the needle is
  /// compared in place instead of allocating a lowercased copy of every title,
  /// which matters because the on-disk pass can run this a quarter of a million
  /// times for one query.
  public func matches(needle: String) -> Bool {
    if title.range(of: needle, options: .caseInsensitive) != nil { return true }
    guard let description else { return false }
    return description.range(of: needle, options: .caseInsensitive) != nil
  }
}

public struct CatalogRails: Codable, Hashable, Sendable {
  public let trending: [CatalogItem]
  public let latest: [CatalogItem]
  public let recommended: [CatalogItem]
  public let popularLive: [CatalogItem]

  enum CodingKeys: String, CodingKey { case trending, latest, recommended, popularLive }

  public init(
    trending: [CatalogItem] = [],
    latest: [CatalogItem] = [],
    recommended: [CatalogItem] = [],
    popularLive: [CatalogItem] = []
  ) {
    self.trending = trending; self.latest = latest
    self.recommended = recommended; self.popularLive = popularLive
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    trending = try c.decodeIfPresent([CatalogItem].self, forKey: .trending) ?? []
    latest = try c.decodeIfPresent([CatalogItem].self, forKey: .latest) ?? []
    recommended = try c.decodeIfPresent([CatalogItem].self, forKey: .recommended) ?? []
    popularLive = try c.decodeIfPresent([CatalogItem].self, forKey: .popularLive) ?? []
  }

  public var isEmpty: Bool {
    trending.isEmpty && latest.isEmpty && recommended.isEmpty && popularLive.isEmpty
  }
}

public struct CatalogSnapshot: Codable, Hashable, Sendable {
  public let provider: String
  public let fetchedAt: String
  public let categories: [CatalogCategory]
  public let items: [CatalogItem]
  public let offset: Int
  public let limit: Int
  public let total: Int
  public let hasMore: Bool
  public let rails: CatalogRails?

  enum CodingKeys: String, CodingKey {
    case provider, fetchedAt, categories, items, offset, limit, total, hasMore, rails
  }

  public init(
    provider: String,
    fetchedAt: String,
    categories: [CatalogCategory] = [],
    items: [CatalogItem] = [],
    offset: Int = 0,
    limit: Int = 0,
    total: Int = 0,
    hasMore: Bool = false,
    rails: CatalogRails? = nil
  ) {
    self.provider = provider; self.fetchedAt = fetchedAt
    self.categories = categories; self.items = items
    self.offset = offset; self.limit = limit; self.total = total
    self.hasMore = hasMore; self.rails = rails
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    provider = try c.decode(String.self, forKey: .provider)
    fetchedAt = try c.decode(String.self, forKey: .fetchedAt)
    categories = try c.decodeIfPresent([CatalogCategory].self, forKey: .categories) ?? []
    items = try c.decodeIfPresent([CatalogItem].self, forKey: .items) ?? []
    offset = try c.decodeIfPresent(Int.self, forKey: .offset) ?? 0
    limit = try c.decodeIfPresent(Int.self, forKey: .limit) ?? 0
    total = try c.decodeIfPresent(Int.self, forKey: .total) ?? 0
    hasMore = try c.decodeIfPresent(Bool.self, forKey: .hasMore) ?? false
    rails = try c.decodeIfPresent(CatalogRails.self, forKey: .rails)
  }
}

public struct CatalogEpisode: Codable, Hashable, Sendable, Identifiable {
  public let id: String
  public let seriesId: String
  public let title: String
  public let season: Int
  public let episode: Int
  public let streamUrl: String
  public let containerExtension: String?
  public let description: String?
  public let durationSeconds: Int?

  enum CodingKeys: String, CodingKey {
    case id, seriesId, title, season, episode, streamUrl
    case containerExtension, description, durationSeconds
  }

  public init(
    id: String, seriesId: String, title: String, season: Int, episode: Int,
    streamUrl: String, containerExtension: String? = nil,
    description: String? = nil, durationSeconds: Int? = nil
  ) {
    self.id = id; self.seriesId = seriesId; self.title = title
    self.season = season; self.episode = episode; self.streamUrl = streamUrl
    self.containerExtension = containerExtension
    self.description = description; self.durationSeconds = durationSeconds
  }
}

public struct SeriesDetail: Codable, Hashable, Sendable {
  public let seriesId: String
  public let episodes: [CatalogEpisode]

  enum CodingKeys: String, CodingKey { case seriesId, episodes }

  public init(seriesId: String, episodes: [CatalogEpisode] = []) {
    self.seriesId = seriesId; self.episodes = episodes
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    seriesId = try c.decode(String.self, forKey: .seriesId)
    episodes = try c.decodeIfPresent([CatalogEpisode].self, forKey: .episodes) ?? []
  }

  /// Season numbers present, ascending.
  public var seasons: [Int] { Array(Set(episodes.map(\.season))).sorted() }

  public func episodes(inSeason season: Int) -> [CatalogEpisode] {
    episodes.filter { $0.season == season }.sorted { $0.episode < $1.episode }
  }
}

public struct EpgProgramme: Codable, Hashable, Sendable, Identifiable {
  public let id: String?
  public let title: String
  public let description: String?
  public let start: String?
  public let end: String?
  public let startTimestamp: Int64?
  public let stopTimestamp: Int64?

  enum CodingKeys: String, CodingKey {
    case id, title, description, start, end, startTimestamp, stopTimestamp
  }

  public init(
    id: String? = nil, title: String, description: String? = nil,
    start: String? = nil, end: String? = nil,
    startTimestamp: Int64? = nil, stopTimestamp: Int64? = nil
  ) {
    self.id = id; self.title = title; self.description = description
    self.start = start; self.end = end
    self.startTimestamp = startTimestamp; self.stopTimestamp = stopTimestamp
  }

  public var startDate: Date? { startTimestamp.map { Date(timeIntervalSince1970: TimeInterval($0)) } }
  public var endDate: Date? { stopTimestamp.map { Date(timeIntervalSince1970: TimeInterval($0)) } }

  /// Fraction elapsed at `now`, or nil when the programme has no bounded window.
  public func progress(at now: Date = Date()) -> Double? {
    guard let s = startDate, let e = endDate, e > s else { return nil }
    return min(max(now.timeIntervalSince(s) / e.timeIntervalSince(s), 0), 1)
  }
}

public struct ChannelEpg: Codable, Hashable, Sendable {
  public let streamId: String
  public let programmes: [EpgProgramme]

  enum CodingKeys: String, CodingKey { case streamId, programmes }

  public init(streamId: String, programmes: [EpgProgramme] = []) {
    self.streamId = streamId; self.programmes = programmes
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    streamId = try c.decode(String.self, forKey: .streamId)
    programmes = try c.decodeIfPresent([EpgProgramme].self, forKey: .programmes) ?? []
  }

  public func nowPlaying(at now: Date = Date()) -> EpgProgramme? {
    programmes.first { programme in
      guard let s = programme.startDate, let e = programme.endDate else { return false }
      return s <= now && now < e
    }
  }
}

public struct ViewingProgress: Codable, Hashable, Sendable {
  public let eventId: String
  public let kind: String
  public let itemId: String
  public let started: Bool
  public let watchSeconds: Int
  public let positionMs: Int64
  public let durationMs: Int64?
  public let completed: Bool
  public let platform: String

  enum CodingKeys: String, CodingKey {
    case eventId, kind, itemId, started, watchSeconds, positionMs, durationMs, completed, platform
  }

  public init(
    eventId: String, kind: String, itemId: String, started: Bool,
    watchSeconds: Int, positionMs: Int64, durationMs: Int64? = nil,
    completed: Bool, platform: String
  ) {
    self.eventId = eventId; self.kind = kind; self.itemId = itemId
    self.started = started; self.watchSeconds = watchSeconds
    self.positionMs = positionMs; self.durationMs = durationMs
    self.completed = completed; self.platform = platform
  }
}

public struct PerformanceSample: Codable, Hashable, Sendable {
  public let metric: String
  public let durationMs: Int64
  public let outcome: String
  public let platform: String

  enum CodingKeys: String, CodingKey { case metric, durationMs, outcome, platform }

  public init(metric: String, durationMs: Int64, outcome: String, platform: String) {
    self.metric = metric; self.durationMs = durationMs
    self.outcome = outcome; self.platform = platform
  }
}

public struct PerformanceAccepted: Codable, Hashable, Sendable {
  public let accepted: Bool
  public init(accepted: Bool) { self.accepted = accepted }
}

public struct PlayerHeartbeatResult: Codable, Hashable, Sendable {
  public let status: String
  public let expiresAt: String
  public let expiresInSeconds: Int
  public let nextHeartbeatInSeconds: Int

  enum CodingKeys: String, CodingKey {
    case status, expiresAt, expiresInSeconds, nextHeartbeatInSeconds
  }

  public init(status: String, expiresAt: String, expiresInSeconds: Int, nextHeartbeatInSeconds: Int) {
    self.status = status; self.expiresAt = expiresAt
    self.expiresInSeconds = expiresInSeconds
    self.nextHeartbeatInSeconds = nextHeartbeatInSeconds
  }
}

public struct IptvPreviewRequest: Codable, Hashable, Sendable {
  public let type: String
  public let host: String?
  public let username: String?
  public let password: String?
  public let url: String?

  enum CodingKeys: String, CodingKey { case type, host, username, password, url }

  public init(type: String, host: String? = nil, username: String? = nil, password: String? = nil, url: String? = nil) {
    self.type = type; self.host = host; self.username = username
    self.password = password; self.url = url
  }

  public static func xtream(host: String, username: String, password: String) -> IptvPreviewRequest {
    IptvPreviewRequest(type: "xtream", host: host, username: username, password: password)
  }

  public static func m3u(url: String) -> IptvPreviewRequest {
    IptvPreviewRequest(type: "m3u", url: url)
  }

  /// Kotlin's `explicitNulls = false` drops nulls from the wire; match it so the
  /// API sees the same request bodies from both clients.
  public func encode(to encoder: any Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(type, forKey: .type)
    try c.encodeIfPresent(host, forKey: .host)
    try c.encodeIfPresent(username, forKey: .username)
    try c.encodeIfPresent(password, forKey: .password)
    try c.encodeIfPresent(url, forKey: .url)
  }
}

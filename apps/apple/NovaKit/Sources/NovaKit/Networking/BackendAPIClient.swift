import Foundation

/// Port of `BackendApiClient.kt`. Same endpoints, same status-code semantics,
/// same 2 MB response ceiling.
public actor BackendAPIClient {
  public let baseURL: URL
  private let transport: HTTPTransport
  private let previewKey: String?

  private static let maxResponseBytes = 2 * 1024 * 1024
  private static let defaultTimeout: TimeInterval = 30
  private static let catalogTimeout: TimeInterval = 120
  private static let previewKeyHeader = "X-Crystal-Preview-Key"

  public init(
    baseURL: String,
    allowLocalHttp: Bool = false,
    transport: HTTPTransport = HTTPTransport(),
    previewKey: String? = nil
  ) throws {
    self.baseURL = try EndpointPolicy.requireAllowed(baseURL, allowLocalHttp: allowLocalHttp)
    self.transport = transport
    self.previewKey = previewKey
  }

  // MARK: - Devices and sessions

  public func bootstrapDevice(_ request: DeviceBootstrapRequest) async throws -> DeviceBootstrapResult {
    try await post("/v1/devices/bootstrap", body: request)
  }

  public func issueDeviceSession(
    _ request: DeviceSessionRequest,
    accessToken: String? = nil
  ) async throws -> DeviceSessionResult {
    try await post("/v1/device-sessions", body: request, accessToken: accessToken)
  }

  public func redeemActivation(_ request: ActivationRequest) async throws -> ActivationResult {
    try await post("/v1/device-activations/redeem", body: request)
  }

  public func openMobileSession(
    _ request: MobileSessionRequest,
    customerAccessToken: String
  ) async throws -> MobileSessionResult {
    try await post("/v1/mobile/session", body: request, accessToken: customerAccessToken)
  }

  public func refreshMobileSession(
    _ request: MobileSessionRefreshRequest,
    customerAccessToken: String
  ) async throws -> MobileSessionResult {
    try await post("/v1/mobile/session/refresh", body: request, accessToken: customerAccessToken)
  }

  public func closeMobileSession(
    _ request: MobileSessionLogoutRequest,
    customerAccessToken: String
  ) async throws -> MobileSessionLogoutResult {
    try await post("/v1/mobile/session/logout", body: request, accessToken: customerAccessToken)
  }

  /// `GET /v1/me/dashboard` — true when any subscription is `active`.
  public func customerHasActiveSubscription(customerAccessToken: String) async throws -> Bool {
    let request = URLRequest.json(
      url: resolve("/v1/me/dashboard"),
      method: "GET",
      accessToken: customerAccessToken,
      timeout: Self.defaultTimeout
    )
    let (data, response) = try await transport.send(
      request, maxBytes: Self.maxResponseBytes, label: "Customer dashboard response"
    )
    guard (200..<300).contains(response.statusCode) else {
      throw APIError(statusCode: response.statusCode, responseBody: String(data: data, encoding: .utf8))
    }
    guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let subscriptions = object["subscriptions"] as? [[String: Any]]
    else { return false }
    return subscriptions.contains { ($0["status"] as? String) == "active" }
  }

  // MARK: - Catalog (managed)

  public func catalog(
    playerSessionToken: String,
    kind: String? = nil,
    offset: Int = 0,
    limit: Int = 300,
    categoryId: String? = nil,
    search: String? = nil
  ) async throws -> CatalogSnapshot {
    try await get(
      catalogPath(kind: kind, offset: offset, limit: limit, categoryId: categoryId, search: search),
      accessToken: playerSessionToken,
      timeout: Self.catalogTimeout
    )
  }

  public func seriesDetail(seriesId: String, playerSessionToken: String) async throws -> SeriesDetail {
    try Self.requireNumericIdentifier(seriesId, label: "series")
    return try await get("/v1/device-sessions/catalog/series/\(seriesId)", accessToken: playerSessionToken)
  }

  public func channelEpg(streamId: String, playerSessionToken: String) async throws -> ChannelEpg {
    try Self.requireNumericIdentifier(streamId, label: "stream")
    return try await get("/v1/device-sessions/catalog/live/\(streamId)/epg", accessToken: playerSessionToken)
  }

  // MARK: - Session upkeep

  public func heartbeat(playerSessionToken: String) async throws -> PlayerHeartbeatResult {
    try await postEmpty("/v1/device-sessions/heartbeat", accessToken: playerSessionToken)
  }

  @discardableResult
  public func reportViewing(
    playerSessionToken: String,
    progress: ViewingProgress
  ) async throws -> PerformanceAccepted {
    try await post("/v1/device-sessions/viewing/progress", body: progress, accessToken: playerSessionToken)
  }

  @discardableResult
  public func reportPerformance(
    playerSessionToken: String,
    sample: PerformanceSample
  ) async throws -> PerformanceAccepted {
    try await post("/v1/device-sessions/telemetry/performance", body: sample, accessToken: playerSessionToken)
  }

  // MARK: - Debug IPTV preview (staging only, gated by the preview key)

  public func previewIptv(_ request: IptvPreviewRequest) async throws -> CatalogSnapshot {
    try await post(
      "/v1/device-sessions/debug/iptv-preview",
      body: request,
      timeout: Self.catalogTimeout,
      previewRequest: true
    )
  }

  public func previewIptvPage(
    _ request: IptvPreviewRequest,
    kind: String,
    categoryId: String,
    offset: Int,
    limit: Int = 300
  ) async throws -> CatalogSnapshot {
    let path = "/v1/device-sessions/debug/iptv-preview/page?kind=\(Self.encode(kind))"
      + "&categoryId=\(Self.encode(categoryId))&offset=\(offset)&limit=\(limit)"
    return try await post(path, body: request, timeout: Self.catalogTimeout, previewRequest: true)
  }

  public func configuredDebugPreview() async throws -> CatalogSnapshot {
    try await get("/v1/device-sessions/debug/iptv-preview", timeout: Self.catalogTimeout, previewRequest: true)
  }

  public func configuredDebugPage(
    kind: String,
    categoryId: String,
    offset: Int,
    limit: Int = 300
  ) async throws -> CatalogSnapshot {
    let path = "/v1/device-sessions/debug/iptv-preview/page?kind=\(Self.encode(kind))"
      + "&categoryId=\(Self.encode(categoryId))&offset=\(offset)&limit=\(limit)"
    return try await get(path, timeout: Self.catalogTimeout, previewRequest: true)
  }

  public func debugSeriesDetail(seriesId: String, request: IptvPreviewRequest) async throws -> SeriesDetail {
    try Self.requireNumericIdentifier(seriesId, label: "series")
    return try await post(
      "/v1/device-sessions/debug/iptv-preview/series/\(seriesId)",
      body: request, timeout: Self.catalogTimeout, previewRequest: true
    )
  }

  public func debugEpg(streamId: String, request: IptvPreviewRequest) async throws -> ChannelEpg {
    try Self.requireNumericIdentifier(streamId, label: "stream")
    return try await post(
      "/v1/device-sessions/debug/iptv-preview/epg/\(streamId)",
      body: request, previewRequest: true
    )
  }

  // MARK: - Plumbing

  private func resolve(_ path: String) -> URL {
    URL(string: path, relativeTo: baseURL)?.absoluteURL ?? baseURL.appending(path: path)
  }

  private func post<Body: Encodable, Response: Decodable>(
    _ path: String,
    body: Body,
    accessToken: String? = nil,
    timeout: TimeInterval = BackendAPIClient.defaultTimeout,
    previewRequest: Bool = false
  ) async throws -> Response {
    let request = URLRequest.json(
      url: resolve(path),
      method: "POST",
      body: try NovaJSON.encoder.encode(body),
      accessToken: accessToken,
      extraHeaders: previewHeaders(previewRequest),
      timeout: timeout
    )
    return try await execute(request, timeout: timeout)
  }

  private func postEmpty<Response: Decodable>(
    _ path: String,
    accessToken: String
  ) async throws -> Response {
    var request = URLRequest.json(
      url: resolve(path), method: "POST", accessToken: accessToken, timeout: Self.defaultTimeout
    )
    request.httpBody = Data()
    return try await execute(request, timeout: Self.defaultTimeout)
  }

  private func get<Response: Decodable>(
    _ path: String,
    accessToken: String? = nil,
    timeout: TimeInterval = BackendAPIClient.defaultTimeout,
    previewRequest: Bool = false
  ) async throws -> Response {
    let request = URLRequest.json(
      url: resolve(path),
      method: "GET",
      accessToken: accessToken,
      extraHeaders: previewHeaders(previewRequest),
      timeout: timeout
    )
    return try await execute(request, timeout: timeout)
  }

  private func previewHeaders(_ previewRequest: Bool) -> [String: String] {
    guard previewRequest, let previewKey, !previewKey.isEmpty else { return [:] }
    return [Self.previewKeyHeader: previewKey]
  }

  private func execute<Response: Decodable>(
    _ request: URLRequest,
    timeout: TimeInterval
  ) async throws -> Response {
    let (data, http) = try await transport.send(
      request, maxBytes: Self.maxResponseBytes, label: "API response"
    )
    // 202 is "catalog still preparing" — retryable, never a decode target.
    if http.statusCode == 202 { throw APIError(statusCode: 202) }
    guard (200..<300).contains(http.statusCode) else {
      throw APIError(statusCode: http.statusCode, responseBody: String(data: data, encoding: .utf8))
    }
    return try NovaJSON.decoder.decode(Response.self, from: data)
  }

  private func catalogPath(
    kind: String?, offset: Int, limit: Int, categoryId: String?, search: String?
  ) -> String {
    var query: [String] = []
    if let kind { query.append("kind=\(Self.encode(kind))") }
    query.append("offset=\(offset)")
    query.append("limit=\(limit)")
    if let categoryId { query.append("categoryId=\(Self.encode(categoryId))") }
    if let search, !search.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      query.append("search=\(Self.encode(search.trimmingCharacters(in: .whitespacesAndNewlines)))")
    }
    return "/v1/device-sessions/catalog?" + query.joined(separator: "&")
  }

  /// `URLEncoder.encode` in Kotlin is form encoding: space becomes `+`, and
  /// everything outside the unreserved set is percent-escaped.
  static func encode(_ value: String) -> String {
    var allowed = CharacterSet.alphanumerics
    allowed.insert(charactersIn: "*-._")
    let escaped = value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    return escaped.replacingOccurrences(of: "%20", with: "+")
  }

  static func requireNumericIdentifier(_ value: String, label: String) throws {
    guard !value.isEmpty, value.allSatisfy(\.isASCII), value.allSatisfy(\.isNumber) else {
      throw PersonalIPTVError.invalidIdentifier(label)
    }
  }
}

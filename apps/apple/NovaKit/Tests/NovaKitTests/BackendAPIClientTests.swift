import Foundation
import Testing
@testable import NovaKit

/// Mirrors `BackendApiClientTest.kt`.
@Suite(.serialized)
struct BackendAPIClientTests {

  @Test("short catalog responses are read without requiring the full size limit")
  func shortCatalogResponse() async throws {
    let responseJSON = """
      {
        "provider": "xtream",
        "fetchedAt": "2026-08-10T12:00:00.000Z",
        "categories": [{"id":"1","name":"Live","kind":"live"}],
        "items": [{"id":"10","title":"Channel 10","kind":"live","categoryId":"1"}]
      }
      """
    StubURLProtocol.respond { _ in .init(status: 200, body: responseJSON) }
    defer { StubURLProtocol.reset() }

    let client = try BackendAPIClient(
      baseURL: "http://10.0.2.2:3002",
      allowLocalHttp: true,
      transport: StubURLProtocol.transport(),
      previewKey: "temporary-staging-preview-key-1234"
    )
    let catalog = try await client.configuredDebugPreview()

    #expect(catalog.provider == "xtream")
    #expect(catalog.categories.count == 1)
    #expect(catalog.items.count == 1)
    #expect(catalog.items.first?.title == "Channel 10")
    // The preview key must travel as a header, never as a query parameter.
    #expect(StubURLProtocol.lastRequest?.value(forHTTPHeaderField: "X-Crystal-Preview-Key")
      == "temporary-staging-preview-key-1234")
  }

  @Test("catalog search is encoded and scoped to the requested kind")
  func catalogSearchIsEncoded() async throws {
    StubURLProtocol.respond { _ in
      .init(status: 200, body: #"{"provider":"xtream","fetchedAt":"2026-08-10T12:00:00.000Z"}"#)
    }
    defer { StubURLProtocol.reset() }

    let arabicMovies = "أفلام عربية"
    let client = try BackendAPIClient(baseURL: "https://api.example", transport: StubURLProtocol.transport())
    _ = try await client.catalog(playerSessionToken: "player-token", kind: "vod", search: "  \(arabicMovies)  ")

    let query = StubURLProtocol.lastQueryParameters()
    #expect(query["kind"] == "vod")
    // Arabic survives the round trip and the padding whitespace is trimmed.
    #expect(query["search"] == arabicMovies)
  }

  @Test("catalog preparing response is exposed as retryable status, not decoded as a catalog")
  func catalogPreparingIsRetryable() async throws {
    StubURLProtocol.respond { _ in
      .init(status: 202, body: #"{"status":"preparing","retryAfterSeconds":3}"#)
    }
    defer { StubURLProtocol.reset() }

    let client = try BackendAPIClient(baseURL: "https://api.example", transport: StubURLProtocol.transport())
    await #expect(throws: APIError(statusCode: 202)) {
      _ = try await client.catalog(playerSessionToken: "player-token")
    }
  }

  @Test("an auth failure preserves the status code the UI branches on")
  func authFailurePreservesStatus() async throws {
    StubURLProtocol.respond { _ in .init(status: 401, body: #"{"code":"session_expired"}"#) }
    defer { StubURLProtocol.reset() }

    let client = try BackendAPIClient(baseURL: "https://api.example", transport: StubURLProtocol.transport())
    do {
      _ = try await client.catalog(playerSessionToken: "player-token")
      Issue.record("expected an APIError")
    } catch let error as APIError {
      #expect(error.statusCode == 401)
      #expect(error.isAuthenticationFailure)
      #expect(error.errorCode == "session_expired")
    }
  }

  @Test("series and stream identifiers must be numeric")
  func rejectsNonNumericIdentifiers() async throws {
    let client = try BackendAPIClient(baseURL: "https://api.example", transport: StubURLProtocol.transport())
    await #expect(throws: (any Error).self) {
      _ = try await client.seriesDetail(seriesId: "../secrets", playerSessionToken: "token")
    }
  }
}

// MARK: - Stub transport

/// A `URLProtocol` that answers from a closure, so the client is exercised end
/// to end (request building, bounded read, status handling) without a network.
final class StubURLProtocol: URLProtocol, @unchecked Sendable {
  struct Stubbed {
    let status: Int
    let body: String
    var headers: [String: String] = ["Content-Type": "application/json"]
  }

  private static let lock = NSLock()
  nonisolated(unsafe) private static var handler: (@Sendable (URLRequest) -> Stubbed)?
  nonisolated(unsafe) private static var recorded: URLRequest?

  static func respond(_ handler: @escaping @Sendable (URLRequest) -> Stubbed) {
    lock.lock(); defer { lock.unlock() }
    self.handler = handler
    recorded = nil
  }

  static func reset() {
    lock.lock(); defer { lock.unlock() }
    handler = nil
    recorded = nil
  }

  static var lastRequest: URLRequest? {
    lock.lock(); defer { lock.unlock() }
    return recorded
  }

  /// Query parameters of the last request, form-decoded (`+` is a space).
  static func lastQueryParameters() -> [String: String] {
    guard let url = lastRequest?.url,
          let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
          let query = components.percentEncodedQuery
    else { return [:] }

    var result: [String: String] = [:]
    for pair in query.split(separator: "&") {
      guard let separator = pair.firstIndex(of: "=") else { continue }
      let key = String(pair[pair.startIndex..<separator])
      let value = String(pair[pair.index(after: separator)...])
      result[key.decodedFormValue] = value.decodedFormValue
    }
    return result
  }

  static func transport() -> HTTPTransport {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [StubURLProtocol.self]
    return HTTPTransport(session: URLSession(configuration: configuration))
  }

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

  override func startLoading() {
    Self.lock.lock()
    Self.recorded = request
    let handler = Self.handler
    Self.lock.unlock()

    let stub = handler?(request) ?? Stubbed(status: 500, body: "{}")
    let response = HTTPURLResponse(
      url: request.url!, statusCode: stub.status, httpVersion: "HTTP/1.1", headerFields: stub.headers
    )!
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    client?.urlProtocol(self, didLoad: Data(stub.body.utf8))
    client?.urlProtocolDidFinishLoading(self)
  }

  override func stopLoading() {}
}

private extension String {
  var decodedFormValue: String {
    replacingOccurrences(of: "+", with: " ").removingPercentEncoding ?? self
  }
}

import Foundation
import Testing
@testable import NovaKit

/// Mirrors the M3U parsing cases in `PersonalIptvClientTest.kt`. The Kotlin
/// tests use inline fixtures, so these port the test bodies rather than loading
/// shared files — same inputs, same expected item counts.
@Suite("Personal IPTV client")
struct PersonalIPTVClientTests {

  /// Feeds a literal playlist through the same parser the network path uses.
  private func parse(
    _ text: String,
    sourceURL: String,
    batchConsumer: (@Sendable ([CatalogItem]) -> Void)? = nil,
    allowCleartext: Bool = true
  ) async throws -> PersonalIPTVClient.ParsedM3U {
    try await PersonalIPTVClient.parseM3U(
      lines: LineSequence(text: text),
      sourceURL: URL(string: sourceURL)!,
      batchConsumer: batchConsumer,
      maxBytes: 128 * 1024 * 1024,
      allowCleartext: allowCleartext
    )
  }

  @Test("streams large M3U input in bounded insertion batches")
  func streamsInBoundedBatches() async throws {
    var playlist = "#EXTM3U\n"
    for index in 0..<1_201 {
      playlist += "#EXTINF:-1 group-title=\"News\",Channel \(index)\n"
      playlist += "https://media.example/live/\(index).ts\n"
    }

    let sizes = Collected()
    let parsed = try await parse(
      playlist,
      sourceURL: "https://provider.example/list.m3u",
      batchConsumer: { batch in sizes.append(batch.count) }
    )

    #expect(parsed.total == 1_201)
    // A 100k-item provider must never be written in one transaction.
    #expect(sizes.values == [500, 500, 201])
    // Only the first window is retained in memory when batching.
    #expect(parsed.items.count == PersonalIPTVClient.initialM3uItems)
  }

  @Test("parses direct M3U entries without sending them through the platform API")
  func parsesDirectEntries() async throws {
    let playlist = """
      #EXTM3U
      #EXTINF:-1 tvg-id="news-1" tvg-name="News One" tvg-logo="https://img.example/news.png" group-title="News",News fallback
      /live/customer/token/101.ts
      #EXTINF:-1 group-title="Movies",Movie One
      http://media.example/movie/customer/token/202.mp4
      """
    let parsed = try await parse(
      playlist,
      sourceURL: "http://provider.example:8080/get.php?username=customer&password=token"
    )

    #expect(parsed.items.count == 2)
    // tvg-name wins over the text after the comma.
    #expect(parsed.items[0].title == "News One")
    #expect(parsed.items[0].categoryId == "News")
    // A relative entry resolves against the playlist URL.
    #expect(parsed.items[0].streamUrl == "http://provider.example:8080/live/customer/token/101.ts")
    #expect(parsed.items[0].kind == "live")
    // `/movie/` in the path makes it VOD.
    #expect(parsed.items[1].kind == "vod")
  }

  @Test("ignores unsupported playlist schemes and malformed logos")
  func ignoresUnsupportedSchemes() async throws {
    let playlist = """
      #EXTM3U
      #EXTINF:-1 tvg-logo="javascript:alert(1)",Unsafe scheme
      file:///sdcard/video.ts
      #EXTINF:-1 tvg-logo="not a url",Playable
      https://media.example/live.ts
      """
    let parsed = try await parse(playlist, sourceURL: "https://provider.example/list.m3u")

    #expect(parsed.items.count == 1)
    #expect(parsed.items.first?.title == "Playable")
    #expect(parsed.items.first?.logoUrl == nil)
  }

  @Test("production policy requires HTTPS while staging debug can use HTTP providers")
  func cleartextPolicy() throws {
    #expect(throws: PersonalIPTVError.cleartextNotAllowed) {
      try EndpointPolicy.requirePersonalURL("http://provider.example:8080", allowCleartext: false)
    }
    let allowed = try EndpointPolicy.requirePersonalURL("http://provider.example:8080", allowCleartext: true)
    #expect(allowed.host == "provider.example")
  }

  @Test("rejects embedded URL user info")
  func rejectsEmbeddedUserInfo() {
    #expect(throws: PersonalIPTVError.invalidPlaylistURL) {
      try EndpointPolicy.requirePersonalURL("https://user:password@provider.example", allowCleartext: true)
    }
  }

  @Test("cleartext entries are dropped when the build forbids them")
  func dropsCleartextEntries() async throws {
    let playlist = """
      #EXTM3U
      #EXTINF:-1,Insecure
      http://media.example/live/1.ts
      #EXTINF:-1,Secure
      https://media.example/live/2.ts
      """
    let parsed = try await parse(
      playlist, sourceURL: "https://provider.example/list.m3u", allowCleartext: false
    )
    #expect(parsed.items.count == 1)
    #expect(parsed.items.first?.title == "Secure")
  }

  @Test("EPG text is decoded only when it really is base64")
  func decodesEpgText() {
    let encoded = Data("Evening News".utf8).base64EncodedString()
    #expect(PersonalIPTVClient.decodeEpgText(encoded) == "Evening News")
    // Plain text that happens to be a multiple of four characters stays as-is.
    #expect(PersonalIPTVClient.decodeEpgText("News") == "News")
    #expect(PersonalIPTVClient.decodeEpgText("  ") == nil)
  }

  @Test("provider timestamps normalise to seconds")
  func normalisesTimestamps() {
    #expect(PersonalIPTVClient.normalizeTimestamp("1758000000") == 1_758_000_000)
    #expect(PersonalIPTVClient.normalizeTimestamp("1758000000000") == 1_758_000_000)
    #expect(PersonalIPTVClient.normalizeTimestamp("0") == nil)
    #expect(PersonalIPTVClient.normalizeTimestamp(nil) == nil)
  }

  @Test("container extensions are sanitised before they reach a URL")
  func sanitisesExtensions() {
    #expect(PersonalIPTVClient.safeExtension("mp4") == "mp4")
    #expect(PersonalIPTVClient.safeExtension("../../etc") == "")
    #expect(PersonalIPTVClient.safeExtension("verylongextension") == "")
    #expect(PersonalIPTVClient.safeExtension(nil) == "")
  }
}

// MARK: - Test helpers

/// Turns a literal playlist into the `AsyncSequence` of lines the parser takes,
/// so the tests exercise the production streaming path rather than a copy.
struct LineSequence: AsyncSequence, Sendable {
  typealias Element = String
  let text: String

  struct AsyncIterator: AsyncIteratorProtocol {
    var lines: [String]
    var index = 0
    mutating func next() async -> String? {
      guard index < lines.count else { return nil }
      defer { index += 1 }
      return lines[index]
    }
  }

  func makeAsyncIterator() -> AsyncIterator {
    AsyncIterator(lines: text.split(separator: "\n", omittingEmptySubsequences: false).map(String.init))
  }
}

/// Minimal thread-safe collector for the batch-size assertions.
final class Collected: @unchecked Sendable {
  private let lock = NSLock()
  private var storage: [Int] = []

  func append(_ value: Int) {
    lock.lock(); defer { lock.unlock() }
    storage.append(value)
  }

  var values: [Int] {
    lock.lock(); defer { lock.unlock() }
    return storage
  }
}

/// Regression cases for `#EXTINF` lines that real providers actually send.
@Suite("EXTINF parsing")
struct ExtInfParsingTests {

  @Test("the title is split on the first comma outside quotes")
  func splitsOutsideQuotes() {
    // Taken verbatim from a public playlist. The user-agent attribute contains
    // "(KHTML, like Gecko)" — splitting on the first comma anywhere turns the
    // channel name into a fragment of that string.
    let line = #"#EXTINF:-1 tvg-id="5Sport.il@SD" tvg-logo="https://i.imgur.com/dRVsB89.png" http-user-agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36" group-title="Sports",5Sport (1080p)"#

    let parsed = PersonalIPTVClient.parseExtInf(line)

    #expect(parsed.title == "5Sport (1080p)")
    #expect(parsed.attributes["group-title"] == "Sports")
    #expect(parsed.attributes["tvg-id"] == "5Sport.il@SD")
    #expect(parsed.attributes["tvg-logo"] == "https://i.imgur.com/dRVsB89.png")
  }

  @Test("an ordinary line still parses")
  func parsesOrdinaryLine() {
    let line = #"#EXTINF:-1 tvg-id="a" tvg-logo="https://x/y.png" group-title="Movies",00s Replay"#
    let parsed = PersonalIPTVClient.parseExtInf(line)
    #expect(parsed.title == "00s Replay")
    #expect(parsed.attributes["group-title"] == "Movies")
  }

  @Test("a title containing a comma is kept whole")
  func keepsCommaInTitle() {
    let line = #"#EXTINF:-1 group-title="News",BBC News, World"#
    let parsed = PersonalIPTVClient.parseExtInf(line)
    #expect(parsed.title == "BBC News, World")
  }

  @Test("an unbalanced quote still yields a title")
  func toleratesUnbalancedQuotes() {
    let line = #"#EXTINF:-1 tvg-name="broken,Channel"#
    #expect(!PersonalIPTVClient.parseExtInf(line).title.isEmpty)
  }
}

@Suite("Artwork URL repair")
struct ArtworkURLTests {
  /// Measured against the live panel: 145 live covers carry a literal space and
  /// 111 carry non-ASCII filenames. Both parse as nil under strict RFC 3986, so
  /// the card showed its monogram even though the image was reachable.
  @Test("a literal space is encoded rather than dropped")
  func encodesSpaces() {
    let repaired = PersonalIPTVClient.safeMediaURL("https://lo1.in/it/SKY SERIES.png")
    #expect(repaired == "https://lo1.in/it/SKY%20SERIES.png")
  }

  @Test("a non-ASCII filename is encoded rather than dropped")
  func encodesNonASCII() {
    let repaired = PersonalIPTVClient.safeMediaURL(
      "https://upload.wikimedia.org/wikipedia/ar/f/fc/صقر_قريش.jpg")
    #expect(repaired?.hasPrefix("https://upload.wikimedia.org/wikipedia/ar/f/fc/%D8") == true)
  }

  @Test("a panel's literal TMDB_IMAGE marker is stripped")
  func stripsMarker() {
    let repaired = PersonalIPTVClient.safeMediaURL(
      "TMDB_IMAGEhttps://i.ytimg.com/vi/sVHYFk488kc/hqdefault.jpg")
    #expect(repaired == "https://i.ytimg.com/vi/sVHYFk488kc/hqdefault.jpg")
  }

  /// Encoding must not turn a genuinely unusable value into a usable one.
  @Test("scheme-relative and non-http values are still rejected")
  func stillRejectsJunk() {
    #expect(PersonalIPTVClient.safeMediaURL("/logos/daznch-event676133.png") == nil)
    #expect(PersonalIPTVClient.safeMediaURL("data:image/jpeg;base64,/9j/4AAQ") == nil)
    #expect(PersonalIPTVClient.safeMediaURL("   ") == nil)
  }

  /// An already-valid URL must pass through untouched — double-encoding a `%20`
  /// into `%2520` would break every cover that is currently working.
  @Test("an already-encoded URL is not encoded twice")
  func noDoubleEncoding() {
    let url = "https://image.tmdb.org/t/p/w600/a%20b.jpg"
    #expect(PersonalIPTVClient.safeMediaURL(url) == url)
  }
}

/// The Xtream listing cache.
///
/// Xtream returns a whole category per call and has no server-side paging, so
/// the cost of a page is the cost of the entire category. On the provider used
/// to size this, one Movies package is 5,006 items and 2.0 MB — paging it used
/// to re-download that 17 times.
// Serialised: these share one counting stub, and Swift Testing runs a suite in
// parallel by default.
@Suite("Xtream listing cache", .serialized)
struct XtreamListingCacheTests {

  private func client() -> PersonalIPTVClient {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [CountingXtreamStub.self]
    return PersonalIPTVClient(
      allowCleartext: true,
      session: URLSession(configuration: configuration)
    )
  }

  private var request: IptvPreviewRequest {
    IptvPreviewRequest(type: "xtream", host: "http://panel.example", username: "u", password: "p")
  }

  @Test("paging a category downloads the listing once, not once per page")
  func pagingFetchesOnce() async throws {
    CountingXtreamStub.install(itemCount: 1_000)
    defer { CountingXtreamStub.reset() }

    let client = client()
    var seen: [String] = []
    for offset in stride(from: 0, to: 900, by: 300) {
      let page = try await client.loadCatalogPage(
        request, kind: "vod", categoryId: "42", offset: offset, limit: 300
      )
      #expect(page.items.count == 300)
      #expect(page.total == 1_000)
      seen.append(contentsOf: page.items.map(\.id))
    }

    // Three windows, three distinct sets of items, one provider round trip.
    #expect(Set(seen).count == 900)
    #expect(CountingXtreamStub.requestCount == 1)
  }

  @Test("concurrent requests for one listing are coalesced into a single fetch")
  func concurrentRequestsCoalesce() async throws {
    CountingXtreamStub.install(itemCount: 500)
    defer { CountingXtreamStub.reset() }

    let client = client()
    // What a section does on entry: several views asking at once.
    try await withThrowingTaskGroup(of: Int.self) { group in
      for offset in [0, 0, 300, 300] {
        group.addTask {
          try await client.loadCatalogPage(
            request, kind: "vod", categoryId: "42", offset: offset, limit: 300
          ).items.count
        }
      }
      for try await count in group { #expect(count > 0) }
    }
    #expect(CountingXtreamStub.requestCount == 1)
  }

  @Test("different categories are cached separately")
  func categoriesAreSeparate() async throws {
    CountingXtreamStub.install(itemCount: 10)
    defer { CountingXtreamStub.reset() }

    let client = client()
    _ = try await client.loadCatalogPage(request, kind: "vod", categoryId: "1", offset: 0, limit: 300)
    _ = try await client.loadCatalogPage(request, kind: "vod", categoryId: "2", offset: 0, limit: 300)
    _ = try await client.loadCatalogPage(request, kind: "vod", categoryId: "1", offset: 0, limit: 300)
    #expect(CountingXtreamStub.requestCount == 2)
  }

  @Test("signing out drops the cached listing")
  func clearingForcesRefetch() async throws {
    CountingXtreamStub.install(itemCount: 10)
    defer { CountingXtreamStub.reset() }

    let client = client()
    _ = try await client.loadCatalogPage(request, kind: "vod", categoryId: "1", offset: 0, limit: 300)
    await client.clearListingCache()
    _ = try await client.loadCatalogPage(request, kind: "vod", categoryId: "1", offset: 0, limit: 300)
    #expect(CountingXtreamStub.requestCount == 2)
  }
}

/// Serves a synthetic `get_vod_streams` listing and counts how often it is asked.
final class CountingXtreamStub: URLProtocol, @unchecked Sendable {
  private static let lock = NSLock()
  nonisolated(unsafe) private static var body = Data()
  nonisolated(unsafe) private static var count = 0

  static func install(itemCount: Int) {
    let items = (0..<itemCount).map {
      ["stream_id": "\($0)", "name": "Item \($0)", "category_id": "42", "container_extension": "mp4"]
    }
    lock.lock(); defer { lock.unlock() }
    body = try! JSONSerialization.data(withJSONObject: items)
    count = 0
  }

  static func reset() {
    lock.lock(); defer { lock.unlock() }
    body = Data(); count = 0
  }

  static var requestCount: Int {
    lock.lock(); defer { lock.unlock() }
    return count
  }

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

  override func startLoading() {
    Self.lock.lock()
    Self.count += 1
    let payload = Self.body
    Self.lock.unlock()

    let response = HTTPURLResponse(
      url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
      headerFields: ["Content-Type": "application/json", "Content-Length": "\(payload.count)"]
    )!
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    client?.urlProtocol(self, didLoad: payload)
    client?.urlProtocolDidFinishLoading(self)
  }

  override func stopLoading() {}
}

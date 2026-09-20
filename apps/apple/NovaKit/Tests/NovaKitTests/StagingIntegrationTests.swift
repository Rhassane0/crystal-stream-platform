import Foundation
import Testing
@testable import NovaKit

/// Opt-in tests that hit the real staging API. They are skipped unless
/// `NOVA_STAGING_API` is set, so the default `swift test` stays offline and
/// deterministic:
///
///     NOVA_STAGING_API=https://… swift test --filter Staging
@Suite("Staging integration", .enabled(if: ProcessInfo.processInfo.environment["NOVA_STAGING_API"] != nil))
struct StagingIntegrationTests {

  private var baseURL: String {
    ProcessInfo.processInfo.environment["NOVA_STAGING_API"] ?? ""
  }

  @Test("device bootstrap returns an identity for a fresh installation")
  func bootstrapRoundTrip() async throws {
    let client = try BackendAPIClient(baseURL: baseURL)
    let installationId = UUID().uuidString

    let result = try await client.bootstrapDevice(
      DeviceBootstrapRequest(
        installationId: installationId,
        platform: "ios",
        name: "NovaKit contract test",
        appVersion: "1.0.0",
        osVersion: "iOS 26.0"
      )
    )

    #expect(!result.deviceId.isEmpty)
    #expect(result.virtualMac.wholeMatch(of: /^(?:[A-Fa-f0-9]{2}:){5}[A-Fa-f0-9]{2}$/) != nil)
    #expect(!result.deviceKey.isEmpty)

    // The same installation id must not produce a second device row.
    let again = try await client.bootstrapDevice(
      DeviceBootstrapRequest(
        installationId: installationId, platform: "ios", name: "NovaKit contract test"
      )
    )
    #expect(again.deviceId == result.deviceId)
    #expect(again.virtualMac == result.virtualMac)
  }

  @Test("an unauthenticated catalog request is rejected with a status the UI can branch on")
  func catalogRequiresSession() async throws {
    let client = try BackendAPIClient(baseURL: baseURL)
    do {
      _ = try await client.catalog(playerSessionToken: "not-a-real-token")
      Issue.record("expected the API to reject an invalid session token")
    } catch let error as APIError {
      #expect(error.isAuthenticationFailure || error.statusCode == 400)
    }
  }
}

/// Opt-in end-to-end check of the personal-playlist path against a real,
/// public playlist. Skipped unless `NOVA_TEST_M3U` is set.
@Suite("Personal playlist integration", .enabled(if: ProcessInfo.processInfo.environment["NOVA_TEST_M3U"] != nil))
struct PersonalPlaylistIntegrationTests {

  @Test("a large public M3U streams, parses and pages")
  func loadsPublicPlaylist() async throws {
    let url = ProcessInfo.processInfo.environment["NOVA_TEST_M3U"]!
    let client = PersonalIPTVClient(allowCleartext: true)
    let request = optimizePersonalPlaylistRequest(.m3u(url: url))

    let catalog = try await client.loadCatalog(request)

    // The first window is capped; the rest is paged in on demand.
    #expect(catalog.provider == "personal-m3u")
    #expect(!catalog.items.isEmpty)
    #expect(catalog.items.count <= PersonalIPTVClient.initialM3uItems)
    #expect(catalog.total >= catalog.items.count)
    #expect(!catalog.categories.isEmpty)

    // Every retained item must be playable and categorised.
    for item in catalog.items.prefix(50) {
      #expect(item.streamUrl != nil)
      #expect(["live", "vod"].contains(item.kind))
      #expect(!item.title.isEmpty)
    }

    let page = try await client.loadCatalogPage(
      request, kind: "live", categoryId: nil, offset: 0, limit: 60
    )
    #expect(page.items.count <= 60)

    let results = try await client.searchCatalog(
      request, kind: "live", query: "news", offset: 0, limit: 20
    )
    #expect(results.items.allSatisfy { $0.title.lowercased().contains("news") })

    print("""
      playlist: \(catalog.total) entries, \(catalog.categories.count) groups, \
      first page \(catalog.items.count), search hits \(results.total)
      """)
  }
}

/// Opt-in end-to-end check against a real Xtream panel. Skipped unless
/// `NOVA_TEST_XTREAM_HOST` / `_USER` / `_PASS` are set, so credentials are
/// never committed and the default suite stays offline.
/// Serialized on purpose: a panel typically allows one simultaneous connection
/// (`max_connections` in its own `user_info`), and answers concurrent calls with
/// a non-standard 5xx — commonly 512 — rather than a clean error.
@Suite(
  "Xtream integration",
  .serialized,
  .enabled(if: ProcessInfo.processInfo.environment["NOVA_TEST_XTREAM_HOST"] != nil)
)
struct XtreamIntegrationTests {

  private var request: IptvPreviewRequest {
    let environment = ProcessInfo.processInfo.environment
    return optimizePersonalPlaylistRequest(
      .xtream(
        host: environment["NOVA_TEST_XTREAM_HOST"] ?? "",
        username: environment["NOVA_TEST_XTREAM_USER"] ?? "",
        password: environment["NOVA_TEST_XTREAM_PASS"] ?? ""
      )
    )
  }

  @Test("a live panel authenticates and returns its category index")
  func loadsCategories() async throws {
    let client = PersonalIPTVClient(allowCleartext: true)
    let catalog = try await client.loadCatalog(request)

    #expect(catalog.provider == "personal-xtream")
    // Connecting fetches the category index only; streams are paged per section.
    #expect(catalog.items.isEmpty)
    #expect(!catalog.categories.isEmpty)

    for kind in ["live", "vod", "series"] {
      let count = catalog.categories.filter { $0.kind == kind }.count
      print("\(kind) categories: \(count)")
    }
  }

  @Test("a category page returns playable items with provider stream URLs")
  func loadsLivePage() async throws {
    let client = PersonalIPTVClient(allowCleartext: true)
    let catalog = try await client.loadCatalog(request)
    guard let category = catalog.categories.first(where: { $0.kind == "live" }) else {
      Issue.record("panel returned no live categories")
      return
    }

    let page = try await client.loadCatalogPage(
      request, kind: "live", categoryId: category.id, offset: 0, limit: 40
    )

    #expect(!page.items.isEmpty)
    for item in page.items.prefix(5) {
      let streamUrl = try #require(item.streamUrl)
      // Live defaults to `.ts`, which is exactly why VLCKit is needed.
      #expect(streamUrl.hasSuffix(".ts"))
      #expect(!item.title.isEmpty)
    }
    print("category \(CatalogPresentation.packageDisplayName(category.name)): \(page.total) items")
    print("first stream: \(page.items.first?.streamUrl ?? "none")")
  }

  /// Panels differ here. Some answer `player_api.php` with JSON carrying
  /// `auth: 0` or an expired status, which surfaces as `.credentialInactive`.
  /// Others — including this one — answer HTTP 512 with an empty body. Both
  /// must arrive as a typed provider error rather than a decode failure.
  @Test("a credential the panel will not accept surfaces as a typed provider error")
  func rejectsBadCredentials() async throws {
    let client = PersonalIPTVClient(allowCleartext: true)
    let broken = IptvPreviewRequest(
      type: "xtream", host: request.host, username: "definitely-not-a-user", password: "nope"
    )
    do {
      _ = try await client.loadCatalog(broken)
      Issue.record("expected the panel to reject these credentials")
    } catch let error as PersonalIPTVError {
      switch error {
      case .credentialInactive:
        #expect(error.invalidatesSavedPlaylist)
      case .providerHTTP(let statusCode):
        #expect((400...599).contains(statusCode))
        // 512 is ambiguous between a bad credential and a connection-limit
        // refusal, so it must not drop a saved playlist on its own.
        if statusCode == 512 { #expect(!error.invalidatesSavedPlaylist) }
        #expect(error.errorDescription?.contains("512") != true)
      default:
        Issue.record("unexpected provider error: \(error)")
      }
    }
  }
}

extension XtreamIntegrationTests {
  @Test("a series resolves to episodes grouped by season")
  func loadsSeriesEpisodes() async throws {
    let client = PersonalIPTVClient(allowCleartext: true)
    let catalog = try await client.loadCatalog(request)
    guard let category = catalog.categories.first(where: { $0.kind == "series" }) else {
      Issue.record("panel returned no series categories")
      return
    }

    let page = try await client.loadCatalogPage(
      request, kind: "series", categoryId: category.id, offset: 0, limit: 10
    )
    #expect(!page.items.isEmpty)
    let series = try #require(page.items.first)
    // Series carry no stream of their own — the episodes do.
    #expect(series.streamUrl == nil)
    print("series: \(series.id) \(series.title)")

    let detail = try await client.seriesDetail(request, seriesId: series.id)
    print("seasons: \(detail.seasons) episodes: \(detail.episodes.count)")
    #expect(!detail.episodes.isEmpty)
    let episode = try #require(detail.episodes.first)
    #expect(!episode.streamUrl.isEmpty)
    print("first episode: S\(episode.season)E\(episode.episode) -> \(episode.streamUrl)")
  }
}

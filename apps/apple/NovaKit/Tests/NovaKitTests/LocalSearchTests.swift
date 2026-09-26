import Foundation
import Testing
@testable import NovaKit

/// Search answers a query from the warmed on-disk cache rather than asking the
/// provider for its entire stream list. These pin the two properties that make
/// that safe: it finds what is there, and it stays bounded.
@Suite("On-disk catalogue search")
struct CatalogCacheSearchTests {

  private func cache() -> (CatalogCache, String) {
    // A directory per test, so runs cannot see each other's pages.
    (CatalogCache(directoryName: "nova-test-search-\(UUID().uuidString)"), "fingerprint")
  }

  private func item(_ id: String, _ title: String, kind: String = "live") -> CatalogItem {
    CatalogItem(id: id, title: title, kind: kind, categoryId: "c1")
  }

  @Test("finds items in a warmed category without touching the provider")
  func findsWarmedItems() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    await cache.save(
      page: [item("1", "BEIN SPORTS 1"), item("2", "MBC 2"), item("3", "beIN Sports 2")],
      total: 3, fingerprint: key, kind: "live", categoryId: "c1"
    )

    let matches = await cache.search(fingerprint: key, kinds: ["live"], needle: "bein").items
    #expect(matches.count == 2)
    // Case-insensitive, like every other pass over a needle.
    #expect(Set(matches.map(\.id)) == ["1", "3"])
  }

  @Test("only the kinds asked for are read")
  func scopesToKind() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    await cache.save(
      page: [item("1", "Action Live")], total: 1, fingerprint: key, kind: "live", categoryId: "c1"
    )
    await cache.save(
      page: [item("9", "Action Movie", kind: "vod")], total: 1,
      fingerprint: key, kind: "vod", categoryId: "c1"
    )

    let live = await cache.search(fingerprint: key, kinds: ["live"], needle: "action").items
    #expect(live.map(\.id) == ["1"])

    let both = await cache.search(fingerprint: key, kinds: ["live", "vod"], needle: "action").items
    #expect(Set(both.map(\.id)) == ["1", "9"])
  }

  @Test("the match limit is honoured, so one query cannot walk the whole catalogue")
  func stopsAtLimit() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    // Several categories, each full of matches: an unbounded walk would return
    // every one of them.
    for category in 0..<5 {
      let items = (0..<50).map { item("\(category)-\($0)", "Match \(category)-\($0)") }
      await cache.save(
        page: items, total: items.count, fingerprint: key, kind: "live", categoryId: "c\(category)"
      )
    }

    let matches = await cache.search(fingerprint: key, kinds: ["live"], needle: "match", limit: 40).items
    #expect(matches.count == 40)
  }

  @Test("narrowing to one kind can only ever show more, never less")
  func perKindBudgetIsFair() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    // Far more live matches than vod ones, written first so the newest-first
    // walk reaches vod last. A budget shared across kinds would spend itself on
    // live and drop the vod match — which is exactly the "shows under All but
    // not under Movies" report, in reverse.
    for category in 0..<4 {
      await cache.save(
        page: (0..<50).map { item("l\(category)-\($0)", "Match live \(category)-\($0)") },
        total: 50, fingerprint: key, kind: "live", categoryId: "c\(category)"
      )
    }
    await cache.save(
      page: [item("v1", "Match movie", kind: "vod")], total: 1,
      fingerprint: key, kind: "vod", categoryId: "cv"
    )

    let all = await cache.search(
      fingerprint: key, kinds: ["live", "vod"], needle: "match", limit: 40
    ).items
    let movies = await cache.search(fingerprint: key, kinds: ["vod"], needle: "match").items

    #expect(movies.map(\.id) == ["v1"])
    // Whatever "All" shows for a kind, that kind's own search also shows.
    let allMovies = Set(all.filter { $0.kind == "vod" }.map(\.id))
    #expect(allMovies.isSubset(of: Set(movies.map(\.id))))
    #expect(allMovies == ["v1"])
  }

  @Test("an item is matched against the kinds asked for, not the file it sits in")
  func filtersByItemKind() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    // A page filed under live that carries a vod item. Downstream grouping keys
    // on the item's own kind, so the walk has to as well.
    await cache.save(
      page: [item("1", "Match one"), item("2", "Match two", kind: "vod")],
      total: 2, fingerprint: key, kind: "live", categoryId: "c1"
    )
    let live = await cache.search(fingerprint: key, kinds: ["live"], needle: "match").items
    #expect(live.map(\.id) == ["1"])
  }

  @Test("a needle that matches nothing returns nothing rather than everything")
  func noMatches() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    await cache.save(
      page: [item("1", "MBC 1")], total: 1, fingerprint: key, kind: "live", categoryId: "c1"
    )
    let matches = await cache.search(fingerprint: key, kinds: ["live"], needle: "netflix").items
    #expect(matches.isEmpty)
  }

  @Test("the synopsis is searched as well as the title")
  func searchesDescription() async {
    let (cache, key) = cache()
    defer { Task { await cache.clear() } }

    await cache.save(
      page: [
        CatalogItem(
          id: "7", title: "Untitled", kind: "vod", categoryId: "c1",
          description: "A heist in Casablanca"
        )
      ],
      total: 1, fingerprint: key, kind: "vod", categoryId: "c1"
    )
    let matches = await cache.search(fingerprint: key, kinds: ["vod"], needle: "casablanca").items
    #expect(matches.map(\.id) == ["7"])
  }
}

/// Favourites keep the item beside the id.
///
/// Resolving ids against the catalogue held in memory meant Favourites was an
/// empty screen on a cold launch — before the package a favourite came from
/// happened to be loaded — and the Home rail was missing altogether.
@Suite("Favourites persistence")
struct FavoritesPersistenceTests {

  private func store() -> LocalLibraryStore {
    let defaults = UserDefaults(suiteName: "nova-test-favorites-\(UUID().uuidString)")!
    return LocalLibraryStore(defaults: defaults)
  }

  private let movie = CatalogItem(
    id: "44", title: "Dune", kind: "vod", categoryId: "c1",
    streamUrl: "https://media.example/movie/44.mkv", logoUrl: "https://art.example/44.jpg"
  )

  @Test("a favourite survives without the catalogue being loaded")
  func keepsTheItem() {
    let library = store()
    #expect(library.toggleFavorite(movie) == true)

    #expect(library.favoriteIds == [movie.mergeKey])
    #expect(library.favoriteEntries.map(\.id) == ["44"])
    // Everything a card needs to draw itself, not just the key.
    #expect(library.favoriteEntries.first?.logoUrl == movie.logoUrl)
    #expect(library.favoriteEntries.first?.streamUrl == movie.streamUrl)
  }

  @Test("un-favouriting removes both halves")
  func removesTheItem() {
    let library = store()
    library.toggleFavorite(movie)
    #expect(library.toggleFavorite(movie) == false)

    #expect(library.favoriteIds.isEmpty)
    #expect(library.favoriteEntries.isEmpty)
  }

  @Test("newest first, and favouriting twice does not duplicate")
  func ordersNewestFirst() {
    let library = store()
    let channel = CatalogItem(id: "1", title: "MBC 1", kind: "live")

    library.toggleFavorite(movie)
    library.toggleFavorite(channel)
    #expect(library.favoriteEntries.map(\.id) == ["1", "44"])

    // Off and on again moves it to the front rather than leaving two copies.
    library.toggleFavorite(movie)
    library.toggleFavorite(movie)
    #expect(library.favoriteEntries.map(\.id) == ["44", "1"])
    #expect(library.favoriteIds.count == 2)
  }

  @Test("signing out drops the stored items, not only the ids")
  func clearedOnSignOut() {
    let library = store()
    library.toggleFavorite(movie)
    library.clearLibrary()

    #expect(library.favoriteIds.isEmpty)
    #expect(library.favoriteEntries.isEmpty)
  }
}

import Foundation
import Network
import Observation

/// Replaces `Bridge.state` from the web app. Views observe this and nothing
/// else holds catalog state.
///
/// The checklist for "functionally complete" is `js/bridge.js`: fifteen calls in
/// and twelve events out. Everything there has a counterpart here.
@MainActor
@Observable
public final class CatalogStore {

  // MARK: - Observable state

  public private(set) var catalog: CatalogSnapshot?
  public private(set) var itemsByKey: [String: CatalogItem] = [:]
  public private(set) var pages: [PageKey: PageState] = [:]
  public private(set) var currentSeries: SeriesDetail?
  public private(set) var searchResults: [CatalogItem] = []
  public private(set) var searchState: LoadState = .idle
  public private(set) var connection: ConnectionState = .idle
  public private(set) var statusMessage: String?

  public var searchQuery: String = ""
  public private(set) var favoriteIds: Set<String> = []

  public let library: LocalLibraryStore
  public let session: SessionStore

  // MARK: - Dependencies

  private let configuration: NovaConfiguration
  private let personalClient: PersonalIPTVClient
  private let cache = CatalogCache()
  /// Identifies the cached library for the connected provider.
  private var cacheKey: String?
  private var backend: BackendAPIClient?
  private var auth: SupabaseAuthClient?
  private var source: CatalogSource = .none

  /// Page loads are coalesced on a ~120 ms timer, as `bridge.js`
  /// `flushPendingPages` does, so a fast scroll does not fan out one request
  /// per row.
  private var pendingPageTasks: [PageKey: Task<Void, Never>] = [:]
  private var primeTask: Task<Void, Never>?
  /// Catalog work is paused while the player holds the provider connection.
  private var isPrefetchSuspended = false

  // MARK: - Derived-state caches
  //
  // `allItems` and `homeRails()` are read from view bodies, which SwiftUI
  // re-evaluates freely. Recomputing them each time meant merging every page
  // into a new array and re-deriving twelve rails on every frame. Both are now
  // memoised and invalidated by a version counter bumped whenever the catalog
  // or a page changes.
  private var contentVersion = 0
  private var cachedAllItems: (version: Int, items: [CatalogItem])?
  private var cachedRails: (version: Int, favorites: Int, historyCount: Int, rails: [HomeRail])?
  private var cachedHeroPool: (version: Int, limit: Int, items: [CatalogItem])?
  private var cachedCounts: (version: Int, byKind: [String: (loaded: Int, ready: Int)])?
  /// `"kind:categoryId"` → raw provider category name, so keyword matching does
  /// not linearly scan hundreds of categories per item.
  private var categoryNameIndex: [String: String] = [:]
  /// Page loads asked for during playback, replayed when it ends.
  private var deferredPageKeys: Set<PageKey> = []
  private static let pageDebounce = Duration.milliseconds(120)

  /// How many categories per kind are loaded before the customer can see
  /// anything. Kept small — these are in the way of first paint.
  private static let primedCategoriesPerKind = 4

  // MARK: - Background warm-up
  //
  // After Home is on screen the store keeps walking the rest of the provider's
  // categories in the background, so a rail is never an empty skeleton under
  // the customer's thumb.
  //
  // **It warms the disk cache, never this object's state.** The first version
  // published every warmed category into `pages`, which was a mistake with a
  // very sharp edge: `allItems` rebuilds a merged array and a Set of every item
  // in every page, and `homeRails()` then makes six passes over that,
  // lowercasing each title and category name. Feeding it 40,000 items and
  // invalidating four times a second meant a few hundred milliseconds of
  // main-thread work per second, for ever. The app froze and the battery paid
  // for it.
  //
  // So the warm-up's only output is files on disk. A rail that appears reads
  // its one page back in a millisecond or two (`hydrateFromDisk`) and nothing
  // else grows. The customer still never waits on the provider; the store
  // stays small.
  //
  // The rest of the discipline:
  //
  //  * **Two at a time.** The gate allows four and narrows itself to one if the
  //    panel counts API calls as connections. Two leaves slots for the customer.
  //  * **It yields.** Any load the customer triggered pauses it; playback stops
  //    it dead — a panel that allows one connection answers the player with 403
  //    otherwise.
  //  * **Low Data Mode stops it.**
  private var warmTask: Task<Void, Never>?
  /// Categories still to fetch, nearest-need first.
  private var warmQueue: [PageKey] = []
  /// How many customer-driven page loads are actually in flight.
  ///
  /// `pendingPageTasks` cannot answer this: entries are only removed on cancel
  /// or reset, never on completion, so it is non-empty forever after the first
  /// load. The warm-up needs a truthful answer to know when to get out of the
  /// way.
  private var activeUserLoads = 0
  /// Breathing room between provider batches, so the warm-up never saturates
  /// the provider or the radio.
  ///
  /// Measured on a real account the crawl costs 8-35% CPU while it runs,
  /// almost all of it parsing provider JSON. 250 ms between batches trades a
  /// five-minute warm-up for an eight-minute one and takes roughly a third off
  /// that, which is the better deal for a phone in someone's pocket. It is
  /// one-time: `hasFreshPage` keeps a warmed catalogue good for a day, so later
  /// launches do 855 file stats and nothing else.
  private static let warmStep = Duration.milliseconds(250)
  /// Categories fetched at once by the warm-up.
  private static let warmConcurrency = 2
  /// The section the customer opened most recently, honoured when the queue is
  /// built as well as while it is being worked through.
  private var preferredWarmKind: String?

  /// Low Data Mode, essentially. Warming the whole catalogue is tens of
  /// megabytes of background traffic the customer did not ask for, which is
  /// precisely what that switch is for — so it stops while the path is
  /// constrained and picks up again when it is not. Cellular on its own is
  /// fine; this is not an expensive-path check.
  private let pathMonitor = NWPathMonitor()
  private var isNetworkConstrained = false

  public init(
    configuration: NovaConfiguration,
    library: LocalLibraryStore = LocalLibraryStore(),
    session: SessionStore
  ) {
    self.configuration = configuration
    self.library = library
    self.session = session
    self.personalClient = PersonalIPTVClient(allowCleartext: configuration.allowCleartextProviders)
    self.favoriteIds = library.favoriteIds
    self.backend = try? BackendAPIClient(
      baseURL: configuration.apiURL,
      allowLocalHttp: configuration.allowLocalHttp,
      previewKey: configuration.previewKey
    )
    self.auth = try? SupabaseAuthClient(
      baseURL: configuration.supabaseURL,
      publishableKey: configuration.supabasePublishableKey,
      allowLocalHttp: configuration.allowLocalHttp
    )

    pathMonitor.pathUpdateHandler = { [weak self] path in
      let constrained = path.isConstrained
      Task { @MainActor [weak self] in self?.isNetworkConstrained = constrained }
    }
    pathMonitor.start(queue: DispatchQueue(label: "nova.path", qos: .utility))
  }

  deinit { pathMonitor.cancel() }

  // MARK: - Types

  public enum CatalogSource: Sendable, Equatable {
    case none
    case managed(playerSessionToken: String)
    case personal(IptvPreviewRequest)

    public var isPersonal: Bool { if case .personal = self { true } else { false } }
  }

  public enum ConnectionState: Sendable, Equatable {
    case idle
    /// The splash is held here rather than flashing the login form.
    case restoring
    case connecting
    case connected
    case signedOut
    case failed(String)
  }

  public enum LoadState: Sendable, Equatable {
    case idle
    case loading
    case loaded
    /// The backend answered 202: the catalog is still warming up, so this is a
    /// retry prompt, never a hard error.
    case preparing
    case failed(String)
  }

  public struct PageKey: Hashable, Sendable {
    public let kind: String
    public let categoryId: String?

    public init(kind: String, categoryId: String? = nil) {
      self.kind = kind; self.categoryId = categoryId
    }
  }

  public struct PageState: Sendable, Equatable {
    public var items: [CatalogItem] = []
    public var offset: Int = 0
    public var total: Int = 0
    public var hasMore: Bool = true
    public var state: LoadState = .idle

    public init(
      items: [CatalogItem] = [], offset: Int = 0, total: Int = 0,
      hasMore: Bool = true, state: LoadState = .idle
    ) {
      self.items = items; self.offset = offset; self.total = total
      self.hasMore = hasMore; self.state = state
    }

    /// Pages are merged and de-duplicated by `"kind:id"`.
    mutating func merge(_ snapshot: CatalogSnapshot) {
      var seen = Set(items.map(\.mergeKey))
      for item in snapshot.items where !seen.contains(item.mergeKey) {
        seen.insert(item.mergeKey)
        items.append(item)
      }
      offset = snapshot.offset + snapshot.items.count
      total = max(total, snapshot.total)
      hasMore = snapshot.hasMore
      state = .loaded
    }
  }

  // MARK: - Launch

  /// `setAuthenticationState('restoring')` — open the cached library first and
  /// only show the login form once there is genuinely nothing to restore.
  public func restore() async {
    switch session.restorePlan() {
    case .restorePlaylist(let request):
      connection = .restoring
      // Open the cached library immediately, then refresh behind it. The
      // customer sees their channels straight away instead of waiting on a
      // panel that allows one connection at a time.
      let openedFromCache = await openCachedLibrary(for: request)
      if openedFromCache {
        source = .personal(request)
        connection = .connected
      }
      await loadPersonalPlaylist(request, isRestore: true, hasCachedLibrary: openedFromCache)
    case .restoreManaged:
      connection = .restoring
      await resumeManagedSession()
    case .showLogin:
      connection = .signedOut
    }
  }

  // MARK: - Sign in (bridge: signIn, useManagedActivation)

  public func signIn(email: String, password: String) async throws {
    guard let auth, let backend else { throw NovaConfigurationError.missingAPIURL }
    connection = .connecting

    let supabaseSession = try await auth.signIn(email: email, password: password)
    session.save(supabaseSession: supabaseSession)

    let identity = DeviceIdentity.resolve(keychain: configuration.keychain)
    let mobileSession = try await backend.openMobileSession(
      identity.mobileSessionRequest(), customerAccessToken: supabaseSession.accessToken
    )
    session.save(mobileSession: mobileSession)
    source = .managed(playerSessionToken: mobileSession.accessToken)
    await loadManagedCatalog()
  }

  /// `useManagedActivation` — the activation-code path.
  public func redeemActivation(code: String) async throws {
    guard let backend else { throw NovaConfigurationError.missingAPIURL }
    connection = .connecting

    let identity = DeviceIdentity.resolve(keychain: configuration.keychain)
    let derived = try DerivedDeviceIdentity.derive(installationId: identity.installationId)
    let result = try await backend.redeemActivation(
      ActivationRequest(
        code: code,
        deviceId: derived.virtualMac,
        deviceType: DeviceIdentity.currentPlatform
      )
    )
    session.savePlayerSession(token: result.accessToken, expiresAt: result.expiresAt)
    session.save(mode: .managed)
    source = .managed(playerSessionToken: result.accessToken)
    await loadManagedCatalog()
  }

  private func resumeManagedSession() async {
    guard let backend, let supabaseSession = session.supabaseSession else {
      connection = .signedOut
      return
    }
    let identity = DeviceIdentity.resolve(keychain: configuration.keychain)
    do {
      let mobileSession = try await backend.openMobileSession(
        identity.mobileSessionRequest(), customerAccessToken: supabaseSession.accessToken
      )
      session.save(mobileSession: mobileSession)
      source = .managed(playerSessionToken: mobileSession.accessToken)
      await loadManagedCatalog()
    } catch let error as APIError where error.isAuthenticationFailure {
      // Only 401/403 drops the session. Everything else is a status line.
      signOut()
    } catch {
      // Keep the account, show the cached library and say what happened.
      if let token = session.playerSessionToken {
        source = .managed(playerSessionToken: token)
        await loadManagedCatalog()
      } else {
        connection = .failed(error.localizedDescription)
      }
    }
  }

  // MARK: - Personal playlists (bridge: loadPersonalXtream, loadPersonalM3u)

  public func loadPersonalXtream(host: String, username: String, password: String) async {
    let request = optimizePersonalPlaylistRequest(
      .xtream(host: host, username: username, password: password)
    )
    await loadPersonalPlaylist(request, isRestore: false)
  }

  public func loadPersonalM3U(url: String) async {
    // Normalisation runs first: a `get.php` export is promoted to the much
    // cheaper Xtream API before a single byte is downloaded.
    let request = optimizePersonalPlaylistRequest(.m3u(url: url))
    await loadPersonalPlaylist(request, isRestore: false)
  }

  public func loadPersonalPlaylist(
    _ request: IptvPreviewRequest,
    isRestore: Bool,
    hasCachedLibrary: Bool = false
  ) async {
    // A refresh behind an already-open cached library must not throw the user
    // back to a spinner.
    var opened = hasCachedLibrary
    if !opened, catalog == nil, await openCachedLibrary(for: request) {
      // Even a fresh connect can open from disk when this provider has been
      // used before — the network round trip then only refreshes.
      source = .personal(request)
      opened = true
    }
    if opened {
      connection = .connected
    } else {
      connection = isRestore ? .restoring : .connecting
    }
    statusMessage = nil
    do {
      let snapshot = try await personalClient.loadCatalog(request)
      apply(snapshot)
      source = .personal(request)
      session.save(personalPlaylist: request)
      connection = .connected

      let key = CatalogCache.fingerprint(for: request)
      cacheKey = key
      await cache.save(catalog: snapshot, fingerprint: key)

      // The library is open; fill Home in the background.
      primeTask?.cancel()
      primeTask = Task { [weak self] in await self?.primeHome() }
    } catch let error as PersonalIPTVError where error.invalidatesSavedPlaylist {
      // The only two conditions that forget a saved playlist.
      session.forgetPersonalPlaylist()
      connection = .signedOut
      statusMessage = error.localizedDescription
    } catch {
      if catalog != nil {
        // Cached library stays on screen; the failure is a status line.
        connection = .connected
        statusMessage = error.localizedDescription
      } else {
        connection = .failed(error.localizedDescription)
      }
    }
  }

  /// Rehydrates the whole library from disk. Returns false when there is
  /// nothing cached for this provider yet.
  private func openCachedLibrary(for request: IptvPreviewRequest) async -> Bool {
    let key = CatalogCache.fingerprint(for: request)
    cacheKey = key
    guard let cached = await cache.loadCatalog(fingerprint: key) else { return false }

    apply(cached)

    // One write per property, not one per page. These are observed, so
    // assigning 140 times at launch is 140 invalidations of every view that
    // reads them before the first frame is even drawn.
    var restored: [PageKey: PageState] = [:]
    var restoredItems: [String: CatalogItem] = [:]
    for page in await cache.loadAllPages(fingerprint: key) {
      restored[PageKey(kind: page.kind, categoryId: page.categoryId)] = PageState(
        items: page.items,
        offset: page.items.count,
        total: page.total,
        hasMore: page.total > page.items.count,
        state: .loaded
      )
      for item in page.items { restoredItems[item.mergeKey] = item }
    }
    if !restored.isEmpty {
      pages.merge(restored) { existing, _ in existing }
      itemsByKey.merge(restoredItems) { _, restored in restored }
    }
    invalidateDerived()
    return !(catalog?.categories.isEmpty ?? true)
  }

  private func loadManagedCatalog() async {
    guard case .managed(let token) = source, let backend else { return }
    do {
      let snapshot = try await backend.catalog(playerSessionToken: token, offset: 0, limit: 300)
      apply(snapshot)
      connection = .connected
    } catch let error as APIError where error.isCatalogPreparing {
      // 202: still building. Retryable, not a failure.
      connection = .connected
      statusMessage = "Your library is still being prepared."
    } catch let error as APIError where error.isAuthenticationFailure {
      signOut()
    } catch {
      connection = catalog == nil ? .failed(error.localizedDescription) : .connected
      statusMessage = catalog == nil ? nil : error.localizedDescription
    }
  }

  private func apply(_ snapshot: CatalogSnapshot) {
    catalog = snapshot
    for item in snapshot.items {
      itemsByKey[item.mergeKey] = item
    }
    categoryNameIndex = Dictionary(
      snapshot.categories.map { ("\($0.kind):\($0.id)", $0.name) },
      uniquingKeysWith: { first, _ in first }
    )
    invalidateDerived()
  }

  private func invalidateDerived() {
    contentVersion &+= 1
  }

  /// An Xtream connect returns the **category index only** — no items — so Home
  /// has nothing to build rails from until a section is opened. The Android
  /// phone fills this in by rendering a rail per category inside each section,
  /// each lazily paging; the TV app additionally primes its first packages with
  /// items, which is what keeps its hero populated after a relaunch.
  ///
  /// This does the same: a small, sequential prime so Home is not empty on
  /// arrival. Sequential matters — a panel typically allows one connection.
  private func primeHome() async {
    guard !isPrefetchSuspended, case .personal = source, let catalog else { return }

    for kind in ["live", "vod", "series"] {
      let categories = catalog.categories
        .filter { $0.kind == kind && ($0.itemCount ?? 1) > 0 }
        .prefix(Self.primedCategoriesPerKind)

      for category in categories {
        if Task.isCancelled || isPrefetchSuspended { return }
        let key = PageKey(kind: kind, categoryId: category.id)
        // Already populated, from the cache or an earlier load.
        guard pages[key]?.items.isEmpty ?? true else { continue }
        pages[key] = PageState(state: .loading)
        await performPageLoad(key)
      }
    }

    // Home is up; go and fetch everything else.
    startWarmUp()
  }

  // MARK: - Background warm-up

  /// Queues every category the provider has and starts working through them.
  public func startWarmUp() {
    guard case .personal = source, let catalog, !isPrefetchSuspended else { return }
    guard warmTask == nil else { return }

    // Live first: it is the section with the most packages by a wide margin,
    // so it is the one where an empty rail is most likely to be met.
    var queue: [PageKey] = []
    for kind in ["live", "vod", "series"] {
      for category in catalog.categories where category.kind == kind && (category.itemCount ?? 1) > 0 {
        queue.append(PageKey(kind: kind, categoryId: category.id))
      }
    }
    warmQueue = queue
    if let preferredWarmKind {
      let (mine, rest) = warmQueue.reduce(into: ([PageKey](), [PageKey]())) { result, key in
        if key.kind == preferredWarmKind { result.0.append(key) } else { result.1.append(key) }
      }
      warmQueue = mine + rest
    }
    guard !warmQueue.isEmpty else { return }

    warmTask = Task { [weak self] in await self?.runWarmUp() }
  }

  /// Moves a kind to the front of the queue — called when a section is opened,
  /// so the customer's current screen fills before anything else.
  public func prioritizeWarmUp(kind: String) {
    // Remembered even when the queue does not exist yet: opening Movies in the
    // first second, before the warm-up has been built, should still put Movies
    // first when it is.
    preferredWarmKind = kind
    guard !warmQueue.isEmpty else { return }
    let (mine, rest) = warmQueue.reduce(into: ([PageKey](), [PageKey]())) { result, key in
      if key.kind == kind { result.0.append(key) } else { result.1.append(key) }
    }
    warmQueue = mine + rest
  }

  /// Moves one category to the very front — called when a rail scrolls into
  /// view, so what is on screen is fetched next rather than in queue order.
  public func prioritizeWarmUp(kind: String, categoryId: String?) {
    let key = PageKey(kind: kind, categoryId: categoryId)
    guard let index = warmQueue.firstIndex(of: key) else { return }
    warmQueue.remove(at: index)
    warmQueue.insert(key, at: 0)
  }

  private func runWarmUp() async {
    defer { warmTask = nil }

    while !warmQueue.isEmpty {
      if Task.isCancelled || isPrefetchSuspended { return }

      if isNetworkConstrained {
        // Wait it out rather than giving up: Low Data Mode is often toggled
        // for one app, or the customer walks back onto Wi-Fi.
        try? await Task.sleep(for: .seconds(30))
        continue
      }

      // A customer-driven load is in flight. The provider allows very few
      // connections; give them all of them.
      if activeUserLoads > 0 {
        try? await Task.sleep(for: .milliseconds(250))
        continue
      }

      var batch: [PageKey] = []
      while batch.count < Self.warmConcurrency, !warmQueue.isEmpty {
        let key = warmQueue.removeFirst()
        // Already on disk and recent enough — nothing to do. This is a file
        // stat, not a decode, which is what makes a warmed relaunch cost
        // nothing at all.
        if let cacheKey, await cache.hasFreshPage(
          fingerprint: cacheKey, kind: key.kind, categoryId: key.categoryId
        ) { continue }
        batch.append(key)
      }
      guard !batch.isEmpty else {
        // Keep the main actor free while walking a queue that is all hits.
        await Task.yield()
        continue
      }

      await warmLoad(batch)
      try? await Task.sleep(for: Self.warmStep)
    }
  }

  /// Fetches a batch of categories and writes them to the on-disk cache.
  ///
  /// Deliberately does not touch `pages`, `itemsByKey` or anything else this
  /// object publishes — see the note above `warmTask`.
  private func warmLoad(_ batch: [PageKey]) async {
    guard case .personal(let request) = source, let cacheKey else { return }

    // The children are non-isolated and hand back only `Sendable` values, so
    // nothing crosses an actor boundary that should not.
    let client = personalClient
    let fetched = await withTaskGroup(
      of: (PageKey, CatalogSnapshot?).self,
      returning: [(PageKey, CatalogSnapshot?)].self
    ) { group in
      for key in batch {
        group.addTask {
          (key, try? await client.loadCatalogPage(
            request, kind: key.kind, categoryId: key.categoryId, offset: 0, limit: 300
          ))
        }
      }
      var results: [(PageKey, CatalogSnapshot?)] = []
      for await result in group { results.append(result) }
      return results
    }

    for (key, snapshot) in fetched {
      guard let snapshot, !snapshot.items.isEmpty else { continue }
      await cache.save(
        page: snapshot.items, total: snapshot.total,
        fingerprint: cacheKey, kind: key.kind, categoryId: key.categoryId
      )
    }
  }

  /// Playback takes the provider connection.
  ///
  /// Panels enforce `max_connections`, commonly **1**. A background catalog
  /// prefetch running while the player is open takes that single slot, and the
  /// panel answers the player's segment requests with 403 — which AVPlayer
  /// surfaces as a stall on a black screen rather than an error. Nothing in the
  /// catalog is urgent while someone is watching, so it waits.
  public func setPrefetchSuspended(_ suspended: Bool) {
    guard isPrefetchSuspended != suspended else { return }
    isPrefetchSuspended = suspended

    if suspended {
      primeTask?.cancel()
      primeTask = nil
      // The warm-up is the biggest consumer of the provider connection, and a
      // panel that allows one connection answers the player with 403 while it
      // runs.
      warmTask?.cancel()
      warmTask = nil
      for (key, task) in pendingPageTasks {
        task.cancel()
        // Remember what was in flight so the UI is not left with an empty rail.
        if pages[key]?.items.isEmpty ?? true { deferredPageKeys.insert(key) }
        if pages[key]?.state == .loading { pages[key]?.state = .idle }
      }
      pendingPageTasks = [:]
    } else {
      let deferred = deferredPageKeys
      deferredPageKeys = []
      for key in deferred {
        loadPage(kind: key.kind, categoryId: key.categoryId)
      }
      // Finish filling Home if the prime was interrupted.
      primeTask = Task { [weak self] in await self?.primeHome() }
    }
  }

  // MARK: - Paging (bridge: loadCatalogPage)

  /// Coalesced: repeated calls for the same page within the debounce window
  /// collapse into one request.
  public func loadPage(kind: String, categoryId: String? = nil, reset: Bool = false) {
    let key = PageKey(kind: kind, categoryId: categoryId)
    if reset {
      pages[key] = PageState()
      pendingPageTasks[key]?.cancel()
    }
    var state = pages[key] ?? PageState()
    guard state.hasMore, state.state != .loading else { return }
    guard !isPrefetchSuspended else {
      // Replayed by setPrefetchSuspended(false) once the player closes.
      deferredPageKeys.insert(key)
      return
    }
    state.state = .loading
    pages[key] = state

    pendingPageTasks[key]?.cancel()
    pendingPageTasks[key] = Task { [weak self] in
      try? await Task.sleep(for: CatalogStore.pageDebounce)
      guard !Task.isCancelled else { return }
      guard let self else { return }

      // A page this provider was warmed with in an earlier session is already
      // on disk. Paint it and skip the round trip — the warm-up refreshes it
      // behind the customer in its own time.
      if await self.hydrateFromDisk(key) { return }

      await self.beginUserLoad()
      await self.performPageLoad(key)
      await self.endUserLoad()
    }
  }

  private func beginUserLoad() { activeUserLoads += 1 }
  private func endUserLoad() { activeUserLoads = max(0, activeUserLoads - 1) }

  /// Opens one category from the on-disk cache. Returns false when there is
  /// nothing cached for it, in which case the caller goes to the provider.
  private func hydrateFromDisk(_ key: PageKey) async -> Bool {
    guard let cacheKey, pages[key]?.items.isEmpty ?? true else { return false }
    guard let cached = await cache.loadPage(
      fingerprint: cacheKey, kind: key.kind, categoryId: key.categoryId
    ), !cached.items.isEmpty else { return false }

    pages[key] = PageState(
      items: cached.items,
      offset: cached.items.count,
      total: cached.total,
      hasMore: cached.total > cached.items.count,
      state: .loaded
    )
    for item in cached.items { itemsByKey[item.mergeKey] = item }
    invalidateDerived()
    return true
  }

  private func performPageLoad(_ key: PageKey) async {
    guard var state = pages[key] else { return }
    let offset = state.offset
    do {
      let snapshot: CatalogSnapshot
      switch source {
      case .personal(let request):
        snapshot = try await personalClient.loadCatalogPage(
          request, kind: key.kind, categoryId: key.categoryId, offset: offset, limit: 300
        )
      case .managed(let token):
        guard let backend else { return }
        snapshot = try await backend.catalog(
          playerSessionToken: token, kind: key.kind, offset: offset, limit: 300,
          categoryId: key.categoryId
        )
      case .none:
        return
      }
      state.merge(snapshot)
      pages[key] = state
      invalidateDerived()
      for item in snapshot.items { itemsByKey[item.mergeKey] = item }
      if let cacheKey {
        // Bounded write: one small file per category page, never a whole-catalog blob.
        await cache.save(
          page: state.items, total: state.total,
          fingerprint: cacheKey, kind: key.kind, categoryId: key.categoryId
        )
      }
    } catch let error as APIError where error.isCatalogPreparing {
      state.state = .preparing
      pages[key] = state
    } catch {
      // `onCatalogPageFailed` — the row keeps what it has and offers a retry.
      state.state = .failed(error.localizedDescription)
      pages[key] = state
      handleAuthFailure(error)
    }
  }

  /// Drops a page request that is no longer on screen.
  ///
  /// A panel serves one connection at a time, so a dozen rails scrolled past
  /// would otherwise sit in front of the one the customer is actually looking
  /// at. Cancelling on disappear lets the visible rail reach the front.
  public func cancelPage(kind: String, categoryId: String? = nil) {
    let key = PageKey(kind: kind, categoryId: categoryId)
    guard let task = pendingPageTasks[key] else { return }
    task.cancel()
    pendingPageTasks[key] = nil
    if pages[key]?.state == .loading, pages[key]?.items.isEmpty ?? true {
      pages[key]?.state = .idle
    }
  }

  /// Loads a category's first page, and only its first page.
  ///
  /// Rails call this on appear. `loadPage` alone would fetch the *next* page
  /// every time a rail scrolled back into view or a tab was revisited, so
  /// moving around the app kept re-downloading whole categories to append items
  /// that a twenty-item rail never shows. A rail wants page one; the grid
  /// behind "See all" is what pages.
  public func loadFirstPageIfNeeded(kind: String, categoryId: String? = nil) {
    let key = PageKey(kind: kind, categoryId: categoryId)
    guard pages[key]?.items.isEmpty ?? true else { return }
    loadPage(kind: kind, categoryId: categoryId)
  }

  public func items(kind: String, categoryId: String? = nil) -> [CatalogItem] {
    pages[PageKey(kind: kind, categoryId: categoryId)]?.items ?? []
  }

  public func pageState(kind: String, categoryId: String? = nil) -> PageState {
    pages[PageKey(kind: kind, categoryId: categoryId)] ?? PageState()
  }

  // MARK: - Search (bridge: searchCatalog)

  /// Personal mode searches already-loaded items on-device; managed mode calls
  /// the backend. Keep that split — it is a privacy boundary, not an
  /// optimisation.
  public func search(kind: String, query: String) async {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      searchResults = []
      searchState = .idle
      return
    }
    searchState = .loading
    do {
      let snapshot: CatalogSnapshot
      switch source {
      case .personal(let request):
        snapshot = try await personalClient.searchCatalog(
          request, kind: kind, query: trimmed, offset: 0, limit: 200
        )
      case .managed(let token):
        guard let backend else { return }
        snapshot = try await backend.catalog(
          playerSessionToken: token, kind: kind, offset: 0, limit: 200, search: trimmed
        )
      case .none:
        return
      }
      searchResults = snapshot.items
      searchState = .loaded
      for item in snapshot.items { itemsByKey[item.mergeKey] = item }
    } catch {
      searchResults = []
      searchState = .failed(error.localizedDescription)
      handleAuthFailure(error)
    }
  }

  /// Search across live, movies and series at once — what Home needs, where
  /// there is no single kind in context.
  ///
  /// The three run concurrently and the merge is stable (live, then movies,
  /// then series) so results do not reshuffle between identical searches.
  public func searchAllKinds(query: String) async {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      searchResults = []
      searchState = .idle
      return
    }
    searchState = .loading

    let kinds = ["live", "vod", "series"]
    let found: [(String, [CatalogItem])]
    switch source {
    case .personal(let request):
      let client = personalClient
      found = await withTaskGroup(
        of: (String, [CatalogItem]).self, returning: [(String, [CatalogItem])].self
      ) { group in
        for kind in kinds {
          group.addTask {
            let snapshot = try? await client.searchCatalog(
              request, kind: kind, query: trimmed, offset: 0, limit: 60
            )
            return (kind, snapshot?.items ?? [])
          }
        }
        var results: [(String, [CatalogItem])] = []
        for await result in group { results.append(result) }
        return results
      }
    case .managed(let token):
      guard let backend else { return }
      var results: [(String, [CatalogItem])] = []
      for kind in kinds {
        let snapshot = try? await backend.catalog(
          playerSessionToken: token, kind: kind, offset: 0, limit: 60, search: trimmed
        )
        results.append((kind, snapshot?.items ?? []))
      }
      found = results
    case .none:
      return
    }

    let byKind = Dictionary(uniqueKeysWithValues: found)
    var merged: [CatalogItem] = []
    var seen = Set<String>()
    for kind in kinds {
      for item in byKind[kind] ?? [] where !seen.contains(item.mergeKey) {
        seen.insert(item.mergeKey)
        merged.append(item)
      }
    }
    for item in merged { itemsByKey[item.mergeKey] = item }
    searchResults = merged
    searchState = .loaded
  }

  // MARK: - Series (bridge: openSeries)

  public func openSeries(id: String) async {
    currentSeries = nil
    do {
      switch source {
      case .personal(let request):
        currentSeries = try await personalClient.seriesDetail(request, seriesId: id)
      case .managed(let token):
        guard let backend else { return }
        currentSeries = try await backend.seriesDetail(seriesId: id, playerSessionToken: token)
      case .none:
        return
      }
    } catch {
      // `onSeriesLoadFailed`
      statusMessage = error.localizedDescription
      handleAuthFailure(error)
    }
  }

  public func channelEpg(streamId: String) async -> ChannelEpg? {
    do {
      switch source {
      case .personal(let request):
        return try await personalClient.shortEpg(request, streamId: streamId)
      case .managed(let token):
        guard let backend else { return nil }
        return try await backend.channelEpg(streamId: streamId, playerSessionToken: token)
      case .none:
        return nil
      }
    } catch {
      return nil
    }
  }

  // MARK: - Favourites (bridge: getFavoriteIds, toggleFavorite)

  @discardableResult
  public func toggleFavorite(_ item: CatalogItem) -> Bool {
    let added = library.toggleFavorite(item)
    favoriteIds = library.favoriteIds
    return added
  }

  public func isFavorite(_ item: CatalogItem) -> Bool {
    favoriteIds.contains(item.mergeKey)
  }

  public var favoriteItems: [CatalogItem] {
    favoriteIds.compactMap { itemsByKey[$0] }
  }

  // MARK: - Sign out (bridge: signOut, onSignedOut)

  public func signOut() {
    primeTask?.cancel()
    primeTask = nil
    warmTask?.cancel()
    warmTask = nil
    warmQueue = []
    preferredWarmKind = nil
    for task in pendingPageTasks.values { task.cancel() }
    pendingPageTasks = [:]
    // The cache holds a customer's library; it must not survive them leaving.
    // That covers both halves: the page files on disk and the parsed provider
    // listings the client keeps in memory.
    let key = cacheKey
    Task { [cache, personalClient] in
      if let key { await cache.clear(fingerprint: key) } else { await cache.clear() }
      await personalClient.clearListingCache()
    }
    cacheKey = nil
    session.signOut()
    library.clearLibrary()
    source = .none
    catalog = nil
    itemsByKey = [:]
    pages = [:]
    categoryNameIndex = [:]
    cachedAllItems = nil
    cachedRails = nil
    cachedHeroPool = nil
    cachedCounts = nil
    invalidateDerived()
    searchResults = []
    currentSeries = nil
    favoriteIds = []
    connection = .signedOut
  }

  private func handleAuthFailure(_ error: any Error) {
    if let apiError = error as? APIError, apiError.isAuthenticationFailure {
      signOut()
    }
    if let providerError = error as? PersonalIPTVError, providerError.invalidatesSavedPlaylist {
      session.forgetPersonalPlaylist()
      signOut()
    }
  }

  // MARK: - Home rails (render.js `renderHome`)

  /// Ceiling on how many items per kind feed the derived Home state.
  ///
  /// This is the only consumer of `allItems`, and what it does with them is
  /// `prefix(12)`. Without a bound, browsing enough packages grows this to tens
  /// of thousands of items — and `homeRails()` makes six passes over it,
  /// lowercasing every title and category name, every time the catalogue
  /// changes. A few thousand per kind is far more than the rails can show and
  /// keeps that work flat no matter how long the session runs.
  private static let derivedItemsPerKind = 1_500

  /// Everything Home derives its rails from. Bounded, and stable: `pages` is a
  /// dictionary, so the keys are walked in sorted order rather than whatever
  /// order the hash gives, or which items survive the cap would change between
  /// launches.
  public var allItems: [CatalogItem] {
    if let cachedAllItems, cachedAllItems.version == contentVersion {
      return cachedAllItems.items
    }
    var merged = catalog?.items ?? []
    var seen = Set(merged.map(\.mergeKey))
    var perKind: [String: Int] = merged.reduce(into: [:]) { $0[$1.kind, default: 0] += 1 }

    let orderedKeys = pages.keys.sorted {
      ($0.kind, $0.categoryId ?? "") < ($1.kind, $1.categoryId ?? "")
    }
    for key in orderedKeys {
      guard let state = pages[key] else { continue }
      for item in state.items {
        guard perKind[item.kind, default: 0] < Self.derivedItemsPerKind else { break }
        guard !seen.contains(item.mergeKey) else { continue }
        seen.insert(item.mergeKey)
        perKind[item.kind, default: 0] += 1
        merged.append(item)
      }
    }
    cachedAllItems = (contentVersion, merged)
    return merged
  }

  /// How many items of a kind are loaded, and how many of those are openable.
  ///
  /// Counted straight off `pages` rather than derived from `allItems`, which is
  /// capped for Home's benefit and would under-report a real library by an
  /// order of magnitude. Memoised on the same version counter as everything
  /// else, so the index card can read it from a view body.
  public func loadedCount(kind: String) -> Int {
    counts(kind: kind).loaded
  }

  public func readyCount(kind: String) -> Int {
    counts(kind: kind).ready
  }

  private func counts(kind: String) -> (loaded: Int, ready: Int) {
    if let cachedCounts, cachedCounts.version == contentVersion,
       let hit = cachedCounts.byKind[kind] {
      return hit
    }

    var seen = Set<String>()
    var loaded = 0
    var ready = 0
    for item in catalog?.items ?? [] where item.kind == kind {
      guard seen.insert(item.mergeKey).inserted else { continue }
      loaded += 1
      // "Ready" means openable, not necessarily directly playable: a series
      // carries no `streamUrl` of its own, its episodes do.
      if item.streamUrl != nil || kind == "series" { ready += 1 }
    }
    for (key, state) in pages where key.kind == kind {
      for item in state.items {
        guard seen.insert(item.mergeKey).inserted else { continue }
        loaded += 1
        if item.streamUrl != nil || kind == "series" { ready += 1 }
      }
    }

    var byKind = cachedCounts?.version == contentVersion ? (cachedCounts?.byKind ?? [:]) : [:]
    byKind[kind] = (loaded, ready)
    cachedCounts = (contentVersion, byKind)
    return (loaded, ready)
  }

  /// Raw (un-prettified) category name, used only for keyword matching.
  /// O(1) via `categoryNameIndex` — this used to be a linear scan of every
  /// category, run once per item.
  private func rawCategoryName(kind: String, categoryId: String?) -> String {
    guard let categoryId else { return "" }
    return categoryNameIndex["\(kind):\(categoryId)"] ?? ""
  }

  public func homeRails() -> [HomeRail] {
    // Cheap keys that change when the rails would change, so a view body can
    // call this every frame without re-deriving twelve rails each time.
    let history = library.watchHistory
    if let cachedRails,
       cachedRails.version == contentVersion,
       cachedRails.favorites == favoriteIds.count,
       cachedRails.historyCount == history.count {
      return cachedRails.rails
    }

    let all = allItems
    guard !all.isEmpty || !history.isEmpty else { return [] }

    let live = all.filter { $0.kind == "live" }
    let vod = all.filter { $0.kind == "vod" }
    let series = all.filter { $0.kind == "series" }
    let rails = catalog?.rails

    let progress = library.playbackProgress
    let continueItems = all.filter { item in
      progress[item.id]?.isResumable == true
    }
    let trending = (rails?.trending.isEmpty == false)
      ? rails!.trending
      : Array(live.prefix(12)) + Array(vod.prefix(6))
    let fourK = all.filter { CatalogPresentation.quality(for: $0.title) == .uhd }
    // One pass, lowercasing each title and category name once, rather than two
    // filters that each re-lowercased and re-looked-up per item.
    var sports: [CatalogItem] = []
    var kids: [CatalogItem] = []
    for item in all {
      let title = item.title.lowercased()
      let category = rawCategoryName(kind: item.kind, categoryId: item.categoryId).lowercased()
      if item.kind == "live",
         CatalogPresentation.matches(
           CatalogPresentation.sportsKeywords, lowercasedTitle: title, lowercasedCategory: category
         ) {
        sports.append(item)
      }
      if CatalogPresentation.matches(
        CatalogPresentation.kidsKeywords, lowercasedTitle: title, lowercasedCategory: category
      ) {
        kids.append(item)
      }
    }
    let recommended = (rails?.recommended.isEmpty == false) ? rails!.recommended : Array(series.prefix(12))
    let latest = (rails?.latest.isEmpty == false) ? rails!.latest : Array(vod.prefix(12))
    let recentlyAdded = Array(all.suffix(12).reversed())

    let specs: [HomeRail] = [
      HomeRail(id: "history", arabicTitle: "آخر ما شاهدت", englishTitle: "Last watched",
               symbol: .symbol("clock.arrow.circlepath"), items: history.map(\.item), showsSeeAll: false),
      HomeRail(id: "continue", arabicTitle: "أكمل المشاهدة", englishTitle: "Continue watching",
               symbol: .symbol("play.circle"), items: continueItems, showsSeeAll: false),
      HomeRail(id: "trending", arabicTitle: "الأكثر مشاهدة", englishTitle: "Most watched",
               symbol: .symbol("crown"), items: trending),
      HomeRail(id: "uhd", arabicTitle: "أفضل جودة 4K", englishTitle: "Best in 4K",
               symbol: .badge("4K"), items: fourK),
      HomeRail(id: "sports", arabicTitle: "الرياضة", englishTitle: "Sports",
               symbol: .symbol("soccerball"), items: sports, kind: "live"),
      HomeRail(id: "kids", arabicTitle: "أطفال", englishTitle: "Kids",
               symbol: .symbol("paintpalette"), items: kids),
      HomeRail(id: "favorites", arabicTitle: "المفضلة", englishTitle: "Favorites",
               symbol: .symbol("heart.fill"), items: favoriteItems, showsSeeAll: false),
      HomeRail(id: "recommended", arabicTitle: "مقترح لك", englishTitle: "Recommended for you",
               symbol: .symbol("lightbulb"), items: recommended),
      HomeRail(id: "latest", arabicTitle: "أحدث الأفلام", englishTitle: "Latest movies",
               symbol: .symbol("film"), items: latest, kind: "vod"),
      HomeRail(id: "series", arabicTitle: "المسلسلات", englishTitle: "Series",
               symbol: .symbol("star"), items: series, kind: "series"),
      HomeRail(id: "live", arabicTitle: "القنوات المباشرة", englishTitle: "Live channels",
               symbol: .symbol("dot.radiowaves.left.and.right"), items: live, kind: "live"),
      HomeRail(id: "recent", arabicTitle: "أضيف حديثاً", englishTitle: "Recently added",
               symbol: .symbol("sparkles"), items: recentlyAdded),
    ]
    // `rails` is already taken in this scope by the provider-supplied rails.
    let derived = specs.filter { !$0.items.isEmpty }
    cachedRails = (contentVersion, favoriteIds.count, history.count, derived)
    return derived
  }

  /// The hero rotation: movies and series with artwork first, live only as a
  /// last resort.
  public func heroPool(limit: Int = 5) -> [CatalogItem] {
    if let cachedHeroPool, cachedHeroPool.version == contentVersion, cachedHeroPool.limit == limit {
      return cachedHeroPool.items
    }
    let rails = catalog?.rails
    let all = allItems
    var pool = (rails?.trending ?? []) + (rails?.latest ?? []) + (rails?.recommended ?? [])
    pool += all.filter { $0.kind == "vod" || $0.kind == "series" }

    var seen = Set<String>()
    let unique = pool.filter { seen.insert($0.mergeKey).inserted }
    let withArtwork = unique.filter { $0.logoUrl != nil && $0.kind != "live" }
    let anyArtwork = unique.filter { $0.logoUrl != nil }
    let result: [CatalogItem] =
      if !withArtwork.isEmpty { Array(withArtwork.prefix(limit)) }
      else if !anyArtwork.isEmpty { Array(anyArtwork.prefix(limit)) }
      else { Array(unique.prefix(1)) }
    cachedHeroPool = (contentVersion, limit, result)
    return result
  }

  public func categories(kind: String) -> [CatalogCategory] {
    catalog?.categories.filter { $0.kind == kind } ?? []
  }
}

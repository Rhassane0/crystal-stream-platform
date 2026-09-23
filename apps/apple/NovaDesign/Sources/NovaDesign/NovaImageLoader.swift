import SwiftUI

#if canImport(UIKit)
import UIKit
import ImageIO

public typealias PlatformImage = UIImage

/// Artwork loading with a real cache.
///
/// `AsyncImage` was the obvious choice and the wrong one here: it keeps no
/// persistent cache, so scrolling a rail back re-downloads every poster, and it
/// decodes at full resolution — provider artwork is often 1000 px being drawn
/// into a 124 pt card. On a catalog with hundreds of visible items that is the
/// difference between smooth scrolling and the stutter this app had.
///
/// Three things fix it:
/// * a memory cache of already-decoded images, keyed by URL *and* target size;
/// * an on-disk `URLCache` so a relaunch does not re-download;
/// * downsampling through `CGImageSourceCreateThumbnailAtIndex`, so a 1000 px
///   JPEG becomes a 124 pt bitmap before it ever reaches the render server.
public actor NovaImageLoader {
  public static let shared = NovaImageLoader()

  private let session: URLSession
  private var inFlight: [String: Task<PlatformImage?, Never>] = [:]

  /// Prefetches waiting for a slot.
  ///
  /// Warming is speculative work, and it was unbounded: every rail that
  /// received items asked for twelve covers at once, so a screen of rails
  /// filling in fired well over a hundred simultaneous downloads. They compete
  /// with the catalogue requests, they each decode on a cooperative thread, and
  /// on cellular they keep the radio lit — all to warm artwork that is mostly
  /// off screen. A card the customer can actually see never queues here; it
  /// calls `image(for:)` directly.
  private var prefetchSlots = 6
  private var prefetchWaiting: [CheckedContinuation<Void, Never>] = []

  private init() {
    let configuration = URLSessionConfiguration.default
    // Artwork is static; let it live on disk between launches.
    configuration.urlCache = URLCache(
      memoryCapacity: 16 * 1024 * 1024,
      diskCapacity: 256 * 1024 * 1024,
      diskPath: "nova-artwork"
    )
    configuration.requestCachePolicy = .returnCacheDataElseLoad
    configuration.timeoutIntervalForRequest = 20
    session = URLSession(configuration: configuration)
  }

  /// The key a cached image is stored under. Exposed so a view can check the
  /// memory cache synchronously before it draws.
  public nonisolated static func cacheKey(url: URL, maxPixel: CGFloat) -> String {
    "\(url.absoluteString)|\(Int(maxPixel))"
  }

  /// Synchronous memory-cache hit, or nil. No I/O.
  public nonisolated static func cachedImage(url: URL, maxPixel: CGFloat) -> PlatformImage? {
    NovaImageMemoryCache.shared.image(forKey: cacheKey(url: url, maxPixel: maxPixel))
  }

  /// Warms the cache for artwork that is about to be scrolled into view.
  ///
  /// Requests already cached or already in flight are skipped, so calling this
  /// whenever a page lands is cheap and idempotent.
  public func prefetch(_ urls: [URL], maxPixel: CGFloat) {
    for url in urls {
      let key = NovaImageLoader.cacheKey(url: url, maxPixel: maxPixel)
      guard inFlight[key] == nil,
            NovaImageMemoryCache.shared.image(forKey: key) == nil
      else { continue }

      Task { [weak self] in
        guard let self else { return }
        await self.acquirePrefetchSlot()
        // It may have arrived while this was queued.
        if await self.isWorthPrefetching(key) {
          _ = await self.image(for: url, maxPixel: maxPixel).value
        }
        await self.releasePrefetchSlot()
      }
    }
  }

  private func isWorthPrefetching(_ key: String) -> Bool {
    NovaImageMemoryCache.shared.image(forKey: key) == nil
  }

  private func acquirePrefetchSlot() async {
    if prefetchSlots > 0 {
      prefetchSlots -= 1
      return
    }
    await withCheckedContinuation { prefetchWaiting.append($0) }
  }

  private func releasePrefetchSlot() {
    if let next = prefetchWaiting.first {
      prefetchWaiting.removeFirst()
      next.resume()
    } else {
      prefetchSlots += 1
    }
  }

  public func image(for url: URL, maxPixel: CGFloat) -> Task<PlatformImage?, Never> {
    let key = NovaImageLoader.cacheKey(url: url, maxPixel: maxPixel)
    if let existing = inFlight[key] { return existing }

    let task = Task<PlatformImage?, Never> { [session] in
      if let cached = NovaImageMemoryCache.shared.image(forKey: key) { return cached }
      guard let data = await NovaImageLoader.fetch(url, session: session) else { return nil }
      guard let decoded = NovaImageLoader.downsample(data, maxPixel: maxPixel) else { return nil }
      NovaImageMemoryCache.shared.insert(decoded, forKey: key)
      return decoded
    }
    inFlight[key] = task
    Task { [weak self] in
      _ = await task.value
      await self?.finish(key)
    }
    return task
  }

  private func finish(_ key: String) {
    inFlight[key] = nil
  }

  /// Artwork hosts are third parties the provider does not control, and a good
  /// number of them answer with an HTML error page rather than an image.
  ///
  /// `URLSession.data(from:)` calls that a success, so the old code fed the
  /// error page to the decoder, got nil, and showed a monogram — and because
  /// the session's policy is `.returnCacheDataElseLoad`, the error page was
  /// then served from cache on every later attempt. A transient rate-limit
  /// became a permanent letter. So: check the status, evict anything that is
  /// not a usable image, and give a transient failure one retry.
  private static func fetch(_ url: URL, session: URLSession) async -> Data? {
    let request = URLRequest(url: url)
    for attempt in 0..<2 {
      guard let (data, response) = try? await session.data(for: request) else {
        // A timeout or a dead host. Worth one retry, nothing more.
        if attempt == 0, await sleepBeforeRetry() { continue }
        return nil
      }
      let status = (response as? HTTPURLResponse)?.statusCode ?? 200
      if (200..<300).contains(status), !data.isEmpty { return data }

      // Never let a non-image answer sit in the disk cache.
      session.configuration.urlCache?.removeCachedResponse(for: request)
      let isTransient = status == 429 || (500..<600).contains(status)
      if attempt == 0, isTransient, await sleepBeforeRetry() { continue }
      return nil
    }
    return nil
  }

  /// Rate-limited hosts need a pause, not an immediate second hit.
  private static func sleepBeforeRetry() async -> Bool {
    (try? await Task.sleep(nanoseconds: 700_000_000)) != nil
  }

  /// Decodes straight to the size that will be drawn, never the source size.
  nonisolated static func downsample(_ data: Data, maxPixel: CGFloat) -> PlatformImage? {
    let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithData(data as CFData, sourceOptions) else { return nil }
    let options = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: max(maxPixel, 1),
    ] as [CFString: Any] as CFDictionary
    guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else { return nil }
    return UIImage(cgImage: thumbnail)
  }
}

/// Decoded-image cache. `NSCache` evicts under memory pressure on its own,
/// which matters on older Apple TV hardware where the Android app had to cap
/// its image cache too.
final class NovaImageMemoryCache: @unchecked Sendable {
  static let shared = NovaImageMemoryCache()

  private let cache = NSCache<NSString, PlatformImage>()

  private init() {
    // A section can hold well over a thousand visible-then-recycled cards.
    // Too small a cache and scrolling back re-decodes everything.
    cache.countLimit = 1_500
    cache.totalCostLimit = 192 * 1024 * 1024
  }

  func image(forKey key: String) -> PlatformImage? {
    cache.object(forKey: key as NSString)
  }

  func insert(_ image: PlatformImage, forKey key: String) {
    let cost = Int(image.size.width * image.size.height * image.scale * image.scale * 4)
    cache.setObject(image, forKey: key as NSString, cost: cost)
  }
}

/// Drop-in replacement for `AsyncImage` that goes through `NovaImageLoader`.
public struct NovaRemoteImage<Placeholder: View>: View {
  private let url: URL?
  private let maxPixel: CGFloat
  private let placeholder: Placeholder

  @State private var image: PlatformImage?
  @State private var didFail = false

  public init(url: URL?, maxPixel: CGFloat, @ViewBuilder placeholder: () -> Placeholder) {
    self.url = url
    self.maxPixel = maxPixel
    self.placeholder = placeholder()
    // Seed from the memory cache before the first draw. A lazy stack recycles
    // cards constantly, and without this every card scrolled back into view
    // showed a placeholder for a frame and then faded in again, which read as
    // the artwork "unloading".
    _image = State(initialValue: url.flatMap {
      NovaImageLoader.cachedImage(url: $0, maxPixel: maxPixel)
    })
  }

  public var body: some View {
    Group {
      if let image {
        Image(uiImage: image)
          .resizable()
          .scaledToFill()
          .transition(.opacity)
      } else {
        placeholder
      }
    }
    .task(id: url) {
      guard let url, image == nil, !didFail else { return }
      let loaded = await NovaImageLoader.shared.image(for: url, maxPixel: maxPixel).value
      guard !Task.isCancelled else { return }
      if let loaded {
        // Only animate a genuine download; a cache hit should just be there.
        if image == nil {
          withAnimation(.easeOut(duration: 0.18)) { image = loaded }
        } else {
          image = loaded
        }
      } else {
        didFail = true
      }
    }
  }
}

#else

/// macOS builds exist only so the packages compile for host tests; they never
/// render artwork.
public struct NovaRemoteImage<Placeholder: View>: View {
  private let placeholder: Placeholder

  public init(url: URL?, maxPixel: CGFloat, @ViewBuilder placeholder: () -> Placeholder) {
    self.placeholder = placeholder()
  }

  public var body: some View { placeholder }
}

#endif

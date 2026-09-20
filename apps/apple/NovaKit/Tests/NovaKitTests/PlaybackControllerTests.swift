import Foundation
import Testing
@testable import NovaKit

@MainActor
@Suite("Playback controller state")
struct PlaybackControllerTests {
  /// VLCKit does not guarantee a `.playing` event: on some provider streams the
  /// first thing that says the picture is up is the clock ticking. Without this
  /// the controller stayed in `.loading` and the player kept its spinner over
  /// playing video.
  @Test("a position while loading counts as playing")
  func positionLeavesLoading() {
    let controller = PlaybackController()
    controller.applyForTesting(.loading)
    #expect(controller.state == .loading)

    controller.applyForTesting(.position(4))
    #expect(controller.state == .playing)
  }

  /// VLC keeps discovering elementary streams after playback starts, so a late
  /// `buffering(true)` can arrive on top of a playing stream. The next clock
  /// tick has to clear it.
  @Test("a later position clears a stale buffering flag")
  func positionClearsBuffering() {
    let controller = PlaybackController()
    controller.applyForTesting(.playing)
    controller.applyForTesting(.buffering(true))
    #expect(controller.isBuffering)

    controller.applyForTesting(.position(9))
    #expect(!controller.isBuffering)
    #expect(controller.state == .playing)
  }

  /// A genuine stall before any frame arrives must still show the spinner —
  /// the fix above must not suppress the case it was added for.
  @Test("buffering before the first frame is still reported")
  func bufferingBeforeFirstFrame() {
    let controller = PlaybackController()
    controller.applyForTesting(.loading)
    controller.applyForTesting(.buffering(true))
    #expect(controller.isBuffering)
    #expect(controller.state == .loading)
  }
}

@MainActor
@Suite("Live variant fallback")
struct LiveVariantTests {
  private func request(_ url: String, isLive: Bool = true) -> PlaybackRequest {
    PlaybackRequest(url: URL(string: url)!, title: "t", isLive: isLive)
  }

  /// Measured on the live panel: 4 of 40 channels serve `.ts` but hang on
  /// `.m3u8`, and 3 do the reverse. Both directions must exist or those
  /// channels never start.
  @Test("each live variant can fall back to the other")
  func variantsAreReciprocal() {
    let ts = request("http://host/live/u/p/9.ts")
    let hls = ts.hlsFallback()
    #expect(hls?.url.absoluteString == "http://host/live/u/p/9.m3u8")
    #expect(hls?.transportStreamFallback()?.url == ts.url)
  }

  /// A hang is not an error, so the deadline is the only thing that reaches the
  /// fallback. It has to be short enough to not read as "broken" and long
  /// enough to clear VLC's 2 s live cache.
  @Test("the live open deadline is bounded")
  func deadlineIsBounded() {
    #expect(PlaybackController.liveOpenDeadline >= .seconds(4))
    #expect(PlaybackController.liveOpenDeadline <= .seconds(10))
  }

  /// VOD has no second variant, so nothing may cut its open short — a big movie
  /// on a slow provider legitimately takes longer than the live deadline.
  @Test("VOD has no variant to fall back to")
  func vodHasNoFallback() {
    let vod = request("http://host/movie/u/p/9.mkv", isLive: false)
    #expect(vod.hlsFallback() == nil)
    #expect(vod.transportStreamFallback() == nil)
    #expect(vod.preferredForAvailableEngines().url == vod.url)
  }
}

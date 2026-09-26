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
  private func request(
    _ url: String, isLive: Bool = true, title: String = "t"
  ) -> PlaybackRequest {
    PlaybackRequest(url: URL(string: url)!, title: title, isLive: isLive)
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

  /// Measured, not assumed: 4K H.264 over HLS renders on AVPlayer, 1080p HEVC
  /// over HLS is black, 4K HEVC over HLS is black, and the same 4K HEVC played
  /// as `.ts` through VLCKit renders. HEVC in MPEG-2 TS is not a combination
  /// Apple's HLS implementation supports, so the live `.ts` → `.m3u8` rewrite
  /// must not happen for a channel the provider has labelled HEVC or 4K.
  @Test("a channel labelled HEVC or 4K needs the transport-stream decoder")
  func hevcNeedsTransportStream() {
    #expect(request("http://h/live/7.ts", title: "AR| CINEMA HEVC").requiresTransportStreamDecoder)
    #expect(request("http://h/live/8.ts", title: "AR| SPORT 4K").requiresTransportStreamDecoder)
    #expect(request("http://h/live/8.ts", title: "AR| SPORT UHD").requiresTransportStreamDecoder)
    #expect(request("http://h/live/9.ts", title: "AR| CINEMA H.265").requiresTransportStreamDecoder)
  }

  /// Everything else prefers HLS, which is what makes Picture in Picture and
  /// AirPlay work on live at all — and VOD never enters this path.
  @Test("an ordinary channel does not, and neither does VOD")
  func ordinaryLivePrefersHLS() {
    #expect(!request("http://h/live/9.ts", title: "AR| NEWS HD").requiresTransportStreamDecoder)
    #expect(!request("http://h/live/9.ts", title: "AR| NEWS FHD").requiresTransportStreamDecoder)
    #expect(
      !request("http://h/movie/9.ts", isLive: false, title: "Dune 4K").requiresTransportStreamDecoder
    )
  }

  /// A build with no VLCKit has HLS or nothing, and nothing is worse — so the
  /// preference still applies there even for a channel that will struggle.
  @Test("with no VLC engine linked, HLS is still preferred")
  func withoutVLCStillPrefersHLS() {
    #expect(!PlaybackEngineFactory.isVLCAvailable)
    let hevc = request("http://h/live/7.ts", title: "AR| CINEMA HEVC")
    #expect(hevc.preferredForAvailableEngines().url.pathExtension == "m3u8")
  }

  /// Sound over a black screen is a different failure from a stream that never
  /// opens, and it needs its own, longer, patience: the stream *is* playing, so
  /// the only thing that distinguishes a dead decoder from a slow first frame
  /// is how long it has had.
  @Test("the video-output deadline is bounded, and longer than the open deadline")
  func videoOutputDeadlineIsBounded() {
    #expect(PlaybackController.videoOutputDeadline > PlaybackController.liveOpenDeadline)
    #expect(PlaybackController.videoOutputDeadline <= .seconds(15))
  }

  /// A `.notice` is not a failure: the stream keeps playing and the state must
  /// not move. It exists so the viewer is told the decoder changed under them.
  @Test("a notice is reported without disturbing playback")
  func noticeDoesNotChangeState() {
    let controller = PlaybackController()
    controller.applyForTesting(.playing)
    controller.applyForTesting(.notice("Switching to software decoding for this stream."))

    #expect(controller.state == .playing)
    #expect(controller.notice == "Switching to software decoding for this stream.")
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

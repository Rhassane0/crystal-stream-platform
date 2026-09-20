import Foundation
import Testing
@testable import NovaKit

/// Mirrors the five `optimizePersonalPlaylistRequest` cases in
/// `PersonalIptvClientTest.kt`, case for case, with the same inputs.
@Suite("Personal playlist request normalisation")
struct PersonalPlaylistRequestTests {

  @Test("normalizes copied Xtream fields without provider-specific rules")
  func normalizesXtreamFields() {
    let request = optimizePersonalPlaylistRequest(
      IptvPreviewRequest(
        type: "xtream",
        host: "  http://provider.example:80/ ",
        username: " customer ",
        password: " password-token\r\n"
      )
    )

    #expect(request.host == "http://provider.example:80")
    #expect(request.username == "customer")
    #expect(request.password == "password-token")
  }

  @Test("promotes copied get.php M3U links to Xtream requests")
  func promotesGetPhpLinks() {
    let request = optimizePersonalPlaylistRequest(
      IptvPreviewRequest(
        type: "m3u",
        url: #"<http://provider.example:80/get.php?username=test-user\&amp;password=test-pass\&type=m3u\_plus\&output=ts>"#
      )
    )

    #expect(request.type == "xtream")
    #expect(request.host == "http://provider.example:80")
    #expect(request.username == "test-user")
    #expect(request.password == "test-pass")
    #expect(request.url == nil)
  }

  @Test("promotes RTL clipboard URLs containing invisible direction markers")
  func promotesRTLClipboardURLs() {
    // RLM / LRM marks land in the string when a URL is copied out of an Arabic
    // paragraph. Without the strip, parsing fails with no visible cause.
    let url = "\u{200f}http://provider.example:80/get.php?\u{200e}username=test-user"
      + "&\u{200f}password=test-pass&type=m3u_plus&output=mpegts\u{200e}"
    let request = optimizePersonalPlaylistRequest(IptvPreviewRequest(type: "m3u", url: url))

    #expect(request.type == "xtream")
    #expect(request.host == "http://provider.example:80")
    #expect(request.username == "test-user")
    #expect(request.password == "test-pass")
  }

  @Test("promotes M3U URLs copied as Markdown links")
  func promotesMarkdownLinks() {
    let request = optimizePersonalPlaylistRequest(
      IptvPreviewRequest(
        type: "m3u",
        url: #"[provider link](http://provider.example/get.php?username=test-user\&password=test-pass\&type=m3u\_plus\&output=ts)"#
      )
    )

    #expect(request.type == "xtream")
    #expect(request.host == "http://provider.example")
    #expect(request.username == "test-user")
    #expect(request.password == "test-pass")
  }

  @Test("keeps ordinary M3U links normalized")
  func keepsOrdinaryM3ULinks() {
    let request = optimizePersonalPlaylistRequest(
      IptvPreviewRequest(type: "m3u", url: #"<https://provider.example/list.m3u?token=one\&format=ts>"#)
    )

    #expect(request.type == "m3u")
    #expect(request.url == "https://provider.example/list.m3u?token=one&format=ts")
  }
}

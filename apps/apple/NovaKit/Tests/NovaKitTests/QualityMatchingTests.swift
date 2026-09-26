import Foundation
import Testing
@testable import NovaKit

/// `CatalogPresentation.quality(for:)` was four regex literals over an
/// `uppercased()` copy of the title, called once per card drawn. These pin the
/// byte scan that replaced it against the behaviour of the patterns it stands
/// in for — `\b4K\b|\bUHD\b`, `\bFHD\b|\b1080P?\b`, `\bHEVC\b|\bH\.?265\b`,
/// `\bSD\b|\b(480|576)P?\b` — including the near misses, which are the part a
/// plain `contains` would get wrong.
@Suite("Quality badge matching")
struct QualityMatchingTests {

  @Test("the badge each pattern is meant to produce")
  func matchesEachPattern() {
    #expect(CatalogPresentation.quality(for: "AR| MOVIE 4K") == .uhd)
    #expect(CatalogPresentation.quality(for: "AR| MOVIE UHD") == .uhd)
    #expect(CatalogPresentation.quality(for: "FR| CHAINE FHD") == .fhd)
    #expect(CatalogPresentation.quality(for: "FR| CHAINE 1080") == .fhd)
    #expect(CatalogPresentation.quality(for: "FR| CHAINE 1080P") == .fhd)
    #expect(CatalogPresentation.quality(for: "US| CHANNEL HEVC") == .hevc)
    #expect(CatalogPresentation.quality(for: "US| CHANNEL H265") == .hevc)
    #expect(CatalogPresentation.quality(for: "US| CHANNEL H.265") == .hevc)
    #expect(CatalogPresentation.quality(for: "UK| CHANNEL SD") == .sd)
    #expect(CatalogPresentation.quality(for: "UK| CHANNEL 480") == .sd)
    #expect(CatalogPresentation.quality(for: "UK| CHANNEL 576P") == .sd)
    #expect(CatalogPresentation.quality(for: "UK| CHANNEL") == .hd)
  }

  @Test("case does not matter, and no uppercased copy is needed to prove it")
  func caseInsensitive() {
    #expect(CatalogPresentation.quality(for: "movie 4k") == .uhd)
    #expect(CatalogPresentation.quality(for: "movie uhd") == .uhd)
    #expect(CatalogPresentation.quality(for: "chaine 1080p") == .fhd)
    #expect(CatalogPresentation.quality(for: "channel h.265") == .hevc)
  }

  /// The whole reason the patterns carried `\b`. A substring test would call
  /// every one of these a match.
  @Test("word boundaries are respected, so a substring alone is not a match")
  func respectsWordBoundaries() {
    #expect(CatalogPresentation.quality(for: "M4K1 SOMETHING") == .hd)
    #expect(CatalogPresentation.quality(for: "X4K") == .hd)
    #expect(CatalogPresentation.quality(for: "4KIDS TV") == .hd)
    #expect(CatalogPresentation.quality(for: "MSD TV") == .hd)
    #expect(CatalogPresentation.quality(for: "SDTV") == .hd)
    #expect(CatalogPresentation.quality(for: "CHANNEL 10801") == .hd)
    // `\b1080P?\b`: the optional P may be followed by a boundary, nothing else.
    #expect(CatalogPresentation.quality(for: "CHANNEL 1080I") == .hd)
    #expect(CatalogPresentation.quality(for: "CHANNEL HEVCX") == .hd)
  }

  /// Arabic letters are word characters to `\b`, and the byte scan treats every
  /// non-ASCII scalar the same way.
  @Test("Arabic titles behave as they did under the regex")
  func arabic() {
    #expect(CatalogPresentation.quality(for: "قناة الرياضية 4K") == .uhd)
    #expect(CatalogPresentation.quality(for: "قناة الرياضية") == .hd)
    #expect(CatalogPresentation.quality(for: "بي ان سبورت SD") == .sd)
    // No boundary between the Arabic letter and the digits, so no match.
    #expect(CatalogPresentation.quality(for: "قناة4K") == .hd)
  }

  @Test("precedence is first pattern wins, as the if-chain always did")
  func precedence() {
    #expect(CatalogPresentation.quality(for: "MOVIE 4K HEVC") == .uhd)
    #expect(CatalogPresentation.quality(for: "MOVIE FHD H265") == .fhd)
  }

  @Test("an empty or punctuation-only title is HD, not a crash")
  func degenerate() {
    #expect(CatalogPresentation.quality(for: "") == .hd)
    #expect(CatalogPresentation.quality(for: "|") == .hd)
    #expect(CatalogPresentation.quality(for: "4") == .hd)
  }

  @Test("memoising package names does not change what they render as")
  func packageNameMemoIsTransparent() {
    let raw = "12 - AR ✪| BEIN SPORT ULTRA"
    let first = CatalogPresentation.packageDisplayName(raw)
    let second = CatalogPresentation.packageDisplayName(raw)
    #expect(first == second)
    #expect(first == "AR · BEIN SPORT ULTRA")
    #expect(CatalogPresentation.packageDisplayName("") == "Unnamed package")
  }
}

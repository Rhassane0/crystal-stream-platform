import Foundation

/// The presentation rules from `js/render.js`, ported as rules rather than
/// markup. These are the part of the port people get wrong.
public enum CatalogPresentation {

  // MARK: - Quality badge (`qualityFor`, render.js:26)

  public enum Quality: String, Sendable, CaseIterable {
    case uhd = "4K"
    case fhd = "FHD"
    case hevc = "HEVC"
    case sd = "SD"
    case hd = "HD"

    /// The 4K badge reads "4K/UHD" in the card corner.
    public var badgeText: String { self == .uhd ? "4K/UHD" : rawValue }
  }

  public static func quality(for title: String) -> Quality {
    let text = title.uppercased()
    if text.contains(/\b4K\b|\bUHD\b/) { return .uhd }
    if text.contains(/\bFHD\b|\b1080P?\b/) { return .fhd }
    if text.contains(/\bHEVC\b|\bH\.?265\b/) { return .hevc }
    if text.contains(/\bSD\b|\b(480|576)P?\b/) { return .sd }
    return .hd
  }

  // MARK: - Package names (`packageDisplayName`, render.js:600)

  /// Strips the provider's `"12 - "` prefix, decorative stars, and turns `|`
  /// separators into middots. Must be applied **everywhere** a package name is
  /// shown — chips, package list, browse headers, rail titles.
  public static func packageDisplayName(_ value: String, fallback: String = "Unnamed package") -> String {
    let original = value.trimmingCharacters(in: .whitespacesAndNewlines)
    var cleaned = original.replacing(/^\s*\d+\s*[-–—]\s*/, with: "")
    cleaned = cleaned.replacing(/[✪★☆◆◇]+/, with: " ")
    cleaned = cleaned.replacing(/\s*\|\s*/, with: " · ")
    cleaned = cleaned.replacing(/^[·\s]+|[·\s]+$/, with: "")
    cleaned = cleaned.replacing(/\s+/, with: " ")
    cleaned = cleaned.trimmingCharacters(in: .whitespacesAndNewlines)
    if !cleaned.isEmpty { return cleaned }
    return original.isEmpty ? fallback : original
  }

  /// The provider group a package belongs to — the first `|` segment, when it
  /// is short enough to read as a family name.
  public static func packageFamily(_ value: String) -> String? {
    let original = value.replacing(/^\s*\d+\s*[-–—]\s*/, with: "")
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let parts = original.split(separator: "|")
      .map { $0.replacing(/[✪★☆◆◇]/, with: "").trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }
    guard parts.count > 1, parts[0].count <= 20 else { return nil }
    return parts[0]
  }

  // MARK: - Keyword rails (render.js:330)

  // These were regexes built per call, because `Regex` is not `Sendable`. That
  // meant compiling a pattern once **per catalog item**, inside a view body —
  // the single biggest source of scrolling lag on a large provider.
  //
  // The patterns were plain alternations of literals with no anchors or word
  // boundaries, so substring matching is equivalent and far cheaper. The lists
  // are `let` constants of `String`, which is `Sendable`.
  static let sportsKeywords = [
    "sport", "bein", "ssc", "football", "soccer", "league", "liga", "uefa",
    "f1", "nba", "ufc", "wwe", "match", "رياض", "كرة", "دوري",
  ]

  static let kidsKeywords = [
    "kid", "cartoon", "anime", "animation", "disney", "nick", "junior",
    "baby", "toon", "أطفال", "اطفال", "كرتون", "انمي", "أنمي", "أنيميشن",
  ]

  /// Keyword matching runs over the title **and the raw category name** — not
  /// the prettified one, which would have lost the provider's own wording.
  ///
  /// Both haystacks are lowercased once by the caller; the Arabic keywords are
  /// unaffected by case folding.
  static func matches(_ keywords: [String], lowercasedTitle: String, lowercasedCategory: String) -> Bool {
    for keyword in keywords {
      if lowercasedTitle.contains(keyword) || lowercasedCategory.contains(keyword) {
        return true
      }
    }
    return false
  }

  // MARK: - Card shape

  /// One rail, one card shape: an all-live list uses the landscape channel card;
  /// anything mixed uses posters for every item, with live ones rendered as the
  /// "poster-live" variant. Never mix two card heights in one rail.
  public enum CardShape: Sendable, Equatable {
    case channel
    case poster
  }

  public static func cardShape(for items: [CatalogItem]) -> CardShape {
    guard !items.isEmpty else { return .poster }
    return items.allSatisfy { $0.kind == "live" } ? .channel : .poster
  }

  /// Stable per-id tint so grids without artwork still look varied
  /// (`tintFor`, TvDesign.kt:117 — the same hash the web app uses).
  public static func tintIndex(for id: String, buckets: Int = 6) -> Int {
    var hash: UInt32 = 0
    for scalar in id.unicodeScalars {
      hash = hash &* 31 &+ UInt32(truncatingIfNeeded: scalar.value)
    }
    return Int(hash % UInt32(buckets))
  }

  public static func monogram(for title: String) -> String {
    let clean = title.trimmingCharacters(in: .whitespacesAndNewlines)
    return clean.isEmpty ? "+" : String(clean.prefix(1)).uppercased()
  }
}

/// One home rail, as `renderHome` builds it.
public struct HomeRail: Identifiable, Sendable, Equatable {
  public let id: String
  public let arabicTitle: String
  public let englishTitle: String
  public let symbol: RailSymbol
  public let items: [CatalogItem]
  /// "Continue watching" has no See all — it is not a browsable category.
  public let showsSeeAll: Bool
  public let kind: String?
  /// Stored, not computed. A computed property here was re-scanning every item
  /// in the rail once per card drawn, which made each rail quadratic.
  public let cardShape: CatalogPresentation.CardShape

  public init(
    id: String, arabicTitle: String, englishTitle: String, symbol: RailSymbol,
    items: [CatalogItem], showsSeeAll: Bool = true, kind: String? = nil
  ) {
    self.id = id; self.arabicTitle = arabicTitle; self.englishTitle = englishTitle
    self.symbol = symbol; self.items = items; self.showsSeeAll = showsSeeAll; self.kind = kind
    self.cardShape = CatalogPresentation.cardShape(for: items)
  }

  public func title(arabic: Bool) -> String { arabic ? arabicTitle : englishTitle }
}

/// The web app uses emoji here. On Apple the equivalent is an SF Symbol, which
/// brings RTL mirroring, Dynamic Type and focus states for free.
public enum RailSymbol: Sendable, Equatable {
  case symbol(String)
  case badge(String)
}

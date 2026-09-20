import SwiftUI

/// The palette is the brand and does not change between platforms. Adapt layout
/// and interaction to Apple idioms; never the colours.
///
/// Source of truth: `crystal_stream_mobile.css:16` for phone, `TvDesign.kt:66`
/// for the TV grounds, which are deeper because a TV is viewed in a dark room
/// at three metres.
public enum Nova {

  // MARK: - Grounds

  #if os(tvOS)
  public static let ink = Color(hex: 0x060A12)
  public static let inkDeep = Color(hex: 0x0B1220)
  public static let panel = Color(hex: 0x111A2E)
  public static let panel2 = Color(hex: 0x182338)
  public static let line = Color(hex: 0x243250)
  #else
  public static let ink = Color(hex: 0x0B1526)
  public static let inkDeep = Color(hex: 0x070E1B)
  public static let panel = Color(hex: 0x111D33)
  public static let panel2 = Color(hex: 0x172742)
  public static let line = Color(hex: 0x22334F)
  #endif

  public static let lineSoft = Color(red: 154/255, green: 170/255, blue: 200/255).opacity(0.14)

  // MARK: - Text

  public static let paper = Color(hex: 0xF5F7FB)
  public static let mist = Color(hex: 0x9AAAC8)
  public static let mist2 = Color(hex: 0x6F82A6)

  // MARK: - Accent

  public static let gold = Color(hex: 0xF2C14E)
  public static let goldHi = Color(hex: 0xFFD874)
  public static let goldDeep = Color(hex: 0xC99A2E)
  /// Text drawn *on* gold.
  public static let goldInk = Color(hex: 0x1B1300)
  public static let goldSoft = Color(hex: 0xF2C14E).opacity(0.14)
  public static let goldLine = Color(hex: 0xF2C14E).opacity(0.32)

  // MARK: - Status

  /// Reserved for the LIVE pill. Do not use it for generic errors.
  public static let alert = Color(hex: 0xE5484D)
  public static let good = Color(hex: 0x5FCB8E)
  public static let signal = Color(hex: 0x6FB1E6)
  /// Violet used only in the ground bloom, for the deep-space cast the phone
  /// design has behind its rails. Never used for text or controls.
  public static let horizon = Color(hex: 0x5B3FA8)

  // MARK: - Gradients

  public static let goldGradient = LinearGradient(
    colors: [goldHi, gold, goldDeep], startPoint: .topLeading, endPoint: .bottomTrailing
  )

  /// Stand-in artwork tints, stable per item so grids look varied rather than
  /// uniformly grey (`tintFor`, TvDesign.kt:117).
  static let artworkTints: [[Color]] = [
    [Color(hex: 0x1B3A60), Color(hex: 0x0B1526)],
    [Color(hex: 0x5C4321), Color(hex: 0x1C130A)],
    [Color(hex: 0x3C2450), Color(hex: 0x160F22)],
    [Color(hex: 0x1F4A3C), Color(hex: 0x0C1A16)],
    [Color(hex: 0x5A2233), Color(hex: 0x1C0D12)],
    [Color(hex: 0x2C3A52), Color(hex: 0x0E1420)],
  ]
}

/// Radii and spacing from the CSS tokens.
public enum NovaRadius {
  public static let sm: CGFloat = 10
  public static let md: CGFloat = 14
  public static let lg: CGFloat = 18
  public static let xl: CGFloat = 24
  public static let pill: CGFloat = 999
}

public enum NovaSpacing {
  public static let x1: CGFloat = 4
  public static let x2: CGFloat = 8
  public static let x3: CGFloat = 12
  public static let x4: CGFloat = 16
  public static let x5: CGFloat = 20
  public static let x6: CGFloat = 24
  public static let x7: CGFloat = 32
  public static let x8: CGFloat = 40

  #if os(tvOS)
  /// tvOS screens start after the collapsed sidebar (`TvDesign.kt:80`).
  public static let gutter: CGFloat = 48
  public static let headerHeight: CGFloat = 96
  #else
  public static let gutter: CGFloat = 18
  public static let headerHeight: CGFloat = 72
  #endif
}

public enum NovaCardSize {
  // `TvDesign.kt` sizes are in dp on a 960×540 dp canvas (1080p Android TV).
  // tvOS lays out in points on a 1920×1080 screen, so the TV values here are
  // the Compose ones doubled — same physical size on the same television.
  #if os(tvOS)
  public static let posterWidth: CGFloat = 212
  public static let posterHeight: CGFloat = 304
  public static let wideWidth: CGFloat = 344
  public static let wideHeight: CGFloat = 194
  public static let sidebarCollapsed: CGFloat = 136
  public static let sidebarExpanded: CGFloat = 424
  public static let contentStart: CGFloat = 184
  #else
  public static let posterWidth: CGFloat = 124
  /// Posters are 2:3; channel cards are 16:9. One shape per rail.
  public static let posterHeight: CGFloat = 186
  public static let wideWidth: CGFloat = 208
  public static let wideHeight: CGFloat = 117
  #endif
}

public extension Color {
  init(hex: UInt32, opacity: Double = 1) {
    self.init(
      .sRGB,
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255,
      opacity: opacity
    )
  }
}

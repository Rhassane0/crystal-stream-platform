import SwiftUI

/// One family: Cairo (OFL). The web app pulls it from Google Fonts; a native
/// app must bundle the TTFs, which live in `apps/apple/Fonts/` and are declared
/// in each target's `UIAppFonts`.
public enum NovaFont {
  public enum Weight: String {
    case regular = "Cairo-Regular"
    case medium = "Cairo-Medium"
    case semibold = "Cairo-SemiBold"
    case bold = "Cairo-Bold"
    case extraBold = "Cairo-ExtraBold"
    case black = "Cairo-Black"
  }

  /// On iOS every size is registered `relativeTo:` a text style so Dynamic Type
  /// keeps working. On tvOS sizes are fixed — there is no Dynamic Type there.
  public static func cairo(_ weight: Weight, size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
    #if os(tvOS)
    return .custom(weight.rawValue, fixedSize: size)
    #else
    return .custom(weight.rawValue, size: size, relativeTo: style)
    #endif
  }

  #if os(tvOS)
  public static let display = cairo(.black, size: 56, relativeTo: .largeTitle)
  public static let title = cairo(.bold, size: 38, relativeTo: .title)
  public static let sectionTitle = cairo(.bold, size: 30, relativeTo: .title2)
  public static let headline = cairo(.semibold, size: 26, relativeTo: .headline)
  public static let body = cairo(.regular, size: 24, relativeTo: .body)
  public static let cardTitle = cairo(.semibold, size: 22, relativeTo: .subheadline)
  public static let caption = cairo(.medium, size: 20, relativeTo: .caption)
  public static let badge = cairo(.bold, size: 17, relativeTo: .caption2)
  #else
  public static let display = cairo(.black, size: 30, relativeTo: .largeTitle)
  public static let title = cairo(.bold, size: 24, relativeTo: .title)
  public static let sectionTitle = cairo(.bold, size: 19, relativeTo: .title3)
  public static let headline = cairo(.semibold, size: 17, relativeTo: .headline)
  public static let body = cairo(.regular, size: 15, relativeTo: .body)
  public static let cardTitle = cairo(.semibold, size: 13, relativeTo: .subheadline)
  public static let caption = cairo(.medium, size: 12, relativeTo: .caption)
  public static let badge = cairo(.bold, size: 10, relativeTo: .caption2)
  #endif

  /// Registers the bundled faces. Info.plist `UIAppFonts` covers the app
  /// targets; this is the fallback for previews and for any bundle that carries
  /// the files without declaring them.
  public static func registerBundledFonts(in bundle: Bundle = .main) {
    for weight in [Weight.regular, .medium, .semibold, .bold, .extraBold, .black] {
      // The app targets ship the faces inside a `Fonts/` folder reference, so
      // look there first and fall back to the bundle root for previews.
      let url = bundle.url(forResource: weight.rawValue, withExtension: "ttf", subdirectory: "Fonts")
        ?? bundle.url(forResource: weight.rawValue, withExtension: "ttf")
      guard let url else { continue }
      CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }
  }
}

public extension View {
  func novaFont(_ font: Font) -> some View { self.font(font) }
}

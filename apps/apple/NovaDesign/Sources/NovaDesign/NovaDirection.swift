import SwiftUI

/// RTL helpers.
///
/// Arabic is the default and the direction is right-to-left. Two things do not
/// mirror by themselves and will be wrong unless handled explicitly:
///
/// 1. **Gradients.** A `LinearGradient` from `.leading` keeps its physical
///    direction under RTL. `TvDesign.kt` solves this with `startToEnd` /
///    `startFade`; these are the SwiftUI equivalents.
/// 2. **Card corner overlays.** See `NovaCardCorners`.
public enum NovaDirection {

  /// Colours ordered start → end, reversed under RTL so a full-width gradient
  /// still fades away from the start edge.
  public static func startToEnd(_ colors: [Color], layoutDirection: LayoutDirection) -> [Color] {
    layoutDirection == .rightToLeft ? colors.reversed() : colors
  }

  /// A horizontal gradient anchored to the *start* edge, whichever side that is.
  public static func startFade(
    _ colors: [Color], layoutDirection: LayoutDirection
  ) -> LinearGradient {
    LinearGradient(
      colors: startToEnd(colors, layoutDirection: layoutDirection),
      startPoint: layoutDirection == .rightToLeft ? .trailing : .leading,
      endPoint: layoutDirection == .rightToLeft ? .leading : .trailing
    )
  }
}

/// Card corner badges are **physical**, not logical: the quality badge is
/// top-left, the heart top-right, the LIVE pill bottom-left and the year
/// bottom-right — in Arabic and in English alike, matching the original +Nova
/// design and the Android build.
///
/// `.overlay(alignment: .topLeading)` flips under RTL, so this pins the overlay
/// container to left-to-right and lets the content inside inherit the real
/// direction again. Without this the corners are wrong by default.
public struct NovaCardCorners<TopLeft: View, TopRight: View, BottomLeft: View, BottomRight: View>: View {
  @Environment(\.layoutDirection) private var layoutDirection

  private let padding: CGFloat
  private let topLeft: TopLeft
  private let topRight: TopRight
  private let bottomLeft: BottomLeft
  private let bottomRight: BottomRight

  public init(
    padding: CGFloat = NovaSpacing.x2,
    @ViewBuilder topLeft: () -> TopLeft,
    @ViewBuilder topRight: () -> TopRight,
    @ViewBuilder bottomLeft: () -> BottomLeft,
    @ViewBuilder bottomRight: () -> BottomRight
  ) {
    self.padding = padding
    self.topLeft = topLeft()
    self.topRight = topRight()
    self.bottomLeft = bottomLeft()
    self.bottomRight = bottomRight()
  }

  public var body: some View {
    ZStack {
      corner(topLeft, alignment: .topLeading)
      corner(topRight, alignment: .topTrailing)
      corner(bottomLeft, alignment: .bottomLeading)
      corner(bottomRight, alignment: .bottomTrailing)
    }
    // Pin the frame to LTR so leading/trailing mean left/right physically...
    .environment(\.layoutDirection, .leftToRight)
    .padding(padding)
  }

  private func corner(_ content: some View, alignment: Alignment) -> some View {
    content
      // ...and restore the real direction for the badge content itself, so
      // Arabic text inside a badge still lays out right-to-left.
      .environment(\.layoutDirection, layoutDirection)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
  }
}

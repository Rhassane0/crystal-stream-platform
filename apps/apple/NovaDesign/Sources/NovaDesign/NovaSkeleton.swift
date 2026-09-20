import SwiftUI

/// Placeholder cards shown while a rail's first page is still arriving.
///
/// A spinner alone was the wrong affordance here: an empty rail had no height,
/// so the screen showed a small spinner floating in a tall blank gap and read as
/// broken. Skeletons hold exactly the space the real cards will take, so the
/// layout does not jump when they land and the wait looks like loading rather
/// than failure.
public struct NovaRailSkeleton: View {
  private let shape: NovaSkeletonShape
  private let count: Int

  public init(shape: NovaSkeletonShape, count: Int = 4) {
    self.shape = shape
    self.count = count
  }

  public var body: some View {
    HStack(alignment: .top, spacing: NovaSpacing.x3) {
      ForEach(0..<count, id: \.self) { index in
        VStack(alignment: .leading, spacing: NovaSpacing.x2) {
          RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
            .fill(Nova.panel2)
            .overlay(
              RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                .strokeBorder(Nova.lineSoft, lineWidth: 0.5)
            )
            .frame(width: shape.width, height: shape.height)
          RoundedRectangle(cornerRadius: 4, style: .continuous)
            .fill(Nova.panel2)
            .frame(width: shape.width * 0.7, height: 9)
        }
        .novaShimmer(delay: Double(index) * 0.12)
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
    .allowsHitTesting(false)
  }
}

public enum NovaSkeletonShape {
  case poster, channel

  var width: CGFloat {
    self == .poster ? NovaCardSize.posterWidth : NovaCardSize.wideWidth
  }

  var height: CGFloat {
    self == .poster ? NovaCardSize.posterHeight : NovaCardSize.wideHeight
  }
}

extension View {
  /// A slow opacity pulse. Deliberately not a moving gradient mask: that needs
  /// an offscreen pass per placeholder, and these appear a dozen at a time.
  func novaShimmer(delay: Double = 0) -> some View {
    modifier(NovaShimmer(delay: delay))
  }
}

private struct NovaShimmer: ViewModifier {
  let delay: Double
  @State private var isDim = false

  func body(content: Content) -> some View {
    content
      .opacity(isDim ? 0.6 : 1.0)
      .animation(
        .easeInOut(duration: 0.9).repeatForever(autoreverses: true).delay(delay),
        value: isDim
      )
      .onAppear { isDim = true }
  }
}

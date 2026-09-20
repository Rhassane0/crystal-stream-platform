import SwiftUI

/// Liquid Glass, tuned for a dark navy + gold brand.
///
/// The system material is designed to sit over arbitrary content and pick up
/// what is behind it. On a near-black ground that reads as almost nothing, so
/// every surface here pairs `.glassEffect` with a faint brand tint and a hair
/// line — the glass still does the refraction and the specular edge, the tint
/// keeps the panel legible against the navy.
public extension View {

  /// A raised panel: cards, sheets, inline chrome.
  func novaGlassPanel(
    cornerRadius: CGFloat = NovaRadius.lg,
    tint: Color? = nil,
    interactive: Bool = false
  ) -> some View {
    modifier(NovaGlassSurface(
      cornerRadius: cornerRadius,
      tint: tint ?? Nova.panel.opacity(0.55),
      fallbackFill: Nova.panel.opacity(0.82),
      border: Nova.lineSoft,
      borderWidth: 0.5,
      style: .regular,
      interactive: interactive
    ))
  }

  /// The floating header / nav treatment from the web design — a glass bar over
  /// a scrolling body rather than an opaque bar that pushes content down.
  func novaGlassBar(cornerRadius: CGFloat = NovaRadius.pill) -> some View {
    modifier(NovaGlassSurface(
      cornerRadius: cornerRadius,
      tint: Nova.inkDeep.opacity(0.6),
      fallbackFill: Nova.inkDeep.opacity(0.86),
      border: Nova.lineSoft,
      borderWidth: 0.5,
      style: .regular,
      interactive: false
    ))
  }

  /// Gold accent surfaces — the primary action. `.clear` lets the gold read as
  /// gold rather than as tinted grey.
  func novaGlassAccent(cornerRadius: CGFloat = NovaRadius.pill) -> some View {
    modifier(NovaGlassSurface(
      cornerRadius: cornerRadius,
      tint: Nova.gold.opacity(0.85),
      fallbackFill: Nova.gold.opacity(0.9),
      border: Nova.goldLine,
      borderWidth: 1,
      style: .clear,
      interactive: true
    ))
  }

  /// The app ground.
  ///
  /// A vertical fall from near-black at the top into the navy, with three wide,
  /// low-opacity blooms over it — gold at the top, violet through the middle,
  /// signal blue at the foot. Built only from gradients, with no blur and no
  /// offscreen pass, because this sits behind every scrolling screen in the app
  /// and cannot cost anything per frame.
  func novaGround() -> some View {
    background {
      ZStack {
        LinearGradient(
          colors: [Nova.inkDeep, Nova.ink, Nova.inkDeep],
          startPoint: .top, endPoint: .bottom
        )
        RadialGradient(
          colors: [Nova.gold.opacity(0.12), .clear],
          center: .init(x: 0.85, y: -0.05), startRadius: 0, endRadius: 560
        )
        RadialGradient(
          colors: [Nova.horizon.opacity(0.20), .clear],
          center: .init(x: 0.12, y: 0.32), startRadius: 0, endRadius: 620
        )
        RadialGradient(
          colors: [Nova.signal.opacity(0.10), .clear],
          center: .init(x: 0.70, y: 1.02), startRadius: 0, endRadius: 520
        )
        // The grid. A `Shape` rather than a Canvas or an animated pattern, so it
        // rasterises once per size and costs nothing while scrolling. Masked to
        // fade out top and bottom so it reads as depth, not as graph paper.
        NovaGridPattern(spacing: 44)
          .stroke(Nova.signal.opacity(0.10), lineWidth: 0.5)
          .mask(
            LinearGradient(
              colors: [.clear, .black.opacity(0.9), .black.opacity(0.35), .clear],
              startPoint: .top, endPoint: .bottom
            )
          )
      }
      .ignoresSafeArea()
    }
  }
}

/// One surface, two implementations.
///
/// On iOS/tvOS 26 this is real Liquid Glass: the system material refracts what
/// is behind it and draws its own specular edge. Below 26 that API does not
/// exist, so the same surface falls back to a blurred material with the same
/// brand tint and hairline. The layout, the radius and the colour are identical
/// either way — only the depth treatment differs — so a screenshot from an
/// iPhone on iOS 17 and one on iOS 26 line up pixel for pixel apart from the
/// material itself.
struct NovaGlassSurface: ViewModifier {
  enum Style { case regular, clear }

  let cornerRadius: CGFloat
  let tint: Color
  /// Used below iOS 26, where a tint alone would disappear on the navy ground.
  let fallbackFill: Color
  let border: Color
  let borderWidth: CGFloat
  let style: Style
  let interactive: Bool

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)

    if #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) {
      var glass = (style == .clear ? Glass.clear : Glass.regular).tint(tint)
      if interactive { glass = glass.interactive() }
      return AnyView(
        content
          .glassEffect(glass, in: shape)
          .overlay(shape.strokeBorder(border, lineWidth: borderWidth))
      )
    } else {
      return AnyView(
        content
          .background(.ultraThinMaterial, in: shape)
          .background(fallbackFill, in: shape)
          .overlay(shape.strokeBorder(border, lineWidth: borderWidth))
      )
    }
  }
}

public extension View {
  /// Fades a hero out at the bottom so it dissolves into whatever ground is
  /// behind it.
  ///
  /// Previously heroes painted a gradient *to* `Nova.ink` over themselves,
  /// which only matches where the ground is flat ink — everywhere the violet
  /// bloom showed, the hero ended on a visible horizontal seam. Masking to
  /// transparent lets the real background through, so there is no edge to see.
  func novaHeroFade(start: Double = 0.55) -> some View {
    mask(
      LinearGradient(
        stops: [
          .init(color: .black, location: 0),
          .init(color: .black, location: start),
          .init(color: .black.opacity(0.55), location: (start + 1) / 2),
          .init(color: .clear, location: 1),
        ],
        startPoint: .top,
        endPoint: .bottom
      )
    )
  }

  /// A gold edge that catches the light on one side and fades out, with a soft
  /// bloom behind it. The gradient is built start-to-end so it stays on the
  /// reading side in Arabic as well as English.
  func novaCinematicEdge(
    cornerRadius: CGFloat = NovaRadius.xl,
    intensity: Double = 1
  ) -> some View {
    modifier(NovaCinematicEdge(cornerRadius: cornerRadius, intensity: intensity))
  }
}

struct NovaCinematicEdge: ViewModifier {
  @Environment(\.layoutDirection) private var layoutDirection

  let cornerRadius: CGFloat
  let intensity: Double

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
    return content
      .overlay {
        shape.strokeBorder(
          LinearGradient(
            colors: NovaDirection.startToEnd(
              [
                Nova.goldHi.opacity(0.85 * intensity),
                Nova.gold.opacity(0.35 * intensity),
                Nova.goldDeep.opacity(0.08 * intensity),
              ],
              layoutDirection: layoutDirection
            ),
            startPoint: .topLeading,
            endPoint: .bottomTrailing
          ),
          lineWidth: 1
        )
      }
      .shadow(color: Nova.gold.opacity(0.18 * intensity), radius: 18, y: 6)
  }
}

/// Gold pill button — the primary action across both apps.
public struct NovaProminentButtonStyle: ButtonStyle {
  public init() {}

  public func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(NovaFont.headline)
      .foregroundStyle(Nova.goldInk)
      .padding(.horizontal, NovaSpacing.x5)
      .padding(.vertical, NovaSpacing.x3)
      .background(Nova.goldGradient, in: Capsule())
      .overlay(Capsule().strokeBorder(Nova.goldHi.opacity(0.6), lineWidth: 0.5))
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .animation(.spring(response: 0.3, dampingFraction: 0.7), value: configuration.isPressed)
  }
}

/// Secondary action: glass, not gold.
public struct NovaGlassButtonStyle: ButtonStyle {
  public init() {}

  public func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(NovaFont.headline)
      .foregroundStyle(Nova.paper)
      .padding(.horizontal, NovaSpacing.x5)
      .padding(.vertical, NovaSpacing.x3)
      .novaGlassPanel(cornerRadius: NovaRadius.pill, interactive: true)
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .animation(.spring(response: 0.3, dampingFraction: 0.7), value: configuration.isPressed)
  }
}

public extension ButtonStyle where Self == NovaProminentButtonStyle {
  static var novaProminent: NovaProminentButtonStyle { NovaProminentButtonStyle() }
}

public extension ButtonStyle where Self == NovaGlassButtonStyle {
  static var novaGlass: NovaGlassButtonStyle { NovaGlassButtonStyle() }
}


/// The background grid: evenly spaced verticals and horizontals.
public struct NovaGridPattern: Shape {
  public let spacing: CGFloat

  public init(spacing: CGFloat = 44) {
    self.spacing = spacing
  }

  public func path(in rect: CGRect) -> Path {
    var path = Path()
    guard spacing > 0 else { return path }

    var x = rect.minX
    while x <= rect.maxX {
      path.move(to: CGPoint(x: x, y: rect.minY))
      path.addLine(to: CGPoint(x: x, y: rect.maxY))
      x += spacing
    }
    var y = rect.minY
    while y <= rect.maxY {
      path.move(to: CGPoint(x: rect.minX, y: y))
      path.addLine(to: CGPoint(x: rect.maxX, y: y))
      y += spacing
    }
    return path
  }
}

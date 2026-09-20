import NovaDesign
import NovaKit
import SwiftUI

/// The full-bleed section hero, matching the Android design: artwork that runs
/// to the very top of the screen with the header floating over it, rather than
/// a banner that starts below an opaque navigation bar.
///
/// `crystal_stream_mobile.css` puts it plainly — the header is
/// `position: absolute` over the body, sections **with** a hero start at 0, and
/// sections without one use `.section-plain` for their top padding.
struct SectionHero: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.layoutDirection) private var layoutDirection

  let kind: String
  let title: String
  let itemCount: Int?

  private var imageName: String {
    switch kind {
    case "live": "hero-live"
    case "series": "hero-series"
    default: "hero-movies"
    }
  }

  private var symbolName: String {
    switch kind {
    case "live": "dot.radiowaves.left.and.right"
    case "series": "rectangle.stack"
    default: "film"
    }
  }

  var body: some View {
    ZStack(alignment: .bottomLeading) {
      Image(imageName)
        .resizable()
        .scaledToFill()
        // Gradients do not mirror under RTL; anchor this one to the start edge.
        .overlay(
          NovaDirection.startFade(
            [Nova.ink.opacity(0.9), .clear], layoutDirection: layoutDirection
          )
        )
        .novaHeroFade()

      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        HStack(spacing: NovaSpacing.x2) {
          Image(systemName: symbolName)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(Nova.gold)
          Text(title)
            .font(NovaFont.display)
            .foregroundStyle(Nova.paper)
        }
        if let itemCount, itemCount > 0 {
          Text(model.strings("\(itemCount) حزمة", "\(itemCount) packages"))
            .font(NovaFont.caption)
            .foregroundStyle(Nova.mist)
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
      .padding(.bottom, NovaSpacing.x5)
    }
    .frame(height: 300)
    .clipped()
  }
}

/// The floating header over a hero.
///
/// Deliberately small. The first version was a full-width glass bar with its own
/// padding, which ate roughly 90 pt at the top of every screen and sat on top of
/// the content behind it. This is a compact row — a wordmark and circular action
/// buttons, the shape the Android header uses — so the artwork underneath stays
/// visible.
struct NovaFloatingHeader<Trailing: View>: View {
  private let trailing: Trailing

  /// Height of the control row, for callers that need to inset content below it.
  static var height: CGFloat { 36 }

  init(@ViewBuilder trailing: () -> Trailing = { EmptyView() }) {
    self.trailing = trailing()
  }

  var body: some View {
    HStack(spacing: NovaSpacing.x2) {
      NovaWordmark(size: 17)
        .fixedSize()
        .padding(.horizontal, NovaSpacing.x3)
        .frame(height: Self.height)
        .novaGlassBar()

      Spacer(minLength: 0)
      trailing
    }
    .padding(.horizontal, NovaSpacing.gutter)
    .padding(.top, NovaSpacing.x1)
  }
}

/// A circular glass action button, as used in the Android header.
struct NovaHeaderButton: View {
  let symbol: String
  let action: () -> Void
  var isProminent = false

  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(isProminent ? Nova.goldInk : Nova.paper)
        .frame(width: NovaFloatingHeader<EmptyView>.height,
               height: NovaFloatingHeader<EmptyView>.height)
        .background {
          if isProminent { Circle().fill(Nova.goldGradient) }
        }
    }
    .buttonStyle(.plain)
    .modifier(NovaHeaderButtonBackground(isProminent: isProminent))
  }
}

private struct NovaHeaderButtonBackground: ViewModifier {
  let isProminent: Bool

  func body(content: Content) -> some View {
    if isProminent { content } else { content.novaGlassBar(cornerRadius: NovaRadius.pill) }
  }
}

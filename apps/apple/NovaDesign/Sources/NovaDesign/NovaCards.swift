import NovaKit
import SwiftUI

/// Poster card — 2:3, used for movies, series and for live items inside a mixed
/// rail (the "poster-live" variant). Never mixed with the channel card in the
/// same rail.
public struct NovaPosterCard: View {
  private let item: CatalogItem
  private let isFavorite: Bool
  private let progress: Double?
  /// In a rail a card has a fixed width; in a grid it fills its column.
  private let fillsWidth: Bool
  private let onTap: () -> Void
  private let onToggleFavorite: () -> Void

  @Environment(\.isFocused) private var isFocused

  public init(
    item: CatalogItem,
    isFavorite: Bool,
    progress: Double? = nil,
    fillsWidth: Bool = false,
    onTap: @escaping () -> Void,
    onToggleFavorite: @escaping () -> Void
  ) {
    self.item = item
    self.isFavorite = isFavorite
    self.progress = progress
    self.fillsWidth = fillsWidth
    self.onTap = onTap
    self.onToggleFavorite = onToggleFavorite
  }

  public var body: some View {
    Button(action: onTap) {
      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        NovaArtwork(
          url: item.logoUrl, title: item.title, identifier: item.id,
          cornerRadius: NovaRadius.md,
          maxPixel: NovaCardSize.posterWidth * 3
        )
        .aspectRatio(2.0 / 3.0, contentMode: .fit)
        .overlay { corners }
        .overlay(alignment: .bottom) { resumeBar }

        Text(item.title)
          .font(NovaFont.cardTitle)
          .foregroundStyle(Nova.paper)
          .lineLimit(2)
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      .frame(width: fillsWidth ? nil : NovaCardSize.posterWidth)
      .frame(maxWidth: fillsWidth ? .infinity : nil)
    }
    .buttonStyle(NovaCardButtonStyle())
    .accessibilityLabel(item.title)
  }

  private var corners: some View {
    NovaCardCorners {
      NovaQualityBadge(quality: CatalogPresentation.quality(for: item.title))
    } topRight: {
      NovaFavoriteBadge(isFavorite: isFavorite, action: onToggleFavorite)
    } bottomLeft: {
      if item.kind == "live" { NovaLivePill() }
    } bottomRight: {
      if let year = item.year, !year.isEmpty {
        Text(year)
          .font(NovaFont.badge)
          .foregroundStyle(Nova.mist)
          .padding(.horizontal, 5)
          .padding(.vertical, 2)
          .background(Nova.inkDeep.opacity(0.6), in: RoundedRectangle(cornerRadius: 5))
      }
    }
  }

  @ViewBuilder
  private var resumeBar: some View {
    if let progress, progress > 0 {
      GeometryReader { geometry in
        ZStack(alignment: .leading) {
          Capsule().fill(Nova.inkDeep.opacity(0.7))
          Capsule().fill(Nova.goldGradient)
            .frame(width: geometry.size.width * progress)
        }
        // The resume bar tracks playback time, which runs left to right
        // regardless of the interface direction.
        .environment(\.layoutDirection, .leftToRight)
      }
      .frame(height: 3)
      .padding(.horizontal, 6)
      .padding(.bottom, 6)
    }
  }
}

/// Channel card — 16:9 landscape, used when a rail or grid is entirely live.
public struct NovaChannelCard: View {
  private let item: CatalogItem
  private let isFavorite: Bool
  private let subtitle: String?
  private let fillsWidth: Bool
  private let onTap: () -> Void
  private let onToggleFavorite: () -> Void

  public init(
    item: CatalogItem,
    isFavorite: Bool,
    subtitle: String? = nil,
    fillsWidth: Bool = false,
    onTap: @escaping () -> Void,
    onToggleFavorite: @escaping () -> Void
  ) {
    self.item = item
    self.isFavorite = isFavorite
    self.subtitle = subtitle
    self.fillsWidth = fillsWidth
    self.onTap = onTap
    self.onToggleFavorite = onToggleFavorite
  }

  public var body: some View {
    Button(action: onTap) {
      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        NovaArtwork(
          url: item.logoUrl, title: item.title, identifier: item.id,
          cornerRadius: NovaRadius.md,
          maxPixel: NovaCardSize.wideWidth * 3,
          fitsContent: true
        )
        .aspectRatio(16.0 / 9.0, contentMode: .fit)
        .overlay {
          NovaCardCorners {
            NovaQualityBadge(quality: CatalogPresentation.quality(for: item.title))
          } topRight: {
            NovaFavoriteBadge(isFavorite: isFavorite, action: onToggleFavorite)
          } bottomLeft: {
            NovaLivePill()
          } bottomRight: {
            EmptyView()
          }
        }

        VStack(alignment: .leading, spacing: 2) {
          Text(item.title)
            .font(NovaFont.cardTitle)
            .foregroundStyle(Nova.paper)
            .lineLimit(1)
          if let subtitle, !subtitle.isEmpty {
            Text(subtitle)
              .font(NovaFont.caption)
              .foregroundStyle(Nova.mist2)
              .lineLimit(1)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .frame(width: fillsWidth ? nil : NovaCardSize.wideWidth)
      .frame(maxWidth: fillsWidth ? .infinity : nil)
    }
    .buttonStyle(NovaCardButtonStyle())
    .accessibilityLabel(item.title)
  }
}

/// Press and focus behaviour for every card.
///
/// On tvOS the focused card lifts, scales and gains a gold border with a glow —
/// that focus language is the app's visual signature, so it matches
/// `TvDesign.kt` rather than the system default.
public struct NovaCardButtonStyle: ButtonStyle {
  @Environment(\.isFocused) private var isFocused

  public init() {}

  public func makeBody(configuration: Configuration) -> some View {
    #if os(tvOS)
    configuration.label
      .scaleEffect(isFocused ? 1.08 : 1)
      .overlay {
        RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
          .strokeBorder(Nova.gold, lineWidth: isFocused ? 3 : 0)
      }
      .shadow(color: Nova.gold.opacity(isFocused ? 0.45 : 0), radius: 22, y: 8)
      .animation(.spring(response: 0.28, dampingFraction: 0.72), value: isFocused)
    #else
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.96 : 1)
      .animation(.spring(response: 0.28, dampingFraction: 0.72), value: configuration.isPressed)
    #endif
  }
}

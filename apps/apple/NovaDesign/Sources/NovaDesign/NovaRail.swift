import NovaKit
import SwiftUI

/// One home rail: a header with an icon, a title and "See all", then a
/// horizontal track of cards that all share one shape.
public struct NovaRailView: View {
  private let rail: HomeRail
  private let isArabic: Bool
  private let isFavorite: (CatalogItem) -> Bool
  private let progress: (CatalogItem) -> Double?
  private let onSelect: (CatalogItem) -> Void
  private let onToggleFavorite: (CatalogItem) -> Void
  private let onSeeAll: (() -> Void)?

  public init(
    rail: HomeRail,
    isArabic: Bool,
    isFavorite: @escaping (CatalogItem) -> Bool,
    progress: @escaping (CatalogItem) -> Double? = { _ in nil },
    onSelect: @escaping (CatalogItem) -> Void,
    onToggleFavorite: @escaping (CatalogItem) -> Void,
    onSeeAll: (() -> Void)? = nil
  ) {
    self.rail = rail
    self.isArabic = isArabic
    self.isFavorite = isFavorite
    self.progress = progress
    self.onSelect = onSelect
    self.onToggleFavorite = onToggleFavorite
    self.onSeeAll = onSeeAll
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x3) {
      header
      track
    }
  }

  private var header: some View {
    HStack(spacing: NovaSpacing.x2) {
      symbol
      Text(rail.title(arabic: isArabic))
        .font(NovaFont.sectionTitle)
        .foregroundStyle(Nova.paper)

      Spacer(minLength: NovaSpacing.x3)

      if rail.showsSeeAll, let onSeeAll {
        Button(action: onSeeAll) {
          HStack(spacing: 4) {
            Text(isArabic ? "عرض الكل" : "See all")
              .font(NovaFont.caption)
            // A forward chevron must mirror; SF Symbols does this for free when
            // the name is the directional one rather than `.left` / `.right`.
            Image(systemName: "chevron.forward")
              .font(.system(size: 11, weight: .semibold))
          }
          .foregroundStyle(Nova.gold)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
  }

  @ViewBuilder
  private var symbol: some View {
    switch rail.symbol {
    case .symbol(let name):
      Image(systemName: name)
        .font(.system(size: 15, weight: .semibold))
        .foregroundStyle(Nova.gold)
    case .badge(let text):
      Text(text)
        .font(NovaFont.badge)
        .foregroundStyle(Nova.goldInk)
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(Nova.goldGradient, in: RoundedRectangle(cornerRadius: 5, style: .continuous))
    }
  }

  private var track: some View {
    ScrollView(.horizontal) {
      LazyHStack(alignment: .top, spacing: NovaSpacing.x3) {
        ForEach(rail.items) { item in
          card(for: item)
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
      .scrollTargetLayout()
    }
    .scrollIndicators(.hidden)
    .scrollClipDisabled()
  }

  @ViewBuilder
  private func card(for item: CatalogItem) -> some View {
    switch rail.cardShape {
    case .channel:
      NovaChannelCard(
        item: item,
        isFavorite: isFavorite(item),
        onTap: { onSelect(item) },
        onToggleFavorite: { onToggleFavorite(item) }
      )
    case .poster:
      NovaPosterCard(
        item: item,
        isFavorite: isFavorite(item),
        progress: progress(item),
        onTap: { onSelect(item) },
        onToggleFavorite: { onToggleFavorite(item) }
      )
    }
  }
}

/// Section header used outside Home (browse, search, packages).
public struct NovaSectionHeader: View {
  private let title: String
  private let subtitle: String?

  public init(title: String, subtitle: String? = nil) {
    self.title = title
    self.subtitle = subtitle
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title)
        .font(NovaFont.title)
        .foregroundStyle(Nova.paper)
      if let subtitle {
        Text(subtitle)
          .font(NovaFont.caption)
          .foregroundStyle(Nova.mist2)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Empty and error states, so no screen ever shows a blank rectangle.
public struct NovaStatusView: View {
  private let symbol: String
  private let title: String
  private let message: String?
  private let actionTitle: String?
  private let action: (() -> Void)?

  public init(
    symbol: String, title: String, message: String? = nil,
    actionTitle: String? = nil, action: (() -> Void)? = nil
  ) {
    self.symbol = symbol; self.title = title; self.message = message
    self.actionTitle = actionTitle; self.action = action
  }

  public var body: some View {
    VStack(spacing: NovaSpacing.x4) {
      Image(systemName: symbol)
        .font(.system(size: 34, weight: .light))
        .foregroundStyle(Nova.gold.opacity(0.8))
      VStack(spacing: NovaSpacing.x2) {
        Text(title)
          .font(NovaFont.headline)
          .foregroundStyle(Nova.paper)
        if let message {
          Text(message)
            .font(NovaFont.body)
            .foregroundStyle(Nova.mist2)
            .multilineTextAlignment(.center)
        }
      }
      if let actionTitle, let action {
        Button(actionTitle, action: action)
          .buttonStyle(.novaProminent)
      }
    }
    .padding(NovaSpacing.x7)
    .frame(maxWidth: .infinity)
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// TV Home: a hero that follows focus, then the same rails as the phone.
struct TVHomeView: View {
  @Environment(NovaAppModel.self) private var model
  let onOpen: (TVScreen) -> Void

  @State private var spotlight: CatalogItem?
  @FocusState private var focusedItem: String?

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: NovaSpacing.x7) {
        hero
        ForEach(model.store.homeRails()) { rail in
          TVRail(rail: rail, focusedItem: $focusedItem, onOpen: onOpen) { item in
            // The hero follows focus rather than rotating blindly, as
            // `TvHome.kt` does.
            spotlight = item
          }
        }
      }
      .padding(.vertical, NovaSpacing.x7)
      .padding(.trailing, NovaSpacing.gutter)
    }
    .scrollClipDisabled()
    // Home must hand focus to its content on entry. Without this the sidebar
    // keeps focus, stays expanded and covers the hero — the failure mode
    // called out in CLAUDE.md ("every screen must give something focus on
    // entry ... or the sidebar stays expanded over the header").
    //
    // `defaultFocus` alone is not enough: it resolves while the rails are still
    // empty, because the catalog arrives asynchronously. Move focus as soon as
    // there is a card to move it to, anchored by item id rather than index.
    .defaultFocus($focusedItem, firstItemKey, priority: .userInitiated)
    .task(id: firstItemKey) {
      guard focusedItem == nil, let firstItemKey else { return }
      // One runloop hop so the card exists in the focus system.
      try? await Task.sleep(for: .milliseconds(120))
      guard !Task.isCancelled else { return }
      focusedItem = firstItemKey
    }
  }

  /// The card focus lands on when the screen opens. Anchored by item id, never
  /// by index: after a rail reloads, an index would point at a different card.
  private var firstItemKey: String? {
    model.store.homeRails().first?.items.first?.mergeKey
  }

  @ViewBuilder
  private var hero: some View {
    let item = spotlight ?? model.store.heroPool().first
    if let item {
      TVHeroBanner(item: item)
        .id(item.mergeKey)
        .animation(.easeInOut(duration: 0.3), value: item.mergeKey)
    }
  }
}

struct TVHeroBanner: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.layoutDirection) private var layoutDirection

  let item: CatalogItem

  var body: some View {
    ZStack(alignment: .bottomLeading) {
      NovaArtwork(
        url: item.logoUrl, title: item.title, identifier: item.id,
        cornerRadius: NovaRadius.xl, maxPixel: 1920
      )
        .aspectRatio(21.0 / 9.0, contentMode: .fill)

      // Compose does not mirror brushes and neither does SwiftUI; the scrim has
      // to be anchored to the start edge explicitly.
      NovaDirection.startFade([Nova.ink, Nova.ink.opacity(0.2), .clear], layoutDirection: layoutDirection)

      VStack(alignment: .leading, spacing: NovaSpacing.x3) {
        HStack(spacing: NovaSpacing.x2) {
          NovaQualityBadge(quality: CatalogPresentation.quality(for: item.title))
          if item.kind == "live" { NovaLivePill(text: model.strings.liveBadge) }
        }
        Text(item.title)
          .font(NovaFont.display)
          .foregroundStyle(Nova.paper)
          .lineLimit(2)
        if let description = item.description, !description.isEmpty {
          Text(description)
            .font(NovaFont.caption)
            .foregroundStyle(Nova.mist)
            .lineLimit(3)
            .frame(maxWidth: 900, alignment: .leading)
        }
      }
      .padding(NovaSpacing.x7)
    }
    .frame(height: 460)
    .clipShape(RoundedRectangle(cornerRadius: NovaRadius.xl, style: .continuous))
    .padding(.leading, NovaSpacing.gutter)
  }
}

/// One rail. Each is its own focus section so Left/Right stays inside the row
/// and Up/Down crosses rows.
struct TVRail: View {
  @Environment(NovaAppModel.self) private var model

  let rail: HomeRail
  @FocusState.Binding var focusedItem: String?
  let onOpen: (TVScreen) -> Void
  let onFocus: (CatalogItem) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x3) {
      HStack(spacing: NovaSpacing.x3) {
        symbol
        Text(rail.title(arabic: model.isArabic))
          .font(NovaFont.sectionTitle)
          .foregroundStyle(Nova.paper)
      }
      .padding(.leading, NovaSpacing.gutter)

      ScrollView(.horizontal) {
        LazyHStack(alignment: .top, spacing: NovaSpacing.x4) {
          ForEach(rail.items) { item in
            card(for: item)
              // Re-anchor by item id, never by index: after a rail reloads, an
              // index-based anchor lands focus on an offscreen item.
              .focused($focusedItem, equals: item.mergeKey)
              .onChange(of: focusedItem) { _, newValue in
                if newValue == item.mergeKey { onFocus(item) }
              }
          }
        }
        .padding(.horizontal, NovaSpacing.gutter)
        .padding(.vertical, NovaSpacing.x4)
      }
      .scrollClipDisabled()
    }
    .focusSection()
  }

  @ViewBuilder
  private var symbol: some View {
    switch rail.symbol {
    case .symbol(let name):
      Image(systemName: name)
        .font(.system(size: 26, weight: .semibold))
        .foregroundStyle(Nova.gold)
    case .badge(let text):
      Text(text)
        .font(NovaFont.badge)
        .foregroundStyle(Nova.goldInk)
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(Nova.goldGradient, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
    }
  }

  @ViewBuilder
  private func card(for item: CatalogItem) -> some View {
    switch rail.cardShape {
    case .channel:
      NovaChannelCard(
        item: item,
        isFavorite: model.store.isFavorite(item),
        onTap: { open(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    case .poster:
      NovaPosterCard(
        item: item,
        isFavorite: model.store.isFavorite(item),
        progress: model.progressFraction(for: item),
        onTap: { open(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    }
  }

  private func open(_ item: CatalogItem) {
    if item.kind == "series" {
      onOpen(.seriesDetail(id: item.id, title: item.title))
    } else {
      model.play(item)
    }
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// Home: a full-bleed hero that rotates, then the generated rails.
struct HomeView: View {
  @Environment(NovaAppModel.self) private var model
  @State private var heroIndex = 0
  @State private var route: BrowseRoute?
  @State private var searchRoute: SearchRoute?

  private let heroTimer = Timer.publish(every: 7, on: .main, in: .common).autoconnect()

  var body: some View {
    let rails = model.store.homeRails()

    // The header sits in a ZStack that still respects the safe area, so it
    // lands just below the status bar while the hero bleeds underneath it.
    return ZStack(alignment: .top) {
      scrollBody(rails: rails)
      NovaFloatingHeader {
        // No scope: from Home, search means everything.
        NovaHeaderButton(symbol: "magnifyingglass") { searchRoute = SearchRoute(scope: nil) }
      }
    }
  }

  private func scrollBody(rails: [HomeRail]) -> some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: NovaSpacing.x6) {
        hero
        ForEach(rails) { rail in
          NovaRailView(
            rail: rail,
            isArabic: model.isArabic,
            isFavorite: { model.store.isFavorite($0) },
            progress: { model.progressFraction(for: $0) },
            onSelect: open,
            onToggleFavorite: { model.store.toggleFavorite($0) },
            onSeeAll: rail.kind.map { kind in
              { route = BrowseRoute(kind: kind, categoryId: nil, title: rail.title(arabic: model.isArabic)) }
            }
          )
        }
        if rails.isEmpty {
          NovaStatusView(
            symbol: "tray",
            title: model.strings.nothingHere,
            message: model.store.statusMessage
          )
          .padding(.top, NovaSpacing.x8)
        }
      }
      .padding(.bottom, NovaSpacing.x8 * 2)
    }
    .novaGround()
    // The hero runs to the very top of the screen, with the header floating
    // over it — the `position: absolute` header from the web design. The
    // navigation bar is hidden rather than made transparent, because an
    // inline title would still reserve its height.
    .ignoresSafeArea(edges: .top)
    .novaSoftTopEdge()
    .toolbar(.hidden, for: .navigationBar)
    .navigationDestination(item: $route) { route in
      BrowseView(route: route)
    }
    .navigationDestination(item: $searchRoute) { SearchView(scope: $0.scope) }
    .onReceive(heroTimer) { _ in
      let pool = model.store.heroPool()
      guard pool.count > 1 else { return }
      withAnimation(.easeInOut(duration: 0.5)) {
        heroIndex = (heroIndex + 1) % pool.count
      }
    }
  }

  @ViewBuilder
  private var hero: some View {
    let pool = model.store.heroPool()
    if !pool.isEmpty {
      let item = pool[min(heroIndex, pool.count - 1)]
      HeroBanner(item: item, dots: pool.count, index: min(heroIndex, pool.count - 1)) {
        open(item)
      }
      .id(item.mergeKey)
      .transition(.opacity)
    }
  }

  private func open(_ item: CatalogItem) {
    if item.kind == "series" {
      route = BrowseRoute(kind: "series", categoryId: nil, title: item.title, seriesId: item.id)
    } else {
      model.play(item)
    }
  }
}

/// The hero. The scrim must sit on the *start* edge in both directions, which
/// is what `NovaDirection.startFade` is for — gradients do not mirror by
/// themselves.
struct HeroBanner: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.layoutDirection) private var layoutDirection

  let item: CatalogItem
  let dots: Int
  let index: Int
  let onPlay: () -> Void

  var body: some View {
    ZStack(alignment: .bottomLeading) {
      NovaArtwork(
        url: item.logoUrl, title: item.title, identifier: item.id,
        cornerRadius: 0, maxPixel: 1200
      )
      // Extends the artwork's own colours into the safe area rather than
      // letting it end on a hard edge.
      .novaBackgroundExtension()
      .overlay(
        LinearGradient(
          colors: [Nova.ink.opacity(0.75), Nova.ink.opacity(0.15), .clear],
          startPoint: .bottom, endPoint: .top
        )
      )
      .overlay(
        NovaDirection.startFade(
          [Nova.ink.opacity(0.92), .clear], layoutDirection: layoutDirection
        )
      )
      .novaHeroFade(start: 0.6)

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
            .lineLimit(2)
        }
        HStack(spacing: NovaSpacing.x3) {
          Button(action: onPlay) {
            Label(model.strings.play, systemImage: "play.fill")
          }
          .buttonStyle(.novaProminent)

          Button {
            model.store.toggleFavorite(item)
          } label: {
            Image(systemName: model.store.isFavorite(item) ? "heart.fill" : "heart")
          }
          .buttonStyle(.novaGlass)
        }
        if dots > 1 {
          HStack(spacing: 5) {
            ForEach(0..<dots, id: \.self) { dot in
              Capsule()
                .fill(dot == index ? Nova.gold : Nova.mist2.opacity(0.5))
                .frame(width: dot == index ? 16 : 6, height: 4)
            }
          }
          .padding(.top, NovaSpacing.x1)
        }
      }
      .padding(NovaSpacing.gutter)
      .padding(.bottom, NovaSpacing.x5)
    }
    .frame(maxWidth: .infinity)
    .frame(height: 440)
    .clipped()
  }
}

/// Where a "See all" goes. Carrying the series id in the same route keeps the
/// navigation stack to one destination type.
struct BrowseRoute: Hashable, Identifiable {
  let kind: String
  let categoryId: String?
  let title: String
  var seriesId: String?

  var id: String { "\(kind)|\(categoryId ?? "")|\(seriesId ?? "")|\(title)" }
}

import NovaDesign
import NovaKit
import SwiftUI

/// Where every "See all" lands, and where a series detail opens. One
/// destination type keeps the navigation stack simple.
struct BrowseView: View {
  @Environment(NovaAppModel.self) private var model
  let route: BrowseRoute

  var body: some View {
    Group {
      if let seriesId = route.seriesId {
        SeriesDetailView(seriesId: seriesId, title: route.title)
      } else {
        grid
      }
    }
    .navigationTitle(route.title)
    .toolbarTitleDisplayMode(.inline)
  }

  private var grid: some View {
    ScrollView {
      CatalogGrid(
        items: model.store.items(kind: route.kind, categoryId: route.categoryId),
        state: model.store.pageState(kind: route.kind, categoryId: route.categoryId),
        onSelect: { item in model.play(item) },
        onLoadMore: { model.store.loadPage(kind: route.kind, categoryId: route.categoryId) }
      )
      .padding(.vertical, NovaSpacing.x4)
    }
    .novaGround()
    .novaSoftTopEdge()
    .task {
      model.store.loadPage(kind: route.kind, categoryId: route.categoryId)
    }
  }
}

/// Series detail.
///
/// The first version was a flat list of glass rows, which read as a settings
/// screen rather than a show. This gives the series a hero, a season selector
/// that looks like one, and episode rows with real artwork, a progress bar and
/// a duration — the things you actually choose an episode by.
struct SeriesDetailView: View {
  @Environment(NovaAppModel.self) private var model

  let seriesId: String
  let title: String

  @State private var season: Int?

  private var detail: SeriesDetail? { model.store.currentSeries }

  /// The series' own catalogue entry, which is where the hero and every episode
  /// thumbnail get their artwork.
  ///
  /// This used to scan `allItems`, and missed in two common cases: that list is
  /// deliberately capped per kind for Home's benefit, and it is built only from
  /// `catalog.items` and loaded `pages` — so a series opened from a search
  /// result, or from a package beyond the cap, resolved to nil and the whole
  /// page rendered with no covers at all. `itemsByKey` is every item the store
  /// has ever seen, including search results, and the lookup is O(1).
  private var artwork: CatalogItem? {
    model.store.item(kind: "series", id: seriesId)
  }

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: NovaSpacing.x5) {
        hero
        if let detail, !detail.episodes.isEmpty {
          seasonPicker(detail)
          episodeList(detail)
        } else if detail == nil {
          ProgressView().tint(Nova.gold)
            .frame(maxWidth: .infinity)
            .padding(.top, NovaSpacing.x8)
        } else {
          NovaStatusView(symbol: "rectangle.stack", title: model.strings.nothingHere)
            .padding(.top, NovaSpacing.x8)
        }
      }
      .padding(.bottom, NovaSpacing.x8)
    }
    .novaGround()
    .ignoresSafeArea(edges: .top)
    .task(id: seriesId) {
      await model.store.openSeries(id: seriesId)
      season = model.store.currentSeries?.seasons.first
    }
  }

  private var hero: some View {
    ZStack(alignment: .bottomLeading) {
      NovaArtwork(
        url: artwork?.logoUrl, title: title, identifier: seriesId,
        cornerRadius: 0, maxPixel: 1200
      )
      .frame(height: 300)
      .clipped()
      .overlay(
        LinearGradient(
          colors: [Nova.ink.opacity(0.75), Nova.ink.opacity(0.15), .clear],
          startPoint: .bottom, endPoint: .top
        )
      )
      // Same dissolve as every other hero, so the episode list reads as a
      // continuation rather than starting on a seam.
      .novaHeroFade(start: 0.6)

      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        Text(title)
          .font(NovaFont.title)
          .foregroundStyle(Nova.paper)
          .lineLimit(2)
        if let detail {
          Text(seasonSummary(detail))
            .font(NovaFont.caption)
            .foregroundStyle(Nova.mist)
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
      .padding(.bottom, NovaSpacing.x4)
    }
    .frame(height: 300)
    .clipped()
  }

  private func seasonSummary(_ detail: SeriesDetail) -> String {
    let seasons = detail.seasons.count
    let episodes = detail.episodes.count
    return model.strings(
      "\(seasons) موسم · \(episodes) حلقة",
      "\(seasons) season\(seasons == 1 ? "" : "s") · \(episodes) episode\(episodes == 1 ? "" : "s")"
    )
  }

  private func seasonPicker(_ detail: SeriesDetail) -> some View {
    ScrollView(.horizontal) {
      HStack(spacing: NovaSpacing.x2) {
        ForEach(detail.seasons, id: \.self) { value in
          let isSelected = (season ?? detail.seasons.first) == value
          Button {
            withAnimation(.easeInOut(duration: 0.2)) { season = value }
          } label: {
            VStack(spacing: 1) {
              Text(model.strings("الموسم", "Season"))
                .font(NovaFont.badge)
                .foregroundStyle(isSelected ? Nova.goldInk.opacity(0.7) : Nova.mist2)
              Text("\(value)")
                .font(NovaFont.headline)
                .foregroundStyle(isSelected ? Nova.goldInk : Nova.paper)
            }
            .frame(minWidth: 62)
            .padding(.vertical, NovaSpacing.x2)
            .padding(.horizontal, NovaSpacing.x3)
            .background {
              if isSelected {
                RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                  .fill(Nova.goldGradient)
              } else {
                RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                  .fill(Nova.panel.opacity(0.7))
                  .overlay(
                    RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                      .strokeBorder(Nova.lineSoft, lineWidth: 0.5)
                  )
              }
            }
          }
          .buttonStyle(.plain)
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
    }
    .scrollIndicators(.hidden)
  }

  private func episodeList(_ detail: SeriesDetail) -> some View {
    let current = season ?? detail.seasons.first ?? 0
    let episodes = detail.episodes(inSeason: current)

    return LazyVStack(spacing: NovaSpacing.x3) {
      ForEach(episodes) { episode in
        EpisodeRow(
          episode: episode,
          seriesArtwork: artwork?.logoUrl,
          progress: progress(for: episode),
          onPlay: { model.play(episode: episode, seriesTitle: title) }
        )
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
  }

  private func progress(for episode: CatalogEpisode) -> Double? {
    guard let stored = model.library.playbackProgress[episode.id], stored.isResumable else { return nil }
    return stored.fraction
  }
}

/// One episode: a 16:9 still with a play affordance, the number and title, a
/// short synopsis, duration, and a resume bar when there is one.
struct EpisodeRow: View {
  @Environment(NovaAppModel.self) private var model

  let episode: CatalogEpisode
  let seriesArtwork: String?
  let progress: Double?
  let onPlay: () -> Void

  var body: some View {
    Button(action: onPlay) {
      HStack(alignment: .top, spacing: NovaSpacing.x3) {
        thumbnail
        VStack(alignment: .leading, spacing: 4) {
          Text(model.strings("الحلقة \(episode.episode)", "Episode \(episode.episode)"))
            .font(NovaFont.badge)
            .foregroundStyle(Nova.gold)
          Text(episode.title)
            .font(NovaFont.headline)
            .foregroundStyle(Nova.paper)
            .lineLimit(2)
            .multilineTextAlignment(.leading)
          if let description = episode.description, !description.isEmpty {
            Text(description)
              .font(NovaFont.caption)
              .foregroundStyle(Nova.mist2)
              .lineLimit(2)
              .multilineTextAlignment(.leading)
          }
          if let seconds = episode.durationSeconds, seconds > 0 {
            Label(
              Duration.seconds(seconds).formatted(.time(pattern: .hourMinute)),
              systemImage: "clock"
            )
            .font(NovaFont.badge)
            .foregroundStyle(Nova.mist2)
          }
        }
        Spacer(minLength: 0)
      }
      .padding(NovaSpacing.x3)
      .novaGlassPanel(cornerRadius: NovaRadius.lg)
    }
    .buttonStyle(.plain)
  }

  private var thumbnail: some View {
    NovaArtwork(
      url: seriesArtwork,
      title: episode.title,
      identifier: episode.id,
      cornerRadius: NovaRadius.sm,
      maxPixel: 400
    )
    .frame(width: 132, height: 76)
    .overlay {
      ZStack {
        Color.black.opacity(0.25)
        Image(systemName: "play.fill")
          .font(.system(size: 15, weight: .bold))
          .foregroundStyle(Nova.goldInk)
          .frame(width: 30, height: 30)
          .background(Nova.goldGradient, in: Circle())
      }
      .clipShape(RoundedRectangle(cornerRadius: NovaRadius.sm, style: .continuous))
    }
    .overlay(alignment: .bottom) {
      if let progress, progress > 0 {
        GeometryReader { geometry in
          ZStack(alignment: .leading) {
            Capsule().fill(Nova.inkDeep.opacity(0.8))
            Capsule().fill(Nova.goldGradient)
              .frame(width: geometry.size.width * progress)
          }
          // Playback time runs left to right in both languages.
          .environment(\.layoutDirection, .leftToRight)
        }
        .frame(height: 3)
        .padding(.horizontal, 5)
        .padding(.bottom, 5)
      }
    }
  }
}

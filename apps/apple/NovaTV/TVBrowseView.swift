import NovaDesign
import NovaKit
import SwiftUI

/// A package wall when no category is chosen, and a content grid once one is.
struct TVBrowseView: View {
  @Environment(NovaAppModel.self) private var model

  let kind: String
  let categoryId: String?
  let title: String
  let onOpen: (TVScreen) -> Void

  @FocusState private var focusedKey: String?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: NovaSpacing.x5) {
        NovaSectionHeader(title: title)
          .padding(.leading, NovaSpacing.gutter)

        if categoryId == nil, !model.store.categories(kind: kind).isEmpty {
          packageWall
        } else {
          contentGrid
        }
      }
      .padding(.vertical, NovaSpacing.x7)
      .padding(.trailing, NovaSpacing.gutter)
    }
    .scrollClipDisabled()
    .task(id: categoryId) {
      model.store.loadPage(kind: kind, categoryId: categoryId)
    }
  }

  private var packageWall: some View {
    LazyVGrid(
      columns: [GridItem(.adaptive(minimum: 320, maximum: 420), spacing: NovaSpacing.x4)],
      alignment: .leading,
      spacing: NovaSpacing.x4
    ) {
      ForEach(model.store.categories(kind: kind)) { category in
        Button {
          onOpen(.package(
            kind: kind,
            categoryId: category.id,
            title: CatalogPresentation.packageDisplayName(category.name)
          ))
        } label: {
          VStack(alignment: .leading, spacing: NovaSpacing.x2) {
            Text(CatalogPresentation.packageDisplayName(category.name))
              .font(NovaFont.headline)
              .foregroundStyle(Nova.paper)
              .lineLimit(2)
              .multilineTextAlignment(.leading)
            HStack(spacing: NovaSpacing.x2) {
              if let family = CatalogPresentation.packageFamily(category.name) {
                Text(family)
                  .font(NovaFont.caption)
                  .foregroundStyle(Nova.mist2)
              }
              Spacer(minLength: 0)
              if let count = category.itemCount {
                Text("\(count)")
                  .font(NovaFont.caption)
                  .foregroundStyle(Nova.gold)
              }
            }
          }
          .padding(NovaSpacing.x5)
          .frame(maxWidth: .infinity, minHeight: 150, alignment: .leading)
          .novaGlassPanel(cornerRadius: NovaRadius.lg)
        }
        .buttonStyle(NovaCardButtonStyle())
        .focused($focusedKey, equals: category.id)
      }
    }
    .padding(.leading, NovaSpacing.gutter)
    .focusSection()
  }

  private var contentGrid: some View {
    let items = model.store.items(kind: kind, categoryId: categoryId)
    let state = model.store.pageState(kind: kind, categoryId: categoryId)
    let shape = CatalogPresentation.cardShape(for: items)
    let width = shape == .channel ? NovaCardSize.wideWidth : NovaCardSize.posterWidth

    return Group {
      if items.isEmpty, state.state == .loading {
        ProgressView().tint(Nova.gold).frame(maxWidth: .infinity).padding(.top, NovaSpacing.x8)
      } else if items.isEmpty {
        // Something must take focus on entry or the sidebar stays expanded.
        NovaStatusView(
          symbol: "tray",
          title: model.strings.nothingHere,
          actionTitle: model.strings.retry,
          action: { model.store.loadPage(kind: kind, categoryId: categoryId) }
        )
      } else {
        LazyVGrid(
          columns: [GridItem(.adaptive(minimum: width, maximum: width * 1.2), spacing: NovaSpacing.x4)],
          alignment: .leading,
          spacing: NovaSpacing.x5
        ) {
          ForEach(items) { item in
            card(for: item, shape: shape)
              .focused($focusedKey, equals: item.mergeKey)
              .onAppear {
                if item.mergeKey == items.last?.mergeKey, state.hasMore {
                  model.store.loadPage(kind: kind, categoryId: categoryId)
                }
              }
          }
        }
        .padding(.leading, NovaSpacing.gutter)
        .focusSection()
      }
    }
  }

  @ViewBuilder
  private func card(for item: CatalogItem, shape: CatalogPresentation.CardShape) -> some View {
    switch shape {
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

struct TVFavoritesView: View {
  @Environment(NovaAppModel.self) private var model
  @FocusState private var focusedKey: String?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: NovaSpacing.x5) {
        NovaSectionHeader(title: model.strings.favorites)
          .padding(.leading, NovaSpacing.gutter)

        if model.store.favoriteItems.isEmpty {
          NovaStatusView(symbol: "heart", title: model.strings.nothingHere)
        } else {
          LazyVGrid(
            columns: [GridItem(.adaptive(minimum: NovaCardSize.posterWidth, maximum: NovaCardSize.posterWidth * 1.2), spacing: NovaSpacing.x4)],
            alignment: .leading,
            spacing: NovaSpacing.x5
          ) {
            ForEach(model.store.favoriteItems) { item in
              NovaPosterCard(
                item: item,
                isFavorite: true,
                progress: model.progressFraction(for: item),
                onTap: { model.play(item) },
                onToggleFavorite: { model.store.toggleFavorite(item) }
              )
              .focused($focusedKey, equals: item.mergeKey)
            }
          }
          .padding(.leading, NovaSpacing.gutter)
          .focusSection()
        }
      }
      .padding(.vertical, NovaSpacing.x7)
    }
  }
}

/// tvOS gives a real keyboard and dictation surface through `.searchable`, so
/// there is no reason to rebuild `TvConnect.kt`'s custom text field here.
struct TVSearchView: View {
  @Environment(NovaAppModel.self) private var model
  @State private var query = ""
  @State private var kind = "live"
  @FocusState private var focusedKey: String?

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: NovaSpacing.x5) {
          Picker("", selection: $kind) {
            Text(model.strings.live).tag("live")
            Text(model.strings.movies).tag("vod")
            Text(model.strings.series).tag("series")
          }
          .pickerStyle(.segmented)
          .padding(.leading, NovaSpacing.gutter)
          .frame(maxWidth: 700)

          if model.store.searchResults.isEmpty {
            NovaStatusView(
              symbol: "magnifyingglass",
              title: query.isEmpty ? model.strings.search : model.strings.noResults
            )
          } else {
            LazyVGrid(
              columns: [GridItem(.adaptive(minimum: NovaCardSize.posterWidth, maximum: NovaCardSize.posterWidth * 1.2), spacing: NovaSpacing.x4)],
              alignment: .leading,
              spacing: NovaSpacing.x5
            ) {
              ForEach(model.store.searchResults) { item in
                NovaPosterCard(
                  item: item,
                  isFavorite: model.store.isFavorite(item),
                  onTap: { model.play(item) },
                  onToggleFavorite: { model.store.toggleFavorite(item) }
                )
                .focused($focusedKey, equals: item.mergeKey)
              }
            }
            .padding(.leading, NovaSpacing.gutter)
            .focusSection()
          }
        }
        .padding(.vertical, NovaSpacing.x7)
      }
      .searchable(text: $query, prompt: model.strings.search)
    }
    .task(id: query + kind) {
      try? await Task.sleep(for: .milliseconds(300))
      guard !Task.isCancelled else { return }
      await model.store.search(kind: kind, query: query)
    }
  }
}

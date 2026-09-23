import NovaDesign
import NovaKit
import SwiftUI

/// Search, reachable from the header of every screen.
///
/// It is a sheet with its own text field rather than a field embedded in the
/// page, and that is the whole point. The section screens used to put the field
/// inside a panel that was itself conditional on `isSearching` — so the first
/// character typed flipped the condition, SwiftUI tore the field out of the
/// hierarchy, and the keyboard went with it. A field that lives in a view whose
/// existence does not depend on what is in it cannot do that.
///
/// `scope` seeds the kind filter: a section opens on its own kind, Home opens
/// on everything.
struct SearchView: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  /// nil means "everything", which is what Home wants.
  let scope: String?

  @State private var query = ""
  @State private var kind: String?
  @State private var route: BrowseRoute?
  @FocusState private var isFieldFocused: Bool

  init(scope: String? = nil) {
    self.scope = scope
    _kind = State(initialValue: scope)
  }

  var body: some View {
    NavigationStack {
      VStack(spacing: NovaSpacing.x4) {
        field
        scopePicker
        results
      }
      .padding(.top, NovaSpacing.x4)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      .novaGround()
      .navigationTitle(model.strings.search)
      .toolbarTitleDisplayMode(.inline)
      .navigationDestination(item: $route) { BrowseView(route: $0) }
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button(model.strings("تم", "Done")) { dismiss() }
        }
      }
    }
    .task {
      // The keyboard should already be up: nobody opens search to look at an
      // empty screen.
      try? await Task.sleep(for: .milliseconds(120))
      isFieldFocused = true
    }
    .task(id: searchKey) {
      guard !trimmedQuery.isEmpty else { return }
      // Debounce keystrokes; the store coalesces paging, not typing.
      try? await Task.sleep(for: .milliseconds(300))
      guard !Task.isCancelled else { return }
      if let kind {
        await model.store.search(kind: kind, query: trimmedQuery)
      } else {
        await model.store.searchAllKinds(query: trimmedQuery)
      }
    }
  }

  private var trimmedQuery: String {
    query.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  /// One identity for "what should be searched", so changing the scope re-runs
  /// the search without a second `task`.
  private var searchKey: String { "\(kind ?? "all")|\(trimmedQuery)" }

  private var field: some View {
    HStack(spacing: NovaSpacing.x2) {
      Image(systemName: "magnifyingglass")
        .font(.system(size: 15, weight: .semibold))
        .foregroundStyle(Nova.gold)
      TextField(
        model.strings("ابحث في القنوات والأفلام والمسلسلات", "Search channels, movies and series"),
        text: $query
      )
      .font(NovaFont.body)
      .foregroundStyle(Nova.paper)
      .textInputAutocapitalization(.never)
      .autocorrectionDisabled()
      .submitLabel(.search)
      .focused($isFieldFocused)
      if !query.isEmpty {
        Button {
          query = ""
          isFieldFocused = true
        } label: {
          Image(systemName: "xmark.circle.fill").foregroundStyle(Nova.mist2)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, NovaSpacing.x4)
    .padding(.vertical, NovaSpacing.x3)
    .background(Nova.panel.opacity(0.7), in: Capsule())
    .overlay(Capsule().strokeBorder(Nova.goldLine.opacity(0.4), lineWidth: 0.5))
    .padding(.horizontal, NovaSpacing.gutter)
  }

  private var scopePicker: some View {
    ScrollView(.horizontal) {
      HStack(spacing: NovaSpacing.x2) {
        scopeChip(nil, model.strings("الكل", "All"))
        scopeChip("live", model.strings.live)
        scopeChip("vod", model.strings.movies)
        scopeChip("series", model.strings.series)
      }
      .padding(.horizontal, NovaSpacing.gutter)
    }
    .scrollIndicators(.hidden)
    .frame(height: 34)
  }

  private func scopeChip(_ value: String?, _ title: String) -> some View {
    let isSelected = kind == value
    return Button {
      kind = value
    } label: {
      Text(title)
        .font(NovaFont.caption)
        .foregroundStyle(isSelected ? Nova.goldInk : Nova.paper)
        .padding(.horizontal, NovaSpacing.x3)
        .padding(.vertical, NovaSpacing.x2)
        .background {
          if isSelected {
            Capsule().fill(Nova.goldGradient)
          } else {
            Capsule().fill(Nova.panel.opacity(0.6))
              .overlay(Capsule().strokeBorder(Nova.lineSoft, lineWidth: 0.5))
          }
        }
    }
    .buttonStyle(.plain)
  }

  @ViewBuilder
  private var results: some View {
    if trimmedQuery.isEmpty {
      NovaStatusView(
        symbol: "magnifyingglass",
        title: model.strings("ابدأ الكتابة للبحث", "Start typing to search")
      )
      .padding(.top, NovaSpacing.x8)
      Spacer(minLength: 0)
    } else {
      switch model.store.searchState {
      case .loading:
        ProgressView().tint(Nova.gold).frame(maxWidth: .infinity).padding(.top, NovaSpacing.x8)
        Spacer(minLength: 0)
      case .failed(let message):
        NovaStatusView(
          symbol: "exclamationmark.triangle",
          title: model.strings.somethingWentWrong,
          message: message
        )
        Spacer(minLength: 0)
      case .loaded where model.store.searchResults.isEmpty:
        NovaStatusView(symbol: "magnifyingglass", title: model.strings.noResults)
          .padding(.top, NovaSpacing.x8)
        Spacer(minLength: 0)
      default:
        ScrollView {
          CatalogGrid(
            items: model.store.searchResults,
            state: CatalogStore.PageState(hasMore: false, state: .loaded),
            onSelect: open,
            onLoadMore: {}
          )
          .padding(.bottom, NovaSpacing.x8)
        }
        // Scrolling a list of results is the gesture people use to put the
        // keyboard away.
        .scrollDismissesKeyboard(.immediately)
      }
    }
  }

  /// A series opens inside the sheet rather than dismissing it — the customer
  /// is mid-search, and throwing them back to the section they came from to
  /// look at one result loses the query.
  private func open(_ item: CatalogItem) {
    if item.kind == "series" {
      route = BrowseRoute(kind: "series", categoryId: nil, title: item.title, seriesId: item.id)
    } else {
      dismiss()
      model.play(item)
    }
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// Live / Movies / Series. A package chip bar over a paged grid, which is the
/// web app's `filters[section]` behaviour with a real scroll view under it.
struct SectionView: View {
  @Environment(NovaAppModel.self) private var model

  let kind: String

  @State private var route: BrowseRoute?
  @State private var showsPackages = false
  @State private var searchRoute: SearchRoute?
  @State private var query = ""
  @State private var didRestoreScroll = false

  /// Persisted across tab switches; see NovaAppModel.SectionState.
  private var selectedCategory: String? {
    get { model.sectionState(for: kind).selectedCategory }
    nonmutating set {
      var state = model.sectionState(for: kind)
      state.selectedCategory = newValue
      model.sectionState[kind] = state
    }
  }

  private var packageFilter: String {
    query.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private var title: String {
    switch kind {
    case "live": model.strings.live
    case "series": model.strings.series
    default: model.strings.movies
    }
  }

  var body: some View {
    // See the note in HomeView: the header respects the safe area, the content
    // below it does not.
    ZStack(alignment: .top) {
      scrollBody
      NovaFloatingHeader {
        // Search, not packages. The package list has two entry points of its
        // own inside the index card below, and the header is where people
        // reach for search.
        NovaHeaderButton(symbol: "magnifyingglass") { searchRoute = SearchRoute(scope: kind) }
      }
    }
  }

  private var scrollBody: some View {
    ScrollViewReader { proxy in
      scrollContent
        .task {
          // Put the list back where it was left. One hop first: the rails are
          // in a LazyVStack and do not exist the instant this appears.
          guard !didRestoreScroll,
                let anchor = model.sectionState(for: kind).anchorRailId
          else { return }
          didRestoreScroll = true
          try? await Task.sleep(for: .milliseconds(80))
          guard !Task.isCancelled else { return }
          proxy.scrollTo(anchor, anchor: .top)
        }
    }
  }

  private var scrollContent: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: NovaSpacing.x4) {
        SectionHero(
          kind: kind,
          title: title,
          itemCount: model.store.categories(kind: kind).count
        )
        // Always mounted. This card holds the package filter, and it used to
        // sit inside `if !isSearching` — so the first character typed flipped
        // that condition, SwiftUI tore the field out of the hierarchy
        // mid-keystroke, and the keyboard went with it.
        LiveIndexCard(
          kind: kind,
          query: $query,
          onOpenPackages: { showsPackages = true },
          onOpenSearch: { searchRoute = SearchRoute(scope: kind) }
        )
        categoryChips
        categoryRails
      }
      .padding(.bottom, NovaSpacing.x8 * 2)
    }
    .novaGround()
    .scrollDismissesKeyboard(.interactively)
    .ignoresSafeArea(edges: .top)
    .novaSoftTopEdge()
    .toolbar(.hidden, for: .navigationBar)
    .sheet(isPresented: $showsPackages) {
      PackagePickerSheet(
        kind: kind,
        // The selection lives on the model now, so build the binding by hand.
        selection: Binding(
          get: { selectedCategory },
          set: { selectedCategory = $0 }
        )
      )
      .environment(model)
    }
    .navigationDestination(item: $route) { BrowseView(route: $0) }
    .navigationDestination(item: $searchRoute) { SearchView(scope: $0.scope) }
    .task(id: selectedCategory) {
      model.store.loadFirstPageIfNeeded(kind: kind, categoryId: selectedCategory)
      // Whatever the background warm-up is working on, this section is what
      // the customer is looking at — fetch its packages first.
      model.store.prioritizeWarmUp(kind: kind)
    }
  }

  /// With no package chosen, the section is a rail per package, each paging
  /// itself — the `renderSection` behaviour from `js/render.js`.
  ///
  /// This is not just a layout preference. Asking a panel for a whole kind with
  /// no `category_id` pulls every stream it has (tens of thousands of objects,
  /// tens of megabytes) to show one screen. Per-package rails keep each request
  /// to one page of one category.
  /// Provider order, rotated so a chosen package leads.
  ///
  /// Picking a package used to replace the whole screen with that package's
  /// items. It now just moves that package to the top and keeps the ones after
  /// it following in the provider's own order, so the screen stays a catalogue
  /// you can keep scrolling. The full item list is one tap further, behind
  /// "See all".
  private var orderedCategories: [CatalogCategory] {
    var all = model.store.categories(kind: kind).filter { ($0.itemCount ?? 1) > 0 }

    // The index card's field filters **packages**, not items.
    //
    // It used to run a full item search and swap the rails out for a grid of
    // results, which is a different search from the one the header opens and
    // confusing for sitting inside a card whose every other control is about
    // packages. Item search has its own screen, one tap away on the same card.
    let needle = packageFilter
    if !needle.isEmpty {
      all = all.filter {
        $0.name.localizedCaseInsensitiveContains(needle)
          || CatalogPresentation.packageDisplayName($0.name).localizedCaseInsensitiveContains(needle)
      }
      // A filtered list is the answer in full, not a window rotated around a
      // selection, so it is not truncated to twelve either.
      return Array(all.prefix(30))
    }

    guard let selectedCategory,
          let index = all.firstIndex(where: { $0.id == selectedCategory })
    else { return Array(all.prefix(12)) }
    let rotated = Array(all[index...]) + Array(all[..<index])
    return Array(rotated.prefix(12))
  }

  private var categoryRails: some View {
    let categories = orderedCategories

    return LazyVStack(alignment: .leading, spacing: NovaSpacing.x6) {
      if categories.isEmpty {
        NovaStatusView(symbol: "square.grid.2x2", title: model.strings.nothingHere)
          .padding(.top, NovaSpacing.x7)
      }
      ForEach(Array(categories.enumerated()), id: \.element.id) { index, category in
        CategoryRail(
          kind: kind,
          category: category,
          // The packages immediately below this one, so they are already loading
          // by the time the reader scrolls onto them.
          lookahead: categories.dropFirst(index + 1).prefix(3).map(\.id),
          isHighlighted: category.id == selectedCategory,
          onVisible: {
            var state = model.sectionState(for: kind)
            state.anchorRailId = category.id
            model.sectionState[kind] = state
          },
          onSelect: open,
          onSeeAll: {
            route = BrowseRoute(
              kind: kind,
              categoryId: category.id,
              title: CatalogPresentation.packageDisplayName(category.name)
            )
          }
        )
      }
    }
  }

  /// The package chip bar.
  ///
  /// `LazyHStack`, not `HStack`, and the distinction is not cosmetic: this
  /// provider exposes 574 live categories, and an eager stack built a chip for
  /// every one of them — running `packageDisplayName` 574 times and allocating
  /// 574 capsules — on entry *and* again on every re-render, of which there is
  /// one per rail that finishes loading. That was most of the cost of opening
  /// Live. Lazily, only the handful actually on screen are ever built.
  private var categoryChips: some View {
    ScrollView(.horizontal) {
      LazyHStack(spacing: NovaSpacing.x2) {
        chip(title: model.strings("الكل", "All"), categoryId: nil, count: nil)
        ForEach(model.store.categories(kind: kind)) { category in
          chip(
            title: CatalogPresentation.packageDisplayName(category.name),
            categoryId: category.id,
            count: category.itemCount
          )
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
      // A lazy stack in a horizontal scroll view has no intrinsic height until
      // something is built; pin it to the chip height so the bar does not
      // collapse before the first chips appear.
      .frame(height: 34)
    }
    .frame(height: 34)
    .scrollIndicators(.hidden)
  }

  private func chip(title: String, categoryId: String?, count: Int?) -> some View {
    let isSelected = selectedCategory == categoryId
    return Button {
      selectedCategory = categoryId
    } label: {
      HStack(spacing: 5) {
        Text(title).font(NovaFont.caption)
        if let count {
          Text("\(count)")
            .font(NovaFont.badge)
            .foregroundStyle(isSelected ? Nova.goldInk.opacity(0.7) : Nova.mist2)
        }
      }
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

  private func loadMore() {
    model.store.loadPage(kind: kind, categoryId: selectedCategory)
  }

  private func open(_ item: CatalogItem) {
    if item.kind == "series" {
      route = BrowseRoute(kind: "series", categoryId: nil, title: item.title, seriesId: item.id)
    } else {
      model.play(item)
    }
  }
}

/// A paged grid. One card shape per grid, decided by the same rule as rails:
/// all-live gets channel cards, anything mixed gets posters.
struct CatalogGrid: View {
  @Environment(NovaAppModel.self) private var model

  let items: [CatalogItem]
  let state: CatalogStore.PageState
  let onSelect: (CatalogItem) -> Void
  let onLoadMore: () -> Void

  /// How far from the end the next page is requested, in cards. Three rows of
  /// posters, so it fires roughly one screenful early.
  private static let loadAheadCards = 9

  /// The card whose appearance asks for the next page.
  private var loadAheadKey: String? {
    guard items.count > Self.loadAheadCards else { return items.last?.mergeKey }
    return items[items.count - Self.loadAheadCards].mergeKey
  }

  /// Computed once per render, not once per card — reading it inside
  /// `card(for:)` re-scanned every item for every item drawn.
  private var shape: CatalogPresentation.CardShape {
    CatalogPresentation.cardShape(for: items)
  }

  /// "See all" must read as a grid, never a single column. A channel card is
  /// 208 pt wide, so an adaptive minimum of that width collapses to one column
  /// on a 390 pt phone and the screen looks like a list. Ask for a fixed column
  /// count instead and let the cards size themselves to it.
  private func columns(for shape: CatalogPresentation.CardShape) -> [GridItem] {
    let count = shape == .channel ? 2 : 3
    return Array(
      repeating: GridItem(.flexible(), spacing: NovaSpacing.x3, alignment: .top),
      count: count
    )
  }

  var body: some View {
    if items.isEmpty, state.state == .loading {
      ProgressView().tint(Nova.gold).frame(maxWidth: .infinity).padding(.top, NovaSpacing.x8)
    } else if items.isEmpty {
      NovaStatusView(
        symbol: "tray",
        title: state.state == .preparing ? model.strings.catalogPreparing : model.strings.nothingHere,
        actionTitle: state.state == .preparing ? model.strings.retry : nil,
        action: state.state == .preparing ? onLoadMore : nil
      )
      .padding(.top, NovaSpacing.x8)
    } else {
      let shape = self.shape
      // Resolved once per render, not once per card.
      let triggerKey = loadAheadKey
      LazyVGrid(columns: columns(for: shape), alignment: .leading, spacing: NovaSpacing.x4) {
        ForEach(items) { item in
          card(for: item, shape: shape)
            .onAppear {
              // Infinite scroll, triggered a screenful early rather than on the
              // very last card. Waiting for the last one meant the customer
              // always reached the bottom before the request did and watched a
              // spinner; from here the next page is usually in by the time they
              // get there. The store debounces, so a fast flick is one request.
              if item.mergeKey == triggerKey, state.hasMore { onLoadMore() }
            }
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)

      if state.state == .loading {
        ProgressView().tint(Nova.gold).frame(maxWidth: .infinity).padding(.vertical, NovaSpacing.x5)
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
        fillsWidth: true,
        onTap: { onSelect(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    case .poster:
      NovaPosterCard(
        item: item,
        isFavorite: model.store.isFavorite(item),
        progress: model.progressFraction(for: item),
        fillsWidth: true,
        onTap: { onSelect(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    }
  }
}

/// The full package catalogue.
///
/// A provider exposes hundreds of packages, so this is a browsable screen
/// rather than a list of rows: a search field, a sort control, and tiles that
/// show each package's family and item count. `packageDisplayName` is applied
/// everywhere a name is shown, per the design rules.
struct PackagePickerSheet: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  let kind: String
  @Binding var selection: String?

  @State private var query = ""
  @State private var didRestoreScroll = false

  /// Persisted across tab switches; see NovaAppModel.SectionState.
  private var selectedCategory: String? {
    get { model.sectionState(for: kind).selectedCategory }
    nonmutating set {
      var state = model.sectionState(for: kind)
      state.selectedCategory = newValue
      model.sectionState[kind] = state
    }
  }
  @State private var sort: Sort = .provider

  enum Sort: String, CaseIterable, Identifiable {
    case provider, name, size
    var id: String { rawValue }
  }

  /// Filters and sorts the provider's whole package list — 574 entries on a
  /// real account. Resolved once per body and handed to both the header count
  /// and the rows, rather than being read as a computed property from each.
  private var categories: [CatalogCategory] {
    let all = model.store.categories(kind: kind)
    let needle = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let filtered = needle.isEmpty ? all : all.filter {
      $0.name.lowercased().contains(needle)
        || CatalogPresentation.packageDisplayName($0.name).lowercased().contains(needle)
    }
    switch sort {
    case .provider:
      return filtered
    case .name:
      return filtered.sorted {
        CatalogPresentation.packageDisplayName($0.name)
          .localizedStandardCompare(CatalogPresentation.packageDisplayName($1.name)) == .orderedAscending
      }
    case .size:
      return filtered.sorted { ($0.itemCount ?? 0) > ($1.itemCount ?? 0) }
    }
  }

  private func sortLabel(_ sort: Sort) -> String {
    switch sort {
    case .provider: model.strings("ترتيب المزوّد", "Provider order")
    case .name: model.strings("الاسم", "Name")
    case .size: model.strings("الحجم", "Size")
    }
  }

  var body: some View {
    NavigationStack {
      ScrollViewReader { proxy in
        let visible = categories
        ScrollView {
          LazyVStack(alignment: .leading, spacing: NovaSpacing.x4) {
            controls(visible)
            grid(visible)
          }
          .padding(.vertical, NovaSpacing.x4)
          .padding(.bottom, NovaSpacing.x8)
          .frame(maxWidth: .infinity, minHeight: 0, alignment: .top)
          .novaDismissesKeyboardOnBackgroundTap()
        }
        // Swiping the list also puts the keyboard away.
        .scrollDismissesKeyboard(.interactively)
        .task {
          // Come back to where you left off. Opening a package and returning to
          // a catalogue of 575 scrolled back to the top otherwise, which made
          // browsing past the first screenful impossible.
          //
          // One runloop hop first: the rows are in a LazyVStack, so the target
          // does not exist yet when the sheet appears.
          guard let selection else { return }
          try? await Task.sleep(for: .milliseconds(60))
          guard !Task.isCancelled else { return }
          proxy.scrollTo(selection, anchor: .center)
        }
      }
      .novaGround()
      .navigationTitle(model.strings.packages)
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button(model.strings("تم", "Done")) { dismiss() }
        }
      }
    }
  }

  private func controls(_ visible: [CatalogCategory]) -> some View {
    VStack(spacing: NovaSpacing.x3) {
      HStack(spacing: NovaSpacing.x2) {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(Nova.mist2)
        TextField(model.strings("ابحث في الحزم", "Search packages"), text: $query)
          .font(NovaFont.body)
          .foregroundStyle(Nova.paper)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
      }
      .padding(.horizontal, NovaSpacing.x4)
      .padding(.vertical, NovaSpacing.x3)
      .background(Nova.panel.opacity(0.7), in: Capsule())
      .overlay(Capsule().strokeBorder(Nova.lineSoft, lineWidth: 0.5))

      Picker("", selection: $sort) {
        ForEach(Sort.allCases) { value in
          Text(sortLabel(value)).tag(value)
        }
      }
      .pickerStyle(.segmented)

      HStack {
        Text(model.strings("\(visible.count) حزمة", "\(visible.count) packages"))
          .font(NovaFont.caption)
          .foregroundStyle(Nova.mist2)
        Spacer()
        Button {
          selection = nil
          dismiss()
        } label: {
          Text(model.strings("عرض الكل", "Show all"))
            .font(NovaFont.caption)
            .foregroundStyle(Nova.gold)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
  }

  /// A list, not a tile grid: package names are long and their family line
  /// matters, and a full-width row gives both room to breathe.
  private func grid(_ visible: [CatalogCategory]) -> some View {
    LazyVStack(spacing: NovaSpacing.x2) {
      ForEach(Array(visible.enumerated()), id: \.element.id) { index, category in
        PackageRow(
          index: index + 1,
          category: category,
          isSelected: selection == category.id,
          onTap: {
            selection = category.id
            dismiss()
          }
        )
        .id(category.id)
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
  }
}

/// One row of the package catalogue.
///
/// Numbered, because providers hand packages over in a meaningful order and
/// customers refer to them by position. The name is prettified, the family line
/// underneath keeps the provider's own grouping, and the count sits on the
/// trailing edge where it can be scanned down the column.
struct PackageRow: View {
  @Environment(NovaAppModel.self) private var model

  let index: Int
  let category: CatalogCategory
  let isSelected: Bool
  let onTap: () -> Void

  private var displayName: String { CatalogPresentation.packageDisplayName(category.name) }

  /// Only worth a second line when it says something the name does not. The
  /// family is the first `|` segment, so for "AR | BEIN SPORT ULTRA" it is just
  /// "AR" — already the first thing in the title.
  private var family: String? {
    guard let family = CatalogPresentation.packageFamily(category.name),
          !displayName.hasPrefix(family)
    else { return nil }
    return family
  }

  var body: some View {
    Button(action: onTap) {
      HStack(spacing: NovaSpacing.x3) {
        Text("\(index)")
          .font(NovaFont.badge)
          .foregroundStyle(isSelected ? Nova.goldInk : Nova.mist2)
          .frame(width: 28, height: 28)
          .background {
            if isSelected { Circle().fill(Nova.goldGradient) }
            else { Circle().fill(Nova.panel2) }
          }

        VStack(alignment: .leading, spacing: 1) {
          Text(displayName)
            .font(NovaFont.cardTitle)
            .foregroundStyle(Nova.paper)
            .lineLimit(1)
          if let family {
            Text(family)
              .font(NovaFont.badge)
              .foregroundStyle(Nova.mist2)
              .lineLimit(1)
          }
        }

        Spacer(minLength: NovaSpacing.x2)

        if let count = category.itemCount, count > 0 {
          Text("\(count)")
            .font(NovaFont.badge)
            .foregroundStyle(Nova.gold)
        }
        Image(systemName: "chevron.forward")
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(Nova.mist2.opacity(0.7))
      }
      .padding(.horizontal, NovaSpacing.x3)
      .padding(.vertical, NovaSpacing.x2)
      .frame(maxWidth: .infinity, alignment: .leading)
      .novaGlassPanel(cornerRadius: NovaRadius.md)
      .overlay {
        if isSelected {
          RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
            .strokeBorder(Nova.gold, lineWidth: 1.5)
        }
      }
    }
    .buttonStyle(.plain)
  }
}

/// One package rail inside a section. Loads its own first page on appear.
struct CategoryRail: View {
  @Environment(NovaAppModel.self) private var model

  let kind: String
  let category: CatalogCategory
  /// The packages that follow this one, primed when this rail appears so the
  /// next screenful is not fetched only once it is being looked at.
  var lookahead: [String] = []
  var isHighlighted = false
  /// Called when this rail scrolls into view, so the section can remember where
  /// the reader was.
  var onVisible: (() -> Void)?
  let onSelect: (CatalogItem) -> Void
  let onSeeAll: () -> Void

  private var items: [CatalogItem] {
    model.store.items(kind: kind, categoryId: category.id)
  }

  /// What the provider says the category holds, which is not the same as the
  /// page size that happens to be loaded.
  private var total: Int {
    model.store.pageState(kind: kind, categoryId: category.id).total
  }

  var body: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x3) {
      HStack(spacing: NovaSpacing.x2) {
        VStack(alignment: .leading, spacing: 1) {
          // packageDisplayName everywhere a package name is shown.
          Text(CatalogPresentation.packageDisplayName(category.name))
            .font(NovaFont.sectionTitle)
            .foregroundStyle(Nova.paper)
            .lineLimit(1)
          if let count = category.itemCount ?? (total > 0 ? total : nil) {
            Text(model.strings("\(count) عنصر", "\(count) items"))
              .font(NovaFont.badge)
              .foregroundStyle(Nova.mist2)
          }
        }
        Spacer(minLength: NovaSpacing.x3)
        Button(action: onSeeAll) {
          HStack(spacing: 4) {
            Text(model.strings.seeAll).font(NovaFont.caption)
            Image(systemName: "chevron.forward")
              .font(.system(size: 11, weight: .semibold))
          }
          .foregroundStyle(Nova.gold)
        }
        .buttonStyle(.plain)
      }
      .padding(.horizontal, NovaSpacing.gutter)
      .padding(.vertical, isHighlighted ? NovaSpacing.x2 : 0)
      .background {
        if isHighlighted {
          RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
            .fill(Nova.goldSoft)
            .padding(.horizontal, NovaSpacing.x3)
        }
      }

      if items.isEmpty {
        // Holds the space the real cards will take, so the list does not jump
        // and a slow provider reads as loading rather than broken.
        NovaRailSkeleton(shape: kind == "live" ? .channel : .poster)
      } else {
        let shape = CatalogPresentation.cardShape(for: items)
        ScrollView(.horizontal) {
          LazyHStack(alignment: .top, spacing: NovaSpacing.x3) {
            ForEach(items.prefix(20)) { item in
              card(for: item, shape: shape)
            }
          }
          .padding(.horizontal, NovaSpacing.gutter)
        }
        .scrollIndicators(.hidden)
        .scrollClipDisabled()
      }
    }
    .id(category.id)
    .task {
      // Lazy, and once: a rail wants page one, not another page each time it
      // scrolls back into view.
      model.store.loadFirstPageIfNeeded(kind: kind, categoryId: category.id)
      // Read ahead, so the rails below the fold are not still empty when the
      // reader arrives at them.
      model.store.prefetchFirstPages(kind: kind, categoryIds: lookahead)
      // Only the rail on screen re-sorts the warm-up queue. Doing it for the
      // look-ahead packages too meant four linear scans of a queue that holds
      // every category the provider has, every time a rail appeared — and on a
      // fast scroll rails appear in a burst. The look-ahead already has its
      // page request in flight, which is the part that matters.
    }
    .onAppear { onVisible?() }
    .task(id: items.count) {
      // Warm the covers for what is about to be scrolled past, so a rail is not
      // decoding artwork under the user's thumb.
      let urls = items.prefix(12).compactMap { $0.logoUrl.flatMap(URL.init(string:)) }
      guard !urls.isEmpty else { return }
      let maxPixel = (kind == "live" ? NovaCardSize.wideWidth : NovaCardSize.posterWidth) * 3
      await NovaImageLoader.shared.prefetch(urls, maxPixel: maxPixel)
    }
  }

  @ViewBuilder
  private func card(for item: CatalogItem, shape: CatalogPresentation.CardShape) -> some View {
    switch shape {
    case .channel:
      NovaChannelCard(
        item: item,
        isFavorite: model.store.isFavorite(item),
        onTap: { onSelect(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    case .poster:
      NovaPosterCard(
        item: item,
        isFavorite: model.store.isFavorite(item),
        progress: model.progressFraction(for: item),
        onTap: { onSelect(item) },
        onToggleFavorite: { model.store.toggleFavorite(item) }
      )
    }
  }
}

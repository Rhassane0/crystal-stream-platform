import NovaDesign
import NovaKit
import SwiftUI

/// The TV shell: a thin sidebar that widens while focused, floating over the
/// content rather than pushing it.
///
/// The BACK ladder from `TvShell.kt:75` is preserved: package → section → Home
/// → exit. Back must never dump straight out of a category.
struct TVRootView: View {
  @Environment(NovaAppModel.self) private var model

  @State private var screen: TVScreen = .home
  @State private var history: [TVScreen] = []
  @State private var sidebarExpanded = false
  @State private var showsPlayer = false
  @FocusState private var focus: TVFocusTarget?

  var body: some View {
    ZStack(alignment: .leading) {
      content
        .padding(.leading, NovaCardSize.contentStart)

      TVSidebar(screen: $screen, expanded: $sidebarExpanded, focus: $focus)
    }
    .novaGround()
    // See the note in the phone's RootView: this must be on a View, not the Scene.
    .environment(\.layoutDirection, model.layoutDirection)
    .fullScreenCover(isPresented: $showsPlayer) {
      TVPlayerView().environment(model)
    }
    .onChange(of: model.playback.request?.url) { _, newValue in
      showsPlayer = newValue != nil
    }
    .onExitCommand(perform: goBack)
    .animation(.easeInOut(duration: 0.18), value: sidebarExpanded)
  }

  @ViewBuilder
  private var content: some View {
    switch model.store.connection {
    case .restoring, .connecting:
      TVSplashView()
    case .signedOut, .failed:
      TVConnectView()
    case .idle, .connected:
      if model.store.catalog == nil {
        TVConnectView()
      } else {
        screenBody
      }
    }
  }

  @ViewBuilder
  private var screenBody: some View {
    switch screen {
    case .home:
      TVHomeView(onOpen: push)
    case .live:
      TVBrowseView(kind: "live", categoryId: nil, title: model.strings.live, onOpen: push)
    case .movies:
      TVBrowseView(kind: "vod", categoryId: nil, title: model.strings.movies, onOpen: push)
    case .series:
      TVBrowseView(kind: "series", categoryId: nil, title: model.strings.series, onOpen: push)
    case .favorites:
      TVFavoritesView()
    case .search:
      TVSearchView()
    case .settings:
      TVSettingsView()
    case .package(let kind, let categoryId, let title):
      TVBrowseView(kind: kind, categoryId: categoryId, title: title, onOpen: push)
    case .seriesDetail(let id, let title):
      TVSeriesView(seriesId: id, title: title)
    }
  }

  private func push(_ destination: TVScreen) {
    history.append(screen)
    screen = destination
  }

  /// package → section → Home → exit.
  private func goBack() {
    if let previous = history.popLast() {
      screen = previous
    } else if screen != .home {
      screen = .home
    }
    // At Home with an empty history, the system handles exit.
  }
}

enum TVScreen: Hashable {
  case home, live, movies, series, favorites, search, settings
  case package(kind: String, categoryId: String, title: String)
  case seriesDetail(id: String, title: String)

  /// Which sidebar row is lit for this screen.
  var sidebarRow: TVScreen? {
    switch self {
    case .package(let kind, _, _):
      switch kind {
      case "live": .live
      case "series": .series
      default: .movies
      }
    case .seriesDetail: .series
    default: self
    }
  }
}

enum TVFocusTarget: Hashable {
  case sidebar(TVScreen)
  case content
}

struct TVSplashView: View {
  @Environment(NovaAppModel.self) private var model

  var body: some View {
    VStack(spacing: NovaSpacing.x6) {
      NovaWordmarkTV(size: 84)
      ProgressView().tint(Nova.gold)
      Text(model.strings.restoring)
        .font(NovaFont.body)
        .foregroundStyle(Nova.mist2)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

struct NovaWordmarkTV: View {
  var size: CGFloat = 48

  var body: some View {
    HStack(spacing: 4) {
      Text("+").foregroundStyle(Nova.gold)
      Text("Nova").foregroundStyle(Nova.paper)
    }
    .font(NovaFont.cairo(.black, size: size))
    .environment(\.layoutDirection, .leftToRight)
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// The phone shell.
///
/// The Android app swaps `data-section` divs inside one WebView; here each
/// section is a real tab with its own `NavigationStack`, so back-swipe, state
/// restoration and the Liquid Glass tab bar all come for free.
///
/// Favourites and Recent deliberately do **not** get their own tabs — they are
/// rails on Home and rows in Settings, as in the web design.
struct RootView: View {
  @Environment(NovaAppModel.self) private var model
  @State private var showsPlayer = false

  var body: some View {
    Group {
      switch model.store.connection {
      case .restoring:
        SplashView()
      case .signedOut, .failed:
        ConnectView()
      case .idle, .connecting, .connected:
        if model.store.catalog == nil, model.store.connection != .connected {
          SplashView()
        } else {
          tabs
        }
      }
    }
    .novaGround()
    // Arabic is the default, so the app is right-to-left out of the box. This
    // lives on a View, not on the Scene: a Scene body does not re-evaluate when
    // an @Observable changes, which left the first switch to English laid out
    // right-to-left until relaunch.
    .environment(\.layoutDirection, model.layoutDirection)
    .animation(.easeInOut(duration: 0.25), value: model.store.connection)
    // `onDismiss` fires only when the cover is genuinely dismissed. Tearing
    // playback down from `PlayerView.onDisappear` meant any rebuild of this
    // subtree killed playback and closed the player a moment after it opened.
    .fullScreenCover(isPresented: $showsPlayer, onDismiss: { model.stopPlayback() }) {
      PlayerView()
        .environment(model)
    }
    .onChange(of: model.playback.request?.url) { _, newValue in
      showsPlayer = newValue != nil
    }
    .onAppear {
      #if DEBUG
      // `-debug_section live|movies|series` opens straight to a tab, so a
      // section can be reviewed without driving the UI by hand.
      let arguments = ProcessInfo.processInfo.arguments
      if let flag = arguments.firstIndex(of: "-debug_section"),
         arguments.index(after: flag) < arguments.endIndex {
        switch arguments[arguments.index(after: flag)] {
        case "live": model.selectedTab = .live
        case "movies": model.selectedTab = .movies
        case "series": model.selectedTab = .series
        case "settings": model.selectedTab = .settings
        default: break
        }
      }
      #endif
      NovaIntentBridge.shared.onOpenSection = { section in
        switch section {
        case .live: model.selectedTab = .live
        case .movies: model.selectedTab = .movies
        case .series: model.selectedTab = .series
        // Favourites lives in the library section of Settings.
        case .favorites: model.selectedTab = .settings
        }
      }
    }
  }

  /// One description of the tab bar, rendered two ways.
  ///
  /// `Tab(_:systemImage:value:)` is iOS 18. Below that the same tabs are built
  /// with `.tabItem` + `.tag`, which has identical behaviour and appearance for
  /// what this app does — only the newer spelling is unavailable.
  private var tabDescriptors: [(tab: NovaTab, title: String, symbol: String)] {
    [
      (.home, model.strings.home, "house"),
      (.live, model.strings.live, "dot.radiowaves.left.and.right"),
      (.movies, model.strings.movies, "film"),
      (.series, model.strings.series, "rectangle.stack"),
      (.settings, model.strings.settings, "gearshape"),
    ]
  }

  @ViewBuilder
  private func screen(for tab: NovaTab) -> some View {
    switch tab {
    case .home: NavigationStack { HomeView() }.novaGround()
    case .live: NavigationStack { SectionView(kind: "live") }.novaGround()
    case .movies: NavigationStack { SectionView(kind: "vod") }.novaGround()
    case .series: NavigationStack { SectionView(kind: "series") }.novaGround()
    case .settings: NavigationStack { SettingsView() }.novaGround()
    }
  }

  private var tabs: some View {
    tabView
      // The bar shrinks out of the way while reading a long rail list and comes
      // back on scroll up.
      .novaMinimizingTabBar()
      // The mini player is an overlay, not `tabViewBottomAccessory`.
      //
      // That modifier has to be applied conditionally (an unconditional one
      // reserves an empty glass capsule), and switching it on when playback
      // starts changes the TabView's identity — which rebuilt the whole tab
      // subtree, recreating the section screens and losing the reader's place.
      // An overlay whose *content* is conditional leaves the hierarchy alone.
      .overlay(alignment: .bottom) {
        if model.playback.request != nil {
          NowPlayingAccessory(showsPlayer: $showsPlayer)
            .padding(.vertical, NovaSpacing.x2)
            .novaGlassBar(cornerRadius: NovaRadius.lg)
            .padding(.horizontal, NovaSpacing.x3)
            // Clear of the floating tab bar.
            .padding(.bottom, 92)
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
      }
      .animation(.spring(response: 0.34, dampingFraction: 0.86), value: model.playback.request?.url)
  }

  @ViewBuilder
  private var tabView: some View {
    @Bindable var model = model

    if #available(iOS 18.0, *) {
      TabView(selection: $model.selectedTab) {
        ForEach(tabDescriptors, id: \.tab) { descriptor in
          Tab(descriptor.title, systemImage: descriptor.symbol, value: descriptor.tab) {
            screen(for: descriptor.tab)
          }
        }
      }
    } else {
      TabView(selection: $model.selectedTab) {
        ForEach(tabDescriptors, id: \.tab) { descriptor in
          screen(for: descriptor.tab)
            .tabItem { Label(descriptor.title, systemImage: descriptor.symbol) }
            .tag(descriptor.tab)
        }
      }
    }
  }
}

/// Held while the session is restored, instead of flashing the login form — the
/// `setAuthenticationState('restoring')` behaviour from the Android app.
struct SplashView: View {
  @Environment(NovaAppModel.self) private var model

  var body: some View {
    VStack(spacing: NovaSpacing.x5) {
      Spacer()
      NovaWordmark(size: 44)
      ProgressView()
        .tint(Nova.gold)
      Text(model.strings.restoring)
        .font(NovaFont.caption)
        .foregroundStyle(Nova.mist2)
      Spacer()
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

/// The brand mark: gold "+" and a paper wordmark, one type family.
struct NovaWordmark: View {
  var size: CGFloat = 28

  var body: some View {
    HStack(spacing: 2) {
      Text("+")
        .foregroundStyle(Nova.gold)
      Text("Nova")
        .foregroundStyle(Nova.paper)
    }
    .font(NovaFont.cairo(.black, size: size, relativeTo: .largeTitle))
    // The wordmark is a logo, not text: it keeps its direction in both languages.
    .environment(\.layoutDirection, .leftToRight)
  }
}

/// The persistent mini player that floats above the tab bar while something
/// is playing.
struct NowPlayingAccessory: View {
  @Environment(NovaAppModel.self) private var model
  @Binding var showsPlayer: Bool

  var body: some View {
    if let request = model.playback.request {
      Button {
        showsPlayer = true
      } label: {
        HStack(spacing: NovaSpacing.x3) {
          Image(systemName: model.playback.state == .playing ? "waveform" : "pause.fill")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(Nova.gold)
            .symbolEffect(.variableColor, isActive: model.playback.state == .playing)

          Text(request.title)
            .font(NovaFont.cardTitle)
            .foregroundStyle(Nova.paper)
            .lineLimit(1)

          Spacer(minLength: 0)

          Button {
            model.playback.togglePlayPause()
          } label: {
            Image(systemName: model.playback.state == .playing ? "pause.fill" : "play.fill")
              .font(.system(size: 14, weight: .semibold))
              .foregroundStyle(Nova.paper)
          }
          .buttonStyle(.plain)
        }
        .padding(.horizontal, NovaSpacing.x4)
      }
      .buttonStyle(.plain)
    }
  }
}

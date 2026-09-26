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
    // Signing in always lands on Home.
    //
    // `selectedTab` lives on the model so that changing the language does not
    // drop the reader back to Home (the root is re-keyed on language, which
    // throws away `@State`). The side effect was that signing out from
    // Settings — the only place with a sign-out button — left Settings
    // selected, so the next sign-in opened on Settings instead of the library.
    // Reset on the way out rather than on the way in, so a session restore at
    // launch still leaves the tab alone.
    .onChange(of: model.store.connection) { _, newValue in
      if newValue == .signedOut { model.selectedTab = .home }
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
      NovaBrandMark(side: 84)
      NovaWordmark(size: 26, showsMark: false)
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

/// The app logo: the same `brand-logo.png` the Android and web clients ship,
/// in the rounded gold-edged tile they draw it in (`.brand-mark` in
/// `crystal_stream_mobile.css`).
///
/// The artwork is opaque — a gold N on the navy ground, no alpha — so the
/// rounded corners have to come from a clip here rather than from the file.
struct NovaBrandMark: View {
  var side: CGFloat = 32

  var body: some View {
    Image("brand-logo")
      .resizable()
      .scaledToFill()
      .frame(width: side, height: side)
      .clipShape(RoundedRectangle(cornerRadius: side * 0.3, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: side * 0.3, style: .continuous)
          .strokeBorder(Nova.goldLine, lineWidth: 1)
      )
  }
}

/// The brand lockup: the logo tile, then gold "+" and a paper wordmark in one
/// type family. `size` is the type size; the mark is scaled from it so every
/// caller keeps the proportion the web header uses.
struct NovaWordmark: View {
  var size: CGFloat = 28
  /// Off where the logo would be redundant — a screen that already shows the
  /// mark somewhere larger.
  var showsMark = true

  var body: some View {
    HStack(spacing: showsMark ? size * 0.38 : 2) {
      if showsMark {
        NovaBrandMark(side: size * 1.55)
      }
      HStack(spacing: 2) {
        Text("+")
          .foregroundStyle(Nova.gold)
        Text("Nova")
          .foregroundStyle(Nova.paper)
      }
      .font(NovaFont.cairo(.black, size: size, relativeTo: .largeTitle))
    }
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

extension View {
  /// A tap that lands on the page background puts the keyboard away.
  ///
  /// The gesture is attached to a layer **behind** the content, never above it,
  /// and that distinction is the whole design. An ancestor gesture wins
  /// hit-testing against everything underneath it — which is how the previous
  /// version broke `List` row selection in Settings and swallowed the second
  /// tap of a double-tap, so double-tapping a field dismissed the keyboard
  /// instead of opening Cut/Copy/Paste. A background can only ever receive a
  /// tap that nothing in front of it wanted, so fields, buttons and rows all
  /// keep their own behaviour and empty space does this.
  func novaDismissesKeyboardOnBackgroundTap() -> some View {
    background {
      Color.clear
        .contentShape(Rectangle())
        .onTapGesture { NovaKeyboard.dismiss() }
    }
  }
}

// There is deliberately no tap-anywhere gesture above the content.
//
// Dismissing the keyboard is done from a background layer (above) and by
// `scrollDismissesKeyboard`. An ancestor gesture was tried and removed twice
// over, for two different reasons. A gesture
// recogniser above a UIKit-backed `List` wins the arbitration against the row's
// own selection tap, which killed the `NavigationLink`s in Settings. And a tap
// gesture anywhere above a text field swallows the *second* tap of a
// double-tap, so double-tapping a field dismissed the keyboard instead of
// opening the system Cut/Copy/Paste menu — there is no way to hand that
// interaction back once the gesture has taken it.
//
// Every screen with a field is a scrolling one, so `scrollDismissesKeyboard`
// does the job without owning a gesture: swipe the page and the keyboard goes.

/// Putting the keyboard away.
///
/// SwiftUI has no first-class "resign first responder", so this goes through
/// UIKit's responder chain — sending the action to `nil` delivers it to
/// whichever view currently holds focus, without needing a reference to it.
enum NovaKeyboard {
  static func dismiss() {
    UIApplication.shared.sendAction(
      #selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil
    )
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// `NovaSidebar` from `TvSidebar.kt:51`: an icon strip that widens to reveal
/// labels while any item has focus, floating over the content with a scrim and
/// never pushing it.
///
/// Because expansion is focus-driven, every screen must give something focus on
/// entry — otherwise the sidebar stays expanded over the header.
struct TVSidebar: View {
  @Environment(NovaAppModel.self) private var model

  @Binding var screen: TVScreen
  @Binding var expanded: Bool
  @FocusState.Binding var focus: TVFocusTarget?

  private var rows: [(screen: TVScreen, symbol: String, title: String)] {
    [
      (.home, "house", model.strings.home),
      (.search, "magnifyingglass", model.strings.search),
      (.live, "dot.radiowaves.left.and.right", model.strings.live),
      (.movies, "film", model.strings.movies),
      (.series, "rectangle.stack", model.strings.series),
      (.favorites, "heart", model.strings.favorites),
      (.settings, "gearshape", model.strings.settings),
    ]
  }

  var body: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x4) {
      NovaWordmarkTV(size: 34)
        .padding(.bottom, NovaSpacing.x5)
        .opacity(expanded ? 1 : 0)
        .frame(height: 40)

      ForEach(rows, id: \.screen) { row in
        Button {
          screen = row.screen
        } label: {
          HStack(spacing: NovaSpacing.x4) {
            Image(systemName: row.symbol)
              .font(.system(size: 30, weight: .semibold))
              .frame(width: 44)
            if expanded {
              Text(row.title)
                .font(NovaFont.headline)
                .lineLimit(1)
                .transition(.opacity)
            }
            Spacer(minLength: 0)
          }
          .foregroundStyle(screen.sidebarRow == row.screen ? Nova.gold : Nova.mist)
          .padding(.vertical, NovaSpacing.x3)
          .padding(.horizontal, NovaSpacing.x4)
          .frame(width: expanded ? NovaCardSize.sidebarExpanded - NovaSpacing.x6 : 76, alignment: .leading)
          .background {
            if screen.sidebarRow == row.screen {
              RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                .fill(Nova.goldSoft)
            }
          }
        }
        .buttonStyle(TVSidebarButtonStyle())
        .focused($focus, equals: .sidebar(row.screen))
      }

      Spacer()
    }
    .padding(.vertical, NovaSpacing.x7)
    .padding(.leading, NovaSpacing.x5)
    .frame(width: expanded ? NovaCardSize.sidebarExpanded : NovaCardSize.sidebarCollapsed, alignment: .leading)
    .frame(maxHeight: .infinity, alignment: .top)
    .background {
      if expanded {
        // A scrim, not a push: the content stays exactly where it was.
        LinearGradient(
          colors: [Nova.inkDeep.opacity(0.97), Nova.inkDeep.opacity(0.82), .clear],
          startPoint: .leading, endPoint: .trailing
        )
        .ignoresSafeArea()
      }
    }
    // The strip is one focus region, so Up/Down moves within it and Right
    // leaves it for the content.
    .focusSection()
    .onChange(of: focus) { _, newValue in
      if case .sidebar = newValue { expanded = true } else { expanded = false }
    }
  }
}

/// The sidebar's own focus treatment: a gold wash rather than the card scale.
struct TVSidebarButtonStyle: ButtonStyle {
  @Environment(\.isFocused) private var isFocused

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .background {
        if isFocused {
          RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
            .fill(Nova.gold.opacity(0.22))
            .overlay(
              RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
                .strokeBorder(Nova.gold, lineWidth: 2)
            )
        }
      }
      .animation(.easeInOut(duration: 0.16), value: isFocused)
  }
}

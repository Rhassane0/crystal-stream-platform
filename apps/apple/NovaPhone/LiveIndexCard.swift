import NovaDesign
import NovaKit
import SwiftUI

/// The index card at the top of a section — the "LIVE TV INDEX" panel from the
/// +Nova design: what the provider gave us, a field that narrows the package
/// rails below, and one button into the full package list.
///
/// The field filters **packages**. It used to run an item search and replace
/// the rails with a grid of results, which is a second, different search
/// living inside a card whose every other control is about packages. Item
/// search is its own screen, reachable from the expand button here and from
/// every header.
///
/// The counts are deliberately three different numbers, because they answer
/// three different questions: how many packages the provider exposes, how many
/// items are in this section, and how many of those are loaded and playable
/// right now.
struct LiveIndexCard: View {
  @Environment(NovaAppModel.self) private var model

  let kind: String
  @Binding var query: String
  let onOpenPackages: () -> Void
  /// Opens the full search sheet — the cross-section search, as opposed to the
  /// field here which filters this section.
  var onOpenSearch: (() -> Void)?

  private var packageCount: Int { model.store.categories(kind: kind).count }
  /// Both come from the store, which counts them off `pages` and memoises the
  /// result. They used to filter `allItems` here — twice, on every render of
  /// this card, and `allItems` is now deliberately capped for Home's rails, so
  /// reading it would have under-reported a real library badly.
  private var loadedCount: Int { model.store.loadedCount(kind: kind) }
  private var readyCount: Int { model.store.readyCount(kind: kind) }

  private var sectionLabel: String {
    switch kind {
    case "live": model.strings("فهرس القنوات", "LIVE TV INDEX")
    case "series": model.strings("فهرس المسلسلات", "SERIES INDEX")
    default: model.strings("فهرس الأفلام", "MOVIES INDEX")
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x4) {
      header
      stats
      searchField
      openButton
    }
    .padding(NovaSpacing.x5)
    .novaGlassPanel(cornerRadius: NovaRadius.xl)
    .novaCinematicEdge(cornerRadius: NovaRadius.xl)
    .padding(.horizontal, NovaSpacing.gutter)
  }

  private var header: some View {
    HStack(alignment: .top) {
      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        Text(sectionLabel)
          .font(NovaFont.badge)
          .tracking(1.2)
          .foregroundStyle(Nova.gold)
        Text(model.strings("كل الحزم", "All list packages"))
          .font(NovaFont.title)
          .foregroundStyle(Nova.paper)
        Text(model.strings(
          "الحزم المتوفرة من مزوّدك",
          "Channel packages available from your provider"
        ))
        .font(NovaFont.caption)
        .foregroundStyle(Nova.mist2)
        .fixedSize(horizontal: false, vertical: true)
      }
      Spacer(minLength: NovaSpacing.x3)
      Button(action: onOpenPackages) {
        Image(systemName: "square.grid.2x2")
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(Nova.paper)
          .frame(width: 40, height: 40)
          .background(Nova.panel2, in: RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)
    }
  }

  private var stats: some View {
    HStack(spacing: NovaSpacing.x2) {
      stat(packageCount, model.strings("حزمة", "packages"))
      stat(loadedCount, model.strings("عنصر", "loaded"))
      stat(readyCount, model.strings("جاهز", "ready"))
    }
  }

  private func stat(_ value: Int, _ caption: String) -> some View {
    VStack(spacing: 2) {
      Text(value.formatted(.number))
        .font(NovaFont.title)
        .foregroundStyle(Nova.paper)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      Text(caption)
        .font(NovaFont.badge)
        .foregroundStyle(Nova.mist2)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, NovaSpacing.x3)
    .background(Nova.panel.opacity(0.7), in: RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous))
    .overlay(
      RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)
        .strokeBorder(Nova.goldLine.opacity(0.35), lineWidth: 0.5)
    )
  }

  private var searchField: some View {
    HStack(spacing: NovaSpacing.x2) {
      Image(systemName: "magnifyingglass")
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(Nova.mist2)
      TextField(
        model.strings("صفِّ الحزم", "Filter packages"),
        text: $query
      )
      .font(NovaFont.body)
      .foregroundStyle(Nova.paper)
      .textInputAutocapitalization(.never)
      .autocorrectionDisabled()
      .submitLabel(.search)
      if !query.isEmpty {
        Button {
          query = ""
        } label: {
          Image(systemName: "xmark.circle.fill")
            .foregroundStyle(Nova.mist2)
        }
        .buttonStyle(.plain)
      } else if let onOpenSearch {
        // This field narrows the packages below. The button opens the item
        // search for this section — a different question, and deliberately a
        // different screen.
        Button(action: onOpenSearch) {
          Image(systemName: "arrow.up.left.and.arrow.down.right")
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(Nova.gold)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, NovaSpacing.x4)
    .padding(.vertical, NovaSpacing.x3)
    .background(Nova.panel.opacity(0.7), in: Capsule())
    .overlay(Capsule().strokeBorder(Nova.lineSoft, lineWidth: 0.5))
  }

  private var openButton: some View {
    Button(action: onOpenPackages) {
      HStack {
        Text(model.strings("افتح كل الحزم \(packageCount)", "Open all packages \(packageCount)"))
          .font(NovaFont.headline)
        Spacer(minLength: NovaSpacing.x3)
        Image(systemName: "arrow.forward")
          .font(.system(size: 14, weight: .bold))
      }
      .foregroundStyle(Nova.goldInk)
      .padding(.horizontal, NovaSpacing.x5)
      .padding(.vertical, NovaSpacing.x4)
      .frame(maxWidth: .infinity)
      .background(Nova.goldGradient, in: RoundedRectangle(cornerRadius: NovaRadius.lg, style: .continuous))
    }
    .buttonStyle(.plain)
  }
}

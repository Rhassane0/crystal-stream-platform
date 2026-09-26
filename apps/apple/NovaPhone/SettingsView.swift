import NovaDesign
import NovaKit
import SwiftUI

/// Settings also holds the library rows — Favourites and Recently watched live
/// here rather than taking up tabs of their own.
struct SettingsView: View {
  @Environment(NovaAppModel.self) private var model
  @State private var confirmsSignOut = false

  var body: some View {
    @Bindable var model = model

    return List {
      // `ItemListView` resolves its own items rather than being handed them.
      // A `NavigationLink`'s destination is built with the row, not when it is
      // tapped, so passing `model.library.watchHistory.map(\.item)` here decoded
      // the history out of `UserDefaults` on every render of this screen.
      Section(model.strings("المكتبة", "Library")) {
        NavigationLink {
          ItemListView(source: .favorites)
        } label: {
          Label(model.strings.favorites, systemImage: "heart.fill")
        }
        NavigationLink {
          ItemListView(source: .recent)
        } label: {
          Label(model.strings.recent, systemImage: "clock.arrow.circlepath")
        }
      }

      Section(model.strings("التشغيل", "Playback")) {
        Toggle(model.strings.autoResume, isOn: Binding(
          get: { model.library.autoResume },
          set: { model.library.autoResume = $0 }
        ))
        LabeledContent(model.strings("محرك التشغيل", "Playback engine")) {
          Text(PlaybackEngineFactory.isVLCAvailable ? "AVPlayer + VLC" : "AVPlayer")
            .foregroundStyle(Nova.mist2)
        }
        if !PlaybackEngineFactory.isVLCAvailable {
          Text(model.strings.vlcMissing)
            .font(NovaFont.caption)
            .foregroundStyle(Nova.mist2)
        }
      }

      Section(model.strings("العرض", "Appearance")) {
        Picker(model.strings.language, selection: $model.language) {
          Text("العربية").tag("ar")
          Text("English").tag("en")
        }
      }

      Section {
        Button(role: .destructive) {
          confirmsSignOut = true
        } label: {
          Label(model.strings.signOut, systemImage: "rectangle.portrait.and.arrow.right")
        }
        // Attached to the button, not to the `List`.
        //
        // A confirmation dialog anchors itself to the view it is a modifier on,
        // and recent iOS presents it as a popover with a tail. Hung off the
        // list it pointed at the list's top edge — floating over the Library
        // rows at the other end of the screen from the control that opened it.
        // On the button it appears where the button is, which is where someone
        // who just tapped it is looking.
        //
        // Signing out is not a small thing here: it forgets the playlist,
        // clears the on-disk catalogue, and takes favourites and watch history
        // with it — none of which come back.
        .confirmationDialog(
          model.strings("تسجيل الخروج من +نوفا؟", "Sign out of +Nova?"),
          isPresented: $confirmsSignOut,
          titleVisibility: .visible
        ) {
          Button(model.strings.signOut, role: .destructive) { model.store.signOut() }
          Button(model.strings("إلغاء", "Cancel"), role: .cancel) {}
        } message: {
          Text(model.strings(
            "سيتم نسيان قائمتك ومسح المفضلة وسجل المشاهدة على هذا الجهاز.",
            "Your playlist will be forgotten, and favourites and watch history on this device will be cleared."
          ))
        }
      } footer: {
        VStack(alignment: .leading, spacing: 4) {
          Text("+Nova \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
          if let error = model.configurationError {
            Text(error).foregroundStyle(Nova.alert)
          }
        }
        .font(NovaFont.badge)
        .foregroundStyle(Nova.mist2)
      }
    }
    .listStyle(.insetGrouped)
    .scrollContentBackground(.hidden)
    .novaGround()
    .navigationTitle(model.strings.settings)
  }
}

/// A plain list of items, used by Favourites and Recently watched.
///
/// A series opens its detail page; anything else plays, the same rule the rails
/// and search results follow.
struct ItemListView: View {
  @Environment(NovaAppModel.self) private var model

  enum Source { case favorites, recent }
  let source: Source

  @State private var route: BrowseRoute?

  private var title: String {
    switch source {
    case .favorites: model.strings.favorites
    case .recent: model.strings.recent
    }
  }

  private var items: [CatalogItem] {
    switch source {
    case .favorites: model.store.favoriteItems
    case .recent: model.library.watchHistory.map(\.item)
    }
  }

  var body: some View {
    ScrollView {
      CatalogGrid(
        items: items,
        // Nothing here pages: the list is exactly what is stored.
        state: CatalogStore.PageState(hasMore: false, state: .loaded),
        onSelect: open,
        onLoadMore: {}
      )
      .padding(.vertical, NovaSpacing.x4)
    }
    .novaGround()
    .navigationTitle(title)
    .toolbarTitleDisplayMode(.inline)
    .navigationDestination(item: $route) { BrowseView(route: $0) }
  }

  private func open(_ item: CatalogItem) {
    if item.kind == "series" {
      route = BrowseRoute(kind: "series", categoryId: nil, title: item.title, seriesId: item.id)
    } else {
      model.play(item)
    }
  }
}

import NovaDesign
import NovaKit
import SwiftUI

/// Settings also holds the library rows — Favourites and Recently watched live
/// here rather than taking up tabs of their own.
struct SettingsView: View {
  @Environment(NovaAppModel.self) private var model
  @State private var route: BrowseRoute?
  @State private var showsFavorites = false
  @State private var showsRecent = false

  var body: some View {
    @Bindable var model = model

    return List {
      Section(model.strings("المكتبة", "Library")) {
        NavigationLink {
          ItemListView(
            title: model.strings.favorites,
            items: model.store.favoriteItems
          )
        } label: {
          Label(model.strings.favorites, systemImage: "heart.fill")
        }
        NavigationLink {
          ItemListView(
            title: model.strings.recent,
            items: model.library.watchHistory.map(\.item)
          )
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
          model.store.signOut()
        } label: {
          Label(model.strings.signOut, systemImage: "rectangle.portrait.and.arrow.right")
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
struct ItemListView: View {
  @Environment(NovaAppModel.self) private var model
  let title: String
  let items: [CatalogItem]

  var body: some View {
    ScrollView {
      CatalogGrid(
        items: items,
        state: CatalogStore.PageState(),
        onSelect: { model.play($0) },
        onLoadMore: {}
      )
      .padding(.vertical, NovaSpacing.x4)
    }
    .novaGround()
    .navigationTitle(title)
    .toolbarTitleDisplayMode(.inline)
  }
}

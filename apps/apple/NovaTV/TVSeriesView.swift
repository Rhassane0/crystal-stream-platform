import NovaDesign
import NovaKit
import SwiftUI

struct TVSeriesView: View {
  @Environment(NovaAppModel.self) private var model

  let seriesId: String
  let title: String

  @State private var season: Int?
  @FocusState private var focusedEpisode: String?

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: NovaSpacing.x5) {
        NovaSectionHeader(title: title)
          .padding(.leading, NovaSpacing.gutter)

        if let detail = model.store.currentSeries, !detail.episodes.isEmpty {
          seasonRow(detail)
          episodeGrid(detail)
        } else if model.store.currentSeries == nil {
          ProgressView().tint(Nova.gold).frame(maxWidth: .infinity).padding(.top, NovaSpacing.x8)
        } else {
          NovaStatusView(symbol: "rectangle.stack", title: model.strings.nothingHere)
        }
      }
      .padding(.vertical, NovaSpacing.x7)
      .padding(.trailing, NovaSpacing.gutter)
    }
    .scrollClipDisabled()
    .task(id: seriesId) {
      await model.store.openSeries(id: seriesId)
      season = model.store.currentSeries?.seasons.first
    }
  }

  private func seasonRow(_ detail: SeriesDetail) -> some View {
    ScrollView(.horizontal) {
      HStack(spacing: NovaSpacing.x3) {
        ForEach(detail.seasons, id: \.self) { value in
          let isSelected = (season ?? detail.seasons.first) == value
          Button {
            season = value
          } label: {
            Text(model.strings("الموسم \(value)", "Season \(value)"))
              .font(NovaFont.caption)
              .foregroundStyle(isSelected ? Nova.goldInk : Nova.paper)
              .padding(.horizontal, NovaSpacing.x5)
              .padding(.vertical, NovaSpacing.x3)
              .background {
                if isSelected { Capsule().fill(Nova.goldGradient) }
                else { Capsule().fill(Nova.panel.opacity(0.7)) }
              }
          }
          .buttonStyle(NovaCardButtonStyle())
        }
      }
      .padding(.horizontal, NovaSpacing.gutter)
      .padding(.vertical, NovaSpacing.x3)
    }
    .scrollClipDisabled()
    .focusSection()
  }

  private func episodeGrid(_ detail: SeriesDetail) -> some View {
    let current = season ?? detail.seasons.first ?? 0
    return LazyVGrid(
      columns: [GridItem(.adaptive(minimum: 420, maximum: 620), spacing: NovaSpacing.x4)],
      alignment: .leading,
      spacing: NovaSpacing.x4
    ) {
      ForEach(detail.episodes(inSeason: current)) { episode in
        Button {
          model.play(episode: episode, seriesTitle: title)
        } label: {
          HStack(spacing: NovaSpacing.x4) {
            Text("\(episode.episode)")
              .font(NovaFont.title)
              .foregroundStyle(Nova.gold)
              .frame(width: 72)
            VStack(alignment: .leading, spacing: 4) {
              Text(episode.title)
                .font(NovaFont.headline)
                .foregroundStyle(Nova.paper)
                .lineLimit(1)
              if let description = episode.description, !description.isEmpty {
                Text(description)
                  .font(NovaFont.caption)
                  .foregroundStyle(Nova.mist2)
                  .lineLimit(2)
              }
            }
            Spacer(minLength: 0)
            Image(systemName: "play.circle.fill")
              .font(.system(size: 34))
              .foregroundStyle(Nova.gold)
          }
          .padding(NovaSpacing.x4)
          .novaGlassPanel(cornerRadius: NovaRadius.lg)
        }
        .buttonStyle(NovaCardButtonStyle())
        .focused($focusedEpisode, equals: episode.id)
      }
    }
    .padding(.leading, NovaSpacing.gutter)
    .focusSection()
  }
}

struct TVConnectView: View {
  @Environment(NovaAppModel.self) private var model

  @State private var method = 0
  @State private var email = ""
  @State private var password = ""
  @State private var host = ""
  @State private var username = ""
  @State private var providerPassword = ""
  @State private var playlistURL = ""
  @State private var isWorking = false
  @State private var errorMessage: String?

  var body: some View {
    VStack(spacing: NovaSpacing.x6) {
      NovaWordmarkTV(size: 72)
      Text(model.strings.connectSubtitle)
        .font(NovaFont.body)
        .foregroundStyle(Nova.mist)

      Picker("", selection: $method) {
        Text(model.strings.novaAccount).tag(0)
        Text(model.strings.xtream).tag(1)
        Text(model.strings.m3u).tag(2)
      }
      .pickerStyle(.segmented)
      .frame(maxWidth: 760)

      VStack(spacing: NovaSpacing.x3) {
        switch method {
        case 0:
          TextField(model.strings.email, text: $email)
          SecureField(model.strings.password, text: $password)
        case 1:
          TextField(model.strings.host, text: $host)
          TextField(model.strings.username, text: $username)
          SecureField(model.strings.password, text: $providerPassword)
        default:
          TextField(model.strings.playlistURL, text: $playlistURL)
        }
      }
      .textFieldStyle(.plain)
      .font(NovaFont.body)
      .frame(maxWidth: 760)

      Button {
        Task { await submit() }
      } label: {
        Text(isWorking ? model.strings.connecting : model.strings.connect)
          .frame(maxWidth: 360)
      }
      .buttonStyle(.novaProminent)
      .disabled(isWorking)

      if let message = errorMessage ?? model.store.statusMessage {
        Text(message)
          .font(NovaFont.caption)
          .foregroundStyle(Nova.alert)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .padding(.horizontal, NovaSpacing.x8)
  }

  private func submit() async {
    isWorking = true
    errorMessage = nil
    defer { isWorking = false }
    do {
      switch method {
      case 0:
        try await model.store.signIn(email: email, password: password)
      case 1:
        await model.store.loadPersonalXtream(host: host, username: username, password: providerPassword)
      default:
        await model.store.loadPersonalM3U(url: playlistURL)
      }
    } catch {
      errorMessage = error.localizedDescription
    }
  }
}

struct TVSettingsView: View {
  @Environment(NovaAppModel.self) private var model

  var body: some View {
    @Bindable var model = model

    return ScrollView {
      VStack(alignment: .leading, spacing: NovaSpacing.x5) {
        NovaSectionHeader(title: model.strings.settings)

        Toggle(model.strings.autoResume, isOn: Binding(
          get: { model.library.autoResume },
          set: { model.library.autoResume = $0 }
        ))
        .font(NovaFont.body)

        Picker(model.strings.language, selection: $model.language) {
          Text("العربية").tag("ar")
          Text("English").tag("en")
        }
        .pickerStyle(.segmented)
        .frame(maxWidth: 520)

        LabeledContent(model.strings("محرك التشغيل", "Playback engine")) {
          Text(PlaybackEngineFactory.isVLCAvailable ? "AVPlayer + VLC" : "AVPlayer")
        }
        .font(NovaFont.body)
        .foregroundStyle(Nova.mist)

        Button(model.strings.signOut) {
          model.store.signOut()
        }
        .buttonStyle(.novaGlass)
      }
      .frame(maxWidth: 900, alignment: .leading)
      .padding(.leading, NovaSpacing.gutter)
      .padding(.vertical, NovaSpacing.x7)
    }
  }
}

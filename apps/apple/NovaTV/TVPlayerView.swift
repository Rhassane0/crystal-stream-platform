import AVFoundation
import NovaDesign
import NovaKit
import SwiftUI

/// The TV player, built around the Siri Remote idioms: the play/pause button,
/// swipe to scrub on demand content, and a transport row in its own focus
/// section. Live hides the scrubber and the skips entirely.
struct TVPlayerView: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  @State private var showsChrome = true
  @State private var chromeTask: Task<Void, Never>?
  @State private var scrubPosition: Double?
  @FocusState private var focusedControl: Control?

  private enum Control: Hashable { case playPause, back, forward, audio, subtitles, retry }

  private var isLive: Bool { model.playback.request?.isLive ?? false }

  var body: some View {
    ZStack {
      Color.black.ignoresSafeArea()

      TVVideoSurface(controller: model.playback)
        .ignoresSafeArea()

      if model.playback.isBuffering {
        ProgressView().tint(Nova.gold).scaleEffect(1.6)
      }

      if case .failed(let failure) = model.playback.state {
        NovaStatusView(
          symbol: "exclamationmark.triangle",
          title: model.strings.somethingWentWrong,
          message: model.playback.isUnplayableWithoutVLC ? model.strings.vlcMissing : failure.message,
          actionTitle: model.strings.retry,
          action: { model.playback.retry() }
        )
        .frame(maxWidth: 900)
        .padding(NovaSpacing.x7)
        .novaGlassPanel(cornerRadius: NovaRadius.xl)
      }

      if showsChrome { chrome.transition(.opacity) }
    }
    .onAppear { scheduleHide() }
    .onDisappear {
      chromeTask?.cancel()
      model.stopPlayback()
    }
    .onExitCommand { dismiss() }
    // The Siri Remote's play/pause button works whether or not the chrome is up.
    .onPlayPauseCommand { model.playback.togglePlayPause() }
    .onMoveCommand { _ in reveal() }
  }

  private var chrome: some View {
    VStack {
      HStack(spacing: NovaSpacing.x4) {
        VStack(alignment: .leading, spacing: NovaSpacing.x2) {
          Text(model.playback.request?.title ?? "")
            .font(NovaFont.title)
            .foregroundStyle(Nova.paper)
            .lineLimit(1)
          if isLive { NovaLivePill(text: model.strings.liveBadge) }
        }
        Spacer()
      }
      .padding(NovaSpacing.x7)

      Spacer()

      VStack(spacing: NovaSpacing.x4) {
        if !isLive { scrubber }
        transportRow
      }
      .padding(NovaSpacing.x7)
      .background {
        LinearGradient(colors: [.clear, .black.opacity(0.85)], startPoint: .top, endPoint: .bottom)
          .ignoresSafeArea()
      }
    }
  }

  private var scrubber: some View {
    VStack(spacing: NovaSpacing.x2) {
      GeometryReader { geometry in
        let fraction = model.playback.duration > 0
          ? (scrubPosition ?? model.playback.position) / model.playback.duration
          : 0
        ZStack(alignment: .leading) {
          Capsule().fill(Nova.panel2)
          Capsule().fill(Nova.goldGradient)
            .frame(width: geometry.size.width * min(max(fraction, 0), 1))
        }
      }
      .frame(height: 8)
      // Playback time runs left to right in both languages.
      .environment(\.layoutDirection, .leftToRight)

      HStack {
        Text(timecode(scrubPosition ?? model.playback.position))
        Spacer()
        Text(timecode(model.playback.duration))
      }
      .font(NovaFont.caption)
      .foregroundStyle(Nova.mist)
      .environment(\.layoutDirection, .leftToRight)
    }
  }

  private var transportRow: some View {
    HStack(spacing: NovaSpacing.x5) {
      if !isLive {
        control(.back, symbol: "gobackward.10") { model.playback.skip(by: -10) }
      }
      control(.playPause, symbol: model.playback.state == .playing ? "pause.fill" : "play.fill", isPrimary: true) {
        model.playback.togglePlayPause()
      }
      if !isLive {
        control(.forward, symbol: "goforward.10") { model.playback.skip(by: 10) }
      }
      if !model.playback.audioTracks.isEmpty {
        control(.audio, symbol: "waveform") { cycleAudio() }
      }
      if !model.playback.subtitleTracks.isEmpty {
        control(.subtitles, symbol: "captions.bubble") { cycleSubtitles() }
      }
      control(.retry, symbol: "arrow.clockwise") { model.playback.retry() }
    }
    // One focus section so Left/Right walks the transport instead of escaping.
    .focusSection()
  }

  private func control(
    _ id: Control, symbol: String, isPrimary: Bool = false, action: @escaping () -> Void
  ) -> some View {
    Button {
      action()
      scheduleHide()
    } label: {
      Image(systemName: symbol)
        .font(.system(size: isPrimary ? 34 : 26, weight: .semibold))
        .foregroundStyle(isPrimary ? Nova.goldInk : Nova.paper)
        .frame(width: isPrimary ? 104 : 84, height: isPrimary ? 104 : 84)
        .background {
          if isPrimary { Circle().fill(Nova.goldGradient) }
          else { Circle().fill(Nova.panel.opacity(0.8)) }
        }
    }
    .buttonStyle(NovaCardButtonStyle())
    .focused($focusedControl, equals: id)
  }

  private func cycleAudio() {
    // Skip VLCKit's "Disable" entry: cycling into it silences playback with no
    // obvious way back, which is the same trap the phone's picker avoids.
    let tracks = model.playback.audioTracks.filter { $0.id >= 0 }
    guard !tracks.isEmpty else { return }
    let index = tracks.firstIndex(where: \.isSelected) ?? -1
    model.playback.selectAudio(tracks[(index + 1) % tracks.count].id)
  }

  private func cycleSubtitles() {
    let tracks = model.playback.subtitleTracks
    guard !tracks.isEmpty else { return }
    let index = tracks.firstIndex(where: \.isSelected) ?? -1
    let next = index + 1
    model.playback.selectSubtitle(next >= tracks.count ? -1 : tracks[next].id)
  }

  private func reveal() {
    withAnimation(.easeInOut(duration: 0.2)) { showsChrome = true }
    scheduleHide()
  }

  private func scheduleHide() {
    chromeTask?.cancel()
    chromeTask = Task {
      try? await Task.sleep(for: .seconds(5))
      guard !Task.isCancelled else { return }
      withAnimation(.easeInOut(duration: 0.3)) { showsChrome = false }
    }
  }

  private func timecode(_ value: TimeInterval) -> String {
    guard value.isFinite, value > 0 else { return "0:00" }
    let total = Int(value)
    let hours = total / 3600, minutes = (total % 3600) / 60, seconds = total % 60
    return hours > 0
      ? String(format: "%d:%02d:%02d", hours, minutes, seconds)
      : String(format: "%d:%02d", minutes, seconds)
  }
}

struct TVVideoSurface: UIViewRepresentable {
  let controller: PlaybackController

  func makeUIView(context: Context) -> TVPlayerSurfaceView { TVPlayerSurfaceView() }

  func updateUIView(_ view: TVPlayerSurfaceView, context: Context) {
    view.attach(controller.engine)
  }
}

final class TVPlayerSurfaceView: UIView {
  private var playerLayer: AVPlayerLayer?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  func attach(_ engine: (any PlaybackEngine)?) {
    if let avEngine = engine as? AVFoundationPlaybackEngine {
      if playerLayer == nil {
        let layer = AVPlayerLayer()
        layer.videoGravity = .resizeAspect
        self.layer.addSublayer(layer)
        playerLayer = layer
      }
      playerLayer?.player = avEngine.player
      return
    }

    playerLayer?.player = nil

    #if canImport(VLCKit) || canImport(TVVLCKit)
    if let vlcEngine = engine as? VLCPlaybackEngine {
      vlcEngine.mediaPlayer.drawable = self
    }
    #endif
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    playerLayer?.frame = bounds
  }
}

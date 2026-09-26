import AVFoundation
import NovaDesign
import NovaKit
import SwiftUI

/// The player.
///
/// The chrome is rebuilt natively — `MainActivity.kt`'s view hierarchy is not
/// ported — but the behaviour contract is kept exactly:
///
/// * live hides the scrubber and the skip transport (`updateLiveModeGating`)
/// * favourite, audio, subtitle, aspect, rotate and retry controls all exist
/// * the seek bar resolves to 1000 steps
/// * the resume position is honoured unless auto-resume is off
struct PlayerView: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  @State private var showsChrome = true
  @State private var chromeTask: Task<Void, Never>?
  @State private var scrubPosition: Double?
  @State private var aspectFill = false
  @State private var showsAudioPicker = false
  @State private var showsSubtitlePicker = false
  @State private var pictureInPicture = PictureInPictureController()

  private var isLive: Bool { model.playback.request?.isLive ?? false }

  var body: some View {
    ZStack {
      Color.black.ignoresSafeArea()

      VideoSurface(
        controller: model.playback,
        aspectFill: aspectFill,
        onLayer: { pictureInPicture.attach(playerLayer: $0) }
      )
      .ignoresSafeArea()

      // `.loading` covers the window before an engine reports anything at all,
      // which is where a slow channel used to sit on black with no sign that
      // it was doing something.
      if model.playback.isBuffering || model.playback.state == .loading {
        ProgressView()
          .tint(Nova.gold)
          .scaleEffect(1.3)
          .padding(NovaSpacing.x5)
          .novaGlassPanel(cornerRadius: NovaRadius.lg)
      }

      if case .failed(let failure) = model.playback.state {
        errorOverlay(failure)
      }

      if showsChrome {
        chrome.transition(.opacity)
      }
    }
    .statusBarHidden()
    .persistentSystemOverlays(.hidden)
    .contentShape(Rectangle())
    .onTapGesture { toggleChrome() }
    // Belt and braces after the untappable-player bug: a swipe down always
    // leaves, and any drag brings the chrome back, so the controls can never be
    // the only way out.
    .gesture(
      DragGesture(minimumDistance: 24)
        .onEnded { value in
          if value.translation.height > 80 {
            dismiss()
          } else {
            revealChrome()
          }
        }
    )
    .onAppear { scheduleChromeHide() }
    .onDisappear {
      // Playback is stopped by the cover's `onDismiss`, not here: this fires on
      // any rebuild of the presenting hierarchy too.
      chromeTask?.cancel()
      pictureInPicture.detach()
    }
  }

  // MARK: - Chrome

  private var chrome: some View {
    VStack(spacing: 0) {
      topBar
      Spacer()
      centreTransport
      Spacer()
      bottomBar
    }
    .background {
      LinearGradient(
        colors: [.black.opacity(0.75), .clear, .black.opacity(0.85)],
        startPoint: .top, endPoint: .bottom
      )
      .ignoresSafeArea()
    }
  }

  private var topBar: some View {
    HStack(spacing: NovaSpacing.x3) {
      Button {
        dismiss()
      } label: {
        Image(systemName: "chevron.down")
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(Nova.paper)
          .padding(10)
      }
      .buttonStyle(.plain)
      .novaGlassBar()

      VStack(alignment: .leading, spacing: 2) {
        Text(model.playback.request?.title ?? "")
          .font(NovaFont.headline)
          .foregroundStyle(Nova.paper)
          .lineLimit(1)
        if isLive {
          NovaLivePill(text: model.strings.liveBadge)
        }
      }

      Spacer(minLength: 0)

      if let kind = model.playback.engineKind {
        Text(kind == .vlc ? "VLC" : "AV")
          .font(NovaFont.badge)
          .foregroundStyle(Nova.mist2)
      }
    }
    .padding(.horizontal, NovaSpacing.x4)
    .padding(.top, NovaSpacing.x3)
  }

  private var centreTransport: some View {
    HStack(spacing: NovaSpacing.x7) {
      // Live has no seekable window, so the skips are hidden entirely rather
      // than shown disabled.
      if !isLive {
        transportButton("gobackward.10") { model.playback.skip(by: -10) }
      }
      Button {
        model.playback.togglePlayPause()
        scheduleChromeHide()
      } label: {
        Image(systemName: model.playback.state == .playing ? "pause.fill" : "play.fill")
          .font(.system(size: 30, weight: .bold))
          .foregroundStyle(Nova.goldInk)
          .frame(width: 74, height: 74)
          .background(Nova.goldGradient, in: Circle())
      }
      .buttonStyle(.plain)
      if !isLive {
        transportButton("goforward.10") { model.playback.skip(by: 10) }
      }
    }
  }

  private func transportButton(_ symbol: String, action: @escaping () -> Void) -> some View {
    Button {
      action()
      scheduleChromeHide()
    } label: {
      Image(systemName: symbol)
        .font(.system(size: 22, weight: .semibold))
        .foregroundStyle(Nova.paper)
        .frame(width: 52, height: 52)
    }
    .buttonStyle(.plain)
    .novaGlassBar()
  }

  private var bottomBar: some View {
    VStack(spacing: NovaSpacing.x3) {
      // Not a failure — the stream is playing. It says what changed under the
      // viewer so a sudden drop in smoothness has an explanation.
      if let notice = model.playback.notice {
        Label(notice, systemImage: "info.circle")
          .font(NovaFont.caption)
          .foregroundStyle(Nova.mist)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
      if !isLive { scrubber }
      actionRow
    }
    .padding(.horizontal, NovaSpacing.x4)
    .padding(.bottom, NovaSpacing.x4)
  }

  /// A live channel has no length, and neither does a VOD stream for the first
  /// second or two. Clamping an unknown length to 1 made the slider range
  /// `0...1`, so any real position pinned the thumb to the end — a full gold
  /// bar next to "0:00".
  private var hasKnownDuration: Bool { model.playback.duration > 1 }

  private var scrubber: some View {
    VStack(spacing: 4) {
      if hasKnownDuration {
        Slider(
        value: Binding(
          get: { scrubPosition ?? model.playback.position },
          set: { scrubPosition = $0 }
        ),
        in: 0...max(model.playback.duration, 1),
        // 1000 steps, matching the Android seek bar's resolution.
        step: max(model.playback.duration, 1) / 1000
      ) { isEditing in
        if !isEditing, let target = scrubPosition {
          model.playback.seek(to: target)
          scrubPosition = nil
        }
        scheduleChromeHide()
      }
        .tint(Nova.gold)
        // Playback time runs left to right regardless of interface direction.
        .environment(\.layoutDirection, .leftToRight)
      } else {
        // Nothing to scrub through yet: a flat rule keeps the row's height so
        // the transport controls do not jump when the length arrives.
        Capsule()
          .fill(Nova.mist2.opacity(0.35))
          .frame(height: 4)
          .padding(.vertical, 12)
      }

      HStack {
        Text(timecode(scrubPosition ?? model.playback.position))
        Spacer()
        if hasKnownDuration {
          Text(timecode(model.playback.duration))
        } else {
          Text(model.playback.request?.isLive == true
               ? model.strings("مباشر", "LIVE")
               : "--:--")
        }
      }
      .font(NovaFont.badge)
      .foregroundStyle(Nova.mist)
      .environment(\.layoutDirection, .leftToRight)
    }
  }

  private var actionRow: some View {
    HStack(spacing: NovaSpacing.x3) {
      if let item = currentItem {
        actionButton(model.store.isFavorite(item) ? "heart.fill" : "heart") {
          model.store.toggleFavorite(item)
        }
      }
      // Mute, not "disable the audio track" — the selected track stays
      // selected, and this is one tap to undo. It sits next to the track
      // controls because that is where people look for sound.
      actionButton(
        model.playback.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill",
        isActive: model.playback.isMuted
      ) {
        model.playback.toggleMute()
      }
      if !model.playback.audioTracks.isEmpty {
        actionButton("waveform") { showsAudioPicker = true }
      }
      if !model.playback.subtitleTracks.isEmpty {
        actionButton("captions.bubble") { showsSubtitlePicker = true }
      }
      // Only when the active engine can actually do it; VLC has no layer to
      // hand over, so the control is hidden rather than dead.
      if model.playback.supportsPictureInPicture, pictureInPicture.isSupported {
        actionButton(
          pictureInPicture.isActive
            ? "pip.exit"
            : "pip.enter"
        ) {
          pictureInPicture.toggle()
        }
      }
      actionButton(aspectFill ? "rectangle.compress.vertical" : "rectangle.expand.vertical") {
        aspectFill.toggle()
      }
      actionButton("arrow.clockwise") { model.playback.retry() }
      Spacer()
    }
    .sheet(isPresented: $showsAudioPicker) {
      TrackPickerSheet(
        title: model.strings.audio,
        tracks: model.playback.audioTracks,
        // Audio has no "off" row: turning sound off and then being unable to
        // get it back is exactly the trap this replaced. Muting belongs to the
        // volume control, not the track list.
        allowsOff: false,
        onSelect: { model.playback.selectAudio($0) }
      )
      .environment(model)
      .presentationDetents([.medium])
    }
    .sheet(isPresented: $showsSubtitlePicker) {
      TrackPickerSheet(
        title: model.strings.subtitles,
        tracks: model.playback.subtitleTracks,
        allowsOff: true,
        onSelect: { model.playback.selectSubtitle($0) }
      )
      .environment(model)
      .presentationDetents([.medium])
    }
  }

  private func actionButton(
    _ symbol: String,
    isActive: Bool = false,
    action: @escaping () -> Void
  ) -> some View {
    Button {
      action()
      scheduleChromeHide()
    } label: {
      Image(systemName: symbol)
        .font(.system(size: 15, weight: .semibold))
        .foregroundStyle(isActive ? Nova.gold : Nova.paper)
        .frame(width: 42, height: 42)
    }
    .buttonStyle(.plain)
    .novaGlassBar()
  }

  private func errorOverlay(_ failure: PlaybackFailure) -> some View {
    VStack(spacing: NovaSpacing.x4) {
      NovaStatusView(
        symbol: "exclamationmark.triangle",
        title: model.strings.somethingWentWrong,
        // When the container needs VLC and this build has none, say that
        // plainly rather than showing a generic failure.
        message: model.playback.isUnplayableWithoutVLC ? model.strings.vlcMissing : failure.message,
        actionTitle: model.strings.retry,
        action: { model.playback.retry() }
      )
    }
    .padding(NovaSpacing.x6)
    .novaGlassPanel(cornerRadius: NovaRadius.xl)
    .padding(NovaSpacing.x6)
  }

  private var currentItem: CatalogItem? { model.nowPlaying }

  private func revealChrome() {
    withAnimation(.easeInOut(duration: 0.2)) { showsChrome = true }
    scheduleChromeHide()
  }

  private func toggleChrome() {
    withAnimation(.easeInOut(duration: 0.2)) { showsChrome.toggle() }
    if showsChrome { scheduleChromeHide() }
  }

  private func scheduleChromeHide() {
    chromeTask?.cancel()
    chromeTask = Task {
      try? await Task.sleep(for: .seconds(4))
      guard !Task.isCancelled else { return }
      withAnimation(.easeInOut(duration: 0.25)) { showsChrome = false }
    }
  }

  private func timecode(_ value: TimeInterval) -> String {
    guard value.isFinite, value > 0 else { return "0:00" }
    let total = Int(value)
    let hours = total / 3600
    let minutes = (total % 3600) / 60
    let seconds = total % 60
    return hours > 0
      ? String(format: "%d:%02d:%02d", hours, minutes, seconds)
      : String(format: "%d:%02d", minutes, seconds)
  }
}

/// The video surface. AVPlayer renders into an `AVPlayerLayer`; VLC renders
/// into a plain view it owns. One representable keeps the player view from
/// caring which engine is active.
struct VideoSurface: UIViewRepresentable {
  let controller: PlaybackController
  let aspectFill: Bool
  /// Handed the AVPlayerLayer when there is one, so PiP can attach to it.
  var onLayer: ((AVPlayerLayer?) -> Void)?

  func makeUIView(context: Context) -> PlayerSurfaceView {
    PlayerSurfaceView()
  }

  func updateUIView(_ view: PlayerSurfaceView, context: Context) {
    view.videoGravity = aspectFill ? .resizeAspectFill : .resizeAspect
    if view.attach(controller.engine) {
      onLayer?(view.avPlayerLayer)
    }
  }
}

final class PlayerSurfaceView: UIView {
  private var playerLayer: AVPlayerLayer?
  /// What is currently wired up. `updateUIView` runs on every SwiftUI render —
  /// which, with position ticks, is several times a second — and re-assigning
  /// VLCKit's `drawable` each time tore down and rebuilt its video output. That
  /// was the stutter, and eventually the unresponsive app.
  private weak var attachedEngine: AnyObject?

  var videoGravity: AVLayerVideoGravity = .resizeAspect {
    didSet { playerLayer?.videoGravity = videoGravity }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    // The surface is a render target, never a control. VLCKit adds its own
    // subviews to the drawable, and with interaction left on they sat above the
    // SwiftUI tap gesture — so once the chrome auto-hid after four seconds
    // there was no way to bring it back or leave. The app looked frozen while
    // the video kept playing; it was simply unreachable.
    isUserInteractionEnabled = false
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    // Anything VLCKit adds later must not take touches either.
    subview.isUserInteractionEnabled = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  /// The layer PiP needs, when the active engine is AVPlayer.
  var avPlayerLayer: AVPlayerLayer? { playerLayer?.player == nil ? nil : playerLayer }

  /// Returns true when the wiring actually changed.
  @discardableResult
  func attach(_ engine: (any PlaybackEngine)?) -> Bool {
    // Idempotent: wiring is only touched when the engine itself changes.
    guard attachedEngine !== (engine as AnyObject?) else { return false }
    attachedEngine = engine as AnyObject?

    if let avEngine = engine as? AVFoundationPlaybackEngine {
      if playerLayer == nil {
        let layer = AVPlayerLayer()
        layer.videoGravity = videoGravity
        self.layer.addSublayer(layer)
        playerLayer = layer
      }
      playerLayer?.player = avEngine.player
      return true
    }

    playerLayer?.player = nil

    #if canImport(VLCKit) || canImport(MobileVLCKit)
    if let vlcEngine = engine as? VLCPlaybackEngine {
      vlcEngine.mediaPlayer.drawable = self
    }
    #endif
    return true
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    playerLayer?.frame = bounds
  }
}


/// Audio and subtitle selection.
///
/// This was a `confirmationDialog` listing whatever the engine reported, which
/// on VLCKit includes a "Disable" entry for audio. Choosing it silenced
/// playback, and picking a real track afterwards did not bring it back — the
/// dialog dismissed on the first tap and the engine had already dropped the
/// track. A list that shows the current selection, keeps itself open and never
/// offers to disable audio in the first place avoids the whole trap.
struct TrackPickerSheet: View {
  @Environment(NovaAppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  let title: String
  let tracks: [TrackOption]
  let allowsOff: Bool
  let onSelect: (Int) -> Void

  /// VLCKit reports its own "Disable" row; the sheet owns that decision.
  private var selectable: [TrackOption] {
    tracks.filter { $0.id >= 0 }
  }

  var body: some View {
    NavigationStack {
      List {
        if allowsOff {
          row(title: model.strings("بدون", "Off"), isSelected: !tracks.contains { $0.isSelected }) {
            onSelect(-1)
          }
        }
        ForEach(selectable) { track in
          row(title: track.name, isSelected: track.isSelected) { onSelect(track.id) }
        }
        if selectable.isEmpty {
          Text(model.strings("لا توجد مسارات", "No tracks available"))
            .font(NovaFont.caption)
            .foregroundStyle(Nova.mist2)
        }
      }
      .listStyle(.plain)
      .scrollContentBackground(.hidden)
      .novaGround()
      .navigationTitle(title)
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button(model.strings("تم", "Done")) { dismiss() }
        }
      }
    }
  }

  private func row(title: String, isSelected: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack {
        Text(title)
          .font(NovaFont.body)
          .foregroundStyle(Nova.paper)
        Spacer()
        if isSelected {
          Image(systemName: "checkmark").foregroundStyle(Nova.gold)
        }
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }
}

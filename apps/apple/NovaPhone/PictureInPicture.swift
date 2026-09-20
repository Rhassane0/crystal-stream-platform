import AVKit
import NovaDesign
import NovaKit
import SwiftUI

/// Picture in Picture.
///
/// PiP is built on `AVPictureInPictureController`, which needs an
/// `AVPlayerLayer` — so it works for HLS and MP4 through AVPlayer, and is
/// genuinely impossible for a VLC-backed MPEG-TS channel, which renders into a
/// plain view with no layer to hand over. The control is therefore hidden
/// rather than disabled when the active engine is VLC; a dead button that never
/// explains itself is worse than no button.
///
/// The `audio` and `picture-in-picture` background modes in Info.plist are what
/// let playback continue once the app is no longer frontmost.
@MainActor
@Observable
final class PictureInPictureController: NSObject {
  private(set) var isSupported = false
  private(set) var isActive = false

  private var controller: AVPictureInPictureController?

  /// Called by the video surface whenever the layer it owns changes.
  func attach(playerLayer: AVPlayerLayer?) {
    guard let playerLayer, AVPictureInPictureController.isPictureInPictureSupported() else {
      controller = nil
      isSupported = false
      return
    }
    // Re-creating the controller for the same layer would drop an active session.
    guard controller?.playerLayer !== playerLayer else { return }

    let controller = AVPictureInPictureController(playerLayer: playerLayer)
    controller?.delegate = self
    controller?.canStartPictureInPictureAutomaticallyFromInline = true
    self.controller = controller
    isSupported = controller != nil
  }

  func toggle() {
    guard let controller else { return }
    if controller.isPictureInPictureActive {
      controller.stopPictureInPicture()
    } else {
      controller.startPictureInPicture()
    }
  }

  func detach() {
    controller = nil
    isSupported = false
    isActive = false
  }
}

// The delegate callbacks arrive on the main thread; `@preconcurrency` states
// that without forcing every method to be nonisolated and hop.
extension PictureInPictureController: @preconcurrency AVPictureInPictureControllerDelegate {
  func pictureInPictureControllerDidStartPictureInPicture(_ controller: AVPictureInPictureController) {
    isActive = true
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    isActive = false
  }

  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    failedToStartPictureInPictureWithError error: any Error
  ) {
    isActive = false
  }
}

import NovaDesign
import NovaKit
import SwiftUI

@main
struct NovaTVApp: App {
  @State private var model = NovaAppModel()

  init() {
    NovaFont.registerBundledFonts()
    // Hands the MPEG-TS engine to NovaKit. Without VLCKit this is a no-op and
    // live falls back to asking the provider for HLS.
    MainActor.assumeIsolated { registerNovaVLCEngineIfAvailable() }
  }

  var body: some Scene {
    WindowGroup {
      TVRootView()
        .environment(model)
        // Rebuild the whole hierarchy when the language changes.
        //
        // Switching `layoutDirection` on a hierarchy that is already on screen
        // leaves UIKit-backed content (the Settings List in particular) with a
        // stale horizontal flip: the screen renders mirrored, glyphs and all,
        // until the app is relaunched. Re-keying on the language forces a fresh
        // tree with the correct direction from the start, which is what
        // relaunching was doing by hand.
        .id(model.language)
        .preferredColorScheme(.dark)
        .tint(Nova.gold)
        .task {
          NovaIntentBridge.shared.attach(model)
          if await model.loadDebugPlaylistIfRequested() { return }
          // tvOS has no background refresh, so the catalog refreshes here.
          await model.store.restore()
        }
    }
  }
}

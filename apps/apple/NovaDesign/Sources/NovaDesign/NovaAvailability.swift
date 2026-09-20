import SwiftUI

/// Wrappers for chrome that only exists on iOS/tvOS 26.
///
/// The app's floor is iOS 17, so every 26-only refinement is opt-in at runtime.
/// Keeping the `#available` checks here rather than in the screens means view
/// code reads the same on both paths, and there is one place to delete from
/// when the floor eventually rises.
public extension View {

  /// Softens the top scroll edge so a full-bleed hero fades under the status
  /// bar instead of ending on a hard line. Below 26 the hero simply runs to the
  /// edge, which is what the Android build does anyway.
  @ViewBuilder
  func novaSoftTopEdge() -> some View {
    if #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) {
      self.scrollEdgeEffectStyle(.soft, for: .top)
    } else {
      self
    }
  }

  /// Bleeds artwork colour into the safe area around it.
  @ViewBuilder
  func novaBackgroundExtension() -> some View {
    if #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) {
      self.backgroundExtensionEffect()
    } else {
      self
    }
  }

  /// Collapses the search field into the toolbar until it is tapped.
  @ViewBuilder
  func novaMinimizedSearch() -> some View {
    #if os(iOS)
    if #available(iOS 26.0, *) {
      self.searchToolbarBehavior(.minimize)
    } else {
      self
    }
    #else
    self
    #endif
  }

  /// Shrinks the tab bar out of the way while scrolling down a long list.
  @ViewBuilder
  func novaMinimizingTabBar() -> some View {
    #if os(iOS)
    if #available(iOS 26.0, *) {
      self.tabBarMinimizeBehavior(.onScrollDown)
    } else {
      self
    }
    #else
    self
    #endif
  }
}

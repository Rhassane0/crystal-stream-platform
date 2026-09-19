# iOS and tvOS SwiftUI architecture

**Superseded by [`ios-tvos-implementation-plan.md`](./ios-tvos-implementation-plan.md).**

That document is the plan of record for the iOS phone and Apple TV apps: what
the Android apps actually are, the decisions already settled (native SwiftUI,
a shared `NovaKit` Swift package, a two-engine player), the phase order, and
the pitfalls.

This file previously described the port at a high level. Two of its claims were
wrong or incomplete and are corrected in the new plan:

- It implied the Android phone app was Jetpack Compose. It is a WebView shell —
  the design lives in `apps/android/app/src/main/assets/` as HTML/CSS/JS.
- It mapped `Media3/ExoPlayer → AVPlayer` as if that were free. Live streams are
  raw MPEG-TS, which AVPlayer cannot play at all. See §6 of the new plan.

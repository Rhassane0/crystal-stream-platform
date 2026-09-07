# iOS and tvOS SwiftUI architecture

The managed Crystal Stream backend is platform-neutral HTTP/JSON. A SwiftUI client can reuse device bootstrap/activation, player sessions, catalog/index/page endpoints, series details, EPG, heartbeats, and performance telemetry without changing the backend contract.

Android UI and platform libraries cannot be linked directly into SwiftUI. The iOS/tvOS client needs native equivalents:

| Android | iOS / tvOS |
| --- | --- |
| Jetpack Compose / WebView shell | SwiftUI (preferred) or WKWebView during migration |
| OkHttp + kotlinx.serialization | URLSession + Codable |
| Media3 / ExoPlayer | AVPlayer / AVPlayerViewController |
| Room | SwiftData/Core Data, or SQLite via GRDB |
| WorkManager | BGTaskScheduler and foreground refresh tasks |
| Android Keystore | Keychain / Secure Enclave-backed storage |
| Picture-in-Picture APIs | AVPictureInPictureController |

Personal Xtream and direct-M3U mode currently runs directly on Android in Kotlin and bypasses the Crystal Stream API. For iOS there are two viable paths:

1. Reimplement the provider-neutral Xtream/M3U client, streaming parser, cache, pagination, and URL policy in Swift. This preserves direct device-to-provider traffic.
2. Extract the Kotlin provider/catalog logic into Kotlin Multiplatform and expose an iOS framework. UI and playback remain SwiftUI/AVPlayer. This reduces duplicated parsing logic but adds KMP build and interop complexity.

Start with the managed backend flow in native SwiftUI, because all contracts are already reusable. Add personal Xtream/M3U second, ideally behind protocol-based services so Swift and Android behavior can be tested against the same provider fixtures and contract cases.

Do not send personal IPTV credentials through the Crystal Stream backend merely to avoid implementing the Swift provider client; that would change the privacy and scaling model of personal-playlist mode.

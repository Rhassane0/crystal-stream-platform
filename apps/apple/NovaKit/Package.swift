// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "NovaKit",
  defaultLocalization: "ar",
  // iOS 17 is the floor: the state layer is built on the Observation framework
  // (@Observable / @Bindable), which does not back-deploy. Everything newer —
  // Liquid Glass, the value-based Tab API, the scroll edge effects — is gated
  // with #available so an iOS 17 device gets a working app with a plainer
  // treatment. macOS is here only so the contract tests run on the host.
  platforms: [.iOS(.v17), .tvOS(.v17), .macOS(.v14)],
  products: [
    .library(name: "NovaKit", targets: ["NovaKit"])
  ],
  targets: [
    .target(
      name: "NovaKit",
      swiftSettings: [.swiftLanguageMode(.v6)]
    ),
    .testTarget(
      name: "NovaKitTests",
      dependencies: ["NovaKit"],
      resources: [.copy("Fixtures")],
      swiftSettings: [.swiftLanguageMode(.v6)]
    ),
  ]
)

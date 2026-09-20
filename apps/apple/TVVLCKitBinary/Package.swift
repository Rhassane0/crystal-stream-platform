// swift-tools-version: 6.2
import PackageDescription

// TVVLCKit (tvOS), vendored as a local binary target.
// See MobileVLCKit/Package.swift for why the two platforms are separate
// packages rather than one package with two products.
let package = Package(
  name: "TVVLCKitBinary",
  platforms: [.tvOS(.v17)],
  products: [
    .library(name: "TVVLCKitBinary", targets: ["TVVLCKit"])
  ],
  targets: [
    .binaryTarget(name: "TVVLCKit", path: "Frameworks/TVVLCKit.xcframework")
  ]
)

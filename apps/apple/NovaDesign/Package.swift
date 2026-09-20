// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "NovaDesign",
  defaultLocalization: "ar",
  platforms: [.iOS(.v17), .tvOS(.v17), .macOS(.v14)],
  products: [
    .library(name: "NovaDesign", targets: ["NovaDesign"])
  ],
  dependencies: [
    .package(path: "../NovaKit")
  ],
  targets: [
    .target(
      name: "NovaDesign",
      dependencies: ["NovaKit"],
      swiftSettings: [.swiftLanguageMode(.v6)]
    )
  ]
)

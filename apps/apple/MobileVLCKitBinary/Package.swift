// swift-tools-version: 6.2
import PackageDescription

// MobileVLCKit (iOS), vendored as a local binary target.
//
// Deliberately its own package, separate from the tvOS one. A single package
// holding both xcframeworks fails to load in Xcode when the destination is an
// iPhone: the tvOS binary target has no iOS slice, the package graph is
// rejected for that platform, and *both* products vanish — Xcode reports
// "Couldn't load project VLCKitBinary" and "Missing package product
// 'MobileVLCKitBinary'". One package per platform keeps every target in it
// buildable for whatever is being built.
//
// Not a remote dependency on github.com/videolan/VLCKit because its
// binaryTarget is hosted on download.videolan.org, which is unreachable from
// some networks; an unfetchable remote binary target fails resolution and
// breaks the whole project. Populate Frameworks/ with Scripts/fetch-vlckit.sh.
//
// Licence: LGPL-2.1-or-later, dynamically linked. VLCKitBinary/COPYING.txt must
// ship in the app's acknowledgements.
let package = Package(
  name: "MobileVLCKitBinary",
  platforms: [.iOS(.v17)],
  products: [
    .library(name: "MobileVLCKitBinary", targets: ["MobileVLCKit"])
  ],
  targets: [
    .binaryTarget(name: "MobileVLCKit", path: "Frameworks/MobileVLCKit.xcframework")
  ]
)

# Application distribution

## Android and Android TV

Production builds can be distributed through Google Play and as a signed APK from the website. Direct APK releases require:

- the same protected signing identity for every update;
- a versioned download manifest;
- SHA-256 checksum and file size shown on the website;
- HTTPS only;
- rollback-safe release storage;
- an in-app update check that never installs without user consent.

Signing keys and keystores must not be stored in Git or on the public web server.

## iOS and Apple TV

A public IPA file cannot normally be installed by arbitrary Middle East customers from a website. Valid routes are the App Store, TestFlight for beta testing, Ad Hoc distribution for a limited registered-device list, or Enterprise distribution only for an organization's internal employees. These mechanisms must not be presented as public sideloading.

The customer downloads page should therefore link iPhone/iPad and Apple TV users to the App Store. An IPA artifact may exist privately for CI, testing, and approved distribution workflows, but it should not be advertised as a generally installable download.

Apple builds, signing, TestFlight uploads, and tvOS testing require macOS with Xcode.

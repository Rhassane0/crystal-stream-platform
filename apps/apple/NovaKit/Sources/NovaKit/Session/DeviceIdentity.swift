import CryptoKit
import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Stable per-installation identity.
///
/// Deliberately **not** `identifierForVendor`: IDFV resets once every app from
/// the vendor is uninstalled, which orphans the device row server-side and
/// burns a slot against `plans.max_devices`. A UUID generated once and kept in
/// the Keychain survives reinstall, which is the behaviour the API expects.
public struct DeviceIdentity: Sendable, Hashable {
  public let installationId: String
  public let platform: String
  public let name: String
  public let appVersion: String?
  public let osVersion: String?

  public init(
    installationId: String, platform: String, name: String,
    appVersion: String? = nil, osVersion: String? = nil
  ) {
    self.installationId = installationId
    self.platform = platform
    self.name = name
    self.appVersion = appVersion
    self.osVersion = osVersion
  }

  public var bootstrapRequest: DeviceBootstrapRequest {
    DeviceBootstrapRequest(
      installationId: installationId, platform: platform, name: name,
      appVersion: appVersion, osVersion: osVersion
    )
  }

  public func mobileSessionRequest(subscriptionId: String? = nil) -> MobileSessionRequest {
    MobileSessionRequest(
      installationId: installationId, platform: platform, name: name,
      appVersion: appVersion, osVersion: osVersion, subscriptionId: subscriptionId
    )
  }

  /// `ios` on iPhone/iPad, `tvos` on Apple TV. The API branches on this and on
  /// nothing else — the two platforms share all 15 endpoints.
  public static var currentPlatform: String {
    #if os(tvOS)
    "tvos"
    #else
    "ios"
    #endif
  }

  /// Resolves the identity, generating and storing the installation id on first
  /// launch. Idempotent: later calls return the stored id.
  public static func resolve(keychain: Keychain, bundle: Bundle = .main) -> DeviceIdentity {
    let installationId: String
    if let stored = keychain.string(forKey: KeychainKey.installationId), !stored.isEmpty {
      installationId = stored
    } else {
      installationId = UUID().uuidString
      try? keychain.set(installationId, forKey: KeychainKey.installationId)
    }
    return DeviceIdentity(
      installationId: installationId,
      platform: currentPlatform,
      name: deviceName,
      appVersion: bundle.infoDictionary?["CFBundleShortVersionString"] as? String,
      osVersion: operatingSystemVersion
    )
  }

  static var deviceName: String {
    #if canImport(UIKit)
    return MainActor.assumeIsolated { UIDevice.current.name }
    #else
    return ProcessInfo.processInfo.hostName
    #endif
  }

  static var operatingSystemVersion: String {
    let version = ProcessInfo.processInfo.operatingSystemVersion
    let number = "\(version.majorVersion).\(version.minorVersion).\(version.patchVersion)"
    #if os(tvOS)
    return "tvOS \(number)"
    #elseif os(iOS)
    return "iOS \(number)"
    #else
    return number
    #endif
  }
}

// MARK: - Local derivation

/// Port of `DeviceIdentityProvider.derive` (`app/.../device/DeviceIdentity.kt`).
///
/// The virtual MAC and device key are derived on-device from the installation
/// id rather than invented by the server, so the same installation always
/// presents the same identity. The API test asserts the same fixture values —
/// changing the domain string or the byte ranges breaks that contract.
public struct DerivedDeviceIdentity: Sendable, Hashable {
  public let installationId: String
  public let virtualMac: String
  public let deviceKey: String

  public init(installationId: String, virtualMac: String, deviceKey: String) {
    self.installationId = installationId
    self.virtualMac = virtualMac
    self.deviceKey = deviceKey
  }

  public enum Failure: LocalizedError, Equatable {
    case invalidInstallationId
    public var errorDescription: String? { "Invalid installation ID" }
  }

  private static let identityDomain = "crystal-stream-device-v1|"

  public static func derive(installationId: String) throws -> DerivedDeviceIdentity {
    guard (8...256).contains(installationId.count) else { throw Failure.invalidInstallationId }

    let digest = Array(SHA256.hash(data: Data("\(identityDomain)\(installationId)".utf8)))
    var macBytes = Array(digest[0..<6])
    // Set the locally-administered bit and clear the multicast bit, so the
    // address is a valid unicast MAC that can never collide with real hardware.
    macBytes[0] = (macBytes[0] & 0xFE) | 0x02
    let virtualMac = macBytes.map { String(format: "%02X", $0) }.joined(separator: ":")

    let keyHex = digest[6..<14].map { String(format: "%02X", $0) }.joined()
    let groups = stride(from: 0, to: keyHex.count, by: 4).map { offset -> String in
      let start = keyHex.index(keyHex.startIndex, offsetBy: offset)
      let end = keyHex.index(start, offsetBy: 4, limitedBy: keyHex.endIndex) ?? keyHex.endIndex
      return String(keyHex[start..<end])
    }
    return DerivedDeviceIdentity(
      installationId: installationId,
      virtualMac: virtualMac,
      deviceKey: "CS-" + groups.joined(separator: "-")
    )
  }

  public var deviceSessionRequest: DeviceSessionRequest {
    DeviceSessionRequest(virtualMac: virtualMac, deviceKey: deviceKey)
  }
}

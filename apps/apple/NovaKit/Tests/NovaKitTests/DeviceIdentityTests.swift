import Foundation
import Testing
@testable import NovaKit

/// Mirrors `DeviceIdentityProviderTest.kt`, including the shared contract
/// fixture the API test asserts against. If these two values ever change, the
/// Swift and Kotlin clients have diverged and devices will not match server-side.
@Suite("Device identity")
struct DeviceIdentityTests {

  @Test("identity is stable and formatted for the same device id")
  func identityIsStable() throws {
    let first = try DerivedDeviceIdentity.derive(installationId: "android-id-demo-123456")
    let second = try DerivedDeviceIdentity.derive(installationId: "android-id-demo-123456")

    #expect(first == second)
    #expect(first.virtualMac.wholeMatch(of: /^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/) != nil)
    #expect(first.deviceKey.wholeMatch(of: /^CS-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/) != nil)

    // The locally-administered bit is set and the multicast bit is clear.
    let firstOctet = UInt8(first.virtualMac.prefix(2), radix: 16)!
    #expect(firstOctet & 0b11 == 0b10)

    // Shared contract fixture — the Kotlin test and the API test assert these.
    #expect(first.virtualMac == "7A:91:BD:DD:7C:EB")
    #expect(first.deviceKey == "CS-2705-7720-440B-ABF7")
  }

  @Test("different device ids do not share identity")
  func differentIdsDiffer() throws {
    let first = try DerivedDeviceIdentity.derive(installationId: "android-id-demo-123456")
    let second = try DerivedDeviceIdentity.derive(installationId: "android-id-demo-654321")

    #expect(first.virtualMac != second.virtualMac)
    #expect(first.deviceKey != second.deviceKey)
  }

  @Test("an installation id that is too short is rejected")
  func rejectsShortIds() {
    #expect(throws: DerivedDeviceIdentity.Failure.invalidInstallationId) {
      try DerivedDeviceIdentity.derive(installationId: "short")
    }
  }
}

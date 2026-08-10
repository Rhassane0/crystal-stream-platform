package com.example.mediaplayer.device

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceIdentityProviderTest {
  @Test
  fun `identity is stable and formatted for the same Android ID`() {
    val first = DeviceIdentityProvider.derive("android-id-demo-123456")
    val second = DeviceIdentityProvider.derive("android-id-demo-123456")

    assertEquals(first, second)
    assertTrue(first.virtualMac.matches(Regex("^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$")))
    assertTrue(first.deviceKey.matches(Regex("^CS-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$")))
    assertEquals(0b10, first.virtualMac.substring(0, 2).toInt(16) and 0b11)
    // Shared contract fixture: the API test asserts the same values.
    assertEquals("7A:91:BD:DD:7C:EB", first.virtualMac)
    assertEquals("CS-2705-7720-440B-ABF7", first.deviceKey)
  }

  @Test
  fun `different Android IDs do not share identity`() {
    val first = DeviceIdentityProvider.derive("android-id-demo-123456")
    val second = DeviceIdentityProvider.derive("android-id-demo-654321")

    assertNotEquals(first.virtualMac, second.virtualMac)
    assertNotEquals(first.deviceKey, second.deviceKey)
  }
}

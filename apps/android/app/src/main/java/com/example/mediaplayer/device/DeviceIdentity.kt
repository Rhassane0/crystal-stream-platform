package com.example.mediaplayer.device

import android.content.Context
import android.provider.Settings
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID

data class DeviceIdentity(
  val installationId: String,
  val virtualMac: String,
  val deviceKey: String,
)

object DeviceIdentityProvider {
  private const val IDENTITY_DOMAIN = "crystal-stream-device-v1|"
  private const val FALLBACK_PREFERENCES = "crystal_stream_installation"
  private const val FALLBACK_KEY = "fallback_installation_id"

  fun fromContext(context: Context): DeviceIdentity {
    val androidId = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ANDROID_ID,
    )
    val installationId = androidId?.takeIf { it.length >= 8 } ?: fallbackId(context)
    return derive(installationId)
  }

  fun derive(installationId: String): DeviceIdentity {
    require(installationId.length in 8..256) { "Invalid installation ID" }
    val digest = MessageDigest.getInstance("SHA-256")
      .digest("$IDENTITY_DOMAIN$installationId".toByteArray(Charsets.UTF_8))
    val macBytes = digest.copyOfRange(0, 6)
    macBytes[0] = ((macBytes[0].toInt() and 0xFE) or 0x02).toByte()
    val virtualMac = macBytes.joinToString(":") {
      String.format(Locale.ROOT, "%02X", it.toInt() and 0xFF)
    }
    val keyHex = digest.copyOfRange(6, 14).joinToString("") {
      String.format(Locale.ROOT, "%02X", it.toInt() and 0xFF)
    }
    val deviceKey = "CS-${keyHex.chunked(4).joinToString("-")}"
    return DeviceIdentity(installationId, virtualMac, deviceKey)
  }

  private fun fallbackId(context: Context): String {
    val preferences = context.getSharedPreferences(
      FALLBACK_PREFERENCES,
      Context.MODE_PRIVATE,
    )
    return preferences.getString(FALLBACK_KEY, null) ?: UUID.randomUUID().toString().also {
      preferences.edit().putString(FALLBACK_KEY, it).apply()
    }
  }
}

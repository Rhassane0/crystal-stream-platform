package com.example.mediaplayer.tv

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject
import com.mediaplayer.core.model.IptvPreviewRequest

data class StoredAuthSession(
  val accessToken: String,
  val refreshToken: String,
  val expiresAtEpochSeconds: Long,
)

class SecureAuthSessionStore(context: Context) {
  private val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

  fun save(session: StoredAuthSession) {
    val payload = JSONObject()
      .put("access_token", session.accessToken)
      .put("refresh_token", session.refreshToken)
      .put("expires_at", session.expiresAtEpochSeconds)
      .toString()
      .encodeToByteArray()
    val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, getOrCreateKey()) }
    val encrypted = cipher.doFinal(payload)
    val encoded = Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)
    preferences.edit().putString(SESSION_KEY, encoded).apply()
  }

  fun load(): StoredAuthSession? {
    val encoded = preferences.getString(SESSION_KEY, null) ?: return null
    return runCatching {
      val combined = Base64.decode(encoded, Base64.NO_WRAP)
      require(combined.size > IV_SIZE_BYTES)
      val iv = combined.copyOfRange(0, IV_SIZE_BYTES)
      val ciphertext = combined.copyOfRange(IV_SIZE_BYTES, combined.size)
      val cipher = Cipher.getInstance(TRANSFORMATION).apply {
        init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_SIZE_BITS, iv))
      }
      val payload = JSONObject(cipher.doFinal(ciphertext).decodeToString())
      StoredAuthSession(
        accessToken = payload.getString("access_token"),
        refreshToken = payload.getString("refresh_token"),
        expiresAtEpochSeconds = payload.getLong("expires_at"),
      )
    }.getOrElse {
      clear()
      null
    }
  }

  fun clear() {
    preferences.edit().remove(SESSION_KEY).apply()
  }

  fun saveProvider(request: IptvPreviewRequest) {
    val payload = JSONObject()
      .put("type", request.type)
      .put("host", request.host)
      .put("username", request.username)
      .put("password", request.password)
      .put("url", request.url)
      .toString()
      .encodeToByteArray()
    preferences.edit().putString(PROVIDER_KEY, encrypt(payload)).apply()
  }

  fun loadProvider(): IptvPreviewRequest? = preferences.getString(PROVIDER_KEY, null)?.let { encoded ->
    runCatching {
      val payload = JSONObject(decrypt(encoded).decodeToString())
      IptvPreviewRequest(
        type = payload.getString("type"),
        host = payload.optString("host").takeIf(String::isNotBlank),
        username = payload.optString("username").takeIf(String::isNotBlank),
        password = payload.optString("password").takeIf(String::isNotBlank),
        url = payload.optString("url").takeIf(String::isNotBlank),
      )
    }.getOrElse {
      preferences.edit().remove(PROVIDER_KEY).apply()
      null
    }
  }

  fun clearProvider() {
    preferences.edit().remove(PROVIDER_KEY).apply()
  }

  private fun encrypt(payload: ByteArray): String {
    val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, getOrCreateKey()) }
    return Base64.encodeToString(cipher.iv + cipher.doFinal(payload), Base64.NO_WRAP)
  }

  private fun decrypt(encoded: String): ByteArray {
    val combined = Base64.decode(encoded, Base64.NO_WRAP)
    require(combined.size > IV_SIZE_BYTES)
    val cipher = Cipher.getInstance(TRANSFORMATION).apply {
      init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_SIZE_BITS, combined.copyOfRange(0, IV_SIZE_BYTES)))
    }
    return cipher.doFinal(combined.copyOfRange(IV_SIZE_BYTES, combined.size))
  }

  private fun getOrCreateKey(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (keyStore.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(
        KeyGenParameterSpec.Builder(
          KEY_ALIAS,
          KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .setRandomizedEncryptionRequired(true)
          .build(),
      )
      generateKey()
    }
  }

  companion object {
    private const val PREFERENCES_NAME = "crystal_secure_auth"
    private const val SESSION_KEY = "encrypted_session"
    private const val PROVIDER_KEY = "encrypted_provider"
    private const val KEY_ALIAS = "crystal_stream_auth_session_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_SIZE_BYTES = 12
    private const val TAG_SIZE_BITS = 128
  }
}

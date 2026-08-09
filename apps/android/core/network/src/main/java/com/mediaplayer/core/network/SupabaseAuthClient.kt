package com.mediaplayer.core.network

import com.mediaplayer.core.model.SupabaseSession
import java.io.IOException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class SupabaseAuthClient(
  baseUrl: String,
  private val publishableKey: String,
  allowLocalHttp: Boolean = false,
  private val client: OkHttpClient = OkHttpClient(),
) {
  private val baseUri = EndpointPolicy.requireAllowed(baseUrl, allowLocalHttp)
  private val json = Json { ignoreUnknownKeys = true }

  fun signInWithPassword(email: String, password: String): SupabaseSession {
    val body = buildJsonObject {
      put("email", email.trim())
      put("password", password)
    }
    return requestSession("password", body.toString())
  }

  fun refreshSession(refreshToken: String): SupabaseSession {
    val body = buildJsonObject { put("refresh_token", refreshToken) }
    return requestSession("refresh_token", body.toString())
  }

  fun signOut(accessToken: String) {
    requireConfigured()
    val request = Request.Builder()
      .url(baseUri.resolve("/auth/v1/logout").toURL())
      .post(ByteArray(0).toRequestBody(null))
      .header("apikey", publishableKey)
      .header("Authorization", "Bearer $accessToken")
      .build()

    client.newCall(request).execute().use { response ->
      if (!response.isSuccessful) throw ApiException(response.code)
    }
  }

  private fun requestSession(grantType: String, payload: String): SupabaseSession {
    requireConfigured()
    val request = Request.Builder()
      .url(baseUri.resolve("/auth/v1/token?grant_type=$grantType").toURL())
      .post(payload.toRequestBody(JSON_MEDIA_TYPE))
      .header("apikey", publishableKey)
      .header("Accept", "application/json")
      .build()

    client.newCall(request).execute().use { response ->
      if (!response.isSuccessful) throw ApiException(response.code)
      val responseBody = response.body ?: throw IOException("Empty authentication response")
      return json.decodeFromString(SupabaseSession.serializer(), responseBody.string())
    }
  }

  private fun requireConfigured() {
    require(publishableKey.isNotBlank()) { "Supabase publishable key is not configured" }
  }

  companion object {
    private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
  }
}

package com.mediaplayer.core.network

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SupabaseAuthClientTest {
  @Test
  fun `sign-in refresh rotation and logout send the required credentials`() {
    val requests = mutableListOf<CapturedRequest>()
    val httpClient = OkHttpClient.Builder()
      .addInterceptor { chain ->
        val request = chain.request()
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        requests += CapturedRequest(
          path = request.url.encodedPath,
          query = request.url.query,
          authorization = request.header("Authorization"),
          apiKey = request.header("apikey"),
          body = buffer.readUtf8(),
        )
        val isLogout = request.url.encodedPath.endsWith("/logout")
        Response.Builder()
          .request(request)
          .protocol(Protocol.HTTP_1_1)
          .code(if (isLogout) 204 else 200)
          .message("test")
          .body(
            (if (isLogout) "" else SESSION_RESPONSE)
              .toResponseBody("application/json".toMediaType()),
          )
          .build()
      }
      .build()
    val client = SupabaseAuthClient(
      "https://auth.example.test",
      "publishable-key",
      client = httpClient,
    )

    val signedIn = client.signInWithPassword(" customer@example.test ", "password")
    val refreshed = client.refreshSession(signedIn.refreshToken)
    client.signOut(refreshed.accessToken)

    assertEquals("access-2", signedIn.accessToken)
    assertEquals("/auth/v1/token", requests[0].path)
    assertEquals("grant_type=password", requests[0].query)
    assertTrue(requests[0].body.contains("customer@example.test"))
    assertEquals("grant_type=refresh_token", requests[1].query)
    assertTrue(requests[1].body.contains("refresh-2"))
    assertEquals("Bearer access-2", requests[2].authorization)
    assertTrue(requests.all { it.apiKey == "publishable-key" })
  }

  private data class CapturedRequest(
    val path: String,
    val query: String?,
    val authorization: String?,
    val apiKey: String?,
    val body: String,
  )

  companion object {
    private const val SESSION_RESPONSE =
      "{\"access_token\":\"access-2\",\"refresh_token\":\"refresh-2\",\"expires_in\":3600,\"token_type\":\"bearer\"}"
  }
}

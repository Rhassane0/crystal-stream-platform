package com.mediaplayer.core.network

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Test

class BackendApiClientTest {
  @Test
  fun `short catalog responses are read without requiring the full size limit`() {
    val responseJson = """
      {
        "provider": "xtream",
        "fetchedAt": "2026-08-10T12:00:00.000Z",
        "categories": [{"id":"1","name":"Live","kind":"live"}],
        "items": [{"id":"10","title":"Channel 10","kind":"live","categoryId":"1"}]
      }
    """.trimIndent()
    val client = OkHttpClient.Builder()
      .addInterceptor { chain ->
        Response.Builder()
          .request(chain.request())
          .protocol(Protocol.HTTP_1_1)
          .code(200)
          .message("OK")
          .body(responseJson.toResponseBody("application/json".toMediaType()))
          .build()
      }
      .build()

    val catalog = BackendApiClient(
      "http://10.0.2.2:3002",
      allowLocalHttp = true,
      client = client,
    ).getConfiguredDebugIptvPreview()

    assertEquals("xtream", catalog.provider)
    assertEquals(1, catalog.categories.size)
    assertEquals("Channel 10", catalog.items.single().title)
  }
}

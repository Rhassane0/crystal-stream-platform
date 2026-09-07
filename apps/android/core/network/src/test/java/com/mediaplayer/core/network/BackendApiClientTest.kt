package com.mediaplayer.core.network

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.Assert.assertThrows

class BackendApiClientTest {
  @Test
  fun `short catalog responses are read without requiring the full size limit`() {
    var previewHeader: String? = null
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
        previewHeader = chain.request().header("X-Crystal-Preview-Key")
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
      previewKey = "temporary-staging-preview-key-1234",
    ).getConfiguredDebugIptvPreview()

    assertEquals("xtream", catalog.provider)
    assertEquals(1, catalog.categories.size)
    assertEquals("Channel 10", catalog.items.single().title)
    assertEquals("temporary-staging-preview-key-1234", previewHeader)
  }

  @Test
  fun `catalog search is encoded and scoped to the requested kind`() {
    var requestedKind: String? = null
    var requestedSearch: String? = null
    val client = OkHttpClient.Builder()
      .addInterceptor { chain ->
        requestedKind = chain.request().url.queryParameter("kind")
        requestedSearch = chain.request().url.queryParameter("search")
        Response.Builder()
          .request(chain.request())
          .protocol(Protocol.HTTP_1_1)
          .code(200)
          .message("OK")
          .body("{\"provider\":\"xtream\",\"fetchedAt\":\"2026-08-10T12:00:00.000Z\"}".toResponseBody("application/json".toMediaType()))
          .build()
      }
      .build()

    val arabicMovies = "\u0623\u0641\u0644\u0627\u0645 \u0639\u0631\u0628\u064a\u0629"
    BackendApiClient(
      "https://api.example",
      client = client,
    ).getCatalog("player-token", kind = "vod", search = "  $arabicMovies  ")

    assertEquals("vod", requestedKind)
    assertEquals(arabicMovies, requestedSearch)
  }

  @Test
  fun `catalog preparing response is exposed as retryable status instead of decoded as a catalog`() {
    val client = OkHttpClient.Builder()
      .addInterceptor { chain ->
        Response.Builder()
          .request(chain.request())
          .protocol(Protocol.HTTP_1_1)
          .code(202)
          .message("Accepted")
          .body("{\"status\":\"preparing\",\"retryAfterSeconds\":3}".toResponseBody("application/json".toMediaType()))
          .build()
      }
      .build()

    val error = assertThrows(ApiException::class.java) {
      BackendApiClient("https://api.example", client = client).getCatalog("player-token")
    }
    assertEquals(202, error.statusCode)
  }
}

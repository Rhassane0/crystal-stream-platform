package com.mediaplayer.core.network

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class PersonalIptvClientTest {
  @Test
  fun `normalizes copied Xtream fields without provider-specific rules`() {
    val request = optimizePersonalPlaylistRequest(
      com.mediaplayer.core.model.IptvPreviewRequest(
        type = "xtream",
        host = "  http://provider.example:80/ ",
        username = " customer ",
        password = " password-token\r\n",
      ),
    )

    assertEquals("http://provider.example:80", request.host)
    assertEquals("customer", request.username)
    assertEquals("password-token", request.password)
  }

  @Test
  fun `promotes copied get php M3U links to Xtream requests`() {
    val request = optimizePersonalPlaylistRequest(
      com.mediaplayer.core.model.IptvPreviewRequest(
        type = "m3u",
        url = "<http://provider.example:80/get.php?username=test-user\\&amp;password=test-pass\\&type=m3u\\_plus\\&output=ts>",
      ),
    )

    assertEquals("xtream", request.type)
    assertEquals("http://provider.example:80", request.host)
    assertEquals("test-user", request.username)
    assertEquals("test-pass", request.password)
    assertNull(request.url)
  }

  @Test
  fun `promotes RTL clipboard URLs containing invisible direction markers`() {
    val request = optimizePersonalPlaylistRequest(
      com.mediaplayer.core.model.IptvPreviewRequest(
        type = "m3u",
        url = "\u200fhttp://provider.example:80/get.php?\u200eusername=test-user&\u200fpassword=test-pass&type=m3u_plus&output=mpegts\u200e",
      ),
    )

    assertEquals("xtream", request.type)
    assertEquals("http://provider.example:80", request.host)
    assertEquals("test-user", request.username)
    assertEquals("test-pass", request.password)
  }

  @Test
  fun `promotes M3U URLs copied as Markdown links`() {
    val request = optimizePersonalPlaylistRequest(
      com.mediaplayer.core.model.IptvPreviewRequest(
        type = "m3u",
        url = "[provider link](http://provider.example/get.php?username=test-user\\&password=test-pass\\&type=m3u\\_plus\\&output=ts)",
      ),
    )

    assertEquals("xtream", request.type)
    assertEquals("http://provider.example", request.host)
    assertEquals("test-user", request.username)
    assertEquals("test-pass", request.password)
  }

  @Test
  fun `keeps ordinary M3U links normalized`() {
    val request = optimizePersonalPlaylistRequest(
      com.mediaplayer.core.model.IptvPreviewRequest(
        type = "m3u",
        url = "<https://provider.example/list.m3u?token=one\\&format=ts>",
      ),
    )

    assertEquals("m3u", request.type)
    assertEquals("https://provider.example/list.m3u?token=one&format=ts", request.url)
    assertNotNull(request.url)
  }

  @Test
  fun `streams large M3U input in bounded insertion batches`() {
    val client = PersonalIptvClient(allowCleartext = true)
    val playlist = buildString {
      appendLine("#EXTM3U")
      repeat(1_201) { index ->
        appendLine("#EXTINF:-1 group-title=\"News\",Channel $index")
        appendLine("https://media.example/live/$index.ts")
      }
    }
    val batchSizes = mutableListOf<Int>()

    val total = client.parseM3uInBatches(
      playlist,
      "https://provider.example/list.m3u".toHttpUrl(),
    ) { batch -> batchSizes += batch.size }

    assertEquals(1_201, total)
    assertEquals(listOf(500, 500, 201), batchSizes)
  }

  @Test
  fun `parses direct M3U entries without sending them through the platform API`() {
    val client = PersonalIptvClient(allowCleartext = true)

    val items = client.parseM3u(
      """
        #EXTM3U
        #EXTINF:-1 tvg-id="news-1" tvg-name="News One" tvg-logo="https://img.example/news.png" group-title="News",News fallback
        /live/customer/token/101.ts
        #EXTINF:-1 group-title="Movies",Movie One
        http://media.example/movie/customer/token/202.mp4
      """.trimIndent(),
      "http://provider.example:8080/get.php?username=customer&password=token".toHttpUrl(),
    )

    assertEquals(2, items.size)
    assertEquals("News One", items[0].title)
    assertEquals("News", items[0].categoryId)
    assertEquals("http://provider.example:8080/live/customer/token/101.ts", items[0].streamUrl)
    assertEquals("live", items[0].kind)
    assertEquals("vod", items[1].kind)
  }

  @Test
  fun `keeps M3U series entries in the series catalogue`() {
    val client = PersonalIptvClient(allowCleartext = true)
    val items = client.parseM3u(
      """
        #EXTM3U
        #EXTINF:-1 group-title="Drama",Episode one
        http://provider.example/series/customer/secret/42.mkv
      """.trimIndent(),
      "http://provider.example/list.m3u".toHttpUrl(),
    )

    assertEquals("series", items.single().kind)
    assertEquals("Drama", items.single().categoryId)
  }

  @Test
  fun `ignores unsupported playlist schemes and malformed logos`() {
    val client = PersonalIptvClient(allowCleartext = true)

    val items = client.parseM3u(
      """
        #EXTM3U
        #EXTINF:-1 tvg-logo="javascript:alert(1)",Unsafe scheme
        file:///sdcard/video.ts
        #EXTINF:-1 tvg-logo="not a url",Playable
        https://media.example/live.ts
      """.trimIndent(),
      "https://provider.example/list.m3u".toHttpUrl(),
    )

    assertEquals(1, items.size)
    assertEquals("Playable", items.single().title)
    assertNull(items.single().logoUrl)
  }

  @Test
  fun `production policy requires HTTPS while staging debug can use HTTP providers`() {
    assertThrows(IllegalArgumentException::class.java) {
      PersonalIptvClient(allowCleartext = false)
        .validatePersonalUrl("http://provider.example:8080")
    }

    PersonalIptvClient(allowCleartext = true)
      .validatePersonalUrl("http://provider.example:8080")
  }

  @Test
  fun `rejects embedded URL user info`() {
    assertThrows(IllegalArgumentException::class.java) {
      PersonalIptvClient(allowCleartext = true)
        .validatePersonalUrl("https://user:password@provider.example")
    }
  }
  @Test
  fun `retries a pasted https playlist over http only for scheme-shaped failures`() {
    val m3u = com.mediaplayer.core.model.IptvPreviewRequest(
      type = "m3u",
      url = "https://provider.example/playlist.m3u?user=a&pass=b",
    )
    assertEquals(
      "http://provider.example/playlist.m3u?user=a&pass=b",
      cleartextFallback(m3u, PlaylistProviderHttpException(521))?.url,
    )
    val xtream = com.mediaplayer.core.model.IptvPreviewRequest(
      type = "xtream",
      host = "HTTPS://provider.example:8080",
      username = "customer",
      password = "secret",
    )
    val downgraded = cleartextFallback(xtream, java.io.IOException("wrapped", javax.net.ssl.SSLHandshakeException("bad")))
    assertEquals("http://provider.example:8080", downgraded?.host)
    assertEquals("customer", downgraded?.username)
    assertEquals("secret", downgraded?.password)
    assertNotNull(cleartextFallback(xtream, java.net.ConnectException("refused")))
    // Credentials rejected, slow servers and http links are left alone.
    assertNull(cleartextFallback(xtream, PlaylistProviderHttpException(403)))
    assertNull(cleartextFallback(xtream, PlaylistProviderHttpException(503)))
    assertNull(cleartextFallback(xtream, java.net.SocketTimeoutException("timeout")))
    assertNull(cleartextFallback(xtream.copy(host = "http://provider.example"), PlaylistProviderHttpException(521)))
  }
}

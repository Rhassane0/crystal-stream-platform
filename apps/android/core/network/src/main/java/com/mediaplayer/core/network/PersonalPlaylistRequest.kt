package com.mediaplayer.core.network

import com.mediaplayer.core.model.IptvPreviewRequest
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.util.Locale

/** Normalizes copied credentials and promotes get.php exports to the lighter Xtream API. */
fun optimizePersonalPlaylistRequest(request: IptvPreviewRequest): IptvPreviewRequest {
  if (request.type == "xtream") {
    return request.copy(
      host = request.host?.trim()?.removeSuffix("/"),
      username = request.username?.trim(),
      password = request.password?.trim(),
    )
  }
  if (request.type != "m3u") return request
  val copiedValue = request.url.orEmpty()
    .replace(INVISIBLE_URL_FORMATTING, "")
    .trim { it.isWhitespace() || it == '\u00a0' }
  val normalized = (MARKDOWN_LINK_HREF.find(copiedValue)?.groupValues?.get(1) ?: copiedValue)
    .removePrefix("<")
    .removeSuffix(">")
    .replace("&amp;", "&", ignoreCase = true)
    .replace("\\&", "&")
    .replace("\\_", "_")
    .trim { it.isWhitespace() || it == '\u00a0' }
  val normalizedRequest = request.copy(url = normalized)

  return runCatching {
    val uri = URI(normalized)
    if (!uri.path.orEmpty().endsWith("/get.php", ignoreCase = true)) {
      return@runCatching normalizedRequest
    }
    val parameters = uri.rawQuery.orEmpty().split('&').mapNotNull { pair ->
      val separator = pair.indexOf('=')
      if (separator < 1) return@mapNotNull null
      URLDecoder.decode(pair.substring(0, separator), StandardCharsets.UTF_8)
        .lowercase(Locale.ROOT) to
        URLDecoder.decode(pair.substring(separator + 1), StandardCharsets.UTF_8)
    }.toMap()
    val username = parameters["username"]?.takeIf(String::isNotBlank)
      ?: return@runCatching normalizedRequest
    val password = parameters["password"]?.takeIf(String::isNotBlank)
      ?: return@runCatching normalizedRequest
    val scheme = uri.scheme?.lowercase(Locale.ROOT)?.takeIf { it == "http" || it == "https" }
      ?: return@runCatching normalizedRequest
    val hostname = uri.host?.takeIf(String::isNotBlank) ?: return@runCatching normalizedRequest
    val port = uri.port.takeIf { it >= 0 }?.let { ":$it" }.orEmpty()
    IptvPreviewRequest(
      type = "xtream",
      host = "$scheme://$hostname$port",
      username = username,
      password = password,
    )
  }.getOrDefault(normalizedRequest)
}

private val INVISIBLE_URL_FORMATTING =
  Regex("[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]")

private val MARKDOWN_LINK_HREF =
  Regex("""\]\(\s*<?(https?://[^)>]+)>?\s*\)\s*$""", RegexOption.IGNORE_CASE)

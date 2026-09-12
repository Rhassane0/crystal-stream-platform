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
  val normalized = request.url.orEmpty()
    .trim()
    .removePrefix("<")
    .removeSuffix(">")
    .replace("&amp;", "&", ignoreCase = true)
    .replace("\\&", "&")
    .replace("\\_", "_")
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

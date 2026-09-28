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

/**
 * The same playlist over plain http://, when an https:// link failed in a way
 * that suggests the scheme itself is wrong: phones often turn a copied
 * http:// playlist link into https://, and most IPTV panels only answer on
 * http (a Cloudflare-fronted panel then returns 52x, a bare one fails the TLS
 * handshake or refuses the connection). Null when there is nothing to retry.
 */
fun cleartextFallback(request: IptvPreviewRequest, error: Throwable): IptvPreviewRequest? {
  if (!schemeLikelyWrong(error)) return null
  fun downgrade(value: String?): String? =
    value?.takeIf { it.startsWith("https://", ignoreCase = true) }?.let { "http://" + it.substring(8) }
  return when (request.type) {
    "xtream" -> downgrade(request.host)?.let { request.copy(host = it) }
    "m3u" -> downgrade(request.url)?.let { request.copy(url = it) }
    else -> null
  }
}

private fun schemeLikelyWrong(error: Throwable): Boolean {
  var cause: Throwable? = error
  var depth = 0
  while (cause != null && depth++ < 6) {
    when (cause) {
      is PlaylistProviderHttpException -> return cause.statusCode in 520..530
      is javax.net.ssl.SSLException, is java.net.ConnectException -> return true
      is java.net.SocketTimeoutException ->
        if (cause.message.orEmpty().contains("connect", ignoreCase = true)) return true
    }
    cause = cause.cause
  }
  return false
}

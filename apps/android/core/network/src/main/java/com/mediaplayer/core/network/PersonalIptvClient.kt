package com.mediaplayer.core.network

import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.ChannelEpg
import com.mediaplayer.core.model.EpgProgramme
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.model.SeriesDetail
import java.io.IOException
import java.net.URI
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody
import okhttp3.Call
import okhttp3.EventListener
import okhttp3.Protocol
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import okio.Buffer
import okio.BufferedSource

/**
 * Loads a customer-owned Xtream or M3U playlist directly on the Android device.
 * Credentials never pass through the +Nova API and are kept in memory only.
 */
class PersonalIptvClient(
  private val allowCleartext: Boolean = false,
  private val client: OkHttpClient = defaultClient(),
  private val timingObserver: ((ProviderTiming) -> Unit)? = null,
) {
  private val json = Json { ignoreUnknownKeys = true }
  private var cachedM3uRequest: IptvPreviewRequest? = null
  private var cachedM3uCatalog: CatalogSnapshot? = null

  fun loadCatalog(
    request: IptvPreviewRequest,
    m3uBatchConsumer: ((List<CatalogItem>) -> Unit)? = null,
    m3uValidators: M3uValidators? = null,
    m3uMetadataConsumer: ((M3uResponseMetadata) -> Unit)? = null,
    timingConsumer: ((ProviderTiming) -> Unit)? = null,
  ): CatalogSnapshot = when (request.type) {
    "xtream" -> loadXtreamCatalog(request)
    "m3u" -> loadM3uCatalog(
      request, m3uBatchConsumer, m3uValidators, m3uMetadataConsumer, timingConsumer,
    ).let { catalog ->
      val initialItems = catalog.items.take(INITIAL_M3U_ITEMS)
      catalog.copy(
        items = initialItems,
        limit = initialItems.size,
        hasMore = catalog.items.size > initialItems.size,
      )
    }
    else -> throw IllegalArgumentException("Unsupported personal playlist type")
  }

  fun loadCatalogPage(
    request: IptvPreviewRequest,
    kind: String,
    categoryId: String?,
    offset: Int,
    limit: Int,
  ): CatalogSnapshot {
    require(kind in SUPPORTED_KINDS && offset >= 0 && limit in 1..MAX_PAGE_SIZE)
    return if (request.type == "m3u") {
      val catalog = loadM3uCatalog(request)
      pageFromItems(catalog, kind, categoryId, offset, limit)
    } else {
      val values = requestXtreamArray(request, actionForKind(kind), categoryId)
      // Xtream has no consistent provider-side pagination. Some providers send
      // 9,000+ objects for one category, but a catalog row needs only one page.
      // Parse the response once, then construct URLs/models only for the requested
      // window instead of allocating every item before discarding most of them.
      val pageStart = offset.coerceAtMost(values.size)
      val pageEnd = (pageStart + limit).coerceAtMost(values.size)
      val page = values.subList(pageStart, pageEnd)
        .mapNotNull { mapXtreamItem(it, kind, request) }
      CatalogSnapshot(
        provider = "personal-xtream",
        fetchedAt = Instant.now().toString(),
        items = page,
        offset = offset,
        limit = limit,
        total = values.size,
        hasMore = pageEnd < values.size,
      )
    }
  }

  fun searchCatalog(
    request: IptvPreviewRequest,
    kind: String,
    query: String,
    offset: Int,
    limit: Int,
  ): CatalogSnapshot {
    require(kind in SUPPORTED_KINDS && query.isNotBlank())
    val source = if (request.type == "m3u") {
      loadM3uCatalog(request).items.filter { it.kind == kind }
    } else {
      requestXtreamArray(request, actionForKind(kind), null)
        .mapNotNull { mapXtreamItem(it, kind, request) }
    }
    val normalized = query.trim().lowercase()
    val matches = source.filter { item ->
      item.title.lowercase().contains(normalized) ||
        item.description?.lowercase()?.contains(normalized) == true
    }
    val page = matches.drop(offset).take(limit)
    return CatalogSnapshot(
      provider = if (request.type == "m3u") "personal-m3u" else "personal-xtream",
      fetchedAt = Instant.now().toString(),
      items = page,
      offset = offset,
      limit = limit,
      total = matches.size,
      hasMore = offset + page.size < matches.size,
    )
  }

  fun getSeriesDetail(request: IptvPreviewRequest, seriesId: String): SeriesDetail {
    require(request.type == "xtream" && seriesId.matches(Regex("^[0-9]+$")))
    val response = requestXtreamObject(
      request,
      "get_series_info",
      mapOf("series_id" to seriesId),
    )
    val episodes = response["episodes"]?.jsonObject.orEmpty().flatMap { (seasonKey, value) ->
      value.jsonArray.mapNotNull { episodeElement ->
        val episode = episodeElement.jsonObject
        val id = episode.string("id") ?: return@mapNotNull null
        val extension = safeExtension(episode.string("container_extension"))
        val info = episode["info"] as? JsonObject
        CatalogEpisode(
          id = id,
          seriesId = seriesId,
          title = episode.string("title")?.trim().orEmpty()
            .ifBlank { "Episode ${episode.string("episode_num") ?: id}" },
          season = seasonKey.toIntOrNull() ?: 0,
          episode = episode.string("episode_num")?.toIntOrNull() ?: 0,
          streamUrl = streamUrl(request, "series", id, extension),
          containerExtension = extension.ifBlank { null },
          description = info?.string("plot"),
          durationSeconds = info?.string("duration_secs")?.toIntOrNull(),
        )
      }
    }
    return SeriesDetail(seriesId, episodes)
  }

  fun getShortEpg(request: IptvPreviewRequest, streamId: String): ChannelEpg {
    if (request.type != "xtream" || !streamId.matches(Regex("^[0-9]+$"))) {
      return ChannelEpg(streamId)
    }
    val response = requestXtreamObject(
      request,
      "get_short_epg",
      mapOf("stream_id" to streamId, "limit" to "4"),
    )
    val programmes = response["epg_listings"]?.jsonArray.orEmpty().mapNotNull { element ->
      val entry = element.jsonObject
      val title = decodeEpgText(entry.string("title"))?.trim()?.takeIf(String::isNotEmpty)
        ?: return@mapNotNull null
      EpgProgramme(
        id = entry.string("id") ?: entry.string("epg_id"),
        title = title,
        description = decodeEpgText(entry.string("description"))?.trim(),
        start = entry.string("start"),
        end = entry.string("end"),
        startTimestamp = normalizeTimestamp(entry.string("start_timestamp")),
        stopTimestamp = normalizeTimestamp(entry.string("stop_timestamp")),
      )
    }.sortedBy { it.startTimestamp ?: 0L }
    return ChannelEpg(streamId, programmes)
  }

  private fun loadXtreamCatalog(request: IptvPreviewRequest): CatalogSnapshot {
    requireXtreamRequest(request)
    val auth = requestXtreamObject(request, "")
    val userInfo = auth["user_info"] as? JsonObject
    val status = userInfo?.string("status")?.lowercase()
    if (userInfo?.string("auth") == "0" || status in INACTIVE_STATUSES) {
      throw ProviderCredentialInactiveException()
    }

    // A number of Xtream panels count simultaneous API calls as separate
    // connections and answer with non-standard 5xx responses (commonly 512).
    // Keep the lightweight category index requests sequential so connecting the
    // account consumes only one provider connection at a time.
    val categories = SUPPORTED_KINDS.flatMap { kind ->
      requestXtreamArray(request, categoryActionForKind(kind), null).mapNotNull { element ->
        val value = element.jsonObject
        val id = value.string("category_id") ?: return@mapNotNull null
        val name = value.string("category_name")?.trim()?.takeIf(String::isNotEmpty)
          ?: return@mapNotNull null
        CatalogCategory(id, name, kind)
      }
    }
    return CatalogSnapshot(
      provider = "personal-xtream",
      fetchedAt = Instant.now().toString(),
      categories = categories,
      // Provider-wide stream lists can be tens of megabytes. The UI requests a
      // category page only after the user selects a media section or package.
      items = emptyList(),
      offset = 0,
      limit = 0,
      total = 0,
      hasMore = false,
    )
  }

  private fun loadM3uCatalog(
    request: IptvPreviewRequest,
    batchConsumer: ((List<CatalogItem>) -> Unit)? = null,
    validators: M3uValidators? = null,
    metadataConsumer: ((M3uResponseMetadata) -> Unit)? = null,
    timingConsumer: ((ProviderTiming) -> Unit)? = null,
  ): CatalogSnapshot {
    val playlistUrl = request.url
    require(request.type == "m3u" && !playlistUrl.isNullOrBlank())
    if (request == cachedM3uRequest && batchConsumer == null) return cachedM3uCatalog!!
    val sourceUrl = requirePersonalUrl(playlistUrl)
    val requestBuilder = Request.Builder().url(sourceUrl).get()
    validators?.etag?.let { requestBuilder.header("If-None-Match", it) }
    validators?.lastModified?.let { requestBuilder.header("If-Modified-Since", it) }
    val parsed = executeM3u(
      requestBuilder.build(), sourceUrl, batchConsumer, metadataConsumer, timingConsumer,
    )
    val items = parsed.items
    if (parsed.total == 0) throw IOException("The M3U playlist contains no playable entries")
    val categories = parsed.categoryCounts.map { (key, count) ->
      val separator = key.indexOf(':')
      CatalogCategory(key.substring(separator + 1), key.substring(separator + 1), key.substring(0, separator), count)
    }
    val catalog = CatalogSnapshot(
      provider = "personal-m3u",
      fetchedAt = Instant.now().toString(),
      categories = categories,
      items = items,
      offset = 0,
      limit = items.size,
      total = parsed.total,
      hasMore = parsed.total > items.size,
    )
    cachedM3uRequest = request
    cachedM3uCatalog = catalog
    return catalog
  }

  internal fun parseM3u(text: String, sourceUrl: HttpUrl): List<CatalogItem> {
    return parseM3uSource(Buffer().writeUtf8(text), sourceUrl, null, Long.MAX_VALUE).items
  }

  internal fun parseM3uInBatches(
    text: String,
    sourceUrl: HttpUrl,
    batchConsumer: (List<CatalogItem>) -> Unit,
  ): Int = parseM3uSource(Buffer().writeUtf8(text), sourceUrl, batchConsumer, Long.MAX_VALUE).total

  private fun parseM3uSource(
    source: BufferedSource,
    sourceUrl: HttpUrl,
    batchConsumer: ((List<CatalogItem>) -> Unit)?,
    maxBytes: Long,
  ): ParsedM3u {
    val retainedItems = mutableListOf<CatalogItem>()
    val batch = ArrayList<CatalogItem>(M3U_INSERT_CHUNK_SIZE)
    val categoryCounts = linkedMapOf<String, Int>()
    var metadata: Pair<String, Map<String, String>>? = null
    var total = 0
    var consumedBytes = 0L
    while (!source.exhausted()) {
      val raw = source.readUtf8Line() ?: break
      consumedBytes += raw.encodeToByteArray().size + 2L
      if (consumedBytes > maxBytes) throw IOException("Playlist provider response is too large")
      val line = raw.removePrefix("\uFEFF").trim()
      when {
        line.startsWith("#EXTINF:") -> metadata = parseExtInf(line)
        line.isEmpty() || line.startsWith("#") -> Unit
        metadata != null -> {
          val (fallbackTitle, attributes) = metadata
          metadata = null
          val url = sourceUrl.resolve(line) ?: continue
          if (url.scheme !in setOf("http", "https")) continue
          if (url.scheme == "http" && !allowCleartext) continue
          val title = attributes["tvg-name"].orEmpty().ifBlank { fallbackTitle }
          if (title.isBlank()) continue
          val kind = when {
            url.encodedPath.lowercase().contains("/movie/") -> "vod"
            url.encodedPath.lowercase().contains("/series/") -> "series"
            else -> "live"
          }
          val idSource = attributes["tvg-id"].orEmpty().ifBlank { url.toString() }
          val id = MessageDigest.getInstance("SHA-256").digest(idSource.toByteArray())
            .take(12).joinToString("") { "%02x".format(it.toInt() and 0xff) }
          val item = CatalogItem(
            id = id,
            title = title,
            kind = kind,
            categoryId = attributes["group-title"],
            streamUrl = url.toString(),
            logoUrl = attributes["tvg-logo"]?.let(::safeMediaUrl),
          )
          total += 1
          item.categoryId?.let { category ->
            val key = "${item.kind}:$category"
            categoryCounts[key] = (categoryCounts[key] ?: 0) + 1
          }
          if (batchConsumer == null || retainedItems.size < INITIAL_M3U_ITEMS) retainedItems += item
          if (batchConsumer != null) {
            batch += item
            if (batch.size == M3U_INSERT_CHUNK_SIZE) {
              batchConsumer(batch.toList())
              batch.clear()
            }
          }
        }
      }
    }
    if (batch.isNotEmpty()) batchConsumer?.invoke(batch.toList())
    return ParsedM3u(retainedItems, categoryCounts, total)
  }

  private fun executeM3u(
    request: Request,
    sourceUrl: HttpUrl,
    batchConsumer: ((List<CatalogItem>) -> Unit)?,
    metadataConsumer: ((M3uResponseMetadata) -> Unit)?,
    timingConsumer: ((ProviderTiming) -> Unit)?,
  ): ParsedM3u {
    val trace = CallTrace()
    val started = System.nanoTime()
    return client.newBuilder().eventListener(trace).build().newCall(request).execute().use { response ->
      val metadata = M3uResponseMetadata(response.header("ETag"), response.header("Last-Modified"))
      metadataConsumer?.invoke(metadata)
      if (response.code == 304) {
        timingConsumer?.invoke(trace.snapshot("m3u_refresh", started, 0, 0, true))
        throw ProviderNotModifiedException()
      }
      if (!response.isSuccessful) throw PlaylistProviderHttpException(response.code)
      if (response.body.contentLength() > MAX_M3U_BYTES) throw IOException("Playlist provider response is too large")
      val parseStarted = System.nanoTime()
      val parsed = parseM3uSource(response.body.source(), sourceUrl, batchConsumer, MAX_M3U_BYTES)
      val parseMillis = elapsedMillis(parseStarted)
      timingConsumer?.invoke(trace.snapshot("m3u_download", started, parseMillis, parsed.total, false))
      parsed
    }
  }

  private fun pageFromItems(
    catalog: CatalogSnapshot,
    kind: String,
    categoryId: String?,
    offset: Int,
    limit: Int,
  ): CatalogSnapshot {
    val source = catalog.items.filter { it.kind == kind && (categoryId == null || it.categoryId == categoryId) }
    val page = source.drop(offset).take(limit)
    return CatalogSnapshot(
      provider = catalog.provider,
      fetchedAt = Instant.now().toString(),
      categories = catalog.categories.filter { it.kind == kind && (categoryId == null || it.id == categoryId) },
      items = page,
      offset = offset,
      limit = limit,
      total = source.size,
      hasMore = offset + page.size < source.size,
    )
  }

  private fun requestXtreamArray(
    request: IptvPreviewRequest,
    action: String,
    categoryId: String?,
  ): JsonArray = requestXtream(request, action, categoryId?.let { mapOf("category_id" to it) }.orEmpty()).jsonArray

  private fun requestXtreamObject(
    request: IptvPreviewRequest,
    action: String,
    parameters: Map<String, String> = emptyMap(),
  ): JsonObject = requestXtream(request, action, parameters).jsonObject

  private fun requestXtream(
    request: IptvPreviewRequest,
    action: String,
    parameters: Map<String, String>,
  ): JsonElement {
    requireXtreamRequest(request)
    val url = xtreamUrl(request, "player_api.php").newBuilder()
      .addQueryParameter("username", request.username)
      .addQueryParameter("password", request.password)
      .apply {
        if (action.isNotBlank()) addQueryParameter("action", action)
        parameters.forEach(::addQueryParameter)
      }
      .build()
    val operation = action.ifBlank { "xtream_auth" }
    val measured = execute(
      Request.Builder().url(url).get().header("Accept", "application/json").build(),
      MAX_JSON_BYTES,
    )
    val parseStarted = System.nanoTime()
    return try {
      json.parseToJsonElement(measured.bytes.decodeToString()).also { result ->
        val count = (result as? JsonArray)?.size ?: 0
        timingObserver?.invoke(
          measured.trace.snapshot(operation, measured.started, elapsedMillis(parseStarted), count, false),
        )
      }
    } catch (error: Exception) {
      throw IOException("The Xtream provider returned an invalid response", error)
    }
  }

  private fun mapXtreamItem(
    element: JsonElement,
    kind: String,
    request: IptvPreviewRequest,
  ): CatalogItem? {
    val value = element.jsonObject
    val id = value.string("stream_id") ?: value.string("series_id") ?: return null
    val path = when (kind) {
      "live" -> "live"
      "vod" -> "movie"
      else -> null
    }
    val extension = safeExtension(value.string("container_extension"))
      .ifBlank { if (kind == "live") "ts" else "" }
    return CatalogItem(
      id = id,
      title = value.string("name")?.trim().orEmpty().ifBlank { "Untitled $kind $id" },
      kind = kind,
      categoryId = value.string("category_id"),
      streamUrl = path?.let { streamUrl(request, it, id, extension) },
      logoUrl = value.string("stream_icon").orEmpty()
        .ifBlank { value.string("cover").orEmpty() }
        .ifBlank { value.string("cover_big").orEmpty() }
        .takeIf(String::isNotBlank)
        ?.let(::safeMediaUrl),
      description = value.string("plot"),
      year = value.string("year") ?: value.string("releaseDate"),
    )
  }

  private fun streamUrl(
    request: IptvPreviewRequest,
    path: String,
    id: String,
    extension: String,
  ): String {
    val suffix = extension.takeIf(String::isNotBlank)?.let { ".$it" }.orEmpty()
    return xtreamUrl(request, path, request.username!!, request.password!!, "$id$suffix").toString()
  }

  private fun xtreamUrl(request: IptvPreviewRequest, vararg path: String): HttpUrl {
    val endpoint = requirePersonalUri(request.host!!)
    return HttpUrl.Builder()
      .scheme(endpoint.scheme.lowercase())
      .host(endpoint.host)
      .apply { if (endpoint.port != -1) port(endpoint.port) }
      .apply { path.forEach(::addPathSegment) }
      .build()
  }

  private fun requireXtreamRequest(request: IptvPreviewRequest) {
    require(
      request.type == "xtream" &&
        !request.host.isNullOrBlank() &&
        !request.username.isNullOrBlank() &&
        !request.password.isNullOrBlank(),
    ) { "Xtream host, username, and password are required" }
    requirePersonalUri(request.host!!)
  }

  private fun requirePersonalUrl(value: String): HttpUrl =
    requirePersonalUri(value).let { uri ->
      HttpUrl.Builder()
        .scheme(uri.scheme.lowercase())
        .host(uri.host)
        .apply { if (uri.port != -1) port(uri.port) }
        .encodedPath(uri.rawPath?.takeIf(String::isNotBlank) ?: "/")
        .encodedQuery(uri.rawQuery)
        .build()
    }

  private fun requirePersonalUri(value: String): URI {
    val uri = runCatching { URI(value.trim()) }
      .getOrElse { throw IllegalArgumentException("Invalid playlist URL", it) }
    val scheme = uri.scheme?.lowercase()
    require(uri.host != null && uri.userInfo == null && scheme in setOf("http", "https")) {
      "Playlist URL must use HTTP or HTTPS and contain no embedded credentials"
    }
    require(scheme == "https" || allowCleartext) {
      "This build requires an HTTPS playlist provider"
    }
    return uri
  }

  internal fun validatePersonalUrl(value: String) {
    requirePersonalUri(value)
  }

  private fun execute(request: Request, maxBytes: Long): MeasuredBytes {
    val trace = CallTrace()
    val started = System.nanoTime()
    client.newBuilder().eventListener(trace).build().newCall(request).execute().use { response ->
      if (!response.isSuccessful) {
        // Server-side failures carry their status so apps can explain them
        // (Cloudflare 52x, overloaded panels). 4xx stays a plain IOException
        // here: a 401/403 on this path must not sign the playlist out.
        if (response.code >= 500) throw PlaylistProviderHttpException(response.code)
        throw IOException("Playlist provider returned HTTP ${response.code}")
      }
      val bytes = readBounded(response.body, maxBytes)
      return MeasuredBytes(bytes, trace, started)
    }
  }

  private fun readBounded(body: ResponseBody, maxBytes: Long): ByteArray {
    if (body.contentLength() > maxBytes) throw IOException("Playlist provider response is too large")
    val buffer = Buffer()
    val source = body.source()
    var total = 0L
    while (true) {
      val read = source.read(buffer, minOf(8_192L, maxBytes + 1 - total))
      if (read == -1L) break
      total += read
      if (total > maxBytes) throw IOException("Playlist provider response is too large")
    }
    return buffer.readByteArray()
  }

  private fun parseExtInf(line: String): Pair<String, Map<String, String>> {
    val comma = line.indexOf(',')
    val attributeText = if (comma >= 0) line.substring(0, comma) else line
    val title = if (comma >= 0) line.substring(comma + 1).trim() else ""
    val attributes = ATTRIBUTE_PATTERN.findAll(attributeText).associate { match ->
      match.groupValues[1].lowercase() to match.groupValues[2].trim()
    }
    return title to attributes
  }

  private fun JsonObject.string(name: String): String? =
    this[name]?.jsonPrimitive?.contentOrNull

  private fun safeMediaUrl(value: String): String? = runCatching {
    URI(value).takeIf { it.scheme?.lowercase() in setOf("http", "https") && it.host != null }?.toString()
  }.getOrNull()

  private fun safeExtension(value: String?): String =
    value?.takeIf { it.matches(Regex("^[a-zA-Z0-9]{1,8}$")) }.orEmpty()

  private fun decodeEpgText(value: String?): String? {
    val trimmed = value?.trim()?.takeIf(String::isNotEmpty) ?: return null
    if (trimmed.length % 4 != 0 || !BASE64_PATTERN.matches(trimmed)) return trimmed
    return runCatching { Base64.getDecoder().decode(trimmed).decodeToString().trim() }
      .getOrNull()?.takeIf { it.isNotEmpty() && !it.contains('\uFFFD') } ?: trimmed
  }

  private fun normalizeTimestamp(value: String?): Long? {
    val timestamp = value?.toLongOrNull()?.takeIf { it > 0 } ?: return null
    return if (timestamp > 100_000_000_000L) timestamp / 1_000L else timestamp
  }

  private fun actionForKind(kind: String) = when (kind) {
    "live" -> "get_live_streams"
    "vod" -> "get_vod_streams"
    else -> "get_series"
  }

  private fun categoryActionForKind(kind: String) = when (kind) {
    "live" -> "get_live_categories"
    "vod" -> "get_vod_categories"
    else -> "get_series_categories"
  }

  companion object {
    private val SUPPORTED_KINDS = listOf("live", "vod", "series")
    private val INACTIVE_STATUSES = setOf("disabled", "expired", "banned")
    private val ATTRIBUTE_PATTERN = Regex("([\\w-]+)=\"([^\"]*)\"")
    private val BASE64_PATTERN = Regex("^[A-Za-z0-9+/]*={0,2}$")
    private const val INITIAL_M3U_ITEMS = 450
    private const val M3U_INSERT_CHUNK_SIZE = 500
    private const val MAX_PAGE_SIZE = 500
    private const val MAX_JSON_BYTES = 128L * 1024L * 1024L
    // M3U providers deliver one full export rather than the paged category calls
    // available through Xtream. Keep a bounded download, but allow real-world
    // provider playlists that are larger than the former 10 MB ceiling.
    private const val MAX_M3U_BYTES = 128L * 1024L * 1024L

    private fun defaultClient() = OkHttpClient.Builder()
      .connectTimeout(Duration.ofSeconds(15))
      .readTimeout(Duration.ofMinutes(3))
      .callTimeout(Duration.ofMinutes(4))
      .retryOnConnectionFailure(true)
      .build()

    private fun elapsedMillis(started: Long): Long =
      TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
  }

  private data class ParsedM3u(
    val items: List<CatalogItem>,
    val categoryCounts: Map<String, Int>,
    val total: Int,
  )

  private data class MeasuredBytes(
    val bytes: ByteArray,
    val trace: CallTrace,
    val started: Long,
  )

  private class CallTrace : EventListener() {
    private var dnsStarted = 0L
    private var dnsMillis = 0L
    private var connectStarted = 0L
    private var connectMillis = 0L
    private var headersAt = 0L
    private var bytesRead = 0L

    override fun dnsStart(call: Call, domainName: String) { dnsStarted = System.nanoTime() }
    override fun dnsEnd(call: Call, domainName: String, inetAddressList: List<InetAddress>) {
      dnsMillis += elapsedMillis(dnsStarted)
    }
    override fun connectStart(call: Call, inetSocketAddress: InetSocketAddress, proxy: Proxy) {
      connectStarted = System.nanoTime()
    }
    override fun connectEnd(call: Call, inetSocketAddress: InetSocketAddress, proxy: Proxy, protocol: Protocol?) {
      connectMillis += elapsedMillis(connectStarted)
    }
    override fun responseHeadersStart(call: Call) { headersAt = System.nanoTime() }
    override fun responseBodyEnd(call: Call, byteCount: Long) { bytesRead = byteCount }

    fun snapshot(operation: String, started: Long, parseMillis: Long, itemCount: Int, notModified: Boolean) = ProviderTiming(
      operation = operation,
      dnsMillis = dnsMillis,
      connectMillis = connectMillis,
      headersMillis = if (headersAt == 0L) 0 else TimeUnit.NANOSECONDS.toMillis(headersAt - started),
      parseMillis = parseMillis,
      totalMillis = elapsedMillis(started),
      bytesRead = bytesRead,
      itemCount = itemCount,
      notModified = notModified,
    )
  }

}

/** The panel answered but reports the credential as expired, disabled or banned. */
class ProviderCredentialInactiveException : IOException("Xtream credential is inactive")

class PlaylistProviderHttpException(
  val statusCode: Int,
) : IOException("Playlist provider returned HTTP $statusCode")

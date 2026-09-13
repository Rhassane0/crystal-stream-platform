package com.mediaplayer.core.network

import com.mediaplayer.core.model.ActivationRequest
import com.mediaplayer.core.model.ActivationResult
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.DeviceBootstrapResult
import com.mediaplayer.core.model.DeviceSessionRequest
import com.mediaplayer.core.model.DeviceSessionResult
import com.mediaplayer.core.model.MobileSessionRequest
import com.mediaplayer.core.model.MobileSessionLogoutRequest
import com.mediaplayer.core.model.MobileSessionLogoutResult
import com.mediaplayer.core.model.MobileSessionRefreshRequest
import com.mediaplayer.core.model.MobileSessionResult
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.ChannelEpg
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.model.PlayerHeartbeatResult
import com.mediaplayer.core.model.PerformanceAccepted
import com.mediaplayer.core.model.PerformanceSample
import com.mediaplayer.core.model.SeriesDetail
import com.mediaplayer.core.model.ViewingProgress
import java.io.IOException
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.util.concurrent.TimeUnit
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer

@OptIn(ExperimentalSerializationApi::class)
class BackendApiClient(
  baseUrl: String,
  allowLocalHttp: Boolean = false,
  private val client: OkHttpClient = defaultClient(),
  private val previewKey: String? = null,
) {
  private val baseUri = EndpointPolicy.requireAllowed(baseUrl, allowLocalHttp)
  private val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    exceptionsWithDebugInfo = false
  }

  fun redeemActivation(request: ActivationRequest): ActivationResult {
    val body = json.encodeToString(ActivationRequest.serializer(), request)
      .toRequestBody(JSON_MEDIA_TYPE)
    val httpRequest = Request.Builder()
      .url(baseUri.resolve("/v1/device-activations/redeem").toURL())
      .post(body)
      .header("Accept", "application/json")
      .build()

    client.newCall(httpRequest).execute().use { response ->
      if (!response.isSuccessful) throw ApiException(response.code)
      val responseBody = response.body
      val bytes = readBounded(responseBody, "Activation response")
      return json.decodeFromString(ActivationResult.serializer(), bytes.decodeToString())
    }
  }

  fun bootstrapDevice(request: DeviceBootstrapRequest): DeviceBootstrapResult =
    postJson("/v1/devices/bootstrap", DeviceBootstrapRequest.serializer(), request, DeviceBootstrapResult.serializer())

  fun issueDeviceSession(request: DeviceSessionRequest, accessToken: String? = null): DeviceSessionResult =
    postJson("/v1/device-sessions", DeviceSessionRequest.serializer(), request, DeviceSessionResult.serializer(), accessToken)

  fun openMobileSession(request: MobileSessionRequest, customerAccessToken: String): MobileSessionResult =
    postJson("/v1/mobile/session", MobileSessionRequest.serializer(), request, MobileSessionResult.serializer(), customerAccessToken)

  fun customerHasActiveSubscription(customerAccessToken: String): Boolean {
    val request = Request.Builder()
      .url(baseUri.resolve("/v1/me/dashboard").toURL())
      .get()
      .header("Accept", "application/json")
      .header("Authorization", "Bearer $customerAccessToken")
      .build()
    client.newCall(request).execute().use { response ->
      val body = response.body?.let { readBounded(it, "Customer dashboard response").decodeToString() }
      if (!response.isSuccessful) throw ApiException(response.code, body)
      val subscriptions = Json.parseToJsonElement(body.orEmpty()).jsonObject["subscriptions"]?.jsonArray
        ?: return false
      return subscriptions.any { subscription ->
        subscription.jsonObject["status"]?.jsonPrimitive?.contentOrNull == "active"
      }
    }
  }

  fun refreshMobileSession(request: MobileSessionRefreshRequest, customerAccessToken: String): MobileSessionResult =
    postJson("/v1/mobile/session/refresh", MobileSessionRefreshRequest.serializer(), request, MobileSessionResult.serializer(), customerAccessToken)

  fun closeMobileSession(request: MobileSessionLogoutRequest, customerAccessToken: String): MobileSessionLogoutResult =
    postJson("/v1/mobile/session/logout", MobileSessionLogoutRequest.serializer(), request, MobileSessionLogoutResult.serializer(), customerAccessToken)

  fun getCatalog(
    playerSessionToken: String,
    kind: String? = null,
    offset: Int = 0,
    limit: Int = 300,
    categoryId: String? = null,
    search: String? = null,
  ): CatalogSnapshot =
    getJson(
      catalogPath(kind, offset, limit, categoryId, search),
      CatalogSnapshot.serializer(),
      playerSessionToken,
      CATALOG_TIMEOUT_SECONDS,
    )

  fun getConfiguredDebugIptvPreview(): CatalogSnapshot =
    getJsonWithoutAuth(
      "/v1/device-sessions/debug/iptv-preview",
      CatalogSnapshot.serializer(),
      CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )

  fun previewIptv(request: IptvPreviewRequest): CatalogSnapshot =
    postJson(
      "/v1/device-sessions/debug/iptv-preview",
      IptvPreviewRequest.serializer(),
      request,
      CatalogSnapshot.serializer(),
      requestTimeoutSeconds = CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )

  fun previewIptvPage(
    request: IptvPreviewRequest,
    kind: String,
    categoryId: String,
    offset: Int,
    limit: Int = 300,
  ): CatalogSnapshot =
    postJson(
      "/v1/device-sessions/debug/iptv-preview/page?kind=${encodeQueryValue(kind)}" +
        "&categoryId=${encodeQueryValue(categoryId)}&offset=$offset&limit=$limit",
      IptvPreviewRequest.serializer(),
      request,
      CatalogSnapshot.serializer(),
      requestTimeoutSeconds = CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )

  fun getConfiguredDebugIptvPage(
    kind: String,
    categoryId: String,
    offset: Int,
    limit: Int = 300,
  ): CatalogSnapshot =
    getJsonWithoutAuth(
      "/v1/device-sessions/debug/iptv-preview/page?kind=${encodeQueryValue(kind)}" +
        "&categoryId=${encodeQueryValue(categoryId)}&offset=$offset&limit=$limit",
      CatalogSnapshot.serializer(),
      CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )

  fun getConfiguredDebugSeriesDetail(seriesId: String): SeriesDetail {
    require(seriesId.matches(Regex("^[0-9]+$"))) { "Invalid series identifier" }
    return getJsonWithoutAuth(
      "/v1/device-sessions/debug/iptv-preview/series/$seriesId",
      SeriesDetail.serializer(),
      CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )
  }

  fun getDebugSeriesDetail(seriesId: String, request: IptvPreviewRequest): SeriesDetail {
    require(seriesId.matches(Regex("^[0-9]+$"))) { "Invalid series identifier" }
    return postJson(
      "/v1/device-sessions/debug/iptv-preview/series/$seriesId",
      IptvPreviewRequest.serializer(),
      request,
      SeriesDetail.serializer(),
      requestTimeoutSeconds = CATALOG_TIMEOUT_SECONDS,
      previewRequest = true,
    )
  }

  fun getSeriesDetail(seriesId: String, playerSessionToken: String): SeriesDetail {
    require(seriesId.matches(Regex("^[0-9]+$"))) { "Invalid series identifier" }
    return getJson(
      "/v1/device-sessions/catalog/series/$seriesId",
      SeriesDetail.serializer(),
      playerSessionToken,
    )
  }

  fun getChannelEpg(streamId: String, playerSessionToken: String): ChannelEpg {
    require(streamId.matches(Regex("^[0-9]+$"))) { "Invalid stream identifier" }
    return getJson(
      "/v1/device-sessions/catalog/live/$streamId/epg",
      ChannelEpg.serializer(),
      playerSessionToken,
    )
  }

  fun getConfiguredDebugEpg(streamId: String): ChannelEpg {
    require(streamId.matches(Regex("^[0-9]+$"))) { "Invalid stream identifier" }
    return getJsonWithoutAuth(
      "/v1/device-sessions/debug/iptv-preview/epg/$streamId",
      ChannelEpg.serializer(),
      previewRequest = true,
    )
  }

  fun getDebugEpg(streamId: String, request: IptvPreviewRequest): ChannelEpg {
    require(streamId.matches(Regex("^[0-9]+$"))) { "Invalid stream identifier" }
    return postJson(
      "/v1/device-sessions/debug/iptv-preview/epg/$streamId",
      IptvPreviewRequest.serializer(),
      request,
      ChannelEpg.serializer(),
      previewRequest = true,
    )
  }

  fun heartbeat(playerSessionToken: String): PlayerHeartbeatResult =
    postEmpty("/v1/device-sessions/heartbeat", PlayerHeartbeatResult.serializer(), playerSessionToken)

  fun reportPerformance(playerSessionToken: String, sample: PerformanceSample) {
    postJson(
      "/v1/device-sessions/telemetry/performance",
      PerformanceSample.serializer(),
      sample,
      PerformanceAccepted.serializer(),
      playerSessionToken,
    )
  }

  fun reportViewing(playerSessionToken: String, progress: ViewingProgress) {
    postJson(
      "/v1/device-sessions/viewing/progress",
      ViewingProgress.serializer(),
      progress,
      PerformanceAccepted.serializer(),
      playerSessionToken,
    )
  }

  private fun <RequestType, ResponseType> postJson(
    path: String,
    requestSerializer: kotlinx.serialization.KSerializer<RequestType>,
    request: RequestType,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
    accessToken: String? = null,
    requestTimeoutSeconds: Long = DEFAULT_TIMEOUT_SECONDS,
    previewRequest: Boolean = false,
  ): ResponseType {
    val body = json.encodeToString(requestSerializer, request).toRequestBody(JSON_MEDIA_TYPE)
    val requestBuilder = Request.Builder()
      .url(baseUri.resolve(path).toURL())
      .post(body)
      .header("Accept", "application/json")
    if (accessToken != null) requestBuilder.header("Authorization", "Bearer $accessToken")
    if (previewRequest && !previewKey.isNullOrBlank()) {
      requestBuilder.header(PREVIEW_KEY_HEADER, previewKey)
    }
    val httpRequest = requestBuilder.build()
    val call = client.newCall(httpRequest)
    call.timeout().timeout(requestTimeoutSeconds, TimeUnit.SECONDS)
    call.execute().use { response ->
      if (response.code == 202) throw ApiException(202)
      val responseBody = response.body
      if (!response.isSuccessful) {
        val errorBody = responseBody?.let { readBounded(it, "API error response").decodeToString() }
        throw ApiException(response.code, errorBody)
      }
      val bytes = readBounded(responseBody, "API response")
      return json.decodeFromString(responseSerializer, bytes.decodeToString())
    }
  }

  private fun <ResponseType> getJson(
    path: String,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
    accessToken: String,
    requestTimeoutSeconds: Long = DEFAULT_TIMEOUT_SECONDS,
  ): ResponseType {
    val request = Request.Builder()
      .url(baseUri.resolve(path).toURL())
      .get()
      .header("Accept", "application/json")
      .header("Authorization", "Bearer $accessToken")
      .build()
    return executeJson(request, responseSerializer, requestTimeoutSeconds)
  }

  private fun <ResponseType> getJsonWithoutAuth(
    path: String,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
    requestTimeoutSeconds: Long = DEFAULT_TIMEOUT_SECONDS,
    previewRequest: Boolean = false,
  ): ResponseType {
    val requestBuilder = Request.Builder()
      .url(baseUri.resolve(path).toURL())
      .get()
      .header("Accept", "application/json")
    if (previewRequest && !previewKey.isNullOrBlank()) {
      requestBuilder.header(PREVIEW_KEY_HEADER, previewKey)
    }
    return executeJson(requestBuilder.build(), responseSerializer, requestTimeoutSeconds)
  }

  private fun <ResponseType> postEmpty(
    path: String,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
    accessToken: String,
  ): ResponseType {
    val request = Request.Builder()
      .url(baseUri.resolve(path).toURL())
      .post(ByteArray(0).toRequestBody(null))
      .header("Accept", "application/json")
      .header("Authorization", "Bearer $accessToken")
      .build()
    return executeJson(request, responseSerializer)
  }

  private fun <ResponseType> executeJson(
    request: Request,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
    requestTimeoutSeconds: Long = DEFAULT_TIMEOUT_SECONDS,
  ): ResponseType {
    val call = client.newCall(request)
    call.timeout().timeout(requestTimeoutSeconds, TimeUnit.SECONDS)
    call.execute().use { response ->
      if (response.code == 202) throw ApiException(202)
      if (!response.isSuccessful) throw ApiException(response.code)
      val responseBody = response.body
      val bytes = readBounded(responseBody, "API response")
      return json.decodeFromString(responseSerializer, bytes.decodeToString())
    }
  }

  private fun readBounded(responseBody: ResponseBody, label: String): ByteArray {
    val declaredLength = responseBody.contentLength()
    if (declaredLength > MAX_RESPONSE_BYTES) throw IOException("$label is too large")
    val source = responseBody.source()
    val buffer = Buffer()
    var total = 0L
    while (true) {
      val remaining = MAX_RESPONSE_BYTES + 1 - total
      val read = source.read(buffer, minOf(8_192L, remaining))
      if (read == -1L) break
      total += read
      if (total > MAX_RESPONSE_BYTES) throw IOException("$label is too large")
    }
    return buffer.readByteArray()
  }

  private fun catalogPath(
    kind: String?,
    offset: Int,
    limit: Int,
    categoryId: String?,
    search: String?,
  ): String {
    val query = buildList {
      if (kind != null) add("kind=${encodeQueryValue(kind)}")
      add("offset=$offset")
      add("limit=$limit")
      if (categoryId != null) add("categoryId=${encodeQueryValue(categoryId)}")
      if (!search.isNullOrBlank()) add("search=${encodeQueryValue(search.trim())}")
    }.joinToString("&")
    return "/v1/device-sessions/catalog?$query"
  }

  private fun encodeQueryValue(value: String): String =
    URLEncoder.encode(value, StandardCharsets.UTF_8.name())

  companion object {
    private const val MAX_RESPONSE_BYTES = 2L * 1024L * 1024L
    private const val DEFAULT_TIMEOUT_SECONDS = 30L
    private const val CATALOG_TIMEOUT_SECONDS = 120L
    private const val PREVIEW_KEY_HEADER = "X-Crystal-Preview-Key"
    private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

    private fun defaultClient() = OkHttpClient.Builder()
      .connectTimeout(Duration.ofSeconds(10))
      .readTimeout(Duration.ofSeconds(20))
      .writeTimeout(Duration.ofSeconds(20))
      .callTimeout(Duration.ofSeconds(30))
      .retryOnConnectionFailure(true)
      .build()
  }
}

class ApiException(
  val statusCode: Int,
  val responseBody: String? = null,
) : IOException("API request failed with status $statusCode") {
  val errorCode: String? = responseBody?.let { body ->
    runCatching {
      Json.parseToJsonElement(body).jsonObject["code"]?.jsonPrimitive?.contentOrNull
    }.getOrNull()
  }
}

package com.mediaplayer.core.network

import com.mediaplayer.core.model.ActivationRequest
import com.mediaplayer.core.model.ActivationResult
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.DeviceBootstrapResult
import com.mediaplayer.core.model.DeviceSessionRequest
import com.mediaplayer.core.model.DeviceSessionResult
import java.io.IOException
import java.time.Duration
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class BackendApiClient(
  baseUrl: String,
  allowLocalHttp: Boolean = false,
  private val client: OkHttpClient = defaultClient(),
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
      val responseBody = response.body ?: throw IOException("Empty activation response")
      if (responseBody.contentLength() > MAX_RESPONSE_BYTES) throw IOException("Activation response is too large")
      val bytes = responseBody.source().readByteArray(MAX_RESPONSE_BYTES + 1)
      if (bytes.size > MAX_RESPONSE_BYTES) throw IOException("Activation response is too large")
      return json.decodeFromString(ActivationResult.serializer(), bytes.decodeToString())
    }
  }

  fun bootstrapDevice(request: DeviceBootstrapRequest): DeviceBootstrapResult =
    postJson("/v1/devices/bootstrap", DeviceBootstrapRequest.serializer(), request, DeviceBootstrapResult.serializer())

  fun issueDeviceSession(request: DeviceSessionRequest): DeviceSessionResult =
    postJson("/v1/device-sessions", DeviceSessionRequest.serializer(), request, DeviceSessionResult.serializer())

  private fun <RequestType, ResponseType> postJson(
    path: String,
    requestSerializer: kotlinx.serialization.KSerializer<RequestType>,
    request: RequestType,
    responseSerializer: kotlinx.serialization.KSerializer<ResponseType>,
  ): ResponseType {
    val body = json.encodeToString(requestSerializer, request).toRequestBody(JSON_MEDIA_TYPE)
    val httpRequest = Request.Builder()
      .url(baseUri.resolve(path).toURL())
      .post(body)
      .header("Accept", "application/json")
      .build()
    client.newCall(httpRequest).execute().use { response ->
      if (!response.isSuccessful) throw ApiException(response.code)
      val responseBody = response.body ?: throw IOException("Empty API response")
      val bytes = responseBody.source().readByteArray(MAX_RESPONSE_BYTES + 1)
      if (bytes.size > MAX_RESPONSE_BYTES) throw IOException("API response is too large")
      return json.decodeFromString(responseSerializer, bytes.decodeToString())
    }
  }

  companion object {
    private const val MAX_RESPONSE_BYTES = 2L * 1024L * 1024L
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

class ApiException(val statusCode: Int) : IOException("API request failed with status $statusCode")

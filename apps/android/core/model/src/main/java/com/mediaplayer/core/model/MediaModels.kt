package com.mediaplayer.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

enum class LoginMethod {
  ACTIVATION_CODE,
  XTREAM,
  M3U,
  DIRECT_URL,
}

@Serializable
data class PlaylistSummary(
  val id: String,
  val name: String,
  val enabled: Boolean,
  @SerialName("expires_at") val expiresAt: String? = null,
)

@Serializable
data class Channel(
  val id: String,
  val name: String,
  @SerialName("stream_url") val streamUrl: String,
  @SerialName("logo_url") val logoUrl: String? = null,
  val category: String? = null,
)

@Serializable
data class ActivationRequest(
  val code: String,
  @SerialName("device_id") val deviceId: String,
  @SerialName("device_type") val deviceType: String,
)

@Serializable
data class ActivationResult(
  @SerialName("access_token") val accessToken: String,
  @SerialName("expires_at") val expiresAt: String,
  val playlists: List<PlaylistSummary> = emptyList(),
)

@Serializable
data class DeviceBootstrapRequest(
  val installationId: String,
  val platform: String,
  val name: String,
  val appVersion: String? = null,
  val osVersion: String? = null,
)

@Serializable
data class DeviceBootstrapResult(
  val deviceId: String,
  val virtualMac: String,
  val deviceKey: String,
)

@Serializable
data class DeviceSessionRequest(
  val virtualMac: String,
  val deviceKey: String,
)

@Serializable
data class DeviceSessionResult(
  val status: String,
  val accessToken: String,
  val expiresAt: String,
  val subscriptionId: String,
  val sourceType: String,
)

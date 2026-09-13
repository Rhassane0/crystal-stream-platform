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
data class CatalogCategory(
  val id: String,
  val name: String,
  val kind: String,
  val itemCount: Int? = null,
)

@Serializable
data class CatalogItem(
  val id: String,
  val title: String,
  val kind: String,
  @SerialName("categoryId") val categoryId: String? = null,
  @SerialName("streamUrl") val streamUrl: String? = null,
  @SerialName("logoUrl") val logoUrl: String? = null,
  val description: String? = null,
  val year: String? = null,
)

@Serializable
data class CatalogSnapshot(
  val provider: String,
  val fetchedAt: String,
  val categories: List<CatalogCategory> = emptyList(),
  val items: List<CatalogItem> = emptyList(),
  val offset: Int = 0,
  val limit: Int = 0,
  val total: Int = 0,
  val hasMore: Boolean = false,
  val rails: CatalogRails? = null,
)

@Serializable
data class CatalogRails(
  val trending: List<CatalogItem> = emptyList(),
  val latest: List<CatalogItem> = emptyList(),
  val recommended: List<CatalogItem> = emptyList(),
  val popularLive: List<CatalogItem> = emptyList(),
)

@Serializable
data class ViewingProgress(
  val eventId: String,
  val kind: String,
  val itemId: String,
  val started: Boolean,
  val watchSeconds: Int,
  val positionMs: Long,
  val durationMs: Long? = null,
  val completed: Boolean,
  val platform: String,
)

@Serializable
data class IptvPreviewRequest(
  val type: String,
  val host: String? = null,
  val username: String? = null,
  val password: String? = null,
  val url: String? = null,
)

@Serializable
data class CatalogEpisode(
  val id: String,
  val seriesId: String,
  val title: String,
  val season: Int,
  val episode: Int,
  val streamUrl: String,
  val containerExtension: String? = null,
  val description: String? = null,
  val durationSeconds: Int? = null,
)

@Serializable
data class SeriesDetail(
  val seriesId: String,
  val episodes: List<CatalogEpisode> = emptyList(),
)

@Serializable
data class EpgProgramme(
  val id: String? = null,
  val title: String,
  val description: String? = null,
  val start: String? = null,
  val end: String? = null,
  val startTimestamp: Long? = null,
  val stopTimestamp: Long? = null,
)

@Serializable
data class ChannelEpg(
  val streamId: String,
  val programmes: List<EpgProgramme> = emptyList(),
)

@Serializable
data class PlayerHeartbeatResult(
  val status: String,
  val expiresAt: String,
  val expiresInSeconds: Int,
  val nextHeartbeatInSeconds: Int,
)

@Serializable
data class PerformanceSample(
  val metric: String,
  val durationMs: Long,
  val outcome: String,
  val platform: String,
)

@Serializable
data class PerformanceAccepted(val accepted: Boolean)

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

@Serializable
data class MobileSessionRequest(
  val installationId: String,
  val platform: String,
  val name: String,
  val appVersion: String? = null,
  val osVersion: String? = null,
  val subscriptionId: String? = null,
)

@Serializable
data class MobileSessionRefreshRequest(
  val refreshToken: String,
  val installationId: String,
)

@Serializable
data class MobileSessionLogoutRequest(
  val installationId: String,
)

@Serializable
data class MobileSessionLogoutResult(
  val status: String,
)

@Serializable
data class MobileSessionResult(
  val status: String,
  val accessToken: String,
  val refreshToken: String,
  val expiresAt: String,
  val refreshExpiresAt: String,
  val deviceId: String,
  val subscriptionId: String,
  val sourceType: String,
)

@Serializable
data class SupabaseSession(
  @SerialName("access_token") val accessToken: String,
  @SerialName("refresh_token") val refreshToken: String,
  @SerialName("expires_in") val expiresIn: Long,
  @SerialName("token_type") val tokenType: String,
)

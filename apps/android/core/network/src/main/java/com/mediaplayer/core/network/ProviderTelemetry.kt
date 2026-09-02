package com.mediaplayer.core.network

data class M3uValidators(val etag: String? = null, val lastModified: String? = null)

data class M3uResponseMetadata(val etag: String? = null, val lastModified: String? = null)

data class ProviderTiming(
  val operation: String,
  val dnsMillis: Long,
  val connectMillis: Long,
  val headersMillis: Long,
  val parseMillis: Long,
  val totalMillis: Long,
  val bytesRead: Long,
  val itemCount: Int,
  val notModified: Boolean,
)

class ProviderNotModifiedException : Exception("Playlist has not changed")

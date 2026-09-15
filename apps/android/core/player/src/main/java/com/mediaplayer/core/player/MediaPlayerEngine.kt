package com.mediaplayer.core.player

import android.content.Context
import android.util.Log
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.mediacodec.MediaCodecDecoderException
import androidx.media3.exoplayer.mediacodec.MediaCodecRenderer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.datasource.DefaultHttpDataSource

/** What [MediaPlayerEngine.recoverFromDecoderError] did to keep a stream playing. */
sealed interface DecoderRecovery {
  /** The decoder that failed is excluded and playback restarted on the next candidate. */
  data class SwitchedDecoder(val failedDecoder: String, val mimeType: String) : DecoderRecovery

  /** No decoder on this device can handle the audio track; video continues without sound. */
  data class AudioDisabled(val mimeType: String?) : DecoderRecovery
}

class MediaPlayerEngine(context: Context) : AutoCloseable {
  private val loadControl = DefaultLoadControl.Builder()
    // Provider MPEG-TS streams often arrive in bursts. Keep enough data to
    // absorb short emulator/provider jitter without mounting an unbounded queue.
    .setBufferDurationsMs(
      15_000,
      60_000,
      3_000,
      8_000,
    )
    .setPrioritizeTimeOverSizeThresholds(true)
    .build()
  private val httpDataSourceFactory = DefaultHttpDataSource.Factory()
    // Some licensed IPTV origins reject generic SDK/application user agents
    // even though the same stream is accepted by conventional IPTV players.
    // Identify the shared phone/TV engine as a standard VLC-compatible client
    // without changing provider URLs, playback ownership, or retry behavior.
    .setUserAgent("VLC/3.0.21 LibVLC/3.0.21")
    .setDefaultRequestProperties(
      mapOf(
        "Accept" to "*/*",
        "Icy-MetaData" to "1",
      ),
    )
    .setAllowCrossProtocolRedirects(true)
    .setConnectTimeoutMs(15_000)
    .setReadTimeoutMs(30_000)
  private val mediaSourceFactory = DefaultMediaSourceFactory(context.applicationContext)
    .setDataSourceFactory(httpDataSourceFactory)
    .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(3))

  // Decoders that rejected the *current* item. Media3's own fallback only
  // covers decoders that fail to initialise; a hardware decoder that starts
  // and then throws on the data (common with provider MKV/TS files on real
  // TVs) ends playback with ERROR_CODE_DECODING_FAILED. Excluding that decoder
  // and re-preparing lets the next candidate — usually the software decoder —
  // take over. Reset per item so one bad file never degrades the whole session.
  private val blockedDecoders = mutableSetOf<String>()
  private var audioDisabledForItem = false
  private val codecSelector = MediaCodecSelector { mimeType, requiresSecureDecoder, requiresTunnelingDecoder ->
    val all = MediaCodecSelector.DEFAULT.getDecoderInfos(mimeType, requiresSecureDecoder, requiresTunnelingDecoder)
    if (blockedDecoders.isEmpty()) all else all.filterNot { it.name in blockedDecoders }.ifEmpty { all }
  }
  private val renderersFactory = DefaultRenderersFactory(context.applicationContext)
    .setEnableDecoderFallback(true)
    .setMediaCodecSelector(codecSelector)
  private val exoPlayer = ExoPlayer.Builder(
    context.applicationContext,
    renderersFactory,
    mediaSourceFactory,
  )
    .setLoadControl(loadControl)
    .build()

  val player: Player get() = exoPlayer

  fun play(url: String, title: String? = null, startPositionMs: Long = 0L) {
    resetRecoveryState()
    val mediaItem = MediaItem.Builder()
      .setUri(url)
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(title)
          .build(),
      )
      .build()
    exoPlayer.setMediaItem(mediaItem)
    exoPlayer.prepare()
    if (startPositionMs > 0L) exoPlayer.seekTo(startPositionMs)
    exoPlayer.playWhenReady = true
  }

  fun stop() = exoPlayer.stop()

  fun retry() {
    exoPlayer.prepare()
    exoPlayer.playWhenReady = true
  }

  /**
   * Call from `onPlayerError`. Returns what was changed and restarts playback
   * from the same position, or null when nothing more can be tried (the
   * caller then shows its normal error). Only decoder errors are handled;
   * network and source errors are left alone.
   */
  fun recoverFromDecoderError(error: PlaybackException): DecoderRecovery? {
    val exo = error as? ExoPlaybackException ?: return null
    if (exo.type != ExoPlaybackException.TYPE_RENDERER) return null
    if (error.errorCode !in DECODER_ERROR_CODES) return null
    val format = exo.rendererFormat
    val mimeType = format?.sampleMimeType
    val isAudio = exo.rendererName?.contains("Audio", ignoreCase = true) == true || mimeType?.startsWith("audio/") == true
    val cause = exo.rendererException
    val failedDecoder = when (cause) {
      is MediaCodecDecoderException -> cause.codecInfo?.name
      is MediaCodecRenderer.DecoderInitializationException -> cause.codecInfo?.name
      else -> null
    }
    val position = exoPlayer.currentPosition.coerceAtLeast(0L)

    if (failedDecoder != null && mimeType != null && failedDecoder !in blockedDecoders) {
      val remaining = runCatching {
        MediaCodecSelector.DEFAULT.getDecoderInfos(mimeType, false, false)
      }.getOrDefault(emptyList()).filter { it.name != failedDecoder && it.name !in blockedDecoders }
      if (remaining.isNotEmpty()) {
        blockedDecoders += failedDecoder
        Log.w(TAG, "Decoder $failedDecoder rejected $mimeType; retrying with ${remaining.first().name}")
        reprepare(position)
        return DecoderRecovery.SwitchedDecoder(failedDecoder, mimeType)
      }
    }
    if (isAudio && !audioDisabledForItem) {
      audioDisabledForItem = true
      Log.w(TAG, "No usable audio decoder for $mimeType; continuing without audio")
      exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters.buildUpon()
        .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, true)
        .build()
      reprepare(position)
      return DecoderRecovery.AudioDisabled(mimeType)
    }
    return null
  }

  private fun reprepare(positionMs: Long) {
    exoPlayer.prepare()
    if (positionMs > 0L) exoPlayer.seekTo(positionMs)
    exoPlayer.playWhenReady = true
  }

  private fun resetRecoveryState() {
    blockedDecoders.clear()
    if (audioDisabledForItem) {
      audioDisabledForItem = false
      exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters.buildUpon()
        .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
        .build()
    }
  }

  override fun close() = exoPlayer.release()

  private companion object {
    const val TAG = "MediaPlayerEngine"
    val DECODER_ERROR_CODES = setOf(
      PlaybackException.ERROR_CODE_DECODING_FAILED,
      PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
      PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
      PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
    )
  }
}

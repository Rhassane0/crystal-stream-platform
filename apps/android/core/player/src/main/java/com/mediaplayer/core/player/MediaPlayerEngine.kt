package com.mediaplayer.core.player

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.datasource.DefaultHttpDataSource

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
    .setUserAgent("CrystalStream-Android/1.0 (Media3)")
    .setAllowCrossProtocolRedirects(true)
    .setConnectTimeoutMs(15_000)
    .setReadTimeoutMs(30_000)
  private val mediaSourceFactory = DefaultMediaSourceFactory(context.applicationContext)
    .setDataSourceFactory(httpDataSourceFactory)
    .setLoadErrorHandlingPolicy(DefaultLoadErrorHandlingPolicy(3))
  private val renderersFactory = DefaultRenderersFactory(context.applicationContext)
    .setEnableDecoderFallback(true)
  private val exoPlayer = ExoPlayer.Builder(
    context.applicationContext,
    renderersFactory,
    mediaSourceFactory,
  )
    .setLoadControl(loadControl)
    .build()

  val player: Player get() = exoPlayer

  fun play(url: String, title: String? = null, startPositionMs: Long = 0L) {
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

  override fun close() = exoPlayer.release()
}

package com.mediaplayer.core.player

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer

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
  private val exoPlayer = ExoPlayer.Builder(context.applicationContext)
    .setLoadControl(loadControl)
    .build()

  val player: Player get() = exoPlayer

  fun play(url: String) {
    val mediaItem = MediaItem.fromUri(url)
    exoPlayer.setMediaItem(mediaItem)
    exoPlayer.prepare()
    exoPlayer.playWhenReady = true
  }

  fun stop() = exoPlayer.stop()

  override fun close() = exoPlayer.release()
}

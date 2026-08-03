package com.mediaplayer.core.player

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer

class MediaPlayerEngine(context: Context) : AutoCloseable {
  private val exoPlayer = ExoPlayer.Builder(context.applicationContext).build()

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

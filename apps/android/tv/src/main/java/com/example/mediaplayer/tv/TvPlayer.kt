package com.example.mediaplayer.tv

import android.os.SystemClock
import android.util.Log
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.PerformanceSample
import com.mediaplayer.core.model.ViewingProgress
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.player.DecoderRecovery
import com.mediaplayer.core.player.MediaPlayerEngine
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal fun formatPlaybackTime(milliseconds: Long): String {
  val totalSeconds = (milliseconds.coerceAtLeast(0L) / 1_000L)
  val hours = totalSeconds / 3_600L
  val minutes = (totalSeconds % 3_600L) / 60L
  val seconds = totalSeconds % 60L
  return if (hours > 0L) "%d:%02d:%02d".format(Locale.ROOT, hours, minutes, seconds)
  else "%02d:%02d".format(Locale.ROOT, minutes, seconds)
}

/**
 * Full-screen player. Same engine wiring, telemetry and error mapping as
 * before; the chrome is now edge-anchored: title + status top, one gold play
 * button in the transport row, gold timeline, tool pills.
 */
@Composable
internal fun TvPlayerScreen(
  arabic: Boolean,
  item: CatalogItem,
  favorite: Boolean,
  engine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  startPlaybackOnEnter: Boolean = true,
  onToggleFavorite: () -> Unit,
  onClose: () -> Unit,
) {
  BackHandler(onBack = onClose)
  val playerFocusRequester = remember { FocusRequester() }
  val playPauseFocus = remember { FocusRequester() }
  var playerView by remember { mutableStateOf<PlayerView?>(null) }
  var resizeMode by remember(item.id) { mutableStateOf(AspectRatioFrameLayout.RESIZE_MODE_FIT) }
  var status by remember(item.id) { mutableStateOf("Preparing") }
  var isPlaying by remember(item.id) { mutableStateOf(false) }
  var playbackStarted by remember(item.id) { mutableStateOf(false) }
  val playbackRequestedAt = remember(item.id) { SystemClock.elapsedRealtime() }
  val telemetryScope = rememberCoroutineScope()
  var controlsVisible by remember(item.id) { mutableStateOf(true) }
  var errorMessage by remember(item.id) { mutableStateOf<String?>(null) }
  // Non-fatal note (e.g. playing without sound) shown under the title.
  var notice by remember(item.id) { mutableStateOf<String?>(null) }
  var tracks by remember(item.id) { mutableStateOf(Tracks.EMPTY) }
  var position by remember(item.id) { mutableLongStateOf(0L) }
  var duration by remember(item.id) { mutableLongStateOf(0L) }
  var interactionTick by remember { mutableLongStateOf(0L) }

  DisposableEffect(engine.player) {
    fun syncPlayerState() {
      isPlaying = engine.player.isPlaying
      tracks = engine.player.currentTracks
      status = when (engine.player.playbackState) {
        Player.STATE_BUFFERING -> if (playbackStarted || engine.player.currentPosition > 0) "Playing" else "Buffering"
        Player.STATE_READY -> if (engine.player.isPlaying) "Playing" else "Ready"
        Player.STATE_ENDED -> "Ended"
        else -> "Preparing"
      }
    }
    val listener = object : Player.Listener {
      override fun onPlaybackStateChanged(playbackState: Int) {
        status = when (playbackState) {
          Player.STATE_BUFFERING -> if (playbackStarted) "Playing" else "Buffering"
          Player.STATE_READY -> if (engine.player.isPlaying) "Playing" else "Ready"
          Player.STATE_ENDED -> "Ended"
          else -> "Preparing"
        }
      }

      override fun onIsPlayingChanged(playingNow: Boolean) {
        isPlaying = playingNow
        if (playingNow && !playbackStarted) {
          playbackStarted = true
          playerSessionToken?.let { activeToken ->
            val startup = SystemClock.elapsedRealtime() - playbackRequestedAt
            telemetryScope.launch(Dispatchers.IO) {
              runCatching { api.reportPerformance(activeToken, PerformanceSample("playback_start", startup, "success", "android_tv")) }
            }
          }
        }
        if (engine.player.playbackState == Player.STATE_READY) {
          status = if (playingNow) "Playing" else "Paused"
          if (playingNow && notice?.contains("…") == true) notice = null
        }
      }

      override fun onTracksChanged(updatedTracks: Tracks) { tracks = updatedTracks }

      override fun onPlayerError(error: PlaybackException) {
        Log.e("CrystalStreamTv", "Playback failed kind=${item.kind} id=${item.id} code=${error.errorCodeName}", error)
        // A decoder that rejected the data is not the end: try the next one
        // (usually software), or drop an audio track this TV cannot decode.
        when (val recovery = engine.recoverFromDecoderError(error)) {
          is DecoderRecovery.SwitchedDecoder -> {
            status = "Retrying"
            notice = if (arabic) "جارٍ التبديل إلى مشفّر آخر لـ ${codecLabel(recovery.mimeType)}…" else "Switching to another ${codecLabel(recovery.mimeType)} decoder…"
            return
          }
          is DecoderRecovery.AudioDisabled -> {
            status = "Retrying"
            notice = if (arabic) "يعمل بدون صوت: لا يملك هذا التلفاز مشفّراً لصوت ${codecLabel(recovery.mimeType)}." else "Playing without sound: this TV has no decoder for ${codecLabel(recovery.mimeType)} audio."
            return
          }
          null -> Unit
        }
        status = "Playback unavailable"
        errorMessage = when (error.errorCode) {
          PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED ->
            if (arabic) "يستخدم هذا البث ترميزاً غير متوفر في مشفّرات أندرويد على هذا التلفاز." else "This stream uses a codec/profile unavailable in Android's installed decoders."
          PlaybackException.ERROR_CODE_DECODER_INIT_FAILED ->
            if (arabic) "تعذّر تشغيل مشفّر لهذا البث. جرّب إعادة المحاولة أو نسخة أخرى من القناة." else "Android could not start a decoder for this stream. Try Retry once, or another version of the channel."
          PlaybackException.ERROR_CODE_DECODING_FAILED ->
            if (arabic) "رفضت جميع مشفّرات هذا التلفاز بيانات البث. جرّب إعادة المحاولة أو نسخة أخرى." else "Every decoder on this TV rejected the stream data. Try Retry or another version."
          PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ->
            if (arabic) "رفض المزوّد هذا البث أو أن القناة غير متاحة." else "The provider rejected this stream or the channel is offline."
          PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
          PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
            if (arabic) "انقطع الاتصال بالمزوّد أو انتهت مهلته." else "The provider connection timed out or was interrupted."
          else -> if (arabic) "تعذّر بدء البث (${error.errorCodeName})." else "The stream could not start (${error.errorCodeName})."
        }
      }
    }
    engine.player.addListener(listener)
    syncPlayerState()
    onDispose { engine.player.removeListener(listener) }
  }

  LaunchedEffect(item.id, startPlaybackOnEnter) {
    if (!startPlaybackOnEnter) return@LaunchedEffect
    val url = item.streamUrl
    if (url.isNullOrBlank()) {
      status = "Playback unavailable"
      errorMessage = if (arabic) "لم يُرجع المزوّد رابط بث قابلاً للتشغيل." else "The provider did not return a playable stream URL."
    } else {
      runCatching { engine.play(url, item.title) }
        .onFailure { error ->
          Log.e("CrystalStreamTv", "Player setup failed kind=${item.kind} id=${item.id}", error)
          status = "Playback unavailable"
          errorMessage = if (arabic) "عنوان البث غير صالح أو غير مدعوم." else "The stream address is invalid or unsupported."
        }
    }
  }
  LaunchedEffect(item.id) {
    delay(250)
    runCatching { playPauseFocus.requestFocus() }
  }
  LaunchedEffect(item.id, playerSessionToken) {
    val activeToken = playerSessionToken ?: return@LaunchedEffect
    if (item.kind !in setOf("live", "vod", "series")) return@LaunchedEffect
    var sentStart = false
    var completedSent = false
    while (true) {
      delay(if (sentStart) 30_000 else 1_000)
      val ended = engine.player.playbackState == Player.STATE_ENDED
      if (isPlaying || ended) {
        val watched = if (isPlaying && sentStart) 30 else 0
        runCatching {
          withContext(Dispatchers.IO) {
            api.reportViewing(activeToken, ViewingProgress(
              UUID.randomUUID().toString(), item.kind, item.id, !sentStart, watched,
              engine.player.currentPosition.coerceAtLeast(0L),
              engine.player.duration.takeIf { it != C.TIME_UNSET && it > 0L },
              ended, "android_tv",
            ))
          }
        }
        sentStart = true
        if (ended) completedSent = true
      }
      if (completedSent) return@LaunchedEffect
    }
  }
  LaunchedEffect(item.id) {
    while (true) {
      position = engine.player.currentPosition.coerceAtLeast(0L)
      duration = engine.player.duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0L
      delay(500)
    }
  }
  // Controls hide 4 s after the last key press while playing cleanly.
  LaunchedEffect(status, errorMessage, interactionTick) {
    controlsVisible = true
    if (status == "Playing" && errorMessage == null) {
      delay(4_000)
      controlsVisible = false
    }
  }

  val live = item.kind == "live"
  androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    Box(
      modifier = Modifier
        .fillMaxSize()
        .background(Color.Black)
        .focusRequester(playerFocusRequester)
        .focusable()
        .onPreviewKeyEvent { event ->
          if (event.type == KeyEventType.KeyDown) {
            interactionTick = SystemClock.elapsedRealtime()
            if (!controlsVisible) { controlsVisible = true; return@onPreviewKeyEvent true }
          }
          false
        },
    ) {
      AndroidView(
        factory = {
          PlayerView(it).apply {
            player = engine.player
            useController = false
            isFocusable = false
            isFocusableInTouchMode = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            playerView = this
          }
        },
        modifier = Modifier.fillMaxSize(),
      ) {
        it.player = engine.player
        it.resizeMode = resizeMode
        playerView = it
      }

      if (status == "Buffering" || status == "Preparing") {
        Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
          CircularProgressIndicator(color = NovaTv.Gold, modifier = Modifier.size(48.dp))
        }
      }

      if (controlsVisible || errorMessage != null || status != "Playing") {
        // top scrim + title
        Row(
          Modifier.align(Alignment.TopStart).fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .86f), Color.Black.copy(alpha = .35f), Color.Transparent)))
            .padding(start = 40.dp, end = 40.dp, top = 26.dp, bottom = 46.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
          NovaIconButton(Icons.Filled.ArrowBack, if (arabic) "رجوع" else "Back", onClose, size = 40.dp)
          Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              if (live) { LiveDot(); Eyebrow(if (arabic) "مباشر" else "LIVE", color = NovaTv.Live) } else Eyebrow("+NOVA · ${kindLabel(item.kind, arabic)}")
              Text(
                localizedStatus(status, arabic).uppercase(Locale.ROOT),
                color = if (errorMessage == null) NovaTv.Gold else Color(0xFFFFA3A3), fontSize = 10.sp, fontWeight = FontWeight.Black,
                modifier = Modifier.background(Color.White.copy(alpha = .08f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 3.dp),
              )
            }
            Text(item.title, color = NovaTv.Paper, fontSize = 24.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
            notice?.let {
              Text(it, color = NovaTv.GoldHi, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            } ?: item.description?.takeIf { it.isNotBlank() }?.let {
              Text(it.take(140), color = NovaTv.Mist, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
          }
        }

        // bottom scrim + timeline + transport
        Column(
          Modifier.align(Alignment.BottomCenter).fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .55f), Color.Black.copy(alpha = .94f))))
            .padding(start = 40.dp, end = 40.dp, top = 70.dp, bottom = 26.dp),
        ) {
          errorMessage?.let {
            Row(
              Modifier.fillMaxWidth().padding(bottom = 14.dp).background(Color(0xB3401A1F), RoundedCornerShape(12.dp)).border(1.dp, NovaTv.Live, RoundedCornerShape(12.dp)).padding(horizontal = 16.dp, vertical = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
              Text(it, color = NovaTv.Paper, fontSize = 13.sp, lineHeight = 18.sp, maxLines = 2, modifier = Modifier.weight(1f))
              NovaButton(if (arabic) "إعادة المحاولة" else "Retry", icon = Icons.Filled.Refresh, primary = true, compact = true, onClick = { errorMessage = null; status = "Retrying"; engine.retry() })
            }
          }
          if (!live) {
            Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(Color.White.copy(alpha = .22f))) {
              Box(Modifier.fillMaxWidth(if (duration > 0) (position.toFloat() / duration).coerceIn(0f, 1f) else 0f).height(4.dp).background(NovaTv.Gold, CircleShape))
            }
            Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
              Text(formatPlaybackTime(position), color = NovaTv.Paper, fontSize = 12.sp, fontWeight = FontWeight.Bold)
              Spacer(Modifier.weight(1f))
              Text(formatPlaybackTime(duration), color = NovaTv.Mist, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
          }
          Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!live) TransportPill("-10", onClick = { engine.player.seekBack() })
            PlayPauseButton(isPlaying, Modifier.focusRequester(playPauseFocus)) { if (engine.player.isPlaying) engine.player.pause() else engine.player.play() }
            if (!live) TransportPill("+10", onClick = { engine.player.seekForward() })
            Spacer(Modifier.weight(1f))
            NovaButton(if (arabic) "الصوت" else "Audio", compact = true, onClick = {
              val audioGroups = tracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO && it.isSupported }
              val options = audioGroups.flatMap { group -> (0 until group.length).filter(group::isTrackSupported).map { group to it } }
              if (options.isNotEmpty()) {
                val current = options.indexOfFirst { (group, index) -> group.isTrackSelected(index) }
                val (nextGroup, nextIndex) = options[(current + 1).mod(options.size)]
                engine.player.trackSelectionParameters = engine.player.trackSelectionParameters.buildUpon()
                  .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                  .setOverrideForType(TrackSelectionOverride(nextGroup.mediaTrackGroup, nextIndex))
                  .build()
              }
            })
            NovaButton(if (arabic) "الترجمة" else "Subtitles", compact = true, onClick = {
              val selected = tracks.groups.any { group -> group.type == C.TRACK_TYPE_TEXT && (0 until group.length).any(group::isTrackSelected) }
              engine.player.trackSelectionParameters = engine.player.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, selected).build()
            })
            NovaButton(
              when (resizeMode) { AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> if (arabic) "تكبير" else "Zoom"; AspectRatioFrameLayout.RESIZE_MODE_FILL -> if (arabic) "ملء" else "Fill"; else -> if (arabic) "احتواء" else "Fit" },
              compact = true,
              onClick = {
                resizeMode = when (resizeMode) {
                  AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                  AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                  else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                }
                playerView?.resizeMode = resizeMode
              },
            )
            NovaIconButton(Icons.Filled.Star, if (arabic) "قائمتي" else "My list", onToggleFavorite, active = favorite, size = 40.dp)
          }
        }
      }
    }
  }
}

private fun localizedStatus(status: String, arabic: Boolean): String = if (!arabic) status else when (status) {
  "Playing" -> "يعمل"; "Paused" -> "متوقف مؤقتاً"; "Buffering" -> "جارٍ التحميل"; "Ready" -> "جاهز"
  "Ended" -> "انتهى"; "Preparing" -> "جارٍ التحضير"; "Retrying" -> "إعادة المحاولة"; "Playback unavailable" -> "غير متاح"
  else -> status
}

@Composable
private fun PlayPauseButton(playing: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
  FocusSurface(
    onClick = onClick,
    shape = CircleShape,
    focusedScale = 1.08f,
    containerColor = NovaTv.Gold,
    focusedContainerColor = NovaTv.GoldHi,
    borderColor = Color.White,
    glowColor = NovaTv.Gold.copy(alpha = .6f),
    modifier = modifier.size(56.dp),
  ) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      if (playing) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
          Box(Modifier.width(6.dp).height(22.dp).background(NovaTv.GoldInk, RoundedCornerShape(2.dp)))
          Box(Modifier.width(6.dp).height(22.dp).background(NovaTv.GoldInk, RoundedCornerShape(2.dp)))
        }
      } else {
        Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = NovaTv.GoldInk, modifier = Modifier.size(32.dp))
      }
    }
  }
}

@Composable
private fun TransportPill(label: String, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = onClick,
    shape = CircleShape,
    focusedScale = 1.06f,
    containerColor = Color.White.copy(alpha = .12f),
    focusedContainerColor = Color.White,
    borderColor = NovaTv.Gold,
    borderWidth = 2.dp,
    onFocusChanged = { focused = it },
    modifier = Modifier.size(46.dp),
  ) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      Text(label, color = if (focused) NovaTv.Ink else NovaTv.Paper, fontSize = 12.sp, fontWeight = FontWeight.Black)
    }
  }
}

/** Corner mini-player shown while browsing with something still playing. */
@Composable
internal fun BoxScope.MiniPlayer(
  item: CatalogItem,
  engine: MediaPlayerEngine,
  arabic: Boolean,
  onExpand: () -> Unit,
  onStop: () -> Unit,
) {
  var isPlaying by remember(item.id) { mutableStateOf(engine.player.isPlaying) }
  DisposableEffect(engine.player, item.id) {
    val listener = object : Player.Listener {
      override fun onIsPlayingChanged(value: Boolean) { isPlaying = value }
    }
    engine.player.addListener(listener)
    onDispose { engine.player.removeListener(listener) }
  }
  val shape = RoundedCornerShape(14.dp)
  Column(
    modifier = Modifier.align(Alignment.BottomEnd).padding(24.dp).width(340.dp).clip(shape)
      .background(NovaTv.Ink2).border(1.5.dp, NovaTv.Gold.copy(alpha = .7f), shape),
  ) {
    Box(Modifier.fillMaxWidth().height(180.dp)) {
      AndroidView(
        factory = {
          PlayerView(it).apply {
            player = engine.player
            useController = false
            isFocusable = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
          }
        },
        update = { it.player = engine.player },
        modifier = Modifier.fillMaxSize(),
      )
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .85f)))))
      Column(Modifier.align(Alignment.BottomStart).padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          if (item.kind == "live") LiveDot()
          Eyebrow(if (arabic) "يعمل الآن" else "NOW PLAYING")
        }
        Text(item.title, color = NovaTv.Paper, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
    Row(Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
      NovaButton(if (isPlaying) (if (arabic) "إيقاف مؤقت" else "Pause") else (if (arabic) "تشغيل" else "Play"), compact = true, icon = if (isPlaying) null else Icons.Filled.PlayArrow, onClick = { if (engine.player.isPlaying) engine.player.pause() else engine.player.play() })
      NovaButton(if (arabic) "ملء الشاشة" else "Full screen", compact = true, primary = true, onClick = onExpand)
      Spacer(Modifier.weight(1f))
      NovaIconButton(Icons.Filled.Close, if (arabic) "إيقاف" else "Stop", onStop, size = 34.dp)
    }
  }
}

/** Short human label for a sample MIME type, for playback notices. */
internal fun codecLabel(mimeType: String?): String = when (mimeType) {
  "audio/eac3", "audio/eac3-joc" -> "Dolby Digital Plus"
  "audio/ac3" -> "Dolby Digital"
  "audio/vnd.dts", "audio/vnd.dts.hd" -> "DTS"
  "audio/true-hd" -> "Dolby TrueHD"
  "video/hevc" -> "HEVC"
  "video/avc" -> "H.264"
  "video/av01" -> "AV1"
  "video/x-vnd.on2.vp9" -> "VP9"
  null -> "this"
  else -> mimeType.substringAfter('/').uppercase(java.util.Locale.ROOT)
}

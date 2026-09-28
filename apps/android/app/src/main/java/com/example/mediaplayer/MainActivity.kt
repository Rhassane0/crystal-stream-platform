package com.example.mediaplayer

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.PictureInPictureParams
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.SpannableString
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.util.Log
import android.util.Rational
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.PlaybackException
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.example.mediaplayer.auth.SecureAuthSessionStore
import com.example.mediaplayer.auth.StoredAuthSession
import com.example.mediaplayer.device.DeviceIdentity
import com.example.mediaplayer.device.DeviceIdentityProvider
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.MobileSessionRequest
import com.mediaplayer.core.model.MobileSessionLogoutRequest
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.ChannelEpg
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.model.PerformanceSample
import com.mediaplayer.core.model.ViewingProgress
import com.mediaplayer.core.model.SupabaseSession
import com.mediaplayer.core.catalog.CatalogCache
import com.mediaplayer.core.network.ApiException
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.network.PersonalIptvClient
import com.mediaplayer.core.network.PlaylistProviderHttpException
import com.mediaplayer.core.network.ProviderCredentialInactiveException
import com.mediaplayer.core.network.M3uResponseMetadata
import com.mediaplayer.core.network.ProviderNotModifiedException
import com.mediaplayer.core.network.ProviderTiming
import com.mediaplayer.core.network.cleartextFallback
import com.mediaplayer.core.network.optimizePersonalPlaylistRequest
import com.mediaplayer.core.network.SupabaseAuthClient
import com.mediaplayer.core.player.MediaPlayerEngine
import java.io.IOException
import java.net.SocketTimeoutException
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.Callable
import java.util.concurrent.atomic.AtomicInteger
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

@UnstableApi
class MainActivity : ComponentActivity() {
  private lateinit var webView: WebView
  private lateinit var playerView: PlayerView
  private lateinit var playerChrome: FrameLayout
  private lateinit var playerCloseButton: Button
  private lateinit var playerTitleView: TextView
  private lateinit var playerGuideView: TextView
  private lateinit var playerStatusView: TextView
  private lateinit var playerFavoriteButton: Button
  private lateinit var playerAudioButton: Button
  private lateinit var playerSubtitleButton: Button
  private lateinit var playerAspectButton: Button
  private lateinit var playerRotateButton: Button
  private lateinit var playerRetryButton: Button
  private lateinit var playerErrorRow: LinearLayout
  private lateinit var playerPlayPauseButton: ImageButton
  private lateinit var playerPreviousButton: ImageButton
  private lateinit var playerNextButton: ImageButton
  private lateinit var playerRewindWrap: FrameLayout
  private lateinit var playerForwardWrap: FrameLayout
  private lateinit var playerLiveBadge: TextView
  private lateinit var playerSeekBar: SeekBar
  private lateinit var playerTimeView: TextView
  private lateinit var mediaPlayer: MediaPlayerEngine
  private lateinit var sessionStore: SecureAuthSessionStore
  private lateinit var deviceIdentity: DeviceIdentity
  private val mainHandler = Handler(Looper.getMainLooper())
  private var playerSeekInProgress = false
  private val playerProgressUpdater = object : Runnable {
    override fun run() {
      updatePlayerProgressUi()
      updateViewingHeartbeat()
      if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) {
        mainHandler.postDelayed(this, 500L)
      }
    }
  }
  private val networkExecutor = Executors.newSingleThreadExecutor()
  // Catalog expansion must not sit behind heartbeats, EPG, playback telemetry,
  // or other session work. Two workers keep scrolling responsive without
  // flooding stricter IPTV panels with parallel requests.
  private val catalogPageExecutor = Executors.newFixedThreadPool(2)
  private val sessionGeneration = AtomicInteger(0)
  @Volatile private var playerSessionToken: String? = null
  @Volatile private var currentAuthSession: StoredAuthSession? = null
  @Volatile private var persistAuthSession = false
  @Volatile private var personalPlaylistRequest: IptvPreviewRequest? = null
  @Volatile private var providerRestoreAttempts = 0
  @Volatile private var catalogItems: Map<String, CatalogItem> = emptyMap()
  private val catalogPageCache = mutableMapOf<String, CatalogSnapshot>()
  private var catalogPageCacheScope: String? = null
  private var catalogItemsScope: String? = null
  @Volatile private var episodeStreams: Map<String, String> = emptyMap()
  @Volatile private var episodeItems: Map<String, CatalogEpisode> = emptyMap()
  @Volatile private var currentLibraryScope: String = "default"
  private var currentPlaybackId: String? = null
  private var currentPlaybackKind: String? = null
  private var currentDiscoveryId: String? = null
  private var currentDiscoveryKind: String? = null
  private var currentPlaybackTitle: String? = null
  private var currentPlaybackUrl: String? = null
  private var currentPlaybackFallbackAttempted = false
  private var playbackRequestedAtElapsed = 0L
  private var playbackStartupReported = false
  private var viewingStartedReported = false
  private var viewingWatchMillis = 0L
  private var viewingLastTickElapsed = 0L
  private var playerResizeModeIndex = 0
  private var appLanguage = "ar"
  private val playerPreferences by lazy {
    getSharedPreferences("crystal-player-state", MODE_PRIVATE)
  }
  private val api by lazy {
    BackendApiClient(
      BuildConfig.API_URL,
      allowLocalHttp = BuildConfig.DEBUG,
      previewKey = BuildConfig.STAGING_PREVIEW_KEY.ifBlank { null },
    )
  }
  private val auth by lazy {
    SupabaseAuthClient(
      BuildConfig.SUPABASE_URL,
      BuildConfig.SUPABASE_PUBLISHABLE_KEY,
      allowLocalHttp = BuildConfig.DEBUG,
    )
  }
  private val personalIptv by lazy {
    PersonalIptvClient(allowCleartext = true, timingObserver = ::logProviderTiming)
  }
  private val catalogDiskCache by lazy { CatalogCache(applicationContext) }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    appLanguage = playerPreferences.getString(APP_LANGUAGE_KEY, "ar").let { if (it == "en") "en" else "ar" }
    if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
    deviceIdentity = DeviceIdentityProvider.fromContext(this)
    sessionStore = SecureAuthSessionStore(this)
    currentAuthSession = sessionStore.load()
    persistAuthSession = currentAuthSession != null
    mediaPlayer = MediaPlayerEngine(this)
    mediaPlayer.player.addListener(object : Player.Listener {
      override fun onPlaybackStateChanged(playbackState: Int) {
        Log.d(LOG_TAG, "Playback state=${playbackStateLabel(playbackState)} bufferedMs=${mediaPlayer.player.bufferedPosition}")
        mainHandler.post {
          if (!::playerStatusView.isInitialized) return@post
          playerStatusView.text = when (playbackState) {
            Player.STATE_BUFFERING -> localized("جارٍ التحميل", "BUFFERING")
            Player.STATE_READY -> if (mediaPlayer.player.isPlaying) localized("يعمل الآن", "PLAYING") else localized("جاهز", "READY")
            Player.STATE_ENDED -> localized("انتهى", "ENDED")
            else -> localized("جارٍ التحضير", "PREPARING")
          }
          updatePlayerProgressUi()
        }
        if (playbackState == Player.STATE_ENDED) {
          reportCurrentViewing(force = true, completed = true)
          clearCurrentProgress()
          notifyPlaybackEnded()
        }
        if (playbackState == Player.STATE_READY && !playbackStartupReported && playbackRequestedAtElapsed > 0L) {
          playbackStartupReported = true
          val duration = SystemClock.elapsedRealtime() - playbackRequestedAtElapsed
          playerSessionToken?.let { activeToken ->
            if (!networkExecutor.isShutdown) networkExecutor.execute {
              runCatching {
                api.reportPerformance(activeToken, PerformanceSample("playback_start", duration, "success", "android"))
              }
            }
          }
        }
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        Log.d(LOG_TAG, "Playback isPlaying=$isPlaying positionMs=${mediaPlayer.player.currentPosition}")
        mainHandler.post {
          if (::playerStatusView.isInitialized && mediaPlayer.player.playbackState == Player.STATE_READY) {
            playerStatusView.text = if (isPlaying) "PLAYING" else "PAUSED"
          }
          updatePlayerProgressUi()
          updatePictureInPictureParams()
          viewingLastTickElapsed = SystemClock.elapsedRealtime()
          if (isPlaying && !viewingStartedReported) reportCurrentViewing(force = true, started = true)
        }
      }

      override fun onTracksChanged(tracks: Tracks) {
        mainHandler.post { updateTrackButtons(tracks) }
      }

      override fun onPlayerError(error: PlaybackException) {
        Log.e(LOG_TAG, "Playback error code=${error.errorCodeName}", error)
        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
          mainHandler.post {
            playerStatusView.text = "RECOVERING LIVE"
            mediaPlayer.player.seekToDefaultPosition()
            mediaPlayer.player.prepare()
          }
          return
        }
        mainHandler.post {
          showPlaybackError(error)
        }
      }
    })

    enterImmersiveMode()

    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    webView = WebView(this).apply {
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
      setBackgroundColor(Color.rgb(7, 14, 26))
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      // Keep provider artwork available while moving between sections, including
      // stale cached responses when an IPTV image host is temporarily unavailable.
      settings.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
      settings.allowFileAccess = true
      settings.allowContentAccess = true
      settings.mediaPlaybackRequiresUserGesture = false
      addJavascriptInterface(NativePlaybackBridge(), "CrystalPlayer")
      webChromeClient = object : WebChromeClient() {
        override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
          val message =
            "WebView " + consoleMessage.messageLevel() + " " + consoleMessage.sourceId() + ":" +
              consoleMessage.lineNumber() + " " + consoleMessage.message()
          if (consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
            Log.e(LOG_TAG, message)
          } else {
            Log.d(LOG_TAG, message)
          }
          return true
        }
      }
      webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
          request.url.scheme != "file"

        override fun onPageFinished(view: WebView, url: String) {
          super.onPageFinished(view, url)
          view.evaluateJavascript(
            "window.setDeviceIdentity('${deviceIdentity.virtualMac}', '${deviceIdentity.deviceKey}')",
            null,
          )
          view.evaluateJavascript(
            "window.setNativeCapabilities && window.setNativeCapabilities(true)",
            null,
          )
          // Resume only when a customer session exists; signed-out devices stay on account login.
          if (BuildConfig.DEBUG && intent.getBooleanExtra("debug_login_preview", false)) {
            showAuthenticationState("signed_out")
            mainHandler.postDelayed({
              view.evaluateJavascript("window.onSignedOut && window.onSignedOut()", null)
            }, 1_600L)
          } else if (playerPreferences.getString(LAST_SESSION_MODE_KEY, null) == "personal" && sessionStore.loadProvider() != null) {
            // Saved Xtream/M3U playlist: reconnect silently (the WebView holds
            // its splash while "restoring"); only sign-out or an expired
            // credential ends this.
            showAuthenticationState("restoring")
            loadPersonalPlaylist(sessionStore.loadProvider()!!, restore = true)
          } else if (activeAuthSession() != null) {
            showAuthenticationState("restoring")
            resumeCustomerSession(deviceIdentity.virtualMac, deviceIdentity.deviceKey)
          } else {
            showAuthenticationState("signed_out")
          }
        }
      }
      loadUrl("file:///android_asset/crystal_stream_mobile.html")
    }

    playerView = layoutInflater.inflate(R.layout.crystal_player_view, null, false) as PlayerView
    playerView.apply {
      player = mediaPlayer.player
      useController = false
      setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
      visibility = View.GONE
      setBackgroundColor(Color.BLACK)
      resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
    }
    // ---------------------------------------------------------------------
    // Native player chrome. Edge-anchored layout (no stacked panels): a top
    // bar with back + title/guide, a centered transport cluster with one
    // gold play/pause button, and a bottom column with the timeline and the
    // tool row. Scrims fade the video at the top and bottom only, so the
    // picture stays visible while the controls are up.
    // ---------------------------------------------------------------------
    val colorTextPrimary = ContextCompat.getColor(this, R.color.nova_text_primary)
    val colorTextMuted = ContextCompat.getColor(this, R.color.nova_text_muted)
    val colorGold = ContextCompat.getColor(this, R.color.nova_gold)
    val colorGoldHi = ContextCompat.getColor(this, R.color.nova_gold_hi)
    val colorGoldSoft = ContextCompat.getColor(this, R.color.nova_gold_soft)
    val colorGoldInk = ContextCompat.getColor(this, R.color.nova_gold_ink)
    val colorAlert = ContextCompat.getColor(this, R.color.nova_alert)
    val colorAlertSoft = ContextCompat.getColor(this, R.color.nova_alert_soft)
    val colorGlass = ContextCompat.getColor(this, R.color.nova_glass)
    val colorGlassLine = ContextCompat.getColor(this, R.color.nova_glass_line)
    val colorScrim = ContextCompat.getColor(this, R.color.nova_scrim)
    val colorScrimStrong = ContextCompat.getColor(this, R.color.nova_scrim_strong)
    val strokeW = resources.getDimensionPixelSize(R.dimen.player_stroke)
    val fontBold = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
    val fontRegular = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)

    fun glassPill(radius: Int, fill: Int = colorGlass, stroke: Int = colorGlassLine): GradientDrawable =
      GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = radius.toFloat()
        setColor(fill)
        setStroke(strokeW, stroke)
      }

    playerTitleView = TextView(this).apply {
      setTextColor(colorTextPrimary)
      textSize = 17f
      typeface = fontBold
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
      setShadowLayer(dp(6).toFloat(), 0f, dp(1).toFloat(), 0x99000000.toInt())
    }
    playerLiveBadge = TextView(this).apply {
      text = localized("مباشر", "LIVE")
      textSize = 9.5f
      letterSpacing = .1f
      isAllCaps = true
      visibility = View.GONE
      setTextColor(Color.WHITE)
      typeface = fontBold
      setPadding(dp(8), dp(2), dp(8), dp(2))
      background = GradientDrawable().apply {
        cornerRadius = dp(6).toFloat()
        setColor(colorAlert)
      }
    }
    playerGuideView = TextView(this).apply {
      setTextColor(colorTextMuted)
      textSize = 11.5f
      typeface = fontRegular
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
      setLineSpacing(0f, 1.1f)
      setPadding(0, dp(2), 0, 0)
      setShadowLayer(dp(4).toFloat(), 0f, dp(1).toFloat(), 0x99000000.toInt())
    }
    playerStatusView = TextView(this).apply {
      text = localized("جارٍ التحضير", "PREPARING")
      textSize = 9.5f
      letterSpacing = .1f
      setTextColor(colorGoldHi)
      typeface = fontBold
      setPadding(dp(9), dp(2), dp(9), dp(2))
      background = GradientDrawable().apply {
        cornerRadius = dp(6).toFloat()
        setColor(colorGlass)
        setStroke(strokeW, colorGoldSoft)
      }
      setOnClickListener {
        if (playerErrorRow.visibility == View.VISIBLE) retryCurrentPlayback()
      }
    }
    val playerLiveBadgeRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(playerLiveBadge, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(6) })
      addView(playerStatusView)
    }
    val playerInfoColumn = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(12) }
      addView(playerLiveBadgeRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(4) })
      addView(playerTitleView)
      addView(playerGuideView)
    }
    playerCloseButton = Button(this).apply {
      text = localized("رجوع", "BACK")
      contentDescription = localized("إغلاق المشغل", "Close player")
      isAllCaps = false
      textSize = 12f
      typeface = fontBold
      gravity = Gravity.CENTER
      setTextColor(colorTextPrimary)
      setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_player_back, 0, 0, 0)
      compoundDrawableTintList = ColorStateList.valueOf(colorTextPrimary)
      compoundDrawablePadding = dp(6)
      minWidth = 0
      minHeight = 0
      setPadding(dp(12), 0, dp(16), 0)
      backgroundTintList = null
      stateListAnimator = null
      background = glassPill(dp(99))
      layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(42))
      setOnClickListener { closeNativePlayer() }
    }
    val playerTopBar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(playerCloseButton)
      addView(playerInfoColumn)
    }

    playerFavoriteButton = createPlayerActionButton("SAVE", R.drawable.ic_player_favorite_border, localized("حفظ إلى المفضلة", "Save to favorites")) { toggleCurrentFavorite() }
    playerAudioButton = createPlayerActionButton("AUDIO", R.drawable.ic_player_audio, localized("مسار الصوت", "Audio track")) { showTrackDialog(C.TRACK_TYPE_AUDIO) }
    playerSubtitleButton = createPlayerActionButton("SUBTITLES", R.drawable.ic_player_subtitles, localized("الترجمة", "Subtitles")) { showTrackDialog(C.TRACK_TYPE_TEXT) }
    playerAspectButton = createPlayerActionButton("FIT", R.drawable.ic_player_aspect, localized("طريقة العرض", "Video fit")) { cycleResizeMode() }
    playerRotateButton = createPlayerActionButton("ROTATE", R.drawable.ic_player_rotate, localized("تدوير الشاشة", "Rotate screen")) { togglePlayerOrientation() }
    val playerSettingsButton = createPlayerActionButton(localized("إعدادات", "SETTINGS"), R.drawable.ic_player_settings, localized("إعدادات المشغل", "Player settings")) {
      showPlayerSettingsDialog()
    }
    val playerFeatureBar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      listOf(playerFavoriteButton, playerAudioButton, playerSubtitleButton, playerAspectButton, playerRotateButton, playerSettingsButton).forEach { button ->
        button.layoutParams = LinearLayout.LayoutParams(0, dp(54), 1f)
        addView(button)
      }
    }

    playerRetryButton = Button(this).apply {
      text = localized("إعادة المحاولة", "RETRY")
      contentDescription = localized("إعادة المحاولة", "Retry playback")
      isAllCaps = false
      textSize = 11.5f
      typeface = fontBold
      setTextColor(colorGoldInk)
      minWidth = 0
      minHeight = 0
      setPadding(dp(14), 0, dp(14), 0)
      backgroundTintList = null
      stateListAnimator = null
      background = GradientDrawable().apply {
        cornerRadius = dp(99).toFloat()
        setColor(colorGold)
      }
      setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_player_retry, 0, 0, 0)
      compoundDrawableTintList = ColorStateList.valueOf(colorGoldInk)
      compoundDrawablePadding = dp(6)
      layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)).apply { marginStart = dp(12) }
      setOnClickListener { retryCurrentPlayback() }
    }
    playerErrorRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      visibility = View.GONE
      setPadding(dp(14), dp(8), dp(8), dp(8))
      background = glassPill(dp(99), colorAlertSoft, colorAlert)
      addView(TextView(this@MainActivity).apply {
        text = localized("البث غير متاح", "Stream unavailable")
        textSize = 12f
        typeface = fontBold
        setTextColor(colorTextPrimary)
      })
      addView(playerRetryButton)
    }

    playerPreviousButton = createPlayerTransportButton(R.drawable.ic_player_previous, localized("السابق", "Previous")) {
      if (mediaPlayer.player.hasPreviousMediaItem()) mediaPlayer.player.seekToPreviousMediaItem()
      else mediaPlayer.player.seekTo(0L)
    }
    playerRewindWrap = createPlayerSkipButton(R.drawable.ic_player_skip_back, localized("إرجاع 10 ثوانٍ", "Rewind 10 seconds")) {
      mediaPlayer.player.seekTo((mediaPlayer.player.currentPosition - 10_000L).coerceAtLeast(0L))
    }
    playerPlayPauseButton = createPlayerTransportButton(R.drawable.ic_player_play, localized("تشغيل أو إيقاف مؤقت", "Play or pause"), 78, accented = true) {
      if (mediaPlayer.player.isPlaying) mediaPlayer.player.pause() else mediaPlayer.player.play()
    }
    playerForwardWrap = createPlayerSkipButton(R.drawable.ic_player_skip_forward, localized("تقديم 10 ثوانٍ", "Forward 10 seconds")) {
      val duration = mediaPlayer.player.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
      mediaPlayer.player.seekTo((mediaPlayer.player.currentPosition + 10_000L).coerceAtMost(duration))
    }
    playerNextButton = createPlayerTransportButton(R.drawable.ic_player_next, localized("التالي", "Next")) {
      if (mediaPlayer.player.hasNextMediaItem()) mediaPlayer.player.seekToNextMediaItem()
      else {
        val duration = mediaPlayer.player.duration
        if (duration > 0L) mediaPlayer.player.seekTo((duration - 1_000L).coerceAtLeast(0L))
      }
    }
    val playerTransportDock = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      addView(playerPreviousButton)
      addView(playerRewindWrap)
      addView(playerPlayPauseButton)
      addView(playerForwardWrap)
      addView(playerNextButton)
    }

    playerSeekBar = SeekBar(this).apply {
      max = 1_000
      progress = 0
      secondaryProgress = 0
      contentDescription = localized("موضع التشغيل", "Playback position")
      progressDrawable = getDrawable(R.drawable.player_seekbar_progress)
      thumb = getDrawable(R.drawable.player_seekbar_thumb)
      splitTrack = false
      setPadding(dp(10), 0, dp(10), 0)
      setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
        override fun onStartTrackingTouch(seekBar: SeekBar) {
          playerSeekInProgress = true
        }

        override fun onProgressChanged(seekBar: SeekBar, progress: Int, fromUser: Boolean) {
          if (!fromUser) return
          val duration = mediaPlayer.player.duration
          if (duration > 0L) playerTimeView.text = "${formatPlayerTime(duration * progress / 1_000L)} / ${formatPlayerTime(duration)}"
        }

        override fun onStopTrackingTouch(seekBar: SeekBar) {
          val duration = mediaPlayer.player.duration
          if (duration > 0L) mediaPlayer.player.seekTo(duration * seekBar.progress / 1_000L)
          playerSeekInProgress = false
          updatePlayerProgressUi()
        }
      })
    }
    playerTimeView = TextView(this).apply {
      text = "00:00 / 00:00"
      textSize = 12f
      typeface = fontBold
      setTextColor(colorTextPrimary)
      letterSpacing = .02f
      textDirection = View.TEXT_DIRECTION_LTR
    }
    val playerTimelineMeta = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(4), 0, dp(4), 0)
      addView(playerTimeView, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    }
    val playerBottomColumn = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      addView(playerSeekBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(30)))
      addView(playerTimelineMeta, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(2) })
      addView(playerFeatureBar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) })
    }

    val topScrim = View(this).apply {
      background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(colorScrimStrong, colorScrim, Color.TRANSPARENT))
    }
    val bottomScrim = View(this).apply {
      background = GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(colorScrimStrong, colorScrim, Color.TRANSPARENT))
    }
    playerChrome = FrameLayout(this).apply {
      visibility = View.GONE
      setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.nova_scrim_center))
      addView(topScrim, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(170), Gravity.TOP))
      addView(bottomScrim, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(260), Gravity.BOTTOM))
      addView(
        playerTopBar,
        FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP)
          .apply { setMargins(dp(16), dp(16), dp(16), 0) },
      )
      addView(
        playerErrorRow,
        FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL)
          .apply { topMargin = dp(96) },
      )
      addView(
        playerTransportDock,
        FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER),
      )
      addView(
        playerBottomColumn,
        FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM)
          .apply { setMargins(dp(12), 0, dp(12), dp(14)) },
      )
    }
    playerView.setOnClickListener {
      if (playerView.visibility != View.VISIBLE) return@setOnClickListener
      setPlayerChromeVisible(playerChrome.visibility != View.VISIBLE)
    }
    val root = FrameLayout(this).apply {
      addView(webView)
      addView(
        playerView,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        ),
      )
      addView(playerChrome, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      ))
    }

    setContentView(root)
    if (BuildConfig.DEBUG && intent.getBooleanExtra("debug_player_preview", false)) {
      "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4".let { url ->
        mainHandler.postDelayed({
          openNativePlayer(
            "debug-preview",
            url,
            CatalogItem(id = "debug-preview", title = "+Nova Player Preview", kind = "vod", streamUrl = url),
            null,
          )
        }, 500L)
      }
    }
    if (!(BuildConfig.DEBUG && intent.getBooleanExtra("debug_login_preview", false))) {
      registerDevice(deviceIdentity.installationId)
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (playerView.visibility == View.VISIBLE) closeNativePlayer()
        else if (webView.canGoBack()) webView.goBack() else finish()
      }
    })
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) enterImmersiveMode()
  }

  override fun onResume() {
    super.onResume()
    enterImmersiveMode()
  }

  private fun enterImmersiveMode() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowCompat.getInsetsController(window, window.decorView).run {
      hide(WindowInsetsCompat.Type.systemBars())
      systemBarsBehavior =
        androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }
  }

  override fun onDestroy() {
    sessionGeneration.incrementAndGet()
    mainHandler.removeCallbacksAndMessages(null)
    networkExecutor.shutdownNow()
    catalogPageExecutor.shutdownNow()
    saveCurrentProgress()
    mediaPlayer.close()
    webView.destroy()
    super.onDestroy()
  }

  override fun onStop() {
    if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) {
      saveCurrentProgress()
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || !isInPictureInPictureMode) {
        mediaPlayer.player.pause()
      }
    }
    super.onStop()
  }

  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    if (Build.VERSION.SDK_INT in Build.VERSION_CODES.O until Build.VERSION_CODES.S) {
      if (::playerView.isInitialized && playerView.visibility == View.VISIBLE && mediaPlayer.player.isPlaying) {
        enterPictureInPictureMode(
          PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))
            .build(),
        )
      }
    }
  }

  override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    if (isInPictureInPictureMode) {
      playerView.useController = false
      setPlayerChromeVisible(false)
    } else {
      playerView.useController = false
      if (playerView.visibility == View.VISIBLE) {
        setPlayerChromeVisible(true)
      }
    }
  }

  private fun updatePictureInPictureParams() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !::playerView.isInitialized) return
    val builder = PictureInPictureParams.Builder()
      .setAspectRatio(Rational(16, 9))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setAutoEnterEnabled(
        playerView.visibility == View.VISIBLE && mediaPlayer.player.isPlaying,
      )
    }
    setPictureInPictureParams(builder.build())
  }

  private fun registerDevice(installationId: String) {
    if (activeAuthSession() == null) {
      showActivationState("waiting")
      showAuthenticationState("signed_out")
    } else {
      resumeCustomerSession(deviceIdentity.virtualMac, deviceIdentity.deviceKey)
    }
  }

  private fun resumeCustomerSession(virtualMac: String, deviceKey: String) {
    val generation = sessionGeneration.incrementAndGet()
    networkExecutor.execute {
      try {
        showSignedInControls(true)
        openManagedSession(getValidAccessToken() ?: error("No customer session"), generation, virtualMac, deviceKey)
      } catch (error: Exception) {
        handleRefreshFailure(error, virtualMac, deviceKey, generation)
      }
    }
  }

  private fun openManagedSession(
    customerAccessToken: String,
    generation: Int,
    virtualMac: String,
    deviceKey: String,
  ) {
    val playerSession = api.openMobileSession(
      MobileSessionRequest(
        installationId = deviceIdentity.installationId,
        platform = "android",
        name = Build.MODEL.ifBlank { "Android device" },
        appVersion = packageManager.getPackageInfo(packageName, 0).versionName,
        osVersion = Build.VERSION.RELEASE,
      ),
      customerAccessToken,
    )
    if (networkExecutor.isShutdown || generation != sessionGeneration.get()) return
    playerSessionToken = playerSession.accessToken
    personalPlaylistRequest = null
    currentLibraryScope = "subscription:${playerSession.subscriptionId}"
    Log.i(LOG_TAG, "Authenticated managed player session issued")
    playerPreferences.edit().putString(LAST_SESSION_MODE_KEY, "account").apply()
    showActivationState("active")
    showSignedInControls(true)
    showPlaylistLoadState("loading", localized("جارٍ تحميل مكتبتك…", "Loading your library…"))
    loadCatalogAndStartHeartbeat(generation, virtualMac, deviceKey)
  }

  private fun loadCatalogAndStartHeartbeat(
    generation: Int,
    virtualMac: String,
    deviceKey: String,
  ) {
    if (networkExecutor.isShutdown || generation != sessionGeneration.get()) return
    val token = playerSessionToken ?: return
    try {
      catalogDiskCache.home(currentLibraryScope)?.let { cached ->
        Log.i(LOG_TAG, "Showing cached managed catalog while refreshing")
        showCatalogStatus(cached)
      }
      val catalog = api.getCatalog(token)
      Log.i(
        LOG_TAG,
        "Managed catalog loaded items=${catalog.items.size} categories=${catalog.categories.size}",
      )
      catalogDiskCache.replace(currentLibraryScope, catalog)
      showCatalogStatus(catalog)
      scheduleHeartbeat(generation, virtualMac, deviceKey, 30_000)
    } catch (error: ApiException) {
      Log.w(LOG_TAG, "Managed catalog request failed status=${error.statusCode}")
      if (error.statusCode == 401) {
        playerSessionToken = null
        showActivationState("waiting")
        schedulePollForCurrentSession(generation, virtualMac, deviceKey, 1_000)
      } else if (error.statusCode == 202) {
        showActivationState("active")
        showPlaylistLoadState(
          "loading",
          localized(
            "يتم تجهيز مكتبتك لأول مرة… سنعرضها تلقائياً عند جاهزيتها.",
            "Preparing your catalog for the first time… It will appear automatically when ready.",
          ),
        )
        scheduleCatalogRetry(generation, virtualMac, deviceKey, 3_000)
      } else {
        showActivationState("active")
        showPlaylistLoadState("error", "The playlist service is temporarily unavailable. Retrying…")
        scheduleCatalogRetry(generation, virtualMac, deviceKey, 10_000)
      }
    } catch (error: IOException) {
      Log.w(LOG_TAG, "Managed catalog request failed", error)
      showActivationState("active")
      showPlaylistLoadState("error", "Could not load the playlist yet. Retrying…")
      scheduleCatalogRetry(generation, virtualMac, deviceKey, 10_000)
    }
  }

  private fun scheduleCatalogRetry(
    generation: Int,
    virtualMac: String,
    deviceKey: String,
    delayMillis: Long,
  ) {
    mainHandler.postDelayed({
      if (!networkExecutor.isShutdown && generation == sessionGeneration.get()) {
        networkExecutor.execute {
          loadCatalogAndStartHeartbeat(generation, virtualMac, deviceKey)
        }
      }
    }, delayMillis)
  }

  private fun scheduleHeartbeat(
    generation: Int,
    virtualMac: String,
    deviceKey: String,
    delayMillis: Long,
  ) {
    mainHandler.postDelayed({
      if (!networkExecutor.isShutdown && generation == sessionGeneration.get()) {
        networkExecutor.execute { sendHeartbeat(generation, virtualMac, deviceKey) }
      }
    }, delayMillis)
  }

  private fun sendHeartbeat(generation: Int, virtualMac: String, deviceKey: String) {
    val token = playerSessionToken ?: return
    try {
      val result = api.heartbeat(token)
      scheduleHeartbeat(generation, virtualMac, deviceKey, result.nextHeartbeatInSeconds * 1_000L)
    } catch (error: ApiException) {
      if (error.statusCode == 401) {
        playerSessionToken = null
        showActivationState("waiting")
        schedulePollForCurrentSession(generation, virtualMac, deviceKey, 1_000)
      } else {
        scheduleHeartbeat(generation, virtualMac, deviceKey, 10_000)
      }
    } catch (_: IOException) {
      scheduleHeartbeat(generation, virtualMac, deviceKey, 10_000)
    }
  }

  private fun schedulePollForCurrentSession(
    generation: Int,
    virtualMac: String,
    deviceKey: String,
    delayMillis: Long,
  ) {
    mainHandler.postDelayed({
      if (!networkExecutor.isShutdown && generation == sessionGeneration.get()) {
        networkExecutor.execute {
          try {
            openManagedSession(
              getValidAccessToken() ?: error("No customer session"),
              generation,
              virtualMac,
              deviceKey,
            )
          } catch (error: Exception) {
            handleRefreshFailure(error, virtualMac, deviceKey, generation)
          }
        }
      }
    }, delayMillis)
  }

  private fun showCatalogStatus(catalog: CatalogSnapshot) {
    synchronized(catalogPageCache) {
      if (catalogPageCacheScope != currentLibraryScope) {
        catalogPageCache.clear()
        catalogPageCacheScope = currentLibraryScope
      }
    }
    val railItems = catalog.rails?.let { it.trending + it.latest + it.recommended }.orEmpty()
    // A session may paint a cached snapshot first and a fresh one right after
    // (personal playlists: compact cache, then a one-package-per-kind preview).
    // The WebView keeps the union of everything it was sent, so the lookup map
    // play() resolves against must keep it too — within one library scope.
    val previous = if (catalogItemsScope == currentLibraryScope) catalogItems.values else emptyList()
    catalogItemsScope = currentLibraryScope
    catalogItems = (previous + catalog.items + railItems).associateBy(::catalogItemKey)
    showCatalogStatusPayload(catalog, "onCatalogLoaded")
  }

  private fun showCatalogPageStatus(catalog: CatalogSnapshot, kind: String, categoryId: String?) {
    catalogItems = (catalogItems.values + catalog.items).associateBy(::catalogItemKey)
    Log.i(
      LOG_TAG,
      "Catalog page loaded items=${catalog.items.size} offset=${catalog.offset} total=${catalog.total} hasMore=${catalog.hasMore}",
    )
    showCatalogStatusPayload(catalog, "onCatalogPageLoaded", pageKind = kind, pageCategoryId = categoryId)
  }

  private fun showCatalogSearchStatus(catalog: CatalogSnapshot, query: String) {
    catalogItems = (catalogItems.values + catalog.items).associateBy(::catalogItemKey)
    showCatalogStatusPayload(catalog, "onCatalogSearchLoaded", query)
  }

  private fun showCatalogStatusPayload(
    catalog: CatalogSnapshot,
    callback: String,
    search: String? = null,
    pageKind: String? = null,
    pageCategoryId: String? = null,
  ) {
    val categories = JSONArray().apply {
      catalog.categories.forEach { category ->
        put(JSONObject().apply {
          put("id", category.id)
          put("name", category.name)
          put("kind", category.kind)
          put("itemCount", category.itemCount ?: JSONObject.NULL)
        })
      }
    }
    val items = JSONArray().apply {
      catalog.items.forEach { item ->
        put(JSONObject().apply {
          put("id", item.id)
          put("title", item.title)
          put("kind", item.kind)
          put("categoryId", item.categoryId ?: JSONObject.NULL)
          put("logoUrl", item.logoUrl ?: JSONObject.NULL)
          put("description", item.description ?: JSONObject.NULL)
          put("year", item.year ?: JSONObject.NULL)
        })
      }
    }
    fun railItems(values: List<CatalogItem>) = JSONArray().apply {
      values.forEach { item -> put(JSONObject().apply {
        put("id", item.id); put("title", item.title); put("kind", item.kind)
        put("categoryId", item.categoryId ?: JSONObject.NULL)
        put("logoUrl", item.logoUrl ?: JSONObject.NULL)
        put("description", item.description ?: JSONObject.NULL); put("year", item.year ?: JSONObject.NULL)
      }) }
    }
    val payload = JSONObject().apply {
      put("provider", catalog.provider)
      put("managed", playerSessionToken != null)
      put("categories", categories)
      put("items", items)
      put("offset", catalog.offset)
      put("limit", catalog.limit)
      put("total", catalog.total)
      put("hasMore", catalog.hasMore)
      pageKind?.let { put("pageKind", it) }
      pageCategoryId?.let { put("pageCategoryId", it) }
      catalog.rails?.let { rails -> put("rails", JSONObject().apply {
        put("trending", railItems(rails.trending))
        put("latest", railItems(rails.latest))
        put("recommended", railItems(rails.recommended))
      }) }
    }.toString()
    mainHandler.post {
      val suffix = if (search == null) "" else ",${JSONObject.quote(search)}"
      webView.evaluateJavascript("window.$callback && window.$callback($payload$suffix)", null)
    }
  }

  private fun catalogItemKey(item: CatalogItem): String =
    catalogItemKey(item.kind, item.id)

  private fun catalogItemKey(kind: String, id: String): String = "$kind:$id"

  private inner class NativePlaybackBridge {
    @JavascriptInterface
    fun setAppLanguage(language: String) {
      appLanguage = if (language == "en") "en" else "ar"
      playerPreferences.edit().putString(APP_LANGUAGE_KEY, appLanguage).apply()
      mainHandler.post { applyNativePlayerLanguage() }
    }

    @JavascriptInterface
    fun signOut() {
      mainHandler.post { signOutCustomer() }
    }

    @JavascriptInterface
    fun getAccountEmail(): String = activeAuthSession()?.let { session ->
      session.email ?: accountEmailFromAccessToken(session.accessToken)
    }.orEmpty()

    @JavascriptInterface
    fun useManagedActivation() {
      personalPlaylistRequest = null
      catalogItems = emptyMap()
      episodeStreams = emptyMap()
      episodeItems = emptyMap()
      if (activeAuthSession() == null) {
        showAuthenticationState("signed_out")
      } else {
        resumeCustomerSession(deviceIdentity.virtualMac, deviceIdentity.deviceKey)
      }
    }

    @JavascriptInterface
    fun signIn(email: String, password: String, rememberMe: Boolean) {
      if (email.isBlank() || password.isBlank()) {
        showSignInError("Enter your email address and password.")
        return
      }
      signInCustomer(email, password, rememberMe, deviceIdentity.virtualMac, deviceIdentity.deviceKey)
    }

    @JavascriptInterface
    fun loadPersonalXtream(host: String, username: String, password: String) {
      loadPersonalPlaylist(
        optimizePersonalPlaylistRequest(IptvPreviewRequest(
          type = "xtream",
          host = host,
          username = username,
          password = password,
        )),
      )
    }

    @JavascriptInterface
    fun loadPersonalM3u(url: String) {
      loadPersonalPlaylist(optimizePersonalPlaylistRequest(IptvPreviewRequest(type = "m3u", url = url)))
    }

    @JavascriptInterface
    fun loadCatalogPage(kind: String, categoryId: String?, offset: Int) {
      if (kind !in setOf("live", "vod", "series") || offset < 0) return
      val token = playerSessionToken
      val personalRequest = personalPlaylistRequest
      val generation = sessionGeneration.get()
      if (token == null && personalRequest == null) return
      if (token == null && personalRequest?.type == "xtream" && categoryId == null) {
        showPlaylistLoadState("error", "Choose a provider category to load more personal items.")
        return
      }
      val pageKey = "$currentLibraryScope:$kind:${categoryId.orEmpty()}:$offset"
      synchronized(catalogPageCache) { catalogPageCache[pageKey] }?.let { cached ->
        showCatalogPageStatus(cached, kind, categoryId)
        return
      }
      catalogPageExecutor.execute {
        try {
          val page = personalRequest?.let { request ->
            catalogDiskCache.page(CatalogCache.scopeFor(request), kind, categoryId, offset, 300)
              ?.takeIf { it.items.isNotEmpty() }
          } ?: if (token != null) {
            api.getCatalog(token, kind, offset, 300, categoryId)
          } else {
            personalIptv.loadCatalogPage(personalRequest!!, kind, categoryId, offset, 300)
          }
          if (generation != sessionGeneration.get()) return@execute
          personalRequest?.let { catalogDiskCache.putPage(CatalogCache.scopeFor(it), page) }
          synchronized(catalogPageCache) { catalogPageCache[pageKey] = page }
          showCatalogPageStatus(page, kind, categoryId)
        } catch (error: Exception) {
          if (generation != sessionGeneration.get()) return@execute
          Log.w(
            LOG_TAG,
            "Catalog page failed (${error::class.java.simpleName}, status=" +
              ((error as? ApiException)?.statusCode?.toString() ?: "none") + ")",
          )
          mainHandler.post {
            webView.evaluateJavascript(
              "window.onCatalogPageFailed && window.onCatalogPageFailed(${JSONObject.quote(personalPlaylistErrorMessage(error))})",
              null,
            )
          }
        }
      }
    }

    @JavascriptInterface
    fun searchCatalog(kind: String, query: String, offset: Int) {
      if (kind !in setOf("live", "vod", "series") || offset < 0) return
      val normalized = query.trim()
      if (normalized.isEmpty()) return
      val token = playerSessionToken
      val personalRequest = personalPlaylistRequest
      val generation = sessionGeneration.get()
      if (token == null && personalRequest == null) return
      networkExecutor.execute {
        try {
          val result = if (token != null) {
            api.getCatalog(token, kind, offset, 300, null, normalized)
          } else {
            personalIptv.searchCatalog(personalRequest!!, kind, normalized, offset, 300)
          }
          if (generation != sessionGeneration.get()) return@execute
          showCatalogSearchStatus(result, normalized)
        } catch (error: Exception) {
          if (generation != sessionGeneration.get()) return@execute
          Log.w(
            LOG_TAG,
            "Catalog search failed (${error::class.java.simpleName}, status=" +
              ((error as? ApiException)?.statusCode?.toString() ?: "none") + ")",
          )
          mainHandler.post {
            webView.evaluateJavascript(
              "window.onCatalogSearchFailed && window.onCatalogSearchFailed(${JSONObject.quote(personalPlaylistErrorMessage(error))})",
              null,
            )
          }
        }
      }
    }

    @JavascriptInterface
    fun getFavoriteIds(): String = JSONArray(favoriteIds().toList()).toString()

    @JavascriptInterface
    fun toggleFavorite(itemId: String, kind: String): Boolean = toggleFavoriteId(itemId, kind)

    @JavascriptInterface
    fun getPlaybackProgress(): String = playbackProgressPayload().toString()

    @JavascriptInterface
    fun getPlayerSettings(): String = JSONObject().apply {
      put("autoResume", playerPreferences.getBoolean(AUTO_RESUME_KEY, true))
    }.toString()

    @JavascriptInterface
    fun setAutoResume(enabled: Boolean) {
      playerPreferences.edit().putBoolean(AUTO_RESUME_KEY, enabled).apply()
    }

    @JavascriptInterface
    fun play(itemId: String, kind: String) {
      val item = catalogItems[catalogItemKey(kind, itemId)]
      val episode = episodeItems[itemId]
      val streamUrl = item?.streamUrl ?: episode?.streamUrl ?: episodeStreams[itemId] ?: return
      mainHandler.post { openNativePlayer(itemId, streamUrl, item, episode) }
    }

    @JavascriptInterface
    fun openSeries(seriesId: String) {
      if (!seriesId.matches(Regex("^[0-9]+$"))) return
      val token = playerSessionToken
      val personalRequest = personalPlaylistRequest
      if (token == null && personalRequest?.type != "xtream") return
      networkExecutor.execute {
        try {
          val detail = if (token != null) {
            api.getSeriesDetail(seriesId, token)
          } else {
            personalIptv.getSeriesDetail(personalRequest!!, seriesId)
          }
          episodeStreams = detail.episodes.associate { it.id to it.streamUrl }
          episodeItems = detail.episodes.associateBy(CatalogEpisode::id)
          val episodes = JSONArray().apply {
            detail.episodes.forEach { episode ->
              put(JSONObject().apply {
                put("id", episode.id)
                put("title", episode.title)
                put("season", episode.season)
                put("episode", episode.episode)
                put("description", episode.description ?: JSONObject.NULL)
              })
            }
          }
          mainHandler.post {
            webView.evaluateJavascript(
              "window.onSeriesLoaded && window.onSeriesLoaded(${JSONObject.quote(seriesId)},$episodes)",
              null,
            )
          }
        } catch (_: Exception) {
          mainHandler.post {
            webView.evaluateJavascript("window.onSeriesLoadFailed && window.onSeriesLoadFailed()", null)
          }
        }
      }
    }
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  private fun localized(arabic: String, english: String): String = if (appLanguage == "ar") arabic else english

  private fun applyNativePlayerLanguage() {
    if (!::playerFavoriteButton.isInitialized) return
    playerCloseButton.contentDescription = localized("إغلاق المشغل", "Close player")
    playerCloseButton.text = localized("رجوع", "BACK")
    playerRetryButton.text = localized("إعادة المحاولة", "RETRY")
    playerRetryButton.contentDescription = localized("إعادة المحاولة", "Retry playback")
    playerRotateButton.text = localized("تدوير", "ROTATE")
    playerRotateButton.contentDescription = localized("تدوير الشاشة", "Rotate screen")
    playerFavoriteButton.contentDescription = localized("حفظ إلى المفضلة", "Save to favorites")
    playerAudioButton.contentDescription = localized("مسار الصوت", "Audio track")
    playerSubtitleButton.contentDescription = localized("الترجمة", "Subtitles")
    playerAspectButton.contentDescription = localized("طريقة العرض", "Video fit")
    playerLiveBadge.text = localized("مباشر", "LIVE")
    playerPreviousButton.contentDescription = localized("السابق", "Previous")
    playerNextButton.contentDescription = localized("التالي", "Next")
    playerSeekBar.contentDescription = localized("موضع التشغيل", "Playback position")
    updateFavoriteButton()
    updateTrackButtons(mediaPlayer.player.currentTracks)
    setPlayerResizeMode(playerResizeModeIndex)
  }

  /** Live channels have nothing meaningful to skip/rewind/queue, so those
   * transport controls are hidden (not merely disabled) and an explicit LIVE
   * badge replaces the old app's implicit "disabled seek bar" signal. */
  private fun updateLiveModeGating(isLive: Boolean) {
    val visibility = if (isLive) View.GONE else View.VISIBLE
    playerPreviousButton.visibility = visibility
    playerNextButton.visibility = visibility
    playerRewindWrap.visibility = visibility
    playerForwardWrap.visibility = visibility
    playerLiveBadge.visibility = if (isLive) View.VISIBLE else View.GONE
  }

  private fun playerPanelBackground(fillColor: Int, strokeColor: Int): GradientDrawable =
    GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = resources.getDimensionPixelSize(R.dimen.player_radius_lg).toFloat()
      setColor(fillColor)
      setStroke(resources.getDimensionPixelSize(R.dimen.player_stroke), strokeColor)
    }

  /** Bottom tool-row item: a glyph with a small caption under it, no box. */
  private fun createPlayerActionButton(label: String, iconRes: Int, description: String, onClick: () -> Unit): Button =
    Button(this).apply {
      text = label
      contentDescription = description
      isAllCaps = false
      textSize = 9.5f
      gravity = Gravity.CENTER
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
      typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
      setTextColor(ContextCompat.getColor(this@MainActivity, R.color.nova_text_muted))
      setCompoundDrawablesRelativeWithIntrinsicBounds(0, iconRes, 0, 0)
      compoundDrawableTintList = ColorStateList.valueOf(ContextCompat.getColor(this@MainActivity, R.color.nova_text_primary))
      compoundDrawablePadding = dp(3)
      minWidth = 0
      minHeight = 0
      setPadding(dp(2), dp(6), dp(2), dp(4))
      backgroundTintList = null
      stateListAnimator = null
      background = GradientDrawable().apply { setColor(Color.TRANSPARENT) }
      setOnClickListener { onClick() }
    }

  /**
   * Transport glyph. Secondary buttons are borderless; the accented one (play /
   * pause) is a solid gold disc with a dark glyph — the single loudest element
   * of the player, so it is the only filled control on screen.
   */
  private fun createPlayerTransportButton(
    iconRes: Int,
    description: String,
    sizeDp: Int = 54,
    accented: Boolean = false,
    onClick: () -> Unit,
  ): ImageButton = ImageButton(this).apply {
    setImageResource(iconRes)
    contentDescription = description
    scaleType = android.widget.ImageView.ScaleType.CENTER_INSIDE
    val pad = if (accented) sizeDp / 4 else 14
    setPadding(dp(pad), dp(pad), dp(pad), dp(pad))
    backgroundTintList = null
    stateListAnimator = null
    if (accented) {
      setColorFilter(ContextCompat.getColor(this@MainActivity, R.color.nova_gold_ink))
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        colors = intArrayOf(
          ContextCompat.getColor(this@MainActivity, R.color.nova_gold_hi),
          ContextCompat.getColor(this@MainActivity, R.color.nova_gold),
        )
        orientation = GradientDrawable.Orientation.TL_BR
      }
      elevation = dp(10).toFloat()
    } else {
      setColorFilter(ContextCompat.getColor(this@MainActivity, R.color.nova_text_primary))
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.TRANSPARENT)
      }
    }
    layoutParams = LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp)).apply {
      setMargins(dp(if (accented) 14 else 2), 0, dp(if (accented) 14 else 2), 0)
    }
    setOnClickListener { onClick() }
  }

  /** A ±10 s skip control: the arc glyph with a small "10" set inside it. */
  private fun createPlayerSkipButton(
    iconRes: Int,
    description: String,
    onClick: () -> Unit,
  ): FrameLayout {
    val icon = ImageButton(this).apply {
      setImageResource(iconRes)
      setColorFilter(ContextCompat.getColor(this@MainActivity, R.color.nova_text_primary))
      scaleType = android.widget.ImageView.ScaleType.CENTER_INSIDE
      contentDescription = description
      setPadding(dp(12), dp(12), dp(12), dp(12))
      backgroundTintList = null
      stateListAnimator = null
      background = GradientDrawable().apply { setColor(Color.TRANSPARENT) }
      layoutParams = FrameLayout.LayoutParams(dp(54), dp(54))
      setOnClickListener { onClick() }
    }
    val badge = TextView(this).apply {
      text = "10"
      textSize = 8.5f
      setTextColor(ContextCompat.getColor(this@MainActivity, R.color.nova_text_primary))
      typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD)
      isClickable = false
      isFocusable = false
    }
    return FrameLayout(this).apply {
      layoutParams = LinearLayout.LayoutParams(dp(54), dp(54)).apply {
        setMargins(dp(2), 0, dp(2), 0)
      }
      addView(icon)
      addView(badge, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
        Gravity.CENTER,
      ).apply { topMargin = dp(3) })
    }
  }

  private fun updatePlayerProgressUi() {
    if (!::playerSeekBar.isInitialized || !::playerTimeView.isInitialized || !::playerPlayPauseButton.isInitialized) return
    val player = mediaPlayer.player
    val duration = player.duration
    val position = player.currentPosition.coerceAtLeast(0L)
    val hasDuration = duration > 0L && duration != C.TIME_UNSET
    if (!playerSeekInProgress) {
      playerSeekBar.progress = if (hasDuration) ((position * 1_000L / duration).coerceIn(0L, 1_000L)).toInt() else 0
      playerSeekBar.secondaryProgress = if (hasDuration) {
        ((player.bufferedPosition.coerceAtLeast(0L) * 1_000L / duration).coerceIn(0L, 1_000L)).toInt()
      } else 0
      playerTimeView.text = if (hasDuration) {
        "${formatPlayerTime(position)} / ${formatPlayerTime(duration)}"
      } else {
        "${formatPlayerTime(position)} / LIVE"
      }
    }
    playerSeekBar.isEnabled = hasDuration
    playerSeekBar.alpha = if (hasDuration) 1f else .72f
    playerPlayPauseButton.setImageResource(
      if (player.isPlaying) R.drawable.ic_player_pause else R.drawable.ic_player_play,
    )
  }

  private fun formatPlayerTime(milliseconds: Long): String {
    val totalSeconds = (milliseconds.coerceAtLeast(0L) / 1_000L)
    val hours = totalSeconds / 3_600L
    val minutes = (totalSeconds % 3_600L) / 60L
    val seconds = totalSeconds % 60L
    return if (hours > 0L) "%d:%02d:%02d".format(Locale.ROOT, hours, minutes, seconds)
    else "%02d:%02d".format(Locale.ROOT, minutes, seconds)
  }

  private fun showPlayerSettingsDialog() {
    val labels = arrayOf(
      localized("احتواء الفيديو", "Fit video"),
      localized("تكبير الفيديو", "Zoom video"),
      localized("ملء الشاشة", "Fill screen"),
      localized("تبديل الاستئناف التلقائي", "Toggle auto-resume"),
    )
    val dialog = AlertDialog.Builder(this)
      .setTitle(localized("إعدادات المشغل", "Player settings"))
      .setItems(labels) { _, index ->
        when (index) {
          0 -> setPlayerResizeMode(0)
          1 -> setPlayerResizeMode(1)
          2 -> setPlayerResizeMode(2)
          else -> {
            val enabled = !playerPreferences.getBoolean(AUTO_RESUME_KEY, true)
            playerPreferences.edit().putBoolean(AUTO_RESUME_KEY, enabled).apply()
            Toast.makeText(
              this,
              if (enabled) localized("تم تفعيل الاستئناف التلقائي", "Auto-resume enabled")
              else localized("تم إيقاف الاستئناف التلقائي", "Auto-resume disabled"),
              Toast.LENGTH_SHORT,
            ).show()
          }
        }
      }
      .setNegativeButton(localized("إغلاق", "Close"), null)
      .show()
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setDimAmount(.72f)
    }
    dialog.findViewById<View>(resources.getIdentifier("parentPanel", "id", "android"))?.apply {
      background = playerPanelBackground(0xFF0B192B.toInt(), 0x80678BAF.toInt())
      clipToOutline = true
      elevation = dp(18).toFloat()
    }
    dialog.listView.apply {
      setBackgroundColor(0xFF0B192B.toInt())
      divider = ColorDrawable(0x33243D5C)
      dividerHeight = dp(1)
      setPadding(0, dp(6), 0, dp(6))
    }
    dialog.findViewById<TextView>(resources.getIdentifier("alertTitle", "id", "android"))?.apply {
      setTextColor(Color.WHITE)
      textSize = 19f
    }
    dialog.getButton(AlertDialog.BUTTON_NEGATIVE)?.setTextColor(Color.rgb(232, 201, 122))
  }

  private fun setPlayerTitle(title: String) {
    val styled = SpannableString(title)
    val separator = title.indexOf('|')
    val accentEnd = when {
      separator in 1..5 -> separator + 1
      else -> title.indexOf(' ').takeIf { it in 1..4 } ?: 0
    }
    if (accentEnd > 0) {
      styled.setSpan(
        ForegroundColorSpan(ContextCompat.getColor(this, R.color.nova_gold_hi)),
        0,
        accentEnd,
        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
      )
    }
    playerTitleView.text = styled
  }

  private fun setPlayerChromeVisible(visible: Boolean) {
    if (!::playerChrome.isInitialized || !::playerView.isInitialized) return
    playerChrome.visibility = if (visible) View.VISIBLE else View.GONE
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) playerView.setRenderEffect(null)
  }

  private fun openNativePlayer(
    itemId: String,
    streamUrl: String,
    item: CatalogItem?,
    episode: CatalogEpisode?,
  ) {
    // Keep the device's current physical orientation when playback opens. The
    // sensor remains enabled so rotating the phone naturally relays out the
    // same fitted player in portrait or either landscape direction.
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR
    saveCurrentProgress()
    currentPlaybackId = itemId
    currentPlaybackKind = item?.kind ?: "episode"
    currentDiscoveryId = item?.id ?: episode?.seriesId
    currentDiscoveryKind = item?.kind ?: episode?.let { "series" }
    currentPlaybackTitle = item?.title ?: episode?.title ?: "+Nova"
    currentPlaybackUrl = streamUrl
    currentPlaybackFallbackAttempted = false
    setPlayerTitle(currentPlaybackTitle ?: "+Nova")
    playerGuideView.text = when {
      item?.kind == "live" -> localized("جارٍ تحميل دليل البرامج…", "Loading programme guide…")
      !episode?.description.isNullOrBlank() -> episode.description
      !item?.description.isNullOrBlank() -> item.description
      !item?.year.isNullOrBlank() -> item.year
      else -> localized("تشغيل أصلي وآمن من +Nova", "+Nova secure native playback")
    }
    updateFavoriteButton()
    updateTrackButtons(mediaPlayer.player.currentTracks)
    updateLiveModeGating(item?.kind == "live")
    playerStatusView.text = localized("جارٍ التحضير", "PREPARING")
    playerErrorRow.visibility = View.GONE
    val resumePosition = resumePosition(itemId, currentPlaybackKind)
    playbackRequestedAtElapsed = SystemClock.elapsedRealtime()
    playbackStartupReported = false
    viewingStartedReported = false
    viewingWatchMillis = 0L
    viewingLastTickElapsed = SystemClock.elapsedRealtime()
    mediaPlayer.play(streamUrl, currentPlaybackTitle, resumePosition)
    playerView.visibility = View.VISIBLE
    playerView.keepScreenOn = true
    setPlayerChromeVisible(true)
    mainHandler.removeCallbacks(playerProgressUpdater)
    mainHandler.post(playerProgressUpdater)
    playerView.showController()
    updatePictureInPictureParams()
    if (item?.kind == "live") loadChannelEpg(item)
  }

  private fun retryCurrentPlayback() {
    if (currentPlaybackUrl.isNullOrBlank()) return
    playerErrorRow.visibility = View.GONE
    playerStatusView.text = localized("جارٍ إعادة المحاولة", "RETRYING")
    mediaPlayer.retry()
    playerView.showController()
  }

  private fun showPlaybackError(error: PlaybackException) {
    val fallbackUrl = currentPlaybackUrl
      ?.takeIf { currentPlaybackKind == "live" && !currentPlaybackFallbackAttempted }
      ?.takeIf { it.substringBefore('?').endsWith(".ts", ignoreCase = true) }
      ?.replace(Regex("\\.ts(?=\\?|$)", RegexOption.IGNORE_CASE), ".m3u8")
    if (fallbackUrl != null) {
      currentPlaybackFallbackAttempted = true
      currentPlaybackUrl = fallbackUrl
      playerStatusView.text = localized("تجربة صيغة بث بديلة", "TRYING ALTERNATE STREAM")
      playerErrorRow.visibility = View.GONE
      mediaPlayer.play(fallbackUrl, currentPlaybackTitle)
      return
    }
    val decoderDetails = generateSequence<Throwable>(error) { it.cause }
      .joinToString(" ") { "${it.message.orEmpty()} ${it.javaClass.simpleName}" }
      .uppercase(Locale.ROOT)
    val message = if (
      error.errorCode in setOf(
        PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
        PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
        PlaybackException.ERROR_CODE_DECODING_FAILED,
      ) && (decoderDetails.contains("3840") || decoderDetails.contains("2160") || decoderDetails.contains("HEVC"))
    ) {
      localized(
        "هذا بث 4K HEVC حقيقي، لكن الجهاز لا يدعم ملف الترميز الخاص به. اختر نسخة HD/FHD من المزود؛ وتبقى 4K متاحة على الأجهزة المتوافقة.",
        "This is a real 4K HEVC stream, but this device cannot decode its profile. Choose the provider's HD/FHD version; 4K remains available on compatible devices.",
      )
    } else {
      when (error.errorCode) {
        PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
        PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
        PlaybackException.ERROR_CODE_DECODING_FAILED ->
          localized("لا يستطيع هذا الجهاز فك ترميز صيغة الفيديو. جرّب جودة أخرى يوفرها المزود.", "This device cannot decode the stream's video format. Try another quality supplied by the provider.")
        PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ->
          localized("رفض المزود هذا البث أو أن القناة غير متاحة حالياً.", "The provider rejected this stream or the channel is currently offline.")
        PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
        PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
          localized("انقطع الاتصال بالمزود أو انتهت مهلة الطلب.", "The connection to the provider was interrupted or timed out.")
        PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
        PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED ->
          localized("يستخدم هذا البث حاوية وسائط تالفة أو غير مدعومة.", "This stream uses a malformed or unsupported media container.")
        else -> localized("فشل تشغيل هذا البث (${error.errorCodeName}).", "Playback failed for this stream (${error.errorCodeName}).")
      }
    }
    playerStatusView.text = localized("إعادة المحاولة", "RETRY")
    playerGuideView.text = message
    playerErrorRow.visibility = View.VISIBLE
    setPlayerChromeVisible(true)
    playerView.showController()
    Toast.makeText(this, message, Toast.LENGTH_LONG).show()
  }

  private fun loadChannelEpg(item: CatalogItem) {
    if (!item.id.matches(Regex("^[0-9]+$"))) {
      playerGuideView.text = localized("دليل البرامج غير متاح لهذا المصدر.", "Programme guide is not available for this source.")
      return
    }
    val requestedId = item.id
    val token = playerSessionToken
    val personalRequest = personalPlaylistRequest
    networkExecutor.execute {
      val guide = try {
        when {
          token != null -> api.getChannelEpg(requestedId, token)
          personalRequest != null -> personalIptv.getShortEpg(personalRequest, requestedId)
          else -> ChannelEpg(requestedId)
        }
      } catch (error: Exception) {
        Log.d(LOG_TAG, "Programme guide unavailable for stream $requestedId: ${error::class.java.simpleName}")
        ChannelEpg(requestedId)
      }
      mainHandler.post {
        if (currentPlaybackId == requestedId) playerGuideView.text = formatGuide(guide)
      }
    }
  }

  private fun formatGuide(guide: ChannelEpg): String {
    if (guide.programmes.isEmpty()) return localized("لا يتوفر دليل برامج من هذا المزود.", "No programme guide supplied by this provider.")
    val nowEpoch = Instant.now().epochSecond
    val currentIndex = guide.programmes.indexOfFirst { programme ->
      val start = programme.startTimestamp
      val stop = programme.stopTimestamp
      start != null && stop != null && nowEpoch in start until stop
    }
    if (currentIndex >= 0) {
      val current = guide.programmes[currentIndex]
      val next = guide.programmes.getOrNull(currentIndex + 1)
      val currentLine = "${localized("الآن", "NOW")} ${epgTime(current.startTimestamp)}  ${current.title}".trim()
      val nextLine = next?.let { "${localized("التالي", "NEXT")} ${epgTime(it.startTimestamp)}  ${it.title}".trim() }
      return listOfNotNull(currentLine, nextLine, current.description?.take(120)).joinToString("\n")
    }
    val upcoming = guide.programmes.firstOrNull { (it.startTimestamp ?: 0L) > nowEpoch }
      ?: guide.programmes.first()
    return listOf(
      "${localized("التالي", "NEXT")} ${epgTime(upcoming.startTimestamp)}  ${upcoming.title}".trim(),
      upcoming.description?.take(120),
    ).filterNotNull().joinToString("\n")
  }

  private fun epgTime(epochSeconds: Long?): String {
    if (epochSeconds == null || epochSeconds <= 0L) return ""
    return Instant.ofEpochSecond(epochSeconds)
      .atZone(ZoneId.systemDefault())
      .format(DateTimeFormatter.ofPattern("HH:mm"))
  }

  private fun favoriteIds(): Set<String> =
    playerPreferences.getStringSet(favoriteStorageKey(), emptySet())?.toSet() ?: emptySet()

  private fun favoriteStorageKey() = "$FAVORITE_IDS_KEY.$currentLibraryScope"

  private fun toggleCurrentFavorite() {
    val itemId = currentPlaybackId ?: return
    val kind = currentPlaybackKind ?: return
    toggleFavoriteId(itemId, kind)
    notifyFavoriteChanged(itemId, kind)
  }

  private fun toggleFavoriteId(itemId: String, kind: String): Boolean {
    val key = catalogItemKey(kind, itemId)
    val favorites = favoriteIds().toMutableSet()
    val selected = if (key in favorites) {
      favorites.remove(key)
      false
    } else {
      favorites.add(key)
      true
    }
    playerPreferences.edit().putStringSet(favoriteStorageKey(), favorites).apply()
    mainHandler.post {
      if (currentPlaybackId == itemId && currentPlaybackKind == kind) updateFavoriteButton()
    }
    return selected
  }

  private fun updateFavoriteButton() {
    val selected = currentPlaybackId?.let { itemId ->
      currentPlaybackKind?.let { kind -> catalogItemKey(kind, itemId) in favoriteIds() }
    } == true
    playerFavoriteButton.text = if (selected) localized("محفوظ", "SAVED") else localized("حفظ", "SAVE")
    playerFavoriteButton.setCompoundDrawablesRelativeWithIntrinsicBounds(
      0,
      if (selected) R.drawable.ic_player_favorite else R.drawable.ic_player_favorite_border,
      0,
      0,
    )
  }

  private fun notifyFavoriteChanged(itemId: String, kind: String) {
    if (!::webView.isInitialized) return
    val key = catalogItemKey(kind, itemId)
    val selected = key in favoriteIds()
    webView.evaluateJavascript(
      "window.onNativeFavoriteChanged && window.onNativeFavoriteChanged(${JSONObject.quote(key)},$selected)",
      null,
    )
  }

  private fun updateTrackButtons(tracks: Tracks) {
    if (!::playerAudioButton.isInitialized || !::playerSubtitleButton.isInitialized) return
    val hasAudio = tracks.groups.any { it.type == C.TRACK_TYPE_AUDIO }
    val hasText = tracks.groups.any { it.type == C.TRACK_TYPE_TEXT }
    playerAudioButton.text = localized("الصوت", "AUDIO")
    playerAudioButton.isEnabled = hasAudio
    playerAudioButton.alpha = if (hasAudio) 1f else .65f
    playerSubtitleButton.text = localized("الترجمة", "SUBTITLES")
    playerSubtitleButton.isEnabled = hasText
    playerSubtitleButton.alpha = if (hasText) 1f else .65f
  }

  private fun showTrackDialog(trackType: Int) {
    val player = mediaPlayer.player
    val choices = player.currentTracks.groups.flatMap { group ->
      if (group.type != trackType) return@flatMap emptyList()
      (0 until group.length).mapNotNull { trackIndex ->
        if (!group.isTrackSupported(trackIndex)) return@mapNotNull null
        val format = group.getTrackFormat(trackIndex)
        val language = format.language
          ?.let { Locale.forLanguageTag(it) }
          ?.displayLanguage
          ?.takeIf { it.isNotBlank() }
        val base = format.label?.takeIf { it.isNotBlank() }
          ?: language
          ?: if (trackType == C.TRACK_TYPE_AUDIO) localized("الصوت", "Audio") else localized("الترجمة", "Subtitles")
        val detail = listOfNotNull(
          format.sampleMimeType?.substringAfter('/'),
          format.channelCount.takeIf { it > 0 }?.let { "$it ch" },
        ).joinToString(" • ")
        val label = if (detail.isBlank()) base else "$base — $detail"
        label to TrackSelectionOverride(group.mediaTrackGroup, trackIndex)
      }
    }
    if (choices.isEmpty()) {
      Toast.makeText(this, if (trackType == C.TRACK_TYPE_AUDIO) localized("لا تتوفر مسارات صوت.", "No audio tracks are available.") else localized("لا تتوفر مسارات ترجمة.", "No subtitle tracks are available."), Toast.LENGTH_SHORT).show()
      return
    }
    val labels = if (trackType == C.TRACK_TYPE_TEXT) {
      listOf(localized("إيقاف", "Off"), localized("تلقائي", "Automatic")) + choices.map { it.first }
    } else {
      listOf(localized("تلقائي", "Automatic")) + choices.map { it.first }
    }
    AlertDialog.Builder(this)
      .setTitle(if (trackType == C.TRACK_TYPE_AUDIO) localized("مسار الصوت", "Audio track") else localized("الترجمة", "Subtitles"))
      .setItems(labels.toTypedArray()) { _, selectedIndex ->
        val builder = player.trackSelectionParameters.buildUpon()
          .clearOverridesOfType(trackType)
        if (trackType == C.TRACK_TYPE_TEXT && selectedIndex == 0) {
          builder.setTrackTypeDisabled(trackType, true)
        } else {
          builder.setTrackTypeDisabled(trackType, false)
          val choiceIndex = selectedIndex - if (trackType == C.TRACK_TYPE_TEXT) 2 else 1
          if (choiceIndex >= 0) builder.setOverrideForType(choices[choiceIndex].second)
        }
        player.trackSelectionParameters = builder.build()
      }
      .setNegativeButton(localized("إلغاء", "Cancel"), null)
      .show()
  }

  private fun cycleResizeMode() {
    setPlayerResizeMode((playerResizeModeIndex + 1) % 3)
  }

  private fun togglePlayerOrientation() {
    requestedOrientation = if (resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE) {
      ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
    } else {
      ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    }
  }

  private fun setPlayerResizeMode(index: Int) {
    val modes = intArrayOf(
      AspectRatioFrameLayout.RESIZE_MODE_FIT,
      AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
      AspectRatioFrameLayout.RESIZE_MODE_FILL,
    )
    val labels = if (appLanguage == "ar") arrayOf("احتواء", "تكبير", "ملء") else arrayOf("FIT", "ZOOM", "FILL")
    playerResizeModeIndex = index.coerceIn(modes.indices)
    playerView.resizeMode = modes[playerResizeModeIndex]
    playerAspectButton.text = labels[playerResizeModeIndex]
  }

  private fun resumePosition(itemId: String, kind: String?): Long {
    if (kind == "live" || !playerPreferences.getBoolean(AUTO_RESUME_KEY, true)) return 0L
    val position = playerPreferences.getLong(progressPositionKey(itemId), 0L)
    val duration = playerPreferences.getLong(progressDurationKey(itemId), 0L)
    return if (position > 15_000L && (duration <= 0L || position < duration - 20_000L)) position else 0L
  }

  private fun saveCurrentProgress() {
    val itemId = currentPlaybackId ?: return
    if (currentPlaybackKind == "live") return
    reportCurrentViewing(force = true)
    val position = mediaPlayer.player.currentPosition.coerceAtLeast(0L)
    val duration = mediaPlayer.player.duration
    if (position < 15_000L || duration <= 0L || position >= duration - 15_000L) {
      if (duration > 0L && position >= duration - 15_000L) clearProgress(itemId)
      return
    }
    playerPreferences.edit()
      .putLong(progressPositionKey(itemId), position)
      .putLong(progressDurationKey(itemId), duration)
      .apply()
    notifyPlaybackProgress(itemId, position, duration)
  }

  private fun updateViewingHeartbeat() {
    val now = SystemClock.elapsedRealtime()
    if (viewingLastTickElapsed == 0L) viewingLastTickElapsed = now
    val elapsed = (now - viewingLastTickElapsed).coerceIn(0L, 2_000L)
    viewingLastTickElapsed = now
    if (mediaPlayer.player.isPlaying) viewingWatchMillis += elapsed
    if (viewingWatchMillis >= 30_000L) reportCurrentViewing(force = false)
  }

  private fun reportCurrentViewing(force: Boolean, started: Boolean = false, completed: Boolean = false) {
    val itemId = currentDiscoveryId ?: return
    val kind = currentDiscoveryKind ?: return
    if (kind !in setOf("live", "vod", "series")) return
    if (!force && viewingWatchMillis < 30_000L) return
    val token = playerSessionToken ?: return
    val seconds = (viewingWatchMillis / 1_000L).toInt().coerceIn(0, 120)
    if (seconds == 0 && !started && !completed) return
    viewingWatchMillis -= seconds * 1_000L
    if (started) viewingStartedReported = true
    val duration = mediaPlayer.player.duration.takeIf { it > 0L }
    val sample = ViewingProgress(UUID.randomUUID().toString(), kind, itemId, started, seconds,
      mediaPlayer.player.currentPosition.coerceAtLeast(0L), duration, completed, "android")
    if (!networkExecutor.isShutdown) networkExecutor.execute { runCatching { api.reportViewing(token, sample) } }
  }

  private fun clearCurrentProgress() {
    currentPlaybackId?.let(::clearProgress)
  }

  private fun clearProgress(itemId: String) {
    playerPreferences.edit()
      .remove(progressPositionKey(itemId))
      .remove(progressDurationKey(itemId))
      .apply()
    notifyPlaybackProgress(itemId, 0L, 0L)
  }

  private fun progressScopePrefix() = "$PROGRESS_PREFIX$currentLibraryScope."
  private fun progressPositionKey(itemId: String) = "${progressScopePrefix()}$itemId.position"
  private fun progressDurationKey(itemId: String) = "${progressScopePrefix()}$itemId.duration"

  private fun playbackProgressPayload(): JSONObject = JSONObject().apply {
    playerPreferences.all.keys
      .filter { it.startsWith(progressScopePrefix()) && it.endsWith(".position") }
      .forEach { key ->
        val itemId = key.removePrefix(progressScopePrefix()).removeSuffix(".position")
        val position = playerPreferences.getLong(key, 0L)
        val duration = playerPreferences.getLong(progressDurationKey(itemId), 0L)
        if (position > 0L && duration > 0L) {
          put(itemId, JSONObject().apply {
            put("positionMs", position)
            put("durationMs", duration)
          })
        }
      }
  }

  /** Tells the WebView the stream reached its natural end (used for autoplay-next). */
  private fun notifyPlaybackEnded() {
    val itemId = currentPlaybackId ?: return
    val kind = currentPlaybackKind ?: return
    if (!::webView.isInitialized) return
    mainHandler.post {
      webView.evaluateJavascript(
        "window.onPlaybackEnded && window.onPlaybackEnded(${JSONObject.quote(itemId)},${JSONObject.quote(kind)})",
        null,
      )
    }
  }

  private fun notifyPlaybackProgress(itemId: String, position: Long, duration: Long) {
    if (!::webView.isInitialized) return
    webView.evaluateJavascript(
      "window.onPlaybackProgressUpdated && window.onPlaybackProgressUpdated(" +
        "${JSONObject.quote(itemId)},$position,$duration)",
      null,
    )
  }

  private fun libraryScopeForPersonalPlaylist(request: IptvPreviewRequest): String {
    val source = listOf(
      request.type,
      request.host.orEmpty(),
      request.username.orEmpty(),
      request.password.orEmpty(),
      request.url.orEmpty(),
    ).joinToString("|")
    val digest = MessageDigest.getInstance("SHA-256").digest(source.toByteArray())
    return "personal:" + digest.take(10).joinToString("") { "%02x".format(it.toInt() and 0xff) }
  }

  private fun rememberPersonalProvider(request: IptvPreviewRequest) {
    sessionStore.saveProvider(request)
    playerPreferences.edit().putString(LAST_SESSION_MODE_KEY, "personal").apply()
    providerRestoreAttempts = 0
  }

  /** The provider itself says the credential is gone — the one failure that signs the playlist out. */
  private fun isProviderExpired(error: Exception): Boolean =
    error is ProviderCredentialInactiveException ||
      (error is PlaylistProviderHttpException && error.statusCode in setOf(401, 403))

  private fun loadPersonalPlaylist(request: IptvPreviewRequest, restore: Boolean = false) {
    val generation = sessionGeneration.incrementAndGet()
    playerSessionToken = null
    personalPlaylistRequest = request
    currentLibraryScope = libraryScopeForPersonalPlaylist(request)
    catalogItems = emptyMap()
    episodeStreams = emptyMap()
    episodeItems = emptyMap()
    showPlaylistLoadState("loading", "Connecting directly to your playlist provider…")
    networkExecutor.execute {
      var showedCache = false
      try {
        val diskScope = CatalogCache.scopeFor(request)
        val cacheReadStarted = SystemClock.elapsedRealtime()
        val cachedHome = catalogDiskCache.home(diskScope)
        val cacheIsFresh = request.type == "xtream" &&
          catalogDiskCache.isFresh(diskScope, PERSONAL_CATALOG_FRESH_MILLIS)
        cachedHome?.let { cached ->
          val cachedKinds = cached.items.mapTo(mutableSetOf()) { it.kind }
          // On a restore any saved library beats the login form.
          if (generation == sessionGeneration.get() && (restore || cachedKinds.containsAll(setOf("live", "vod", "series")))) {
            showedCache = true
            Log.i(
              LOG_TAG,
              "Showing compact personal catalog cache items=${cached.items.size} " +
                "categories=${cached.categories.size} readMs=${SystemClock.elapsedRealtime() - cacheReadStarted} " +
                "fresh=$cacheIsFresh",
            )
            showCatalogStatus(cached)
          }
        }
        val streamingReplace = if (request.type == "m3u") catalogDiskCache.beginStreamingReplace(diskScope) else null
        var responseMetadata: M3uResponseMetadata? = null
        var catalog = try {
          personalIptv.loadCatalog(
            request = request,
            m3uBatchConsumer = { batch -> streamingReplace?.append(batch) },
            m3uValidators = catalogDiskCache.validators(diskScope),
            m3uMetadataConsumer = { responseMetadata = it },
            timingConsumer = ::logProviderTiming,
          )
        } catch (notModified: ProviderNotModifiedException) {
          streamingReplace?.abort()
          val cached = catalogDiskCache.initial(diskScope) ?: throw IOException("Cached playlist is unavailable")
          if (generation == sessionGeneration.get()) {
            showCatalogStatus(cached)
            rememberPersonalProvider(request)
          }
          return@execute
        } catch (error: Exception) {
          streamingReplace?.abort()
          throw error
        }
        if (request.type == "xtream") {
          catalogDiskCache.replace(diskScope, catalog)
          catalog = if (cacheIsFresh) {
            val cached = catalogDiskCache.initial(diskScope)
            if (cached != null && cached.items.mapTo(mutableSetOf()) { it.kind }
                .containsAll(setOf("live", "vod", "series"))) {
              Log.i(LOG_TAG, "Fresh personal cache retained after credential/category validation")
              catalog.copy(
                items = cached.items,
                offset = 0,
                limit = cached.items.size,
                total = cached.total,
                hasMore = cached.hasMore,
              )
            } else {
              loadInitialXtreamPreview(request, catalog, diskScope)
            }
          } else {
            loadInitialXtreamPreview(request, catalog, diskScope)
          }
        }
        if (generation != sessionGeneration.get()) {
          streamingReplace?.abort()
          return@execute
        }
        if (catalog.items.isEmpty() && catalog.categories.isEmpty()) {
          throw IOException("Empty personal catalog")
        }
        if (streamingReplace != null && responseMetadata != null) {
          streamingReplace.commit(catalog)
        } else if (streamingReplace == null && request.type != "xtream") {
          catalogDiskCache.replace(diskScope, catalog)
        }
        responseMetadata?.let { catalogDiskCache.updateValidators(diskScope, it) }
        showCatalogStatus(catalog)
        rememberPersonalProvider(request)
      } catch (error: Exception) {
        if (generation != sessionGeneration.get()) return@execute
        Log.w(
          LOG_TAG,
          "Personal IPTV load failed (${error::class.java.simpleName})",
        )
        // A pasted https:// link the provider only serves over http (phones
        // often add the "s" when copying): try once over http; on success
        // that version is the one remembered.
        if (!restore) cleartextFallback(request, error)?.let { fallback ->
          Log.i(LOG_TAG, "Retrying the playlist over http")
          mainHandler.post { if (generation == sessionGeneration.get()) loadPersonalPlaylist(fallback) }
          return@execute
        }
        when {
          isProviderExpired(error) -> {
            sessionStore.clearProvider()
            playerPreferences.edit().remove(LAST_SESSION_MODE_KEY).apply()
            if (restore) mainHandler.post { webView.evaluateJavascript("window.onSignedOut && window.onSignedOut()", null) }
            showPlaylistLoadState("error", personalPlaylistErrorMessage(error))
          }
          restore && showedCache -> showPlaylistLoadState(
            "error",
            localized("لا يمكن الوصول إلى المزوّد الآن؛ نعرض مكتبتك المحفوظة.", "The provider can't be reached right now; showing your saved library."),
          )
          restore -> {
            showPlaylistLoadState("error", personalPlaylistErrorMessage(error))
            // Nothing cached yet (first launch after boot with no network,
            // for instance): keep trying quietly. Any sign-in or connect the
            // user starts bumps the generation and cancels this.
            if (providerRestoreAttempts < 6) {
              providerRestoreAttempts++
              mainHandler.postDelayed({
                if (generation == sessionGeneration.get() && !networkExecutor.isShutdown) {
                  sessionStore.loadProvider()?.let { loadPersonalPlaylist(it, restore = true) }
                }
              }, 10_000L * providerRestoreAttempts)
            }
          }
          else -> showPlaylistLoadState("error", personalPlaylistErrorMessage(error))
        }
      }
    }
  }

  private fun loadInitialXtreamPreview(
    request: IptvPreviewRequest,
    index: CatalogSnapshot,
    diskScope: String,
  ): CatalogSnapshot {
    // Fetch one package per kind for the first paint. The WebView immediately
    // primes the remaining visible rows after that compact snapshot is shown,
    // so large providers do not hold the whole UI behind six category requests.
    val initialCategories = listOf("live", "vod", "series").flatMap { kind ->
      index.categories.asSequence()
        .filter { it.kind == kind && it.itemCount != 0 }
        .take(INITIAL_XTREAM_CATEGORIES_PER_KIND)
        .toList()
    }
    if (initialCategories.isEmpty()) return index
    val executor = Executors.newFixedThreadPool(INITIAL_XTREAM_PARALLELISM.coerceAtMost(initialCategories.size))
    return try {
      val tasks = initialCategories.map { category ->
        Callable {
          personalIptv.loadCatalogPage(request, category.kind, category.id, 0, 48).also {
            catalogDiskCache.putPage(diskScope, it)
          }
        }
      }
      val pages = executor.invokeAll(tasks).mapNotNull { future -> runCatching { future.get() }.getOrNull() }
      index.copy(
        items = pages.flatMap { it.items },
        limit = pages.sumOf { it.items.size },
        total = pages.sumOf { it.total },
        hasMore = pages.any { it.hasMore },
      )
    } finally {
      executor.shutdownNow()
    }
  }

  private fun logProviderTiming(timing: ProviderTiming) {
    Log.i(LOG_TAG, "Provider timing operation=${timing.operation} dns=${timing.dnsMillis}ms " +
      "connect=${timing.connectMillis}ms headers=${timing.headersMillis}ms parse=${timing.parseMillis}ms " +
      "total=${timing.totalMillis}ms bytes=${timing.bytesRead} items=${timing.itemCount} " +
      "notModified=${timing.notModified}")
  }

  private fun personalPlaylistErrorMessage(error: Exception): String = when (error) {
    is PlaylistProviderHttpException -> when (error.statusCode) {
      401, 403, 404, 456, 512 -> localized(
        "رفض مزود IPTV بيانات الدخول. تحقق من رابط الخادم واسم المستخدم وكلمة المرور وأن الاشتراك ما زال نشطاً.",
        "The IPTV provider rejected the login. Check the server URL, username, password, and that the subscription is still active.",
      )
      408, 429 -> localized(
        "مزود IPTV يحد من الطلبات مؤقتاً. انتظر قليلاً ثم حاول مرة أخرى.",
        "The IPTV provider is temporarily rate-limiting requests. Wait a moment and try again.",
      )
      in 520..530 -> localized(
        "خادم مزوّد IPTV لا يستجيب من شبكتك الآن (HTTP ${error.statusCode}). المشكلة لدى المزوّد وليست في التطبيق: تأكد أن الرابط يبدأ بـ http:// كما أعطاك المزوّد، أو جرّب شبكة أخرى (بيانات الجوال)، أو تواصل مع مزوّدك.",
        "Your IPTV provider's server isn't answering from your network right now (HTTP ${error.statusCode}). This is on the provider's side, not the app: check the link starts with http:// as your provider gave it, try another network (mobile data), or contact your provider.",
      )
      in 500..599 -> localized(
        "خادم مزود IPTV غير متاح مؤقتاً. حاول مرة أخرى بعد قليل.",
        "The IPTV provider server is temporarily unavailable. Try again shortly.",
      )
      else -> localized(
        "رفض مزود IPTV الطلب (HTTP ${error.statusCode}).",
        "The IPTV provider rejected the request (HTTP ${error.statusCode}).",
      )
    }
    is ApiException -> when (error.statusCode) {
      400 -> localized("تحقق من رابط الخادم واسم المستخدم وكلمة المرور أو رابط M3U.", "Check the server URL, username, password, or M3U URL.")
      503 -> localized("رفض مزود IPTV الطلب أو انتهت مهلته.", "The IPTV provider rejected or timed out the request.")
      else -> localized("تعذر الوصول إلى مزود القائمة (HTTP ${error.statusCode}).", "The playlist provider could not be reached (HTTP ${error.statusCode}).")
    }
    is SocketTimeoutException -> localized("استجابة المزود بطيئة. حاول مرة أخرى.", "The provider is responding slowly. Try again.")
    is IllegalArgumentException -> error.message ?: localized("تحقق من رابط خادم القائمة.", "Check the playlist server URL.")
    is IOException -> error.message ?: localized("تعذر الوصول إلى مزود القائمة.", "Cannot reach the playlist provider.")
    else -> localized("تعذرت قراءة استجابة القائمة.", "The playlist response could not be read.")
  }

  private fun showPlaylistLoadState(state: String, message: String) {
    mainHandler.post {
      if (::webView.isInitialized) {
        webView.evaluateJavascript(
          "window.onPlaylistLoadState && window.onPlaylistLoadState(" +
            "${JSONObject.quote(state)},${JSONObject.quote(message)})",
          null,
        )
      }
    }
  }

  private fun signOutDevice() {
    sessionGeneration.incrementAndGet()
    playerSessionToken = null
    personalPlaylistRequest = null
    catalogItems = emptyMap()
    episodeStreams = emptyMap()
    episodeItems = emptyMap()
    if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) {
      closeNativePlayer()
    }
    showActivationState("waiting")
  }

  private fun closeNativePlayer() {
    saveCurrentProgress()
    mainHandler.removeCallbacks(playerProgressUpdater)
    mediaPlayer.stop()
    playerView.visibility = View.GONE
    playerView.keepScreenOn = false
    setPlayerChromeVisible(false)
    currentPlaybackId = null
    currentPlaybackKind = null
    currentPlaybackTitle = null
    currentPlaybackUrl = null
    playbackRequestedAtElapsed = 0L
    playbackStartupReported = false
    playerErrorRow.visibility = View.GONE
    updatePictureInPictureParams()
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
    showSignedInControls(activeAuthSession() != null)
  }

  private fun playbackStateLabel(state: Int): String = when (state) {
    Player.STATE_IDLE -> "IDLE"
    Player.STATE_BUFFERING -> "BUFFERING"
    Player.STATE_READY -> "READY"
    Player.STATE_ENDED -> "ENDED"
    else -> "UNKNOWN"
  }

  private fun getValidAccessToken(): String? {
    val stored = activeAuthSession() ?: return null
    if (stored.expiresAtEpochSeconds > Instant.now().epochSecond + REFRESH_MARGIN_SECONDS) {
      return stored.accessToken
    }
    return refreshStoredSession().accessToken
  }

  private fun refreshStoredSession(): StoredAuthSession {
    val stored = activeAuthSession() ?: throw IllegalStateException("No stored session")
    return auth.refreshSession(stored.refreshToken).toStoredSession(stored.email).also(::retainAuthSession)
  }

  private fun activeAuthSession(): StoredAuthSession? = currentAuthSession ?: sessionStore.load()?.also {
    currentAuthSession = it
    persistAuthSession = true
  }

  private fun retainAuthSession(session: StoredAuthSession) {
    currentAuthSession = session
    if (persistAuthSession) sessionStore.save(session) else sessionStore.clear()
  }

  private fun accountEmailFromAccessToken(accessToken: String): String? = runCatching {
    val payload = accessToken.split('.').getOrNull(1) ?: return@runCatching null
    val decoded = android.util.Base64.decode(
      payload,
      android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING,
    ).decodeToString()
    JSONObject(decoded).optString("email").trim().takeIf(String::isNotEmpty)
  }.getOrNull()

  private fun handleRefreshFailure(
    error: Exception,
    virtualMac: String,
    deviceKey: String,
    generation: Int,
  ) {
    if (error is IOException && error !is ApiException) {
      showActivationState("active")
      showPlaylistLoadState(
        "loading",
        localized(
          "تم تسجيل دخولك. الاتصال يستغرق وقتاً أطول من المعتاد وسنواصل المحاولة تلقائياً…",
          "You're signed in. Connecting is taking longer than usual; we'll keep trying automatically…",
        ),
      )
      schedulePollForCurrentSession(generation, virtualMac, deviceKey, 3_000)
      return
    }
    sessionStore.clear()
    currentAuthSession = null
    persistAuthSession = false
    showSignedInControls(false)
    showActivationState("waiting")
    showAuthenticationState("signed_out")
  }

  private fun showActivationState(state: String) {
    mainHandler.post {
      if (::webView.isInitialized) webView.evaluateJavascript(
        "window.setActivationState && window.setActivationState('$state')",
        null,
      )
    }
  }

  private fun showSignedInControls(signedIn: Boolean) {
    // The WebView delegates managed account sign-in and sign-out to native UI.
  }

  private fun showAuthenticationState(state: String) {
    mainHandler.post {
      if (::webView.isInitialized) webView.evaluateJavascript(
        "window.setAuthenticationState && window.setAuthenticationState(${JSONObject.quote(state)})",
        null,
      )
    }
  }

  private fun showSignInError(message: String) {
    mainHandler.post {
      if (::webView.isInitialized) webView.evaluateJavascript(
        "window.onPlaylistLoadState && window.onPlaylistLoadState('error',${JSONObject.quote(message)})",
        null,
      )
    }
  }

  private fun signInCustomer(email: String, password: String, rememberMe: Boolean, virtualMac: String, deviceKey: String) {
    showPlaylistLoadState("loading", localized("جارٍ تسجيل الدخول…", "Signing in…"))
    networkExecutor.execute {
      try {
        val session = auth.signInWithPassword(email, password)
        // The dashboard is the same source of truth used by the website. Check it
        // before mobile device allocation so an expired account cannot be
        // misreported by an older/stale session endpoint as a device-limit error.
        if (!api.customerHasActiveSubscription(session.accessToken)) {
          throw InactiveSubscriptionException()
        }
        persistAuthSession = rememberMe
        retainAuthSession(session.toStoredSession(email.trim()))
        showSignedInControls(true)
        val generation = sessionGeneration.incrementAndGet()
        try {
          openManagedSession(session.accessToken, generation, virtualMac, deviceKey)
        } catch (error: IOException) {
          if (error is ApiException) throw error
          Log.w(LOG_TAG, "Initial managed session connection is slow; retrying", error)
          showActivationState("active")
          showPlaylistLoadState(
            "loading",
            localized(
              "تم تسجيل دخولك. جارٍ تجهيز الاتصال والمكتبة، لا حاجة للضغط مرة أخرى…",
              "You're signed in. Preparing your connection and library—no need to tap again…",
            ),
          )
          schedulePollForCurrentSession(generation, virtualMac, deviceKey, 3_000)
        }
      } catch (error: Exception) {
        val apiError = generateSequence<Throwable>(error) { it.cause }.filterIsInstance<ApiException>().firstOrNull()
        Log.w(LOG_TAG, "Account sign-in failed: ${error::class.java.simpleName} status=${apiError?.statusCode} code=${apiError?.errorCode}")
        val message = when {
          error is InactiveSubscriptionException -> localized(
            "انتهى اشتراكك أو لا يوجد اشتراك نشط. اشترِ اشتراكاً من موقع +Nova ثم حاول مرة أخرى.",
            "Your subscription has expired or is inactive. Buy a subscription on the +Nova website, then try again.",
          )
          apiError?.errorCode == "SUBSCRIPTION_INACTIVE" -> localized(
            "انتهى اشتراكك أو لا يوجد اشتراك نشط. اشترِ اشتراكاً من موقع +Nova ثم حاول مرة أخرى.",
            "Your subscription has expired or is inactive. Buy a subscription on the +Nova website, then try again.",
          )
          apiError?.errorCode == "DEVICE_LIMIT_REACHED" -> localized(
            "بلغ هذا الاشتراك الحد الأقصى للأجهزة. أزل جهازاً من حسابك ثم حاول مرة أخرى.",
            "This subscription has reached its device limit. Remove a device from your account and try again.",
          )
          apiError?.statusCode in setOf(400, 401) -> "Email or password is incorrect."
          apiError?.statusCode == 404 -> localized(
            "انتهى اشتراكك أو لا يوجد اشتراك نشط. اشترِ اشتراكاً من موقع +Nova ثم حاول مرة أخرى.",
            "Your subscription has expired or is inactive. Buy a subscription on the +Nova website, then try again.",
          )
          apiError?.statusCode == 429 -> "Too many sign-in attempts. Wait a moment and try again."
          else -> error.message?.takeIf { it.isNotBlank() } ?: "Sign-in failed. Check your connection and try again."
        }
        showSignInError(message)
      }
    }
  }

  private fun signOutCustomer() {
    sessionGeneration.incrementAndGet()
    playerSessionToken = null
    personalPlaylistRequest = null
    sessionStore.clearProvider()
    playerPreferences.edit().remove(LAST_SESSION_MODE_KEY).apply()
    catalogItems = emptyMap()
    episodeStreams = emptyMap()
    episodeItems = emptyMap()
    if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) closeNativePlayer()
    showSignedInControls(false)
    networkExecutor.execute {
      val stored = activeAuthSession()
      try {
        if (stored != null) {
          runCatching {
            api.closeMobileSession(
              MobileSessionLogoutRequest(deviceIdentity.installationId),
              stored.accessToken,
            )
          }
          auth.signOut(stored.accessToken)
        }
      } catch (_: Exception) {
        // Local sign-out still completes if the network or auth provider is unavailable.
      } finally {
        sessionStore.clear()
        currentAuthSession = null
        persistAuthSession = false
        mainHandler.post {
          webView.evaluateJavascript("window.logout && window.logout()", null)
          showAuthenticationState("signed_out")
        }
      }
    }
  }

  private fun SupabaseSession.toStoredSession(email: String? = currentAuthSession?.email) = StoredAuthSession(
    accessToken = accessToken,
    refreshToken = refreshToken,
    expiresAtEpochSeconds = Instant.now().epochSecond + expiresIn,
    email = email?.trim()?.takeIf(String::isNotEmpty),
  )

  companion object {
    private const val LOG_TAG = "CrystalStream"
    private const val REFRESH_MARGIN_SECONDS = 60L
    private const val FAVORITE_IDS_KEY = "favorite-item-ids"
    private const val PROGRESS_PREFIX = "resume."
    private const val AUTO_RESUME_KEY = "auto-resume-enabled"
    private const val APP_LANGUAGE_KEY = "app-language"
    private const val LAST_SESSION_MODE_KEY = "last-session-mode"
    private const val PERSONAL_CATALOG_FRESH_MILLIS = 15 * 60 * 1_000L
    private const val INITIAL_XTREAM_CATEGORIES_PER_KIND = 1
    // Many IPTV subscriptions permit one provider connection. Loading the first
    // Live, Movie, and Series package concurrently can make those panels reject
    // an otherwise valid login with a non-standard 5xx response.
    private const val INITIAL_XTREAM_PARALLELISM = 1
  }
}

private class InactiveSubscriptionException : IOException("Customer subscription is inactive")

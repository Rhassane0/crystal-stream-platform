package com.example.mediaplayer

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.JavascriptInterface
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import com.example.mediaplayer.auth.SecureAuthSessionStore
import com.example.mediaplayer.auth.StoredAuthSession
import com.example.mediaplayer.device.DeviceIdentityProvider
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.DeviceSessionRequest
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.SupabaseSession
import com.mediaplayer.core.network.ApiException
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.network.SupabaseAuthClient
import com.mediaplayer.core.player.MediaPlayerEngine
import java.io.IOException
import java.time.Instant
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : ComponentActivity() {
  private lateinit var webView: WebView
  private lateinit var playerView: PlayerView
  private lateinit var playerCloseButton: Button
  private lateinit var mediaPlayer: MediaPlayerEngine
  private lateinit var sessionStore: SecureAuthSessionStore
  private var signInDialog: AlertDialog? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private val networkExecutor = Executors.newSingleThreadExecutor()
  private val sessionGeneration = AtomicInteger(0)
  @Volatile private var playerSessionToken: String? = null
  @Volatile private var catalogItems: Map<String, CatalogItem> = emptyMap()
  @Volatile private var episodeStreams: Map<String, String> = emptyMap()
  private val api by lazy { BackendApiClient("http://10.0.2.2:3002", allowLocalHttp = true) }
  private val auth by lazy {
    SupabaseAuthClient(
      BuildConfig.SUPABASE_URL,
      BuildConfig.SUPABASE_PUBLISHABLE_KEY,
      allowLocalHttp = BuildConfig.DEBUG,
    )
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val deviceIdentity = DeviceIdentityProvider.fromContext(this)
    sessionStore = SecureAuthSessionStore(this)
    mediaPlayer = MediaPlayerEngine(this)
    mediaPlayer.player.addListener(object : Player.Listener {
      override fun onPlayerError(error: PlaybackException) {
        mainHandler.post {
          Toast.makeText(
            this@MainActivity,
            "Playback failed. Please try another stream.",
            Toast.LENGTH_LONG,
          ).show()
          closeNativePlayer()
        }
      }
    })

    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowCompat.getInsetsController(window, window.decorView).run {
      hide(WindowInsetsCompat.Type.systemBars())
      systemBarsBehavior =
        androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    webView = WebView(this).apply {
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
      setBackgroundColor(Color.rgb(7, 14, 26))
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      settings.allowFileAccess = true
      settings.allowContentAccess = true
      settings.mediaPlaybackRequiresUserGesture = false
      addJavascriptInterface(NativePlaybackBridge(), "CrystalPlayer")
      webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String) {
          super.onPageFinished(view, url)
          view.evaluateJavascript(
            "window.setDeviceIdentity('${deviceIdentity.virtualMac}', '${deviceIdentity.deviceKey}')",
            null,
          )
          // The managed session callback must run after the HTML functions exist.
          resumeCustomerSession(deviceIdentity.virtualMac, deviceIdentity.deviceKey)
        }
      }
      loadUrl("file:///android_asset/crystal_stream_mobile.html")
    }

    playerView = PlayerView(this).apply {
      player = mediaPlayer.player
      useController = true
      setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
      visibility = View.GONE
      setBackgroundColor(Color.BLACK)
    }
    playerCloseButton = Button(this).apply {
      text = "Close"
      visibility = View.GONE
      setOnClickListener { closeNativePlayer() }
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
      addView(
        playerCloseButton,
        FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.WRAP_CONTENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
          Gravity.TOP or Gravity.END,
        ).apply {
          val margin = (12 * resources.displayMetrics.density).toInt()
          setMargins(margin, margin, margin, margin)
        },
      )
    }

    setContentView(root)
    registerDevice(deviceIdentity.installationId)

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (playerView.visibility == View.VISIBLE) closeNativePlayer()
        else if (webView.canGoBack()) webView.goBack() else finish()
      }
    })
  }

  override fun onDestroy() {
    sessionGeneration.incrementAndGet()
    signInDialog?.dismiss()
    mainHandler.removeCallbacksAndMessages(null)
    networkExecutor.shutdownNow()
    mediaPlayer.close()
    webView.destroy()
    super.onDestroy()
  }

  override fun onStop() {
    if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) {
      mediaPlayer.player.pause()
    }
    super.onStop()
  }

  private fun registerDevice(installationId: String) {
    networkExecutor.execute {
      try {
        api.bootstrapDevice(
          DeviceBootstrapRequest(
            installationId = installationId,
            platform = "android",
            name = Build.MODEL.ifBlank { "Android device" },
            appVersion = packageManager.getPackageInfo(packageName, 0).versionName,
            osVersion = Build.VERSION.RELEASE,
          ),
        )
        showActivationState("waiting")
      } catch (_: Exception) {
        showActivationState("offline")
        mainHandler.postDelayed(
          { if (!networkExecutor.isShutdown) registerDevice(installationId) },
          10_000,
        )
      }
    }
  }

  private fun resumeCustomerSession(virtualMac: String, deviceKey: String) {
    val generation = sessionGeneration.incrementAndGet()
    networkExecutor.execute {
      try {
        showSignedInControls(true)
        pollForSession(virtualMac, deviceKey, generation)
      } catch (error: Exception) {
        handleRefreshFailure(error, virtualMac, deviceKey, generation)
      }
    }
  }

  private fun pollForSession(virtualMac: String, deviceKey: String, generation: Int) {
    if (networkExecutor.isShutdown || generation != sessionGeneration.get()) return
    try {
      val playerSession = api.issueDeviceSession(DeviceSessionRequest(virtualMac, deviceKey))
      playerSessionToken = playerSession.accessToken
      showActivationState("active")
      showSignedInControls(true)
      mainHandler.post {
        webView.evaluateJavascript("window.onSessionActive && window.onSessionActive()", null)
      }
      loadCatalogAndStartHeartbeat(generation, virtualMac, deviceKey)
    } catch (error: ApiException) {
      when (error.statusCode) {
        401 -> refreshAndRetry(virtualMac, deviceKey, generation)
        409 -> {
          showActivationState("waiting")
          schedulePoll(virtualMac, deviceKey, generation, 30_000)
        }
        else -> showActivationState("offline")
      }
    } catch (error: Exception) {
      if (error is IOException) {
        showActivationState("offline")
        schedulePoll(virtualMac, deviceKey, generation, 10_000)
      } else {
        handleRefreshFailure(error, virtualMac, deviceKey, generation)
      }
    }
  }

  private fun loadCatalogAndStartHeartbeat(
    generation: Int,
    virtualMac: String,
    deviceKey: String,
  ) {
    val token = playerSessionToken ?: return
    try {
      val catalog = api.getCatalog(token)
      showCatalogStatus(catalog)
      scheduleHeartbeat(generation, virtualMac, deviceKey, 30_000)
    } catch (error: ApiException) {
      if (error.statusCode == 401) {
        playerSessionToken = null
        showActivationState("waiting")
      } else {
        showActivationState("offline")
      }
      schedulePollForCurrentSession(generation, virtualMac, deviceKey, 10_000)
    } catch (_: IOException) {
      // The device session is still valid when a large/slow catalog fetch fails.
      // Keep the user inside the app and retry catalog/session health separately.
      showActivationState("active")
      scheduleHeartbeat(generation, virtualMac, deviceKey, 10_000)
    }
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
          pollForSession(virtualMac, deviceKey, generation)
        }
      }
    }, delayMillis)
  }

  private fun showCatalogStatus(catalog: CatalogSnapshot) {
    catalogItems = catalog.items.associateBy(CatalogItem::id)
    val categories = JSONArray().apply {
      catalog.categories.forEach { category ->
        put(JSONObject().apply {
          put("id", category.id)
          put("name", category.name)
          put("kind", category.kind)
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
    val payload = JSONObject().apply {
      put("provider", catalog.provider)
      put("categories", categories)
      put("items", items)
    }.toString()
    mainHandler.post {
      webView.evaluateJavascript("window.onCatalogLoaded && window.onCatalogLoaded($payload)", null)
    }
  }

  private inner class NativePlaybackBridge {
    @JavascriptInterface
    fun previewIptv() {
      if (!BuildConfig.DEBUG) return
      networkExecutor.execute {
        try {
          val catalog = api.getDebugIptvPreview()
          showCatalogStatus(catalog)
          mainHandler.post {
            webView.evaluateJavascript(
              "window.onSessionActive && window.onSessionActive()",
              null,
            )
          }
        } catch (_: Exception) {
          mainHandler.post {
            Toast.makeText(
              this@MainActivity,
              "Unable to load the test IPTV playlist.",
              Toast.LENGTH_LONG,
            ).show()
          }
        }
      }
    }

    @JavascriptInterface
    fun play(itemId: String) {
      val streamUrl = catalogItems[itemId]?.streamUrl ?: episodeStreams[itemId] ?: return
      mainHandler.post {
        mediaPlayer.play(streamUrl)
        playerView.visibility = View.VISIBLE
        playerCloseButton.visibility = View.VISIBLE
      }
    }

    @JavascriptInterface
    fun openSeries(seriesId: String) {
      if (!seriesId.matches(Regex("^[0-9]+$"))) return
      val token = playerSessionToken ?: return
      networkExecutor.execute {
        try {
          val detail = api.getSeriesDetail(seriesId, token)
          episodeStreams = detail.episodes.associate { it.id to it.streamUrl }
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

  private fun closeNativePlayer() {
    mediaPlayer.stop()
    playerView.visibility = View.GONE
    playerCloseButton.visibility = View.GONE
    showSignedInControls(sessionStore.load() != null)
  }

  private fun schedulePoll(virtualMac: String, deviceKey: String, generation: Int, delayMillis: Long) {
    mainHandler.postDelayed(
      { if (!networkExecutor.isShutdown) networkExecutor.execute { pollForSession(virtualMac, deviceKey, generation) } },
      delayMillis,
    )
  }

  private fun refreshAndRetry(virtualMac: String, deviceKey: String, generation: Int) {
    try {
      refreshStoredSession()
      pollForSession(virtualMac, deviceKey, generation)
    } catch (error: Exception) {
      handleRefreshFailure(error, virtualMac, deviceKey, generation)
    }
  }

  private fun getValidAccessToken(): String? {
    val stored = sessionStore.load() ?: return null
    if (stored.expiresAtEpochSeconds > Instant.now().epochSecond + REFRESH_MARGIN_SECONDS) {
      return stored.accessToken
    }
    return refreshStoredSession().accessToken
  }

  private fun refreshStoredSession(): StoredAuthSession {
    val stored = sessionStore.load() ?: throw IllegalStateException("No stored session")
    return auth.refreshSession(stored.refreshToken).toStoredSession().also(sessionStore::save)
  }

  private fun handleRefreshFailure(
    error: Exception,
    virtualMac: String,
    deviceKey: String,
    generation: Int,
  ) {
    if (error is IOException && error !is ApiException) {
      showActivationState("offline")
      schedulePoll(virtualMac, deviceKey, generation, 10_000)
      return
    }
    showSignedInControls(false)
    showActivationState("waiting")
    schedulePoll(virtualMac, deviceKey, generation, 10_000)
  }

  private fun showActivationState(state: String) {
    mainHandler.post {
      if (::webView.isInitialized) webView.evaluateJavascript(
        "window.setActivationState && window.setActivationState('$state');" +
          if (state == "active") "window.onSessionActive && window.onSessionActive();" else "",
        null,
      )
    }
  }

  private fun showSignedInControls(signedIn: Boolean) {
    // Managed device activation has no customer-account login/logout UI.
  }

  private fun showSignIn(virtualMac: String, deviceKey: String, error: String? = null) {
    mainHandler.post { showSignInDialog(virtualMac, deviceKey, error) }
  }

  private fun showSignInDialog(virtualMac: String, deviceKey: String, error: String? = null) {
    if (isFinishing || isDestroyed || signInDialog?.isShowing == true) return
    val padding = (24 * resources.displayMetrics.density).toInt()
    val form = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(padding, 0, padding, 0)
    }
    val email = EditText(this).apply {
      hint = "Email address"
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
    }
    val password = EditText(this).apply {
      hint = "Password"
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
    }
    form.addView(email)
    form.addView(password)

    signInDialog = AlertDialog.Builder(this)
      .setTitle("Sign in to Crystal Stream")
      .setMessage(error)
      .setView(form)
      .setCancelable(false)
      .setPositiveButton("Sign in", null)
      .create()
      .also { dialog ->
        dialog.setOnDismissListener { signInDialog = null }
        dialog.setOnShowListener {
          dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val emailValue = email.text.toString().trim()
            val passwordValue = password.text.toString()
            if (emailValue.isEmpty() || passwordValue.isEmpty()) {
              dialog.setMessage("Enter your email address and password.")
              return@setOnClickListener
            }
            dialog.dismiss()
            signInCustomer(emailValue, passwordValue, virtualMac, deviceKey)
          }
        }
        dialog.show()
      }
  }

  private fun signInCustomer(email: String, password: String, virtualMac: String, deviceKey: String) {
    networkExecutor.execute {
      try {
        val session = auth.signInWithPassword(email, password)
        sessionStore.save(session.toStoredSession())
        showSignedInControls(true)
        val generation = sessionGeneration.incrementAndGet()
        pollForSession(virtualMac, deviceKey, generation)
      } catch (_: Exception) {
        showSignIn(virtualMac, deviceKey, "Sign-in failed. Check your credentials and try again.")
      }
    }
  }

  private fun signOutCustomer(virtualMac: String, deviceKey: String) {
    sessionGeneration.incrementAndGet()
    playerSessionToken = null
    catalogItems = emptyMap()
    episodeStreams = emptyMap()
    if (::playerView.isInitialized && playerView.visibility == View.VISIBLE) closeNativePlayer()
    showSignedInControls(false)
    networkExecutor.execute {
      val stored = sessionStore.load()
      try {
        if (stored != null) auth.signOut(stored.accessToken)
      } catch (_: Exception) {
        // Local sign-out still completes if the network or auth provider is unavailable.
      } finally {
        sessionStore.clear()
        mainHandler.post {
          webView.evaluateJavascript("window.logout && window.logout()", null)
          showSignInDialog(virtualMac, deviceKey)
        }
      }
    }
  }

  private fun SupabaseSession.toStoredSession() = StoredAuthSession(
    accessToken = accessToken,
    refreshToken = refreshToken,
    expiresAtEpochSeconds = Instant.now().epochSecond + expiresIn,
  )

  companion object {
    private const val REFRESH_MARGIN_SECONDS = 60L
  }
}

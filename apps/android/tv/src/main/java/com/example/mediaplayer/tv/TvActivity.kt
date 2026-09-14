package com.example.mediaplayer.tv

import android.app.ActivityManager
import android.content.Context
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.tv.material3.Button
import androidx.tv.material3.Card
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.MobileSessionRequest
import com.mediaplayer.core.model.MobileSessionLogoutRequest
import com.mediaplayer.core.model.SupabaseSession
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.model.PerformanceSample
import com.mediaplayer.core.model.ViewingProgress
import com.mediaplayer.core.catalog.CatalogCache
import com.mediaplayer.core.network.ApiException
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.network.PersonalIptvClient
import com.mediaplayer.core.network.SupabaseAuthClient
import com.mediaplayer.core.network.M3uResponseMetadata
import com.mediaplayer.core.network.ProviderNotModifiedException
import com.mediaplayer.core.network.ProviderTiming
import com.mediaplayer.core.network.optimizePersonalPlaylistRequest
import android.util.Log
import com.mediaplayer.core.player.MediaPlayerEngine
import java.time.LocalDateTime
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext

private val Navy = Color(0xFF0A1128)
private val NavyPanel = Color(0xFF121A35)
private val NavyCard = Color(0xFF1A2445)
private val Gold = Color(0xFFD4AF37)
private val GoldBright = Color(0xFFE3C76D)
private val Muted = Color(0xFFA0AABF)
private val Border = Color(0xFF232D4A)

private const val REDUCED_VISUALS_PREFERENCE = "reduced_visuals"

private enum class TvScreen { CONNECT, HOME, LIVE, MOVIES, SERIES, FAVORITES, SETTINGS }

private fun logProviderTiming(timing: ProviderTiming) {
  Log.i("CrystalStreamTv", "Provider timing operation=${timing.operation} dns=${timing.dnsMillis}ms " +
    "connect=${timing.connectMillis}ms headers=${timing.headersMillis}ms parse=${timing.parseMillis}ms " +
    "total=${timing.totalMillis}ms bytes=${timing.bytesRead} items=${timing.itemCount} " +
    "notModified=${timing.notModified}")
}

private fun formatPlaybackTime(milliseconds: Long): String {
  if (milliseconds <= 0 || milliseconds == C.TIME_UNSET) return "00:00"
  val totalSeconds = milliseconds / 1_000
  val hours = totalSeconds / 3_600
  val minutes = (totalSeconds % 3_600) / 60
  val seconds = totalSeconds % 60
  return if (hours > 0) "%d:%02d:%02d".format(hours, minutes, seconds)
  else "%02d:%02d".format(minutes, seconds)
}

private fun SupabaseSession.toStoredAuthSession() = StoredAuthSession(
  accessToken = accessToken,
  refreshToken = refreshToken,
  expiresAtEpochSeconds = Instant.now().epochSecond + expiresIn,
)

class TvActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent { TvPlayerApp() }
  }
}

@Composable
private fun TvPlayerApp() {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val api = remember {
    BackendApiClient(
      BuildConfig.API_URL,
      allowLocalHttp = BuildConfig.DEBUG,
      previewKey = BuildConfig.STAGING_PREVIEW_KEY.ifBlank { null },
    )
  }
  val personalIptv = remember {
    PersonalIptvClient(
      allowCleartext = true,
      timingObserver = { timing -> logProviderTiming(timing) },
    )
  }
  val auth = remember {
    SupabaseAuthClient(
      BuildConfig.SUPABASE_URL,
      BuildConfig.SUPABASE_PUBLISHABLE_KEY,
      allowLocalHttp = BuildConfig.DEBUG,
    )
  }
  val authStore = remember { SecureAuthSessionStore(context.applicationContext) }
  val storedProvider = remember { authStore.loadProvider() }
  val catalogDiskCache = remember { CatalogCache(context.applicationContext) }
  val prefs = remember { context.getSharedPreferences("crystal-tv-identity", 0) }
  val lowRamDevice = remember {
    (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isLowRamDevice
  }
  var reducedVisuals by remember {
    mutableStateOf(prefs.getBoolean(REDUCED_VISUALS_PREFERENCE, lowRamDevice))
  }
  var appLanguage by remember { mutableStateOf(prefs.getString("app_language", "ar").takeIf { it == "en" } ?: "ar") }
  val arabic = appLanguage == "ar"
  fun local(ar: String, en: String) = if (arabic) ar else en
  val installationId = remember {
    prefs.getString("installation_id", null) ?: UUID.randomUUID().toString().also {
      prefs.edit().putString("installation_id", it).apply()
    }
  }
  val playerEngine = remember { MediaPlayerEngine(context) }
  val lifecycleOwner = LocalLifecycleOwner.current
  val rootView = LocalView.current
  var screen by remember { mutableStateOf(TvScreen.CONNECT) }
  var snapshot by remember { mutableStateOf<CatalogSnapshot?>(null) }
  var token by remember { mutableStateOf<String?>(null) }
  var accountEmail by remember { mutableStateOf("") }
  var accountPassword by remember { mutableStateOf("") }
  var loading by remember { mutableStateOf(false) }
  var status by remember { mutableStateOf(local("سجّل الدخول بحساب +Nova للمتابعة.", "Sign in with your +Nova account to continue.")) }
  var previewMode by remember { mutableStateOf(storedProvider?.type ?: "xtream") }
  var host by remember { mutableStateOf(storedProvider?.host.orEmpty()) }
  var username by remember { mutableStateOf(storedProvider?.username.orEmpty()) }
  var password by remember { mutableStateOf(storedProvider?.password.orEmpty()) }
  var m3uUrl by remember { mutableStateOf(storedProvider?.url.orEmpty()) }
  var lastPreviewRequest by remember { mutableStateOf<IptvPreviewRequest?>(storedProvider) }
  var playing by remember { mutableStateOf<CatalogItem?>(null) }
  var playerExpanded by remember { mutableStateOf(false) }
  var liveBrowsePlayback by remember { mutableStateOf(false) }
  var openedSeries by remember { mutableStateOf<CatalogItem?>(null) }
  var seriesEpisodes by remember { mutableStateOf<List<CatalogEpisode>>(emptyList()) }
  var seriesLoading by remember { mutableStateOf(false) }
  var seriesStatus by remember { mutableStateOf("") }
  var selectedCategory by remember { mutableStateOf<String?>(null) }
  var loadingCategory by remember { mutableStateOf<String?>(null) }
  var recentCategoryKeys by remember {
    mutableStateOf(
      prefs.getString("recent_category_keys", "").orEmpty()
        .split('|').filter { it.isNotBlank() }.take(8),
    )
  }
  var recentItems by remember { mutableStateOf<List<CatalogItem>>(emptyList()) }
  var favoriteIds by remember {
    mutableStateOf(prefs.getStringSet("favorite_ids", emptySet()).orEmpty().toSet())
  }
  var loadedCategoryKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
  val coverPrimeRequested = remember { mutableSetOf<String>() }
  val coverPrimeSlots = remember { Semaphore(2) }

  DisposableEffect(lifecycleOwner, playerEngine, rootView) {
    fun updateKeepScreenOn() {
      val player = playerEngine.player
      val playbackActive = player.playWhenReady &&
        player.playbackState != Player.STATE_IDLE &&
        player.playbackState != Player.STATE_ENDED
      rootView.keepScreenOn = playbackActive
    }
    val observer = LifecycleEventObserver { _, event ->
      if (event == Lifecycle.Event.ON_STOP) playerEngine.player.pause()
    }
    val keepAwakeListener = object : Player.Listener {
      override fun onEvents(player: Player, events: Player.Events) = updateKeepScreenOn()
    }
    lifecycleOwner.lifecycle.addObserver(observer)
    playerEngine.player.addListener(keepAwakeListener)
    updateKeepScreenOn()
    onDispose {
      lifecycleOwner.lifecycle.removeObserver(observer)
      playerEngine.player.removeListener(keepAwakeListener)
      rootView.keepScreenOn = false
      playerEngine.close()
    }
  }

  fun friendlyError(error: Throwable): String = when (error) {
    is ApiException -> when (error.statusCode) {
      404 -> local(
        "لا يوجد اشتراك نشط لهذا الحساب. اشترِ اشتراكاً من موقع +Nova ثم حاول مرة أخرى.",
        "This account has no active subscription. Buy a subscription on the +Nova website, then try again.",
      )
      else -> local(
        "تعذر إكمال تسجيل الدخول (${error.statusCode}). تحقق من الحساب أو الاتصال.",
        "Sign-in request failed (${error.statusCode}). Check your account or connection.",
      )
    }
    else -> error.message?.take(160) ?: "The provider could not be loaded."
  }

  fun loadManaged() {
    scope.launch {
      loading = true
      status = local("جارٍ تسجيل الدخول وتحميل مكتبتك…", "Signing in and loading your library…")
      runCatching {
        val customerSession = withContext(Dispatchers.IO) {
          val stored = authStore.load()
          when {
            accountEmail.isNotBlank() && accountPassword.isNotBlank() ->
              auth.signInWithPassword(accountEmail, accountPassword).also {
                authStore.save(it.toStoredAuthSession())
              }
            stored == null -> error("Enter your account email and password.")
            stored.expiresAtEpochSeconds > Instant.now().epochSecond + 60 ->
              SupabaseSession(stored.accessToken, stored.refreshToken,
                stored.expiresAtEpochSeconds - Instant.now().epochSecond, "bearer")
            else -> auth.refreshSession(stored.refreshToken).also {
              authStore.save(it.toStoredAuthSession())
            }
          }
        }
        val session = withContext(Dispatchers.IO) {
          api.openMobileSession(
            MobileSessionRequest(
              installationId = installationId,
              platform = "android_tv",
              name = "+Nova TV",
              appVersion = "1.0",
              osVersion = android.os.Build.VERSION.RELEASE,
            ),
            customerSession.accessToken,
          )
        }
        accountPassword = ""
        token = session.accessToken
        val diskScope = "subscription:${session.subscriptionId}"
        withContext(Dispatchers.IO) { catalogDiskCache.home(diskScope) }?.let { cached ->
          snapshot = cached
          screen = TvScreen.HOME
          status = local("نعرض مكتبتك المحفوظة أثناء البحث عن تحديثات…", "Showing your saved library while checking for updates…")
        }
        var catalog: CatalogSnapshot? = null
        while (catalog == null) {
          try {
            catalog = withContext(Dispatchers.IO) { api.getCatalog(session.accessToken) }
          } catch (error: ApiException) {
            if (error.statusCode != 202) throw error
            status = local("جارٍ تجهيز مكتبتك للمرة الأولى… ستظهر تلقائياً.", "Preparing your catalog for the first time… It will appear automatically.")
            delay(3_000)
          }
        }
        withContext(Dispatchers.IO) { catalogDiskCache.replace(diskScope, catalog) }
        snapshot = catalog
        screen = TvScreen.HOME
        status = local("${catalog.total.coerceAtLeast(catalog.items.size)} عنواناً جاهزاً.", "${catalog.total.coerceAtLeast(catalog.items.size)} titles ready.")
      }.onFailure {
        status = if (it is ApiException && it.statusCode == 409)
          "This subscription has reached its device limit. Remove a device and try again."
        else friendlyError(it)
      }
        .also { loading = false }
    }
  }

  fun loadPreview() {
    val request = if (previewMode == "xtream") {
      IptvPreviewRequest("xtream", host = host.trim(), username = username.trim(), password = password)
    } else {
      IptvPreviewRequest("m3u", url = m3uUrl.trim())
    }
    if ((previewMode == "xtream" && (host.isBlank() || username.isBlank() || password.isBlank())) ||
      (previewMode == "m3u" && m3uUrl.isBlank())
    ) {
      status = local("أكمل بيانات المزوّد أولاً.", "Complete the provider fields first.")
      return
    }
    scope.launch {
      loading = true
      status = local("جارٍ فحص المزوّد وتجهيز قائمة الحزم…", "Checking the provider and building its package index…")
      runCatching {
        val optimizedRequest = optimizePersonalPlaylistRequest(request)
        val catalog = withContext(Dispatchers.IO) {
          val diskScope = CatalogCache.scopeFor(optimizedRequest)
          val cacheReadStarted = SystemClock.elapsedRealtime()
          catalogDiskCache.home(diskScope)?.let { cached ->
            withContext(Dispatchers.Main) {
              snapshot = cached
              status = local("نعرض العناوين المحفوظة أثناء البحث عن تحديثات…", "Showing saved titles while checking for updates…")
            }
            Log.i(
              "CrystalStreamTv",
              "Showing compact personal catalog cache items=${cached.items.size} " +
                "categories=${cached.categories.size} readMs=${SystemClock.elapsedRealtime() - cacheReadStarted}",
            )
          }
          val streamingReplace = if (optimizedRequest.type == "m3u") {
            catalogDiskCache.beginStreamingReplace(diskScope)
          } else null
          var responseMetadata: M3uResponseMetadata? = null
          try {
            personalIptv.loadCatalog(
              request = optimizedRequest,
              m3uBatchConsumer = { batch -> streamingReplace?.append(batch) },
              m3uValidators = catalogDiskCache.validators(diskScope),
              m3uMetadataConsumer = { responseMetadata = it },
              timingConsumer = ::logProviderTiming,
            ).also {
              if (streamingReplace != null) streamingReplace.commit(it) else catalogDiskCache.replace(diskScope, it)
              responseMetadata?.let { metadata -> catalogDiskCache.updateValidators(diskScope, metadata) }
            }
          } catch (notModified: ProviderNotModifiedException) {
            streamingReplace?.abort()
            catalogDiskCache.initial(diskScope) ?: throw IllegalStateException("Cached playlist is unavailable")
          } catch (error: Exception) {
            streamingReplace?.abort()
            throw error
          }
        }
        lastPreviewRequest = optimizedRequest
        authStore.saveProvider(optimizedRequest)
        snapshot = catalog
        loadedCategoryKeys = emptySet()
        selectedCategory = null
        screen = TvScreen.HOME
        status = local("${catalog.categories.size} حزمة جاهزة. اختر حزمة لتحميل محتواها.", "${catalog.categories.size} packages ready. Choose one to load its channels.")
      }.onFailure { status = friendlyError(it) }
        .also { loading = false }
    }
  }

  fun primePackageCover(category: CatalogCategory) {
    val request = lastPreviewRequest ?: return
    val key = "${category.kind}:${category.id}"
    if (!coverPrimeRequested.add(key)) return
    scope.launch {
      runCatching {
        coverPrimeSlots.withPermit {
          withContext(Dispatchers.IO) {
            personalIptv.loadCatalogPage(request, category.kind, category.id, 0, 1)
          }
        }
      }.onSuccess { page ->
        if (page.items.isNotEmpty()) {
          val base = snapshot ?: return@onSuccess
          val merged = (base.items + page.items).distinctBy { "${it.kind}:${it.id}" }
          snapshot = base.copy(items = merged, total = maxOf(base.total, merged.size))
        }
      }
    }
  }

  fun openSeries(item: CatalogItem) {
    if (!item.id.matches(Regex("^[0-9]+$"))) {
      status = local("أعاد المزوّد معرّف مسلسل غير صالح.", "This provider returned an invalid series identifier.")
      return
    }
    openedSeries = item
    seriesEpisodes = emptyList()
    seriesLoading = true
    seriesStatus = local("جارٍ تحميل المواسم والحلقات…", "Loading seasons and episodes…")
    scope.launch {
      runCatching {
        withContext(Dispatchers.IO) {
          token?.let { api.getSeriesDetail(item.id, it) }
            ?: lastPreviewRequest?.let { personalIptv.getSeriesDetail(it, item.id) }
            ?: api.getConfiguredDebugSeriesDetail(item.id)
        }
      }.onSuccess { detail ->
        seriesEpisodes = detail.episodes
        seriesStatus = if (detail.episodes.isEmpty()) {
          local("لم يتم العثور على حلقات قابلة للتشغيل لهذا المسلسل.", "No playable episodes were returned for this series.")
        } else {
          local("${detail.episodes.size} حلقة جاهزة.", "${detail.episodes.size} episodes ready.")
        }
      }.onFailure {
        seriesStatus = friendlyError(it)
      }.also {
        seriesLoading = false
      }
    }
  }

  fun playLiveFromBrowser(item: CatalogItem, expand: Boolean) {
    val streamUrl = item.streamUrl
    if (streamUrl.isNullOrBlank()) {
      status = "The provider did not return a playable stream URL for ${item.title}."
      return
    }
    val sameStream = playing?.kind == "live" && playing?.id == item.id &&
      playing?.streamUrl == streamUrl
    if (!sameStream) {
      runCatching { playerEngine.play(streamUrl, item.title) }
        .onFailure {
          Log.e("CrystalStreamTv", "Live browser setup failed id=${item.id}", it)
          status = "${item.title} could not be prepared for playback."
          return
        }
    }
    recentItems = (listOf(item) + recentItems.filterNot { it.kind == item.kind && it.id == item.id }).take(12)
    playing = item
    liveBrowsePlayback = true
    playerExpanded = expand
  }

  LaunchedEffect(Unit) {
    when {
      authStore.load() != null -> loadManaged()
      storedProvider != null -> loadPreview()
    }
  }
  LaunchedEffect(token) {
    if (token == null) return@LaunchedEffect
    var nextDelayMillis = 30_000L
    while (token != null) {
      delay(nextDelayMillis)
      val activeToken = token ?: break
      try {
        val heartbeat = withContext(Dispatchers.IO) { api.heartbeat(activeToken) }
        nextDelayMillis = heartbeat.nextHeartbeatInSeconds.coerceAtLeast(5) * 1_000L
      } catch (error: ApiException) {
        if (error.statusCode == 401) {
          token = null
          status = local("جارٍ تحديث جلسة +Nova الآمنة…", "Refreshing your secure +Nova session…")
          loadManaged()
          break
        }
        nextDelayMillis = 10_000L
      } catch (_: java.io.IOException) {
        nextDelayMillis = 10_000L
      }
    }
  }

  androidx.compose.runtime.CompositionLocalProvider(
    LocalLayoutDirection provides if (arabic) LayoutDirection.Rtl else LayoutDirection.Ltr,
  ) {
  Surface(modifier = Modifier.fillMaxSize().background(Navy)) {
  Box(modifier = Modifier.fillMaxSize()) {
    when {
      playing != null && playerExpanded -> TvPlayerScreen(
        arabic = arabic,
        item = playing!!,
        favorite = playing!!.id in favoriteIds,
        engine = playerEngine,
        api = api,
        playerSessionToken = token,
        startPlaybackOnEnter = !liveBrowsePlayback,
        onToggleFavorite = {
          val item = playing ?: return@TvPlayerScreen
          favoriteIds = if (item.id in favoriteIds) favoriteIds - item.id else favoriteIds + item.id
          prefs.edit().putStringSet("favorite_ids", favoriteIds).apply()
        },
        onClose = { playerExpanded = false },
      )
      openedSeries != null -> SeriesScreen(
        arabic = arabic,
        series = openedSeries!!,
        favorite = openedSeries!!.id in favoriteIds,
        episodes = seriesEpisodes,
        loading = seriesLoading,
        status = seriesStatus,
        artworkEnabled = !reducedVisuals,
        onToggleFavorite = {
          val item = openedSeries ?: return@SeriesScreen
          favoriteIds = if (item.id in favoriteIds) favoriteIds - item.id else favoriteIds + item.id
          prefs.edit().putStringSet("favorite_ids", favoriteIds).apply()
        },
        onPlay = { episode ->
          val episodeItem = CatalogItem(
            id = episode.seriesId,
            title = "S${episode.season} E${episode.episode} · ${episode.title}",
            kind = "series",
            streamUrl = episode.streamUrl,
            description = episode.description,
          )
          recentItems = listOf(episodeItem) + recentItems.filterNot { it.kind == episodeItem.kind && it.id == episodeItem.id }
          playing = episodeItem
          liveBrowsePlayback = false
          playerExpanded = true
        },
        onClose = { openedSeries = null; seriesEpisodes = emptyList() },
      )
      screen == TvScreen.CONNECT -> ConnectScreen(
        arabic = arabic,
        onLanguageChange = {
          val nextLanguage = if (appLanguage == "ar") "en" else "ar"
          appLanguage = nextLanguage
          prefs.edit().putString("app_language", nextLanguage).apply()
        },
        accountEmail = accountEmail,
        accountPassword = accountPassword,
        loading = loading,
        status = status,
        onAccountEmailChange = { accountEmail = it },
        onAccountPasswordChange = { accountPassword = it },
        onRefresh = ::loadManaged,
        previewMode = previewMode,
        host = host,
        username = username,
        password = password,
        m3uUrl = m3uUrl,
        onPreviewModeChange = { previewMode = it },
        onHostChange = { host = it },
        onUsernameChange = { username = it },
        onPasswordChange = { password = it },
        onM3uUrlChange = { m3uUrl = it },
        onLoadPreview = ::loadPreview,
      )
      else -> LibraryScreen(
        arabic = arabic,
        onLanguageChange = {
          val nextLanguage = if (appLanguage == "ar") "en" else "ar"
          appLanguage = nextLanguage
          prefs.edit().putString("app_language", nextLanguage).apply()
        },
        screen = screen,
        catalog = snapshot,
        selectedCategory = selectedCategory,
        status = status,
        loading = loading || loadingCategory != null,
        loadingCategory = loadingCategory,
        favoriteIds = favoriteIds,
        recentCategoryKeys = recentCategoryKeys,
        recentItems = recentItems,
        playingItem = playing,
        playerEngine = playerEngine,
        api = api,
        playerSessionToken = token,
        artworkEnabled = !reducedVisuals,
        reducedVisuals = reducedVisuals,
        lowRamDevice = lowRamDevice,
        onReducedVisualsChange = { enabled ->
          reducedVisuals = enabled
          prefs.edit().putBoolean(REDUCED_VISUALS_PREFERENCE, enabled).apply()
        },
        onNavigate = {
          if (it == TvScreen.CONNECT) {
            playerEngine.stop()
            playing = null
            playerExpanded = false
          }
          screen = it
          selectedCategory = null
          openedSeries = null
        },
        onSelectCategory = { category ->
          selectedCategory = category?.id
          if (category != null) {
            val key = "${category.kind}:${category.id}"
            recentCategoryKeys = (listOf(key) + recentCategoryKeys.filterNot { it == key }).take(8)
            prefs.edit().putString("recent_category_keys", recentCategoryKeys.joinToString("|")).apply()
          }
          val selectedKey = category?.let { "${it.kind}:${it.id}" }
          if (category != null && selectedKey !in loadedCategoryKeys) {
            scope.launch {
              loadingCategory = category.id
              status = local("جارٍ تحميل ${category.name}…", "Loading ${category.name}…")
              runCatching {
                withContext(Dispatchers.IO) {
                  val page = token?.let { api.getCatalog(it, category.kind, 0, 300, category.id) }
                    ?: lastPreviewRequest?.let {
                      catalogDiskCache.page(CatalogCache.scopeFor(it), category.kind, category.id, 0, 300)
                        ?.takeIf { cached -> cached.items.isNotEmpty() }
                        ?: personalIptv.loadCatalogPage(it, category.kind, category.id, 0, 300)
                    }
                    ?: error("No active provider")
                  lastPreviewRequest?.let { catalogDiskCache.putPage(CatalogCache.scopeFor(it), page) }
                  page
                }
              }.onSuccess { page ->
                val base = snapshot ?: page
                val merged = (base.items + page.items).distinctBy { "${it.kind}:${it.id}" }
                snapshot = base.copy(items = merged, total = maxOf(base.total, merged.size))
                loadedCategoryKeys = loadedCategoryKeys + "${category.kind}:${category.id}"
                status = local("${page.total.coerceAtLeast(page.items.size)} عنصراً في ${category.name}.", "${page.total.coerceAtLeast(page.items.size)} items in ${category.name}.")
              }.onFailure { status = friendlyError(it) }
                .also { loadingCategory = null }
            }
          }
        },
        onPlay = { item ->
          recentItems = (listOf(item) + recentItems.filterNot { it.kind == item.kind && it.id == item.id }).take(12)
          if (item.kind == "series") openSeries(item) else {
            playing = item
            liveBrowsePlayback = false
            playerExpanded = true
          }
        },
        onPreviewLive = { playLiveFromBrowser(it, false) },
        onExpandLive = { playLiveFromBrowser(it, true) },
        onStopLive = {
          playerEngine.stop()
          playing = null
          liveBrowsePlayback = false
        },
        onToggleFavorite = { item ->
          favoriteIds = if (item.id in favoriteIds) favoriteIds - item.id else favoriteIds + item.id
          prefs.edit().putStringSet("favorite_ids", favoriteIds).apply()
        },
        onPrimePackageCover = ::primePackageCover,
        onRefresh = {
          val request = lastPreviewRequest
          if (request != null) {
            scope.launch {
              loading = true
              status = local("جارٍ تحديث قائمة حزم المزوّد…", "Refreshing the provider package index…")
              runCatching { snapshot = withContext(Dispatchers.IO) { personalIptv.loadCatalog(request) } }
                .onFailure { status = friendlyError(it) }
                .onSuccess { status = local("${snapshot?.total ?: snapshot?.items?.size ?: 0} عنواناً جاهزاً.", "${snapshot?.total ?: snapshot?.items?.size ?: 0} titles ready.") }
                .also { loading = false }
            }
          } else loadManaged()
        },
        onDisconnect = {
          authStore.load()?.let { storedSession ->
            scope.launch {
              withContext(Dispatchers.IO) {
                runCatching {
                  api.closeMobileSession(
                    MobileSessionLogoutRequest(installationId),
                    storedSession.accessToken,
                  )
                }
                runCatching { auth.signOut(storedSession.accessToken) }
              }
            }
          }
          authStore.clear()
          authStore.clearProvider()
          loadedCategoryKeys = emptySet()
          coverPrimeRequested.clear()
          accountEmail = ""
          accountPassword = ""
          snapshot = null
          token = null
          openedSeries = null
          playing = null
          liveBrowsePlayback = false
          playerExpanded = false
          playerEngine.stop()
          screen = TvScreen.CONNECT
          status = local("سجّل الدخول بحساب +Nova.", "Sign in to your +Nova account.")
        },
      )
    }
    val usingClassicLiveSplit = screen == TvScreen.LIVE && selectedCategory != null
    if (playing != null && !playerExpanded && screen != TvScreen.CONNECT && !usingClassicLiveSplit) {
      MiniPlayer(
        item = playing!!,
        engine = playerEngine,
        alignRight = true,
        onExpand = { playerExpanded = true },
        onStop = {
          playerEngine.stop()
          playing = null
        },
      )
    }
  }
  }
  }
}

@Composable
private fun ConnectScreen(
  arabic: Boolean,
  onLanguageChange: () -> Unit,
  accountEmail: String,
  accountPassword: String,
  loading: Boolean,
  status: String,
  onAccountEmailChange: (String) -> Unit,
  onAccountPasswordChange: (String) -> Unit,
  onRefresh: () -> Unit,
  previewMode: String,
  host: String,
  username: String,
  password: String,
  m3uUrl: String,
  onPreviewModeChange: (String) -> Unit,
  onHostChange: (String) -> Unit,
  onUsernameChange: (String) -> Unit,
  onPasswordChange: (String) -> Unit,
  onM3uUrlChange: (String) -> Unit,
  onLoadPreview: () -> Unit,
) {
  val listState = rememberLazyListState()
  val refreshFocusRequester = remember { FocusRequester() }
  val providerConnectFocusRequester = remember { FocusRequester() }
  var providerAttempted by remember { mutableStateOf(false) }
  LaunchedEffect(Unit) {
    refreshFocusRequester.requestFocus()
    delay(150)
    listState.scrollToItem(0)
  }
  LazyColumn(
    state = listState,
    modifier = Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(NavyPanel, Navy))),
    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 72.dp, vertical = 46.dp),
    verticalArrangement = Arrangement.spacedBy(22.dp),
  ) {
    item {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        NovaBrandLockup(logoSize = 58.dp, nameSize = 38.sp)
        Spacer(Modifier.weight(1f))
        Button(onClick = onLanguageChange) { Text(if (arabic) "EN" else "العربية") }
      }
      Text(if (arabic) "مكتبتك مصممة للشاشة الكبيرة" else "Your library, tuned for the big screen", color = Muted, fontSize = 20.sp, modifier = Modifier.padding(top = 8.dp))
    }
    item {
      TvPanel {
        Text(if (arabic) "تسجيل الدخول إلى +Nova" else "SIGN IN TO +Nova", color = GoldBright, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Text(if (arabic) "استخدم نفس حساب الموقع وتطبيق الهاتف." else "Use the same account as the +Nova website and mobile app.", color = Muted, fontSize = 17.sp, modifier = Modifier.padding(top = 8.dp))
        TvInput(if (arabic) "البريد الإلكتروني" else "Email address", accountEmail, onAccountEmailChange, Modifier.padding(top = 14.dp))
        TvInput(if (arabic) "كلمة المرور" else "Password", accountPassword, onAccountPasswordChange, Modifier.padding(top = 12.dp), password = true)
        Text(status, color = if (status.contains("failed", true) || status.contains("offline", true)) Color(0xFFFFA7A7) else Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 14.dp))
        Button(onClick = onRefresh, enabled = !loading, modifier = Modifier.padding(top = 14.dp).focusRequester(refreshFocusRequester)) {
          if (loading) CircularProgressIndicator(modifier = Modifier.width(20.dp).height(20.dp), color = Navy) else Text(if (arabic) "تسجيل الدخول" else "Sign in")
        }
      }
    }
    item {
      TvPanel {
        Text(if (arabic) "قائمة تشغيل مباشرة" else "DIRECT PLAYLIST", color = GoldBright, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Text(if (arabic) "استخدم بيانات Xtream أو رابط M3U المباشر الخاص بك." else "Use your own Xtream credentials or direct M3U URL. No device activation code is required.", color = Muted, fontSize = 17.sp, modifier = Modifier.padding(top = 8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 14.dp)) {
          Button(
            onClick = { onPreviewModeChange("xtream") },
            modifier = Modifier.focusProperties { down = providerConnectFocusRequester },
          ) { Text(if (previewMode == "xtream") "✓  Xtream" else "Xtream") }
          Button(
            onClick = { onPreviewModeChange("m3u") },
            modifier = Modifier.focusProperties { down = providerConnectFocusRequester },
          ) { Text(if (previewMode == "m3u") "✓  M3U URL" else "M3U URL") }
        }
        if (previewMode == "xtream") {
          TvInput(if (arabic) "رابط الخادم" else "Server URL", host, onHostChange, Modifier.padding(top = 14.dp))
          TvInput(if (arabic) "اسم المستخدم" else "Username", username, onUsernameChange, Modifier.padding(top = 12.dp))
          TvInput(if (arabic) "كلمة المرور" else "Password", password, onPasswordChange, Modifier.padding(top = 12.dp), password = true)
        } else {
          TvInput(if (arabic) "رابط M3U مباشر" else "Direct M3U URL", m3uUrl, onM3uUrlChange, Modifier.padding(top = 14.dp))
        }
        Button(
          onClick = {
            providerAttempted = true
            onLoadPreview()
          },
          enabled = !loading,
          modifier = Modifier.padding(top = 14.dp).focusRequester(providerConnectFocusRequester),
        ) {
          if (loading) {
            CircularProgressIndicator(modifier = Modifier.width(20.dp).height(20.dp), color = Navy)
          } else {
            Text(if (previewMode == "xtream") (if (arabic) "اتصال Xtream" else "Connect Xtream") else (if (arabic) "تحميل قائمة M3U" else "Load M3U playlist"))
          }
        }
        if (providerAttempted) {
          Text(
            status,
            color = if (status.contains("failed", true) || status.contains("offline", true) || status.contains("error", true)) Color(0xFFFFA7A7) else Muted,
            fontSize = 15.sp,
            modifier = Modifier.padding(top = 12.dp),
          )
        }
      }
    }
  }
}

@Composable
private fun LibraryScreen(
  arabic: Boolean,
  onLanguageChange: () -> Unit,
  screen: TvScreen,
  catalog: CatalogSnapshot?,
  selectedCategory: String?,
  status: String,
  loading: Boolean,
  loadingCategory: String?,
  favoriteIds: Set<String>,
  recentCategoryKeys: List<String>,
  recentItems: List<CatalogItem>,
  playingItem: CatalogItem?,
  playerEngine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  artworkEnabled: Boolean,
  reducedVisuals: Boolean,
  lowRamDevice: Boolean,
  onReducedVisualsChange: (Boolean) -> Unit,
  onNavigate: (TvScreen) -> Unit,
  onSelectCategory: (CatalogCategory?) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onPreviewLive: (CatalogItem) -> Unit,
  onExpandLive: (CatalogItem) -> Unit,
  onStopLive: () -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit,
  onRefresh: () -> Unit,
  onDisconnect: () -> Unit,
) {
  var searchQuery by remember(screen, selectedCategory) { mutableStateOf("") }
  val currentKind = when (screen) {
    TvScreen.LIVE -> "live"
    TvScreen.MOVIES -> "vod"
    TvScreen.SERIES -> "series"
    else -> null
  }
  val normalizedSearch = searchQuery.trim().lowercase(Locale.ROOT)
  val categories = catalog?.categories.orEmpty()
    .filter { currentKind == null || it.kind == currentKind }
    .filter { normalizedSearch.isBlank() || it.name.lowercase(Locale.ROOT).contains(normalizedSearch) }
  val items = catalog?.items.orEmpty()
    .filter { currentKind == null || it.kind == currentKind }
    .filter { selectedCategory == null || it.categoryId == selectedCategory }
    .filter { screen != TvScreen.FAVORITES || it.id in favoriteIds }
    .filter { normalizedSearch.isBlank() || it.title.lowercase(Locale.ROOT).contains(normalizedSearch) }
  if (screen == TvScreen.LIVE && selectedCategory != null && catalog != null) {
    val packageName = catalog.categories.firstOrNull {
      it.kind == "live" && it.id == selectedCategory
    }?.name ?: "Live TV"
    ClassicLiveScreen(
      arabic = arabic,
      packageName = packageName,
      channels = items,
      favoriteIds = favoriteIds,
      selectedItem = playingItem?.takeIf { it.kind == "live" },
      engine = playerEngine,
      api = api,
      playerSessionToken = playerSessionToken,
      artworkEnabled = artworkEnabled,
      loading = loadingCategory != null,
      onBack = { onSelectCategory(null) },
      onPreview = onPreviewLive,
      onExpand = onExpandLive,
      onToggleFavorite = onToggleFavorite,
      onStop = onStopLive,
    )
    return
  }
  BackHandler {
    if (selectedCategory != null) onSelectCategory(null) else onNavigate(TvScreen.CONNECT)
  }
  if (screen == TvScreen.HOME && catalog != null) {
    CinematicLibraryHome(
      catalog = catalog,
      favoriteIds = favoriteIds,
      recentItems = recentItems,
      artworkEnabled = artworkEnabled,
      arabic = arabic,
      onNavigate = onNavigate,
      onPlay = onPlay,
      onToggleFavorite = onToggleFavorite,
      onPrimePackageCover = onPrimePackageCover,
    )
    return
  }
  Column(modifier = Modifier.fillMaxSize().background(Color.Black)) {
    StreamingTopNavigation(arabic, screen, onNavigate)
    Column(modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 54.dp, vertical = 18.dp)) {
      if (screen == TvScreen.SETTINGS) {
        SettingsScreen(
          status, arabic, reducedVisuals, lowRamDevice, onLanguageChange,
          onReducedVisualsChange, onRefresh, onDisconnect,
        )
        return@Column
      }
      val sectionTitle = when (screen) {
        TvScreen.HOME -> if (arabic) "شوهد مؤخراً" else "RECENTLY WATCHED"
        TvScreen.MOVIES -> if (arabic) "الأفلام" else "MOVIES"
        TvScreen.SERIES -> if (arabic) "المسلسلات" else "SERIES"
        TvScreen.FAVORITES -> if (arabic) "المفضلة" else "FAVORITES"
        else -> if (arabic) "البث المباشر" else "LIVE TV"
      }
      if (screen != TvScreen.HOME) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          modifier = Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 16.dp),
        ) {
          Column {
            Text(
              selectedCategory?.let { id -> categories.firstOrNull { it.id == id }?.name } ?: sectionTitle,
              color = Color.White,
              fontSize = 32.sp,
              fontWeight = FontWeight.SemiBold,
              maxLines = 1,
            )
            Text(
              when {
                screen == TvScreen.FAVORITES -> if (arabic) "${items.size} عناصر محفوظة" else "${items.size} saved titles"
                selectedCategory == null -> if (arabic) "اختر حزمة" else "Choose a package"
                else -> if (arabic) "تم تحميل ${items.size} · زر الرجوع يعيدك إلى الحزم" else "${items.size} loaded · Back returns to packages"
              },
              color = Muted,
              fontSize = 15.sp,
              modifier = Modifier.padding(top = 5.dp),
            )
          }
          Spacer(Modifier.weight(1f))
          TvSearchField(searchQuery, arabic, { searchQuery = it })
          Spacer(Modifier.width(18.dp))
          if (loading) CircularProgressIndicator(color = Gold, modifier = Modifier.width(28.dp).height(28.dp))
        }
      } else {
        Spacer(Modifier.height(14.dp))
      }
      when {
        catalog == null -> TvPanel {
          Text(if (arabic) "لم يتم تحميل المكتبة بعد. أعد تسجيل الدخول أو الاتصال بالمزوّد." else "No catalog loaded yet. Sign in again or preview a provider.", color = Muted, fontSize = 18.sp)
        }
        screen == TvScreen.HOME -> HomeDiscoveryRails(
          catalog, favoriteIds, recentCategoryKeys, recentItems, artworkEnabled, arabic,
          onNavigate, onSelectCategory, onPlay, onToggleFavorite,
        )
        screen == TvScreen.FAVORITES -> if (items.isEmpty()) {
          TvPanel { Text(if (arabic) "لا توجد مفضلات بعد. اضغط زر القائمة على أي عنوان لحفظه هنا." else "No favorites yet. On a title, press the remote Menu button to save it here.", color = Muted, fontSize = 18.sp) }
        } else ItemGrid(items, favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite)
        selectedCategory == null -> PackageGrid(
          categories, catalog.items, artworkEnabled, arabic, onSelectCategory, onPrimePackageCover,
        )
        loadingCategory != null && items.isEmpty() -> LoadingPackage()
        items.isEmpty() -> TvPanel { Text(if (arabic) "لم تُرجع هذه الحزمة أي عناصر قابلة للتشغيل." else "This package did not return any playable items.", color = Muted, fontSize = 18.sp) }
        currentKind == "live" -> LiveChannelList(items, favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite)
        else -> PosterGrid(items, favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite)
    }
  }
}
}

@Composable
private fun TvNavigationRail(
  screen: TvScreen,
  arabic: Boolean,
  reducedVisuals: Boolean,
  onNavigate: (TvScreen) -> Unit,
  onLogout: () -> Unit,
) {
  Column(
    modifier = Modifier.width(258.dp).fillMaxSize().background(NavyPanel.copy(alpha = .92f)).padding(horizontal = 22.dp, vertical = 22.dp),
  ) {
    NovaBrandLockup(logoSize = 46.dp, nameSize = 24.sp, showTv = true)
    Spacer(Modifier.height(24.dp))
    RailButton(if (arabic) "شوهد مؤخراً" else "RECENTLY WATCHED", screen == TvScreen.HOME) { onNavigate(TvScreen.HOME) }
    RailButton(if (arabic) "مباشر" else "LIVE TV", screen == TvScreen.LIVE) { onNavigate(TvScreen.LIVE) }
    RailButton(if (arabic) "الأفلام" else "MOVIES", screen == TvScreen.MOVIES) { onNavigate(TvScreen.MOVIES) }
    RailButton(if (arabic) "المسلسلات" else "SERIES", screen == TvScreen.SERIES) { onNavigate(TvScreen.SERIES) }
    RailButton(if (arabic) "★  المفضلة" else "★  FAVORITES", screen == TvScreen.FAVORITES) { onNavigate(TvScreen.FAVORITES) }
    RailButton(if (arabic) "الإعدادات" else "SETTINGS", screen == TvScreen.SETTINGS) { onNavigate(TvScreen.SETTINGS) }
    LogoutRailButton(arabic = arabic, onClick = onLogout)
    Spacer(Modifier.weight(1f))
    Text(
      if (arabic) (if (reducedVisuals) "وضع خفيف" else "أغلفة محسّنة")
      else if (reducedVisuals) "REDUCED VISUALS" else "OPTIMIZED COVERS",
      color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold,
    )
    Text(
      if (arabic) (if (reducedVisuals) "تصفح أسرع · بلا أغلفة" else "مناسبة لذاكرة التلفاز")
      else if (reducedVisuals) "Fast browsing · no covers" else "Sized for TV memory",
      color = Muted,
      fontSize = 13.sp,
      modifier = Modifier.padding(top = 6.dp),
    )
  }
}

@Composable
private fun NovaBrandLockup(
  logoSize: androidx.compose.ui.unit.Dp,
  nameSize: androidx.compose.ui.unit.TextUnit,
  showTv: Boolean = false,
) {
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
    Image(
      painter = androidx.compose.ui.res.painterResource(com.example.mediaplayer.tv.R.drawable.nova_tv_icon),
      contentDescription = null,
      contentScale = ContentScale.Fit,
      modifier = Modifier.width(logoSize).height(logoSize).clip(RoundedCornerShape(9.dp)),
    )
    Column {
      Text("\u2066+Nova\u2069", color = Color.White, fontSize = nameSize, fontWeight = FontWeight.Black)
      if (showTv) Text("TV", color = Gold, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun TvHeader(status: String, arabic: Boolean) {
  var now by remember { mutableStateOf(LocalDateTime.now()) }
  LaunchedEffect(Unit) {
    while (true) {
      now = LocalDateTime.now()
      delay(30_000)
    }
  }
  Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Text(if (arabic) "المكتبة" else "LIBRARY", color = Muted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    Text("  •  ${status.take(76)}", color = Muted, fontSize = 13.sp, maxLines = 1)
    Spacer(Modifier.weight(1f))
    Column(horizontalAlignment = Alignment.End) {
      Text(now.format(DateTimeFormatter.ofPattern("h:mm a")), color = Color.White, fontSize = 18.sp)
      Text(if (arabic) "تلفاز أندرويد" else "ANDROID TV", color = Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun TvSearchField(value: String, arabic: Boolean, onValueChange: (String) -> Unit) {
  var focused by remember { mutableStateOf(false) }
  BasicTextField(
    value = value,
    onValueChange = onValueChange,
    singleLine = true,
    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Medium),
    modifier = Modifier
      .width(168.dp)
      .height(44.dp)
      .onFocusChanged { focused = it.isFocused }
      .background(NavyPanel, RoundedCornerShape(12.dp))
      .border(if (focused) 2.dp else 1.dp, if (focused) Gold else Border, RoundedCornerShape(12.dp))
      .padding(horizontal = 12.dp, vertical = 10.dp),
    decorationBox = { inner ->
      Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
          if (value.isEmpty()) Text(if (arabic) "بحث" else "Search", color = Muted, fontSize = 15.sp)
          inner()
        }
        Text("⌕", color = if (focused) Gold else Muted, fontSize = 20.sp, modifier = Modifier.padding(start = 8.dp))
      }
    },
  )
}

@Composable
private fun PackageGrid(
  categories: List<CatalogCategory>,
  catalogItems: List<CatalogItem>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onSelect: (CatalogCategory) -> Unit,
  onPrimeCover: (CatalogCategory) -> Unit,
) {
  if (categories.isEmpty()) {
    TvPanel { Text(if (arabic) "لم يتم العثور على حزم في هذا القسم." else "No packages were returned for this section.", color = Muted, fontSize = 18.sp) }
    return
  }
  val packageCovers = remember(catalogItems) {
    catalogItems.asSequence()
      .filter { !it.categoryId.isNullOrBlank() && it.logoUrl.isSafeArtworkUrl() }
      .distinctBy { "${it.kind}:${it.categoryId}" }
      .associate { "${it.kind}:${it.categoryId}" to it.logoUrl!! }
  }
  LazyVerticalGrid(
    columns = GridCells.Fixed(5),
    modifier = Modifier.fillMaxSize(),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp),
  ) {
    gridItems(categories, key = { it.id }) { category ->
      PackageCard(
        category = category,
        index = categories.indexOf(category) + 1,
        onSelect = onSelect,
        coverUrl = packageCovers["${category.kind}:${category.id}"],
        artworkEnabled = artworkEnabled,
        arabic = arabic,
        onPrimeCover = onPrimeCover,
      )
    }
  }
}

@Composable
private fun PackageCard(
  category: CatalogCategory,
  index: Int,
  onSelect: (CatalogCategory) -> Unit,
  modifier: Modifier = Modifier,
  coverUrl: String? = null,
  artworkEnabled: Boolean = true,
  arabic: Boolean = false,
  onPrimeCover: ((CatalogCategory) -> Unit)? = null,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(10.dp)
  val fallbackColors = when (category.kind) {
    "live" -> listOf(Color(0xFF213654), Color(0xFF0D1D33))
    "series" -> listOf(Color(0xFF28364D), Color(0xFF111B2B))
    else -> listOf(Color(0xFF6D5630), Color(0xFF1D2B40))
  }
  LaunchedEffect(category.kind, category.id, coverUrl, artworkEnabled) {
    if (artworkEnabled && coverUrl == null) onPrimeCover?.invoke(category)
  }
  Card(
    onClick = { onSelect(category) },
    modifier = modifier
      .height(286.dp)
      .onFocusChanged { focused = it.isFocused }
      .then(if (focused) Modifier.border(3.dp, Gold, shape) else Modifier.border(1.dp, Border, shape)),
  ) {
    Box(
      modifier = Modifier.fillMaxSize().background(Brush.linearGradient(fallbackColors)),
      contentAlignment = Alignment.Center,
    ) {
      OptimizedArtwork(
        url = coverUrl,
        enabled = artworkEnabled,
        decodeWidthDp = 210,
        decodeHeightDp = 286,
        contentScale = ContentScale.Crop,
      )
      if (coverUrl != null && artworkEnabled) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .48f)))
      } else {
        Text("+NOVA", color = Gold.copy(alpha = .22f), fontSize = 28.sp, fontWeight = FontWeight.Black)
      }
      Column(modifier = Modifier.fillMaxWidth().align(Alignment.BottomCenter).padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(index.toString().padStart(2, '0'), color = Gold, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(category.name, color = Color.White, fontSize = 19.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        category.itemCount?.takeIf { it > 0 }?.let {
          Text(if (arabic) "$it عنصر" else "$it ITEMS  ›", color = if (focused) GoldBright else Muted, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
        }
      }
    }
  }
}

@Composable
private fun LoadingPackage() {
  Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
      CircularProgressIndicator(color = Gold)
      Text("Loading package items…", color = Muted, fontSize = 17.sp, modifier = Modifier.padding(top = 14.dp))
    }
  }
}

@Composable
private fun ClassicLiveScreen(
  arabic: Boolean,
  packageName: String,
  channels: List<CatalogItem>,
  favoriteIds: Set<String>,
  selectedItem: CatalogItem?,
  engine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  artworkEnabled: Boolean,
  loading: Boolean,
  onBack: () -> Unit,
  onPreview: (CatalogItem) -> Unit,
  onExpand: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onStop: () -> Unit,
) {
  BackHandler(onBack = onBack)
  val fullScreenFocus = remember(packageName) { FocusRequester() }
  androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
    Row(modifier = Modifier.fillMaxSize().background(Navy)) {
      Column(
        modifier = Modifier.weight(.34f).fillMaxSize().background(Color(0xFF0D1730))
          .border(1.dp, Border).padding(horizontal = 22.dp, vertical = 22.dp),
      ) {
        Button(onClick = onBack) { Text(if (arabic) "الحزم  ›" else "‹  PACKAGES") }
        Text(
          packageName,
          color = Color.White,
          fontSize = 24.sp,
          fontWeight = FontWeight.Black,
          maxLines = 2,
          overflow = TextOverflow.Ellipsis,
          modifier = Modifier.padding(top = 18.dp),
        )
        Text(
          if (loading) "Loading channels…" else "${channels.size} CHANNELS  ·  OK TO PLAY",
          color = if (loading) GoldBright else Muted,
          fontSize = 12.sp,
          fontWeight = FontWeight.Bold,
          modifier = Modifier.padding(top = 6.dp, bottom = 16.dp),
        )
        if (channels.isEmpty()) {
          TvPanel { Text("This package has no playable channels yet.", color = Muted, fontSize = 16.sp) }
        } else {
          val firstChannelFocus = remember(packageName) { FocusRequester() }
          LaunchedEffect(packageName, channels.firstOrNull()?.id) {
            delay(180)
            runCatching { firstChannelFocus.requestFocus() }
          }
          LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxSize(),
          ) {
            itemsIndexed(channels, key = { _, item -> "classic-live:${item.id}" }) { index, item ->
              ClassicChannelRow(
                item = item,
                selected = selectedItem?.id == item.id,
                favorite = item.id in favoriteIds,
                artworkEnabled = artworkEnabled,
                arabic = arabic,
                onPreview = onPreview,
                onToggleFavorite = onToggleFavorite,
                modifier = (if (index == 0) Modifier.focusRequester(firstChannelFocus) else Modifier)
                  .focusProperties { right = fullScreenFocus },
              )
            }
          }
        }
      }
      LivePreviewPane(
        arabic = arabic,
        item = selectedItem,
        favorite = selectedItem?.id in favoriteIds,
        engine = engine,
        api = api,
        playerSessionToken = playerSessionToken,
        fullScreenFocus = fullScreenFocus,
        onExpand = { selectedItem?.let(onExpand) },
        onToggleFavorite = { selectedItem?.let(onToggleFavorite) },
        onStop = onStop,
        modifier = Modifier.weight(.66f).fillMaxSize(),
      )
    }
  }
}

@Composable
private fun ClassicChannelRow(
  item: CatalogItem,
  selected: Boolean,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPreview: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(10.dp)
  Card(
    onClick = { onPreview(item) },
    modifier = modifier.fillMaxWidth().height(72.dp).clip(shape)
      .onFocusChanged { focused = it.isFocused }
      .onPreviewKeyEvent { event ->
        val keyCode = event.nativeKeyEvent.keyCode
        if (event.type == KeyEventType.KeyDown &&
          (keyCode == android.view.KeyEvent.KEYCODE_MENU || keyCode == android.view.KeyEvent.KEYCODE_BOOKMARK)
        ) {
          onToggleFavorite(item)
          true
        } else false
      }
      .border(
        if (focused) 3.dp else 1.dp,
        if (focused) GoldBright else if (selected) Gold else Border,
        shape,
      ),
  ) {
    Row(
      modifier = Modifier.fillMaxSize().background(
        when {
          focused -> Color(0xFF2A385D)
          selected -> Color(0xFF202E50)
          else -> Color(0xFF141E39)
        },
      ).padding(horizontal = 12.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Box(
        modifier = Modifier.width(68.dp).height(42.dp).clip(RoundedCornerShape(6.dp)).background(Navy),
        contentAlignment = Alignment.Center,
      ) {
        if (artworkEnabled && item.logoUrl.isSafeArtworkUrl()) {
          OptimizedArtwork(item.logoUrl, true, 68, 42, ContentScale.Fit)
        } else {
          Text(if (arabic) "مباشر" else "LIVE", color = Gold, fontSize = 9.sp, fontWeight = FontWeight.Black)
        }
      }
      Column(modifier = Modifier.padding(start = 12.dp).weight(1f)) {
        Text(
          item.title,
          color = Color.White,
          fontSize = 15.sp,
          fontWeight = if (focused || selected) FontWeight.Bold else FontWeight.Medium,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        Text(
          if (arabic) (if (selected) "يعمل الآن" else if (focused) "موافق للتشغيل" else "مباشر")
          else if (selected) "NOW PLAYING" else if (focused) "OK TO PLAY" else "LIVE",
          color = if (selected || focused) GoldBright else Muted,
          fontSize = 9.sp,
          fontWeight = FontWeight.Bold,
          modifier = Modifier.padding(top = 3.dp),
        )
      }
      if (favorite) Text("★", color = GoldBright, fontSize = 15.sp)
    }
  }
}

@Composable
private fun LivePreviewPane(
  arabic: Boolean,
  item: CatalogItem?,
  favorite: Boolean,
  engine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  fullScreenFocus: FocusRequester,
  onExpand: () -> Unit,
  onToggleFavorite: () -> Unit,
  onStop: () -> Unit,
  modifier: Modifier = Modifier,
) {
  var playbackState by remember(item?.id, arabic) { mutableStateOf(if (arabic) "اختر قناة" else "Select a channel") }
  var isPlaying by remember(item?.id) { mutableStateOf(engine.player.isPlaying) }
  var errorMessage by remember(item?.id) { mutableStateOf<String?>(null) }
  DisposableEffect(engine.player, item?.id) {
    val listener = object : Player.Listener {
      override fun onPlaybackStateChanged(state: Int) {
        playbackState = when (state) {
          Player.STATE_BUFFERING -> if (arabic) "جارٍ التحميل…" else "Buffering…"
          Player.STATE_READY -> if (engine.player.isPlaying) (if (arabic) "مباشر" else "Live") else if (arabic) "جاهز" else "Ready"
          Player.STATE_ENDED -> if (arabic) "انتهى البث" else "Stream ended"
          else -> if (item == null) (if (arabic) "اختر قناة" else "Select a channel") else if (arabic) "جارٍ التحضير…" else "Preparing…"
        }
      }

      override fun onIsPlayingChanged(value: Boolean) {
        isPlaying = value
        if (engine.player.playbackState == Player.STATE_READY) playbackState = if (value) (if (arabic) "مباشر" else "Live") else if (arabic) "متوقف مؤقتاً" else "Paused"
      }

      override fun onPlayerError(error: PlaybackException) {
        playbackState = "Playback unavailable"
        errorMessage = when (error.errorCode) {
          PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
          PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
          PlaybackException.ERROR_CODE_DECODING_FAILED -> "This TV cannot decode this channel profile. Try another channel or a lower-quality version."
          PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS -> "The provider rejected this channel or it is offline."
          else -> "The channel could not start (${error.errorCodeName})."
        }
      }
    }
    engine.player.addListener(listener)
    onDispose { engine.player.removeListener(listener) }
  }
  LaunchedEffect(item?.id, playerSessionToken) {
    val activeItem = item ?: return@LaunchedEffect
    val activeToken = playerSessionToken ?: return@LaunchedEffect
    delay(3_000)
    var first = true
    while (true) {
      if (engine.player.isPlaying) {
        runCatching {
          withContext(Dispatchers.IO) {
            api.reportViewing(
              activeToken,
              ViewingProgress(
                UUID.randomUUID().toString(), "live", activeItem.id, first,
                if (first) 0 else 30, engine.player.currentPosition.coerceAtLeast(0L),
                null, false, "android_tv",
              ),
            )
          }
        }
        first = false
      }
      delay(30_000)
    }
  }
  Column(modifier = modifier.background(Color.Black).padding(22.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp)) {
      Column(modifier = Modifier.weight(1f)) {
        Text("+NOVA  ·  LIVE TV", color = Gold, fontSize = 12.sp, fontWeight = FontWeight.Black)
        Text(
          item?.title ?: if (arabic) "اختر قناة من القائمة" else "Choose a channel from the list",
          color = Color.White,
          fontSize = 24.sp,
          fontWeight = FontWeight.Bold,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
          modifier = Modifier.padding(top = 4.dp),
        )
      }
      Text(playbackState.uppercase(), color = if (errorMessage == null) GoldBright else Color(0xFFFFA3A3), fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
    Box(
      modifier = Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(14.dp))
        .background(Color(0xFF05070D)).border(2.dp, Border, RoundedCornerShape(14.dp)),
      contentAlignment = Alignment.Center,
    ) {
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
      if (item == null) {
        Text(if (arabic) "اضغط موافق على قناة لبدء التشغيل" else "PRESS OK ON A CHANNEL TO START", color = Muted, fontSize = 17.sp, fontWeight = FontWeight.Bold)
      }
      errorMessage?.let {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .78f)), contentAlignment = Alignment.Center) {
          Text(it, color = Color.White, fontSize = 17.sp, lineHeight = 23.sp, modifier = Modifier.padding(48.dp))
        }
      }
    }
    Row(
      modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
      horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(if (arabic) "↑↓ تصفح  ·  موافق للاختيار  ·  → ملء الشاشة" else "↑↓ BROWSE  ·  OK SELECTS  ·  → FULL SCREEN", color = Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
      Spacer(Modifier.weight(1f))
      if (item != null) {
        PlayerAction(if (isPlaying) "Ⅱ" else "▶", primary = true) {
          if (engine.player.isPlaying) engine.player.pause() else engine.player.play()
        }
        PlayerAction(if (arabic) "ملء الشاشة" else "FULL SCREEN", modifier = Modifier.focusRequester(fullScreenFocus), onClick = onExpand)
        PlayerAction(if (favorite) "★" else "☆", onClick = onToggleFavorite)
        PlayerAction(if (arabic) "إيقاف" else "STOP", onClick = onStop)
      }
    }
  }
}

@Composable
private fun LiveChannelList(
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxSize()) {
    items(items, key = { "live:${it.id}" }) { item ->
      var focused by remember { mutableStateOf(false) }
      val shape = RoundedCornerShape(10.dp)
      Card(
        onClick = { onPlay(item) },
        modifier = Modifier.fillMaxWidth().height(76.dp).clip(shape)
          .onFocusChanged { focused = it.isFocused }
          .onPreviewKeyEvent { event ->
            if (event.type == KeyEventType.KeyDown &&
              (event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_MENU ||
                event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_BOOKMARK)
            ) {
              onToggleFavorite(item)
              true
            } else false
          }
          .border(if (focused) 2.dp else 1.dp, if (focused) Gold else Border, shape),
      ) {
        Row(
          modifier = Modifier.fillMaxSize().background(
            if (focused) Color(0xFF253454) else Color(0xFF111A31),
          ).padding(horizontal = 16.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Box(
            modifier = Modifier.width(82.dp).height(48.dp).clip(RoundedCornerShape(7.dp)).background(Navy),
            contentAlignment = Alignment.Center,
          ) {
            if (artworkEnabled && item.logoUrl.isSafeArtworkUrl()) {
              OptimizedArtwork(item.logoUrl, true, 82, 48, ContentScale.Fit)
            } else {
              Text(if (arabic) "مباشر" else "LIVE", color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Black)
            }
          }
          Text(item.title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 18.dp).weight(1f))
          if (item.id in favoriteIds) Text("★", color = GoldBright, fontSize = 18.sp, modifier = Modifier.padding(horizontal = 14.dp))
          Text(if (arabic) (if (focused) "موافق  للمشاهدة" else "الآن") else if (focused) "OK  WATCH" else "NOW", color = if (focused) GoldBright else Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
      }
    }
  }
}

@Composable
private fun ItemGrid(
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  LazyVerticalGrid(
    columns = GridCells.Fixed(5),
    modifier = Modifier.fillMaxSize(),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp),
  ) {
    gridItems(items, key = { "${it.kind}:${it.id}" }) {
      TvItemCard(it, it.id in favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite)
    }
  }
}

@Composable
private fun PosterGrid(
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  LazyVerticalGrid(
    columns = GridCells.Fixed(5),
    modifier = Modifier.fillMaxSize(),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalArrangement = Arrangement.spacedBy(18.dp),
  ) {
    gridItems(items, key = { "poster:${it.kind}:${it.id}" }) { item ->
      PosterCard(item, item.id in favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite)
    }
  }
}

@Composable
private fun PosterCard(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(12.dp)
  Card(
    onClick = { onPlay(item) },
    modifier = Modifier.fillMaxWidth().height(286.dp)
      .onFocusChanged { focused = it.isFocused }
      .onPreviewKeyEvent { event ->
        val keyCode = event.nativeKeyEvent.keyCode
        if (event.type == KeyEventType.KeyDown &&
          (keyCode == android.view.KeyEvent.KEYCODE_MENU || keyCode == android.view.KeyEvent.KEYCODE_BOOKMARK)
        ) {
          onToggleFavorite(item)
          true
        } else false
      }
      .border(if (focused) 3.dp else 1.dp, if (focused) GoldBright else Border, shape),
  ) {
    Box(Modifier.fillMaxSize().background(Color(0xFF17213D))) {
      OptimizedArtwork(item.logoUrl, artworkEnabled, 210, 286, ContentScale.Crop)
      Box(
        Modifier.fillMaxSize().background(
          Brush.verticalGradient(
            listOf(Color.Transparent, Color.Black.copy(alpha = .08f), Color.Black.copy(alpha = .94f)),
          ),
        ),
      )
      Column(
        modifier = Modifier.fillMaxSize().padding(14.dp),
        verticalArrangement = Arrangement.SpaceBetween,
      ) {
        Row(Modifier.fillMaxWidth()) {
          Text(if (arabic) (if (item.kind == "series") "مسلسل" else "فيلم") else item.kind.uppercase(), color = GoldBright, fontSize = 10.sp, fontWeight = FontWeight.Black)
          Spacer(Modifier.weight(1f))
          if (favorite) Text("★", color = GoldBright, fontSize = 17.sp)
        }
        Column {
          Text(item.title, color = Color.White, fontSize = 17.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
          Text(
            if (arabic) (if (focused) "موافق للفتح" else if (item.kind == "series") "عرض الحلقات" else "شاهد الآن")
            else if (focused) "OK TO ${if (item.kind == "series") "EXPLORE" else "WATCH"}" else if (item.kind == "series") "VIEW EPISODES" else "WATCH NOW",
            color = if (focused) GoldBright else Muted,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(top = 7.dp),
          )
        }
      }
    }
  }
}

@Composable
private fun CinematicLibraryHome(
  catalog: CatalogSnapshot,
  favoriteIds: Set<String>,
  recentItems: List<CatalogItem>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onNavigate: (TvScreen) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit,
) {
  val recommended = catalog.rails?.recommended.orEmpty()
  val trending = catalog.rails?.trending.orEmpty()
  val latest = catalog.rails?.latest.orEmpty()
  val providerItems = catalog.items.filter { it.kind != "live" }
  LaunchedEffect(catalog.categories, artworkEnabled) {
    if (artworkEnabled && providerItems.isEmpty()) {
      catalog.categories.asSequence()
        .filter { it.kind == "vod" || it.kind == "series" }
        .take(6)
        .forEach(onPrimePackageCover)
    }
  }
  val candidates = remember(recentItems, recommended, trending, latest, providerItems) {
    (recentItems + recommended + trending + latest + providerItems)
      .distinctBy { "${it.kind}:${it.id}" }
      .filter { (it.kind == "series" || !it.streamUrl.isNullOrBlank()) && it.logoUrl.isSafeArtworkUrl() }
  }
  val fallbackCandidates = remember(providerItems) {
    providerItems.distinctBy { "${it.kind}:${it.id}" }.filter { it.kind == "series" || !it.streamUrl.isNullOrBlank() }
  }
  var featured by remember(candidates, fallbackCandidates) {
    mutableStateOf(candidates.firstOrNull() ?: fallbackCandidates.firstOrNull())
  }
  val rails = buildList {
    if (recentItems.isNotEmpty()) add((if (arabic) "متابعة المشاهدة" else "CONTINUE WATCHING") to recentItems)
    if (trending.isNotEmpty()) add((if (arabic) "الأكثر رواجاً" else "TRENDING NOW") to trending)
    if (recommended.isNotEmpty()) add((if (arabic) "مختار لك" else "TOP PICKS FOR YOU") to recommended)
    if (latest.isNotEmpty()) add((if (arabic) "أضيف حديثاً" else "NEW THIS WEEK") to latest)
    if (isEmpty() && providerItems.isNotEmpty()) {
      add((if (arabic) "أحدث محتوى المزوّد" else "NEW FROM YOUR PROVIDER") to providerItems)
      val series = providerItems.filter { it.kind == "series" }
      val movies = providerItems.filter { it.kind == "vod" }
      if (movies.isNotEmpty()) add((if (arabic) "أفلام" else "MOVIES") to movies)
      if (series.isNotEmpty()) add((if (arabic) "مسلسلات" else "SERIES") to series)
    }
  }
  Box(Modifier.fillMaxSize().background(Color.Black)) {
    LazyColumn(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(24.dp)) {
      item(key = "streaming-home-top") {
        Box(Modifier.fillMaxWidth().height(330.dp)) {
          featured?.let { item ->
            OptimizedArtwork(item.logoUrl, artworkEnabled, 1280, 330, ContentScale.Crop, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black, Color.Black.copy(alpha = .93f), Color.Black.copy(alpha = .22f), Color.Transparent))))
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .15f), Color.Transparent, Color.Black))))
            Column(
              modifier = Modifier.align(Alignment.BottomStart).width(610.dp).padding(start = 54.dp, bottom = 28.dp),
            ) {
              Text(item.title, color = Color.White, fontSize = 42.sp, lineHeight = 46.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
              Text(
                listOfNotNull(item.year, if (arabic) when (item.kind) { "series" -> "مسلسل"; else -> "فيلم" } else item.kind.uppercase()).joinToString("   •   "),
                color = Color.White.copy(alpha = .88f), fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 14.dp),
              )
              Text(item.description?.take(180) ?: if (arabic) "استكشف هذا العنوان من مكتبة مزوّدك." else "Explore this title from your provider library.", color = Color.White.copy(alpha = .78f), fontSize = 15.sp, lineHeight = 20.sp, maxLines = 3, modifier = Modifier.padding(top = 12.dp))
              Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 17.dp)) {
                Button(onClick = { onPlay(item) }) { Text(if (arabic) "▶  تشغيل" else "▶  PLAY", fontSize = 16.sp, fontWeight = FontWeight.Black) }
                Button(onClick = { onToggleFavorite(item) }) { Text(if (item.id in favoriteIds) (if (arabic) "★  في قائمتي" else "★  IN MY LIST") else (if (arabic) "＋  قائمتي" else "＋  MY LIST"), fontSize = 15.sp, fontWeight = FontWeight.Bold) }
              }
            }
          } ?: Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black, Navy, Color.Black)))) {
            Text(if (arabic) "اختر حزمة أفلام أو مسلسلات مرة واحدة لعرض محتواها هنا." else "Open one Movies or Series package once to feature its content here.", color = Color.White, fontSize = 24.sp, modifier = Modifier.align(Alignment.Center).padding(60.dp))
          }
          StreamingTopNavigation(arabic, TvScreen.HOME, onNavigate, Modifier.align(Alignment.TopCenter))
        }
      }
      if (rails.isEmpty()) {
        item(key = "streaming-home-empty") {
          Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 64.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            StreamingGateway(if (arabic) "مباشر" else "LIVE TV", Modifier.weight(1f)) { onNavigate(TvScreen.LIVE) }
            StreamingGateway(if (arabic) "أفلام" else "MOVIES", Modifier.weight(1f)) { onNavigate(TvScreen.MOVIES) }
            StreamingGateway(if (arabic) "مسلسلات" else "SERIES", Modifier.weight(1f)) { onNavigate(TvScreen.SERIES) }
          }
        }
      } else {
        items(rails, key = { it.first }) { (title, values) ->
          Column(modifier = Modifier.padding(horizontal = 54.dp)) {
            Text(title, color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 10.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
              items(values.take(20), key = { "stream:${title}:${it.kind}:${it.id}" }) { item ->
                CinematicContentCard(item, item.id in favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite) { featured = it }
              }
            }
          }
        }
      }
      item { Spacer(Modifier.height(38.dp)) }
    }
  }
}

@Composable
private fun StreamingTopNavigation(
  arabic: Boolean,
  selectedScreen: TvScreen,
  onNavigate: (TvScreen) -> Unit,
  modifier: Modifier = Modifier,
) {
  Row(
    modifier = modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .92f), Color.Transparent))).padding(horizontal = 44.dp, vertical = 18.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(18.dp),
  ) {
    NovaBrandLockup(logoSize = 42.dp, nameSize = 22.sp)
    StreamingNavText(if (arabic) "الرئيسية" else "HOME", selectedScreen == TvScreen.HOME) { onNavigate(TvScreen.HOME) }
    StreamingNavText(if (arabic) "مباشر" else "LIVE TV", selectedScreen == TvScreen.LIVE) { onNavigate(TvScreen.LIVE) }
    StreamingNavText(if (arabic) "أفلام" else "MOVIES", selectedScreen == TvScreen.MOVIES) { onNavigate(TvScreen.MOVIES) }
    StreamingNavText(if (arabic) "مسلسلات" else "SERIES", selectedScreen == TvScreen.SERIES) { onNavigate(TvScreen.SERIES) }
    StreamingNavText(if (arabic) "قائمتي" else "MY LIST", selectedScreen == TvScreen.FAVORITES) { onNavigate(TvScreen.FAVORITES) }
    Spacer(Modifier.weight(1f))
    StreamingNavText(if (arabic) "الإعدادات" else "SETTINGS", selectedScreen == TvScreen.SETTINGS) { onNavigate(TvScreen.SETTINGS) }
  }
}

@Composable
private fun StreamingNavText(label: String, selected: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  Box(
    modifier = Modifier
      .onFocusChanged { focused = it.isFocused }
      .onPreviewKeyEvent { event ->
        if (event.type == KeyEventType.KeyDown && (event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_DPAD_CENTER || event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_ENTER)) {
          onClick(); true
        } else false
      }
      .focusable()
      .then(if (focused) Modifier.border(0.dp, Color.Transparent).background(Color.White.copy(alpha = .12f), RoundedCornerShape(7.dp)) else Modifier),
    contentAlignment = Alignment.Center,
  ) {
    Text(label, color = when { selected -> GoldBright; focused -> Color.White; else -> Color.White.copy(alpha = .72f) }, fontSize = 13.sp, fontWeight = if (selected || focused) FontWeight.Bold else FontWeight.Medium, modifier = Modifier.padding(horizontal = 7.dp, vertical = 6.dp))
  }
}

@Composable
private fun StreamingGateway(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  Card(onClick = onClick, modifier = modifier.height(110.dp).onFocusChanged { focused = it.isFocused }.border(if (focused) 3.dp else 1.dp, if (focused) GoldBright else Border, RoundedCornerShape(10.dp))) {
    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(NavyCard, Color(0xFF25314A)))), contentAlignment = Alignment.Center) {
      Text(label, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
    }
  }
}

@Composable
private fun HomeDiscoveryRails(
  catalog: CatalogSnapshot,
  favoriteIds: Set<String>,
  recentCategoryKeys: List<String>,
  recentItems: List<CatalogItem>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onNavigate: (TvScreen) -> Unit,
  onSelectCategory: (CatalogCategory) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  fun openRecentCategory(category: CatalogCategory) {
    onNavigate(
      when (category.kind) {
        "live" -> TvScreen.LIVE
        "series" -> TvScreen.SERIES
        else -> TvScreen.MOVIES
      },
    )
    onSelectCategory(category)
  }
  val recentCategories = recentCategoryKeys.mapNotNull { key ->
    catalog.categories.firstOrNull { "${it.kind}:${it.id}" == key }
  }
  val packageCovers = remember(catalog.items) {
    catalog.items.asSequence()
      .filter { !it.categoryId.isNullOrBlank() && it.logoUrl.isSafeArtworkUrl() }
      .distinctBy { "${it.kind}:${it.categoryId}" }
      .associate { "${it.kind}:${it.categoryId}" to it.logoUrl!! }
  }
  val contentRails = listOf(
    (if (arabic) "مقترح لك" else "RECOMMENDED FOR YOU") to catalog.rails?.recommended.orEmpty(),
    (if (arabic) "الأكثر رواجاً" else "TRENDING") to catalog.rails?.trending.orEmpty(),
    (if (arabic) "البث المباشر الأكثر مشاهدة" else "MOST WATCHED LIVE") to catalog.rails?.popularLive.orEmpty(),
    (if (arabic) "أضيف مؤخراً" else "RECENTLY ADDED") to catalog.rails?.latest.orEmpty(),
  ).filter { it.second.isNotEmpty() }
  val featuredCandidates = remember(recentItems, contentRails) {
    (recentItems + contentRails.flatMap { it.second })
      .distinctBy { "${it.kind}:${it.id}" }
      .filter { it.kind == "series" || !it.streamUrl.isNullOrBlank() }
  }
  var featured by remember(featuredCandidates) { mutableStateOf(featuredCandidates.firstOrNull()) }
  LazyColumn(verticalArrangement = Arrangement.spacedBy(22.dp), modifier = Modifier.fillMaxSize()) {
    featured?.let { hero ->
      item(key = "cinematic-hero") {
        CinematicHomeHero(
          item = hero,
          favorite = hero.id in favoriteIds,
          artworkEnabled = artworkEnabled,
          arabic = arabic,
          onPlay = onPlay,
          onToggleFavorite = onToggleFavorite,
        )
      }
    }
    item(key = "library-gateways") {
      Column {
        Text(if (arabic) "تصفح +Nova" else "BROWSE +NOVA", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 10.dp))
        Row(modifier = Modifier.fillMaxWidth().height(116.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
          DashboardTile(if (arabic) "البث المباشر" else "LIVE TV", if (arabic) "تصفح القنوات" else "Browse channels", catalog.categories.count { it.kind == "live" }, listOf(Color(0xFF1B3551), Color(0xFF10213A)), Modifier.weight(1f).fillMaxSize()) { onNavigate(TvScreen.LIVE) }
          DashboardTile(if (arabic) "الأفلام" else "MOVIES", if (arabic) "مكتبة الأفلام" else "Movie library", catalog.categories.count { it.kind == "vod" }, listOf(Color(0xFFC39A48), Color(0xFF745827)), Modifier.weight(1f).fillMaxSize()) { onNavigate(TvScreen.MOVIES) }
          DashboardTile(if (arabic) "المسلسلات" else "SERIES", if (arabic) "المواسم والحلقات" else "Shows and episodes", catalog.categories.count { it.kind == "series" }, listOf(Color(0xFF33415C), Color(0xFF172139)), Modifier.weight(1f).fillMaxSize()) { onNavigate(TvScreen.SERIES) }
        }
      }
    }
    if (recentItems.isNotEmpty()) {
      item(key = "recently-watched") {
        CinematicContentRail(if (arabic) "متابعة المشاهدة" else "CONTINUE WATCHING", recentItems.take(12), favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite) { featured = it }
      }
    }
    if (recentCategories.isNotEmpty()) {
      item(key = "recent-packages") {
        Column {
          Text(if (arabic) "الحزم المفتوحة مؤخراً" else "RECENTLY OPENED PACKAGES", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 10.dp))
          LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(recentCategories.take(10), key = { _, category -> "package:${category.kind}:${category.id}" }) { index, category ->
              PackageCard(
                category, index + 1, ::openRecentCategory, Modifier.width(196.dp),
                packageCovers["${category.kind}:${category.id}"], artworkEnabled, arabic,
              )
            }
          }
        }
      }
    }
    items(contentRails, key = { it.first }) { (title, values) ->
      CinematicContentRail(title, values.take(15), favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite) { featured = it }
    }
    if (recentItems.isEmpty() && recentCategories.isEmpty() && contentRails.isEmpty()) {
      item(key = "home-welcome") {
        TvPanel {
          Text(if (arabic) "واجهة +NOVA" else "YOUR +NOVA HOME", color = GoldBright, fontSize = 20.sp, fontWeight = FontWeight.Bold)
          Text(if (arabic) "افتح حزمة أو شغّل محتوى ليظهر هنا للوصول السريع." else "Open a package or play something and it will appear here for quick access.", color = Muted, fontSize = 18.sp, modifier = Modifier.padding(top = 10.dp))
        }
      }
    }
  }
}

@Composable
private fun CinematicHomeHero(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  val playable = item.kind == "series" || !item.streamUrl.isNullOrBlank()
  Box(
    modifier = Modifier.fillMaxWidth().height(310.dp).clip(RoundedCornerShape(18.dp)).background(Color(0xFF111B2B)),
  ) {
    OptimizedArtwork(item.logoUrl, artworkEnabled, 900, 310, ContentScale.Crop, Modifier.fillMaxSize())
    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Navy.copy(alpha = .98f), Navy.copy(alpha = .72f), Color.Transparent))))
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Navy.copy(alpha = .72f)))))
    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 34.dp, vertical = 28.dp), verticalArrangement = Arrangement.Center) {
      Text(if (arabic) "+Nova يقدم" else "+NOVA FEATURED", color = GoldBright, fontSize = 12.sp, fontWeight = FontWeight.Black)
      Text(item.title, color = Color.White, fontSize = 36.sp, lineHeight = 40.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(480.dp).padding(top = 8.dp))
      Text(
        listOfNotNull(item.year, if (arabic) when (item.kind) { "series" -> "مسلسل"; "live" -> "مباشر"; else -> "فيلم" } else item.kind.uppercase()).joinToString("  •  "),
        color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 9.dp),
      )
      Text(item.description?.take(155) ?: if (arabic) "اختر للعرض أو المتابعة من مكتبتك." else "Choose to watch or continue from your library.", color = Color.White.copy(alpha = .84f), fontSize = 14.sp, lineHeight = 19.sp, maxLines = 3, modifier = Modifier.width(510.dp).padding(top = 9.dp))
      Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 16.dp)) {
        Button(onClick = { if (playable) onPlay(item) }, enabled = playable) { Text(if (arabic) "▶  تشغيل" else "▶  PLAY", fontWeight = FontWeight.Bold) }
        Button(onClick = { onToggleFavorite(item) }) { Text(if (favorite) (if (arabic) "★  محفوظ" else "★  SAVED") else (if (arabic) "☆  قائمتي" else "☆  MY LIST"), fontWeight = FontWeight.Bold) }
      }
    }
  }
}

@Composable
private fun CinematicContentRail(
  title: String,
  values: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onFocused: (CatalogItem) -> Unit,
) {
  Column {
    Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 10.dp))
    LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
      items(values, key = { "home:${title}:${it.kind}:${it.id}" }) { item ->
        CinematicContentCard(item, item.id in favoriteIds, artworkEnabled, arabic, onPlay, onToggleFavorite, onFocused)
      }
    }
  }
}

@Composable
private fun CinematicContentCard(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onFocused: (CatalogItem) -> Unit,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(8.dp)
  Box(
    modifier = Modifier.width(118.dp).height(172.dp)
      .clip(shape)
      .onFocusChanged { state -> focused = state.isFocused; if (state.isFocused) onFocused(item) }
      .onPreviewKeyEvent { event ->
        if (event.type != KeyEventType.KeyDown) false else when (event.nativeKeyEvent.keyCode) {
          android.view.KeyEvent.KEYCODE_DPAD_CENTER, android.view.KeyEvent.KEYCODE_ENTER, android.view.KeyEvent.KEYCODE_NUMPAD_ENTER -> { onPlay(item); true }
          android.view.KeyEvent.KEYCODE_MENU, android.view.KeyEvent.KEYCODE_BOOKMARK -> { onToggleFavorite(item); true }
          else -> false
        }
      }
      .focusable()
      .border(if (focused) 3.dp else 1.dp, if (focused) Color.White else Border, shape)
      .background(NavyCard),
  ) {
    Box(Modifier.fillMaxSize()) {
      OptimizedArtwork(item.logoUrl, artworkEnabled, 118, 172, ContentScale.Crop)
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .9f)))))
      if (favorite) Text("★", color = GoldBright, fontSize = 16.sp, modifier = Modifier.align(Alignment.TopEnd).padding(8.dp))
      Column(modifier = Modifier.align(Alignment.BottomStart).padding(8.dp)) {
        Text(item.title, color = Color.White, fontSize = 12.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (focused) Text(if (arabic) "موافق للفتح" else "OK TO OPEN", color = GoldBright, fontSize = 8.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 4.dp))
      }
    }
  }
}

@Composable
private fun DashboardTile(
  title: String,
  subtitle: String,
  count: Int,
  colors: List<Color>,
  modifier: Modifier = Modifier,
  onClick: () -> Unit,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(18.dp)
  Card(
    onClick = onClick,
    modifier = modifier
      .onFocusChanged { focused = it.isFocused }
      .border(if (focused) 4.dp else 1.dp, if (focused) Color.White else colors.first().copy(alpha = .65f), shape),
  ) {
    Row(
      modifier = Modifier.fillMaxSize().background(Brush.linearGradient(colors)).padding(horizontal = 20.dp, vertical = 16.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
      Box(
        modifier = Modifier.width(68.dp).height(50.dp)
          .border(3.dp, Color.White.copy(alpha = .82f), RoundedCornerShape(10.dp)),
        contentAlignment = Alignment.Center,
      ) {
        Text("▶", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Black)
      }
      Column(modifier = Modifier.weight(1f)) {
        Text(title, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Black, maxLines = 1)
        Text("$subtitle  ·  $count", color = Color.White.copy(alpha = .86f), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 5.dp), maxLines = 1)
      }
    }
  }
}

@Composable
private fun TvItemCard(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
) {
  val canOpen = item.kind == "series" || !item.streamUrl.isNullOrBlank()
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(10.dp)
  Card(
    onClick = { if (canOpen) onPlay(item) },
    modifier = modifier.height(286.dp).onFocusChanged { focused = it.isFocused }
      .onPreviewKeyEvent { event ->
        val keyCode = event.nativeKeyEvent.keyCode
        if (event.type == KeyEventType.KeyDown &&
          (keyCode == android.view.KeyEvent.KEYCODE_MENU || keyCode == android.view.KeyEvent.KEYCODE_BOOKMARK)
        ) {
          onToggleFavorite(item)
          true
        } else false
      }
      .then(if (focused) Modifier.border(3.dp, Gold, shape) else Modifier.border(1.dp, Border, shape)),
  ) {
    Box(modifier = Modifier.fillMaxSize().background(if (focused) Color(0xFF263251) else NavyCard)) {
      OptimizedArtwork(item.logoUrl, artworkEnabled, 210, 286, ContentScale.Crop)
      Box(modifier = Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .12f), Color.Black.copy(alpha = .88f)))))
      Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
        Row(modifier = Modifier.fillMaxWidth()) {
          Text(if (arabic) when (item.kind) { "series" -> "مسلسل"; "live" -> "مباشر"; else -> "فيلم" } else item.kind.uppercase(), color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
          Spacer(Modifier.weight(1f))
          if (favorite) Text("★", color = GoldBright, fontSize = 17.sp)
        }
        Text(item.title, color = Color.White, fontSize = 18.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(
          if (arabic) (if (focused) "القائمة  ${if (favorite) "إزالة ★" else "حفظ ☆"}  ·  موافق للمشاهدة" else if (item.kind == "series") "عرض الحلقات" else if (canOpen) "شاهد الآن" else "غير متاح")
          else if (focused) "MENU  ${if (favorite) "REMOVE ★" else "SAVE ☆"}   ·   OK TO WATCH" else if (item.kind == "series") "VIEW EPISODES" else if (canOpen) "WATCH NOW" else "UNAVAILABLE",
          color = if (focused) GoldBright else Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1,
        )
      }
    }
  }
}

private fun String?.isSafeArtworkUrl(): Boolean =
  this?.startsWith("https://") == true || this?.startsWith("http://") == true

@Composable
private fun OptimizedArtwork(
  url: String?,
  enabled: Boolean,
  decodeWidthDp: Int,
  decodeHeightDp: Int,
  contentScale: ContentScale,
  modifier: Modifier = Modifier.fillMaxSize(),
) {
  if (!enabled || !url.isSafeArtworkUrl()) return
  val context = LocalContext.current
  val density = LocalDensity.current
  val widthPx = remember(decodeWidthDp, density) {
    with(density) { decodeWidthDp.dp.roundToPx() }
  }
  val heightPx = remember(decodeHeightDp, density) {
    with(density) { decodeHeightDp.dp.roundToPx() }
  }
  val request = remember(url, widthPx, heightPx) {
    ImageRequest.Builder(context.applicationContext)
      .data(url)
      .size(widthPx, heightPx)
      .build()
  }
  AsyncImage(
    model = request,
    contentDescription = null,
    contentScale = contentScale,
    modifier = modifier,
  )
}

@Composable
private fun SeriesScreen(
  arabic: Boolean,
  series: CatalogItem,
  favorite: Boolean,
  episodes: List<CatalogEpisode>,
  loading: Boolean,
  status: String,
  artworkEnabled: Boolean,
  onToggleFavorite: () -> Unit,
  onPlay: (CatalogEpisode) -> Unit,
  onClose: () -> Unit,
) {
  BackHandler(onBack = onClose)
  val seasons = episodes.map { it.season }.distinct().sorted()
  var selectedSeason by remember(series.id, seasons) { mutableStateOf(seasons.firstOrNull()) }
  val visibleEpisodes = episodes.filter { selectedSeason == null || it.season == selectedSeason }
  Column(
    modifier = Modifier.fillMaxSize().background(
      Brush.horizontalGradient(listOf(Color(0xFF07101F), NavyPanel, Navy)),
    ).padding(horizontal = 54.dp, vertical = 30.dp),
  ) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(24.dp)) {
      Button(onClick = onClose) { Text(if (arabic) "المسلسلات  ›" else "‹  SERIES") }
      if (artworkEnabled && series.logoUrl.isSafeArtworkUrl()) {
        OptimizedArtwork(
          url = series.logoUrl,
          enabled = true,
          decodeWidthDp = 118,
          decodeHeightDp = 160,
          contentScale = ContentScale.Crop,
          modifier = Modifier.width(118.dp).height(160.dp).clip(RoundedCornerShape(12.dp)),
        )
      }
      Column(modifier = Modifier.weight(1f)) {
        Text("+NOVA SERIES", color = Gold, fontSize = 12.sp, fontWeight = FontWeight.Black)
        Text(series.title, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
        series.description?.takeIf { it.isNotBlank() }?.let {
          Text(it, color = Muted, fontSize = 15.sp, lineHeight = 20.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
        }
        Text(status, color = GoldBright, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
      }
      Button(onClick = onToggleFavorite) {
        Text(if (favorite) (if (arabic) "★ إزالة من المفضلة" else "★ REMOVE FAVORITE") else if (arabic) "☆ إضافة للمفضلة" else "☆ ADD FAVORITE")
      }
    }
    if (loading) {
      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.padding(top = 34.dp),
      ) {
        CircularProgressIndicator(modifier = Modifier.width(26.dp).height(26.dp), color = GoldBright)
        Text(if (arabic) "جارٍ تحميل دليل الحلقات…" else "Loading episode guide…", color = Muted, fontSize = 18.sp)
      }
    } else if (episodes.isEmpty()) {
      TvPanel { Text(status, color = Muted, fontSize = 18.sp) }
    } else {
      Text(if (arabic) "المواسم" else "SEASONS", color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 22.dp, bottom = 10.dp))
      LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        items(seasons, key = { it }) { season ->
          SeasonChip(season, season == selectedSeason, arabic) { selectedSeason = season }
        }
      }
      Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 20.dp, bottom = 12.dp)) {
        Text(if (arabic) "الموسم ${selectedSeason ?: 1}" else "SEASON ${selectedSeason ?: 1}", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.width(12.dp))
        Text(if (arabic) "${visibleEpisodes.size} حلقات" else "${visibleEpisodes.size} EPISODES", color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
      }
      LazyVerticalGrid(
        columns = GridCells.Fixed(4),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize(),
      ) {
        gridItems(visibleEpisodes, key = { it.id }) { episode -> EpisodeCard(episode, arabic, onPlay) }
      }
    }
  }
}

@Composable
private fun SeasonChip(season: Int, selected: Boolean, arabic: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(9.dp)
  Card(
    onClick = onClick,
    modifier = Modifier.clip(shape).onFocusChanged { focused = it.isFocused }
      .border(if (focused) 2.dp else 1.dp, if (focused) GoldBright else Border, shape),
  ) {
    Text(
      if (arabic) "الموسم $season" else "SEASON $season",
      color = if (selected || focused) Navy else Color.White,
      fontSize = 13.sp,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.background(if (selected || focused) Gold else NavyCard).padding(horizontal = 20.dp, vertical = 12.dp),
    )
  }
}

@Composable
private fun EpisodeCard(episode: CatalogEpisode, arabic: Boolean, onPlay: (CatalogEpisode) -> Unit) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(12.dp)
  Card(
    onClick = { onPlay(episode) },
    modifier = Modifier.height(158.dp).clip(shape).scale(if (focused) 1.025f else 1f)
      .onFocusChanged { focused = it.isFocused }
      .border(if (focused) 3.dp else 1.dp, if (focused) Gold else Border, shape),
  ) {
    Column(
      modifier = Modifier.fillMaxSize().background(
        Brush.verticalGradient(listOf(if (focused) Color(0xFF2B385C) else NavyCard, Color(0xFF10182E))),
      ).padding(16.dp),
      verticalArrangement = Arrangement.SpaceBetween,
    ) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
          modifier = Modifier.width(42.dp).height(42.dp).background(Gold.copy(alpha = .18f), RoundedCornerShape(21.dp)),
          contentAlignment = Alignment.Center,
        ) { Text(episode.episode.toString(), color = GoldBright, fontSize = 17.sp, fontWeight = FontWeight.Black) }
        Column(modifier = Modifier.padding(start = 12.dp)) {
          Text(if (arabic) "الحلقة ${episode.episode}" else "EPISODE ${episode.episode}", color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
          episode.durationSeconds?.takeIf { it > 0 }?.let { seconds ->
            Text(if (arabic) "${seconds / 60} دقيقة" else "${seconds / 60} MIN", color = Muted, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
          }
        }
      }
      Text(episode.title, color = Color.White, fontSize = 16.sp, lineHeight = 19.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
      Text(if (focused) (if (arabic) "▶  تشغيل الآن" else "▶  PLAY NOW") else if (arabic) "م${episode.season} · ح${episode.episode}" else "S${episode.season} · E${episode.episode}", color = if (focused) GoldBright else Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun BoxScope.MiniPlayer(
  item: CatalogItem,
  engine: MediaPlayerEngine,
  alignRight: Boolean,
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
  val layoutDirection = LocalLayoutDirection.current
  val corner = if (alignRight && layoutDirection == LayoutDirection.Rtl) Alignment.TopStart else Alignment.TopEnd
  val shape = RoundedCornerShape(14.dp)
  Column(
    modifier = Modifier.align(corner).padding(28.dp).width(420.dp).clip(shape)
      .background(Color(0xFF080D18)).border(2.dp, Gold.copy(alpha = .75f), shape),
  ) {
    Box(modifier = Modifier.fillMaxWidth().height(220.dp)) {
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
      Box(modifier = Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .86f)))))
      Column(modifier = Modifier.align(Alignment.BottomStart).padding(14.dp)) {
        Text("NOW PLAYING", color = Gold, fontSize = 10.sp, fontWeight = FontWeight.Black)
        Text(item.title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
    Row(
      modifier = Modifier.fillMaxWidth().padding(10.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      PlayerAction(if (isPlaying) "Ⅱ" else "▶", primary = true) {
        if (engine.player.isPlaying) engine.player.pause() else engine.player.play()
      }
      PlayerAction("FULL SCREEN", onClick = onExpand)
      PlayerAction("STOP", onClick = onStop)
    }
  }
}

@Composable
private fun TvPlayerScreen(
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
  var playerView by remember { mutableStateOf<PlayerView?>(null) }
  var resizeMode by remember(item.id) { mutableStateOf(AspectRatioFrameLayout.RESIZE_MODE_FIT) }
  var status by remember(item.id) { mutableStateOf("Preparing") }
  var isPlaying by remember(item.id) { mutableStateOf(false) }
  var playbackStarted by remember(item.id) { mutableStateOf(false) }
  val playbackRequestedAt = remember(item.id) { SystemClock.elapsedRealtime() }
  val telemetryScope = rememberCoroutineScope()
  var controlsVisible by remember(item.id) { mutableStateOf(true) }
  var errorMessage by remember(item.id) { mutableStateOf<String?>(null) }
  var tracks by remember(item.id) { mutableStateOf(Tracks.EMPTY) }
  var position by remember(item.id) { mutableStateOf(0L) }
  var duration by remember(item.id) { mutableStateOf(0L) }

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
            val duration = SystemClock.elapsedRealtime() - playbackRequestedAt
            telemetryScope.launch(Dispatchers.IO) {
              runCatching {
                api.reportPerformance(
                  activeToken,
                  PerformanceSample("playback_start", duration, "success", "android_tv"),
                )
              }
            }
          }
        }
        if (engine.player.playbackState == Player.STATE_READY) status = if (playingNow) "Playing" else "Paused"
      }

      override fun onTracksChanged(updatedTracks: Tracks) {
        tracks = updatedTracks
      }

      override fun onPlayerError(error: PlaybackException) {
        Log.e(
          "CrystalStreamTv",
          "Playback failed kind=${item.kind} id=${item.id} code=${error.errorCodeName}",
          error,
        )
        status = "Playback unavailable"
        errorMessage = when (error.errorCode) {
          PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED ->
            "This stream uses a codec/profile unavailable in Android's installed decoders. A 4K screen does not guarantee support for every IPTV codec."
          PlaybackException.ERROR_CODE_DECODER_INIT_FAILED ->
            "Android could not start a decoder for this stream. Try Retry once, or choose another version of the channel."
          PlaybackException.ERROR_CODE_DECODING_FAILED ->
            "The decoder rejected malformed or incompatible stream data. Try Retry or another version of this channel."
          PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ->
            "The provider rejected this stream or the channel is offline."
          PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
          PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
            "The provider connection timed out or was interrupted."
          else -> "The stream could not start (${error.errorCodeName})."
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
      errorMessage = "The provider did not return a playable stream URL."
    } else {
      runCatching { engine.play(url, item.title) }
        .onFailure { error ->
          Log.e("CrystalStreamTv", "Player setup failed kind=${item.kind} id=${item.id}", error)
          status = "Playback unavailable"
          errorMessage = "The stream address is invalid or unsupported."
        }
    }
  }
  LaunchedEffect(item.id) {
    delay(250)
    runCatching { playerFocusRequester.requestFocus() }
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
  LaunchedEffect(status, errorMessage) {
    controlsVisible = true
    if (status == "Playing" && errorMessage == null) {
      delay(5_000)
      controlsVisible = false
    }
  }
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(Color.Black)
      .focusRequester(playerFocusRequester)
      .focusable()
      .onPreviewKeyEvent { event ->
        if (!controlsVisible && event.type == KeyEventType.KeyDown) {
          controlsVisible = true
          true
        } else {
          false
        }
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
    if (controlsVisible || errorMessage != null || status != "Playing") Box(
      modifier = Modifier.fillMaxSize().background(
        Brush.verticalGradient(
          0f to Color.Black.copy(alpha = .82f),
          .28f to Color.Transparent,
          .62f to Color.Transparent,
          1f to Color.Black.copy(alpha = .94f),
        ),
      ).padding(horizontal = 54.dp, vertical = 38.dp),
    ) {
      Row(modifier = Modifier.align(Alignment.TopStart), verticalAlignment = Alignment.CenterVertically) {
        Button(onClick = onClose) { Text(if (arabic) "رجوع  ›" else "‹  BACK") }
        Column(modifier = Modifier.padding(start = 22.dp)) {
          Text(item.title, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
          Text(item.description?.take(120) ?: "${item.kind.uppercase()} · +Nova", color = Muted, fontSize = 14.sp, maxLines = 1)
        }
        Spacer(Modifier.weight(1f))
        Text(status.uppercase(), color = GoldBright, fontSize = 13.sp, fontWeight = FontWeight.Bold)
      }

      if (status == "Buffering" || status == "Preparing") {
        Column(modifier = Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
          CircularProgressIndicator(color = Gold, modifier = Modifier.width(54.dp).height(54.dp))
          Text(status.uppercase(), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 16.dp))
        }
      }

      Column(modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth()) {
        errorMessage?.let {
          Text(it, color = Color(0xFFFFB4B4), fontSize = 15.sp, maxLines = 2, modifier = Modifier.padding(bottom = 16.dp))
        }
        Box(modifier = Modifier.fillMaxWidth().height(5.dp).background(Color.White.copy(alpha = .28f), RoundedCornerShape(4.dp))) {
          Box(
            modifier = Modifier.fillMaxWidth(if (duration > 0) (position.toFloat() / duration).coerceIn(0f, 1f) else 0f)
              .height(5.dp).background(Gold, RoundedCornerShape(4.dp)),
          )
        }
        Row(modifier = Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
          Text("${formatPlaybackTime(position)}  /  ${formatPlaybackTime(duration)}", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium)
          Spacer(Modifier.weight(1f))
          Text(if (arabic) (if (item.kind == "live") "مباشر" else "يعمل الآن") else if (item.kind == "live") "LIVE" else "NOW PLAYING", color = GoldBright, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 18.dp)) {
          PlayerAction("↶ 10") { engine.player.seekBack() }
          PlayerAction(if (arabic) (if (isPlaying) "Ⅱ  إيقاف مؤقت" else "▶  تشغيل") else if (isPlaying) "Ⅱ  PAUSE" else "▶  PLAY", primary = true) {
            if (engine.player.isPlaying) engine.player.pause() else engine.player.play()
          }
          PlayerAction("10 ↷") { engine.player.seekForward() }
          Spacer(Modifier.width(18.dp))
          PlayerAction(if (arabic) "الصوت" else "AUDIO") {
            val audioGroups = tracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO && it.isSupported }
            val options = audioGroups.flatMap { group ->
              (0 until group.length).filter(group::isTrackSupported).map { group to it }
            }
            if (options.isNotEmpty()) {
              val current = options.indexOfFirst { (group, index) -> group.isTrackSelected(index) }
              val (nextGroup, nextIndex) = options[(current + 1).mod(options.size)]
              engine.player.trackSelectionParameters = engine.player.trackSelectionParameters
                .buildUpon()
                .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                .setOverrideForType(TrackSelectionOverride(nextGroup.mediaTrackGroup, nextIndex))
                .build()
            }
          }
          PlayerAction(if (arabic) "الترجمة" else "SUBTITLES") {
            val selected = tracks.groups.any { group ->
              group.type == C.TRACK_TYPE_TEXT && (0 until group.length).any(group::isTrackSelected)
            }
            engine.player.trackSelectionParameters = engine.player.trackSelectionParameters
              .buildUpon()
              .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, selected)
              .build()
          }
          PlayerAction(if (favorite) "★" else "☆") { onToggleFavorite() }
          PlayerAction(when (resizeMode) {
            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "ZOOM"
            AspectRatioFrameLayout.RESIZE_MODE_FILL -> "FILL"
            else -> "FIT"
          }) {
            resizeMode = when (resizeMode) {
              AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
              AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_FILL
              else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
            }
            playerView?.resizeMode = resizeMode
          }
          if (errorMessage != null) {
            PlayerAction("RETRY", primary = true) { errorMessage = null; status = "Retrying"; engine.retry() }
          }
        }
      }
    }
  }
}

@Composable
private fun PlayerAction(
  label: String,
  primary: Boolean = false,
  modifier: Modifier = Modifier,
  onClick: () -> Unit,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(12.dp)
  Card(
    onClick = onClick,
    modifier = modifier.clip(shape).scale(if (focused) 1.06f else 1f)
      .onFocusChanged { focused = it.isFocused }
      .border(if (focused) 2.dp else 1.dp, if (focused) GoldBright else Border, shape),
  ) {
    Box(
      modifier = Modifier.background(
        if (primary || focused) Brush.horizontalGradient(listOf(GoldBright, Gold))
        else Brush.horizontalGradient(listOf(Color(0xFF17213D), Color(0xFF111A31))),
      ).padding(horizontal = 24.dp, vertical = 16.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        label,
        color = if (primary || focused) Navy else Color.White,
        fontSize = 14.sp,
        fontWeight = FontWeight.Bold,
      )
    }
  }
}

@Composable
private fun SettingsScreen(
  status: String,
  arabic: Boolean,
  reducedVisuals: Boolean,
  lowRamDevice: Boolean,
  onLanguageChange: () -> Unit,
  onReducedVisualsChange: (Boolean) -> Unit,
  onRefresh: () -> Unit,
  onDisconnect: () -> Unit,
) {
  Column(modifier = Modifier.fillMaxSize().padding(top = 34.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
    Text(if (arabic) "إعدادات التلفاز" else "TV settings", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black)
    LanguageToggle(arabic, onLanguageChange)
    TvPanel {
      Text(if (arabic) "الأغلفة والأداء" else "Artwork & performance", color = GoldBright, fontSize = 18.sp, fontWeight = FontWeight.Bold)
      Text(
        if (arabic) {
          if (lowRamDevice) "صنّف أندرويد هذا التلفاز كجهاز بذاكرة منخفضة. الوضع الخفيف مفعّل افتراضياً لحماية التصفح والتشغيل."
          else "تُحمّل الأغلفة بحجمها الظاهر فقط. يعطّل الوضع الخفيف الصور البعيدة على أجهزة التلفاز الضعيفة."
        } else if (lowRamDevice)
          "Android identifies this as a low-memory TV. Reduced visuals are enabled by default to protect browsing and playback."
        else "Covers are decoded at their on-screen size. Reduced visuals disables remote artwork for weaker TV hardware.",
        color = Muted,
        fontSize = 16.sp,
        modifier = Modifier.padding(top = 10.dp),
      )
      Button(
        onClick = { onReducedVisualsChange(!reducedVisuals) },
        modifier = Modifier.padding(top = 16.dp),
      ) {
        Text(if (arabic) (if (reducedVisuals) "تفعيل الأغلفة المحسّنة" else "تفعيل الوضع الخفيف") else if (reducedVisuals) "Enable optimized covers" else "Enable reduced visuals")
      }
    }
    TvPanel {
      Text(if (arabic) "التشغيل والاتصال" else "Playback & connection", color = GoldBright, fontSize = 18.sp, fontWeight = FontWeight.Bold)
      Text(status, color = Muted, fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp))
      Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.padding(top = 16.dp)) {
        Button(onClick = onRefresh) { Text(if (arabic) "تحديث المكتبة" else "Refresh library") }
        Button(onClick = onDisconnect) { Text(if (arabic) "تسجيل الخروج" else "Log out") }
      }
    }
    TvPanel {
      Text(if (arabic) "التنقل بالريموت" else "Remote navigation", color = GoldBright, fontSize = 18.sp, fontWeight = FontWeight.Bold)
      Text(if (arabic) "يمكن تحديد كل حزمة وعنوان وزر بواسطة ريموت التلفاز. استخدم زر الرجوع للعودة إلى القسم السابق." else "Every package, category, title, and player action is focusable with the TV remote. Use Back to return to the previous section.", color = Muted, fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp))
    }
  }
}

@Composable
private fun LanguageToggle(arabic: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(7.dp)
  Row(
    modifier = Modifier.width(92.dp).height(30.dp)
      .clip(shape)
      .onFocusChanged { focused = it.isFocused }
      .onPreviewKeyEvent { event ->
        if (event.type == KeyEventType.KeyDown && (event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_DPAD_CENTER || event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_ENTER || event.nativeKeyEvent.keyCode == android.view.KeyEvent.KEYCODE_NUMPAD_ENTER)) {
          onClick(); true
        } else false
      }
      .focusable()
      .background(Color.Transparent)
      .border(if (focused) 1.dp else 0.dp, if (focused) GoldBright.copy(alpha = .9f) else Color.Transparent, shape)
      .padding(horizontal = 2.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.weight(1f).fillMaxSize(), contentAlignment = Alignment.Center) {
      Text("عربي", color = if (arabic) GoldBright else Color.White.copy(alpha = .58f), fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
    Box(Modifier.width(1.dp).height(13.dp).background(Color.White.copy(alpha = .2f)))
    Box(Modifier.weight(1f).fillMaxSize(), contentAlignment = Alignment.Center) {
      Text("EN", color = if (!arabic) GoldBright else Color.White.copy(alpha = .58f), fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun TvPanel(content: @Composable ColumnScope.() -> Unit) {
  Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(NavyPanel).border(BorderStroke(1.dp, Color(0xFF27466B)), RoundedCornerShape(22.dp)).padding(24.dp), content = content)
}

@Composable
private fun IdentityChip(label: String, value: String, modifier: Modifier = Modifier) {
  Column(modifier = modifier.clip(RoundedCornerShape(14.dp)).background(Navy).padding(15.dp)) {
    Text(label, color = Muted, fontSize = 12.sp)
    Text(value, color = GoldBright, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, modifier = Modifier.padding(top = 5.dp))
  }
}

@Composable
private fun ModeButton(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
  Card(onClick = onClick, modifier = modifier.focusable()) {
    Text(label, color = if (selected) Navy else Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.background(if (selected) GoldBright else NavyCard).padding(horizontal = 16.dp, vertical = 12.dp))
  }
}

@Composable
private fun NavButton(label: String, selected: Boolean, onClick: () -> Unit) {
  Card(onClick = onClick, modifier = Modifier.focusable()) {
    Text(label, color = if (selected) Navy else Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.background(if (selected) GoldBright else NavyCard).padding(horizontal = 15.dp, vertical = 10.dp))
  }
}

@Composable
private fun RailButton(label: String, selected: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  Card(
    onClick = onClick,
    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).onFocusChanged { focused = it.isFocused },
  ) {
    Row(
      modifier = Modifier.fillMaxWidth().background(
        when {
          selected -> Gold
          focused -> NavyCard
          else -> NavyPanel
        },
      ).padding(horizontal = 16.dp, vertical = 13.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (selected) Box(Modifier.width(4.dp).height(24.dp).background(Navy, RoundedCornerShape(4.dp)))
      Text(
        label,
        color = if (selected) Navy else Color.White,
        fontSize = 17.sp,
        fontWeight = if (selected || focused) FontWeight.Bold else FontWeight.Normal,
        modifier = Modifier.padding(start = if (selected) 14.dp else 0.dp),
      )
    }
  }
}

@Composable
private fun LogoutRailButton(arabic: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(12.dp)
  Card(
    onClick = onClick,
    modifier = Modifier
      .fillMaxWidth()
      .height(54.dp)
      .padding(vertical = 4.dp)
      .onFocusChanged { focused = it.isFocused },
  ) {
    Box(
      modifier = Modifier
        .fillMaxSize()
        .background(if (focused) Gold else NavyPanel, shape)
        .border(2.dp, if (focused) GoldBright else Color(0xFF53617D), shape),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        text = if (arabic) "تسجيل الخروج" else "LOG OUT",
        color = if (focused) Navy else Color.White,
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        maxLines = 1,
      )
    }
  }
}

@Composable
private fun TvInput(label: String, value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier, password: Boolean = false) {
  Column(modifier = modifier) {
    Text(label, color = Muted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 6.dp))
    BasicTextField(
      value = value,
      onValueChange = onValueChange,
      singleLine = true,
      textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 17.sp),
      visualTransformation = if (password) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
      modifier = Modifier.fillMaxWidth().background(Navy, RoundedCornerShape(12.dp)).border(1.dp, Color(0xFF2A5082), RoundedCornerShape(12.dp)).padding(horizontal = 14.dp, vertical = 13.dp),
      decorationBox = { inner -> if (value.isEmpty()) Text("Enter $label", color = Color(0xFF526B87), fontSize = 16.sp); inner() },
    )
  }
}

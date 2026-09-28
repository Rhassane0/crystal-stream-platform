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
import com.mediaplayer.core.network.ProviderCredentialInactiveException
import com.mediaplayer.core.network.PlaylistProviderHttpException
import com.mediaplayer.core.network.ProviderTiming
import com.mediaplayer.core.network.cleartextFallback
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

private const val REDUCED_VISUALS_PREFERENCE = "reduced_visuals"

internal enum class TvScreen { CONNECT, HOME, SEARCH, LIVE, MOVIES, SERIES, FAVORITES, SETTINGS }

private fun logProviderTiming(timing: ProviderTiming) {
  Log.i("CrystalStreamTv", "Provider timing operation=${timing.operation} dns=${timing.dnsMillis}ms " +
    "connect=${timing.connectMillis}ms headers=${timing.headersMillis}ms parse=${timing.parseMillis}ms " +
    "total=${timing.totalMillis}ms bytes=${timing.bytesRead} items=${timing.itemCount} " +
    "notModified=${timing.notModified}")
}

private fun SupabaseSession.toStoredAuthSession() = StoredAuthSession(
  accessToken = accessToken,
  refreshToken = refreshToken,
  expiresAtEpochSeconds = Instant.now().epochSecond + expiresIn,
)

class TvActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val lowRam = (getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isLowRamDevice
    // Covers stay on everywhere (they are decoded at tile size); a low-RAM TV
    // only gets a smaller in-memory cache so it never competes with playback.
    coil3.SingletonImageLoader.setSafe { context ->
      coil3.ImageLoader.Builder(context)
        .memoryCache { coil3.memory.MemoryCache.Builder().maxSizePercent(context, if (lowRam) 0.08 else 0.2).build() }
        .build()
    }
    Log.i("CrystalStreamTv", "Startup lowRamDevice=$lowRam")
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
    mutableStateOf(prefs.getBoolean(REDUCED_VISUALS_PREFERENCE, false))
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
  val itemPrimeRequested = remember { mutableSetOf<String>() }
  val coverPrimeSlots = remember { Semaphore(2) }
  // Package covers discovered so far ("kind:id" -> logo url), kept across
  // launches so the package walls paint immediately next time.
  val coverPrefs = remember { context.getSharedPreferences("crystal-tv-covers", 0) }
  var savedCovers by remember {
    mutableStateOf(coverPrefs.all.mapNotNull { (key, value) -> (value as? String)?.let { key to it } }.toMap())
  }
  var pendingCategory by remember { mutableStateOf<CatalogCategory?>(null) }
  var searchQuery by remember { mutableStateOf("") }
  var searchResults by remember { mutableStateOf<List<CatalogItem>>(emptyList()) }
  var searching by remember { mutableStateOf(false) }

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

  /** True only when the provider itself says the credential is gone — the one case that signs out. */
  fun Throwable.isProviderExpired(): Boolean = when (this) {
    is ProviderCredentialInactiveException -> true
    is PlaylistProviderHttpException -> statusCode == 401 || statusCode == 403
    else -> false
  }
  var restoreAttempts by remember { mutableStateOf(0) }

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
    is PlaylistProviderHttpException -> if (error.statusCode in 520..530) local(
      "خادم مزوّد IPTV لا يستجيب من شبكتك الآن (HTTP ${error.statusCode}). المشكلة لدى المزوّد وليست في التطبيق: تأكد أن الرابط يبدأ بـ http:// كما أعطاك المزوّد، أو جرّب شبكة أخرى، أو تواصل مع مزوّدك.",
      "Your IPTV provider's server isn't answering from your network right now (HTTP ${error.statusCode}). This is on the provider's side, not the app: check the link starts with http:// as your provider gave it, try another network, or contact your provider.",
    ) else error.message?.take(160) ?: "The provider could not be loaded."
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
        val signedOut = it is ApiException && it.statusCode in setOf(401, 403)
        when {
          signedOut -> {
            authStore.clear()
            token = null
            snapshot = null
            screen = TvScreen.CONNECT
            status = local("انتهت جلسة حسابك. سجّل الدخول مرة أخرى.", "Your account session has ended. Sign in again.")
          }
          it is ApiException && it.statusCode == 409 ->
            status = "This subscription has reached its device limit. Remove a device and try again."
          screen == TvScreen.HOME ->
            status = local("لا يمكن الوصول إلى +Nova الآن؛ نعرض مكتبتك المحفوظة.", "+Nova can't be reached right now; showing your saved library.")
          else -> {
            status = friendlyError(it)
            // Nothing cached to show yet (first launch after boot with no
            // network, for instance): keep trying quietly instead of asking
            // the viewer to sign in again.
            if (it !is ApiException && authStore.load() != null && restoreAttempts < 6) {
              restoreAttempts++
              scope.launch { delay(10_000L * restoreAttempts); if (screen == TvScreen.CONNECT && !loading && authStore.load() != null) loadManaged() }
            }
          }
        }
      }
        .also { loading = false }
    }
  }

  /**
   * Connects a direct Xtream/M3U provider. With [restore] (a saved session at
   * startup) the viewer is kept "connected": the cached library opens at once,
   * a failed refresh only leaves a status line, and the session is dropped
   * solely when the provider reports the credential expired or disabled.
   */
  fun loadPreview(restore: Boolean = false, override: IptvPreviewRequest? = null) {
    val saved = if (restore) authStore.loadProvider() else null
    val request = override ?: saved ?: if (previewMode == "xtream") {
      IptvPreviewRequest("xtream", host = host.trim(), username = username.trim(), password = password)
    } else {
      IptvPreviewRequest("m3u", url = m3uUrl.trim())
    }
    if (saved == null && override == null && ((previewMode == "xtream" && (host.isBlank() || username.isBlank() || password.isBlank())) ||
      (previewMode == "m3u" && m3uUrl.isBlank()))
    ) {
      status = local("أكمل بيانات المزوّد أولاً.", "Complete the provider fields first.")
      return
    }
    scope.launch {
      loading = true
      status = local("جارٍ فحص المزوّد وتجهيز قائمة الحزم…", "Checking the provider and building its package index…")
      var showingCache = false
      var attempted: IptvPreviewRequest? = null
      runCatching {
        val optimizedRequest = optimizePersonalPlaylistRequest(request)
        attempted = optimizedRequest
        val catalog = withContext(Dispatchers.IO) {
          val diskScope = CatalogCache.scopeFor(optimizedRequest)
          val cacheReadStarted = SystemClock.elapsedRealtime()
          catalogDiskCache.home(diskScope)?.let { cached ->
            withContext(Dispatchers.Main) {
              snapshot = cached
              showingCache = true
              if (restore) {
                lastPreviewRequest = optimizedRequest
                screen = TvScreen.HOME
              }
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
        restoreAttempts = 0
        snapshot = catalog
        loadedCategoryKeys = emptySet()
        if (!restore) selectedCategory = null
        screen = TvScreen.HOME
        status = local("${catalog.categories.size} حزمة جاهزة. اختر حزمة لتحميل محتواها.", "${catalog.categories.size} packages ready. Choose one to load its channels.")
      }.onFailure { error ->
        // A pasted https:// link the provider only serves over http (phones
        // often add the "s" when copying): try once over http.
        val fallback = if (!restore && override == null) attempted?.let { cleartextFallback(it, error) } else null
        if (fallback != null) {
          loadPreview(override = fallback)
          return@onFailure
        }
        when {
          error.isProviderExpired() -> {
            authStore.clearProvider()
            lastPreviewRequest = null
            snapshot = null
            screen = TvScreen.CONNECT
            status = local("انتهى اشتراك هذه القائمة أو أُوقف. اتصل ببيانات جديدة.", "This playlist's subscription has expired or was disabled. Connect with new details.")
          }
          restore && showingCache ->
            status = local("لا يمكن الوصول إلى المزوّد الآن؛ نعرض مكتبتك المحفوظة.", "The provider can't be reached right now; showing your saved library.")
          restore -> {
            status = friendlyError(error)
            if (restoreAttempts < 6) {
              restoreAttempts++
              scope.launch { delay(10_000L * restoreAttempts); if (screen == TvScreen.CONNECT && !loading && authStore.loadProvider() != null) loadPreview(restore = true) }
            }
          }
          else -> status = friendlyError(error)
        }
      }
        .also { loading = false }
    }
  }

  /**
   * Finds one poster for a package tile. The disk cache is tried first (free);
   * otherwise the provider page is fetched once, written to the disk cache so
   * opening that package later is instant, and only a small slice is kept in
   * memory. Xtream returns the whole category whatever the limit, so asking
   * for 300 costs the same as asking for 1 — and gives us a real poster.
   *
   * Wall tiles only need the cover, which is persisted, so on later launches
   * they cost nothing. Home also needs a slice of items for its hero/rails
   * (`withItems`), which comes back from the disk cache on later launches.
   */
  fun primePackageCover(category: CatalogCategory, withItems: Boolean = false) {
    val request = lastPreviewRequest
    val accountToken = token
    if (request == null && accountToken == null) return
    val key = "${category.kind}:${category.id}"
    val needCover = !savedCovers.containsKey(key)
    val needItems = withItems && snapshot?.items?.none { it.kind == category.kind && it.categoryId == category.id } != false
    if (!needCover && !needItems) return
    if (needItems) { if (!itemPrimeRequested.add(key)) return } else if (!coverPrimeRequested.add(key)) return
    scope.launch {
      runCatching {
        coverPrimeSlots.withPermit {
          withContext(Dispatchers.IO) {
            if (request == null) {
              // +Nova account: the API pages the category; nothing to disk-cache here.
              api.getCatalog(accountToken!!, category.kind, 0, 60, category.id)
            } else {
              val diskScope = CatalogCache.scopeFor(request)
              catalogDiskCache.page(diskScope, category.kind, category.id, 0, 300)?.takeIf { it.items.isNotEmpty() }
                ?: personalIptv.loadCatalogPage(request, category.kind, category.id, 0, 300).also { page ->
                  if (page.items.isNotEmpty()) catalogDiskCache.putPage(diskScope, page)
                }
            }
          }
        }
      }.onSuccess { page ->
        // A few candidates, so one dead image URL doesn't leave the tile blank.
        val cover = page.items.asSequence().mapNotNull { it.logoUrl }.filter { it.isSafeArtworkUrl() }.distinct().take(3).joinToString("|")
        if (cover.isNotBlank()) {
          savedCovers = savedCovers + (key to cover)
          coverPrefs.edit().putString(key, cover).apply()
        }
        val slice = page.items.take(12)
        if (slice.isNotEmpty()) {
          val base = snapshot ?: return@onSuccess
          val merged = (base.items + slice).distinctBy { "${it.kind}:${it.id}" }
          snapshot = base.copy(items = merged, total = maxOf(base.total, merged.size))
        }
      }.onFailure { Log.w("CrystalStreamTv", "Package cover probe failed key=$key", it) }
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

  fun selectCategory(category: CatalogCategory?) {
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
  }

  LaunchedEffect(Unit) {
    // Debug builds accept a playlist on the launch intent so emulator QA can
    // skip the on-screen keyboard:
    //   adb shell am start -n com.example.mediaplayer.tv/.TvActivity --es debug_m3u_url "<url>"
    val debugM3u = if (BuildConfig.DEBUG) (context as? android.app.Activity)?.intent?.getStringExtra("debug_m3u_url") else null
    when {
      !debugM3u.isNullOrBlank() -> { previewMode = "m3u"; m3uUrl = debugM3u; loadPreview() }
      authStore.load() != null -> loadManaged()
      storedProvider != null -> loadPreview(restore = true)
    }
  }
  // Provider-wide search for the Search screen: debounced, one kind at a
  // time (some panels count parallel calls as extra connections), results
  // merged into the list as each kind answers. Loaded titles are matched
  // instantly inside the screen itself.
  LaunchedEffect(searchQuery, screen) {
    if (screen != TvScreen.SEARCH) return@LaunchedEffect
    val query = searchQuery.trim()
    searchResults = emptyList()
    if (query.length < 2) { searching = false; return@LaunchedEffect }
    delay(650)
    searching = true
    val found = mutableListOf<CatalogItem>()
    for (kind in listOf("live", "vod", "series")) {
      runCatching {
        withContext(Dispatchers.IO) {
          token?.let { api.getCatalog(it, kind, 0, 40, null, query).items }
            ?: lastPreviewRequest?.let { personalIptv.searchCatalog(it, kind, query, 0, 40).items }
            ?: emptyList()
        }
      }.onSuccess { page ->
        found += page
        searchResults = found.distinctBy { "${it.kind}:${it.id}" }
      }
    }
    searching = false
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
  Surface(modifier = Modifier.fillMaxSize().background(NovaTv.Ink)) {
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
      else -> TvShell(
        arabic = arabic,
        savedCovers = savedCovers,
        searchQuery = searchQuery,
        searchResults = searchResults,
        searching = searching,
        onSearchQueryChange = { searchQuery = it },
        onOpenCategory = { category ->
          // From Home / Search: jump to the section first, then open the package
          // through the same path the section uses (it loads the page).
          screen = when (category.kind) { "live" -> TvScreen.LIVE; "series" -> TvScreen.SERIES; else -> TvScreen.MOVIES }
          openedSeries = null
          pendingCategory = category
        },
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
        onSelectCategory = ::selectCategory,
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
        onPrimeHomeCategory = { primePackageCover(it, withItems = true) },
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
          itemPrimeRequested.clear()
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
    LaunchedEffect(pendingCategory, screen) {
      val category = pendingCategory ?: return@LaunchedEffect
      pendingCategory = null
      selectedCategory = null
      selectCategory(category)
    }
    val usingClassicLiveSplit = screen == TvScreen.LIVE && selectedCategory != null
    if (playing != null && !playerExpanded && screen != TvScreen.CONNECT && !usingClassicLiveSplit) {
      MiniPlayer(
        item = playing!!,
        engine = playerEngine,
        arabic = arabic,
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

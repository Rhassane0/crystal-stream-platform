package com.example.mediaplayer.tv

import android.os.Bundle
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.platform.LocalLayoutDirection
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
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.MobileSessionRequest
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
import android.util.Log
import com.mediaplayer.core.player.MediaPlayerEngine
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.time.LocalDateTime
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Navy = Color(0xFF0A1128)
private val NavyPanel = Color(0xFF121A35)
private val NavyCard = Color(0xFF1A2445)
private val Gold = Color(0xFFD4AF37)
private val GoldBright = Color(0xFFE3C76D)
private val Muted = Color(0xFFA0AABF)
private val Border = Color(0xFF232D4A)

private enum class TvScreen { CONNECT, HOME, LIVE, MOVIES, SERIES, FAVORITES, SETTINGS }

private fun logProviderTiming(timing: ProviderTiming) {
  Log.i("CrystalStreamTv", "Provider timing operation=${timing.operation} dns=${timing.dnsMillis}ms " +
    "connect=${timing.connectMillis}ms headers=${timing.headersMillis}ms parse=${timing.parseMillis}ms " +
    "total=${timing.totalMillis}ms bytes=${timing.bytesRead} items=${timing.itemCount} " +
    "notModified=${timing.notModified}")
}

private fun optimizeM3uRequest(request: IptvPreviewRequest): IptvPreviewRequest {
  if (request.type != "m3u") return request
  val normalized = request.url.orEmpty().trim()
    .removePrefix("<").removeSuffix(">")
    .replace("\\&", "&")
    .replace("\\_", "_")
  val normalizedRequest = request.copy(url = normalized)
  return runCatching {
    val uri = URI(normalized)
    if (!uri.path.orEmpty().endsWith("/get.php", ignoreCase = true)) return@runCatching normalizedRequest
    val parameters = uri.rawQuery.orEmpty().split('&').mapNotNull { pair ->
      val separator = pair.indexOf('=')
      if (separator < 1) return@mapNotNull null
      URLDecoder.decode(pair.substring(0, separator), StandardCharsets.UTF_8).lowercase(Locale.ROOT) to
        URLDecoder.decode(pair.substring(separator + 1), StandardCharsets.UTF_8)
    }.toMap()
    val username = parameters["username"]?.takeIf(String::isNotBlank) ?: return@runCatching request
    val password = parameters["password"]?.takeIf(String::isNotBlank) ?: return@runCatching request
    val scheme = uri.scheme?.lowercase(Locale.ROOT)?.takeIf { it == "http" || it == "https" }
      ?: return@runCatching request
    val hostname = uri.host?.takeIf(String::isNotBlank) ?: return@runCatching request
    val port = uri.port.takeIf { it >= 0 }?.let { ":$it" }.orEmpty()
    IptvPreviewRequest("xtream", host = "$scheme://$hostname$port", username = username, password = password)
  }.getOrDefault(normalizedRequest)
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
  var appLanguage by remember { mutableStateOf(prefs.getString("app_language", "ar").takeIf { it == "en" } ?: "ar") }
  val arabic = appLanguage == "ar"
  fun local(ar: String, en: String) = if (arabic) ar else en
  val installationId = remember {
    prefs.getString("installation_id", null) ?: UUID.randomUUID().toString().also {
      prefs.edit().putString("installation_id", it).apply()
    }
  }
  val playerEngine = remember { MediaPlayerEngine(context) }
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
  var openedSeries by remember { mutableStateOf<CatalogItem?>(null) }
  var seriesEpisodes by remember { mutableStateOf<List<CatalogEpisode>>(emptyList()) }
  var seriesLoading by remember { mutableStateOf(false) }
  var seriesStatus by remember { mutableStateOf("") }
  var selectedCategory by remember { mutableStateOf<String?>(null) }
  var loadingCategory by remember { mutableStateOf<String?>(null) }
  var favoriteIds by remember {
    mutableStateOf(prefs.getStringSet("favorite_ids", emptySet()).orEmpty().toSet())
  }

  DisposableEffect(playerEngine) { onDispose { playerEngine.close() } }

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
      status = "Signing in and loading your library…"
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
        catalogDiskCache.home(diskScope)?.let { cached ->
          snapshot = cached
          screen = TvScreen.HOME
          status = "Showing your saved library while checking for updates…"
        }
        var catalog: CatalogSnapshot? = null
        while (catalog == null) {
          try {
            catalog = withContext(Dispatchers.IO) { api.getCatalog(session.accessToken) }
          } catch (error: ApiException) {
            if (error.statusCode != 202) throw error
            status = "Preparing your catalog for the first time… It will appear automatically."
            delay(3_000)
          }
        }
        catalogDiskCache.replace(diskScope, catalog)
        snapshot = catalog
        screen = TvScreen.HOME
        status = "${catalog.total.coerceAtLeast(catalog.items.size)} titles ready."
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
      status = "Complete the provider fields first."
      return
    }
    scope.launch {
      loading = true
      status = "Checking the provider and building its package index…"
      runCatching {
        val optimizedRequest = optimizeM3uRequest(request)
        val catalog = withContext(Dispatchers.IO) {
          val diskScope = CatalogCache.scopeFor(optimizedRequest)
          val cacheReadStarted = SystemClock.elapsedRealtime()
          catalogDiskCache.home(diskScope)?.let { cached ->
            withContext(Dispatchers.Main) {
              snapshot = cached
              status = "Showing saved titles while checking for updates…"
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
        selectedCategory = null
        screen = TvScreen.HOME
        status = "${catalog.categories.size} packages ready. Choose one to load its channels."
      }.onFailure { status = friendlyError(it) }
        .also { loading = false }
    }
  }

  fun openSeries(item: CatalogItem) {
    if (!item.id.matches(Regex("^[0-9]+$"))) {
      status = "This provider returned an invalid series identifier."
      return
    }
    openedSeries = item
    seriesEpisodes = emptyList()
    seriesLoading = true
    seriesStatus = "Loading seasons and episodes…"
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
          "No playable episodes were returned for this series."
        } else {
          "${detail.episodes.size} episodes ready."
        }
      }.onFailure {
        seriesStatus = friendlyError(it)
      }.also {
        seriesLoading = false
      }
    }
  }

  LaunchedEffect(Unit) {
    if (authStore.load() != null) loadManaged()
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
          status = "Refreshing your secure +Nova session…"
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
    when {
      playing != null -> TvPlayerScreen(
        item = playing!!,
        engine = playerEngine,
        api = api,
        playerSessionToken = token,
        onClose = { playing = null },
      )
      openedSeries != null -> SeriesScreen(
        series = openedSeries!!,
        episodes = seriesEpisodes,
        loading = seriesLoading,
        status = seriesStatus,
        onPlay = { episode ->
          playing = CatalogItem(
            id = episode.seriesId,
            title = "S${episode.season} E${episode.episode} · ${episode.title}",
            kind = "series",
            streamUrl = episode.streamUrl,
            description = episode.description,
          )
        },
        onClose = { openedSeries = null; seriesEpisodes = emptyList() },
      )
      screen == TvScreen.CONNECT -> ConnectScreen(
        arabic = arabic,
        onLanguageChange = {
          appLanguage = if (appLanguage == "ar") "en" else "ar"
          prefs.edit().putString("app_language", appLanguage).apply()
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
          appLanguage = if (appLanguage == "ar") "en" else "ar"
          prefs.edit().putString("app_language", appLanguage).apply()
        },
        screen = screen,
        catalog = snapshot,
        selectedCategory = selectedCategory,
        status = status,
        loading = loading || loadingCategory != null,
        loadingCategory = loadingCategory,
        favoriteIds = favoriteIds,
        onNavigate = { screen = it; selectedCategory = null; openedSeries = null },
        onSelectCategory = { category ->
          selectedCategory = category?.id
          if (category != null && snapshot?.items.orEmpty().none { it.kind == category.kind && it.categoryId == category.id }) {
            scope.launch {
              loadingCategory = category.id
              status = "Loading ${category.name}…"
              runCatching {
                withContext(Dispatchers.IO) {
                  token?.let { api.getCatalog(it, category.kind, 0, 300, category.id) }
                    ?: lastPreviewRequest?.let {
                      catalogDiskCache.page(CatalogCache.scopeFor(it), category.kind, category.id, 0, 300)
                        ?.takeIf { cached -> cached.items.isNotEmpty() }
                        ?: personalIptv.loadCatalogPage(it, category.kind, category.id, 0, 300)
                    }
                    ?: error("No active provider")
                }
              }.onSuccess { page ->
                lastPreviewRequest?.let { catalogDiskCache.putPage(CatalogCache.scopeFor(it), page) }
                val base = snapshot ?: page
                val merged = (base.items + page.items).distinctBy { "${it.kind}:${it.id}" }
                snapshot = base.copy(items = merged, total = maxOf(base.total, merged.size))
                status = "${page.total.coerceAtLeast(page.items.size)} items in ${category.name}."
              }.onFailure { status = friendlyError(it) }
                .also { loadingCategory = null }
            }
          }
        },
        onPlay = { item -> if (item.kind == "series") openSeries(item) else playing = item },
        onToggleFavorite = { item ->
          favoriteIds = if (item.id in favoriteIds) favoriteIds - item.id else favoriteIds + item.id
          prefs.edit().putStringSet("favorite_ids", favoriteIds).apply()
        },
        onRefresh = {
          val request = lastPreviewRequest
          if (request != null) {
            scope.launch {
              loading = true
              status = "Refreshing the provider package index…"
              runCatching { snapshot = withContext(Dispatchers.IO) { personalIptv.loadCatalog(request) } }
                .onFailure { status = friendlyError(it) }
                .onSuccess { status = "${snapshot?.total ?: snapshot?.items?.size ?: 0} titles ready." }
                .also { loading = false }
            }
          } else loadManaged()
        },
        onDisconnect = {
          authStore.clear()
          authStore.clearProvider()
          accountEmail = ""
          accountPassword = ""
          snapshot = null
          token = null
          openedSeries = null
          screen = TvScreen.CONNECT
          status = "Sign in to your +Nova account."
        },
      )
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
        Text("+Nova", color = GoldBright, fontSize = 38.sp, fontWeight = FontWeight.Black)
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
          Button(onClick = { onPreviewModeChange("xtream") }) { Text(if (previewMode == "xtream") "✓  Xtream" else "Xtream") }
          Button(onClick = { onPreviewModeChange("m3u") }) { Text(if (previewMode == "m3u") "✓  M3U URL" else "M3U URL") }
        }
        if (previewMode == "xtream") {
          TvInput(if (arabic) "رابط الخادم" else "Server URL", host, onHostChange, Modifier.padding(top = 14.dp))
          TvInput(if (arabic) "اسم المستخدم" else "Username", username, onUsernameChange, Modifier.padding(top = 12.dp))
          TvInput(if (arabic) "كلمة المرور" else "Password", password, onPasswordChange, Modifier.padding(top = 12.dp), password = true)
        } else {
          TvInput(if (arabic) "رابط M3U مباشر" else "Direct M3U URL", m3uUrl, onM3uUrlChange, Modifier.padding(top = 14.dp))
        }
        Button(onClick = onLoadPreview, enabled = !loading, modifier = Modifier.padding(top = 14.dp)) {
          Text(if (previewMode == "xtream") (if (arabic) "اتصال Xtream" else "Connect Xtream") else (if (arabic) "تحميل قائمة M3U" else "Load M3U playlist"))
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
  onNavigate: (TvScreen) -> Unit,
  onSelectCategory: (CatalogCategory?) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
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
  BackHandler {
    if (selectedCategory != null) onSelectCategory(null) else onNavigate(TvScreen.CONNECT)
  }
  Row(
    modifier = Modifier.fillMaxSize().background(
      Brush.horizontalGradient(listOf(Navy, Color(0xFF0D1830), Navy)),
    ),
  ) {
    TvNavigationRail(screen, arabic, onNavigate)
    Column(modifier = Modifier.weight(1f).fillMaxSize().padding(horizontal = 40.dp, vertical = 28.dp)) {
      TvHeader(status)
      if (screen == TvScreen.SETTINGS) {
        SettingsScreen(status, arabic, onLanguageChange, onRefresh, onDisconnect)
        return@Column
      }
      val sectionTitle = when (screen) {
        TvScreen.HOME -> if (arabic) "اكتشف" else "DISCOVER"
        TvScreen.MOVIES -> if (arabic) "الأفلام" else "MOVIES"
        TvScreen.SERIES -> if (arabic) "المسلسلات" else "SERIES"
        TvScreen.FAVORITES -> if (arabic) "المفضلة" else "FAVORITES"
        else -> if (arabic) "البث المباشر" else "LIVE TV"
      }
      Row(
        verticalAlignment = Alignment.Bottom,
        modifier = Modifier.fillMaxWidth().padding(top = 28.dp, bottom = 18.dp),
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
              screen == TvScreen.FAVORITES -> "${items.size} saved titles"
              selectedCategory == null -> "Choose a package"
              else -> "${items.size} loaded · Back returns to packages"
            },
            color = Muted,
            fontSize = 15.sp,
            modifier = Modifier.padding(top = 5.dp),
          )
        }
        Spacer(Modifier.weight(1f))
        TvSearchField(searchQuery, { searchQuery = it })
        Spacer(Modifier.width(18.dp))
        if (loading) CircularProgressIndicator(color = Gold, modifier = Modifier.width(28.dp).height(28.dp))
      }
      when {
        catalog == null -> TvPanel {
          Text("No catalog loaded yet. Sign in again or preview a provider.", color = Muted, fontSize = 18.sp)
        }
        screen == TvScreen.HOME -> HomeDiscoveryRails(catalog, favoriteIds, onPlay, onToggleFavorite)
        screen == TvScreen.FAVORITES -> if (items.isEmpty()) {
          TvPanel { Text("No favorites yet. On a title, press the remote Menu button to save it here.", color = Muted, fontSize = 18.sp) }
        } else ItemGrid(items, favoriteIds, onPlay, onToggleFavorite)
        selectedCategory == null -> PackageGrid(categories, onSelectCategory)
        loadingCategory != null && items.isEmpty() -> LoadingPackage()
        items.isEmpty() -> TvPanel { Text("This package did not return any playable items.", color = Muted, fontSize = 18.sp) }
        else -> ItemGrid(items, favoriteIds, onPlay, onToggleFavorite)
      }
    }
  }
}

@Composable
private fun TvNavigationRail(screen: TvScreen, arabic: Boolean, onNavigate: (TvScreen) -> Unit) {
  Column(
    modifier = Modifier.width(272.dp).fillMaxSize().background(NavyPanel.copy(alpha = .92f)).padding(horizontal = 28.dp, vertical = 34.dp),
  ) {
    Text("+NOVA", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black)
    Text("TV", color = Gold, fontSize = 18.sp, fontWeight = FontWeight.Bold)
    Spacer(Modifier.height(82.dp))
    RailButton(if (arabic) "الرئيسية" else "HOME", screen == TvScreen.HOME) { onNavigate(TvScreen.HOME) }
    RailButton(if (arabic) "مباشر" else "LIVE TV", screen == TvScreen.LIVE) { onNavigate(TvScreen.LIVE) }
    RailButton(if (arabic) "الأفلام" else "MOVIES", screen == TvScreen.MOVIES) { onNavigate(TvScreen.MOVIES) }
    RailButton(if (arabic) "المسلسلات" else "SERIES", screen == TvScreen.SERIES) { onNavigate(TvScreen.SERIES) }
    RailButton(if (arabic) "★  المفضلة" else "★  FAVORITES", screen == TvScreen.FAVORITES) { onNavigate(TvScreen.FAVORITES) }
    RailButton(if (arabic) "الإعدادات" else "SETTINGS", screen == TvScreen.SETTINGS) { onNavigate(TvScreen.SETTINGS) }
    Spacer(Modifier.weight(1f))
    Text("TEXT-ONLY MODE", color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
    Text("Fast browsing · no covers", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
  }
}

@Composable
private fun TvHeader(status: String) {
  var now by remember { mutableStateOf(LocalDateTime.now()) }
  LaunchedEffect(Unit) {
    while (true) {
      now = LocalDateTime.now()
      delay(30_000)
    }
  }
  Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Text("LIBRARY", color = Muted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    Text("  •  ${status.take(76)}", color = Muted, fontSize = 13.sp, maxLines = 1)
    Spacer(Modifier.weight(1f))
    Column(horizontalAlignment = Alignment.End) {
      Text(now.format(DateTimeFormatter.ofPattern("h:mm a")), color = Color.White, fontSize = 18.sp)
      Text("ANDROID TV", color = Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun TvSearchField(value: String, onValueChange: (String) -> Unit) {
  var focused by remember { mutableStateOf(false) }
  BasicTextField(
    value = value,
    onValueChange = onValueChange,
    singleLine = true,
    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Medium),
    modifier = Modifier
      .width(360.dp)
      .height(52.dp)
      .onFocusChanged { focused = it.isFocused }
      .background(NavyPanel, RoundedCornerShape(12.dp))
      .border(if (focused) 2.dp else 1.dp, if (focused) Gold else Border, RoundedCornerShape(12.dp))
      .padding(horizontal = 18.dp, vertical = 14.dp),
    decorationBox = { inner ->
      Row(verticalAlignment = Alignment.CenterVertically) {
        Text("⌕", color = if (focused) Gold else Muted, fontSize = 22.sp)
        Spacer(Modifier.width(10.dp))
        Box {
          if (value.isEmpty()) Text("Search packages or titles", color = Muted, fontSize = 15.sp)
          inner()
        }
      }
    },
  )
}

@Composable
private fun PackageGrid(categories: List<CatalogCategory>, onSelect: (CatalogCategory) -> Unit) {
  if (categories.isEmpty()) {
    TvPanel { Text("No packages were returned for this section.", color = Muted, fontSize = 18.sp) }
    return
  }
  LazyVerticalGrid(
    columns = GridCells.Fixed(4),
    modifier = Modifier.fillMaxSize(),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp),
  ) {
    gridItems(categories, key = { it.id }) { category ->
      PackageCard(category, categories.indexOf(category) + 1, onSelect)
    }
  }
}

@Composable
private fun PackageCard(category: CatalogCategory, index: Int, onSelect: (CatalogCategory) -> Unit) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(10.dp)
  Card(
    onClick = { onSelect(category) },
    modifier = Modifier
      .height(132.dp)
      .scale(if (focused) 1.035f else 1f)
      .onFocusChanged { focused = it.isFocused }
      .then(if (focused) Modifier.border(3.dp, Gold, shape) else Modifier.border(1.dp, Border, shape)),
  ) {
    Box(
      modifier = Modifier.fillMaxSize().background(if (focused) Color(0xFF263251) else NavyCard).padding(16.dp),
      contentAlignment = Alignment.CenterStart,
    ) {
      Column {
        Text(index.toString().padStart(2, '0'), color = Gold, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(category.name, color = Color.White, fontSize = 19.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
        category.itemCount?.takeIf { it > 0 }?.let {
          Text("$it ITEMS  ›", color = if (focused) GoldBright else Muted, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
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
private fun ItemGrid(
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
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
      TvItemCard(it, it.id in favoriteIds, onPlay, onToggleFavorite)
    }
  }
}

@Composable
private fun HomeDiscoveryRails(
  catalog: CatalogSnapshot,
  favoriteIds: Set<String>,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  val rails = listOf(
    "RECOMMENDED FOR YOU" to catalog.rails?.recommended.orEmpty(),
    "TRENDING" to catalog.rails?.trending.orEmpty(),
    "MOST WATCHED LIVE" to catalog.rails?.popularLive.orEmpty(),
    "RECENTLY ADDED" to catalog.rails?.latest.orEmpty(),
  ).filter { it.second.isNotEmpty() }
  if (rails.isEmpty()) {
    TvPanel { Text("Discovery rows will appear as the catalog and viewing activity build up.", color = Muted, fontSize = 18.sp) }
    return
  }
  LazyColumn(verticalArrangement = Arrangement.spacedBy(24.dp), modifier = Modifier.fillMaxSize()) {
    items(rails, key = { it.first }) { (title, values) ->
      Column {
        Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
          values.take(5).forEach { item ->
            TvItemCard(item, item.id in favoriteIds, onPlay, onToggleFavorite, Modifier.width(210.dp))
          }
        }
      }
    }
  }
}

@Composable
private fun TvItemCard(
  item: CatalogItem,
  favorite: Boolean,
  onPlay: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
) {
  val canOpen = item.kind == "series" || !item.streamUrl.isNullOrBlank()
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(10.dp)
  Card(
    onClick = { if (canOpen) onPlay(item) },
    modifier = modifier.height(138.dp).scale(if (focused) 1.035f else 1f).onFocusChanged { focused = it.isFocused }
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
      item.logoUrl?.takeIf { it.startsWith("https://") || it.startsWith("http://") }?.let { artwork ->
        AsyncImage(model = artwork, contentDescription = item.title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
      }
      Box(modifier = Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .12f), Color.Black.copy(alpha = .88f)))))
      Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
        Row(modifier = Modifier.fillMaxWidth()) {
          Text(item.kind.uppercase(), color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
          Spacer(Modifier.weight(1f))
          if (favorite) Text("★", color = GoldBright, fontSize = 17.sp)
        }
        Text(item.title, color = Color.White, fontSize = 18.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(
          if (focused) "MENU  ${if (favorite) "REMOVE ★" else "SAVE ☆"}   ·   OK TO WATCH" else if (item.kind == "series") "VIEW EPISODES" else if (canOpen) "WATCH NOW" else "UNAVAILABLE",
          color = if (focused) GoldBright else Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1,
        )
      }
    }
  }
}

@Composable
private fun SeriesScreen(
  series: CatalogItem,
  episodes: List<CatalogEpisode>,
  loading: Boolean,
  status: String,
  onPlay: (CatalogEpisode) -> Unit,
  onClose: () -> Unit,
) {
  BackHandler(onBack = onClose)
  Column(modifier = Modifier.fillMaxSize().background(Navy).padding(horizontal = 54.dp, vertical = 30.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
      Button(onClick = onClose) { Text("Back to series") }
      Column {
        Text(series.title, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black, maxLines = 1)
        Text(status, color = Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
      }
    }
    if (loading) {
      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.padding(top = 34.dp),
      ) {
        CircularProgressIndicator(modifier = Modifier.width(26.dp).height(26.dp), color = GoldBright)
        Text("Loading episode guide…", color = Muted, fontSize = 18.sp)
      }
    } else if (episodes.isEmpty()) {
      TvPanel { Text(status, color = Muted, fontSize = 18.sp) }
    } else {
      LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 26.dp)) {
        items(episodes.chunked(5), key = { row -> row.joinToString(":") { it.id } }) { row ->
          Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            row.forEach { episode -> EpisodeCard(episode, onPlay) }
          }
        }
      }
    }
  }
}

@Composable
private fun EpisodeCard(episode: CatalogEpisode, onPlay: (CatalogEpisode) -> Unit) {
  Card(onClick = { onPlay(episode) }, modifier = Modifier.width(210.dp).height(126.dp)) {
    Column(modifier = Modifier.fillMaxSize().background(NavyCard).padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
      Text("SEASON ${episode.season} · EPISODE ${episode.episode}", color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
      Text(episode.title, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 2)
      Text("▶  Play episode", color = GoldBright, fontSize = 13.sp)
    }
  }
}

@Composable
private fun TvPlayerScreen(
  item: CatalogItem,
  engine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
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
        status = "Playback unavailable"
        errorMessage = when (error.errorCode) {
          PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
          PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
          PlaybackException.ERROR_CODE_DECODING_FAILED ->
            "This TV cannot decode the stream profile. Try a lower-quality channel."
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
    onDispose { engine.player.removeListener(listener) }
  }

  LaunchedEffect(item.id) {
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
        Button(onClick = onClose) { Text("‹  BACK") }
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
          Text(if (item.kind == "live") "LIVE" else "NOW PLAYING", color = GoldBright, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 18.dp)) {
          PlayerAction("↶ 10") { engine.player.seekBack() }
          PlayerAction(if (isPlaying) "Ⅱ  PAUSE" else "▶  PLAY", primary = true) {
            if (engine.player.isPlaying) engine.player.pause() else engine.player.play()
          }
          PlayerAction("10 ↷") { engine.player.seekForward() }
          Spacer(Modifier.width(18.dp))
          PlayerAction("AUDIO") {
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
          PlayerAction("SUBTITLES") {
            val selected = tracks.groups.any { group ->
              group.type == C.TRACK_TYPE_TEXT && (0 until group.length).any(group::isTrackSelected)
            }
            engine.player.trackSelectionParameters = engine.player.trackSelectionParameters
              .buildUpon()
              .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, selected)
              .build()
          }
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
private fun PlayerAction(label: String, primary: Boolean = false, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  Card(onClick = onClick, modifier = Modifier.onFocusChanged { focused = it.isFocused }) {
    Text(
      label,
      color = if (primary || focused) Navy else Color.White,
      fontSize = 14.sp,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.background(if (primary || focused) Gold else NavyPanel.copy(alpha = .92f), RoundedCornerShape(10.dp))
        .border(1.dp, if (focused) Color.White else Border, RoundedCornerShape(10.dp))
        .padding(horizontal = 22.dp, vertical = 15.dp),
    )
  }
}

@Composable
private fun SettingsScreen(status: String, arabic: Boolean, onLanguageChange: () -> Unit, onRefresh: () -> Unit, onDisconnect: () -> Unit) {
  Column(modifier = Modifier.fillMaxSize().padding(top = 34.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
    Text(if (arabic) "إعدادات التلفاز" else "TV settings", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black)
    Button(onClick = onLanguageChange) { Text(if (arabic) "Switch to English" else "التبديل إلى العربية") }
    TvPanel {
      Text("Playback & connection", color = GoldBright, fontSize = 18.sp, fontWeight = FontWeight.Bold)
      Text(status, color = Muted, fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp))
      Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.padding(top = 16.dp)) {
        Button(onClick = onRefresh) { Text("Refresh library") }
        Button(onClick = onDisconnect) { Text("Change provider") }
      }
    }
    TvPanel {
      Text("Remote navigation", color = GoldBright, fontSize = 18.sp, fontWeight = FontWeight.Bold)
      Text("Every package, category, title, and player action is focusable with the TV remote. Use Back to return to the previous section.", color = Muted, fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp))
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
    modifier = Modifier.fillMaxWidth().padding(vertical = 7.dp).onFocusChanged { focused = it.isFocused },
  ) {
    Row(
      modifier = Modifier.fillMaxWidth().background(
        when {
          selected -> Gold
          focused -> NavyCard
          else -> NavyPanel
        },
      ).padding(horizontal = 18.dp, vertical = 17.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (selected) Box(Modifier.width(4.dp).height(24.dp).background(Navy, RoundedCornerShape(4.dp)))
      Text(
        label,
        color = if (selected) Navy else Color.White,
        fontSize = 19.sp,
        fontWeight = if (selected || focused) FontWeight.Bold else FontWeight.Normal,
        modifier = Modifier.padding(start = if (selected) 14.dp else 0.dp),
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

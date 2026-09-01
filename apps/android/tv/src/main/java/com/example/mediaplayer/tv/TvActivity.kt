package com.example.mediaplayer.tv

import android.os.Bundle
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
import androidx.compose.foundation.lazy.LazyRow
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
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
import androidx.tv.material3.Button
import androidx.tv.material3.Card
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.DeviceSessionRequest
import com.mediaplayer.core.model.IptvPreviewRequest
import com.mediaplayer.core.network.ApiException
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.player.MediaPlayerEngine
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Navy = Color(0xFF07111F)
private val NavyPanel = Color(0xFF10233B)
private val NavyCard = Color(0xFF142D49)
private val Gold = Color(0xFFC5A059)
private val GoldBright = Color(0xFFE8C97A)
private val Muted = Color(0xFF8BA3BF)

private enum class TvScreen { CONNECT, HOME, LIVE, MOVIES, SERIES, SETTINGS }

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
  val prefs = remember { context.getSharedPreferences("crystal-tv-identity", 0) }
  val installationId = remember {
    prefs.getString("installation_id", null) ?: UUID.randomUUID().toString().also {
      prefs.edit().putString("installation_id", it).apply()
    }
  }
  val playerEngine = remember { MediaPlayerEngine(context) }
  var screen by remember { mutableStateOf(TvScreen.CONNECT) }
  var snapshot by remember { mutableStateOf<CatalogSnapshot?>(null) }
  var token by remember { mutableStateOf<String?>(null) }
  var virtualMac by remember { mutableStateOf(prefs.getString("virtual_mac", "") ?: "") }
  var deviceKey by remember { mutableStateOf(prefs.getString("device_key", "") ?: "") }
  var loading by remember { mutableStateOf(false) }
  var status by remember { mutableStateOf("Connect this TV or preview a provider playlist.") }
  var previewMode by remember { mutableStateOf("xtream") }
  var host by remember { mutableStateOf("") }
  var username by remember { mutableStateOf("") }
  var password by remember { mutableStateOf("") }
  var m3uUrl by remember { mutableStateOf("") }
  var lastPreviewRequest by remember { mutableStateOf<IptvPreviewRequest?>(null) }
  var playing by remember { mutableStateOf<CatalogItem?>(null) }
  var openedSeries by remember { mutableStateOf<CatalogItem?>(null) }
  var seriesEpisodes by remember { mutableStateOf<List<CatalogEpisode>>(emptyList()) }
  var seriesLoading by remember { mutableStateOf(false) }
  var seriesStatus by remember { mutableStateOf("") }
  var selectedCategory by remember { mutableStateOf<String?>(null) }

  DisposableEffect(playerEngine) { onDispose { playerEngine.close() } }

  fun friendlyError(error: Throwable): String = when (error) {
    is ApiException -> "Server request failed (${error.statusCode}). Check the API or activation."
    else -> error.message?.take(160) ?: "The provider could not be loaded."
  }

  fun loadManaged() {
    if (virtualMac.isBlank() || deviceKey.isBlank()) {
      status = "Waiting for this TV to receive its device identity."
      return
    }
    scope.launch {
      loading = true
      status = "Verifying activation and loading your library…"
      runCatching {
        val session = withContext(Dispatchers.IO) {
          api.issueDeviceSession(DeviceSessionRequest(virtualMac, deviceKey))
        }
        val catalog = withContext(Dispatchers.IO) { api.getCatalog(session.accessToken) }
        token = session.accessToken
        snapshot = catalog
        screen = TvScreen.HOME
        status = "${catalog.total.coerceAtLeast(catalog.items.size)} titles ready."
      }.onFailure { status = friendlyError(it) }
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
        val catalog = withContext(Dispatchers.IO) { api.previewIptv(request) }
        lastPreviewRequest = request
        snapshot = catalog
        screen = TvScreen.HOME
        status = "${catalog.total.coerceAtLeast(catalog.items.size)} titles ready."
      }.onFailure { status = friendlyError(it) }
        .also { loading = false }
    }
  }

  fun bootstrap() {
    if (virtualMac.isNotBlank() && deviceKey.isNotBlank()) return
    scope.launch {
      runCatching {
        val result = withContext(Dispatchers.IO) {
          api.bootstrapDevice(
            DeviceBootstrapRequest(
              installationId = installationId,
              platform = "android_tv",
              name = "Crystal Stream TV",
              appVersion = "1.0",
              osVersion = android.os.Build.VERSION.RELEASE,
            ),
          )
        }
        virtualMac = result.virtualMac
        deviceKey = result.deviceKey
        prefs.edit().putString("virtual_mac", result.virtualMac).putString("device_key", result.deviceKey).apply()
        status = "Device ready. Activate this MAC and key on the website, then refresh."
      }.onFailure { status = "Offline identity mode: activate this TV when the API is available." }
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
            ?: lastPreviewRequest?.let { api.getDebugSeriesDetail(item.id, it) }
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

  LaunchedEffect(Unit) { bootstrap() }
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
          snapshot = null
          openedSeries = null
          playing = null
          screen = TvScreen.CONNECT
          status = "This TV session expired or was replaced. Refresh activation to reconnect."
          break
        }
        nextDelayMillis = 10_000L
      } catch (_: java.io.IOException) {
        nextDelayMillis = 10_000L
      }
    }
  }

  Surface(modifier = Modifier.fillMaxSize().background(Navy)) {
    when {
      playing != null -> TvPlayerScreen(
        item = playing!!,
        engine = playerEngine,
        onClose = { playing = null },
      )
      openedSeries != null -> SeriesScreen(
        series = openedSeries!!,
        episodes = seriesEpisodes,
        loading = seriesLoading,
        status = seriesStatus,
        onPlay = { episode ->
          playing = CatalogItem(
            id = episode.id,
            title = "S${episode.season} E${episode.episode} · ${episode.title}",
            kind = "episode",
            streamUrl = episode.streamUrl,
            description = episode.description,
          )
        },
        onClose = { openedSeries = null; seriesEpisodes = emptyList() },
      )
      screen == TvScreen.CONNECT -> ConnectScreen(
        virtualMac = virtualMac,
        deviceKey = deviceKey,
        previewMode = previewMode,
        host = host,
        username = username,
        password = password,
        m3uUrl = m3uUrl,
        loading = loading,
        status = status,
        onModeChange = { previewMode = it },
        onHostChange = { host = it },
        onUsernameChange = { username = it },
        onPasswordChange = { password = it },
        onM3uChange = { m3uUrl = it },
        onPreview = ::loadPreview,
        onRefresh = ::loadManaged,
      )
      else -> LibraryScreen(
        screen = screen,
        catalog = snapshot,
        selectedCategory = selectedCategory,
        status = status,
        loading = loading,
        onNavigate = { screen = it; selectedCategory = null; openedSeries = null },
        onSelectCategory = { selectedCategory = it },
        onPlay = { item -> if (item.kind == "series") openSeries(item) else playing = item },
        onRefresh = {
          val request = lastPreviewRequest
          if (request != null) {
            scope.launch {
              loading = true
              status = "Refreshing the provider package index…"
              runCatching { snapshot = withContext(Dispatchers.IO) { api.previewIptv(request) } }
                .onFailure { status = friendlyError(it) }
                .onSuccess { status = "${snapshot?.total ?: snapshot?.items?.size ?: 0} titles ready." }
                .also { loading = false }
            }
          } else loadManaged()
        },
        onDisconnect = { snapshot = null; token = null; openedSeries = null; screen = TvScreen.CONNECT },
      )
    }
  }
}

@Composable
private fun ConnectScreen(
  virtualMac: String,
  deviceKey: String,
  previewMode: String,
  host: String,
  username: String,
  password: String,
  m3uUrl: String,
  loading: Boolean,
  status: String,
  onModeChange: (String) -> Unit,
  onHostChange: (String) -> Unit,
  onUsernameChange: (String) -> Unit,
  onPasswordChange: (String) -> Unit,
  onM3uChange: (String) -> Unit,
  onPreview: () -> Unit,
  onRefresh: () -> Unit,
) {
  val listState = rememberLazyListState()
  val refreshFocusRequester = remember { FocusRequester() }
  val xtreamFocusRequester = remember { FocusRequester() }
  val m3uFocusRequester = remember { FocusRequester() }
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
        Text("CRYSTAL", color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.Black)
        Text("STREAM", color = GoldBright, fontSize = 38.sp, fontWeight = FontWeight.Black)
        Spacer(Modifier.weight(1f))
        Text("ANDROID TV", color = Muted, fontSize = 16.sp, fontWeight = FontWeight.Bold)
      }
      Text("Your library, tuned for the big screen", color = Muted, fontSize = 20.sp, modifier = Modifier.padding(top = 8.dp))
    }
    item {
      TvPanel {
        Text("ACTIVATE THIS TV", color = GoldBright, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Text("Use these details in the Crystal Stream website device activation page.", color = Muted, fontSize = 17.sp, modifier = Modifier.padding(top = 8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.padding(top = 18.dp)) {
          IdentityChip("Virtual MAC", virtualMac.ifBlank { "Generating…" }, Modifier.weight(1f))
          IdentityChip("Device key", deviceKey.ifBlank { "Generating…" }, Modifier.weight(1f))
        }
        Text(status, color = if (status.contains("failed", true) || status.contains("offline", true)) Color(0xFFFFA7A7) else Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 14.dp))
        Button(onClick = onRefresh, modifier = Modifier.padding(top = 14.dp).focusRequester(refreshFocusRequester).focusProperties { down = xtreamFocusRequester }) { Text("Refresh activated library") }
      }
    }
    item {
      TvPanel {
        Text("TEST A PROVIDER", color = GoldBright, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 15.dp)) {
          ModeButton("Xtream login", previewMode == "xtream", Modifier.focusRequester(xtreamFocusRequester)) { onModeChange("xtream") }
          ModeButton("M3U URL", previewMode == "m3u", Modifier.focusRequester(m3uFocusRequester)) { onModeChange("m3u") }
        }
        if (previewMode == "xtream") {
          TvInput("Server host", host, onHostChange, Modifier.padding(top = 14.dp))
          Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 12.dp)) {
            TvInput("Username", username, onUsernameChange, Modifier.weight(1f))
            TvInput("Password", password, onPasswordChange, Modifier.weight(1f), password = true)
          }
        } else {
          TvInput("Direct M3U URL", m3uUrl, onM3uChange, Modifier.padding(top = 14.dp))
        }
        Button(onClick = onPreview, enabled = !loading, modifier = Modifier.padding(top = 16.dp)) {
          if (loading) CircularProgressIndicator(modifier = Modifier.width(20.dp).height(20.dp), color = Navy) else Text("Preview playlist")
        }
      }
    }
  }
}

@Composable
private fun LibraryScreen(
  screen: TvScreen,
  catalog: CatalogSnapshot?,
  selectedCategory: String?,
  status: String,
  loading: Boolean,
  onNavigate: (TvScreen) -> Unit,
  onSelectCategory: (String?) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onRefresh: () -> Unit,
  onDisconnect: () -> Unit,
) {
  val currentKind = when (screen) {
    TvScreen.LIVE -> "live"
    TvScreen.MOVIES -> "vod"
    TvScreen.SERIES -> "series"
    else -> null
  }
  val categories = catalog?.categories.orEmpty().filter { currentKind == null || it.kind == currentKind }
  val items = catalog?.items.orEmpty().filter { currentKind == null || it.kind == currentKind }
    .filter { selectedCategory == null || it.categoryId == selectedCategory }
  BackHandler { if (screen == TvScreen.HOME) onNavigate(TvScreen.CONNECT) else onNavigate(TvScreen.HOME) }
  Column(modifier = Modifier.fillMaxSize().background(Navy).padding(horizontal = 54.dp, vertical = 30.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
      Text("CRYSTAL", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black)
      Text("STREAM", color = GoldBright, fontSize = 30.sp, fontWeight = FontWeight.Black)
      Spacer(Modifier.weight(1f))
      NavButton("Home", screen == TvScreen.HOME) { onNavigate(TvScreen.HOME) }
      NavButton("Live", screen == TvScreen.LIVE) { onNavigate(TvScreen.LIVE) }
      NavButton("Movies", screen == TvScreen.MOVIES) { onNavigate(TvScreen.MOVIES) }
      NavButton("Series", screen == TvScreen.SERIES) { onNavigate(TvScreen.SERIES) }
      NavButton("Settings", screen == TvScreen.SETTINGS) { onNavigate(TvScreen.SETTINGS) }
    }
    if (screen == TvScreen.SETTINGS) {
      SettingsScreen(status, onRefresh, onDisconnect)
      return@Column
    }
    Text(if (screen == TvScreen.HOME) "Your IPTV universe" else screen.name.lowercase().replaceFirstChar { it.uppercase() }, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(top = 30.dp))
    Text(status, color = Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 5.dp))
    if (catalog == null) {
      TvPanel { Text("No catalog loaded yet. Refresh the activated library or preview a provider.", color = Muted, fontSize = 18.sp) }
      return@Column
    }
    if (screen != TvScreen.HOME && categories.isNotEmpty()) {
      Text("Packages", color = GoldBright, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 22.dp))
      LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 10.dp)) {
        item { ModeButton("All (${items.size})", selectedCategory == null) { onSelectCategory(null) } }
        items(categories.take(80), key = { it.id }) { category ->
          ModeButton("${category.name} (${category.itemCount ?: 0})", selectedCategory == category.id) { onSelectCategory(category.id) }
        }
      }
    }
    if (screen == TvScreen.HOME) {
      HomeRows(catalog, onNavigate, onPlay)
    } else {
      ItemGrid(items, onPlay)
    }
  }
}

@Composable
private fun HomeRows(catalog: CatalogSnapshot, onNavigate: (TvScreen) -> Unit, onPlay: (CatalogItem) -> Unit) {
  val sections = listOf("live" to "Live TV", "vod" to "Movies", "series" to "Series")
  LazyColumn(verticalArrangement = Arrangement.spacedBy(20.dp), modifier = Modifier.padding(top = 24.dp)) {
    items(sections) { (kind, title) ->
      val items = catalog.items.filter { it.kind == kind }.take(12)
      if (items.isNotEmpty()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Text(title, color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
          Spacer(Modifier.width(18.dp))
          Button(onClick = { onNavigate(if (kind == "live") TvScreen.LIVE else if (kind == "vod") TvScreen.MOVIES else TvScreen.SERIES) }) { Text("View all") }
        }
        LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.padding(top = 10.dp)) {
          items(items, key = { it.id }) { TvItemCard(it, onPlay) }
        }
      }
    }
  }
}

@Composable
private fun ItemGrid(items: List<CatalogItem>, onPlay: (CatalogItem) -> Unit) {
  LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 22.dp)) {
    items(items.chunked(5)) { row ->
      Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { row.forEach { TvItemCard(it, onPlay) } }
    }
  }
}

@Composable
private fun TvItemCard(item: CatalogItem, onPlay: (CatalogItem) -> Unit) {
  val canOpen = item.kind == "series" || !item.streamUrl.isNullOrBlank()
  Card(onClick = { if (canOpen) onPlay(item) }, modifier = Modifier.width(210.dp).height(126.dp)) {
    Column(modifier = Modifier.fillMaxSize().background(NavyCard).padding(16.dp), verticalArrangement = Arrangement.SpaceBetween) {
      Text(item.kind.uppercase(), color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
      Text(item.title, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 2)
      Text(if (item.kind == "series") "View episodes" else if (canOpen) "▶  Watch now" else "Unavailable", color = GoldBright, fontSize = 13.sp)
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
private fun TvPlayerScreen(item: CatalogItem, engine: MediaPlayerEngine, onClose: () -> Unit) {
  BackHandler(onBack = onClose)
  var playerView by remember { mutableStateOf<PlayerView?>(null) }
  var resizeMode by remember(item.id) { mutableStateOf(AspectRatioFrameLayout.RESIZE_MODE_FIT) }
  var status by remember(item.id) { mutableStateOf("Preparing") }
  var isPlaying by remember(item.id) { mutableStateOf(false) }
  var playbackStarted by remember(item.id) { mutableStateOf(false) }
  var controlsVisible by remember(item.id) { mutableStateOf(true) }
  var errorMessage by remember(item.id) { mutableStateOf<String?>(null) }
  var tracks by remember(item.id) { mutableStateOf(Tracks.EMPTY) }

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
        if (playingNow) playbackStarted = true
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

  LaunchedEffect(item.id) { item.streamUrl?.let { engine.play(it, item.title) } }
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
          useController = true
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
      modifier = Modifier
        .align(Alignment.TopStart)
        .padding(30.dp)
        .fillMaxWidth(.72f)
        .background(Navy.copy(alpha = .94f), RoundedCornerShape(18.dp))
        .border(BorderStroke(1.dp, Gold.copy(alpha = .55f)), RoundedCornerShape(18.dp)),
    ) {
      Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(item.title, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold, maxLines = 1)
        Text(
          item.description?.take(150) ?: "${item.kind.uppercase()}  •  Crystal Stream",
          color = Muted,
          fontSize = 14.sp,
          maxLines = 2,
        )
        Text(status.uppercase(), color = GoldBright, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        errorMessage?.let { Text(it, color = Color(0xFFFFA0A0), fontSize = 14.sp, maxLines = 2) }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
          Button(onClick = onClose) { Text("Back") }
          Button(onClick = {
            if (engine.player.isPlaying) engine.player.pause() else engine.player.play()
          }) { Text(if (isPlaying) "Pause" else "Play") }
          Button(onClick = {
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
          }) { Text("Audio") }
          Button(onClick = {
            val selected = tracks.groups.any { group ->
              group.type == C.TRACK_TYPE_TEXT && (0 until group.length).any(group::isTrackSelected)
            }
            engine.player.trackSelectionParameters = engine.player.trackSelectionParameters
              .buildUpon()
              .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, selected)
              .build()
          }) { Text("${if (tracks.groups.any { it.type == C.TRACK_TYPE_TEXT }) "CC" else "No"} subs") }
          Button(onClick = {
            resizeMode = when (resizeMode) {
              AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
              AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_FILL
              else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
            }
            playerView?.resizeMode = resizeMode
          }) {
            Text(when (resizeMode) {
              AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Zoom"
              AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Fill"
              else -> "Fit"
            })
          }
          if (errorMessage != null) {
            Button(onClick = { errorMessage = null; status = "Retrying"; engine.retry() }) { Text("Retry") }
          }
        }
      }
    }
  }
}

@Composable
private fun SettingsScreen(status: String, onRefresh: () -> Unit, onDisconnect: () -> Unit) {
  Column(modifier = Modifier.fillMaxSize().padding(top = 34.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
    Text("TV settings", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black)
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

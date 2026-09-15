package com.example.mediaplayer.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.ViewingProgress
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.player.DecoderRecovery
import com.mediaplayer.core.player.MediaPlayerEngine
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/* =========================================================================
   Live / Movies / Series: a package wall, then the package's content.
   ========================================================================= */

@Composable
internal fun BrowseScreen(
  screen: TvScreen,
  catalog: CatalogSnapshot,
  coverMap: Map<String, String>,
  selectedCategory: String?,
  loadingCategory: String?,
  favoriteIds: Set<String>,
  recentCategoryKeys: List<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onSelectCategory: (CatalogCategory?) -> Unit,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit,
) {
  val kind = when (screen) { TvScreen.LIVE -> "live"; TvScreen.MOVIES -> "vod"; else -> "series" }
  val categories = remember(catalog.categories, kind) { catalog.categories.filter { it.kind == kind } }
  val selected = remember(categories, selectedCategory) { categories.firstOrNull { it.id == selectedCategory } }
  val items = remember(catalog.items, kind, selectedCategory) {
    if (selectedCategory == null) emptyList() else catalog.items.filter { it.kind == kind && it.categoryId == selectedCategory }
  }
  val recent = remember(recentCategoryKeys, categories) {
    recentCategoryKeys.mapNotNull { key -> categories.firstOrNull { "${it.kind}:${it.id}" == key } }
  }
  val title = when (screen) {
    TvScreen.LIVE -> if (arabic) "البث المباشر" else "Live TV"
    TvScreen.MOVIES -> if (arabic) "الأفلام" else "Movies"
    else -> if (arabic) "المسلسلات" else "Series"
  }

  if (selected == null) {
    PackageWall(title, categories, recent, coverMap, artworkEnabled, arabic, onSelectCategory, onPrimePackageCover)
    return
  }
  BackHandler { onSelectCategory(null) }
  PackageContent(
    category = selected,
    items = items,
    loading = loadingCategory == selected.id,
    favoriteIds = favoriteIds,
    artworkEnabled = artworkEnabled,
    arabic = arabic,
    onBack = { onSelectCategory(null) },
    onOpen = onOpen,
    onToggleFavorite = onToggleFavorite,
  )
}

@Composable
private fun PackageWall(
  title: String,
  categories: List<CatalogCategory>,
  recent: List<CatalogCategory>,
  covers: Map<String, String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onSelect: (CatalogCategory?) -> Unit,
  onPrime: (CatalogCategory) -> Unit,
) {
  val firstTile = remember { FocusRequester() }
  LaunchedEffect(title, categories.firstOrNull()?.id) {
    delay(120)
    runCatching { firstTile.requestFocus() }
  }
  // Every tile that scrolls into view gets its cover fetched (bounded by the
  // shared two-slot semaphore; already-known covers are skipped upstream).
  val gridState = rememberLazyGridState()
  LaunchedEffect(gridState, categories) {
    snapshotFlow { gridState.layoutInfo.visibleItemsInfo.map { it.key } }
      .collect { keys ->
        categories.forEach { category ->
          if ("pkg:${category.id}" in keys && covers["${category.kind}:${category.id}"] == null) onPrime(category)
        }
      }
  }
  Column(Modifier.fillMaxSize()) {
    ScreenHeader(
      title = title,
      subtitle = if (arabic) "${categories.size} حزمة · اختر حزمة لعرض محتواها" else "${categories.size} packages · pick one to browse",
    )
    if (categories.isEmpty()) {
      EmptyNote(if (arabic) "لم يُرجع المزوّد أي حزم لهذا القسم." else "The provider returned no packages for this section.", Modifier.padding(start = NovaTv.ContentStart, end = 40.dp))
      return
    }
    LazyVerticalGrid(
      columns = GridCells.Fixed(4),
      state = gridState,
      modifier = Modifier.fillMaxSize(),
      contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, top = 6.dp, bottom = 40.dp),
      horizontalArrangement = Arrangement.spacedBy(14.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      if (recent.isNotEmpty()) {
        item(span = { GridItemSpan(maxLineSpan) }, key = "recent-head") {
          SectionTitle(if (arabic) "فُتحت مؤخراً" else "Recently opened", accent = true)
        }
        item(span = { GridItemSpan(maxLineSpan) }, key = "recent-row") {
          LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
            items(recent.take(8), key = { "recent:${it.id}" }) { category ->
              PackageTile(category, covers["${category.kind}:${category.id}"], artworkEnabled, arabic, { onSelect(it) }, onFocus = onPrime)
            }
          }
        }
        item(span = { GridItemSpan(maxLineSpan) }, key = "all-head") {
          SectionTitle(if (arabic) "كل الحزم" else "All packages", count = categories.size, accent = true, modifier = Modifier.padding(top = 8.dp))
        }
      }
      itemsIndexed(categories, key = { _, it -> "pkg:${it.id}" }) { index, category ->
        PackageTile(
          category, covers["${category.kind}:${category.id}"], artworkEnabled, arabic, { onSelect(it) },
          modifier = Modifier.fillMaxWidth().then(if (index == 0) Modifier.focusRequester(firstTile) else Modifier),
          width = 200.dp, height = 104.dp, onFocus = onPrime,
        )
      }
    }
  }
}

@Composable
private fun PackageContent(
  category: CatalogCategory,
  items: List<CatalogItem>,
  loading: Boolean,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onBack: () -> Unit,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  val firstCard = remember { FocusRequester() }
  LaunchedEffect(category.id, items.firstOrNull()?.id) {
    if (items.isNotEmpty()) { delay(150); runCatching { firstCard.requestFocus() } }
  }
  Column(Modifier.fillMaxSize()) {
    ScreenHeader(
      title = packageDisplayName(category.name),
      subtitle = when {
        loading && items.isEmpty() -> if (arabic) "جارٍ التحميل…" else "Loading…"
        else -> if (arabic) "${items.size} عنصر · اضغط مطوّلاً لحفظه في قائمتي" else "${items.size} titles · long-press to save to My list"
      },
      onBack = onBack,
      arabic = arabic,
      loading = loading,
    )
    when {
      loading && items.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NovaTv.Gold) }
      items.isEmpty() -> EmptyNote(if (arabic) "لم تُرجع هذه الحزمة عناصر قابلة للتشغيل." else "This package returned no playable titles.", Modifier.padding(start = NovaTv.ContentStart, end = 40.dp))
      category.kind == "live" -> LazyVerticalGrid(
        columns = GridCells.Fixed(4),
        contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, top = 6.dp, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier.fillMaxSize(),
      ) {
        itemsIndexed(items, key = { _, it -> "ch:${it.id}" }) { index, item ->
          ChannelTile(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, modifier = Modifier.fillMaxWidth().then(if (index == 0) Modifier.focusRequester(firstCard) else Modifier), width = 200.dp, height = 112.dp)
        }
      }
      else -> LazyVerticalGrid(
        columns = GridCells.Fixed(6),
        contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, top = 6.dp, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize(),
      ) {
        itemsIndexed(items, key = { _, it -> "it:${it.kind}:${it.id}" }) { index, item ->
          PosterCard(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, modifier = Modifier.fillMaxWidth().then(if (index == 0) Modifier.focusRequester(firstCard) else Modifier), width = 124.dp, height = 178.dp)
        }
      }
    }
  }
}

/** Title block used on every non-home screen. */
@Composable
internal fun ScreenHeader(
  title: String,
  subtitle: String? = null,
  onBack: (() -> Unit)? = null,
  arabic: Boolean = false,
  loading: Boolean = false,
  trailing: (@Composable () -> Unit)? = null,
) {
  Row(
    Modifier.fillMaxWidth().padding(start = NovaTv.ContentStart, end = 40.dp, top = 26.dp, bottom = 16.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(14.dp),
  ) {
    if (onBack != null) {
      NovaIconButton(Icons.Filled.ArrowBack, if (arabic) "رجوع" else "Back", onBack, size = 40.dp)
    }
    Column(Modifier.weight(1f)) {
      Text(title, color = NovaTv.Paper, fontSize = 28.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (subtitle != null) Text(subtitle, color = NovaTv.Mist, fontSize = 13.sp, modifier = Modifier.padding(top = 2.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    if (loading) CircularProgressIndicator(color = NovaTv.Gold, modifier = Modifier.size(22.dp))
    trailing?.invoke()
  }
}

/* =========================================================================
   Live split view: channel list + preview. The playback wiring is the same as
   before; only the composition changed.
   ========================================================================= */

@Composable
internal fun LiveSplitScreen(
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
    Row(Modifier.fillMaxSize().background(NovaTv.Ink)) {
      Column(
        Modifier.weight(.36f).fillMaxHeight()
          .background(Brush.horizontalGradient(listOf(NovaTv.Ink2, NovaTv.Ink)))
          .padding(start = 40.dp, end = 16.dp, top = 22.dp, bottom = 16.dp),
      ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          NovaIconButton(Icons.Filled.ArrowBack, if (arabic) "الحزم" else "Packages", onBack, size = 36.dp)
          Column(Modifier.weight(1f)) {
            Text(packageDisplayName(packageName), color = NovaTv.Paper, fontSize = 17.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
              if (loading) (if (arabic) "جارٍ تحميل القنوات…" else "Loading channels…") else (if (arabic) "${channels.size} قناة" else "${channels.size} channels"),
              color = if (loading) NovaTv.Gold else NovaTv.Mist, fontSize = 11.sp, fontWeight = FontWeight.Bold,
            )
          }
        }
        Spacer(Modifier.height(12.dp))
        if (channels.isEmpty()) {
          EmptyNote(if (arabic) "لا توجد قنوات قابلة للتشغيل في هذه الحزمة بعد." else "This package has no playable channels yet.")
        } else {
          val firstFocus = remember(packageName) { FocusRequester() }
          LaunchedEffect(packageName, channels.firstOrNull()?.id) {
            delay(180)
            runCatching { firstFocus.requestFocus() }
          }
          LazyColumn(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxSize()) {
            itemsIndexed(channels, key = { _, item -> "live:${item.id}" }) { index, item ->
              ChannelRow(
                index = index + 1,
                item = item,
                selected = selectedItem?.id == item.id,
                favorite = item.id in favoriteIds,
                artworkEnabled = artworkEnabled,
                arabic = arabic,
                onSelect = onPreview,
                onToggleFavorite = onToggleFavorite,
                modifier = (if (index == 0) Modifier.focusRequester(firstFocus) else Modifier).focusProperties { right = fullScreenFocus },
              )
            }
          }
        }
      }
      LivePreview(
        arabic = arabic,
        item = selectedItem,
        favorite = selectedItem?.id in favoriteIds,
        engine = engine,
        api = api,
        playerSessionToken = playerSessionToken,
        artworkEnabled = artworkEnabled,
        fullScreenFocus = fullScreenFocus,
        onExpand = { selectedItem?.let(onExpand) },
        onToggleFavorite = { selectedItem?.let(onToggleFavorite) },
        onStop = onStop,
        modifier = Modifier.weight(.64f).fillMaxHeight(),
      )
    }
  }
}

@Composable
private fun LivePreview(
  arabic: Boolean,
  item: CatalogItem?,
  favorite: Boolean,
  engine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  artworkEnabled: Boolean,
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
        when (val recovery = engine.recoverFromDecoderError(error)) {
          is DecoderRecovery.SwitchedDecoder -> { playbackState = if (arabic) "جارٍ تبديل المشفّر…" else "Switching decoder…"; return }
          is DecoderRecovery.AudioDisabled -> { playbackState = if (arabic) "بدون صوت (${codecLabel(recovery.mimeType)})" else "No sound (${codecLabel(recovery.mimeType)})"; return }
          null -> Unit
        }
        playbackState = if (arabic) "التشغيل غير متاح" else "Playback unavailable"
        errorMessage = when (error.errorCode) {
          PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
          PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
          PlaybackException.ERROR_CODE_DECODING_FAILED -> if (arabic) "لا يستطيع هذا التلفاز فك ترميز هذه القناة. جرّب قناة أخرى أو نسخة بجودة أقل." else "This TV cannot decode this channel profile. Try another channel or a lower-quality version."
          PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS -> if (arabic) "رفض المزوّد هذه القناة أو أنها غير متاحة حالياً." else "The provider rejected this channel or it is offline."
          else -> if (arabic) "تعذّر بدء القناة (${error.errorCodeName})." else "The channel could not start (${error.errorCodeName})."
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

  Column(modifier.padding(start = 18.dp, end = 32.dp, top = 22.dp, bottom = 18.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
      if (item != null) {
        Box(Modifier.width(56.dp).height(36.dp).clip(RoundedCornerShape(8.dp)).background(NovaTv.Panel), contentAlignment = Alignment.Center) {
          Artwork(item.logoUrl, artworkEnabled, 56, 36, ContentScale.Fit, Modifier.fillMaxSize().padding(4.dp))
        }
      }
      Column(Modifier.weight(1f)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          LiveDot()
          Eyebrow(if (arabic) "البث المباشر" else "LIVE TV", color = NovaTv.Live)
        }
        Text(
          item?.title ?: if (arabic) "اختر قناة من القائمة" else "Choose a channel from the list",
          color = NovaTv.Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
      }
      Text(
        playbackState.uppercase(Locale.ROOT),
        color = if (errorMessage == null) NovaTv.Gold else Color(0xFFFFA3A3),
        fontSize = 10.sp,
        fontWeight = FontWeight.Black,
        modifier = Modifier.background(Color.White.copy(alpha = .08f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 4.dp),
      )
    }
    Box(
      Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color.Black)
        .border(1.dp, if (item != null) NovaTv.Gold.copy(alpha = .55f) else NovaTv.Line, RoundedCornerShape(16.dp)),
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
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = NovaTv.Mist2, modifier = Modifier.size(44.dp))
          Text(if (arabic) "اضغط موافق على قناة لبدء المعاينة" else "Press OK on a channel to start the preview", color = NovaTv.Mist, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp))
        }
      }
      errorMessage?.let {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .78f)), contentAlignment = Alignment.Center) {
          Text(it, color = NovaTv.Paper, fontSize = 15.sp, lineHeight = 21.sp, modifier = Modifier.padding(40.dp))
        }
      }
    }
    Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      Text(
        if (arabic) "↑↓ تصفح  ·  موافق للمعاينة  ·  → ملء الشاشة" else "↑↓ BROWSE  ·  OK PREVIEW  ·  → FULL SCREEN",
        color = NovaTv.Mist2, fontSize = 10.sp, fontWeight = FontWeight.Bold,
      )
      Spacer(Modifier.weight(1f))
      if (item != null) {
        NovaButton(if (isPlaying) (if (arabic) "إيقاف مؤقت" else "Pause") else (if (arabic) "تشغيل" else "Play"), compact = true, icon = Icons.Filled.PlayArrow, onClick = { if (engine.player.isPlaying) engine.player.pause() else engine.player.play() })
        NovaButton(if (arabic) "ملء الشاشة" else "Full screen", compact = true, primary = true, onClick = onExpand, modifier = Modifier.focusRequester(fullScreenFocus))
        NovaIconButton(Icons.Filled.Star, if (arabic) "قائمتي" else "My list", onToggleFavorite, active = favorite, size = 36.dp)
        NovaIconButton(Icons.Filled.Close, if (arabic) "إيقاف" else "Stop", onStop, size = 36.dp)
      }
    }
  }
}

/* =========================================================================
   My list
   ========================================================================= */

@Composable
internal fun FavoritesScreen(
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  val firstCard = remember { FocusRequester() }
  // With nothing saved, the note takes focus so the sidebar folds away from the header.
  LaunchedEffect(items.firstOrNull()?.id) { delay(150); runCatching { firstCard.requestFocus() } }
  Column(Modifier.fillMaxSize()) {
    ScreenHeader(
      title = if (arabic) "قائمتي" else "My list",
      subtitle = if (arabic) "${items.size} عنصر محفوظ · اضغط مطوّلاً على أي عنصر لإزالته" else "${items.size} saved · long-press any title to remove it",
    )
    if (items.isEmpty()) {
      EmptyNote(if (arabic) "لا شيء هنا بعد. اضغط مطوّلاً على أي عنوان (أو زر القائمة) لحفظه." else "Nothing here yet. Long-press any title (or press Menu) to save it.", Modifier.padding(start = NovaTv.ContentStart, end = 40.dp).focusRequester(firstCard).focusable())
      return
    }
    LazyVerticalGrid(
      columns = GridCells.Fixed(6),
      contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, top = 6.dp, bottom = 40.dp),
      horizontalArrangement = Arrangement.spacedBy(14.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp),
      modifier = Modifier.fillMaxSize(),
    ) {
      itemsIndexed(items, key = { _, it -> "fav:${it.kind}:${it.id}" }) { index, item ->
        PosterCard(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, modifier = Modifier.fillMaxWidth().then(if (index == 0) Modifier.focusRequester(firstCard) else Modifier), width = 124.dp, height = 178.dp)
      }
    }
  }
}

/* =========================================================================
   Search: instant matches over what is loaded (titles + package names), and
   the provider's full-catalog results as they arrive.
   ========================================================================= */

@Composable
internal fun SearchScreen(
  catalog: CatalogSnapshot?,
  coverMap: Map<String, String>,
  query: String,
  providerResults: List<CatalogItem>,
  searching: Boolean,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onQueryChange: (String) -> Unit,
  onOpen: (CatalogItem) -> Unit,
  onOpenCategory: (CatalogCategory) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit = {},
) {
  val fieldFocus = remember { FocusRequester() }
  LaunchedEffect(Unit) { delay(150); runCatching { fieldFocus.requestFocus() } }
  // The text cursor owns LEFT/RIGHT while there is text, and an empty result
  // area gives DOWN nowhere to go — so hand focus to the sidebar ourselves
  // instead of trapping the remote in the field.
  val focusManager = LocalFocusManager.current
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val sidebarKey = if (rtl) Key.DirectionRight else Key.DirectionLeft
  val sidebarDirection = if (rtl) FocusDirection.Right else FocusDirection.Left
  val fieldKeys = Modifier.onPreviewKeyEvent { event ->
    if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
    when (event.key) {
      sidebarKey -> query.isBlank() && focusManager.moveFocus(sidebarDirection)
      Key.DirectionDown -> focusManager.moveFocus(FocusDirection.Down) || focusManager.moveFocus(sidebarDirection)
      else -> false
    }
  }
  val needle = query.trim().lowercase(Locale.ROOT)
  val packages = remember(catalog?.categories, needle) {
    if (needle.length < 2) emptyList() else catalog?.categories.orEmpty().filter { packageDisplayName(it.name).lowercase(Locale.ROOT).contains(needle) || it.name.lowercase(Locale.ROOT).contains(needle) }.take(12)
  }
  val local = remember(catalog?.items, needle) {
    if (needle.length < 2) emptyList() else catalog?.items.orEmpty().filter { it.title.lowercase(Locale.ROOT).contains(needle) }
  }
  val results = remember(local, providerResults) { (local + providerResults).distinctBy { "${it.kind}:${it.id}" }.take(120) }

  Column(Modifier.fillMaxSize()) {
    Row(
      Modifier.fillMaxWidth().padding(start = NovaTv.ContentStart, end = 40.dp, top = 26.dp, bottom = 14.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      Icon(Icons.Filled.Search, contentDescription = null, tint = NovaTv.Gold, modifier = Modifier.size(26.dp))
      NovaInput(
        label = "",
        value = query,
        onValueChange = onQueryChange,
        placeholder = if (arabic) "ابحث عن قناة أو فيلم أو مسلسل أو حزمة…" else "Search channels, movies, series or packages…",
        modifier = Modifier.weight(1f).focusRequester(fieldFocus).then(fieldKeys),
      )
      if (searching) CircularProgressIndicator(color = NovaTv.Gold, modifier = Modifier.size(22.dp))
    }
    when {
      needle.length < 2 -> EmptyNote(if (arabic) "اكتب حرفين على الأقل. تظهر النتائج المحلية فوراً ثم نتائج المزوّد الكاملة." else "Type at least two characters. Loaded titles appear instantly, then the provider's full results.", Modifier.padding(start = NovaTv.ContentStart, end = 40.dp))
      results.isEmpty() && packages.isEmpty() && !searching -> EmptyNote(if (arabic) "لا توجد نتائج مطابقة لـ «$query»." else "No results for “$query”.", Modifier.padding(start = NovaTv.ContentStart, end = 40.dp))
      else -> LazyVerticalGrid(
        columns = GridCells.Fixed(6),
        contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize(),
      ) {
        if (packages.isNotEmpty()) {
          item(span = { GridItemSpan(maxLineSpan) }, key = "pk-head") { SectionTitle(if (arabic) "حزم" else "Packages", count = packages.size, accent = true) }
          item(span = { GridItemSpan(maxLineSpan) }, key = "pk-row") {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
              items(packages, key = { "spk:${it.kind}:${it.id}" }) { category ->
                // Search hits are only a handful, so prime their covers straight away.
                LaunchedEffect(category.kind, category.id) { onPrimePackageCover(category) }
                PackageTile(category, coverMap["${category.kind}:${category.id}"], artworkEnabled, arabic, onOpenCategory, width = 190.dp, height = 96.dp, onFocus = onPrimePackageCover)
              }
            }
          }
        }
        if (results.isNotEmpty()) {
          item(span = { GridItemSpan(maxLineSpan) }, key = "res-head") { SectionTitle(if (arabic) "العناوين" else "Titles", count = results.size, accent = true, modifier = Modifier.padding(top = 6.dp)) }
          gridItems(results, key = { "sr:${it.kind}:${it.id}" }) { item ->
            PosterCard(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, modifier = Modifier.fillMaxWidth(), width = 124.dp, height = 178.dp)
          }
        }
      }
    }
  }
}

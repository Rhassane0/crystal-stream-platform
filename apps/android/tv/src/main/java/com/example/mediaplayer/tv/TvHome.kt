package com.example.mediaplayer.tv

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.model.CatalogItem
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.onPreviewKeyEvent

/**
 * Home: a hero carousel (landscape slides, as on Tizen), then rails.
 * Managed accounts get the backend rails (trending / picks / latest); direct
 * playlists get rails derived from what is loaded (recent, my list, per kind,
 * recently opened packages).
 */
@Composable
internal fun HomeScreen(
  catalog: CatalogSnapshot,
  coverMap: Map<String, String>,
  favoriteIds: Set<String>,
  recentItems: List<CatalogItem>,
  recentCategories: List<CatalogCategory>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onOpenCategory: (CatalogCategory) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit,
  onPrimeHomeCategory: (CatalogCategory) -> Unit,
) {
  val trending = catalog.rails?.trending.orEmpty()
  val recommended = catalog.rails?.recommended.orEmpty()
  val latest = catalog.rails?.latest.orEmpty()
  val popularLive = catalog.rails?.popularLive.orEmpty()
  val all = catalog.items
  val movies = remember(all) { all.filter { it.kind == "vod" } }
  val series = remember(all) { all.filter { it.kind == "series" } }
  val live = remember(all) { all.filter { it.kind == "live" } }
  val myList = remember(all, favoriteIds) { all.filter { it.id in favoriteIds } }

  // Lazy Xtream catalogs arrive with categories only: prime a few covers so the
  // hero and the first rails have something to show (bounded, like before).
  LaunchedEffect(catalog.categories, artworkEnabled) {
    if (artworkEnabled && movies.isEmpty() && series.isEmpty()) {
      catalog.categories.asSequence().filter { it.kind == "vod" || it.kind == "series" }.take(6).forEach(onPrimeHomeCategory)
    }
  }

  val featuredCandidates = remember(recentItems, trending, recommended, latest, movies, series) {
    (recentItems + trending + recommended + latest + movies + series)
      .distinctBy { "${it.kind}:${it.id}" }
      .filter { (it.kind == "series" || !it.streamUrl.isNullOrBlank()) && it.logoUrl.isSafeArtworkUrl() }
  }
  // Carousel (as on Tizen): up to six titles with artwork slide sideways at
  // the top of Home, rotating every 7 s while the hero is on screen.
  val spotlight = remember(featuredCandidates) { featuredCandidates.take(6) }
  var heroIndex by remember(spotlight) { mutableIntStateOf(0) }
  val listState = rememberLazyListState()
  val heroVisible by remember { derivedStateOf { listState.firstVisibleItemIndex == 0 } }
  LaunchedEffect(spotlight, heroVisible) {
    if (!heroVisible || spotlight.size < 2) return@LaunchedEffect
    while (true) {
      delay(7000)
      heroIndex = (heroIndex + 1) % spotlight.size
    }
  }

  val rails = remember(recentItems, trending, recommended, latest, popularLive, myList, movies, series, live, arabic) {
    buildList {
      if (recentItems.isNotEmpty()) add(Rail("continue", if (arabic) "متابعة المشاهدة" else "Continue watching", recentItems))
      if (trending.isNotEmpty()) add(Rail("trending", if (arabic) "الأكثر رواجاً" else "Trending now", trending))
      if (recommended.isNotEmpty()) add(Rail("picks", if (arabic) "مختار لك" else "Top picks for you", recommended))
      if (latest.isNotEmpty()) add(Rail("latest", if (arabic) "جديد هذا الأسبوع" else "New this week", latest))
      if (myList.isNotEmpty()) add(Rail("mylist", if (arabic) "قائمتي" else "My list", myList))
      if (popularLive.isNotEmpty()) add(Rail("popular-live", if (arabic) "الأكثر مشاهدة مباشرة" else "Most watched live", popularLive))
      if (movies.isNotEmpty()) add(Rail("movies", if (arabic) "أفلام" else "Movies", movies))
      if (series.isNotEmpty()) add(Rail("series", if (arabic) "مسلسلات" else "Series", series))
      if (live.isNotEmpty()) add(Rail("live", if (arabic) "قنوات مباشرة" else "Live channels", live))
    }
  }

  val playFocus = remember { FocusRequester() }
  LaunchedEffect(spotlight.isEmpty()) {
    delay(200)
    runCatching { playFocus.requestFocus() }
  }

  Box(Modifier.fillMaxSize().background(NovaTv.Ink)) {
    LazyColumn(
      state = listState,
      modifier = Modifier.fillMaxSize(),
      verticalArrangement = Arrangement.spacedBy(22.dp),
      contentPadding = PaddingValues(bottom = 48.dp),
    ) {
      item(key = "hero") {
        // The TV list pivots focused children to ~30% of the screen, which
        // would push the hero card under the top edge: keep it at the top.
        val heroScope = rememberCoroutineScope()
        Box(Modifier.onFocusChanged { if (it.hasFocus) heroScope.launch { delay(16); listState.scrollToItem(0) } }) {
        HeroCarousel(
          slides = spotlight,
          index = heroIndex.coerceIn(0, (spotlight.size - 1).coerceAtLeast(0)),
          favoriteIds = favoriteIds,
          arabic = arabic,
          totalPackages = catalog.categories.size,
          artworkEnabled = artworkEnabled,
          playFocus = playFocus,
          onIndexChange = { heroIndex = it },
          onOpen = onOpen,
          onToggleFavorite = onToggleFavorite,
        )
        }
      }
      if (recentCategories.isNotEmpty()) {
        item(key = "recent-packages") {
          Column {
            SectionTitle(if (arabic) "الحزم المفتوحة مؤخراً" else "Recently opened packages", modifier = Modifier.padding(start = NovaTv.ContentStart, bottom = 10.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(start = NovaTv.ContentStart, end = 40.dp, top = 6.dp, bottom = 6.dp)) {
              items(recentCategories.take(10), key = { "pkg:${it.kind}:${it.id}" }) { category ->
                PackageTile(category, coverMap["${category.kind}:${category.id}"], artworkEnabled, arabic, onOpenCategory, onFocus = { onPrimePackageCover(it) })
              }
            }
          }
        }
      }
      items(rails, key = { it.key }) { rail ->
        ItemRail(rail.title, rail.items, favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite)
      }
      if (rails.isEmpty() && recentCategories.isEmpty()) {
        item(key = "empty") {
          EmptyNote(
            if (arabic) "افتح حزمة من البث المباشر أو الأفلام أو المسلسلات لتظهر عناوينها هنا." else "Open a package from Live TV, Movies or Series and its titles will appear here.",
            modifier = Modifier.padding(start = NovaTv.ContentStart, end = 40.dp),
          )
        }
      }
    }
  }
}

internal data class Rail(val key: String, val title: String, val items: List<CatalogItem>)

private val SlideWidth = 700.dp
private val SlideHeight = 296.dp
private val SlideGap = 18.dp
private val SlideTop = 22.dp
private val PosterWidth = 240.dp

/**
 * Hero carousel, as on Tizen: landscape slides at the top of Home, the active
 * one at the content start and the next peeking in, scaled back. The track
 * moves with one offset animation; the title, details and buttons sit over the
 * active slide and stay put, so focus is never lost while slides change.
 * Towards the peeking slide on "My list" moves to the next title.
 */
@Composable
private fun HeroCarousel(
  slides: List<CatalogItem>,
  index: Int,
  favoriteIds: Set<String>,
  arabic: Boolean,
  totalPackages: Int,
  artworkEnabled: Boolean,
  playFocus: FocusRequester,
  onIndexChange: (Int) -> Unit,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
  val shift by animateDpAsState(
    -((SlideWidth + SlideGap) * index),
    tween(700, easing = FastOutSlowInEasing),
    label = "hero-track",
  )
  Box(Modifier.fillMaxWidth().height(SlideTop + SlideHeight + 30.dp)) {
    Row(
      Modifier
        .padding(start = NovaTv.ContentStart, top = SlideTop)
        .wrapContentWidth(Alignment.Start, unbounded = true)
        .offset(x = shift),
      horizontalArrangement = Arrangement.spacedBy(SlideGap),
    ) {
      if (slides.isEmpty()) {
        BrandSlide()
      } else {
        slides.forEachIndexed { i, item -> HeroSlide(item, active = i == index, artworkEnabled = artworkEnabled) }
      }
    }
    Column(
      Modifier
        .padding(start = NovaTv.ContentStart + 34.dp, top = SlideTop)
        .width(SlideWidth - PosterWidth - 40.dp)
        .height(SlideHeight)
        .padding(bottom = 26.dp),
      verticalArrangement = Arrangement.Bottom,
    ) {
      val item = slides.getOrNull(index)
      if (item == null) {
        Eyebrow("+NOVA")
        Text(if (arabic) "مكتبتك" else "Your library", color = NovaTv.Paper, fontSize = 36.sp, fontWeight = FontWeight.Black)
        Text(
          if (arabic) "$totalPackages حزمة جاهزة. افتح حزمة لبدء المشاهدة." else "$totalPackages packages ready. Open one to start watching.",
          color = NovaTv.Mist, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp),
        )
        return@Column
      }
      Crossfade(targetState = item, animationSpec = tween(420), label = "hero-copy") { shown ->
        Column {
          val quality = remember(shown.title) { qualityTag(shown.title) }
          Eyebrow("+NOVA  ·  ${kindLabel(shown.kind, arabic)}")
          Text(
            shown.title,
            color = NovaTv.Paper,
            fontSize = 32.sp,
            lineHeight = 36.sp,
            fontWeight = FontWeight.Black,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp),
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
            shown.year?.takeIf { it.isNotBlank() }?.let { MetaChip(it) }
            MetaChip(kindLabel(shown.kind, arabic))
            if (quality != null) MetaChip(quality, gold = quality == "4K")
          }
          shown.description?.takeIf { it.isNotBlank() }?.let { description ->
            Text(
              description.take(200),
              color = NovaTv.Paper.copy(alpha = .8f),
              fontSize = 13.sp,
              lineHeight = 18.sp,
              maxLines = 2,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.padding(top = 8.dp),
            )
          }
        }
      }
      Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 14.dp)) {
        val playable = item.kind == "series" || !item.streamUrl.isNullOrBlank()
        NovaButton(
          label = if (item.kind == "series") (if (arabic) "الحلقات" else "Episodes") else (if (arabic) "تشغيل" else "Play"),
          icon = if (item.kind == "series") Icons.Filled.Info else Icons.Filled.PlayArrow,
          primary = true,
          enabled = playable,
          onClick = { if (playable) onOpen(item) },
          modifier = Modifier.focusRequester(playFocus),
        )
        val favorite = item.id in favoriteIds
        NovaButton(
          label = if (favorite) (if (arabic) "في قائمتي" else "In my list") else (if (arabic) "قائمتي" else "My list"),
          icon = Icons.Filled.Star,
          onClick = { onToggleFavorite(item) },
          modifier = Modifier.onPreviewKeyEvent { event ->
            val towardsNext = if (rtl) Key.DirectionLeft else Key.DirectionRight
            if (slides.size > 1 && event.type == KeyEventType.KeyDown && event.key == towardsNext) {
              onIndexChange((index + 1) % slides.size)
              true
            } else false
          },
        )
      }
    }
    if (slides.size > 1) {
      Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.align(Alignment.BottomStart).padding(start = NovaTv.ContentStart + 4.dp, bottom = 10.dp),
      ) {
        slides.indices.forEach { i ->
          val dotWidth by animateDpAsState(if (i == index) 22.dp else 6.dp, tween(320), label = "spot-dot")
          Box(
            Modifier.width(dotWidth).height(4.dp)
              .background(if (i == index) NovaTv.Gold else NovaTv.Paper.copy(alpha = .28f), CircleShape),
          )
        }
      }
    }
  }
}

/** One slide: a soft wash of the poster, the sharp poster on the far side with
    its inner edge faded, and shading for the title on the near side. IPTV
    titles only carry portrait posters, so this is Tizen's poster-slide look. */
@Composable
private fun HeroSlide(item: CatalogItem, active: Boolean, artworkEnabled: Boolean) {
  val alpha by animateFloatAsState(if (active) 1f else .5f, tween(700), label = "slide-alpha")
  val scale by animateFloatAsState(if (active) 1f else .94f, tween(700), label = "slide-scale")
  // Title shading only where the title is: the peeking slide shows its art.
  val shade by animateFloatAsState(if (active) 1f else 0f, tween(700), label = "slide-shade")
  val tint = remember(item.id) { tintFor(item.id) }
  Box(
    Modifier
      .width(SlideWidth)
      .height(SlideHeight)
      .graphicsLayer { this.alpha = alpha; scaleX = scale; scaleY = scale }
      .clip(RoundedCornerShape(18.dp))
      .background(Brush.linearGradient(tint)),
  ) {
    Artwork(item.logoUrl, artworkEnabled, 240, 135, ContentScale.Crop, Modifier.fillMaxSize().blur(22.dp), alpha = .45f)
    Box(Modifier.align(Alignment.CenterEnd).fillMaxHeight().width(PosterWidth)) {
      Artwork(item.logoUrl, artworkEnabled, 240, 296, ContentScale.Crop, Modifier.fillMaxSize())
      Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(startToEnd(listOf(NovaTv.Ink.copy(alpha = .9f), NovaTv.Ink.copy(alpha = .3f), Color.Transparent)))))
    }
    Box(Modifier.fillMaxSize().graphicsLayer { this.alpha = shade }) {
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Transparent, .5f to NovaTv.Ink.copy(alpha = .25f), 1f to NovaTv.Ink.copy(alpha = .9f))))
      Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(startToEnd(listOf(NovaTv.Ink.copy(alpha = .88f), NovaTv.Ink.copy(alpha = .5f), Color.Transparent, Color.Transparent)))))
    }
  }
}

/** Shown before any title with artwork is loaded. */
@Composable
private fun BrandSlide() {
  Box(
    Modifier
      .width(SlideWidth)
      .height(SlideHeight)
      .clip(RoundedCornerShape(18.dp))
      .background(Brush.linearGradient(listOf(Color(0xFF14264A), NovaTv.Panel))),
  )
}

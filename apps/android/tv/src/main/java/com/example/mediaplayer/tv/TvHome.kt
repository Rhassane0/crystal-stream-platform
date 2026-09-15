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

/**
 * Home: a full-bleed hero that follows whatever card has focus, then rails.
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
  var featured by remember(featuredCandidates.firstOrNull()?.id) {
    mutableStateOf(featuredCandidates.firstOrNull() ?: (recentItems + movies + series).firstOrNull())
  }
  // Focus-follows-hero, debounced so fast D-pad scrubbing doesn't thrash images.
  var pendingFeatured by remember { mutableStateOf<CatalogItem?>(null) }
  LaunchedEffect(pendingFeatured) {
    val next = pendingFeatured ?: return@LaunchedEffect
    delay(260)
    featured = next
  }
  val focusItem: (CatalogItem) -> Unit = { pendingFeatured = it }

  // Spotlight: up to four titles take turns in the hero while it has focus
  // (idle on Home = a slow, cinematic rotation; browsing rails = hero follows focus).
  val spotlight = remember(featuredCandidates) { featuredCandidates.take(4) }
  var heroFocused by remember { mutableStateOf(false) }
  LaunchedEffect(spotlight, heroFocused) {
    if (!heroFocused || spotlight.size < 2) return@LaunchedEffect
    while (true) {
      delay(7000)
      val current = featured
      val index = spotlight.indexOfFirst { it.id == current?.id && it.kind == current?.kind }
      featured = spotlight[(index + 1) % spotlight.size]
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
  LaunchedEffect(featured?.id == null) {
    delay(200)
    runCatching { playFocus.requestFocus() }
  }

  Box(Modifier.fillMaxSize().background(NovaTv.Ink)) {
    // Backdrop: sits behind everything so the rails scroll over its fade.
    HeroBackdrop(featured, artworkEnabled)
    LazyColumn(
      modifier = Modifier.fillMaxSize(),
      verticalArrangement = Arrangement.spacedBy(22.dp),
      contentPadding = PaddingValues(bottom = 48.dp),
    ) {
      item(key = "hero") {
        HeroCopy(
          item = featured,
          favorite = featured?.id?.let { it in favoriteIds } == true,
          arabic = arabic,
          totalPackages = catalog.categories.size,
          playFocus = playFocus,
          spotlight = spotlight,
          onHeroFocus = { heroFocused = it },
          onOpen = onOpen,
          onToggleFavorite = onToggleFavorite,
        )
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
        ItemRail(rail.title, rail.items, favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, onFocusItem = focusItem)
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

@Composable
private fun HeroBackdrop(item: CatalogItem?, artworkEnabled: Boolean) {
  Box(Modifier.fillMaxWidth().height(380.dp)) {
    // IPTV providers only give portrait posters: an enlarged copy makes a
    // soft ambient wash here; the crisp poster itself is shown in HeroCopy.
    Crossfade(targetState = item?.logoUrl, animationSpec = tween(420), label = "hero-art") { url ->
      Box(Modifier.fillMaxSize()) {
        if (url != null) {
          Artwork(url, artworkEnabled, 480, 270, ContentScale.Crop, Modifier.fillMaxSize().blur(18.dp), alpha = .5f)
        } else {
          Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF14264A), NovaTv.Ink))))
        }
      }
    }
    // Dark towards the start edge (where the copy sits) and into the page below.
    Box(Modifier.fillMaxSize().background(startFade(listOf(NovaTv.Ink, NovaTv.Ink.copy(alpha = .9f), NovaTv.Ink.copy(alpha = .45f), NovaTv.Ink.copy(alpha = .2f)), 0f, 1500f)))
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to NovaTv.Ink.copy(alpha = .45f), .5f to NovaTv.Ink.copy(alpha = .15f), 1f to NovaTv.Ink)))
    // ambient glow accent
  }
}

@Composable
private fun HeroCopy(
  item: CatalogItem?,
  favorite: Boolean,
  arabic: Boolean,
  totalPackages: Int,
  playFocus: FocusRequester,
  spotlight: List<CatalogItem>,
  onHeroFocus: (Boolean) -> Unit,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
) {
  Box(Modifier.fillMaxWidth().height(300.dp)) {
    // Crisp poster on the far side of the copy (left in RTL, right in LTR).
    Crossfade(targetState = item?.logoUrl?.takeIf { it.isSafeArtworkUrl() }, animationSpec = tween(420), label = "hero-poster", modifier = Modifier.align(Alignment.BottomEnd)) { poster ->
      if (poster != null) {
        Box(
          Modifier.padding(end = 64.dp, bottom = 10.dp).width(148.dp).height(212.dp)
            .background(NovaTv.Panel, RoundedCornerShape(10.dp))
            .clip(RoundedCornerShape(10.dp)),
        ) {
          Artwork(poster, true, 148, 212, ContentScale.Crop)
        }
      }
    }
    Column(
      Modifier.align(Alignment.BottomStart).padding(start = NovaTv.ContentStart, bottom = 8.dp).width(500.dp),
    ) {
      if (item == null) {
        Eyebrow("+NOVA")
        Text(if (arabic) "مكتبتك" else "Your library", color = NovaTv.Paper, fontSize = 38.sp, fontWeight = FontWeight.Black)
        Text(
          if (arabic) "$totalPackages حزمة جاهزة. افتح حزمة لبدء المشاهدة." else "$totalPackages packages ready. Open one to start watching.",
          color = NovaTv.Mist, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp),
        )
        return@Column
      }
      Crossfade(targetState = item, animationSpec = tween(420), label = "hero-copy") { shown ->
        Column {
      val quality = remember(shown.title) { qualityTag(shown.title) }
      Eyebrow(if (arabic) "+NOVA يقدم" else "+NOVA  ·  ${kindLabel(shown.kind, arabic)}")
      Text(
        shown.title,
        color = NovaTv.Paper,
        fontSize = 36.sp,
        lineHeight = 40.sp,
        fontWeight = FontWeight.Black,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.padding(top = 6.dp),
      )
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 10.dp)) {
        shown.year?.takeIf { it.isNotBlank() }?.let { MetaChip(it) }
        MetaChip(kindLabel(shown.kind, arabic))
        if (quality != null) MetaChip(quality, gold = quality == "4K")
        if (shown.kind == "live") Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) { LiveDot(); Text(if (arabic) "مباشر الآن" else "Live now", color = NovaTv.Live, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
      }
      shown.description?.takeIf { it.isNotBlank() }?.let { description ->
        Text(
          description.take(200),
          color = NovaTv.Paper.copy(alpha = .78f),
          fontSize = 13.sp,
          lineHeight = 18.sp,
          maxLines = 3,
          overflow = TextOverflow.Ellipsis,
          modifier = Modifier.padding(top = 10.dp),
        )
      }
        }
      }
      Row(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.padding(top = 16.dp).onFocusChanged { onHeroFocus(it.hasFocus) },
      ) {
        val playable = item.kind == "series" || !item.streamUrl.isNullOrBlank()
        NovaButton(
          label = when {
            item.kind == "series" -> if (arabic) "الحلقات" else "Episodes"
            else -> if (arabic) "تشغيل" else "Play"
          },
          icon = if (item.kind == "series") Icons.Filled.Info else Icons.Filled.PlayArrow,
          primary = true,
          enabled = playable,
          onClick = { if (playable) onOpen(item) },
          modifier = Modifier.focusRequester(playFocus),
        )
        NovaButton(
          label = if (favorite) (if (arabic) "في قائمتي" else "In my list") else (if (arabic) "قائمتي" else "My list"),
          icon = Icons.Filled.Star,
          onClick = { onToggleFavorite(item) },
        )
      }
      if (spotlight.size > 1) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 14.dp, start = 4.dp)) {
          spotlight.forEach { entry ->
            val active = entry.id == item.id && entry.kind == item.kind
            val dotWidth by animateDpAsState(if (active) 22.dp else 6.dp, tween(320), label = "spot-dot")
            Box(
              Modifier.width(dotWidth).height(4.dp)
                .background(if (active) NovaTv.Gold else NovaTv.Paper.copy(alpha = .28f), CircleShape),
            )
          }
        }
      }
    }
  }
}

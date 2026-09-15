package com.example.mediaplayer.tv

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogItem

/* =========================================================================
   Cards. One family: poster (movies/series), wide tile (channels, packages),
   channel row (live list). All use FocusSurface so focus looks identical.
   ========================================================================= */

/** Portrait poster with the title under it. Live items show their logo centred. */
@Composable
internal fun PosterCard(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
  width: Dp = NovaTv.PosterWidth,
  height: Dp = NovaTv.PosterHeight,
  onFocus: ((CatalogItem) -> Unit)? = null,
  showTitle: Boolean = true,
) {
  var focused by remember { mutableStateOf(false) }
  val quality = remember(item.title) { qualityTag(item.title) }
  Column(modifier.width(width), horizontalAlignment = Alignment.Start) {
    FocusSurface(
      onClick = { onOpen(item) },
      onLongClick = { onToggleFavorite(item) },
      shape = RoundedCornerShape(8.dp),
      focusedScale = 1.1f,
      containerColor = NovaTv.Panel,
      onFocusChanged = { f -> focused = f; if (f) onFocus?.invoke(item) },
      modifier = Modifier.width(width).height(height),
    ) {
      Box(Modifier.fillMaxSize()) {
        ArtworkFallback(item, Modifier.fillMaxSize(), letterSize = 34)
        if (item.kind == "live") {
          Artwork(item.logoUrl, artworkEnabled, width.value.toInt(), height.value.toInt(), ContentScale.Fit, Modifier.fillMaxSize().padding(18.dp))
        } else {
          Artwork(item.logoUrl, artworkEnabled, width.value.toInt(), height.value.toInt(), ContentScale.Crop)
        }
        // legibility scrim for the badges
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .28f), Color.Transparent, Color.Transparent, Color.Black.copy(alpha = .35f)))))
        Row(Modifier.fillMaxWidth().padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
          if (quality != null) Badge(quality, gold = quality == "4K")
          Spacer(Modifier.weight(1f))
          if (favorite) Icon(Icons.Filled.Star, contentDescription = null, tint = NovaTv.Gold, modifier = Modifier.size(15.dp))
        }
        if (item.kind == "live") {
          Row(Modifier.align(Alignment.BottomStart).padding(6.dp).background(NovaTv.Live, RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 1.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            Box(Modifier.size(4.dp).background(Color.White, CircleShape))
            Text(if (arabic) "مباشر" else "LIVE", color = Color.White, fontSize = 8.sp, fontWeight = FontWeight.Black)
          }
        } else item.year?.takeIf { it.isNotBlank() }?.let { year ->
          Text(year, color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp).background(Color.Black.copy(alpha = .55f), RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 1.dp))
        }
      }
    }
    if (showTitle) {
      Text(
        item.title,
        color = if (focused) NovaTv.Paper else NovaTv.Mist,
        fontSize = 11.sp,
        lineHeight = 13.sp,
        fontWeight = if (focused) FontWeight.Bold else FontWeight.Medium,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.padding(top = 7.dp, start = 2.dp, end = 2.dp).height(28.dp),
      )
    }
  }
}

/** 16:9 tile for a live channel: logo centred on the channel's tint. */
@Composable
internal fun ChannelTile(
  item: CatalogItem,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
  width: Dp = NovaTv.WideWidth,
  height: Dp = NovaTv.WideHeight,
  onFocus: ((CatalogItem) -> Unit)? = null,
) {
  var focused by remember { mutableStateOf(false) }
  val quality = remember(item.title) { qualityTag(item.title) }
  Column(modifier.width(width)) {
    FocusSurface(
      onClick = { onOpen(item) },
      onLongClick = { onToggleFavorite(item) },
      shape = RoundedCornerShape(10.dp),
      focusedScale = 1.08f,
      onFocusChanged = { f -> focused = f; if (f) onFocus?.invoke(item) },
      modifier = Modifier.width(width).height(height),
    ) {
      Box(Modifier.fillMaxSize()) {
        ArtworkFallback(item, Modifier.fillMaxSize(), letterSize = 26)
        Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color.White.copy(alpha = .14f), Color.Transparent))))
        Artwork(item.logoUrl, artworkEnabled, width.value.toInt(), height.value.toInt(), ContentScale.Fit, Modifier.fillMaxSize().padding(horizontal = 26.dp, vertical = 14.dp))
        Row(Modifier.fillMaxWidth().padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
          if (quality != null) Badge(quality, gold = quality == "4K")
          Spacer(Modifier.weight(1f))
          if (favorite) Icon(Icons.Filled.Star, contentDescription = null, tint = NovaTv.Gold, modifier = Modifier.size(15.dp))
        }
        Row(Modifier.align(Alignment.BottomStart).padding(6.dp).background(NovaTv.Live, RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 1.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
          Box(Modifier.size(4.dp).background(Color.White, CircleShape))
          Text(if (arabic) "مباشر" else "LIVE", color = Color.White, fontSize = 8.sp, fontWeight = FontWeight.Black)
        }
      }
    }
    Text(
      item.title,
      color = if (focused) NovaTv.Paper else NovaTv.Mist,
      fontSize = 11.sp,
      fontWeight = if (focused) FontWeight.Bold else FontWeight.Medium,
      maxLines = 1,
      overflow = TextOverflow.Ellipsis,
      modifier = Modifier.padding(top = 6.dp, start = 2.dp, end = 2.dp),
    )
  }
}

/** Package / category tile: cover art (first item of the package), name and count. */
@Composable
internal fun PackageTile(
  category: CatalogCategory,
  coverUrl: String?,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogCategory) -> Unit,
  modifier: Modifier = Modifier,
  onFocus: ((CatalogCategory) -> Unit)? = null,
  width: Dp = 200.dp,
  height: Dp = 112.dp,
  selected: Boolean = false,
) {
  val colors = remember(category.id) { tintFor(category.kind + category.id) }
  val candidates = remember(coverUrl) { coverUrl?.split('|')?.filter { it.isSafeArtworkUrl() }.orEmpty() }
  var candidateIndex by remember(coverUrl) { mutableStateOf(0) }
  val activeCover = candidates.getOrNull(candidateIndex)
  FocusSurface(
    onClick = { onOpen(category) },
    shape = RoundedCornerShape(12.dp),
    focusedScale = 1.06f,
    containerColor = NovaTv.Panel,
    borderColor = if (selected) NovaTv.Gold else Color.White,
    onFocusChanged = { f -> if (f) onFocus?.invoke(category) },
    modifier = modifier.width(width).height(height),
  ) {
    Box(Modifier.fillMaxSize().background(Brush.linearGradient(colors))) {
      Artwork(activeCover, artworkEnabled, width.value.toInt(), height.value.toInt(), ContentScale.Crop, Modifier.fillMaxSize(), alpha = .62f, onError = { if (candidateIndex < candidates.lastIndex) candidateIndex++ })
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .35f), Color.Black.copy(alpha = .88f)))))
      // glass sheen: a soft diagonal highlight across the top edge
      Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color.White.copy(alpha = .14f), Color.Transparent, Color.Transparent), end = androidx.compose.ui.geometry.Offset(420f, 260f))))
      if (selected) Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(8.dp).background(NovaTv.Gold, CircleShape))
      Column(Modifier.align(Alignment.BottomStart).padding(12.dp)) {
        Text(
          packageDisplayName(category.name),
          color = NovaTv.Paper,
          fontSize = 13.sp,
          lineHeight = 15.sp,
          fontWeight = FontWeight.Bold,
          maxLines = 2,
          overflow = TextOverflow.Ellipsis,
        )
        Text(
          category.itemCount?.let { if (arabic) "$it عنصر" else "$it titles" } ?: kindLabel(category.kind, arabic),
          color = NovaTv.Gold,
          fontSize = 10.sp,
          fontWeight = FontWeight.Bold,
          modifier = Modifier.padding(top = 3.dp),
        )
      }
    }
  }
}

/** Row in the live channel list (split view). */
@Composable
internal fun ChannelRow(
  index: Int,
  item: CatalogItem,
  selected: Boolean,
  favorite: Boolean,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onSelect: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = { onSelect(item) },
    onLongClick = { onToggleFavorite(item) },
    shape = RoundedCornerShape(10.dp),
    focusedScale = 1f,
    containerColor = if (selected) NovaTv.Gold.copy(alpha = .14f) else Color.Transparent,
    focusedContainerColor = Color.White.copy(alpha = .12f),
    borderWidth = 2.dp,
    glowColor = Color.Transparent,
    onFocusChanged = { focused = it },
    modifier = modifier.fillMaxWidth().height(58.dp),
  ) {
    Row(Modifier.fillMaxSize().padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
      Text(
        index.toString().padStart(3, '0'),
        color = if (selected) NovaTv.Gold else NovaTv.Mist2,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.width(30.dp),
      )
      Box(Modifier.width(62.dp).height(38.dp).clip(RoundedCornerShape(6.dp)).background(NovaTv.Ink2), contentAlignment = Alignment.Center) {
        if (artworkEnabled && item.logoUrl.isSafeArtworkUrl()) {
          Artwork(item.logoUrl, true, 62, 38, ContentScale.Fit, Modifier.fillMaxSize().padding(4.dp))
        } else {
          Text(item.title.take(1).uppercase(), color = NovaTv.Mist, fontSize = 13.sp, fontWeight = FontWeight.Black)
        }
      }
      Column(Modifier.weight(1f)) {
        Text(
          item.title,
          color = NovaTv.Paper,
          fontSize = 14.sp,
          fontWeight = if (focused || selected) FontWeight.Bold else FontWeight.Medium,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        if (selected) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.padding(top = 2.dp)) {
          LiveDot()
          Text(if (arabic) "يعمل الآن" else "Now playing", color = NovaTv.Gold, fontSize = 10.sp, fontWeight = FontWeight.Bold)
        }
      }
      if (favorite) Icon(Icons.Filled.Star, contentDescription = null, tint = NovaTv.Gold, modifier = Modifier.size(14.dp))
      if (selected) Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = NovaTv.Gold, modifier = Modifier.size(18.dp))
    }
  }
}

@Composable
internal fun Badge(text: String, gold: Boolean = false) {
  Text(
    text,
    color = if (gold) NovaTv.GoldInk else Color.White,
    fontSize = 8.5.sp,
    fontWeight = FontWeight.Black,
    modifier = Modifier
      .background(if (gold) NovaTv.Gold else Color.Black.copy(alpha = .6f), RoundedCornerShape(4.dp))
      .padding(horizontal = 5.dp, vertical = 1.dp),
  )
}

/** Horizontal rail of items with a title. Picks the card shape per rail. */
@Composable
internal fun ItemRail(
  title: String,
  items: List<CatalogItem>,
  favoriteIds: Set<String>,
  artworkEnabled: Boolean,
  arabic: Boolean,
  onOpen: (CatalogItem) -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  modifier: Modifier = Modifier,
  onFocusItem: ((CatalogItem) -> Unit)? = null,
  count: Int? = null,
  startPadding: Dp = NovaTv.ContentStart,
  limit: Int = 20,
) {
  val visible = remember(items, limit) { items.take(limit) }
  val allLive = remember(visible) { visible.isNotEmpty() && visible.all { it.kind == "live" } }
  Column(modifier) {
    SectionTitle(title, count = count, modifier = Modifier.padding(start = startPadding, bottom = 10.dp))
    LazyRow(
      horizontalArrangement = Arrangement.spacedBy(12.dp),
      contentPadding = PaddingValues(start = startPadding, end = 40.dp, top = 6.dp, bottom = 6.dp),
    ) {
      items(visible, key = { "$title:${it.kind}:${it.id}" }) { item ->
        if (allLive) {
          ChannelTile(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, onFocus = onFocusItem)
        } else {
          PosterCard(item, item.id in favoriteIds, artworkEnabled, arabic, onOpen, onToggleFavorite, onFocus = onFocusItem)
        }
      }
    }
  }
}

/** Strips a provider's "12 - " prefix and turns `|` separators into a middle dot. */
internal fun packageDisplayName(raw: String): String {
  val cleaned = raw.trim()
    .replace(Regex("^\\s*\\d+\\s*[-–—]\\s*"), "")
    .replace(Regex("[✪★☆◆◇]+"), " ")
    .replace(Regex("\\s*\\|\\s*"), " · ")
    .replace(Regex("^[·\\s]+|[·\\s]+$"), "")
    .replace(Regex("\\s+"), " ")
    .trim()
  return cleaned.ifBlank { raw.trim() }
}

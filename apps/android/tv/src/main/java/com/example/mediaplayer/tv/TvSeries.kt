package com.example.mediaplayer.tv

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogEpisode
import com.mediaplayer.core.model.CatalogItem

/** Series detail: poster backdrop, synopsis, seasons, episodes. */
@Composable
internal fun SeriesScreen(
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
  val seasons = remember(episodes) { episodes.map { it.season }.distinct().sorted() }
  var selectedSeason by remember(series.id, seasons) { mutableStateOf(seasons.firstOrNull()) }
  val visible = remember(episodes, selectedSeason) { episodes.filter { selectedSeason == null || it.season == selectedSeason } }

  Box(Modifier.fillMaxSize().background(NovaTv.Ink)) {
    // backdrop
    Box(Modifier.fillMaxWidth().height(360.dp)) {
      Artwork(series.logoUrl, artworkEnabled, 900, 360, ContentScale.Crop, Modifier.fillMaxSize(), alpha = .55f)
      Box(Modifier.fillMaxSize().background(startFade(listOf(NovaTv.Ink, NovaTv.Ink.copy(alpha = .85f), NovaTv.Ink.copy(alpha = .3f)), 0f, 1400f)))
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, NovaTv.Ink))))
    }
    Column(Modifier.fillMaxSize().padding(start = NovaTv.ContentStart, end = 40.dp, top = 24.dp)) {
      Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(22.dp)) {
        NovaIconButton(Icons.Filled.ArrowBack, if (arabic) "رجوع" else "Back", onClose, size = 40.dp)
        Box(Modifier.width(128.dp).height(180.dp).clip(RoundedCornerShape(12.dp)).background(NovaTv.Panel)) {
          ArtworkFallback(series, Modifier.fillMaxSize())
          Artwork(series.logoUrl, artworkEnabled, 128, 180, ContentScale.Crop)
        }
        Column(Modifier.weight(1f)) {
          Eyebrow(if (arabic) "+NOVA · مسلسل" else "+NOVA · SERIES")
          Text(series.title, color = NovaTv.Paper, fontSize = 34.sp, lineHeight = 38.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
            series.year?.takeIf { it.isNotBlank() }?.let { MetaChip(it) }
            if (seasons.isNotEmpty()) MetaChip(if (arabic) (if (seasons.size == 1) "موسم واحد" else "${seasons.size} مواسم") else if (seasons.size == 1) "1 SEASON" else "${seasons.size} SEASONS")
            if (episodes.isNotEmpty()) MetaChip(if (arabic) "${episodes.size} حلقة" else if (episodes.size == 1) "1 EPISODE" else "${episodes.size} EPISODES")
          }
          series.description?.takeIf { it.isNotBlank() }?.let {
            Text(it, color = NovaTv.Paper.copy(alpha = .8f), fontSize = 13.sp, lineHeight = 18.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp).width(560.dp))
          }
          Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 14.dp)) {
            val first = visible.firstOrNull() ?: episodes.firstOrNull()
            NovaButton(
              label = if (first != null) (if (arabic) "تشغيل م${first.season} ح${first.episode}" else "Play S${first.season} E${first.episode}") else (if (arabic) "تشغيل" else "Play"),
              icon = Icons.Filled.PlayArrow, primary = true, enabled = first != null,
              onClick = { first?.let(onPlay) },
            )
            NovaButton(
              label = if (favorite) (if (arabic) "في قائمتي" else "In my list") else (if (arabic) "قائمتي" else "My list"),
              icon = Icons.Filled.Star, onClick = onToggleFavorite,
            )
          }
        }
      }
      when {
        loading -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 28.dp)) {
          CircularProgressIndicator(color = NovaTv.Gold, modifier = Modifier.size(22.dp))
          Text(if (arabic) "جارٍ تحميل دليل الحلقات…" else "Loading the episode guide…", color = NovaTv.Mist, fontSize = 14.sp)
        }
        episodes.isEmpty() -> EmptyNote(status, Modifier.padding(top = 28.dp))
        else -> {
          if (seasons.size > 1) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 6.dp), modifier = Modifier.padding(top = 20.dp)) {
              items(seasons, key = { it }) { season ->
                SeasonChip(season, season == selectedSeason, arabic) { selectedSeason = season }
              }
            }
          }
          SectionTitle(
            if (arabic) "الموسم ${selectedSeason ?: 1}" else "Season ${selectedSeason ?: 1}",
            count = visible.size, accent = true,
            modifier = Modifier.padding(top = if (seasons.size > 1) 12.dp else 22.dp, bottom = 8.dp),
          )
          LazyVerticalGrid(
            columns = GridCells.Fixed(4),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(top = 4.dp, bottom = 40.dp),
            modifier = Modifier.fillMaxSize(),
          ) {
            gridItems(visible, key = { it.id }) { episode -> EpisodeCard(episode, arabic, onPlay) }
          }
        }
      }
    }
  }
}

@Composable
private fun SeasonChip(season: Int, selected: Boolean, arabic: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = onClick,
    shape = CircleShape,
    focusedScale = 1.04f,
    containerColor = if (selected) NovaTv.Gold else Color.White.copy(alpha = .10f),
    focusedContainerColor = if (selected) NovaTv.GoldHi else Color.White,
    borderColor = NovaTv.Gold,
    borderWidth = 2.dp,
    onFocusChanged = { focused = it },
  ) {
    Text(
      if (arabic) "الموسم $season" else "Season $season",
      color = if (selected || focused) NovaTv.GoldInk else NovaTv.Paper,
      fontSize = 12.sp,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
    )
  }
}

@Composable
private fun EpisodeCard(episode: CatalogEpisode, arabic: Boolean, onPlay: (CatalogEpisode) -> Unit) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = { onPlay(episode) },
    shape = RoundedCornerShape(12.dp),
    focusedScale = 1.04f,
    containerColor = NovaTv.Panel,
    focusedContainerColor = NovaTv.Panel2,
    onFocusChanged = { focused = it },
    modifier = Modifier.fillMaxWidth().height(126.dp),
  ) {
    Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.SpaceBetween) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(36.dp).background(if (focused) NovaTv.Gold else NovaTv.Gold.copy(alpha = .16f), CircleShape), contentAlignment = Alignment.Center) {
          if (focused) Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = NovaTv.GoldInk, modifier = Modifier.size(20.dp))
          else Text(episode.episode.toString(), color = NovaTv.GoldHi, fontSize = 14.sp, fontWeight = FontWeight.Black)
        }
        Column {
          Text(if (arabic) "الحلقة ${episode.episode}" else "Episode ${episode.episode}", color = NovaTv.Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
          episode.durationSeconds?.takeIf { it > 0 }?.let { seconds ->
            Text(if (arabic) "${seconds / 60} دقيقة" else "${seconds / 60} min", color = NovaTv.Mist, fontSize = 10.sp)
          }
        }
      }
      Text(episode.title, color = NovaTv.Paper, fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
  }
}

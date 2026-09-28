package com.example.mediaplayer.tv

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Glow
import androidx.tv.material3.Icon
import androidx.tv.material3.Surface
import androidx.tv.material3.Text

/**
 * Netflix/OSN-style navigation column. Collapsed it is a thin strip of icons
 * over the content; while any item has focus it widens and reveals labels.
 * It never pushes the content — it floats over it with a soft scrim.
 */
@Composable
internal fun NovaSidebar(
  selected: TvScreen,
  arabic: Boolean,
  modifier: Modifier = Modifier,
  onReselect: () -> Unit = {},
  onNavigate: (TvScreen) -> Unit,
) {
  var focusedCount by remember { mutableIntStateOf(0) }
  val expanded = focusedCount > 0
  val width by animateDpAsState(if (expanded) 212.dp else NovaTv.SidebarWidth, tween(180), label = "sidebar-width")
  val scrim by animateColorAsState(if (expanded) NovaTv.Ink.copy(alpha = .985f) else NovaTv.Ink.copy(alpha = .62f), tween(180), label = "sidebar-scrim")

  val items = remember(arabic) {
    listOf(
      NavEntry(TvScreen.SEARCH, if (arabic) "بحث" else "Search", Icons.Filled.Search),
      NavEntry(TvScreen.HOME, if (arabic) "الرئيسية" else "Home", Icons.Filled.Home),
      NavEntry(TvScreen.LIVE, if (arabic) "البث المباشر" else "Live TV", null, R.drawable.ic_nav_live),
      NavEntry(TvScreen.MOVIES, if (arabic) "الأفلام" else "Movies", null, R.drawable.ic_nav_movies),
      NavEntry(TvScreen.SERIES, if (arabic) "المسلسلات" else "Series", null, R.drawable.ic_nav_series),
      NavEntry(TvScreen.FAVORITES, if (arabic) "قائمتي" else "My List", Icons.Filled.Star),
    )
  }
  val settings = remember(arabic) { NavEntry(TvScreen.SETTINGS, if (arabic) "الإعدادات" else "Settings", Icons.Filled.Settings) }

  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  // Choosing the section already on screen composes nothing new, so nothing
  // would take focus and the menu would stay open: hand focus back to the
  // content (which collapses the menu, as focus leaving always does).
  val choose: (TvScreen) -> Unit = { target ->
    onNavigate(target)
    if (target == selected) onReselect()
  }
  val solidFraction = (width / (width + 22.dp)).coerceIn(0f, 1f)
  val scrimBrush = if (rtl) {
    Brush.horizontalGradient(0f to Color.Transparent, 1f - solidFraction to scrim, 1f to scrim)
  } else {
    Brush.horizontalGradient(0f to scrim, solidFraction to scrim, 1f to Color.Transparent)
  }
  Box(
    modifier
      .fillMaxHeight()
      .width(width + 22.dp) // extra room for the scrim fade
      .background(scrimBrush),
  ) {
    Column(
      modifier = Modifier
        .fillMaxHeight()
        .width(width)
        .padding(vertical = 22.dp, horizontal = 10.dp)
        .focusGroup(),
      horizontalAlignment = Alignment.Start,
    ) {
      Row(Modifier.padding(start = 4.dp, bottom = 26.dp), verticalAlignment = Alignment.CenterVertically) {
        NovaLogo(size = 40.dp, showName = expanded, nameSize = 19)
      }
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        items.forEach { entry ->
          SidebarItem(
            entry = entry,
            selected = selected == entry.screen,
            expanded = expanded,
            onFocus = { f -> focusedCount += if (f) 1 else -1 },
            onClick = { choose(entry.screen) },
          )
        }
      }
      Spacer(Modifier.weight(1f))
      SidebarItem(
        entry = settings,
        selected = selected == settings.screen,
        expanded = expanded,
        onFocus = { f -> focusedCount += if (f) 1 else -1 },
        onClick = { choose(settings.screen) },
      )
    }
  }
}

internal data class NavEntry(
  val screen: TvScreen,
  val label: String,
  val icon: ImageVector?,
  val drawable: Int? = null,
)

@Composable
private fun SidebarItem(
  entry: NavEntry,
  selected: Boolean,
  expanded: Boolean,
  onFocus: (Boolean) -> Unit,
  onClick: () -> Unit,
) {
  var focused by remember { mutableIntStateOf(0) }
  val isFocused = focused > 0
  val tint = when {
    isFocused -> NovaTv.Ink
    selected -> NovaTv.Gold
    else -> NovaTv.Paper.copy(alpha = .78f)
  }
  val shape = RoundedCornerShape(12.dp)
  Surface(
    onClick = onClick,
    modifier = Modifier
      .fillMaxWidth()
      .height(44.dp)
      .onFocusChanged { state ->
        val now = if (state.isFocused) 1 else 0
        if (now != focused) { focused = now; onFocus(state.isFocused) }
      },
    shape = ClickableSurfaceDefaults.shape(shape),
    colors = ClickableSurfaceDefaults.colors(
      containerColor = Color.Transparent,
      focusedContainerColor = Color.White,
      pressedContainerColor = Color.White,
      contentColor = tint,
      focusedContentColor = tint,
    ),
    scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
    border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(0.dp, Color.Transparent), shape = shape)),
    glow = ClickableSurfaceDefaults.glow(focusedGlow = Glow(elevationColor = Color.White.copy(alpha = .35f), elevation = 10.dp)),
  ) {
    Row(Modifier.fillMaxWidth().height(44.dp), verticalAlignment = Alignment.CenterVertically) {
      // selected indicator
      Box(
        Modifier
          .width(3.dp)
          .height(22.dp)
          .then(
            if (selected && !isFocused) Modifier.shadow(8.dp, RoundedCornerShape(2.dp), ambientColor = NovaTv.Gold, spotColor = NovaTv.Gold).background(NovaTv.Gold, RoundedCornerShape(2.dp))
            else Modifier,
          ),
      )
      Box(Modifier.width(45.dp), contentAlignment = Alignment.Center) {
        if (entry.icon != null) {
          Icon(entry.icon, contentDescription = entry.label, tint = tint, modifier = Modifier.size(22.dp))
        } else if (entry.drawable != null) {
          Icon(painterResource(entry.drawable), contentDescription = entry.label, tint = tint, modifier = Modifier.size(22.dp))
        }
      }
      if (expanded) {
        Text(
          entry.label,
          color = tint,
          fontSize = 14.sp,
          fontWeight = if (selected || isFocused) FontWeight.Bold else FontWeight.Medium,
          maxLines = 1,
          modifier = Modifier.padding(end = 10.dp),
        )
      }
    }
  }
}

/** Small glowing dot used for the "live" indicator in headers. */
@Composable
internal fun LiveDot(modifier: Modifier = Modifier) {
  Box(modifier.size(8.dp).clip(CircleShape).background(NovaTv.Live))
}

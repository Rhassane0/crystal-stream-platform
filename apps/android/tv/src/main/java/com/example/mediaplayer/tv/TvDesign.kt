package com.example.mediaplayer.tv

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Glow
import androidx.tv.material3.Icon
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import com.mediaplayer.core.model.CatalogItem

/* =========================================================================
   +Nova TV design system — one palette, one focus language, one card family.
   Everything is tuned for a 960×540dp canvas (1080p TV) viewed from 3 m.
   ========================================================================= */

internal object NovaTv {
  val Ink = Color(0xFF060A12)
  val Ink2 = Color(0xFF0B1220)
  val Panel = Color(0xFF111A2E)
  val Panel2 = Color(0xFF182338)
  val Line = Color(0xFF243250)
  val Gold = Color(0xFFF2C14E)
  val GoldHi = Color(0xFFFFD874)
  val GoldDeep = Color(0xFFC99A2E)
  val GoldInk = Color(0xFF1B1300)
  val Paper = Color(0xFFF5F7FB)
  val Mist = Color(0xFF9AAAC8)
  val Mist2 = Color(0xFF6F82A6)
  val Live = Color(0xFFE5484D)
  val Signal = Color(0xFF6FB1E6)

  /** Width reserved for the collapsed sidebar; screens start their content after it. */
  val SidebarWidth = 68.dp
  val ContentStart = 92.dp

  val PosterWidth = 106.dp
  val PosterHeight = 152.dp
  val WideWidth = 172.dp
  val WideHeight = 97.dp
}

internal val GoldGradient = Brush.linearGradient(listOf(NovaTv.GoldHi, NovaTv.Gold, NovaTv.GoldDeep))

/* Compose does not mirror brushes for RTL layouts, so edge fades that must sit
   on the "start" side are built with these helpers. */

/** Colors ordered start → end; reversed under RTL so a full-width gradient still fades from the start edge. */
@Composable
internal fun startToEnd(colors: List<Color>): List<Color> =
  if (androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl) colors.reversed() else colors

/** Horizontal gradient anchored to the start edge, [fromPx]..[toPx] measured from that edge. */
@Composable
internal fun startFade(colors: List<Color>, fromPx: Float, toPx: Float): Brush {
  val rtl = androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl
  val widthPx = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp * LocalDensity.current.density
  return if (rtl) Brush.horizontalGradient(colors, startX = widthPx - fromPx, endX = widthPx - toPx)
  else Brush.horizontalGradient(colors, startX = fromPx, endX = toPx)
}

/** Tinted stand-in for missing artwork, stable per item so grids look varied. */
internal fun tintFor(id: String): List<Color> {
  val palettes = listOf(
    listOf(Color(0xFF1B3A60), Color(0xFF0B1526)),
    listOf(Color(0xFF5C4321), Color(0xFF1C130A)),
    listOf(Color(0xFF3C2450), Color(0xFF160F22)),
    listOf(Color(0xFF1F4A3C), Color(0xFF0C1A16)),
    listOf(Color(0xFF5A2233), Color(0xFF1C0D12)),
    listOf(Color(0xFF2C3A52), Color(0xFF0E1420)),
  )
  var hash = 0
  for (c in id) hash = (hash * 31 + c.code) and 0x7fffffff
  return palettes[hash % palettes.size]
}

internal fun String?.isSafeArtworkUrl(): Boolean =
  this?.startsWith("https://") == true || this?.startsWith("http://") == true

internal fun qualityTag(title: String): String? {
  val t = title.uppercase()
  return when {
    Regex("\\b4K\\b|\\bUHD\\b").containsMatchIn(t) -> "4K"
    Regex("\\bFHD\\b|\\b1080P?\\b").containsMatchIn(t) -> "FHD"
    Regex("\\bHEVC\\b|\\bH\\.?265\\b").containsMatchIn(t) -> "HEVC"
    Regex("\\bHD\\b").containsMatchIn(t) -> "HD"
    else -> null
  }
}

internal fun kindLabel(kind: String, arabic: Boolean): String = when (kind) {
  "live" -> if (arabic) "مباشر" else "LIVE"
  "series" -> if (arabic) "مسلسل" else "SERIES"
  else -> if (arabic) "فيلم" else "MOVIE"
}

/* ---------------------------------------------------------------- artwork */

/**
 * Remote artwork decoded at its on-screen size only. Never decodes when
 * reduced visuals are on or the URL is not http(s).
 */
@Composable
internal fun Artwork(
  url: String?,
  enabled: Boolean,
  decodeWidthDp: Int,
  decodeHeightDp: Int,
  contentScale: ContentScale = ContentScale.Crop,
  modifier: Modifier = Modifier.fillMaxSize(),
  alpha: Float = 1f,
  onError: (() -> Unit)? = null,
) {
  if (!enabled || !url.isSafeArtworkUrl()) return
  val context = LocalContext.current
  val density = LocalDensity.current
  val widthPx = remember(decodeWidthDp, density) { with(density) { decodeWidthDp.dp.roundToPx() } }
  val heightPx = remember(decodeHeightDp, density) { with(density) { decodeHeightDp.dp.roundToPx() } }
  val request = remember(url, widthPx, heightPx) {
    ImageRequest.Builder(context.applicationContext).data(url).size(widthPx, heightPx).build()
  }
  AsyncImage(model = request, contentDescription = null, contentScale = contentScale, modifier = modifier, alpha = alpha, onError = { onError?.invoke() })
}

/** Gradient tint + monogram shown behind (or instead of) artwork. */
@Composable
internal fun ArtworkFallback(item: CatalogItem, modifier: Modifier = Modifier, letterSize: Int = 30) {
  val colors = remember(item.id) { tintFor(item.id) }
  Box(modifier.background(Brush.linearGradient(colors)), contentAlignment = Alignment.Center) {
    Text(
      item.title.trim().take(1).uppercase().ifBlank { "+" },
      color = Color.White.copy(alpha = .45f),
      fontSize = letterSize.sp,
      fontWeight = FontWeight.Black,
    )
  }
}

/* ------------------------------------------------------------ focus surface */

/**
 * The one focusable building block. TV-Material's clickable Surface gives us
 * scale, border and glow on focus without any per-frame recomposition of ours.
 * Long press (or the remote's Menu/Bookmark key) fires [onLongClick].
 */
@Composable
internal fun FocusSurface(
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  onLongClick: (() -> Unit)? = null,
  shape: Shape = RoundedCornerShape(10.dp),
  focusedScale: Float = 1.08f,
  containerColor: Color = NovaTv.Panel,
  focusedContainerColor: Color = containerColor,
  borderColor: Color = Color.White,
  borderWidth: Dp = 2.5.dp,
  glowColor: Color = Color.White.copy(alpha = .45f),
  onFocusChanged: ((Boolean) -> Unit)? = null,
  content: @Composable BoxScope.() -> Unit,
) {
  Surface(
    onClick = onClick,
    onLongClick = onLongClick,
    modifier = modifier
      .onFocusChanged { state -> onFocusChanged?.invoke(state.isFocused) }
      .onPreviewKeyEvent { event ->
        val code = event.nativeKeyEvent.keyCode
        if (onLongClick != null && event.type == KeyEventType.KeyDown &&
          (code == android.view.KeyEvent.KEYCODE_MENU || code == android.view.KeyEvent.KEYCODE_BOOKMARK)
        ) { onLongClick(); true } else false
      },
    shape = ClickableSurfaceDefaults.shape(shape),
    colors = ClickableSurfaceDefaults.colors(
      containerColor = containerColor,
      focusedContainerColor = focusedContainerColor,
      pressedContainerColor = focusedContainerColor,
      contentColor = NovaTv.Paper,
      focusedContentColor = NovaTv.Paper,
      pressedContentColor = NovaTv.Paper,
    ),
    scale = ClickableSurfaceDefaults.scale(focusedScale = focusedScale, pressedScale = focusedScale),
    border = ClickableSurfaceDefaults.border(
      focusedBorder = Border(BorderStroke(borderWidth, borderColor), shape = shape),
      pressedBorder = Border(BorderStroke(borderWidth, borderColor), shape = shape),
    ),
    glow = ClickableSurfaceDefaults.glow(
      focusedGlow = Glow(elevationColor = glowColor, elevation = 16.dp),
      pressedGlow = Glow(elevationColor = glowColor, elevation = 16.dp),
    ),
  ) {
    Box(content = content)
  }
}

/** Faint dotted grid + ambient glows: the "futuristic" ground under every screen. Static, one draw. */
internal fun Modifier.novaGround(): Modifier = this
  .background(NovaTv.Ink)
  .drawBehind {
    val step = 34.dp.toPx()
    val r = 0.9.dp.toPx()
    val color = Color.White.copy(alpha = .05f)
    var y = step / 2
    while (y < size.height) {
      var x = step / 2
      while (x < size.width) { drawCircle(color, r, androidx.compose.ui.geometry.Offset(x, y)); x += step }
      y += step
    }
    drawRect(Brush.radialGradient(listOf(NovaTv.Signal.copy(alpha = .10f), Color.Transparent), center = androidx.compose.ui.geometry.Offset(size.width * .5f, -size.height * .1f), radius = size.width * .55f))
    drawRect(Brush.radialGradient(listOf(NovaTv.Gold.copy(alpha = .07f), Color.Transparent), center = androidx.compose.ui.geometry.Offset(size.width * .95f, size.height * .95f), radius = size.width * .45f))
  }

/* ------------------------------------------------------------------ buttons */

/** Pill button: gold when primary, translucent glass otherwise; focus turns glass white. */
@Composable
internal fun NovaButton(
  label: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  icon: ImageVector? = null,
  primary: Boolean = false,
  compact: Boolean = false,
  enabled: Boolean = true,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = CircleShape
  val textColor = when {
    primary -> NovaTv.GoldInk
    focused -> NovaTv.Ink
    else -> NovaTv.Paper
  }
  Surface(
    onClick = { if (enabled) onClick() },
    modifier = modifier.onFocusChanged { focused = it.isFocused },
    shape = ClickableSurfaceDefaults.shape(shape),
    colors = ClickableSurfaceDefaults.colors(
      containerColor = if (primary) NovaTv.Gold else Color.White.copy(alpha = .14f),
      focusedContainerColor = if (primary) NovaTv.GoldHi else Color.White,
      pressedContainerColor = if (primary) NovaTv.GoldHi else Color.White,
      contentColor = textColor,
      focusedContentColor = textColor,
      pressedContentColor = textColor,
    ),
    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f, pressedScale = 1.06f),
    border = ClickableSurfaceDefaults.border(
      focusedBorder = Border(BorderStroke(2.dp, if (primary) Color.White else NovaTv.Gold), shape = shape),
    ),
    glow = ClickableSurfaceDefaults.glow(
      focusedGlow = Glow(elevationColor = (if (primary) NovaTv.Gold else Color.White).copy(alpha = .45f), elevation = 14.dp),
    ),
  ) {
    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      modifier = Modifier
        .padding(horizontal = if (compact) 14.dp else 22.dp, vertical = if (compact) 8.dp else 12.dp),
    ) {
      if (icon != null) Icon(icon, contentDescription = null, tint = textColor, modifier = Modifier.size(if (compact) 16.dp else 20.dp))
      Text(label, color = textColor.copy(alpha = if (enabled) 1f else .5f), fontSize = if (compact) 12.sp else 14.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
  }
}

/** Small square icon button (player / list actions). */
@Composable
internal fun NovaIconButton(
  icon: ImageVector,
  contentDescription: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  active: Boolean = false,
  size: Dp = 44.dp,
) {
  var focused by remember { mutableStateOf(false) }
  val tint = when {
    focused -> NovaTv.Ink
    active -> NovaTv.Gold
    else -> NovaTv.Paper
  }
  Surface(
    onClick = onClick,
    modifier = modifier.size(size).onFocusChanged { focused = it.isFocused },
    shape = ClickableSurfaceDefaults.shape(CircleShape),
    colors = ClickableSurfaceDefaults.colors(
      containerColor = Color.White.copy(alpha = .12f),
      focusedContainerColor = Color.White,
      pressedContainerColor = Color.White,
      contentColor = tint,
      focusedContentColor = tint,
    ),
    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.1f),
    border = ClickableSurfaceDefaults.border(focusedBorder = Border(BorderStroke(2.dp, NovaTv.Gold), shape = CircleShape)),
    glow = ClickableSurfaceDefaults.glow(focusedGlow = Glow(elevationColor = Color.White.copy(alpha = .4f), elevation = 12.dp)),
  ) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      Icon(icon, contentDescription = contentDescription, tint = tint, modifier = Modifier.size(size * .5f))
    }
  }
}

/* -------------------------------------------------------------------- text */

@Composable
internal fun SectionTitle(title: String, modifier: Modifier = Modifier, count: Int? = null, accent: Boolean = false) {
  Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
    if (accent) Box(Modifier.width(3.dp).height(18.dp).background(NovaTv.Gold, RoundedCornerShape(2.dp)))
    Text(title, color = NovaTv.Paper, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (count != null) Text(count.toString(), color = NovaTv.Mist, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
  }
}

@Composable
internal fun Eyebrow(text: String, color: Color = NovaTv.Gold) {
  Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.Black, letterSpacing = 2.sp)
}

/** Meta chip: `2019`, `HD`, `3 SEASONS` … */
@Composable
internal fun MetaChip(text: String, gold: Boolean = false) {
  Text(
    text,
    color = if (gold) NovaTv.GoldInk else NovaTv.Paper,
    fontSize = 11.sp,
    fontWeight = FontWeight.Bold,
    modifier = Modifier
      .background(if (gold) NovaTv.Gold else Color.White.copy(alpha = .14f), RoundedCornerShape(5.dp))
      .padding(horizontal = 7.dp, vertical = 2.dp),
  )
}

/* ------------------------------------------------------------------- panels */

@Composable
internal fun GlassPanel(modifier: Modifier = Modifier, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
  Column(
    modifier = modifier
      .clip(RoundedCornerShape(18.dp))
      .background(Brush.linearGradient(listOf(NovaTv.Panel2.copy(alpha = .92f), NovaTv.Panel.copy(alpha = .94f))))
      .padding(horizontal = 20.dp, vertical = 16.dp),
    content = content,
  )
}

@Composable
internal fun EmptyNote(text: String, modifier: Modifier = Modifier) {
  Box(
    modifier
      .fillMaxWidth()
      .background(NovaTv.Panel.copy(alpha = .6f), RoundedCornerShape(14.dp))
      .padding(horizontal = 24.dp, vertical = 26.dp),
    contentAlignment = Alignment.Center,
  ) { Text(text, color = NovaTv.Mist, fontSize = 15.sp, fontWeight = FontWeight.Medium) }
}

/* -------------------------------------------------------------------- input */

@Composable
internal fun NovaInput(
  label: String,
  value: String,
  onValueChange: (String) -> Unit,
  modifier: Modifier = Modifier,
  password: Boolean = false,
  placeholder: String = "",
) {
  var focused by remember { mutableStateOf(false) }
  Column(modifier = modifier) {
    if (label.isNotBlank()) Text(label, color = NovaTv.Mist, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 6.dp))
    BasicTextField(
      value = value,
      onValueChange = onValueChange,
      singleLine = true,
      textStyle = TextStyle(color = NovaTv.Paper, fontSize = 15.sp),
      visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
      modifier = Modifier
        .fillMaxWidth()
        .onFocusChanged { focused = it.isFocused }
        .background(if (focused) NovaTv.Panel2 else NovaTv.Panel, RoundedCornerShape(12.dp))
        .border(if (focused) 2.dp else 1.dp, if (focused) NovaTv.Gold else NovaTv.Line, RoundedCornerShape(12.dp))
        .padding(horizontal = 14.dp, vertical = 12.dp),
      decorationBox = { inner ->
        if (value.isEmpty()) Text(placeholder.ifBlank { label }, color = NovaTv.Mist2, fontSize = 15.sp)
        inner()
      },
    )
  }
}

/* --------------------------------------------------------------- brand mark */

@Composable
internal fun NovaLogo(size: Dp = 40.dp, showName: Boolean = true, nameSize: Int = 20) {
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
    androidx.compose.foundation.Image(
      painter = androidx.compose.ui.res.painterResource(R.drawable.nova_tv_icon),
      contentDescription = null,
      contentScale = ContentScale.Fit,
      modifier = Modifier.size(size).clip(RoundedCornerShape(size * .28f)),
    )
    if (showName) Text("⁦+Nova⁩", color = NovaTv.Paper, fontSize = nameSize.sp, fontWeight = FontWeight.Black)
  }
}

@Composable
internal fun Dot(color: Color, size: Dp = 6.dp) {
  Box(Modifier.size(size).background(color, CircleShape))
}

@Composable
internal fun HSpace(width: Dp) = Spacer(Modifier.width(width))

@Composable
internal fun VSpace(height: Dp) = Spacer(Modifier.height(height))

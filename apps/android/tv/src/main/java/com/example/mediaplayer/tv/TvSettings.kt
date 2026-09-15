package com.example.mediaplayer.tv

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExitToApp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import kotlinx.coroutines.delay
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text

@Composable
internal fun SettingsScreen(
  status: String,
  arabic: Boolean,
  reducedVisuals: Boolean,
  lowRamDevice: Boolean,
  onLanguageChange: () -> Unit,
  onReducedVisualsChange: (Boolean) -> Unit,
  onRefresh: () -> Unit,
  onDisconnect: () -> Unit,
) {
  val firstFocus = remember { FocusRequester() }
  LaunchedEffect(Unit) { delay(150); runCatching { firstFocus.requestFocus() } }
  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
    ScreenHeader(title = if (arabic) "الإعدادات" else "Settings", subtitle = status)
    Row(Modifier.padding(start = NovaTv.ContentStart, end = 40.dp, bottom = 32.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(14.dp)) {
      SettingsCard(if (arabic) "اللغة" else "Language", if (arabic) "لغة الواجهة على هذا التلفاز." else "Interface language on this TV.") {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.background(NovaTv.Ink2, CircleShape).padding(4.dp)) {
          ChoicePill("العربية", arabic, Modifier.focusRequester(firstFocus)) { if (!arabic) onLanguageChange() }
          ChoicePill("English", !arabic) { if (arabic) onLanguageChange() }
        }
      }
      SettingsCard(
        if (arabic) "الأغلفة والأداء" else "Artwork & performance",
        if (arabic) {
          if (lowRamDevice) "صنّف أندرويد هذا التلفاز كجهاز بذاكرة منخفضة، لذا تُخزَّن الأغلفة في الذاكرة بقدر أقل. فعّل الوضع الخفيف فقط إذا تباطأ التصفح." else "تُحمّل الأغلفة بحجمها الظاهر فقط. يعطّل الوضع الخفيف الصور البعيدة على الأجهزة الضعيفة."
        } else if (lowRamDevice) "Android identifies this as a low-memory TV, so covers are cached more conservatively. Turn on Reduced visuals only if browsing stutters." else "Covers are decoded at their on-screen size. Reduced visuals turns remote artwork off on weaker hardware.",
      ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.background(NovaTv.Ink2, CircleShape).padding(4.dp)) {
          ChoicePill(if (arabic) "أغلفة محسّنة" else "Optimized covers", !reducedVisuals) { onReducedVisualsChange(false) }
          ChoicePill(if (arabic) "الوضع الخفيف" else "Reduced visuals", reducedVisuals) { onReducedVisualsChange(true) }
        }
      }
      }
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(14.dp)) {
      SettingsCard(if (arabic) "المكتبة والاتصال" else "Library & connection", if (arabic) "حدّث قائمة الحزم من المزوّد أو سجّل الخروج من هذا التلفاز." else "Refresh the package index from your provider, or sign out of this TV.") {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
          NovaButton(if (arabic) "تحديث المكتبة" else "Refresh library", icon = Icons.Filled.Refresh, onClick = onRefresh)
          NovaButton(if (arabic) "تسجيل الخروج" else "Sign out", icon = Icons.Filled.ExitToApp, onClick = onDisconnect)
        }
      }
      SettingsCard(if (arabic) "التنقل بالريموت" else "Remote guide", "") {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          GuideRow("OK", if (arabic) "تشغيل / فتح" else "Play / open", arabic)
          GuideRow(if (arabic) "ضغطة مطوّلة" else "Long press", if (arabic) "حفظ في قائمتي أو إزالته" else "Save to / remove from My list", arabic)
          GuideRow(if (arabic) "→ في البث المباشر" else "→ in Live TV", if (arabic) "ملء الشاشة" else "Full screen", arabic)
          GuideRow(if (arabic) "رجوع" else "Back", if (arabic) "القسم السابق · المشغّل المصغّر عند الخروج من ملء الشاشة" else "Previous section · mini-player when leaving full screen", arabic)
        }
      }
      Text("⁦+Nova⁩ TV", color = NovaTv.Mist2, fontSize = 11.sp, modifier = Modifier.padding(start = 4.dp))
      }
    }
  }
}

@Composable
private fun SettingsCard(title: String, body: String, content: @Composable () -> Unit) {
  GlassPanel(Modifier.fillMaxWidth()) {
    Text(title, color = NovaTv.Gold, fontSize = 14.sp, fontWeight = FontWeight.Black)
    if (body.isNotBlank()) Text(body, color = NovaTv.Mist, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 4.dp, bottom = 12.dp))
    else Spacer(Modifier.height(10.dp))
    content()
  }
}

@Composable
private fun ChoicePill(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = onClick,
    modifier = modifier,
    shape = CircleShape,
    focusedScale = 1.03f,
    containerColor = if (selected) NovaTv.Gold else Color.Transparent,
    focusedContainerColor = if (selected) NovaTv.GoldHi else Color.White,
    borderColor = NovaTv.Gold,
    borderWidth = 2.dp,
    onFocusChanged = { focused = it },
  ) {
    Text(
      label,
      color = if (selected || focused) NovaTv.GoldInk else NovaTv.Paper,
      fontSize = 13.sp,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp),
    )
  }
}

@Composable
private fun GuideRow(key: String, meaning: String, arabic: Boolean) {
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    Text(key, color = NovaTv.Paper, fontSize = 12.sp, fontWeight = FontWeight.Black, modifier = Modifier.width(150.dp).background(Color.White.copy(alpha = .08f), CircleShape).padding(horizontal = 12.dp, vertical = 5.dp))
    Text(meaning, color = NovaTv.Mist, fontSize = 13.sp)
  }
}

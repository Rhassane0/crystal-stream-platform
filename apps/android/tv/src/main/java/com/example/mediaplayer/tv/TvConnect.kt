package com.example.mediaplayer.tv

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text
import kotlinx.coroutines.delay

/**
 * Sign-in: cinematic left panel with the brand, a card on the right with
 * three ways in (+Nova account / Xtream / M3U). Same callbacks as before.
 */
@Composable
internal fun ConnectScreen(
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
  // "account" | "xtream" | "m3u"
  var tab by remember { mutableStateOf(if (host.isNotBlank() || username.isNotBlank()) "xtream" else if (m3uUrl.isNotBlank()) "m3u" else "account") }
  var attempted by remember { mutableStateOf(false) }
  val primaryFocus = remember { FocusRequester() }
  LaunchedEffect(tab) { delay(120); runCatching { primaryFocus.requestFocus() } }
  val isError = status.contains("failed", true) || status.contains("offline", true) || status.contains("error", true) || status.contains("تعذر") || status.contains("خطأ")

  Row(Modifier.fillMaxSize().background(NovaTv.Ink)) {
    // Brand panel
    Box(Modifier.weight(.46f).fillMaxHeight()) {
      androidx.compose.foundation.Image(
        painter = androidx.compose.ui.res.painterResource(R.drawable.nova_tv_banner),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        alpha = .35f,
        modifier = Modifier.fillMaxSize(),
      )
      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(NovaTv.Ink.copy(alpha = .2f), NovaTv.Ink.copy(alpha = .6f), NovaTv.Ink))))
      Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(startToEnd(listOf(Color.Transparent, Color.Transparent, NovaTv.Ink)))))
      Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(NovaTv.Gold.copy(alpha = .18f), Color.Transparent), center = androidx.compose.ui.geometry.Offset(200f, 900f), radius = 800f)))
      Column(Modifier.align(Alignment.BottomStart).padding(start = 56.dp, bottom = 56.dp, end = 30.dp)) {
        NovaLogo(size = 64.dp, showName = false)
        Text("⁦+Nova⁩", color = NovaTv.Paper, fontSize = 44.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(top = 16.dp))
        Text(
          if (arabic) "مكتبتك مصممة للشاشة الكبيرة" else "Your library, tuned for the big screen",
          color = NovaTv.Mist, fontSize = 16.sp, modifier = Modifier.padding(top = 6.dp),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 18.dp)) {
          MetaChip(if (arabic) "بث مباشر" else "LIVE TV"); MetaChip(if (arabic) "أفلام" else "MOVIES"); MetaChip(if (arabic) "مسلسلات" else "SERIES"); MetaChip("4K", gold = true)
        }
      }
      Box(Modifier.align(Alignment.TopStart).padding(start = 56.dp, top = 30.dp)) {
        NovaButton(if (arabic) "English" else "العربية", compact = true, onClick = onLanguageChange)
      }
    }

    // Form panel
    Column(
      Modifier.weight(.54f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(start = 24.dp, end = 64.dp, top = 40.dp, bottom = 40.dp),
      verticalArrangement = Arrangement.Center,
    ) {
      Text(if (arabic) "مرحباً بعودتك" else "Welcome back", color = NovaTv.Paper, fontSize = 30.sp, fontWeight = FontWeight.Black)
      Text(
        if (arabic) "سجّل الدخول بحساب +Nova أو اربط قائمتك مباشرة." else "Sign in with your +Nova account, or connect your own playlist.",
        color = NovaTv.Mist, fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp, bottom = 18.dp),
      )
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.background(NovaTv.Panel, CircleShape).padding(4.dp)) {
        TabPill(if (arabic) "حساب +Nova" else "+Nova account", tab == "account") { tab = "account"; onPreviewModeChange("xtream") }
        TabPill("Xtream", tab == "xtream") { tab = "xtream"; onPreviewModeChange("xtream") }
        TabPill("M3U", tab == "m3u") { tab = "m3u"; onPreviewModeChange("m3u") }
      }
      GlassPanel(Modifier.fillMaxWidth().padding(top = 16.dp)) {
        when (tab) {
          "account" -> {
            NovaInput(if (arabic) "البريد الإلكتروني" else "Email", accountEmail, onAccountEmailChange, placeholder = "name@example.com")
            NovaInput(if (arabic) "كلمة المرور" else "Password", accountPassword, onAccountPasswordChange, Modifier.padding(top = 12.dp), password = true, placeholder = "••••••••")
            Text(if (arabic) "نفس الحساب المستخدم على الموقع وتطبيق الهاتف." else "The same account as the website and the phone app.", color = NovaTv.Mist2, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
          }
          "xtream" -> {
            NovaInput(if (arabic) "رابط الخادم" else "Server URL", host, onHostChange, placeholder = "http://provider.example:8080")
            NovaInput(if (arabic) "اسم المستخدم" else "Username", username, onUsernameChange, Modifier.padding(top = 12.dp))
            NovaInput(if (arabic) "كلمة المرور" else "Password", password, onPasswordChange, Modifier.padding(top = 12.dp), password = true)
          }
          else -> {
            NovaInput(if (arabic) "رابط M3U" else "M3U URL", m3uUrl, onM3uUrlChange, placeholder = "https://provider.example/playlist.m3u")
            Text(if (arabic) "تبقى بيانات المزوّد على هذا الجهاز ولا تمرّ عبر خوادم +Nova." else "Provider credentials stay on this device; they never pass through +Nova servers.", color = NovaTv.Mist2, fontSize = 12.sp, modifier = Modifier.padding(top = 10.dp))
          }
        }
        if (attempted || tab == "account") {
          Text(status, color = if (isError) Color(0xFFFFA7A7) else NovaTv.Mist, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 14.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 16.dp)) {
          NovaButton(
            label = when (tab) {
              "account" -> if (arabic) "تسجيل الدخول" else "Sign in"
              "xtream" -> if (arabic) "اتصال Xtream" else "Connect Xtream"
              else -> if (arabic) "تحميل القائمة" else "Load playlist"
            },
            icon = Icons.Filled.PlayArrow,
            primary = true,
            enabled = !loading,
            onClick = { attempted = true; if (tab == "account") onRefresh() else onLoadPreview() },
            modifier = Modifier.focusRequester(primaryFocus),
          )
          if (loading) CircularProgressIndicator(color = NovaTv.Gold, modifier = Modifier.size(22.dp))
        }
      }
      Spacer(Modifier.height(10.dp))
      Text(if (arabic) "⁦+Nova⁩ TV" else "+Nova TV", color = NovaTv.Mist2, fontSize = 11.sp, modifier = Modifier.padding(top = 10.dp))
    }
  }
}

@Composable
private fun TabPill(label: String, selected: Boolean, onClick: () -> Unit) {
  var focused by remember { mutableStateOf(false) }
  FocusSurface(
    onClick = onClick,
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
      modifier = Modifier.padding(horizontal = 18.dp, vertical = 9.dp),
    )
  }
}

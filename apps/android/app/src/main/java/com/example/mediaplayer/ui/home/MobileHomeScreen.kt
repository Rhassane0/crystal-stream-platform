package com.example.mediaplayer.ui.home

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Devices
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.mediaplayer.R
import com.example.mediaplayer.theme.MediaPlayerTheme

private enum class AppLanguage { ARABIC, ENGLISH }

private data class MobileCopy(
  val greeting: String,
  val title: String,
  val subtitle: String,
  val activeLabel: String,
  val subscribeNow: String,
  val subscribeHint: String,
  val loginTitle: String,
  val loginHint: String,
  val username: String,
  val password: String,
  val host: String,
  val signIn: String,
  val otherMethods: String,
  val methods: List<Pair<String, String>>,
  val viewOnly: String,
  val home: String,
  val content: String,
  val account: String,
)

private val arabicCopy = MobileCopy(
  greeting = "أهلاً بك في N Player",
  title = "سجّل الدخول وابدأ المشاهدة",
  subtitle = "استخدم بيانات اشتراك IPTV التي استلمتها بعد الشراء للوصول إلى القنوات والأفلام المخصصة لك.",
  activeLabel = "مشغّل سريع وآمن لجهاز واحد",
  subscribeNow = "اشترك الآن من الموقع",
  subscribeHint = "ليس لديك اشتراك؟ اختر خطتك واستلم بيانات الدخول عبر البريد أو واتساب.",
  loginTitle = "تسجيل الدخول إلى اشتراكك",
  loginHint = "أدخل اسم المستخدم وكلمة المرور ورابط الخادم.",
  username = "اسم المستخدم",
  password = "كلمة المرور",
  host = "رابط الخادم (Host)",
  signIn = "دخول ومشاهدة",
  otherMethods = "طرق الدخول الأخرى",
  methods = listOf(
    "رابط M3U" to "استخدم الرابط الذي استلمته مع الاشتراك",
    "رابط دخول مباشر" to "افتح رابط الحساب المخصص لجهازك",
  ),
  viewOnly = "المحتوى يخصصه المشرف. لا يمكن إضافة أو تعديل قوائم التشغيل داخل التطبيق.",
  home = "الدخول",
  content = "المحتوى",
  account = "الحساب",
)

private val englishCopy = MobileCopy(
  greeting = "Welcome to N Player",
  title = "Sign in and start watching",
  subtitle = "Use the IPTV subscription credentials delivered after purchase to access the channels and movies assigned to you.",
  activeLabel = "Fast, secure player for one device",
  subscribeNow = "Subscribe on the website",
  subscribeHint = "No subscription yet? Choose a plan and receive your credentials by email or WhatsApp.",
  loginTitle = "Sign in to your subscription",
  loginHint = "Enter your username, password and server host.",
  username = "Username",
  password = "Password",
  host = "Server host",
  signIn = "Sign in and watch",
  otherMethods = "Other sign-in methods",
  methods = listOf(
    "M3U URL" to "Use the link delivered with your subscription",
    "Direct login URL" to "Open the account link assigned to your device",
  ),
  viewOnly = "Content is assigned by the administrator. Playlists cannot be added or edited inside the app.",
  home = "Sign in",
  content = "Content",
  account = "Account",
)

@Composable
fun MobileHomeScreen(modifier: Modifier = Modifier) {
  var language by remember { mutableStateOf(AppLanguage.ARABIC) }
  MobileHomeContent(language, { language = it }, modifier)
}

@Composable
private fun MobileHomeContent(language: AppLanguage, onLanguageChange: (AppLanguage) -> Unit, modifier: Modifier = Modifier) {
  val copy = if (language == AppLanguage.ARABIC) arabicCopy else englishCopy
  val direction = if (language == AppLanguage.ARABIC) LayoutDirection.Rtl else LayoutDirection.Ltr
  CompositionLocalProvider(LocalLayoutDirection provides direction) {
    Scaffold(modifier = modifier, containerColor = MaterialTheme.colorScheme.background, bottomBar = { BottomNavigation(copy) }) { padding ->
      LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
      ) {
        item { Header(language, onLanguageChange) }
        item { Hero(copy) }
        item { SubscribeCard(copy) }
        item { LoginCard(copy) }
        item { Text(copy.otherMethods, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold) }
        items(copy.methods.size) { index -> LoginMethodCard(index + 1, copy.methods[index].first, copy.methods[index].second) }
        item { Spacer(Modifier.height(8.dp)) }
      }
    }
  }
}

@Composable
private fun Header(language: AppLanguage, onLanguageChange: (AppLanguage) -> Unit) {
  Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      Image(
        painter = painterResource(R.drawable.brand_logo),
        contentDescription = "N Player",
        modifier = Modifier.size(46.dp).clip(RoundedCornerShape(13.dp)),
        contentScale = ContentScale.Crop,
      )
      Spacer(Modifier.width(10.dp))
      Text("N PLAYER", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
    }
    Surface(color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = RoundedCornerShape(12.dp)) {
      Row(Modifier.padding(3.dp)) {
        LanguageButton("ع", language == AppLanguage.ARABIC) { onLanguageChange(AppLanguage.ARABIC) }
        LanguageButton("EN", language == AppLanguage.ENGLISH) { onLanguageChange(AppLanguage.ENGLISH) }
      }
    }
  }
}

@Composable
private fun LanguageButton(label: String, selected: Boolean, onClick: () -> Unit) {
  Surface(
    modifier = Modifier.clip(RoundedCornerShape(9.dp)).clickable(onClick = onClick),
    color = if (selected) MaterialTheme.colorScheme.primary else Color.Transparent,
    shape = RoundedCornerShape(9.dp),
  ) { Text(label, Modifier.padding(horizontal = 11.dp, vertical = 7.dp), if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, fontWeight = FontWeight.Bold) }
}

@Composable
private fun Hero(copy: MobileCopy) {
  Column(Modifier.padding(top = 12.dp)) {
    Text(copy.greeting, color = MaterialTheme.colorScheme.secondary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    Text(copy.title, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Black)
    Text(copy.subtitle, Modifier.padding(top = 10.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, lineHeight = 23.sp)
    Row(Modifier.padding(top = 15.dp), verticalAlignment = Alignment.CenterVertically) {
      Box(Modifier.size(8.dp).clip(CircleShape).background(MaterialTheme.colorScheme.secondary))
      Spacer(Modifier.width(8.dp)); Text(copy.activeLabel, color = MaterialTheme.colorScheme.secondary, fontSize = 11.sp)
    }
  }
}

@Composable
private fun SubscribeCard(copy: MobileCopy) {
  Card(onClick = { }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
    Row(Modifier.fillMaxWidth().padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
      Column(Modifier.weight(1f)) {
        Text(copy.subscribeNow, color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold)
        Text(copy.subscribeHint, Modifier.padding(top = 5.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 18.sp)
      }
      Text("↗", color = MaterialTheme.colorScheme.secondary, fontSize = 24.sp)
    }
  }
}

@Composable
private fun LoginCard(copy: MobileCopy) {
  var username by remember { mutableStateOf("") }; var password by remember { mutableStateOf("") }; var host by remember { mutableStateOf("") }
  Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(25.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer), border = CardDefaults.outlinedCardBorder()) {
    Column(Modifier.padding(20.dp)) {
      Text(copy.loginTitle, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
      Text(copy.loginHint, Modifier.padding(top = 7.dp, bottom = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, lineHeight = 21.sp)
      LoginField(username, { username = it }, copy.username)
      LoginField(password, { password = it }, copy.password, Modifier.padding(top = 10.dp))
      LoginField(host, { host = it }, copy.host, Modifier.padding(top = 10.dp))
      Button(onClick = {}, modifier = Modifier.fillMaxWidth().padding(top = 12.dp).height(52.dp), shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)) { Text(copy.signIn, fontWeight = FontWeight.Bold) }
      Text(copy.viewOnly, Modifier.padding(top = 13.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 17.sp)
    }
  }
}

@Composable
private fun LoginField(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
  OutlinedTextField(
    value = value, onValueChange = onChange, modifier = modifier.fillMaxWidth(), placeholder = { Text(placeholder) }, singleLine = true, shape = RoundedCornerShape(14.dp),
    colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = MaterialTheme.colorScheme.outline),
  )
}

@Composable
private fun LoginMethodCard(number: Int, title: String, description: String) {
  Card(onClick = {}, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
    Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
      Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = RoundedCornerShape(12.dp)) { Text("0$number", Modifier.padding(horizontal = 12.dp, vertical = 10.dp), color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold) }
      Column(Modifier.weight(1f).padding(horizontal = 13.dp)) { Text(title, fontWeight = FontWeight.SemiBold); Text(description, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
      Text("‹", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 27.sp)
    }
  }
}

@Composable
private fun BottomNavigation(copy: MobileCopy) {
  Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
      NavigationItem("●", copy.home, true); NavigationItem("▦", copy.content, false); NavigationItem("○", copy.account, false)
    }
  }
}

@Composable
private fun NavigationItem(icon: String, label: String, selected: Boolean) {
  Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.width(82.dp)) {
    Text(icon, color = if (selected) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant)
    Text(label, Modifier.padding(top = 3.dp), color = if (selected) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center)
  }
}

@Preview(name = "Arabic · default", locale = "ar", showBackground = true, showSystemUi = true, device = Devices.PIXEL_7)
@Composable private fun ArabicMobilePreview() { MediaPlayerTheme(darkTheme = true, dynamicColor = false) { MobileHomeContent(AppLanguage.ARABIC, {}) } }

@Preview(name = "English", locale = "en", showBackground = true, showSystemUi = true, device = Devices.PIXEL_7)
@Composable private fun EnglishMobilePreview() { MediaPlayerTheme(darkTheme = true, dynamicColor = false) { MobileHomeContent(AppLanguage.ENGLISH, {}) } }

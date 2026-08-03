package com.example.mediaplayer.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkColorScheme = darkColorScheme(
  primary = Gold,
  onPrimary = Color(0xFF151B25),
  primaryContainer = Color(0xFF302D24),
  secondary = GoldLight,
  background = Night,
  surface = NightSurface,
  surfaceContainerLow = Color(0xFF121E2E),
  surfaceContainer = NightSurface,
  surfaceContainerHigh = NightSurfaceHigh,
  onBackground = Color(0xFFF5F3FA),
  onSurface = Color(0xFFF5F3FA),
  onSurfaceVariant = Muted,
  outline = Color(0xFF354257),
)

private val LightColorScheme =
  lightColorScheme(
    primary = Gold,
    secondary = Color(0xFF8A6A20),
    background = DaySurface,
    surface = Color.White,
    onPrimary = Color.White,
  )

@Composable
fun MediaPlayerTheme(
  darkTheme: Boolean = true,
  dynamicColor: Boolean = false,
  content: @Composable () -> Unit,
) {
  val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

  MaterialTheme(colorScheme = colorScheme, typography = Typography, content = content)
}

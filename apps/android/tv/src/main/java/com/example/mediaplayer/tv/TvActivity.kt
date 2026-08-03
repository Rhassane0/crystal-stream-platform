package com.example.mediaplayer.tv

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Card
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import com.mediaplayer.core.model.LoginMethod

class TvActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContent {
      MaterialTheme {
        Column(
          modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF080B12))
            .padding(horizontal = 56.dp, vertical = 44.dp),
          verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
          Text("Media Player", style = MaterialTheme.typography.displayMedium)
          Text("Activate this TV or connect a playlist", style = MaterialTheme.typography.titleLarge)
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
          ) {
            LoginMethod.entries.take(3).forEach { method ->
              Card(
                onClick = { },
                modifier = Modifier.weight(1f),
              ) {
                Text(
                  text = method.label(),
                  modifier = Modifier.padding(horizontal = 20.dp, vertical = 28.dp),
                  style = MaterialTheme.typography.titleMedium,
                )
              }
            }
          }
        }
      }
    }
  }
}

private fun LoginMethod.label() = when (this) {
  LoginMethod.ACTIVATION_CODE -> "Activation code"
  LoginMethod.XTREAM -> "Username & host"
  LoginMethod.M3U -> "M3U playlist"
  LoginMethod.DIRECT_URL -> "Direct URL"
}

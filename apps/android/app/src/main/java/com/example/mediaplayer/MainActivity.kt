package com.example.mediaplayer

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.example.mediaplayer.device.DeviceIdentityProvider
import com.mediaplayer.core.model.DeviceBootstrapRequest
import com.mediaplayer.core.model.DeviceSessionRequest
import com.mediaplayer.core.network.ApiException
import com.mediaplayer.core.network.BackendApiClient
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
  private lateinit var webView: WebView
  private val mainHandler = Handler(Looper.getMainLooper())
  private val networkExecutor = Executors.newSingleThreadExecutor()
  private val api by lazy { BackendApiClient("http://10.0.2.2:3002", allowLocalHttp = true) }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val deviceIdentity = DeviceIdentityProvider.fromContext(this)

    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowCompat.getInsetsController(window, window.decorView).run {
      hide(WindowInsetsCompat.Type.systemBars())
      systemBarsBehavior =
        androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    webView = WebView(this).apply {
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
      setBackgroundColor(Color.rgb(7, 14, 26))
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      settings.allowFileAccess = true
      settings.allowContentAccess = true
      settings.mediaPlaybackRequiresUserGesture = false
      webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String) {
          super.onPageFinished(view, url)
          view.evaluateJavascript(
            "window.setDeviceIdentity('${deviceIdentity.virtualMac}', '${deviceIdentity.deviceKey}')",
            null,
          )
        }
      }
      loadUrl("file:///android_asset/crystal_stream_mobile.html")
    }

    setContentView(webView)
    registerAndWatchActivation(deviceIdentity.installationId, deviceIdentity.virtualMac, deviceIdentity.deviceKey)

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (webView.canGoBack()) webView.goBack() else finish()
      }
    })
  }

  override fun onDestroy() {
    mainHandler.removeCallbacksAndMessages(null)
    networkExecutor.shutdownNow()
    webView.destroy()
    super.onDestroy()
  }

  private fun registerAndWatchActivation(installationId: String, virtualMac: String, deviceKey: String) {
    networkExecutor.execute {
      try {
        api.bootstrapDevice(
          DeviceBootstrapRequest(
            installationId = installationId,
            platform = "android",
            name = Build.MODEL.ifBlank { "Android device" },
            appVersion = packageManager.getPackageInfo(packageName, 0).versionName,
            osVersion = Build.VERSION.RELEASE,
          ),
        )
        showActivationState("waiting")
        pollForSession(virtualMac, deviceKey)
      } catch (_: Exception) {
        showActivationState("offline")
        mainHandler.postDelayed(
          {
            if (!networkExecutor.isShutdown) {
              registerAndWatchActivation(installationId, virtualMac, deviceKey)
            }
          },
          10_000,
        )
      }
    }
  }

  private fun pollForSession(virtualMac: String, deviceKey: String) {
    if (networkExecutor.isShutdown) return
    try {
      api.issueDeviceSession(DeviceSessionRequest(virtualMac, deviceKey))
      showActivationState("active")
    } catch (error: ApiException) {
      if (error.statusCode == 401) {
        showActivationState("waiting")
        mainHandler.postDelayed({ networkExecutor.execute { pollForSession(virtualMac, deviceKey) } }, 5_000)
      } else {
        showActivationState("offline")
      }
    } catch (_: Exception) {
      showActivationState("offline")
      mainHandler.postDelayed({ networkExecutor.execute { pollForSession(virtualMac, deviceKey) } }, 10_000)
    }
  }

  private fun showActivationState(state: String) {
    mainHandler.post {
      if (::webView.isInitialized) webView.evaluateJavascript(
        "window.setActivationState && window.setActivationState('$state')",
        null,
      )
    }
  }
}

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
}

android {
  namespace = "com.example.mediaplayer.tv"
  compileSdk = 37

  defaultConfig {
    applicationId = "com.example.mediaplayer.tv"
    minSdk = 26
    targetSdk = 37
    versionCode = 1
    versionName = "1.0"
    manifestPlaceholders["usesCleartextTraffic"] = true
    val apiUrl = providers.gradleProperty("CRYSTAL_API_URL").orElse("http://10.0.2.2:3002").get()
    val supabaseUrl = providers.gradleProperty("CRYSTAL_SUPABASE_URL")
      .orElse(providers.environmentVariable("SUPABASE_URL")).getOrElse("")
    val supabasePublishableKey = providers.gradleProperty("CRYSTAL_SUPABASE_PUBLISHABLE_KEY")
      .orElse(providers.environmentVariable("SUPABASE_PUBLISHABLE_KEY")).getOrElse("")
    require(supabaseUrl.isNotBlank() && supabasePublishableKey.isNotBlank()) {
      "Android TV auth requires CRYSTAL_SUPABASE_URL and CRYSTAL_SUPABASE_PUBLISHABLE_KEY"
    }
    val stagingPreviewKey = providers.gradleProperty("CRYSTAL_STAGING_PREVIEW_KEY").orElse("").get()
    buildConfigField("String", "API_URL", "\"$apiUrl\"")
    buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
    buildConfigField("String", "SUPABASE_PUBLISHABLE_KEY", "\"$supabasePublishableKey\"")
    buildConfigField("String", "STAGING_PREVIEW_KEY", "\"$stagingPreviewKey\"")
  }

  buildTypes {
    debug { manifestPlaceholders["usesCleartextTraffic"] = true }
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    compose = true
    buildConfig = true
  }
}

kotlin { jvmToolchain(17) }

dependencies {
  implementation(project(":core:model"))
  implementation(project(":core:network"))
  implementation(project(":core:player"))
  implementation(project(":core:catalog"))

  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  implementation(libs.androidx.activity.compose)
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.coil.compose)
  implementation(libs.coil.network.okhttp)
  implementation(libs.tv.material)
  implementation(libs.media3.ui)
  implementation(libs.media3.ui.compose.material3)
  debugImplementation(libs.androidx.compose.ui.tooling)
}

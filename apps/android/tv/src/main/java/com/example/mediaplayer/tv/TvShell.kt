package com.example.mediaplayer.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text
import com.mediaplayer.core.model.CatalogCategory
import com.mediaplayer.core.model.CatalogItem
import com.mediaplayer.core.model.CatalogSnapshot
import com.mediaplayer.core.network.BackendApiClient
import com.mediaplayer.core.player.MediaPlayerEngine

/**
 * Everything after sign-in: the section content with the sidebar floating
 * over it. Series detail and the full-screen player are rendered above this
 * by TvPlayerApp, so they never show the sidebar.
 */
@Composable
internal fun TvShell(
  arabic: Boolean,
  savedCovers: Map<String, String>,
  searchQuery: String,
  searchResults: List<CatalogItem>,
  searching: Boolean,
  onSearchQueryChange: (String) -> Unit,
  onOpenCategory: (CatalogCategory) -> Unit,
  onLanguageChange: () -> Unit,
  screen: TvScreen,
  catalog: CatalogSnapshot?,
  selectedCategory: String?,
  status: String,
  loading: Boolean,
  loadingCategory: String?,
  favoriteIds: Set<String>,
  recentCategoryKeys: List<String>,
  recentItems: List<CatalogItem>,
  playingItem: CatalogItem?,
  playerEngine: MediaPlayerEngine,
  api: BackendApiClient,
  playerSessionToken: String?,
  artworkEnabled: Boolean,
  reducedVisuals: Boolean,
  lowRamDevice: Boolean,
  onReducedVisualsChange: (Boolean) -> Unit,
  onNavigate: (TvScreen) -> Unit,
  onSelectCategory: (CatalogCategory?) -> Unit,
  onPlay: (CatalogItem) -> Unit,
  onPreviewLive: (CatalogItem) -> Unit,
  onExpandLive: (CatalogItem) -> Unit,
  onStopLive: () -> Unit,
  onToggleFavorite: (CatalogItem) -> Unit,
  onPrimePackageCover: (CatalogCategory) -> Unit,
  onPrimeHomeCategory: (CatalogCategory) -> Unit,
  onRefresh: () -> Unit,
  onDisconnect: () -> Unit,
) {
  val liveSplit = screen == TvScreen.LIVE && selectedCategory != null && catalog != null
  // "kind:id" -> cover url: what was persisted plus whatever is loaded now.
  val coverMap = androidx.compose.runtime.remember(savedCovers, catalog?.items) {
    val fromItems = catalog?.items.orEmpty().asSequence()
      .filter { !it.categoryId.isNullOrBlank() && it.logoUrl.isSafeArtworkUrl() }
      .distinctBy { "${it.kind}:${it.categoryId}" }
      .associate { "${it.kind}:${it.categoryId}" to it.logoUrl!! }
    savedCovers + fromItems
  }
  // BACK walks: package -> section -> Home -> leave the app (provider switching lives in Settings).
  val activity = androidx.compose.ui.platform.LocalContext.current as? android.app.Activity
  BackHandler {
    when {
      selectedCategory != null -> onSelectCategory(null)
      screen != TvScreen.HOME -> onNavigate(TvScreen.HOME)
      else -> activity?.finish()
    }
  }
  // The content area remembers its last focused item, so focus handed back
  // from the menu (re-choosing the current section) lands where it was.
  val contentFocus = androidx.compose.runtime.remember { androidx.compose.ui.focus.FocusRequester() }
  Box(Modifier.fillMaxSize().novaGround()) {
    Box(
      Modifier.fillMaxSize()
        .focusRequester(contentFocus)
        .focusRestorer()
        .focusGroup(),
    ) {
      when {
        catalog == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = NovaTv.Gold)
            Text(status, color = NovaTv.Mist, fontSize = 14.sp, modifier = Modifier.padding(top = 14.dp))
          }
        }
        liveSplit -> {
          val packageName = catalog.categories.firstOrNull { it.kind == "live" && it.id == selectedCategory }?.name ?: "Live TV"
          LiveSplitScreen(
            arabic = arabic,
            packageName = packageName,
            channels = catalog.items.filter { it.kind == "live" && it.categoryId == selectedCategory },
            favoriteIds = favoriteIds,
            selectedItem = playingItem?.takeIf { it.kind == "live" },
            engine = playerEngine,
            api = api,
            playerSessionToken = playerSessionToken,
            artworkEnabled = artworkEnabled,
            loading = loadingCategory != null,
            onBack = { onSelectCategory(null) },
            onPreview = onPreviewLive,
            onExpand = onExpandLive,
            onToggleFavorite = onToggleFavorite,
            onStop = onStopLive,
          )
        }
        screen == TvScreen.HOME -> HomeScreen(
          catalog = catalog,
          coverMap = coverMap,
          favoriteIds = favoriteIds,
          recentItems = recentItems,
          recentCategories = recentCategoryKeys.mapNotNull { key -> catalog.categories.firstOrNull { "${it.kind}:${it.id}" == key } },
          artworkEnabled = artworkEnabled,
          arabic = arabic,
          onOpen = onPlay,
          onToggleFavorite = onToggleFavorite,
          onOpenCategory = onOpenCategory,
          onPrimePackageCover = onPrimePackageCover,
          onPrimeHomeCategory = onPrimeHomeCategory,
        )
        screen == TvScreen.SEARCH -> SearchScreen(
          catalog = catalog,
          coverMap = coverMap,
          query = searchQuery,
          providerResults = searchResults,
          searching = searching,
          favoriteIds = favoriteIds,
          artworkEnabled = artworkEnabled,
          arabic = arabic,
          onQueryChange = onSearchQueryChange,
          onOpen = onPlay,
          onOpenCategory = onOpenCategory,
          onToggleFavorite = onToggleFavorite,
          onPrimePackageCover = onPrimePackageCover,
        )
        screen == TvScreen.FAVORITES -> FavoritesScreen(
          items = catalog.items.filter { it.id in favoriteIds }.distinctBy { "${it.kind}:${it.id}" },
          favoriteIds = favoriteIds,
          artworkEnabled = artworkEnabled,
          arabic = arabic,
          onOpen = onPlay,
          onToggleFavorite = onToggleFavorite,
        )
        screen == TvScreen.SETTINGS -> SettingsScreen(
          status, arabic, reducedVisuals, lowRamDevice, onLanguageChange, onReducedVisualsChange, onRefresh, onDisconnect,
        )
        else -> BrowseScreen(
          screen = screen,
          catalog = catalog,
          coverMap = coverMap,
          selectedCategory = selectedCategory,
          loadingCategory = loadingCategory,
          favoriteIds = favoriteIds,
          recentCategoryKeys = recentCategoryKeys,
          artworkEnabled = artworkEnabled,
          arabic = arabic,
          onSelectCategory = onSelectCategory,
          onOpen = onPlay,
          onToggleFavorite = onToggleFavorite,
          onPrimePackageCover = onPrimePackageCover,
        )
      }
    }
    // The live split view owns the whole width (Back returns to the package wall).
    if (!liveSplit && (!loading || catalog != null)) {
      NovaSidebar(
        selected = screen,
        arabic = arabic,
        onNavigate = onNavigate,
        onReselect = { runCatching { contentFocus.requestFocus() } },
        modifier = Modifier.align(Alignment.CenterStart),
      )
    }
  }
}

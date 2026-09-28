/* +Nova — native bridge adapter.
 * This is the ONLY file that calls window.CrystalPlayer.* or defines the
 * window.onX / setX callbacks MainActivity.kt invokes via evaluateJavascript.
 * Every other file talks to `Bridge`, never to `window.CrystalPlayer` or a
 * native callback name directly — that keeps the native contract in one
 * place and makes it easy to verify nothing required is missing.
 */

const Bridge = (function () {
  const state = {
    deviceIdentity: { virtualMac: '', deviceKey: '' },
    personalPlaylistEnabled: true,
    activationState: null,
    catalog: null,          // {provider, managed, categories, items, rails}
    itemsById: new Map(),   // "kind:id" -> item, de-duplicated across pages
    categoryPageState: new Map(), // "kind:categoryId" -> {offset, total, hasMore}
    loadingCategories: new Set(),
    favoriteIds: new Set(),
    playbackProgress: {},   // itemId -> {positionMs, durationMs}
    playerSettings: { autoResume: true },
    currentSeries: null,    // {seriesId, episodes: [...]}
    searchQuery: '',
    searchResults: null,
  };

  const listeners = {
    catalog: [],      // fires on onCatalogLoaded / onCatalogPageLoaded flush
    auth: [],         // fires on logout/onSignedOut
    favorites: [],    // fires whenever favoriteIds changes (either direction)
    progress: [],     // fires on a single item's progress update
    status: [],       // fires on onPlaylistLoadState
    series: [],       // fires on onSeriesLoaded/onSeriesLoadFailed
    seriesError: [],
    categoryError: [],
    searchResult: [],
    searchError: [],
    ended: [],        // fires on onPlaybackEnded (native reached STATE_ENDED)
  };

  function on(channel, fn) { listeners[channel].push(fn); }
  function emit(channel, payload) { listeners[channel].forEach((fn) => { try { fn(payload); } catch (e) { console.error('[Bridge] listener error', channel, e); } }); }

  function itemKey(kind, id) { return kind + ':' + id; }

  function mergeItems(items) {
    (items || []).forEach((item) => {
      if (item && item.id && item.kind) state.itemsById.set(itemKey(item.kind, item.id), item);
    });
  }

  function mergeCategories(categories) {
    if (!state.catalog) state.catalog = { categories: [], items: [], rails: null, managed: true, provider: '' };
    (categories || []).forEach((cat) => {
      const idx = state.catalog.categories.findIndex((c) => c.id === cat.id && c.kind === cat.kind);
      if (idx >= 0) state.catalog.categories[idx] = cat; else state.catalog.categories.push(cat);
    });
  }

  function native() { return typeof CrystalPlayer !== 'undefined' ? CrystalPlayer : null; }

  function callNative(method, ...args) {
    const bridge = native();
    if (bridge && typeof bridge[method] === 'function') {
      try { return bridge[method](...args); } catch (e) { console.error('[Bridge] CrystalPlayer.' + method + ' threw', e); }
    } else {
      console.warn('[Bridge] CrystalPlayer.' + method + ' is not available');
    }
    return undefined;
  }

  /* ---------------------------------------------------------------------
   * Native → JS callbacks (must exist as window.* globals, exact names)
   * ------------------------------------------------------------------- */

  window.setDeviceIdentity = function (virtualMac, deviceKey) {
    state.deviceIdentity = { virtualMac: virtualMac || '', deviceKey: deviceKey || '' };
  };

  window.setNativeCapabilities = function (personalEnabled) {
    state.personalPlaylistEnabled = Boolean(personalEnabled);
  };

  window.setActivationState = function (activationState) {
    // Legacy hook — current login flow never triggers this, kept as a safe no-op.
    state.activationState = activationState || null;
  };

  window.setAuthenticationState = function (authState) {
    emit('status', { kind: 'auth', state: authState });
  };

  function resetToLoggedOut() {
    state.catalog = null;
    state.itemsById = new Map();
    state.categoryPageState = new Map();
    state.loadingCategories = new Set();
    state.favoriteIds = new Set();
    state.playbackProgress = {};
    state.currentSeries = null;
    state.searchResults = null;
    emit('auth', 'signed_out');
  }

  // Pure UI reset — native has ALREADY cleaned up the session server-side by
  // the time this fires. It must NOT call CrystalPlayer.signOut() again (the
  // old app's double-call bug: tapping "sign out" called signOut(), which
  // triggered this same callback, which used to call signOut() a second
  // time). Bridge.signOut() below is the only caller of CrystalPlayer.signOut.
  window.logout = function () { resetToLoggedOut(); };
  window.onSignedOut = function () { resetToLoggedOut(); };

  window.onCatalogLoaded = function (catalog) {
    if (!catalog || !Array.isArray(catalog.items)) {
      emit('status', { kind: 'catalog', state: 'error', message: 'Malformed catalog response.' });
      return;
    }
    state.catalog = {
      provider: catalog.provider || '',
      managed: catalog.managed !== false,
      categories: Array.isArray(catalog.categories) ? catalog.categories.slice() : [],
      items: [],
      rails: catalog.rails || null,
    };
    mergeItems(catalog.items);
    // Prime favorites/progress/settings once, right after the first snapshot —
    // native doesn't push these proactively.
    refreshFavorites();
    refreshProgress();
    refreshPlayerSettings();
    emit('catalog', { reason: 'loaded' });
  };

  let pendingPages = [];
  let pageFlushTimer = null;
  function flushPendingPages() {
    const pages = pendingPages;
    pendingPages = [];
    pageFlushTimer = null;
    pages.forEach((page) => {
      mergeCategories(page.categories);
      mergeItems(page.items);
      const key = itemKey(page.pageKind || '', page.pageCategoryId || 'all');
      state.categoryPageState.set(key, {
        offset: Number(page.offset) || 0,
        total: Number(page.total) || 0,
        hasMore: Boolean(page.hasMore),
      });
      state.loadingCategories.delete(key);
    });
    emit('catalog', { reason: 'page', pages });
  }

  window.onCatalogPageLoaded = function (page) {
    if (!page) return;
    pendingPages.push(page);
    if (pageFlushTimer) clearTimeout(pageFlushTimer);
    pageFlushTimer = setTimeout(flushPendingPages, 120);
  };

  window.onCatalogPageFailed = function (message) {
    // We don't know which key failed from the message alone; clear every
    // in-flight flag so a stuck "loading" state can't linger indefinitely.
    state.loadingCategories.clear();
    emit('status', { kind: 'category', state: 'error', message: message || '' });
  };

  window.onCatalogSearchLoaded = function (result, query) {
    if (!result || normalize(query) !== normalize(state.searchQuery)) return;
    mergeItems(result.items);
    state.searchResults = result;
    emit('searchResult', result);
  };

  window.onCatalogSearchFailed = function (message) {
    emit('searchError', message || '');
  };

  window.onSeriesLoaded = function (seriesId, episodes) {
    const parent = state.itemsById.get(itemKey('series', seriesId));
    const mapped = (episodes || []).map((ep) => ({
      id: ep.id,
      title: ep.title,
      season: Number(ep.season) || 1,
      episode: Number(ep.episode) || 0,
      description: ep.description || '',
      logoUrl: parent ? parent.logoUrl : null,
    }));
    state.currentSeries = { seriesId, parent, episodes: mapped };
    emit('series', state.currentSeries);
  };

  window.onSeriesLoadFailed = function () {
    emit('seriesError', true);
  };

  function applyFavoriteState(key, selected) {
    if (selected) state.favoriteIds.add(key); else state.favoriteIds.delete(key);
    emit('favorites', { key, selected });
  }

  // Native's own player chrome has its own favorite button; this keeps the
  // WebView's favorite state in sync with taps that happen there.
  window.onNativeFavoriteChanged = function (key, selected) {
    applyFavoriteState(key, Boolean(selected));
  };

  // Native reached the end of the stream (distinct from the user closing the
  // player near the end, which only clears the resume position).
  window.onPlaybackEnded = function (itemId, kind) {
    emit('ended', { itemId: String(itemId || ''), kind: kind || '' });
  };

  window.onPlaybackProgressUpdated = function (itemId, positionMs, durationMs) {
    const duration = Number(durationMs) || 0;
    if (duration <= 0) delete state.playbackProgress[itemId];
    else state.playbackProgress[itemId] = { positionMs: Number(positionMs) || 0, durationMs: duration };
    emit('progress', { itemId });
  };

  window.onPlaylistLoadState = function (loadState, message) {
    emit('status', { kind: 'playlist', state: loadState, message: message || '' });
  };

  /* ---------------------------------------------------------------------
   * JS → native calls
   * ------------------------------------------------------------------- */

  function normalize(value) { return (value || '').trim().toLowerCase(); }

  function refreshFavorites() {
    try {
      const raw = callNative('getFavoriteIds');
      const list = raw ? JSON.parse(raw) : [];
      state.favoriteIds = new Set(Array.isArray(list) ? list : []);
    } catch (e) { console.error('[Bridge] getFavoriteIds parse failed', e); }
  }

  function refreshProgress() {
    try {
      const raw = callNative('getPlaybackProgress');
      state.playbackProgress = raw ? JSON.parse(raw) : {};
    } catch (e) { console.error('[Bridge] getPlaybackProgress parse failed', e); }
  }

  function refreshPlayerSettings() {
    try {
      const raw = callNative('getPlayerSettings');
      state.playerSettings = raw ? JSON.parse(raw) : { autoResume: true };
    } catch (e) { console.error('[Bridge] getPlayerSettings parse failed', e); }
  }

  let searchDebounce = null;

  return {
    state,
    on,

    setLanguage(lang) { callNative('setAppLanguage', lang); },

    signOut() { callNative('signOut'); }, // logout() callback performs the actual UI transition

    signIn(email, password, rememberMe) {
      if (!email || !email.trim() || !password) {
        emit('status', { kind: 'playlist', state: 'error', message: 'missing-fields' });
        return;
      }
      callNative('signIn', email.trim(), password, Boolean(rememberMe));
    },

    accountEmail() { return String(callNative('getAccountEmail') || '').trim(); },

    loadPersonalXtream(host, username, password) {
      if (!host || !host.trim() || !username || !password) {
        emit('status', { kind: 'playlist', state: 'error', message: 'missing-fields' });
        return;
      }
      callNative('loadPersonalXtream', host.trim(), username.trim(), password);
    },

    loadPersonalM3u(url) {
      if (!url || !url.trim()) {
        emit('status', { kind: 'playlist', state: 'error', message: 'missing-fields' });
        return;
      }
      callNative('loadPersonalM3u', url.trim());
    },

    loadCatalogPage(kind, categoryId, offset) {
      const key = itemKey(kind, categoryId || 'all');
      if (state.loadingCategories.has(key)) return;
      const pageState = state.categoryPageState.get(key);
      if (pageState && pageState.hasMore === false && offset > 0) return;
      state.loadingCategories.add(key);
      callNative('loadCatalogPage', kind, categoryId || null, offset || 0);
    },

    isCategoryLoading(kind, categoryId) { return state.loadingCategories.has(itemKey(kind, categoryId || 'all')); },
    categoryHasMore(kind, categoryId) {
      const s = state.categoryPageState.get(itemKey(kind, categoryId || 'all'));
      return !s || s.hasMore !== false;
    },

    searchCatalog(kind, query) {
      state.searchQuery = query;
      if (searchDebounce) clearTimeout(searchDebounce);
      if (!query || !query.trim()) { state.searchResults = null; emit('searchResult', null); return; }
      searchDebounce = setTimeout(() => {
        if (state.catalog && state.catalog.managed) {
          callNative('searchCatalog', kind, query.trim(), 0);
        } else {
          // Personal M3U/Xtream sources: filter already-loaded items client-side, no native call.
          const q = normalize(query);
          const items = Array.from(state.itemsById.values()).filter((it) => it.kind === kind && normalize(it.title).includes(q));
          state.searchResults = { items, total: items.length, hasMore: false, offset: 0 };
          emit('searchResult', state.searchResults);
        }
      }, 300);
    },

    getFavorites() { return state.favoriteIds; },

    toggleFavorite(itemId, kind) {
      const key = itemKey(kind, itemId);
      const selected = callNative('toggleFavorite', itemId, kind);
      applyFavoriteState(key, Boolean(selected));
      return Boolean(selected);
    },

    setAutoResume(enabled) {
      state.playerSettings.autoResume = Boolean(enabled);
      callNative('setAutoResume', Boolean(enabled));
    },

    play(itemId, kind) { callNative('play', itemId, kind); },

    openSeries(seriesId) {
      if (!/^[0-9]+$/.test(String(seriesId))) {
        emit('seriesError', true);
        return;
      }
      state.currentSeries = null;
      callNative('openSeries', String(seriesId));
    },

    itemKey,
    getItem(kind, id) { return state.itemsById.get(itemKey(kind, id)); },
    itemsFor(kind, categoryId) {
      return Array.from(state.itemsById.values()).filter((it) => it.kind === kind && (!categoryId || it.categoryId === categoryId));
    },
    allItems() { return Array.from(state.itemsById.values()); },
  };
})();

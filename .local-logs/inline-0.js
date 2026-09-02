
    function setDeviceIdentity(virtualMac, deviceKey) {
        document.getElementById('device-virtual-mac').textContent = virtualMac;
        document.getElementById('device-key').textContent = deviceKey;
        const settingsMac = document.getElementById('settings-virtual-mac');
        const settingsKey = document.getElementById('settings-device-key');
        if (settingsMac) settingsMac.textContent = virtualMac || 'Not assigned';
        if (settingsKey) settingsKey.textContent = deviceKey || 'Not assigned';
    }

    let personalPlaylistEnabled = false;

    const uiPreferenceDefaults = { reducedMotion: false, compactCatalog: false, highContrast: false };
    let uiPreferences = { ...uiPreferenceDefaults };
    function applyUiPreferences() {
        const frame = document.querySelector('.phone-frame');
        if (!frame) return;
        frame.classList.toggle('reduced-motion', uiPreferences.reducedMotion);
        frame.classList.toggle('compact-catalog', uiPreferences.compactCatalog);
        frame.classList.toggle('high-contrast', uiPreferences.highContrast);
        Object.keys(uiPreferenceDefaults).forEach(name => {
            const input = document.getElementById(`setting-${name.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}`);
            if (input) input.checked = Boolean(uiPreferences[name]);
        });
    }
    function loadUiPreferences() {
        try {
            const saved = JSON.parse(window.localStorage.getItem('crystal-ui-preferences') || '{}');
            uiPreferences = { ...uiPreferenceDefaults, ...saved };
        } catch (_) {
            uiPreferences = { ...uiPreferenceDefaults };
        }
        applyUiPreferences();
    }
    function setUiPreference(name, value) {
        if (!(name in uiPreferenceDefaults)) return;
        uiPreferences = { ...uiPreferences, [name]: Boolean(value) };
        window.localStorage.setItem('crystal-ui-preferences', JSON.stringify(uiPreferences));
        applyUiPreferences();
    }
    function resetUiPreferences() {
        uiPreferences = { ...uiPreferenceDefaults };
        window.localStorage.setItem('crystal-ui-preferences', JSON.stringify(uiPreferences));
        applyUiPreferences();
    }
    function loadPlayerPreferences() {
        const input = document.getElementById('setting-auto-resume');
        if (!input) return;
        try {
            const settings = window.CrystalPlayer && typeof window.CrystalPlayer.getPlayerSettings === 'function'
                ? JSON.parse(window.CrystalPlayer.getPlayerSettings() || '{}')
                : {};
            input.checked = settings.autoResume !== false;
        } catch (_) {
            input.checked = true;
        }
    }
    function setPlayerPreference(name, value) {
        if (name === 'autoResume' && window.CrystalPlayer && typeof window.CrystalPlayer.setAutoResume === 'function') {
            window.CrystalPlayer.setAutoResume(Boolean(value));
        }
    }
    function copySettingValue(id) {
        const value = document.getElementById(id)?.textContent?.trim();
        const feedback = document.getElementById('settings-copy-feedback');
        if (!value || value === 'Not assigned' || value.includes('--')) return;
        const done = () => { if (feedback) { feedback.textContent = 'تم النسخ إلى الحافظة'; window.setTimeout(() => { feedback.textContent = ''; }, 1500); } };
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(done).catch(() => {});
        else { const area = document.createElement('textarea'); area.value = value; document.body.appendChild(area); area.select(); document.execCommand('copy'); area.remove(); done(); }
    }

    function setNativeCapabilities(personalEnabled) {
        personalPlaylistEnabled = Boolean(personalEnabled);
    }

    function onPlaylistLoadState(state, message) {
        const status = document.getElementById('login-error');
        const button = document.getElementById('playlist-login-button');
        status.textContent = message || '';
        status.className = `mt-4 text-center text-xs ${state === 'error' ? 'text-red-300' : state === 'success' ? 'text-emerald-400' : 'text-cs-gold'}`;
        status.classList.toggle('hidden', !message);
        button.disabled = state === 'loading';
        button.classList.toggle('opacity-60', state === 'loading');
    }

    function setCatalogCount(count, kind) {
        const target = document.getElementById('catalog-count');
        if (!target) return;
        if (!count) {
            target.textContent = '';
            return;
        }
        const label = kind === 'live' ? 'قناة' : kind === 'vod' ? 'فيلم' : kind === 'series' ? 'مسلسل' : 'عنصر';
        target.textContent = `${count} ${label} متاحة في المعاينة`;
    }

    function setActivationState(state) {
        const status = document.getElementById('device-activation-status');
        status.dataset.state = state;
        const states = {
            waiting: ['text-cs-gold', 'الجهاز مسجل وينتظر التفعيل من الموقع.'],
            active: ['text-emerald-400', 'تم تفعيل الجهاز والاشتراك جاهز للمشاهدة.'],
            offline: ['text-cs-mut', 'تعذر الاتصال بالخادم حالياً؛ ستتم إعادة المحاولة تلقائياً.']
        };
        const current = states[state] || states.offline;
        status.className = `mt-3 text-[10px] ${current[0]}`;
        status.textContent = current[1];
        const settingsStatus = document.getElementById('settings-activation-badge');
        const settingsCopy = document.getElementById('settings-activation-copy');
        if (settingsStatus) {
            settingsStatus.className = `settings-status ${state === 'active' ? 'active' : state === 'offline' ? 'error' : ''}`;
            settingsStatus.textContent = state === 'active' ? 'مفعّل' : state === 'waiting' ? 'بانتظار التفعيل' : 'غير متصل';
        }
        if (settingsCopy) settingsCopy.textContent = current[1];
    }

    function setAuthenticationState(state) {
        const error = document.getElementById('login-error');
        if (state === 'signed_in') {
            error.textContent = 'تم تسجيل الدخول. يجري التحقق من تفعيل الجهاز.';
            error.className = 'mt-4 text-center text-xs text-cs-gold';
        } else {
            error.textContent = 'تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.';
            error.className = 'mt-4 text-center text-xs text-red-300';
        }
    }

    function onSessionActive() {
        document.getElementById('login-error').classList.add('hidden');
        document.getElementById('splash-screen').classList.remove('active');
        document.getElementById('login-screen').classList.remove('active');
        document.getElementById('home-screen').classList.add('active');
    }

    window.onSignedOut = function() {
        providerCatalog = null;
        selectedCatalogCategory = null;
        activeSeriesEpisodes = null;
        activeSeriesTitle = '';
        resetCatalogSearch();
        featuredCatalogItem = null;
        loadingCatalogCategories.clear();
        closePackageBrowser();
        document.getElementById('package-toolbar').classList.add('hidden');
        document.getElementById('catalog-groups').innerHTML = '';
        document.getElementById('catalog-groups').classList.add('hidden');
        document.querySelectorAll('.fallback-row').forEach(row => row.classList.remove('hidden'));
        setCatalogCount(0);
    };

    // 1. Splash Timeout -> Go to Login
    setTimeout(() => {
        document.getElementById('splash-screen').classList.remove('active');
        if (!document.getElementById('home-screen').classList.contains('active')) {
            document.getElementById('login-screen').classList.add('active');
            switchLoginTab('mac');
        }
    }, 1400);

    // 2. Login Tab Switcher (3 Tabs)
    function switchLoginTab(type) {
        const tabs = ['xtream', 'm3u', 'mac'];
        tabs.forEach(t => {
            const btn = document.getElementById(`login-tab-${t}`);
            const form = document.getElementById(`${t}-form`);
            const selected = t === type;
            btn.setAttribute('aria-selected', String(selected));
            btn.tabIndex = selected ? 0 : -1;
            if (t === type) {
                btn.classList.add('bg-cs-gold/10', 'text-cs-gold');
                btn.classList.remove('text-cs-mut');
                form.classList.remove('hidden');
            } else {
                btn.classList.remove('bg-cs-gold/10', 'text-cs-gold');
                btn.classList.add('text-cs-mut');
                form.classList.add('hidden');
            }
        });
        const labels = { xtream: 'الدخول عبر Xtream', m3u: 'تحميل قائمة M3U', mac: 'التحقق من التفعيل' };
        document.getElementById('playlist-login-button').textContent = labels[type];
        window.requestAnimationFrame(() => document.getElementById('login-screen').scrollTo({ top: 0, behavior: 'auto' }));
    }

    // 3. Do Login -> Go to Home
    function fillDemoCredentials() {
        switchLoginTab('xtream');
        document.getElementById('xtream-username').value = 'demo_user';
        document.getElementById('xtream-password').value = 'Crystal2026!';
        document.getElementById('xtream-host').value = 'http://demo.crystal.local:8080';
        document.getElementById('login-error').classList.add('hidden');
    }

    function doLogin() {
        const activeTab = ['xtream', 'm3u', 'mac'].find(tab => !document.getElementById(`${tab}-form`).classList.contains('hidden'));
        if (activeTab === 'mac') {
            if (!window.CrystalPlayer || typeof window.CrystalPlayer.useManagedActivation !== 'function') {
                onPlaylistLoadState('error', 'Device activation is unavailable in this build.');
                return;
            }
            onPlaylistLoadState('loading', 'Checking your Crystal Stream device activation…');
            window.CrystalPlayer.useManagedActivation();
            return;
        }
        const validXtream = document.getElementById('xtream-username').value.trim().length > 0
            && document.getElementById('xtream-password').value.length > 0
            && document.getElementById('xtream-host').value.trim().length > 0;
        const validM3u = document.getElementById('m3u-url').value.trim().length > 0;
        if ((activeTab === 'xtream' && !validXtream) || (activeTab === 'm3u' && !validM3u)) {
            const error = document.getElementById('login-error');
            error.textContent = 'أدخل بيانات اشتراك Xtream أو رابط M3U صحيحاً.';
            error.classList.remove('hidden');
            return;
        }
        if (!personalPlaylistEnabled || !window.CrystalPlayer) {
            onPlaylistLoadState('error', 'Personal playlists are unavailable in this build.');
            return;
        }
        onPlaylistLoadState('loading', 'Connecting directly to your playlist provider…');
        try {
            if (activeTab === 'xtream' && typeof window.CrystalPlayer.loadPersonalXtream === 'function') {
                window.CrystalPlayer.loadPersonalXtream(
                    document.getElementById('xtream-host').value.trim(),
                    document.getElementById('xtream-username').value.trim(),
                    document.getElementById('xtream-password').value
                );
            } else if (activeTab === 'm3u' && typeof window.CrystalPlayer.loadPersonalM3u === 'function') {
                window.CrystalPlayer.loadPersonalM3u(document.getElementById('m3u-url').value.trim());
            } else {
                onPlaylistLoadState('error', 'This playlist mode is not connected in the current build.');
            }
        } catch (_) {
            onPlaylistLoadState('error', 'The native playlist bridge could not start the request.');
        }
    }

    // 4. Logout -> Back to Login
    function logout() {
        if (window.CrystalPlayer && typeof window.CrystalPlayer.signOut === 'function') {
            window.CrystalPlayer.signOut();
        }
        window.onSignedOut && window.onSignedOut();
        document.getElementById('home-screen').classList.remove('active');
        document.getElementById('login-screen').classList.add('active');
        switchLoginTab('mac');
    }

    // 5. Bottom Nav Functionality
    let currentSection = 'home';
    let providerCatalog = null;
    let selectedCatalogCategory = null;
    let featuredCatalogItem = null;
    let packageSearchQuery = '';
    let packageSort = 'provider';
    let packageBrowserLimit = 60;
    let packageBrowserScrollTop = 0;
    let catalogItemLimit = 48;
    let activeSeriesEpisodes = null;
    let activeSeriesTitle = '';
    let activeSeriesCover = null;
    let seriesReturnState = null;
    let catalogSearchQuery = '';
    let catalogSearchItems = null;
    let catalogSearchTotal = 0;
    let catalogSearchHasMore = false;
    let catalogSearchTimer = null;
    let favoriteIds = new Set();
    let playbackProgress = {};
    const loadingCatalogCategories = new Set();
    const packageCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const sectionContent = {
        home: {
            title: 'الرئيسية', description: 'كل محتواك في مكان واحد',
            categories: ['الكل', 'مقترح لك', 'الأكثر مشاهدة', 'أضيف حديثاً'],
            rows: ['أضيف مؤخراً', 'الأكثر رواجاً', 'حصريات Crystal Stream'],
            names: ['ظلال المدينة', 'الرحلة الأخيرة', 'قصة وطن', 'ليالي الشرق', 'المهمة', 'خارج الزمن']
        },
        tv: {
            title: 'القنوات المباشرة', description: 'بث مباشر منظم حسب البلد والتصنيف',
            categories: ['الكل', 'المغرب', 'السعودية', 'مصر', 'رياضة', 'أخبار', 'أطفال'],
            rows: ['القنوات الأكثر مشاهدة', 'الرياضة الآن', 'الأخبار والترفيه'],
            names: ['Crystal Sports 1', 'Crystal Morocco', 'Crystal News', 'Crystal One', 'News 24', 'Crystal Kids']
        },
        movies: {
            title: 'الأفلام', description: 'مكتبة أفلام عربية وعالمية بجودة عالية',
            categories: ['الكل', 'عربي', 'أجنبي', 'أكشن', 'كوميديا', 'دراما', 'عائلي'],
            rows: ['أفلام عربية', 'أفلام عالمية', 'الأكثر مشاهدة هذا الأسبوع'],
            names: ['ليلة في الرباط', 'آخر مهمة', 'المدينة الصامتة', 'موعد مع القدر', 'طريق العودة', 'أبطال الغد']
        },
        series: {
            title: 'المسلسلات', description: 'المواسم والحلقات مرتبة وسهلة المتابعة',
            categories: ['الكل', 'عربي', 'تركي', 'أجنبي', 'رمضان', 'دراما', 'كوميديا'],
            rows: ['مسلسلات عربية', 'أحدث الحلقات', 'أكمل المشاهدة'],
            names: ['أيام المدينة', 'البيت الكبير', 'الوريث', 'أسرار قديمة', 'خط الرجعة', 'الحلقة الأخيرة']
        },
        settings: {
            title: 'مكتبتي', description: 'المفضلة وما شاهدته مؤخراً',
            categories: ['المفضلة', 'شوهد مؤخراً', 'التنزيلات'],
            rows: ['قائمتي', 'أكمل المشاهدة', 'محفوظ للمشاهدة لاحقاً'],
            names: ['المفضلة 1', 'المفضلة 2', 'آخر مشاهدة', 'محفوظ 1', 'محفوظ 2', 'محفوظ 3']
        }
    };

    function syncNativeLibraryState() {
        if (!window.CrystalPlayer) return;
        try {
            if (typeof window.CrystalPlayer.getFavoriteIds === 'function') {
                favoriteIds = new Set(JSON.parse(window.CrystalPlayer.getFavoriteIds() || '[]'));
            }
            if (typeof window.CrystalPlayer.getPlaybackProgress === 'function') {
                playbackProgress = JSON.parse(window.CrystalPlayer.getPlaybackProgress() || '{}');
            }
        } catch (_) {
            favoriteIds = new Set();
            playbackProgress = {};
        }
    }

    function toggleCatalogFavorite(itemId, button) {
        if (!window.CrystalPlayer || typeof window.CrystalPlayer.toggleFavorite !== 'function') return;
        const selected = Boolean(window.CrystalPlayer.toggleFavorite(itemId));
        if (selected) favoriteIds.add(itemId); else favoriteIds.delete(itemId);
        updateFavoriteButtons(itemId, selected);
        if (currentSection === 'home') renderCurrentSection();
    }

    function updateFavoriteButtons(itemId, selected) {
        document.querySelectorAll('.catalog-favorite').forEach(button => {
            if (button.dataset.itemId !== String(itemId)) return;
            button.classList.toggle('active', selected);
            button.textContent = selected ? 'favorite' : 'favorite_border';
            button.setAttribute('aria-label', selected ? 'Remove from favorites' : 'Add to favorites');
        });
    }

    window.onNativeFavoriteChanged = function(itemId, selected) {
        if (selected) favoriteIds.add(itemId); else favoriteIds.delete(itemId);
        updateFavoriteButtons(itemId, selected);
        if (currentSection === 'home') renderCurrentSection();
    };

    window.onPlaybackProgressUpdated = function(itemId, positionMs, durationMs) {
        if (positionMs > 0 && durationMs > 0) playbackProgress[itemId] = { positionMs, durationMs };
        else delete playbackProgress[itemId];
        let matched = false;
        document.querySelectorAll('.catalog-progress').forEach(progress => {
            if (progress.dataset.itemId !== String(itemId)) return;
            matched = true;
            const bar = progress.querySelector('i');
            if (!bar) return;
            const ratio = durationMs > 0 ? Math.min(100, Math.max(0, positionMs / durationMs * 100)) : 0;
            bar.style.width = `${ratio}%`;
        });
        if (((!matched && positionMs > 0 && durationMs > 0) || (matched && !(positionMs > 0 && durationMs > 0))) && currentSection !== 'settings') renderCurrentSection();
    };

    window.onCatalogLoaded = function(catalog) {
        if (!catalog || !Array.isArray(catalog.items) ||
            (catalog.items.length === 0 && (!Array.isArray(catalog.categories) || catalog.categories.length === 0))) {
            providerCatalog = null;
            onPlaylistLoadState('error', 'The provider returned an empty playlist.');
            return;
        }
        providerCatalog = catalog;
        syncNativeLibraryState();
        selectedCatalogCategory = null;
        catalogItemLimit = 48;
        activeSeriesEpisodes = null;
        activeSeriesTitle = '';
        resetCatalogSearch();
        updateHomeHero(catalog.items.filter(item => item.kind === 'vod' || item.kind === 'series'));
        renderCurrentSection();
        setCatalogCount(Number(catalog.total) || catalog.items.length);
        onPlaylistLoadState('success', `Indexed ${(catalog.categories || []).length.toLocaleString()} packages • ${catalog.items.length.toLocaleString()} preview items ready.`);
        onSessionActive();
    };

    window.onSeriesLoaded = function(seriesId, episodes) {
        const series = providerCatalog && providerCatalog.items.find(item => item.id === seriesId);
        const items = (episodes || []).map(episode => ({
            id: episode.id,
            title: episode.title,
            kind: 'episode',
            logoUrl: episode.logoUrl || (series && series.logoUrl) || null,
            description: episode.description || '',
            year: `S${episode.season} E${episode.episode}`,
            season: episode.season,
            episode: episode.episode,
        }));
        activeSeriesEpisodes = items;
        activeSeriesTitle = series ? series.title : 'Series episodes';
        activeSeriesCover = series && series.logoUrl || null;
        catalogItemLimit = 48;
        renderSeriesEpisodes();
        onPlaylistLoadState('success', `Loaded ${items.length.toLocaleString()} episodes.`);
    };

    window.onSeriesLoadFailed = function() {
        onPlaylistLoadState('error', 'Unable to load series episodes. Please try again.');
    };

    function catalogKindForSection(screen) {
        return screen === 'tv' ? 'live' : screen === 'movies' ? 'vod' : screen === 'series' ? 'series' : null;
    }

    function catalogItemsForSection(screen) {
        if (!providerCatalog) return [];
        const source = catalogSearchItems || providerCatalog.items;
        if (screen === 'home') return source;
        const kind = catalogKindForSection(screen);
        return source.filter(item => !kind || item.kind === kind);
    }

    function normalizeCatalogSearch(value) {
        return String(value || '').trim().normalize('NFKC').toLocaleLowerCase();
    }

    function matchesCatalogSearch(item, query) {
        return normalizeCatalogSearch(`${item.title || ''} ${item.description || ''} ${item.year || ''}`).includes(query);
    }

    function resetCatalogSearch() {
        if (catalogSearchTimer) clearTimeout(catalogSearchTimer);
        catalogSearchTimer = null;
        catalogSearchQuery = '';
        catalogSearchItems = null;
        catalogSearchTotal = 0;
        catalogSearchHasMore = false;
        const input = document.getElementById('catalog-search-input');
        const state = document.getElementById('catalog-search-state');
        if (input) input.value = '';
        if (state) {
            state.textContent = '';
            state.classList.remove('error');
        }
    }

    function onCatalogSearch(value) {
        if (!providerCatalog) return;
        if (catalogSearchTimer) clearTimeout(catalogSearchTimer);
        catalogSearchTimer = null;
        const query = normalizeCatalogSearch(value);
        catalogSearchQuery = query;
        catalogItemLimit = 48;
        selectedCatalogCategory = null;
        activeSeriesEpisodes = null;
        activeSeriesTitle = '';
        const state = document.getElementById('catalog-search-state');
        state.classList.remove('error');
        if (!query) {
            catalogSearchItems = null;
            catalogSearchTotal = 0;
            catalogSearchHasMore = false;
            state.textContent = '';
            renderCurrentSection();
            return;
        }
        if (query.length < 2) {
            catalogSearchItems = [];
            catalogSearchTotal = 0;
            catalogSearchHasMore = false;
            state.textContent = 'Enter at least 2 characters.';
            renderCurrentSection();
            return;
        }

        const kind = catalogKindForSection(currentSection);
        const localMatches = providerCatalog.items.filter(item =>
            (!kind || item.kind === kind) && matchesCatalogSearch(item, query));
        catalogSearchItems = localMatches;
        catalogSearchTotal = localMatches.length;
        catalogSearchHasMore = false;
        const nativeSearch = providerCatalog.managed;
        state.textContent = nativeSearch
            ? `Searching the complete ${kind} catalog…`
            : `${localMatches.length.toLocaleString()} matches in your personal playlist`;
        renderCurrentSection();

        if (nativeSearch && kind && window.CrystalPlayer && typeof window.CrystalPlayer.searchCatalog === 'function') {
            catalogSearchTimer = setTimeout(() => {
                window.CrystalPlayer.searchCatalog(kind, query, 0);
            }, 300);
        }
    }

    window.onCatalogSearchLoaded = function(result, query) {
        if (!result || normalizeCatalogSearch(query) !== catalogSearchQuery) return;
        const offset = Number(result.offset) || 0;
        const existing = offset > 0 && Array.isArray(catalogSearchItems) ? catalogSearchItems : [];
        const merged = new Map(existing.map(item => [item.id, item]));
        (result.items || []).forEach(item => merged.set(item.id, item));
        catalogSearchItems = [...merged.values()];
        const catalogItems = new Map((providerCatalog.items || []).map(item => [item.id, item]));
        (result.items || []).forEach(item => catalogItems.set(item.id, item));
        providerCatalog.items = [...catalogItems.values()];
        catalogSearchTotal = Number(result.total) || catalogSearchItems.length;
        catalogSearchHasMore = Boolean(result.hasMore);
        const state = document.getElementById('catalog-search-state');
        state.classList.remove('error');
        state.textContent = `${catalogSearchTotal.toLocaleString()} matches • ${catalogSearchItems.length.toLocaleString()} loaded`;
        renderCurrentSection();
    };

    window.onCatalogSearchFailed = function(message) {
        const state = document.getElementById('catalog-search-state');
        state.textContent = message || 'Catalog search is temporarily unavailable.';
        state.classList.add('error');
    };

    function loadMoreCatalogSearch() {
        const kind = catalogKindForSection(currentSection);
        const nativeSearch = providerCatalog.managed;
        if (!catalogSearchQuery || !catalogSearchHasMore || !nativeSearch || !kind) return;
        document.getElementById('catalog-search-state').textContent = 'Loading more matches…';
        window.CrystalPlayer.searchCatalog(kind, catalogSearchQuery, catalogSearchItems.length);
    }

    function updateHomeHero(items) {
        const first = items && items[0];
        featuredCatalogItem = first || null;
        if (!first) return;
        const image = document.getElementById('hero-image');
        const title = document.getElementById('hero-title');
        const quality = catalogQuality(first);
        const qualityBadge = document.getElementById('hero-quality');
        const hdrBadge = document.getElementById('hero-hdr');
        if (image) {
            image.src = first.logoUrl || mockImages[0];
            image.onerror = () => {
                image.onerror = null;
                image.src = 'brand-logo.png';
            };
        }
        if (title) title.textContent = first.title;
        if (qualityBadge) qualityBadge.textContent = quality;
        if (hdrBadge) hdrBadge.classList.toggle('hidden', !/(?:^|\W)(?:HDR10?\+?|DOLBY\s*VISION)(?:\W|$)/i.test(first.title || ''));
    }

    function renderSettingsPanel() {
        document.getElementById('settings-panel').classList.remove('hidden');
        document.getElementById('package-toolbar').classList.add('hidden');
        document.getElementById('catalog-groups').innerHTML = '';
        document.getElementById('catalog-groups').classList.add('hidden');
        document.querySelectorAll('.fallback-row').forEach(row => row.classList.add('hidden'));
        document.getElementById('category-chips').innerHTML = '';
        document.getElementById('catalog-count').textContent = '';
        applyUiPreferences();
    }

    function renderCurrentSection() {
        const content = sectionContent[currentSection];
        if (currentSection === 'series' && activeSeriesEpisodes) {
            renderSeriesEpisodes();
            return;
        }
        if (currentSection === 'settings') {
            renderSettingsPanel();
            return;
        }
        document.getElementById('settings-panel').classList.add('hidden');
        const catalogItems = catalogItemsForSection(currentSection);
        const kind = catalogKindForSection(currentSection);
        const categories = providerCatalog && kind
            ? (providerCatalog.categories || []).filter(category => category.kind === kind)
            : [];
        if (providerCatalog && kind && catalogItems.length === 0 && categories.length && !selectedCatalogCategory) {
            const firstCategory = categories[0];
            const loadKey = `${firstCategory.kind}:${firstCategory.id}`;
            if (!loadingCatalogCategories.has(loadKey) && window.CrystalPlayer && typeof window.CrystalPlayer.loadCatalogPage === 'function') {
                loadingCatalogCategories.add(loadKey);
                onPlaylistLoadState('loading', `Loading ${packageDisplayName(firstCategory.name)}…`);
                window.CrystalPlayer.loadCatalogPage(firstCategory.kind, firstCategory.id, 0);
            }
        }
        updatePackageToolbar(categories, catalogItems);
        if (!providerCatalog || (catalogItems.length === 0 && categories.length === 0)) {
            document.getElementById('catalog-groups').innerHTML = '';
            document.getElementById('catalog-groups').classList.add('hidden');
            document.querySelectorAll('.fallback-row').forEach(row => row.classList.remove('hidden'));
            renderCategories(content.categories);
            generateAppRow('recent-row', content.names);
            generateAppRow('trending-row', [...content.names].reverse());
            generateAppRow('exclusive-row', content.names.slice(1).concat(content.names[0]));
            return;
        }
        renderCatalogCategories(categories);
        renderCatalogRows(catalogItems);
    }

    function renderCatalogCategories(categories) {
        const container = document.getElementById('category-chips');
        container.innerHTML = '';
        const visibleCategories = (categories || []).slice(0, 11);
        if (selectedCatalogCategory && !visibleCategories.some(category => category.id === selectedCatalogCategory)) {
            const selected = (categories || []).find(category => category.id === selectedCatalogCategory);
            if (selected) visibleCategories.unshift(selected);
        }
        [{ id: null, name: 'All' }, ...visibleCategories].forEach((category) => {
            const button = document.createElement('button');
            const active = category.id === selectedCatalogCategory;
            button.textContent = category.id ? packageDisplayName(category.name) : 'All';
            button.className = `${active ? 'bg-cs-gold text-cs-bg font-bold' : 'glass-btn text-white font-medium'} px-4 py-1.5 rounded-full text-xs flex-shrink-0`;
            button.addEventListener('click', () => selectCatalogCategory(category.id ? category : null));
            container.appendChild(button);
        });
        if ((categories || []).length > visibleCategories.length) {
            const more = document.createElement('button');
            more.type = 'button';
            more.textContent = `+${((categories || []).length - visibleCategories.length).toLocaleString()} packages`;
            more.className = 'bg-cs-gold/15 text-cs-gold border border-cs-gold/40 px-4 py-1.5 rounded-full text-xs font-bold flex-shrink-0';
            more.addEventListener('click', openPackageBrowser);
            container.appendChild(more);
        }
    }

    function updatePackageToolbar(categories, items) {
        const toolbar = document.getElementById('package-toolbar');
        const kind = catalogKindForSection(currentSection);
        const visible = Boolean(providerCatalog && kind && categories.length);
        toolbar.classList.toggle('hidden', !visible);
        if (!visible) return;
        const labels = { live: 'LIVE TV INDEX', vod: 'MOVIE INDEX', series: 'SERIES INDEX' };
        document.getElementById('package-kind-label').textContent = labels[kind] || 'PROVIDER INDEX';
        document.getElementById('package-category-total').textContent = categories.length.toLocaleString();
        document.getElementById('package-provider-total').textContent = (Number(providerCatalog.total) || items.length).toLocaleString();
        document.getElementById('package-loaded-total').textContent = items.length.toLocaleString();
        document.getElementById('package-open-button').firstElementChild.textContent = `Open all ${categories.length.toLocaleString()} packages`;
    }

    function packageDisplayName(value) {
        const original = String(value || '').trim();
        const cleaned = original
            .replace(/^\s*\d+\s*[-–—]\s*/, '')
            .replace(/[✪★☆◆◇]+/g, ' ')
            .replace(/\s*\|\s*/g, ' · ')
            .replace(/^[·\s]+|[·\s]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        return cleaned || original || 'Unnamed package';
    }

    function packageFamily(category) {
        const original = String(category && category.name || '')
            .replace(/^\s*\d+\s*[-–—]\s*/, '')
            .trim();
        const parts = original.split('|')
            .map(part => part.replace(/[✪★☆◆◇]/g, '').trim())
            .filter(Boolean);
        if (parts.length > 1 && parts[0].length <= 20) return parts[0];
        return category.kind === 'live' ? 'LIVE' : category.kind === 'vod' ? 'VOD' : 'SERIES';
    }

    function providerPackageOrder(category, index) {
        const match = String(category.name || '').match(/^\s*(\d+)\s*[-–—]/);
        return match ? Number(match[1]) : index + 100000;
    }

    function packageCategoriesForCurrentSection() {
        const kind = catalogKindForSection(currentSection);
        if (!providerCatalog || !kind) return [];
        return (providerCatalog.categories || []).filter(category => category.kind === kind);
    }

    function loadedItemsForCategory(category) {
        if (!providerCatalog) return 0;
        return providerCatalog.items.filter(item => item.kind === category.kind && item.categoryId === category.id).length;
    }

    function selectCatalogCategory(category) {
        resetCatalogSearch();
        activeSeriesEpisodes = null;
        activeSeriesTitle = '';
        selectedCatalogCategory = category ? category.id : null;
        catalogItemLimit = 48;
        renderCatalogCategories(packageCategoriesForCurrentSection());
        renderCatalogRows(catalogItemsForSection(currentSection));
        closePackageBrowser();
        if (!category) return;
        const loadKey = `${category.kind}:${category.id}`;
        const hasKnownTotal = category.itemCount !== null
            && category.itemCount !== undefined
            && Number.isFinite(Number(category.itemCount));
        const loadedCount = loadedItemsForCategory(category);
        const needsCategoryPage = (!hasKnownTotal || loadedCount < Number(category.itemCount))
            && !loadingCatalogCategories.has(loadKey)
            && window.CrystalPlayer
            && typeof window.CrystalPlayer.loadCatalogPage === 'function';
        if (needsCategoryPage) {
            loadingCatalogCategories.add(loadKey);
            onPlaylistLoadState('loading', `Loading ${packageDisplayName(category.name)}…`);
            showCatalogLoadingState(category);
            window.CrystalPlayer.loadCatalogPage(category.kind, category.id, 0);
        }
        const categories = packageCategoriesForCurrentSection();
        const selectedIndex = categories.findIndex(candidate => candidate.id === category.id);
        categories.slice(selectedIndex + 1, selectedIndex + 4).forEach(nextCategory => {
            const nextKey = `${nextCategory.kind}:${nextCategory.id}`;
            const nextKnownTotal = nextCategory.itemCount !== null
                && nextCategory.itemCount !== undefined
                && Number.isFinite(Number(nextCategory.itemCount));
            const nextLoadedCount = loadedItemsForCategory(nextCategory);
            const needsNextPage = (!nextKnownTotal || nextLoadedCount < Number(nextCategory.itemCount))
                && !loadingCatalogCategories.has(nextKey)
                && window.CrystalPlayer
                && typeof window.CrystalPlayer.loadCatalogPage === 'function';
            if (!needsNextPage) return;
            loadingCatalogCategories.add(nextKey);
            window.CrystalPlayer.loadCatalogPage(nextCategory.kind, nextCategory.id, 0);
        });
    }

    function showCatalogLoadingState(category) {
        const groups = document.getElementById('catalog-groups');
        if (!groups) return;
        const state = document.createElement('div');
        state.className = 'catalog-loading';
        state.textContent = `Loading ${packageDisplayName(category.name)} directly from provider…`;
        groups.prepend(state);
    }

    function openPackageBrowser() {
        if (!packageCategoriesForCurrentSection().length) return;
        const input = document.getElementById('package-search-input');
        input.value = packageSearchQuery;
        document.getElementById('package-browser-title').textContent = sectionContent[currentSection].title;
        document.getElementById('package-browser').classList.add('active');
        renderPackageBrowser();
        requestAnimationFrame(() => { document.getElementById('package-list').scrollTop = packageBrowserScrollTop; });
    }

    function closePackageBrowser() {
        packageBrowserScrollTop = document.getElementById('package-list').scrollTop;
        document.getElementById('package-browser').classList.remove('active');
    }

    function onPackageSearch(value) {
        packageSearchQuery = String(value || '').trim().toLocaleLowerCase();
        packageBrowserLimit = 60;
        renderPackageBrowser();
    }

    function setPackageSort(value) {
        packageSort = value === 'name' ? 'name' : 'provider';
        document.getElementById('package-sort-provider').classList.toggle('active', packageSort === 'provider');
        document.getElementById('package-sort-name').classList.toggle('active', packageSort === 'name');
        renderPackageBrowser();
    }

    function showMorePackages() {
        packageBrowserLimit += 60;
        renderPackageBrowser();
    }

    function renderPackageBrowser() {
        const list = document.getElementById('package-list');
        const previousScrollTop = list.scrollTop;
        const source = packageCategoriesForCurrentSection();
        const indexed = source.map((category, index) => ({ category, index }));
        const filtered = indexed.filter(({ category }) => {
            if (!packageSearchQuery) return true;
            return `${category.name} ${packageDisplayName(category.name)} ${packageFamily(category)}`
                .toLocaleLowerCase()
                .includes(packageSearchQuery);
        });
        filtered.sort((left, right) => packageSort === 'name'
            ? packageCollator.compare(packageDisplayName(left.category.name), packageDisplayName(right.category.name))
            : providerPackageOrder(left.category, left.index) - providerPackageOrder(right.category, right.index));

        list.innerHTML = '';
        const visible = filtered.slice(0, packageBrowserLimit);
        visible.forEach(({ category, index }) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = `package-row${selectedCatalogCategory === category.id ? ' selected' : ''}`;
            row.addEventListener('click', () => selectCatalogCategory(category));

            const sequence = document.createElement('span');
            sequence.className = 'package-index';
            const explicitOrder = String(category.name || '').match(/^\s*(\d+)\s*[-–—]/);
            sequence.textContent = explicitOrder ? explicitOrder[1] : String(index + 1);

            const copy = document.createElement('span');
            copy.className = 'min-w-0';
            const name = document.createElement('span');
            name.className = 'package-name block';
            name.textContent = packageDisplayName(category.name);
            const family = document.createElement('span');
            family.className = 'package-family';
            family.textContent = packageFamily(category);
            copy.append(name, family);

            const count = document.createElement('span');
            count.className = 'package-count';
            const loaded = loadedItemsForCategory(category);
            const hasTotal = category.itemCount !== null
                && category.itemCount !== undefined
                && Number.isFinite(Number(category.itemCount));
            const total = Number(category.itemCount);
            count.textContent = hasTotal ? `${total.toLocaleString()} items` : loaded ? `${loaded.toLocaleString()}+ loaded` : 'Load';
            row.append(sequence, copy, count);
            list.appendChild(row);
        });
        if (!visible.length) {
            list.innerHTML = '<p class="catalog-empty mt-5">No provider package matches this search.</p>';
        }
        document.getElementById('package-browser-total').textContent = source.length.toLocaleString();
        document.getElementById('package-result-summary').textContent = `${visible.length.toLocaleString()} of ${filtered.length.toLocaleString()} packages shown`;
        const more = document.getElementById('package-more');
        more.classList.toggle('hidden', visible.length >= filtered.length);
        more.textContent = `Show next ${Math.min(60, filtered.length - visible.length).toLocaleString()} packages`;
        requestAnimationFrame(() => { list.scrollTop = previousScrollTop; });
    }

    function renderSeriesEpisodes() {
        const episodes = activeSeriesEpisodes || [];
        const groups = document.getElementById('catalog-groups');
        groups.innerHTML = '';
        groups.classList.remove('hidden');
        document.querySelectorAll('.fallback-row').forEach(row => row.classList.add('hidden'));
        document.getElementById('package-toolbar').classList.add('hidden');
        document.getElementById('section-title').textContent = activeSeriesTitle || 'Series episodes';

        const chips = document.getElementById('category-chips');
        chips.innerHTML = '';
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'glass-btn text-white font-bold px-4 py-1.5 rounded-full text-xs flex-shrink-0';
        back.textContent = '‹ Back to all series';
        back.addEventListener('click', () => {
            activeSeriesEpisodes = null;
            activeSeriesTitle = '';
            activeSeriesCover = null;
            const restore = seriesReturnState;
            seriesReturnState = null;
            if (restore) {
                selectedCatalogCategory = restore.categoryId;
                catalogItemLimit = restore.itemLimit;
            }
            document.getElementById('section-title').textContent = sectionContent.series.title;
            document.getElementById('section-description').textContent = sectionContent.series.description;
            renderCurrentSection();
            requestAnimationFrame(() => {
                document.querySelector('.app-content').scrollTop = restore ? restore.scrollTop : 0;
            });
        });

        if (!episodes.length) {
            groups.innerHTML = '<p class="catalog-empty">No episodes are available for this series.</p>';
            setCatalogCount(0);
            return;
        }
        groups.appendChild(back);
        const list = document.createElement('div');
        list.className = 'episode-list';
        episodes.forEach(item => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'episode-card';
            card.addEventListener('click', () => window.CrystalPlayer && window.CrystalPlayer.play(item.id, 'episode'));
            const cover = document.createElement('div');
            cover.className = 'episode-cover';
            const fallback = document.createElement('div');
            fallback.className = 'artwork-fallback series';
            fallback.innerHTML = `<span class="artwork-mark">${String(item.season || 0).padStart(2, '0')}</span><span class="artwork-kind"><span class="iconify">play_circle</span>EPISODE</span>`;
            cover.appendChild(fallback);
            if (item.logoUrl || activeSeriesCover) {
                const image = document.createElement('img');
                image.src = item.logoUrl || activeSeriesCover;
                image.alt = '';
                image.loading = 'lazy';
                image.decoding = 'async';
                image.referrerPolicy = 'no-referrer';
                image.addEventListener('load', () => fallback.remove());
                image.addEventListener('error', () => image.remove());
                cover.appendChild(image);
            }
            const copy = document.createElement('span');
            copy.className = 'episode-copy';
            const number = document.createElement('span');
            number.className = 'episode-number';
            number.textContent = `SEASON ${item.season || 0}  •  EPISODE ${item.episode || 0}`;
            const title = document.createElement('strong');
            title.className = 'episode-title';
            title.textContent = item.title;
            copy.append(number, title);
            if (item.description) {
                const description = document.createElement('span');
                description.className = 'episode-description';
                description.textContent = item.description;
                copy.appendChild(description);
            }
            card.append(cover, copy);
            list.appendChild(card);
        });
        groups.appendChild(list);
        setCatalogCount(episodes.length);
    }

    function renderCatalogRows(items) {
        const groups = document.getElementById('catalog-groups');
        groups.innerHTML = '';
        groups.classList.remove('hidden');
        document.querySelectorAll('.fallback-row').forEach(row => row.classList.add('hidden'));
        // Keep the selected package at the top, while allowing the user to continue
        // down through every other package that has already been loaded.
        const filtered = items;
        if (catalogSearchQuery) {
            if (filtered.length === 0) {
                groups.innerHTML = '<p class="catalog-empty">No channels or titles match this search.</p>';
                setCatalogCount(0);
                return;
            }
            const visible = filtered.slice(0, catalogItemLimit);
            appendCatalogGroup(
                groups,
                `Search results for “${catalogSearchQuery}”`,
                visible,
                catalogKindForSection(currentSection),
                null,
                catalogSearchTotal || filtered.length,
                filtered.length > visible.length,
                renderCurrentSection,
                false,
            );
            if (catalogSearchHasMore) {
                const more = document.createElement('button');
                more.type = 'button';
                more.className = 'library-open mx-5 mb-7';
                more.innerHTML = '<span>Load the next server results</span><span aria-hidden="true">+</span>';
                more.addEventListener('click', loadMoreCatalogSearch);
                groups.appendChild(more);
            }
            setCatalogCount(catalogSearchTotal || filtered.length, catalogKindForSection(currentSection));
            return;
        }
        if (filtered.length === 0) {
            groups.innerHTML = '<p class="catalog-empty">لا توجد عناصر في هذا التصنيف.</p>';
            setCatalogCount(0);
            return;
        }

        if (currentSection === 'home') {
            const continueWatching = filtered.filter(item => playbackProgress[item.id]);
            if (continueWatching.length) {
                appendCatalogGroup(groups, 'متابعة المشاهدة', continueWatching.slice(0, 24), null, null, continueWatching.length, false, null, false);
            }
            const favorites = filtered.filter(item => favoriteIds.has(item.id));
            if (favorites.length) {
                appendCatalogGroup(groups, 'المفضلة', favorites.slice(0, 24), null, null, favorites.length, false, null, false);
            }
            const homeGroups = [
                ['live', 'القنوات المباشرة'],
                ['vod', 'أحدث الأفلام'],
                ['series', 'المسلسلات'],
            ];
            homeGroups.forEach(([kind, title]) => {
                const values = filtered.filter(item => item.kind === kind);
                if (values.length) {
                    const loadedForKind = providerCatalog.items.filter(item => item.kind === kind).length;
                    appendCatalogGroup(groups, title, values.slice(0, 24), kind, null, loadedForKind);
                }
            });
            setCatalogCount(filtered.length);
            return;
        }

        const kind = catalogKindForSection(currentSection);
        const categoryMap = new Map((providerCatalog.categories || [])
            .filter(category => !kind || category.kind === kind)
            .map(category => [category.id, category.name]));
        const grouped = new Map();
        filtered.forEach(item => {
            const key = item.categoryId || 'uncategorized';
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key).push(item);
        });
        const categoryOrder = new Map((providerCatalog.categories || [])
            .filter(category => !kind || category.kind === kind)
            .map((category, index) => [category.id, index]));
        const selectedIndex = categoryOrder.get(selectedCatalogCategory);
        const groupsFromSelectedForward = selectedCatalogCategory && selectedIndex !== undefined
            ? [...grouped.entries()].filter(([categoryId]) =>
                categoryId === selectedCatalogCategory || (categoryOrder.get(categoryId) ?? -1) > selectedIndex)
            : [...grouped.entries()];
        const orderedGroups = groupsFromSelectedForward.sort(([leftId], [rightId]) => {
            if (leftId === selectedCatalogCategory) return -1;
            if (rightId === selectedCatalogCategory) return 1;
            return (categoryOrder.get(leftId) ?? Number.MAX_SAFE_INTEGER) - (categoryOrder.get(rightId) ?? Number.MAX_SAFE_INTEGER);
        });
        let renderedGroups = 0;
        for (const [categoryId, values] of orderedGroups) {
            const title = categoryMap.get(categoryId) || (categoryId === 'uncategorized' ? 'بدون تصنيف' : 'أخرى');
            const isSelectedPackage = categoryId === selectedCatalogCategory;
            const visibleValues = isSelectedPackage ? values.slice(0, catalogItemLimit) : values.slice(0, 24);
            appendCatalogGroup(
                groups,
                title,
                visibleValues,
                kind,
                categoryId === 'uncategorized' ? null : categoryId,
                values.length,
                Boolean(isSelectedPackage && values.length > visibleValues.length),
            );
            renderedGroups += 1;
            if (renderedGroups >= 18) break;
        }
        if (orderedGroups.length > renderedGroups) {
            const morePackages = document.createElement('button');
            morePackages.type = 'button';
            morePackages.className = 'library-open mx-5 mb-7';
            morePackages.innerHTML = `<span>Browse the remaining ${(orderedGroups.length - renderedGroups).toLocaleString()} loaded groups and every provider package</span><span aria-hidden="true">+</span>`;
            morePackages.addEventListener('click', openPackageBrowser);
            groups.appendChild(morePackages);
        }
        setCatalogCount(filtered.length, kind);
    }

    function appendCatalogGroup(container, title, items, kind, categoryId, nextOffset, hasLocalMore = false, onLocalMore = null, allowProviderPaging = true) {
        const group = document.createElement('section');
        group.className = 'catalog-group';
        const heading = document.createElement('h2');
        heading.className = 'catalog-group-title';
        const label = document.createElement('span');
        label.textContent = title;
        const controls = document.createElement('span');
        controls.className = 'catalog-group-count flex items-center gap-2';
        const count = document.createElement('span');
        count.textContent = `${nextOffset} عنصر`;
        controls.appendChild(count);
        if (hasLocalMore) {
            const localMore = document.createElement('button');
            localMore.type = 'button';
            localMore.className = 'text-cs-gold underline underline-offset-2';
            localMore.textContent = `عرض ${Math.min(48, nextOffset - items.length)} إضافية`;
            localMore.addEventListener('click', () => {
                catalogItemLimit += 48;
                if (typeof onLocalMore === 'function') onLocalMore();
                else renderCatalogRows(catalogItemsForSection(currentSection));
            });
            controls.appendChild(localMore);
        }
        const canPageGroup = allowProviderPaging && kind !== 'episode'
            && (categoryId || (providerCatalog && providerCatalog.total > providerCatalog.items.length));
        if (providerCatalog && providerCatalog.hasMore && canPageGroup && window.CrystalPlayer && typeof window.CrystalPlayer.loadCatalogPage === 'function') {
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'text-cs-gold underline underline-offset-2';
            more.textContent = 'عرض المزيد';
            more.addEventListener('click', () => {
                more.disabled = true;
                more.textContent = 'جار التحميل…';
                window.CrystalPlayer.loadCatalogPage(kind, categoryId, nextOffset);
            });
            controls.appendChild(more);
        }
        heading.append(label, controls);
        const row = document.createElement('div');
        row.className = 'flex gap-3 px-5 overflow-x-auto row-scroll pb-2';
        generateCatalogRowInto(row, items);
        group.append(heading, row);
        container.appendChild(group);
    }

    function generateCatalogRow(rowId, items) {
        const row = document.getElementById(rowId);
        row.innerHTML = '';
        generateCatalogRowInto(row, items);
    }

    function catalogQuality(item) {
        const text = String(item && item.title || '').normalize('NFKD').toUpperCase();
        if (/(?:^|\W)(?:4K|UHD|2160P?|3840)(?:\W|$)/.test(text)) return '4K/UHD';
        if (/(?:^|\W)(?:FHD|FULL\s*HD|1080P?)(?:\W|$)/.test(text)) return 'FHD';
        if (/(?:^|\W)(?:HEVC|H\.?265)(?:\W|$)/.test(text)) return 'HEVC';
        if (/(?:^|\W)(?:SD|576P?|480P?)(?:\W|$)/.test(text)) return 'SD';
        return 'HD';
    }

    function generateCatalogRowInto(row, items) {
        items.forEach((item, index) => {
            const card = document.createElement('div');
            card.className = 'row-card';
            card.addEventListener('click', () => {
                if (item.kind === 'series' && window.CrystalPlayer && typeof window.CrystalPlayer.openSeries === 'function') {
                    seriesReturnState = {
                        categoryId: selectedCatalogCategory,
                        itemLimit: catalogItemLimit,
                        scrollTop: document.querySelector('.app-content').scrollTop,
                    };
                    onPlaylistLoadState('loading', `Loading episodes for ${item.title}…`);
                    window.CrystalPlayer.openSeries(item.id);
                } else if (window.CrystalPlayer && typeof window.CrystalPlayer.play === 'function') {
                    window.CrystalPlayer.play(item.id, item.kind);
                }
            });
            const fallback = document.createElement('div');
            fallback.className = `artwork-fallback${item.kind === 'live' ? ' live' : item.kind === 'series' ? ' series' : ''}`;
            const mark = document.createElement('span');
            mark.className = 'artwork-mark';
            mark.textContent = (item.title || 'CS').trim().slice(0, 2).toLocaleUpperCase();
            const kind = document.createElement('span');
            kind.className = 'artwork-kind';
            const kindIcon = item.kind === 'live' ? 'live_tv' : item.kind === 'series' ? 'video_library' : item.kind === 'episode' ? 'play_circle' : 'movie';
            const kindLabel = item.kind === 'live' ? 'LIVE' : item.kind === 'series' ? 'SERIES' : item.kind === 'episode' ? 'EPISODE' : 'MOVIE';
            kind.innerHTML = `<span class="iconify" aria-hidden="true">${kindIcon}</span>${kindLabel}`;
            fallback.append(mark, kind);
            let image = null;
            if (item.logoUrl) {
                image = document.createElement('img');
                image.src = item.logoUrl;
                image.alt = '';
                image.loading = 'lazy';
                image.decoding = 'async';
                image.referrerPolicy = 'no-referrer';
                image.onerror = () => image.remove();
                image.onload = () => fallback.classList.add('artwork-ready');
            }
            const overlay = document.createElement('div');
            overlay.className = 'absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex items-end p-2';
            const text = document.createElement('div');
            text.className = 'catalog-card-copy';
            const title = document.createElement('div');
            title.className = 'catalog-card-title';
            title.textContent = item.title;
            const meta = document.createElement('div');
            meta.className = 'catalog-card-meta';
            const quality = catalogQuality(item);
            meta.textContent = [item.year, item.kind.toUpperCase()].filter(Boolean).join(' • ');
            text.append(title, meta);
            overlay.appendChild(text);
            const qualityBadge = document.createElement('span');
            qualityBadge.className = `quality-badge${quality === '4K/UHD' ? ' ultra' : ''}`;
            qualityBadge.textContent = quality;
            const favorite = document.createElement('button');
            favorite.type = 'button';
            favorite.className = `catalog-favorite iconify${favoriteIds.has(item.id) ? ' active' : ''}`;
            favorite.dataset.itemId = item.id;
            favorite.textContent = favoriteIds.has(item.id) ? 'favorite' : 'favorite_border';
            favorite.setAttribute('aria-label', favoriteIds.has(item.id) ? 'Remove from favorites' : 'Add to favorites');
            favorite.addEventListener('click', event => {
                event.stopPropagation();
                toggleCatalogFavorite(item.id, favorite);
            });
            card.appendChild(fallback);
            if (image) card.appendChild(image);
            card.append(overlay, qualityBadge, favorite);
            const saved = playbackProgress[item.id];
            if (saved && saved.durationMs > 0) {
                const progress = document.createElement('span');
                progress.className = 'catalog-progress';
                progress.dataset.itemId = item.id;
                const fill = document.createElement('i');
                fill.style.width = `${Math.min(100, Math.max(0, saved.positionMs / saved.durationMs * 100))}%`;
                progress.appendChild(fill);
                card.appendChild(progress);
            }
            row.appendChild(card);
        });
    }

    window.onCatalogPageLoaded = function(page) {
        if (!providerCatalog || !page || !Array.isArray(page.items)) return;
        const content = document.querySelector('.app-content');
        const previousScrollTop = content ? content.scrollTop : 0;
        const itemKey = item => `${item.kind}:${item.id}`;
        const existing = new Map(providerCatalog.items.map(item => [itemKey(item), item]));
        page.items.forEach(item => existing.set(itemKey(item), item));
        const categories = new Map((providerCatalog.categories || []).map(category => [`${category.kind}:${category.id}`, category]));
        (page.categories || []).forEach(category => categories.set(`${category.kind}:${category.id}`, category));
        (page.categories || []).forEach(category => loadingCatalogCategories.delete(`${category.kind}:${category.id}`));
        providerCatalog = {
            ...providerCatalog,
            categories: [...categories.values()],
            items: [...existing.values()],
            hasMore: Boolean(page.hasMore),
        };
        renderCurrentSection();
        if (document.getElementById('package-browser').classList.contains('active')) renderPackageBrowser();
        requestAnimationFrame(() => { if (content) content.scrollTop = previousScrollTop; });
        onPlaylistLoadState('success', `Loaded ${providerCatalog.items.length} playlist items.`);
    };

    window.onCatalogPageFailed = function(message) {
        loadingCatalogCategories.clear();
        onPlaylistLoadState('error', message || 'Unable to load more provider items.');
    };

    function switchNav(el, screen) {
        closePackageBrowser();
        resetCatalogSearch();
        document.querySelectorAll('.bot-nav-item').forEach(item => item.classList.remove('active'));
        el.classList.add('active');
        currentSection = screen;
        document.getElementById('home-screen').dataset.section = screen;
        const content = sectionContent[screen];
        document.getElementById('section-intro').classList.toggle('hidden', screen === 'home' || screen === 'settings');
        document.getElementById('section-title').textContent = content.title;
        document.getElementById('section-description').textContent = content.description;
        document.getElementById('row-one-title').textContent = content.rows[0];
        document.getElementById('row-two-title').textContent = content.rows[1];
        document.querySelector('.gshim').textContent = content.rows[2];
        document.getElementById('content-hero').style.display = screen === 'home' ? 'block' : 'none';
        activeSeriesEpisodes = null;
        activeSeriesTitle = '';
        selectedCatalogCategory = null;
        catalogItemLimit = 48;
        renderCurrentSection();
        document.querySelector('.app-content').scrollTo({ top: 0, behavior: 'auto' });
    }

    // 6. Video Player Overlay
    function playVideo(title = 'Crystal Sports 1') {
        if (featuredCatalogItem && currentSection === 'home' && window.CrystalPlayer) {
            if (featuredCatalogItem.kind === 'series' && typeof window.CrystalPlayer.openSeries === 'function') {
                window.CrystalPlayer.openSeries(featuredCatalogItem.id);
            } else if (typeof window.CrystalPlayer.play === 'function') {
                window.CrystalPlayer.play(featuredCatalogItem.id, featuredCatalogItem.kind);
            }
            return;
        }
        document.getElementById('player-title').textContent = title;
        document.getElementById('player-backdrop').src = mockImages[0];
        document.getElementById('live-badge').style.display = currentSection === 'tv' ? 'inline-flex' : 'none';
        document.getElementById('player-program').textContent = currentSection === 'tv'
            ? 'البث المباشر — يعمل الآن'
            : currentSection === 'series' ? 'الموسم 1 — الحلقة 4' : 'جاهز للمشاهدة بجودة عالية';
        document.getElementById('player-screen').classList.add('active');
    }
    function closePlayer() {
        document.getElementById('player-screen').classList.remove('active');
    }

    // 7. Category Chips
    function selectChip(el) {
        document.querySelectorAll('#category-chips button').forEach(btn => {
            btn.classList.remove('bg-cs-gold', 'text-cs-bg');
            btn.classList.add('glass-btn', 'text-white');
        });
        el.classList.add('bg-cs-gold', 'text-cs-bg');
        el.classList.remove('glass-btn', 'text-white');
    }

    function renderCategories(categories) {
        document.getElementById('category-chips').innerHTML = categories.map((category, index) =>
            `<button onclick="selectChip(this)" class="${index === 0 ? 'bg-cs-gold text-cs-bg font-bold' : 'glass-btn text-white font-medium'} px-4 py-1.5 rounded-full text-xs flex-shrink-0">${category}</button>`
        ).join('');
    }

    // 8. Favorite Toggle
    function toggleFav(el) {
        const icon = el.querySelector('span');
        if(icon.dataset.icon === 'solar:add-circle-linear') {
            icon.setAttribute('data-icon', 'solar:check-circle-bold');
            el.classList.add('bg-cs-gold/20', 'text-cs-gold');
            el.classList.remove('text-white');
        } else {
            icon.setAttribute('data-icon', 'solar:add-circle-linear');
            el.classList.remove('bg-cs-gold/20', 'text-cs-gold');
            el.classList.add('text-white');
        }
    }

    function openSearch() {
        if (!providerCatalog) {
            alert('سجّل الدخول إلى قائمة أولاً لبدء البحث.');
            return;
        }
        if (currentSection === 'home') {
            const liveNav = document.querySelector('.bot-nav-item[onclick*="\'tv\'"]');
            if (liveNav) switchNav(liveNav, 'tv');
        }
        if (catalogKindForSection(currentSection)) {
            const toolbar = document.getElementById('package-toolbar');
            toolbar.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setTimeout(() => document.getElementById('catalog-search-input').focus(), 180);
            return;
        }
        alert('اختر القنوات أو الأفلام أو المسلسلات للبحث في العناصر المحمّلة.');
    }

    let largestLoginViewport = window.innerHeight;
    function syncLoginViewport() {
        const viewport = window.visualViewport;
        const height = Math.round(viewport ? viewport.height : window.innerHeight);
        const frame = document.querySelector('.phone-frame');
        if (frame) frame.style.height = `${height}px`;
        largestLoginViewport = Math.max(largestLoginViewport, window.innerHeight, height);
        const keyboardOpen = largestLoginViewport - height > 120;
        document.documentElement.classList.toggle('keyboard-open', keyboardOpen);
        if (!keyboardOpen) return;
        const active = document.activeElement;
        if (active && active.matches('#login-screen input')) {
            requestAnimationFrame(() => active.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        }
    }
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncLoginViewport);
        window.visualViewport.addEventListener('scroll', syncLoginViewport);
    }
    window.addEventListener('resize', syncLoginViewport);
    document.addEventListener('focusin', event => {
        if (!event.target.matches('#login-screen input')) return;
        setTimeout(syncLoginViewport, 180);
        setTimeout(() => event.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
    });
    syncLoginViewport();

    // 9. Generate Content Rows
    const mockImages = [
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png",
        "brand-logo.png"
    ];

    function generateAppRow(rowId, names) {
        const row = document.getElementById(rowId);
        let html = '';
        for(let i=0; i<names.length; i++) {
            const img = mockImages[i % mockImages.length];
            html += `
                <div class="row-card" onclick="playVideo('${names[i]}')">
                    <img src="${img}" alt="Content" loading="lazy" decoding="async">
                    <div class="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex items-end p-2">
                        <div><div class="text-white text-[11px] font-bold">${names[i]}</div><div class="text-cs-mut text-[8px] mt-0.5">HD • Crystal Stream</div></div>
                    </div>
                </div>
            `;
        }
        row.innerHTML = html;
    }
    
    loadUiPreferences();
    loadPlayerPreferences();
    renderCategories(sectionContent.home.categories);
    generateAppRow('recent-row', sectionContent.home.names);
    generateAppRow('trending-row', [...sectionContent.home.names].reverse());
    generateAppRow('exclusive-row', sectionContent.home.names.slice(1).concat(sectionContent.home.names[0]));


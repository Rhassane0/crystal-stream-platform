/* +Nova — screen rendering. Reads Bridge state, never touches
 * window.CrystalPlayer or a native callback directly. */

const View = (function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const filters = { live: null, movies: null, series: null };
  let currentSection = 'home';

  // The UI has a "movies" section/nav-destination, but the backend/native
  // contract's `kind` values are strictly 'live' | 'vod' | 'series' — this is
  // the one place that translates between the two so a section name never
  // accidentally leaks into a Bridge/native call as a bogus "kind".
  const CATALOG_KIND = { live: 'live', movies: 'vod', series: 'series' };

  /* ---------------------------- helpers ---------------------------- */

  function tintFor(id) {
    let hash = 0;
    const str = String(id || '');
    for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    return hash % 6;
  }

  function qualityFor(title) {
    const t = (title || '').toUpperCase();
    if (/\b4K\b|\bUHD\b/.test(t)) return '4K';
    if (/\bFHD\b|\b1080P?\b/.test(t)) return 'FHD';
    if (/\bHEVC\b|\bH\.?265\b/.test(t)) return 'HEVC';
    if (/\bSD\b|\b(480|576)P?\b/.test(t)) return 'SD';
    return 'HD';
  }

  function categoryName(kind, categoryId) {
    if (!Bridge.state.catalog || !categoryId) return '';
    const cat = Bridge.state.catalog.categories.find((c) => c.id === categoryId && c.kind === kind);
    return cat ? packageDisplayName(cat.name) : '';
  }

  function monogram(title) {
    const clean = (title || '').trim();
    return clean ? clean.charAt(0).toUpperCase() : '+';
  }

  function iconFor(kind) { return kind === 'live' ? 'i-live' : kind === 'series' ? 'i-layers' : 'i-film'; }

  function fallbackArtNode(item) {
    const div = document.createElement('div');
    div.className = 'art-fill';
    const mono = document.createElement('span');
    mono.className = 'art-mono';
    mono.textContent = monogram(item.title);
    div.appendChild(mono);
    if (item.kind) div.insertAdjacentHTML('beforeend', `<svg class="icon"><use href="#${iconFor(item.kind)}"/></svg>`);
    return div;
  }

  // Builds the actual artwork node (a real DOM element, not an HTML string) so
  // a failed image load can be swapped for the fallback via a normal
  // addEventListener — no inline onerror="" string-building required.
  function artNode(item) {
    if (!item.logoUrl) return fallbackArtNode(item);
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.src = item.logoUrl;
    img.addEventListener('error', () => img.replaceWith(fallbackArtNode(item)), { once: true });
    return img;
  }

  // Live channel cover: the logo, crisp and large, over a blurred enlargement
  // of itself so the tile takes on the channel's own colours. Falls back to
  // the monogram when there is no logo or it fails to load.
  function liveArtNode(item) {
    if (!item.logoUrl) return fallbackArtNode(item);
    const wrap = document.createElement('div');
    wrap.className = 'art-cover';
    const blur = document.createElement('img');
    blur.className = 'art-blur';
    blur.loading = 'lazy';
    blur.alt = '';
    blur.src = item.logoUrl;
    blur.addEventListener('error', () => blur.remove(), { once: true });
    const logo = document.createElement('img');
    logo.className = 'art-logo';
    logo.loading = 'lazy';
    logo.alt = '';
    logo.src = item.logoUrl;
    logo.addEventListener('error', () => wrap.replaceWith(fallbackArtNode(item)), { once: true });
    wrap.appendChild(blur);
    wrap.appendChild(logo);
    return wrap;
  }

  /* ---------------------------- watch history ---------------------------- */
  // "Last watched" is a local, per-device list of what the user opened, newest
  // first. Native only reports resume positions (and none for live), so this
  // is the only record of *order* — kept in localStorage, capped at 40.
  const HISTORY_KEY = 'nova-watch-history';
  function readHistory() {
    try { const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch (e) { return []; }
  }
  function writeHistory(entries) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 40))); } catch (e) { /* storage full or disabled: history is best-effort */ }
  }
  function snapshotOf(item) {
    return item ? { title: item.title, logoUrl: item.logoUrl || null, categoryId: item.categoryId || null, year: item.year || null, description: item.description || null } : null;
  }
  function recordWatch(kind, id) {
    if (!kind || !id) return;
    const key = Bridge.itemKey(kind, id);
    const entry = { key, kind, id: String(id), at: Date.now(), snap: snapshotOf(Bridge.getItem(kind, id)) };
    writeHistory([entry].concat(readHistory().filter((h) => h.key !== key)));
  }
  function clearHistory() { writeHistory([]); }
  // First run on a device that already has resume positions (recorded by
  // older builds): seed the history from them so the rail is not empty.
  function seedHistoryFromProgress() {
    const ids = Object.keys(Bridge.state.playbackProgress);
    if (!ids.length) return [];
    const now = Date.now();
    const entries = ids.map((id, i) => {
      const item = Bridge.allItems().find((it) => it.id === id);
      return item ? { key: Bridge.itemKey(item.kind, item.id), kind: item.kind, id: String(item.id), at: now - i * 60000, snap: snapshotOf(item) } : null;
    }).filter(Boolean);
    if (entries.length) writeHistory(entries);
    return entries;
  }
  function historyItems() {
    let entries = readHistory();
    if (!entries.length) entries = seedHistoryFromProgress();
    return entries.map((h) => Bridge.getItem(h.kind, h.id) || (h.snap ? Object.assign({ id: h.id, kind: h.kind }, h.snap) : null)).filter(Boolean);
  }
  // An item shown from a history snapshot may not be in this session's
  // catalog yet (native resolves play() against what it has loaded). Pull its
  // package page first and play as soon as the page lands.
  let pendingPlay = null;
  function playItem(item) {
    recordWatch(item.kind, item.id);
    if (!Bridge.getItem(item.kind, item.id) && item.categoryId && item.kind !== 'episode') {
      pendingPlay = { kind: item.kind, id: item.id, until: Date.now() + 15000 };
      Bridge.loadCatalogPage(item.kind, item.categoryId, 0);
      return;
    }
    Bridge.play(item.id, item.kind);
  }
  function flushPendingPlay() {
    if (!pendingPlay) return;
    if (Date.now() > pendingPlay.until) { pendingPlay = null; return; }
    if (Bridge.getItem(pendingPlay.kind, pendingPlay.id)) {
      const { kind, id } = pendingPlay;
      pendingPlay = null;
      Bridge.play(id, kind);
    }
  }
  let lastEpisodeId = null;
  function playEpisode(seriesId, episode) {
    recordWatch('series', seriesId);
    lastEpisodeId = episode.id;
    Bridge.play(episode.id, 'episode');
  }
  // Called when native reports that playback reached the end. Returns the
  // episode it started, or null when there is nothing to continue with.
  function playNextEpisode(endedItemId) {
    const series = Bridge.state.currentSeries;
    if (!series || !series.episodes || endedItemId !== lastEpisodeId) return null;
    const ordered = series.episodes.slice().sort((a, b) => (a.season - b.season) || (a.episode - b.episode));
    const idx = ordered.findIndex((ep) => ep.id === endedItemId);
    const next = idx >= 0 ? ordered[idx + 1] : null;
    if (!next) return null;
    playEpisode(series.seriesId, next);
    return next;
  }

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  }

  /* ---------------------------- cards ---------------------------- */

  function favoriteButton(item) {
    const key = Bridge.itemKey(item.kind, item.id);
    const btn = document.createElement('button');
    btn.className = 'card-favorite';
    btn.type = 'button';
    btn.setAttribute('aria-label', I18N.t('إضافة إلى المفضلة', 'Add to favorites'));
    const paint = () => {
      const active = Bridge.state.favoriteIds.has(key);
      btn.classList.toggle('active', active);
      btn.innerHTML = `<svg class="icon${active ? ' filled' : ''}"><use href="#i-heart"/></svg>`;
    };
    paint();
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      Bridge.toggleFavorite(item.id, item.kind);
      paint();
    });
    return btn;
  }

  // Cards are <div> (not <button>) because each one hosts a nested,
  // independently-clickable favorite button — a button can't validly
  // contain another interactive button.
  function posterCard(item, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'card card-poster' + (item.kind === 'live' ? ' card-poster-live' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    const progressEntry = Bridge.state.playbackProgress[item.id];
    const progress = opts.progress != null ? opts.progress
      : (progressEntry && progressEntry.durationMs > 0 ? progressEntry.positionMs / progressEntry.durationMs : null);
    const quality = qualityFor(item.title);
    el.innerHTML = `
      <div class="art art-${tintFor(item.id)}">
        <span class="badge-quality ${quality === '4K' ? 'q-4k' : ''}">${quality === '4K' ? '4K/UHD' : quality}</span>
        ${item.year ? `<span class="art-year">${escapeHtml(item.year)}</span>` : ''}
        ${item.kind === 'live' ? `<span class="art-live-pill"><span class="dot"></span><span>${I18N.t('مباشر', 'Live')}</span></span>` : ''}
        ${progress ? `<div class="card-progress"><i style="width:${Math.round(progress * 100)}%"></i></div>` : ''}
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-meta">${escapeHtml(opts.meta || categoryName(item.kind, item.categoryId) || item.year || '')}</div>
      </div>`;
    const art = el.querySelector('.art');
    art.prepend(item.kind === 'live' ? liveArtNode(item) : artNode(item));
    art.appendChild(favoriteButton(item));
    const open = () => { if (item.kind === 'series') openSeriesDetail(item.id); else playItem(item); };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return el;
  }

  function channelCard(item) {
    const el = document.createElement('div');
    el.className = 'card card-channel';
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    const quality = qualityFor(item.title);
    el.innerHTML = `
      <div class="art art-${tintFor(item.id)}">
        <span class="badge-quality ${quality === '4K' ? 'q-4k' : ''}">${quality === '4K' ? '4K/UHD' : quality}</span>
        <span class="art-live-pill"><span class="dot"></span><span>${I18N.t('مباشر', 'Live')}</span></span>
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-meta">${escapeHtml(categoryName('live', item.categoryId))}</div>
      </div>`;
    const art = el.querySelector('.art');
    art.prepend(liveArtNode(item));
    art.appendChild(favoriteButton(item));
    const open = () => playItem(item);
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return el;
  }

  /* ---------------------------- chips ---------------------------- */

  function renderChipbar(container, section) {
    const kind = CATALOG_KIND[section];
    container.innerHTML = '';
    const categories = (Bridge.state.catalog ? Bridge.state.catalog.categories : []).filter((c) => c.kind === kind);
    const allChip = document.createElement('button');
    allChip.className = 'chip' + (filters[section] == null ? ' active' : '');
    allChip.textContent = I18N.t('الكل', 'All');
    allChip.addEventListener('click', () => { filters[section] = null; renderSection(section); });
    container.appendChild(allChip);
    categories.forEach((cat) => {
      const chip = document.createElement('button');
      chip.className = 'chip' + (filters[section] === cat.id ? ' active' : '');
      chip.textContent = cat.itemCount != null ? `${packageDisplayName(cat.name)} · ${cat.itemCount}` : packageDisplayName(cat.name);
      chip.addEventListener('click', () => {
        filters[section] = cat.id;
        if (Bridge.itemsFor(kind, cat.id).length === 0) Bridge.loadCatalogPage(kind, cat.id, 0);
        renderSection(section);
      });
      container.appendChild(chip);
    });
    const active = container.querySelector('.chip.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  /* ---------------------------- sections ---------------------------- */

  let heroPool = [];
  let heroIndex = 0;
  let heroTimer = null;

  function paintHero(item) {
    $('#home-hero-title').textContent = item.title;
    $('#home-hero-meta').textContent = [categoryName(item.kind, item.categoryId), item.description].filter(Boolean).join(' · ').slice(0, 90);
    const quality = qualityFor(item.title);
    $('#home-hero-kicker').textContent = item.kind === 'series' ? I18N.t('موسم جديد', 'New season') : I18N.t('مختارات لك', 'Picked for you');
    const kindLabel = item.kind === 'series' ? I18N.t('مسلسل', 'Series') : item.kind === 'live' ? I18N.t('مباشر', 'Live') : I18N.t('فيلم', 'Movie');
    $('#home-hero-tags').innerHTML = [
      `<span class="hero-tag ${quality === '4K' ? 'gold' : ''}">${quality}</span>`,
      item.year ? `<span class="hero-tag">${escapeHtml(item.year)}</span>` : '',
      `<span class="hero-tag">${kindLabel}</span>`,
    ].join('');
    const heroArt = $('#home-hero-art');
    heroArt.className = 'hero-art art-' + tintFor(item.id);
    heroArt.innerHTML = '';
    heroArt.appendChild(artNode(item));
    $('#home-hero-play').onclick = () => { if (item.kind === 'series') openSeriesDetail(item.id); else playItem(item); };
    $('#home-hero-title').onclick = () => { if (item.kind === 'series') openSeriesDetail(item.id); };
    const addBtn = $('#home-hero-add');
    const key = Bridge.itemKey(item.kind, item.id);
    addBtn.classList.toggle('active', Bridge.state.favoriteIds.has(key));
    addBtn.onclick = () => { Bridge.toggleFavorite(item.id, item.kind); addBtn.classList.toggle('active', Bridge.state.favoriteIds.has(key)); };
    $$('.hero-dots span', $('#home-hero')).forEach((dot, i) => dot.classList.toggle('active', i === heroIndex));
  }

  function advanceHero() {
    if (!heroPool.length) return;
    heroIndex = (heroIndex + 1) % heroPool.length;
    paintHero(heroPool[heroIndex]);
  }

  /* ---------------------------- home rails ---------------------------- */

  // Raw (un-prettified) category name, used only for keyword matching.
  function categoryRaw(kind, categoryId) {
    if (!Bridge.state.catalog || !categoryId) return '';
    const cat = Bridge.state.catalog.categories.find((c) => c.id === categoryId && c.kind === kind);
    return cat ? cat.name : '';
  }

  const SPORT_RE = /sport|bein|ssc|football|soccer|league|liga|uefa|f1|nba|ufc|wwe|match|رياض|كرة|دوري/i;
  const KIDS_RE = /kids?|cartoon|anime|animation|disney|nick|junior|baby|toon|أطفال|اطفال|كرتون|انمي|أنمي|أنيميشن/i;
  const matches = (re, item) => re.test(item.title || '') || re.test(categoryRaw(item.kind, item.categoryId));
  const uniq = (items) => {
    const seen = new Set();
    return items.filter((it) => {
      if (!it) return false;
      const k = Bridge.itemKey(it.kind, it.id);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  // One rail: <div class="rail"><div class="rail-head">…</div><div class="rail-track">…</div></div>
  // `icon` is an emoji string, or { badge: '4K' } for the gold text badge.
  // All-live lists use the landscape channel card; anything mixed uses posters
  // for every item so one rail never mixes two card heights.
  function cardFactory(items) {
    const allLive = items.length > 0 && items.every((i) => i.kind === 'live');
    return (item) => (allLive ? channelCard(item) : posterCard(item));
  }

  function buildRail(spec) {
    const items = uniq(spec.items || []);
    if (!items.length) return null;
    const rail = document.createElement('div');
    rail.className = 'rail';
    const iconHtml = spec.icon && spec.icon.badge
      ? `<span class="rail-badge">${escapeHtml(spec.icon.badge)}</span>`
      : `<span class="rail-emoji">${spec.icon || ''}</span>`;
    rail.innerHTML = `
      <div class="rail-head">
        <div class="rail-title">${iconHtml}<div class="rail-title-copy"><h2>${escapeHtml(I18N.t(spec.ar, spec.en))}</h2>${spec.sub ? `<span class="rail-count">${escapeHtml(spec.sub)}</span>` : ''}</div></div>
        ${spec.seeAll !== false ? `<button class="see-all"><span>${I18N.t('عرض الكل', 'See all')}</span><svg class="icon icon-flip-ltr"><use href="#i-chevron-left"/></svg></button>` : ''}
      </div>
      <div class="rail-track"></div>`;
    const track = rail.querySelector('.rail-track');
    const card = cardFactory(items);
    items.slice(0, spec.limit || 12).forEach((item) => track.appendChild(card(item)));
    const seeAll = rail.querySelector('.see-all');
    if (seeAll) {
      seeAll.addEventListener('click', () => openBrowse({
        ar: spec.ar, en: spec.en, icon: spec.icon, items, kind: spec.kind, categoryId: spec.categoryId, tab: spec.tab || 'home',
      }));
    }
    return rail;
  }

  function renderHome() {
    if (!Bridge.state.catalog) return;
    const rails = Bridge.state.catalog.rails || {};
    const all = Bridge.allItems();
    const live = all.filter((i) => i.kind === 'live');
    const vod = all.filter((i) => i.kind === 'vod');
    const series = all.filter((i) => i.kind === 'series');

    // Featured hero: prefer movies/series with artwork; live only as a last resort.
    const featuredPool = [].concat(rails.trending || [], rails.latest || [], rails.recommended || [], vod, series);
    heroPool = uniq(featuredPool.filter((it) => it.logoUrl && it.kind !== 'live')).slice(0, 5);
    if (!heroPool.length) heroPool = uniq(featuredPool.filter((it) => it.logoUrl)).slice(0, 5);
    if (!heroPool.length) heroPool = featuredPool.slice(0, 1);
    if (heroPool.length) {
      heroIndex = Math.min(heroIndex, heroPool.length - 1);
      const dots = $('#home-hero-dots');
      dots.innerHTML = heroPool.length > 1 ? heroPool.map(() => '<span></span>').join('') : '';
      paintHero(heroPool[heroIndex]);
      $('#home-hero').hidden = false;
      clearInterval(heroTimer);
      if (heroPool.length > 1) heroTimer = setInterval(advanceHero, 7000);
    } else {
      $('#home-hero').hidden = true;
      clearInterval(heroTimer);
    }

    const continueItems = Object.keys(Bridge.state.playbackProgress)
      .map((id) => all.find((it) => it.id === id)).filter(Boolean);
    const favorites = all.filter((it) => Bridge.state.favoriteIds.has(Bridge.itemKey(it.kind, it.id)));
    const trending = (rails.trending || []).length ? rails.trending : live.slice(0, 12).concat(vod.slice(0, 6));
    const fourK = all.filter((it) => qualityFor(it.title) === '4K');
    const sports = live.filter((it) => matches(SPORT_RE, it));
    const kids = all.filter((it) => matches(KIDS_RE, it));
    const recommended = (rails.recommended || []).length ? rails.recommended : series.slice(0, 12);
    const latest = (rails.latest || []).length ? rails.latest : vod.slice(0, 12);
    const recent = all.slice(-12).reverse();

    const specs = [
      { ar: 'آخر ما شاهدت', en: 'Last watched', icon: '🕘', items: historyItems() },
      { ar: 'أكمل المشاهدة', en: 'Continue watching', icon: '⏯️', items: continueItems, seeAll: false },
      { ar: 'الأكثر مشاهدة', en: 'Most watched', icon: '👑', items: trending },
      { ar: 'أفضل جودة 4K', en: 'Best in 4K', icon: { badge: '4K' }, items: fourK },
      { ar: 'الرياضة', en: 'Sports', icon: '⚽', items: sports },
      { ar: 'أطفال', en: 'Kids', icon: '🎨', items: kids },
      { ar: 'المفضلة', en: 'Favorites', icon: '❤️', items: favorites },
      { ar: 'مقترح لك', en: 'Recommended for you', icon: '💡', items: recommended },
      { ar: 'أحدث الأفلام', en: 'Latest movies', icon: '🔑', items: latest },
      { ar: 'المسلسلات', en: 'Series', icon: '⭐', items: series },
      { ar: 'القنوات المباشرة', en: 'Live channels', icon: '📡', items: live },
      { ar: 'أضيف حديثاً', en: 'Recently added', icon: '🆕', items: recent },
    ];
    // Rebuild off-DOM and swap in one step: clearing the container and
    // re-appending rail by rail forced layouts on a nearly empty page, which
    // clamped #app-body's scroll to the top (visible when tapping a heart).
    const container = $('#home-rails');
    const body = $('#app-body');
    const pageScroll = body.scrollTop;
    const scrollMemo = new Map();
    $$('.rail', container).forEach((old) => scrollMemo.set(old.querySelector('h2').textContent, old.querySelector('.rail-track').scrollLeft));
    const fragment = document.createDocumentFragment();
    const built = [];
    specs.forEach((spec) => { const rail = buildRail(spec); if (rail) { fragment.appendChild(rail); built.push(rail); } });
    container.replaceChildren(fragment);
    built.forEach((rail) => {
      const prev = scrollMemo.get(rail.querySelector('h2').textContent);
      if (prev) rail.querySelector('.rail-track').scrollLeft = prev;
    });
    if (body.scrollTop !== pageScroll) body.scrollTop = pageScroll;
  }

  /* ---------------------------- browse ("see all") screen ---------------------------- */

  // A full-screen grid for one rail or one provider category. Category
  // browsing pages through Bridge.loadCatalogPage; rail browsing shows the
  // already-computed item list.
  const browse = { ar: '', en: '', icon: '', items: [], kind: null, categoryId: null, tab: 'home', shown: 0 };
  // A list "See all" (e.g. every series on Home) can hold thousands of titles:
  // it is drawn in steps as the grid scrolls, like provider packages are
  // paged, so opening it never freezes the screen.
  const BROWSE_STEP = 60;

  // Where the user was in a section before leaving for the browse / package
  // screens; goSection() puts them back there on return.
  const savedScroll = {};
  function rememberScroll() { savedScroll[currentSection] = $('#app-body').scrollTop; }

  function openBrowse(spec) {
    rememberScroll();
    Object.assign(browse, { items: [], kind: null, categoryId: null, tab: 'home', shown: BROWSE_STEP }, spec);
    if (browse.categoryId && Bridge.itemsFor(browse.kind, browse.categoryId).length === 0) {
      Bridge.loadCatalogPage(browse.kind, browse.categoryId, 0);
    }
    goSection('browse');
  }

  function browseItems() {
    return browse.categoryId ? Bridge.itemsFor(browse.kind, browse.categoryId) : uniq(browse.items);
  }

  function renderBrowse() {
    const iconEl = $('#browse-icon');
    iconEl.innerHTML = browse.icon && browse.icon.badge
      ? `<span class="rail-badge">${escapeHtml(browse.icon.badge)}</span>`
      : `<span class="rail-emoji">${browse.icon || ''}</span>`;
    $('#browse-title').textContent = I18N.t(browse.ar, browse.en);
    const items = browseItems();
    const kind = browse.kind || (items[0] && items[0].kind) || 'vod';
    const grid = $('#browse-grid');
    grid.classList.toggle('grid-wide', items.length > 0 && items.every((i) => i.kind === 'live'));
    const total = browse.categoryId ? (function () {
      const cat = (Bridge.state.catalog ? Bridge.state.catalog.categories : []).find((c) => c.id === browse.categoryId && c.kind === browse.kind);
      return cat && cat.itemCount != null ? cat.itemCount : items.length;
    })() : items.length;
    $('#browse-count').textContent = `${Number(total).toLocaleString('en-US')} ${I18N.t('عنصر', 'items')}`;

    // Append only what is new so paging doesn't flash the whole grid.
    const visible = browse.categoryId ? items : items.slice(0, browse.shown || BROWSE_STEP);
    const rendered = grid.childElementCount;
    if (rendered > visible.length || (rendered && grid.dataset.key !== browseKey())) grid.innerHTML = '';
    grid.dataset.key = browseKey();
    const start = grid.childElementCount;
    const card = cardFactory(items);
    visible.slice(start).forEach((item) => grid.appendChild(card(item)));
    const loading = browse.categoryId && Bridge.isCategoryLoading(browse.kind, browse.categoryId);
    if (!items.length) {
      grid.innerHTML = `<div class="empty">${loading ? I18N.t('جارٍ التحميل…', 'Loading…') : I18N.t('لا توجد عناصر هنا بعد.', 'Nothing here yet.')}</div>`;
      grid.dataset.key = '';
    }
    $('#browse-more').hidden = !(loading && items.length);
  }

  function browseKey() { return `${browse.kind || ''}:${browse.categoryId || ''}:${browse.ar}`; }

  function maybeLoadMoreBrowse() {
    if (!browse.categoryId) {
      if ((browse.shown || BROWSE_STEP) < browseItems().length) {
        browse.shown = (browse.shown || BROWSE_STEP) + BROWSE_STEP;
        renderBrowse();
      }
      return;
    }
    if (!Bridge.categoryHasMore(browse.kind, browse.categoryId)) return;
    Bridge.loadCatalogPage(browse.kind, browse.categoryId, Bridge.itemsFor(browse.kind, browse.categoryId).length);
    $('#browse-more').hidden = false;
  }

  function updateIndexStats(section, kind) {
    const cats = (Bridge.state.catalog ? Bridge.state.catalog.categories : []).filter((c) => c.kind === kind);
    const loaded = Bridge.itemsFor(kind).length;
    const hasProviderTotal = cats.length > 0 && cats.every((c) => Number.isFinite(c.itemCount));
    const total = hasProviderTotal ? cats.reduce((sum, c) => sum + c.itemCount, 0) : null;
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const totalEl = $('#' + section + '-stat-total'); if (totalEl) totalEl.textContent = total == null ? '—' : fmt(total);
    const catEl = $('#' + section + '-stat-categories'); if (catEl) catEl.textContent = fmt(cats.length);
    const loadedEl = $('#' + section + '-stat-loaded'); if (loadedEl) loadedEl.textContent = fmt(loaded);
    const heroItems = $('#' + section + '-hero-items'); if (heroItems) heroItems.textContent = fmt(loaded);
    const heroPk = $('#' + section + '-hero-packages'); if (heroPk) heroPk.textContent = fmt(cats.length);
    const openCount = $('#' + section + '-open-count'); if (openCount) openCount.textContent = fmt(cats.length);
  }

  function railIconFor(kind) { return kind === 'live' ? 'i-live' : kind === 'series' ? 'i-star' : 'i-film'; }
  function railEmojiFor(kind) { return kind === 'live' ? '📡' : kind === 'series' ? '⭐' : '🎬'; }

  // Default landing view for Live/Movies/Series: one horizontally-scrolling
  // rail per category (like the reference "index" layout), each with its own
  // "See all" that focuses the single filtered grid for that one category.
  function renderCategoryRails(section, kind) {
    const container = $('#' + section + '-rails');
    container.innerHTML = '';
    const selectedId = filters[section];
    const all = (Bridge.state.catalog ? Bridge.state.catalog.categories : [])
      .filter((c) => c.kind === kind && (c.itemCount == null || c.itemCount > 0));
    const selected = all.find((c) => c.id === selectedId);
    const cats = (selected ? [selected] : []).concat(all.filter((c) => c !== selected)).slice(0, 12);
    if (!cats.length) {
      container.innerHTML = `<div class="empty">${I18N.t('لا توجد فئات بعد.', 'No categories yet.')}</div>`;
      return;
    }
    cats.forEach((cat) => {
      if (Bridge.itemsFor(kind, cat.id).length === 0) Bridge.loadCatalogPage(kind, cat.id, 0);
      const rail = document.createElement('div');
      rail.className = 'rail' + (cat === selected ? ' rail-selected' : '');
      const head = document.createElement('div');
      head.className = 'rail-head';
      const title = document.createElement('div');
      title.className = 'rail-title';
      title.innerHTML = `<span class="rail-icon"><svg class="icon"><use href="#${railIconFor(kind)}"/></svg></span>`;
      const copy = document.createElement('div');
      copy.className = 'rail-title-copy';
      const h2 = document.createElement('h2');
      h2.textContent = packageDisplayName(cat.name);
      const count = cat.itemCount != null ? cat.itemCount : Bridge.itemsFor(kind, cat.id).length;
      const countEl = document.createElement('span');
      countEl.className = 'rail-count';
      countEl.textContent = `${count.toLocaleString('en-US')} ${I18N.t('عنصر', 'items')}`;
      copy.appendChild(h2); copy.appendChild(countEl);
      title.appendChild(copy);
      const seeAll = document.createElement('button');
      seeAll.className = 'see-all';
      seeAll.innerHTML = `<span>${I18N.t('عرض الكل', 'See all')}</span><svg class="icon icon-flip-ltr"><use href="#i-chevron-left"/></svg>`;
      seeAll.addEventListener('click', () => openBrowse({ ar: packageDisplayName(cat.name), en: packageDisplayName(cat.name), icon: railEmojiFor(kind), kind, categoryId: cat.id, tab: section }));
      head.appendChild(title); head.appendChild(seeAll);
      const track = document.createElement('div');
      track.className = 'rail-track';
      const items = Bridge.itemsFor(kind, cat.id).slice(0, 10);
      if (!items.length) {
        track.innerHTML = `<div class="empty">${I18N.t('جارٍ التحميل…', 'Loading…')}</div>`;
      } else {
        items.forEach((item) => track.appendChild(kind === 'live' ? channelCard(item) : posterCard(item)));
      }
      rail.appendChild(head); rail.appendChild(track);
      container.appendChild(rail);
    });
  }

  function renderSection(section) {
    const kind = CATALOG_KIND[section];
    renderChipbar($('#' + section + '-chipbar'), section);
    updateIndexStats(section, kind);
    // A search is in progress on this section: keep its results on screen
    // (catalog page events re-render the section while the user is typing).
    if (activeSearchSection === section) { $('#' + section + '-rails').hidden = true; $('#' + section + '-grid').hidden = false; return; }
    $('#' + section + '-rails').hidden = false;
    $('#' + section + '-grid').hidden = true;
    renderCategoryRails(section, kind);
  }

  /* ---------------------------- package list screen ---------------------------- */
  // The numbered "all packages" index opened from a section's index card.
  // Purely a different view over Bridge.state.catalog.categories: picking a
  // row sets the same per-section filter the chip bar uses.

  const packages = { section: 'live', sort: 'provider', query: '', limit: 60 };
  const packageCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function packageDisplayName(value) {
    const original = String(value || '').trim();
    const cleaned = original
      .replace(/^\s*\d+\s*[-–—]\s*/, '')
      .replace(/[✪★☆◆◇]+/g, ' ')
      .replace(/\s*\|\s*/g, ' · ')
      .replace(/^[·\s]+|[·\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned || original || I18N.t('حزمة بدون اسم', 'Unnamed package');
  }

  function packageFamily(category) {
    const original = String((category && category.name) || '').replace(/^\s*\d+\s*[-–—]\s*/, '').trim();
    const parts = original.split('|').map((p) => p.replace(/[✪★☆◆◇]/g, '').trim()).filter(Boolean);
    if (parts.length > 1 && parts[0].length <= 20) return parts[0];
    return category.kind === 'live' ? 'LIVE' : category.kind === 'vod' ? 'VOD' : 'SERIES';
  }

  function providerPackageOrder(category, index) {
    const match = String(category.name || '').match(/^\s*(\d+)\s*[-–—]/);
    return match ? Number(match[1]) : index + 100000;
  }

  function openPackages(section) {
    rememberScroll();
    if (packages.section !== section) {
      // A different section: fresh list. Same section: keep the query, page
      // size and position so the user lands on the package they last chose.
      packages.query = '';
      packages.limit = 60;
      const input = $('#packages-search');
      if (input) input.value = '';
    }
    packages.section = section;
    packages.revealSelected = true;
    goSection('packages');
  }

  function setPackageSort(value) {
    packages.sort = value === 'name' ? 'name' : 'provider';
    packages.limit = 60;
    renderPackages();
  }

  function setPackageQuery(value) {
    packages.query = String(value || '').trim().toLocaleLowerCase();
    packages.limit = 60;
    renderPackages();
  }

  function showMorePackages() {
    packages.limit += 60;
    renderPackages();
  }

  function renderPackages() {
    const section = packages.section;
    const kind = CATALOG_KIND[section];
    const titles = { live: ['القنوات المباشرة', 'Live channels'], movies: ['الأفلام', 'Movies'], series: ['المسلسلات', 'Series'] };
    $('#packages-title').textContent = I18N.t(titles[section][0], titles[section][1]);
    $$('[data-pk-sort]').forEach((b) => b.classList.toggle('active', b.dataset.pkSort === packages.sort));

    const source = (Bridge.state.catalog ? Bridge.state.catalog.categories : []).filter((c) => c.kind === kind);
    const indexed = source.map((category, index) => ({ category, index }));
    const filtered = indexed.filter(({ category }) => !packages.query
      || `${category.name} ${packageDisplayName(category.name)} ${packageFamily(category)}`.toLocaleLowerCase().includes(packages.query));
    filtered.sort((a, b) => packages.sort === 'name'
      ? packageCollator.compare(packageDisplayName(a.category.name), packageDisplayName(b.category.name))
      : providerPackageOrder(a.category, a.index) - providerPackageOrder(b.category, b.index));

    // Make sure the chosen package is within the rendered page so it can be revealed.
    const selectedIndex = filtered.findIndex(({ category }) => category.id === filters[section]);
    if (packages.revealSelected && selectedIndex >= packages.limit) packages.limit = Math.ceil((selectedIndex + 1) / 60) * 60;
    const list = $('#packages-list');
    list.innerHTML = '';
    const visible = filtered.slice(0, packages.limit);
    visible.forEach(({ category, index }) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'pk-row' + (filters[section] === category.id ? ' selected' : '');
      const explicit = String(category.name || '').match(/^\s*(\d+)\s*[-–—]/);
      const loaded = Bridge.itemsFor(kind, category.id).length;
      const hasTotal = category.itemCount != null && Number.isFinite(Number(category.itemCount));
      const countText = hasTotal
        ? `${Number(category.itemCount).toLocaleString('en-US')} ${I18N.t('عنصر', 'items')}`
        : loaded ? I18N.t(`تم تحميل +${loaded}`, `${loaded}+ loaded`) : I18N.t('تحميل', 'Load');
      row.innerHTML = `
        <span class="pk-num">${explicit ? explicit[1] : index + 1}</span>
        <span class="pk-copy"><span class="pk-name">${escapeHtml(packageDisplayName(category.name))}</span><span class="pk-family">${escapeHtml(packageFamily(category))}</span></span>
        <span class="pk-count">${countText}</span>`;
      row.addEventListener('click', () => {
        filters[section] = category.id;
        if (Bridge.itemsFor(kind, category.id).length === 0) Bridge.loadCatalogPage(kind, category.id, 0);
        goSection(section);
        const chipbar = $('#' + section + '-chipbar');
        $('#app-body').scrollTop = Math.max(0, chipbar.offsetTop - 80);
      });
      list.appendChild(row);
    });
    if (!visible.length) list.innerHTML = `<div class="empty">${I18N.t('لا توجد حزمة مطابقة لهذا البحث.', 'No package matches this search.')}</div>`;
    if (packages.revealSelected) {
      packages.revealSelected = false;
      const row = list.querySelector('.pk-row.selected');
      if (row) requestAnimationFrame(() => row.scrollIntoView({ block: 'center' }));
    }

    $('#packages-total').textContent = source.length.toLocaleString('en-US');
    $('#packages-summary').textContent = I18N.t(`عرض ${visible.length} من ${filtered.length} حزمة`, `${visible.length} of ${filtered.length} packages`);
    const more = $('#packages-more');
    const remaining = Math.min(60, filtered.length - visible.length);
    more.hidden = remaining <= 0;
    more.textContent = I18N.t(`عرض ${remaining} حزمة تالية`, `Show next ${remaining} packages`);
  }



  /* ---------------------------- per-section search ---------------------------- */

  let activeSearchSection = null;
  let activeSearchQuery = '';

  function localMatches(kind, query) {
    const q = query.trim().toLocaleLowerCase();
    return Bridge.itemsFor(kind).filter((it) => (it.title || '').toLocaleLowerCase().includes(q)
      || categoryRaw(kind, it.categoryId).toLocaleLowerCase().includes(q));
  }

  function paintSearchGrid(section, items, pending) {
    const grid = $('#' + section + '-grid');
    grid.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'search-head';
    head.innerHTML = `<span class="search-head-title">${I18N.t('نتائج البحث عن', 'Results for')} «${escapeHtml(activeSearchQuery)}»</span><span class="search-head-count">${items.length.toLocaleString('en-US')} ${I18N.t('عنصر', 'items')}${pending ? ' · <i class="spinner"></i>' : ''}</span>`;
    grid.appendChild(head);
    grid.classList.toggle('grid-wide', items.length > 0 && items.every((i) => i.kind === 'live'));
    if (!items.length && !pending) {
      grid.insertAdjacentHTML('beforeend', `<div class="empty">${I18N.t('لا توجد نتائج مطابقة.', 'No matching results.')}</div>`);
      return;
    }
    const card = cardFactory(items);
    items.forEach((item) => grid.appendChild(card(item)));
  }

  function handleSectionSearch(section, query) {
    const kind = CATALOG_KIND[section];
    if (!query.trim()) {
      activeSearchSection = null;
      activeSearchQuery = '';
      Bridge.searchCatalog(kind, '');
      renderSection(section);
      return;
    }
    activeSearchSection = section;
    activeSearchQuery = query.trim();
    $('#' + section + '-rails').hidden = true;
    $('#' + section + '-grid').hidden = false;
    // Instant answer from what is already loaded; the provider search then
    // replaces it with the complete result set.
    paintSearchGrid(section, localMatches(kind, query), true);
    Bridge.searchCatalog(kind, query);
  }

  function renderSearchResults(result) {
    if (!activeSearchSection || !result) return;
    const kind = CATALOG_KIND[activeSearchSection];
    const local = localMatches(kind, activeSearchQuery);
    const merged = uniq((result.items || []).concat(local));
    paintSearchGrid(activeSearchSection, merged, false);
  }

  /* ---------------------------- series detail ---------------------------- */

  // Where the series page's back button returns: the "See all" list it was
  // opened from (at the same scroll position), otherwise all series as before.
  let detailReturn = 'series';
  function setDetailBack(fromBrowse) {
    const label = $('#detail-back span');
    detailReturn = fromBrowse ? 'browse' : 'series';
    label.dataset.ar = fromBrowse ? 'رجوع إلى ' + browse.ar : 'العودة إلى كل المسلسلات';
    label.dataset.en = fromBrowse ? 'Back to ' + browse.en : 'Back to all series';
    label.textContent = I18N.t(label.dataset.ar, label.dataset.en);
  }
  function detailBack() { goSection(detailReturn); }

  function openSeriesDetail(seriesId) {
    const fromBrowse = currentSection === 'browse';
    if (fromBrowse) rememberScroll();
    setDetailBack(fromBrowse);
    Bridge.openSeries(seriesId);
    goSection('series-detail');
    $('#ep-list').innerHTML = `<div class="empty">${I18N.t('جارٍ تحميل الحلقات…', 'Loading episodes…')}</div>`;
    $('#season-row').innerHTML = '';
    const parent = Bridge.getItem('series', seriesId);
    if (parent) fillSeriesHeader(parent);
  }

  function fillSeriesHeader(item) {
    $('#detail-title').textContent = item.title;
    const detailArt = $('#detail-art');
    detailArt.className = 'hero-art art-' + tintFor(item.id);
    detailArt.innerHTML = '';
    detailArt.appendChild(artNode(item));
    $('#detail-synopsis').textContent = item.description || '';
    const tags = $('#detail-tags');
    tags.innerHTML = '';
    [item.year, categoryName('series', item.categoryId)].filter(Boolean).forEach((t) => {
      const span = document.createElement('span'); span.className = 'tag'; span.textContent = t; tags.appendChild(span);
    });
  }

  let activeSeason = 0;
  function renderSeriesDetail(seriesData) {
    if (seriesData.parent) fillSeriesHeader(seriesData.parent);
    const bySeason = new Map();
    seriesData.episodes.forEach((ep) => {
      if (!bySeason.has(ep.season)) bySeason.set(ep.season, []);
      bySeason.get(ep.season).push(ep);
    });
    const seasons = Array.from(bySeason.keys()).sort((a, b) => a - b);
    seasons.forEach((s) => bySeason.get(s).sort((a, b) => a.episode - b.episode));
    activeSeason = Math.min(activeSeason, Math.max(seasons.length - 1, 0));

    const seasonRow = $('#season-row');
    seasonRow.innerHTML = '';
    if (seasons.length > 1) {
      seasons.forEach((s, idx) => {
        const chip = document.createElement('button');
        chip.className = 'season-chip' + (idx === activeSeason ? ' active' : '');
        chip.textContent = `${I18N.t('الموسم', 'Season')} ${s}`;
        chip.addEventListener('click', () => { activeSeason = idx; renderSeriesDetail(seriesData); });
        seasonRow.appendChild(chip);
      });
    }

    const episodes = bySeason.get(seasons[activeSeason]) || [];
    const epList = $('#ep-list');
    epList.innerHTML = '';
    $('#detail-play').onclick = () => { if (episodes[0]) playEpisode(seriesData.seriesId, episodes[0]); };
    episodes.forEach((ep) => {
      const progressEntry = Bridge.state.playbackProgress[ep.id];
      const progress = progressEntry && progressEntry.durationMs > 0 ? progressEntry.positionMs / progressEntry.durationMs : 0;
      const row = document.createElement('button');
      row.className = 'ep-row';
      row.innerHTML = `
        <div class="ep-thumb art-${tintFor(seriesData.seriesId)}">
          <div class="play-dot"><svg class="icon filled"><use href="#i-play"/></svg></div>
          ${progress > 0 ? `<div class="card-progress"><i style="width:${Math.round(progress * 100)}%"></i></div>` : ''}
        </div>
        <div class="ep-copy">
          <div class="ep-num">${I18N.t('الموسم', 'Season')} ${ep.season} · ${I18N.t('الحلقة', 'Episode')} ${ep.episode}</div>
          <div class="ep-title">${escapeHtml(ep.title)}</div>
          ${ep.description ? `<div class="ep-meta">${escapeHtml(ep.description)}</div>` : ''}
        </div>`;
      if (ep.logoUrl) row.querySelector('.ep-thumb').prepend(artNode(ep));
      row.addEventListener('click', () => playEpisode(seriesData.seriesId, ep));
      epList.appendChild(row);
    });
  }

  /* ---------------------------- global search ---------------------------- */

  // Instant, client-side search over everything already loaded — no network
  // round-trip, so it stays responsive while typing. The per-section index
  // screens (Live/Movies/Series) additionally offer a real server-side
  // search scoped to that one kind via Bridge.searchCatalog.
  const globalSearch = { query: '', pendingKinds: [], serverItems: [], busy: false };
  const SECTION_FOR_KIND = { live: 'live', vod: 'movies', series: 'series' };

  function globalSearchActive() { return Boolean(globalSearch.query) && $('#search-panel').classList.contains('open'); }

  function requestNextGlobalKind() {
    const kind = globalSearch.pendingKinds.shift();
    globalSearch.busy = Boolean(kind);
    if (kind) Bridge.searchCatalog(kind, globalSearch.query);
  }

  function paintGlobalSearch() {
    const grid = $('#search-results');
    const q = globalSearch.query;
    const needle = q.toLocaleLowerCase();
    const cats = (Bridge.state.catalog ? Bridge.state.catalog.categories : [])
      .filter((c) => (c.name || '').toLocaleLowerCase().includes(needle) || packageDisplayName(c.name).toLocaleLowerCase().includes(needle))
      .slice(0, 12);
    const local = Bridge.allItems().filter((it) => (it.title || '').toLocaleLowerCase().includes(needle)
      || categoryRaw(it.kind, it.categoryId).toLocaleLowerCase().includes(needle));
    const items = uniq(globalSearch.serverItems.concat(local)).slice(0, 60);

    grid.innerHTML = '';
    grid.classList.toggle('grid-wide', items.length > 0 && items.every((i) => i.kind === 'live'));
    const head = document.createElement('div');
    head.className = 'search-head';
    head.innerHTML = `<span class="search-head-title">${I18N.t('نتائج البحث عن', 'Results for')} «${escapeHtml(q)}»</span><span class="search-head-count">${items.length.toLocaleString('en-US')} ${I18N.t('عنصر', 'items')}${globalSearch.busy ? ' · <i class="spinner"></i>' : ''}</span>`;
    grid.appendChild(head);
    if (cats.length) {
      const row = document.createElement('div');
      row.className = 'search-packages';
      row.innerHTML = `<span class="search-packages-label">${I18N.t('حزم', 'Packages')}</span>`;
      cats.forEach((cat) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip chip-pk';
        chip.innerHTML = `<span>${railEmojiFor(cat.kind)}</span><span>${escapeHtml(packageDisplayName(cat.name))}</span>${cat.itemCount != null ? `<b>${cat.itemCount}</b>` : ''}`;
        chip.addEventListener('click', () => {
          $('#search-panel').classList.remove('open');
          openBrowse({ ar: packageDisplayName(cat.name), en: packageDisplayName(cat.name), icon: railEmojiFor(cat.kind), kind: cat.kind, categoryId: cat.id, tab: SECTION_FOR_KIND[cat.kind] || 'home' });
        });
        row.appendChild(chip);
      });
      grid.appendChild(row);
    }
    if (!items.length && !globalSearch.busy) {
      grid.insertAdjacentHTML('beforeend', `<div class="empty">${I18N.t('لا توجد نتائج مطابقة.', 'No matching results.')}</div>`);
      return;
    }
    const card = cardFactory(items);
    items.forEach((item) => grid.appendChild(card(item)));
  }

  function renderGlobalSearch(query) {
    const grid = $('#search-results');
    const q = query.trim();
    globalSearch.query = q;
    globalSearch.serverItems = [];
    if (!q) {
      globalSearch.pendingKinds = [];
      globalSearch.busy = false;
      Bridge.searchCatalog('live', ''); // cancels any pending provider search
      grid.innerHTML = `<div class="empty">${I18N.t('اكتب للبحث في أفلامك ومسلسلاتك وقنواتك.', 'Type to search your movies, series and channels.')}</div>`;
      return;
    }
    // Instant local answer, then the provider is asked for each kind in turn
    // (the bridge runs one provider search at a time).
    globalSearch.pendingKinds = ['live', 'vod', 'series'];
    globalSearch.busy = true;
    paintGlobalSearch();
    requestNextGlobalKind();
  }

  // Single entry point for provider search results: routes to whichever
  // search (header or section) is currently active.
  function onSearchResult(result) {
    if (globalSearchActive()) {
      if (result && Array.isArray(result.items)) globalSearch.serverItems = globalSearch.serverItems.concat(result.items);
      requestNextGlobalKind();
      paintGlobalSearch();
      return;
    }
    renderSearchResults(result);
  }

  /* ---------------------------- shortcut views ---------------------------- */

  function renderFavorites() {
    const grid = $('#favorites-grid');
    const items = Bridge.allItems().filter((it) => Bridge.state.favoriteIds.has(Bridge.itemKey(it.kind, it.id)));
    grid.innerHTML = items.length
      ? ''
      : `<div class="empty">${I18N.t('لا توجد عناصر في المفضلة بعد.', 'Nothing in your favorites yet.')}</div>`;
    grid.classList.toggle('grid-wide', items.length > 0 && items.every((i) => i.kind === 'live'));
    const card = cardFactory(items);
    items.forEach((item) => grid.appendChild(card(item)));
  }

  function renderRecent() {
    const grid = $('#recent-grid');
    const items = Bridge.allItems().slice(-24).reverse();
    grid.innerHTML = items.length
      ? ''
      : `<div class="empty">${I18N.t('لا توجد عناصر بعد.', 'Nothing to show yet.')}</div>`;
    grid.classList.toggle('grid-wide', items.length > 0 && items.every((i) => i.kind === 'live'));
    const card = cardFactory(items);
    items.forEach((item) => grid.appendChild(card(item)));
  }

  /* ---------------------------- settings ---------------------------- */

  function renderSettings() {
    const email = Bridge.accountEmail();
    const emailEl = $('#settings-email');
    emailEl.hidden = !email;
    emailEl.textContent = email;
    $('#settings-device').textContent = Bridge.state.deviceIdentity.deviceKey || '—';
    const toggle = $('#toggle-autoresume');
    toggle.classList.toggle('on', Boolean(Bridge.state.playerSettings.autoResume));
  }

  /* ---------------------------- navigation ---------------------------- */

  // Which bottom-nav tab a section "belongs" to (the package list belongs to
  // the section it was opened from, series detail to Series, the home
  // shortcuts' screens to Home).
  function navTabFor(name) {
    if (name === 'packages') return packages.section;
    if (name === 'browse') return browse.tab;
    if (name === 'series-detail') return 'series';
    if (name === 'favorites' || name === 'recent') return 'home';
    return name;
  }

  function goSection(name) {
    currentSection = name;
    const tab = navTabFor(name);
    $$('.section').forEach((s) => s.classList.toggle('active', s.dataset.section === name));
    $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.goto === tab));
    $('#app-body').scrollTop = 0;
    $('#notif-panel').classList.remove('open');
    if (name === 'live' || name === 'movies' || name === 'series') renderSection(name);
    if (name === 'packages') renderPackages();
    if (name === 'browse') { $('#browse-grid').innerHTML = ''; renderBrowse(); }
    if (name === 'settings') renderSettings();
    if (name === 'favorites') renderFavorites();
    if (name === 'recent') renderRecent();
    if (savedScroll[name] != null) { $('#app-body').scrollTop = savedScroll[name]; delete savedScroll[name]; }
  }

  // Re-paint whatever is on screen with the current language (static strings
  // are swapped by I18N.apply; this covers the JS-generated ones).
  function rerender() {
    if (!Bridge.state.catalog) return;
    renderHome();
    if (['live', 'movies', 'series'].includes(currentSection)) renderSection(currentSection);
    else if (currentSection === 'packages') renderPackages();
    else if (currentSection === 'browse') { $('#browse-grid').innerHTML = ''; renderBrowse(); }
    else if (currentSection === 'favorites') renderFavorites();
    else if (currentSection === 'recent') renderRecent();
    else if (currentSection === 'series-detail' && Bridge.state.currentSeries) renderSeriesDetail(Bridge.state.currentSeries);
  }

  function wireScrollPaging() {
    $('#app-body').addEventListener('scroll', () => {
      const body = $('#app-body');
      if (body.scrollTop + body.clientHeight <= body.scrollHeight - 400) return;
      if (currentSection === 'browse') maybeLoadMoreBrowse();
    });
  }

  return {
    goSection,
    renderHome,
    renderSection,
    renderSeriesDetail,
    renderSettings,
    renderFavorites,
    renderRecent,
    renderGlobalSearch,
    handleSectionSearch,
    renderSearchResults,
    onSearchResult,
    playNextEpisode,
    clearHistory,
    openSeriesDetail,
    detailBack,
    openPackages,
    openBrowse,
    playItem,
    flushPendingPlay,
    historyItems,
    renderBrowse,
    get browseTab() { return browse.tab; },
    renderPackages,
    setPackageSort,
    setPackageQuery,
    showMorePackages,
    rerender,
    wireScrollPaging,
    get currentSection() { return currentSection; },
    get packagesSection() { return packages.section; },
  };
})();

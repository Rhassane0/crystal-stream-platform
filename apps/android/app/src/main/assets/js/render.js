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
    return cat ? cat.name : '';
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
    el.className = 'card card-poster';
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    const progressEntry = Bridge.state.playbackProgress[item.id];
    const progress = opts.progress != null ? opts.progress
      : (progressEntry && progressEntry.durationMs > 0 ? progressEntry.positionMs / progressEntry.durationMs : null);
    const quality = qualityFor(item.title);
    el.innerHTML = `
      <div class="art art-${tintFor(item.id)}">
        <span class="badge-quality ${quality === '4K' ? 'q-4k' : ''}">${quality}</span>
        ${progress ? `<div class="card-progress"><i style="width:${Math.round(progress * 100)}%"></i></div>` : ''}
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-meta">${escapeHtml(opts.meta || item.year || categoryName(item.kind, item.categoryId) || '')}</div>
      </div>`;
    const art = el.querySelector('.art');
    art.prepend(artNode(item));
    art.appendChild(favoriteButton(item));
    const open = () => { if (item.kind === 'series') openSeriesDetail(item.id); else Bridge.play(item.id, item.kind); };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return el;
  }

  function channelCard(item) {
    const el = document.createElement('div');
    el.className = 'card card-channel';
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.innerHTML = `
      <div class="art art-${tintFor(item.id)}">
        <span class="art-live-pill"><span class="dot"></span><span>${I18N.t('مباشر', 'Live')}</span></span>
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-meta">${escapeHtml(categoryName('live', item.categoryId))}</div>
      </div>`;
    const art = el.querySelector('.art');
    art.prepend(artNode(item));
    art.appendChild(favoriteButton(item));
    const open = () => Bridge.play(item.id, item.kind);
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
      chip.textContent = cat.itemCount != null ? `${cat.name} · ${cat.itemCount}` : cat.name;
      chip.addEventListener('click', () => {
        filters[section] = cat.id;
        if (Bridge.itemsFor(kind, cat.id).length === 0) Bridge.loadCatalogPage(kind, cat.id, 0);
        renderSection(section);
      });
      container.appendChild(chip);
    });
  }

  /* ---------------------------- sections ---------------------------- */

  function renderHome() {
    if (!Bridge.state.catalog) return;
    const rails = Bridge.state.catalog.rails;
    const featuredPool = rails ? [].concat(rails.trending || [], rails.latest || [], rails.recommended || [])
      : Bridge.itemsFor('vod').concat(Bridge.itemsFor('series'));
    const featured = featuredPool.find((it) => it.logoUrl && it.description) || featuredPool[0];

    if (featured) {
      $('#home-hero-title').textContent = featured.title;
      $('#home-hero-meta').textContent = featured.year || categoryName(featured.kind, featured.categoryId) || '';
      const heroArt = $('#home-hero-art');
      heroArt.className = 'hero-art art-' + tintFor(featured.id);
      heroArt.innerHTML = '';
      heroArt.appendChild(artNode(featured));
      $('#home-hero').hidden = false;
      $('#home-hero-play').onclick = () => { if (featured.kind === 'series') openSeriesDetail(featured.id); else Bridge.play(featured.id, featured.kind); };
      $('#home-hero-title').onclick = () => { if (featured.kind === 'series') openSeriesDetail(featured.id); };
    } else {
      $('#home-hero').hidden = true;
    }

    // Continue watching: progress-map keys intersected with known items — no backend rail for this exists.
    const continueItems = Object.keys(Bridge.state.playbackProgress)
      .map((id) => Bridge.allItems().find((it) => it.id === id))
      .filter(Boolean);
    renderRail('rail-continue', continueItems, 'أكمل المشاهدة', 'Continue watching', null);

    if (rails) {
      renderRail('rail-live', (rails.trending || []).filter((i) => i.kind === 'live').concat(Bridge.itemsFor('live').slice(0, 8)), 'مباشر الآن', 'Live now', 'live');
      renderRail('rail-movies', (rails.latest || []).length ? rails.latest : Bridge.itemsFor('vod').slice(0, 12), 'أحدث الأفلام', 'Latest movies', 'movies');
      renderRail('rail-series', (rails.recommended || []).length ? rails.recommended : Bridge.itemsFor('series').slice(0, 12), 'مسلسلات نوفا', 'Nova series', 'series');
    } else {
      renderRail('rail-live', Bridge.itemsFor('live').slice(0, 8), 'مباشر الآن', 'Live now', 'live');
      renderRail('rail-movies', Bridge.itemsFor('vod').slice(0, 12), 'أحدث الأفلام', 'Latest movies', 'movies');
      renderRail('rail-series', Bridge.itemsFor('series').slice(0, 12), 'مسلسلات نوفا', 'Nova series', 'series');
    }
  }

  function renderRail(containerId, items, ar, en, seeAllKind) {
    const track = $('#' + containerId);
    const rail = track.closest('.rail');
    if (!items.length) { rail.hidden = true; return; }
    rail.hidden = false;
    rail.querySelector('.rail-head h2').textContent = I18N.t(ar, en);
    const seeAll = rail.querySelector('.see-all');
    if (seeAll) seeAll.hidden = !seeAllKind;
    if (seeAllKind) seeAll.onclick = () => goSection(seeAllKind);
    track.innerHTML = '';
    items.forEach((item) => track.appendChild(item.kind === 'live' ? channelCard(item) : posterCard(item)));
  }

  function renderSection(section) {
    const kind = CATALOG_KIND[section];
    renderChipbar($('#' + section + '-chipbar'), section);
    const items = Bridge.itemsFor(kind, filters[section]);
    const grid = $('#' + section + '-grid');
    grid.innerHTML = '';
    if (!items.length) {
      if (Bridge.isCategoryLoading(kind, filters[section])) {
        grid.innerHTML = `<div class="empty">${I18N.t('جارٍ التحميل…', 'Loading…')}</div>`;
      } else {
        grid.innerHTML = `<div class="empty">${I18N.t('لا توجد عناصر في هذه الفئة بعد.', 'Nothing in this category yet.')}</div>`;
      }
    } else {
      items.forEach((item) => grid.appendChild(kind === 'live' ? channelCard(item) : posterCard(item)));
    }
    const countEl = $('#' + section + '-count');
    if (countEl) {
      const cat = Bridge.state.catalog && Bridge.state.catalog.categories.find((c) => c.id === filters[section] && c.kind === kind);
      countEl.textContent = cat && cat.itemCount != null ? cat.itemCount : items.length;
    }
  }

  function maybeLoadMore(section) {
    const kind = CATALOG_KIND[section];
    if (!Bridge.categoryHasMore(kind, filters[section])) return;
    Bridge.loadCatalogPage(kind, filters[section], Bridge.itemsFor(kind, filters[section]).length);
  }

  /* ---------------------------- series detail ---------------------------- */

  function openSeriesDetail(seriesId) {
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
    $('#detail-play').onclick = () => { if (episodes[0]) Bridge.play(episodes[0].id, 'episode'); };
    episodes.forEach((ep) => {
      const progressEntry = Bridge.state.playbackProgress[ep.id];
      const progress = progressEntry && progressEntry.durationMs > 0 ? progressEntry.positionMs / progressEntry.durationMs : 0;
      const row = document.createElement('button');
      row.className = 'ep-row';
      row.innerHTML = `
        <div class="ep-thumb art-${tintFor(seriesData.seriesId)}">
          <div class="play-dot"><svg class="icon filled" style="width:16px;height:16px"><use href="#i-play"/></svg></div>
          ${progress > 0 ? `<div class="card-progress"><i style="width:${Math.round(progress * 100)}%"></i></div>` : ''}
        </div>
        <div class="ep-copy">
          <div class="ep-num">${I18N.t('م', 'S')}${ep.season} · ${I18N.t('ح', 'E')}${ep.episode}</div>
          <div class="ep-title">${escapeHtml(ep.title)}</div>
          ${ep.description ? `<div class="ep-meta">${escapeHtml(ep.description)}</div>` : ''}
        </div>`;
      if (ep.logoUrl) row.querySelector('.ep-thumb').prepend(artNode(ep));
      row.addEventListener('click', () => Bridge.play(ep.id, 'episode'));
      epList.appendChild(row);
    });
  }

  /* ---------------------------- shortcut views ---------------------------- */

  function renderFavorites() {
    const grid = $('#favorites-grid');
    const items = Bridge.allItems().filter((it) => Bridge.state.favoriteIds.has(Bridge.itemKey(it.kind, it.id)));
    grid.innerHTML = items.length
      ? ''
      : `<div class="empty">${I18N.t('لا توجد عناصر في المفضلة بعد.', 'Nothing in your favorites yet.')}</div>`;
    items.forEach((item) => grid.appendChild(item.kind === 'live' ? channelCard(item) : posterCard(item)));
  }

  function renderRecent() {
    const grid = $('#recent-grid');
    const items = Bridge.allItems().slice(-24).reverse();
    grid.innerHTML = items.length
      ? ''
      : `<div class="empty">${I18N.t('لا توجد عناصر بعد.', 'Nothing to show yet.')}</div>`;
    items.forEach((item) => grid.appendChild(item.kind === 'live' ? channelCard(item) : posterCard(item)));
  }

  /* ---------------------------- settings ---------------------------- */

  function renderSettings() {
    $('#settings-device').textContent = Bridge.state.deviceIdentity.deviceKey || '—';
    const toggle = $('#toggle-autoresume');
    toggle.classList.toggle('on', Boolean(Bridge.state.playerSettings.autoResume));
  }

  /* ---------------------------- navigation ---------------------------- */

  function goSection(name) {
    currentSection = name;
    $$('.section').forEach((s) => s.classList.toggle('active', s.dataset.section === name));
    $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.goto === name));
    $('#app-body').scrollTop = 0;
    if (name === 'live' || name === 'movies' || name === 'series') renderSection(name);
    if (name === 'settings') renderSettings();
    if (name === 'favorites') renderFavorites();
    if (name === 'recent') renderRecent();
  }

  function wireScrollPaging() {
    $('#app-body').addEventListener('scroll', () => {
      if (!['live', 'movies', 'series'].includes(currentSection)) return;
      const body = $('#app-body');
      if (body.scrollTop + body.clientHeight > body.scrollHeight - 400) maybeLoadMore(currentSection);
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
    openSeriesDetail,
    wireScrollPaging,
    get currentSection() { return currentSection; },
  };
})();

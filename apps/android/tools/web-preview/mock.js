// Fake native bridge + catalog so the WebView UI can be reviewed in a desktop browser.
(function () {
  const favorites = new Set(['vod:m2', 'live:l1']);
  const progress = { m1: { positionMs: 2_400_000, durationMs: 6_000_000 }, e1: { positionMs: 300_000, durationMs: 2_400_000 } };
  window.CrystalPlayer = {
    setAppLanguage() {}, signOut() { setTimeout(() => window.onSignedOut(), 100); },
    signIn() { setTimeout(loadCatalog, 400); }, loadPersonalXtream() { setTimeout(loadCatalog, 400); }, loadPersonalM3u() { setTimeout(loadCatalog, 400); },
    loadCatalogPage(kind, categoryId, offset) { setTimeout(() => window.onCatalogPageLoaded(page(kind, categoryId, offset)), 300); },
    searchCatalog(kind, q) { setTimeout(() => window.onCatalogSearchLoaded({ items: allItems.filter((i) => i.kind === kind && i.title.toLowerCase().includes(q.toLowerCase())), total: 0, hasMore: false, offset: 0 }, q), 300); },
    getFavoriteIds() { return JSON.stringify([...favorites]); },
    toggleFavorite(id, kind) { const k = kind + ':' + id; if (favorites.has(k)) favorites.delete(k); else favorites.add(k); return favorites.has(k); },
    getPlaybackProgress() { return JSON.stringify(progress); },
    getPlayerSettings() { return JSON.stringify({ autoResume: true }); },
    setAutoResume() {}, play(id, kind) { console.log('[mock] play', id, kind); },
    openSeries(id) { setTimeout(() => window.onSeriesLoaded(id, [1, 2, 3, 4, 5, 6].map((n) => ({ id: 'e' + n, title: `S01E0${n} - Episode - AR: سندس ${n}`, season: n > 3 ? 2 : 1, episode: n > 3 ? n - 3 : n, description: n % 2 ? 'تدور أحداث الحلقة حول عائلة سندس وما يواجهونه من مواقف كوميدية في الحي.' : '' }))), 400); },
  };

  const img = (seed, w, h) => `https://picsum.photos/seed/${seed}/${w}/${h}`;
  // Channel logos: transparent-background wordmarks in a brand colour, like real provider logos.
  const logoColors = ['#7B2CBF','#E63946','#1D9BF0','#F4A261','#2A9D8F','#FFD166','#EF476F','#06D6A0'];
  const logo = (title, i) => { const color = logoColors[i % logoColors.length]; const word = title.split(' ')[0]; const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='160'><text x='160' y='92' font-family='Arial Black,Arial' font-weight='900' font-size='${word.length > 5 ? 48 : 64}' fill='${color}' text-anchor='middle'>${word}</text><text x='160' y='128' font-family='Arial' font-size='20' fill='white' text-anchor='middle' opacity='.85'>${title.split(' ').slice(1).join(' ')}</text></svg>`; return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); };
  const liveNames = ['1 - AR | BEIN SPORT ULTRA UHD', '2 - AR | SOLO SPORT', '3 - AR | SOLO ENTERTAINMENT', '4 - FR | PRIME RAW 60fps', '5 - FR | FRANCE VIP RAW', '6 - FR | FRANCE SPORT VIP', '7 - FR | FRANCE HEVC VIP', '8 - ★ AR | Relax RAW', '9 - UK | SKY SPORTS', '10 - US | NEWS'];
  const vodNames = ['1 - TOP MOVIES BLURAY (MULTI-SUBS)', '2 - AR | Arabic Movies', '3 - EN | Action', '4 - EN | Kids Cartoon', '5 - EN | Horror', '6 - FR | Comédie'];
  const seriesNames = ['1 - AR | Ramadan 2024', '2 - EN | Netflix', '3 - EN | HBO', '4 - TR | Turkish Dubbed'];
  const categories = [];
  liveNames.forEach((n, i) => categories.push({ id: 'lc' + i, name: n, kind: 'live', itemCount: 18 + i * 3 }));
  vodNames.forEach((n, i) => categories.push({ id: 'vc' + i, name: n, kind: 'vod', itemCount: 40 + i * 7 }));
  seriesNames.forEach((n, i) => categories.push({ id: 'sc' + i, name: n, kind: 'series', itemCount: 12 + i * 5 }));

  const liveTitles = ['beIN SPORTS 1 UHD', 'SSC 1 HD', 'MBC 1 UHD', 'Al Jazeera HD', 'Netflix FHD', 'France 2 HD', 'TF1 HEVC', 'Canal+ Sport 4K'];
  const movieTitles = ['Deadpool & Wolverine', 'Dune: Part Two 4K', 'Inside Out 2', 'Oppenheimer UHD', 'The Batman', 'Interstellar', 'Joker', 'Spider Island', 'Top Gun: Maverick 4K', 'Avatar: The Way of Water'];
  const seriesTitles = ['المؤسس عثمان', 'Game of Thrones 4K', 'The Last of Us', 'Breaking Bad', 'سندس', 'The Witcher', 'Vikings', 'Prison Break'];
  const allItems = [];
  categories.forEach((cat, ci) => {
    const titles = cat.kind === 'live' ? liveTitles : cat.kind === 'vod' ? movieTitles : seriesTitles;
    titles.forEach((t, i) => {
      const id = (cat.kind === 'live' ? 'l' : cat.kind === 'vod' ? 'm' : 's') + (ci * 20 + i + 1);
      allItems.push({ id, title: t, kind: cat.kind, categoryId: cat.id, logoUrl: (i % 4 === 3) ? null : (cat.kind === 'live' ? logo(t, i) : img(id, 400, 600)), description: cat.kind !== 'live' ? 'رحلة ملحمية.. تاريخ يصنع من جديد' : null, year: cat.kind === 'vod' ? 2024 - (i % 3) : null });
    });
  });
  // fixed ids used by progress/favorites above
  allItems.push({ id: 'm1', title: 'Dune: Part Two', kind: 'vod', categoryId: 'vc0', logoUrl: img('m1', 400, 600), year: 2024 });
  allItems.push({ id: 'm2', title: 'Deadpool & Wolverine 4K', kind: 'vod', categoryId: 'vc0', logoUrl: img('m2', 400, 600), year: 2024 });
  allItems.push({ id: 'l1', title: 'beIN SPORTS 1 UHD', kind: 'live', categoryId: 'lc0', logoUrl: logo('beIN SPORTS 1 UHD', 0) });
  allItems.push({ id: '101', title: 'المؤسس عثمان', kind: 'series', categoryId: 'sc0', logoUrl: img('s101', 400, 600), year: 2023, description: 'رحلة ملحمية.. تاريخ يصنع من جديد' });

  function page(kind, categoryId, offset) {
    const items = allItems.filter((i) => i.kind === kind && (!categoryId || i.categoryId === categoryId));
    return { provider: 'mock', managed: true, categories: [], items: items.slice(offset, offset + 300), offset, limit: 300, total: items.length, hasMore: false, pageKind: kind, pageCategoryId: categoryId };
  }

  function loadCatalog() {
    const first = allItems.filter((i) => ['lc0', 'lc1', 'vc0', 'vc1', 'vc3', 'sc0', 'sc1'].includes(i.categoryId) || /^(m1|m2|l1|101)$/.test(i.id));
    window.onCatalogLoaded({
      provider: 'mock', managed: true, categories, items: first, offset: 0, limit: 300, total: allItems.length, hasMore: true,
      rails: {
        trending: allItems.filter((i) => i.kind === 'live').slice(0, 6).concat(allItems.find((i) => i.id === '101')),
        latest: allItems.filter((i) => i.kind === 'vod').slice(0, 10),
        recommended: allItems.filter((i) => i.kind === 'series').slice(0, 10),
      },
    });
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.setDeviceIdentity('AA:BB:CC:DD:EE:FF', 'NOVA-DEV-1234');
    window.setNativeCapabilities(true);
    if (location.hash === '#login') { setTimeout(() => window.onSignedOut(), 200); return; }
    setTimeout(loadCatalog, 300);
    // #notif seeds the 'seen latest' memory with half the latest rail so the other half reads as new
    if (location.hash === '#notif') { const latest = allItems.filter((i) => i.kind === 'vod').slice(0, 10); localStorage.setItem('nova-seen-latest', JSON.stringify(latest.slice(5).map((i) => i.kind + ':' + i.id))); localStorage.setItem('nova-watch-history', JSON.stringify([{ key: 'vod:m1', kind: 'vod', id: 'm1', at: Date.now() - 3600e3 }, { key: 'live:l1', kind: 'live', id: 'l1', at: Date.now() - 7200e3 }])); setTimeout(() => document.getElementById('notif-btn').click(), 1600); }
    // #live-search=mbc opens Live and types into the index-card search
    const ls = location.hash.match(/^#live-search=(.*)$/);
    if (ls) setTimeout(() => { eval("View.goSection('live')"); const i = document.getElementById('live-search'); i.value = decodeURIComponent(ls[1]); i.dispatchEvent(new Event('input')); setTimeout(() => { document.getElementById('app-body').scrollTop = 560; }, 900); }, 1200);
    // #search=abc opens the header search with a query (for screenshots)
    const m = location.hash.match(/^#search=(.*)$/);
    if (m) setTimeout(() => { document.getElementById('header-search-btn').click(); const i = document.getElementById('header-search-input'); i.value = decodeURIComponent(m[1]); i.dispatchEvent(new Event('input')); }, 900);
  });
})();

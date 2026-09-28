/* +Nova — boot + wiring. */

(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let splashTimer = null;

  function showScreen(name) {
    $$('.top-screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  }

  function enterApp() {
    showScreen('app');
    View.goSection('home');
    View.renderHome();
  }

  function backToLogin() {
    showScreen('login');
    resetLoginForm();
  }

  function resetLoginForm() {
    $('#login-error').classList.remove('show', 'loading');
    $('#login-submit').disabled = false;
  }

  /* -------------------------- login -------------------------- */

  function wireLogin() {
    $$('.login-tabs button').forEach((btn) => btn.addEventListener('click', () => {
      $$('.login-tabs button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      $$('.login-panel').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
      $('#login-error').classList.remove('show');
    }));

    $$('.pw-toggle').forEach((btn) => btn.addEventListener('click', () => {
      const input = btn.previousElementSibling;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.querySelector('use').setAttribute('href', showing ? '#i-eye' : '#i-eye-off');
    }));

    $('#login-submit').addEventListener('click', () => {
      const tab = $('.login-tabs button.active').dataset.tab;
      if (tab === 'account') {
        Bridge.signIn($('#account-email').value, $('#account-password').value, $('#account-remember').checked);
      } else if (tab === 'xtream') {
        Bridge.loadPersonalXtream($('#xtream-host').value, $('#xtream-user').value, $('#xtream-password').value);
      } else {
        Bridge.loadPersonalM3u($('#m3u-url').value);
      }
    });

    $$('.lang-toggle button').forEach((b) => b.addEventListener('click', () => { I18N.set(b.dataset.lang); View.rerender(); Notify.render(); }));
  }

  /* -------------------------- nav -------------------------- */

  function wireNav() {
    $$('[data-goto]').forEach((el) => el.addEventListener('click', () => View.goSection(el.dataset.goto)));
    $('#detail-back').addEventListener('click', () => View.detailBack());
  }

  /* -------------------------- package list -------------------------- */

  function wirePackages() {
    $$('[data-open-packages]').forEach((btn) => btn.addEventListener('click', () => View.openPackages(btn.dataset.openPackages)));
    $('#packages-back').addEventListener('click', () => View.goSection(View.packagesSection));
    $('#browse-back').addEventListener('click', () => View.goSection(View.browseTab));
    $$('[data-pk-sort]').forEach((btn) => btn.addEventListener('click', () => View.setPackageSort(btn.dataset.pkSort)));
    $('#packages-more').addEventListener('click', () => View.showMorePackages());
    let debounce = null;
    $('#packages-search').addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(() => View.setPackageQuery(this.value), 200);
    });
  }

  function wireSectionSearch() {
    ['live', 'movies', 'series'].forEach((section) => {
      const input = $('#' + section + '-search');
      if (!input) return;
      const clear = $('[data-clear="' + section + '-search"]');
      let debounce = null;
      const sync = () => { if (clear) clear.hidden = !input.value; };
      input.addEventListener('input', () => {
        sync();
        clearTimeout(debounce);
        debounce = setTimeout(() => View.handleSectionSearch(section, input.value), 150);
      });
      if (clear) clear.addEventListener('click', () => { input.value = ''; sync(); clearTimeout(debounce); View.handleSectionSearch(section, ''); input.blur(); });
    });
  }

  /* -------------------------- settings -------------------------- */

  function wireSettings() {
    $('#toggle-autoresume').addEventListener('click', function () {
      const enabled = !this.classList.contains('on');
      this.classList.toggle('on', enabled);
      Bridge.setAutoResume(enabled);
    });
    ['toggle-contrast', 'toggle-motion', 'toggle-autoplay-next'].forEach((id) => {
      const el = $('#' + id);
      if (!el) return;
      const key = 'nova-pref-' + id;
      el.classList.toggle('on', localStorage.getItem(key) === '1');
      el.addEventListener('click', () => {
        const on = !el.classList.contains('on');
        el.classList.toggle('on', on);
        localStorage.setItem(key, on ? '1' : '0');
        document.documentElement.classList.toggle('reduced-motion', id === 'toggle-motion' && on);
        document.documentElement.classList.toggle('high-contrast', id === 'toggle-contrast' && on);
      });
    });
    $('#reset-appearance').addEventListener('click', () => {
      ['toggle-contrast', 'toggle-motion'].forEach((id) => {
        $('#' + id).classList.remove('on');
        localStorage.removeItem('nova-pref-' + id);
      });
      document.documentElement.classList.remove('reduced-motion', 'high-contrast');
    });
    $('#logout-button').addEventListener('click', () => Bridge.signOut());
    $('#clear-history').addEventListener('click', function () {
      View.clearHistory();
      Notify.clearAll();
      this.textContent = I18N.t('تم المسح', 'Cleared');
      setTimeout(() => { this.textContent = I18N.t('مسح سجل المشاهدة والإشعارات', 'Clear watch history & notifications'); }, 1500);
    });
  }

  /* -------------------------- notifications -------------------------- */

  function wireNotifications() {
    Notify.render();
    $('#notif-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const panel = $('#notif-panel');
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) Notify.render();
    });
    $('#notif-close').addEventListener('click', () => $('#notif-panel').classList.remove('open'));
    $('#notif-read-all').addEventListener('click', () => Notify.markAllRead());
    $('#notif-clear').addEventListener('click', () => Notify.clearAll());
    document.addEventListener('click', (e) => {
      const panel = $('#notif-panel');
      if (panel.classList.contains('open') && !panel.contains(e.target) && e.target.id !== 'notif-btn') panel.classList.remove('open');
    });
  }

  /* -------------------------- header search -------------------------- */

  function wireHeaderSearch() {
    const panel = $('#search-panel');
    const input = $('#header-search-input');
    let debounce = null;
    $('#header-search-btn').addEventListener('click', () => {
      panel.classList.add('open');
      input.focus();
      View.renderGlobalSearch(input.value);
    });
    $('#search-close').addEventListener('click', () => { panel.classList.remove('open'); input.value = ''; View.renderGlobalSearch(''); });
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => View.renderGlobalSearch(input.value), 260);
    });
  }

  /* -------------------------- Bridge subscriptions -------------------------- */

  function wireBridge() {
    Bridge.on('auth', (state) => { if (state === 'signed_out') backToLogin(); });

    Bridge.on('catalog', (info) => {
      clearTimeout(splashTimer);
      if (info && info.reason === 'loaded') Notify.onCatalogLoaded();
      View.flushPendingPlay();
      if (!$('#screen-app').classList.contains('active')) enterApp();
      else {
        View.renderHome();
        if (['live', 'movies', 'series'].includes(View.currentSection)) View.renderSection(View.currentSection);
        if (View.currentSection === 'packages') View.renderPackages();
        if (View.currentSection === 'browse') View.renderBrowse();
      }
    });

    Bridge.on('series', (data) => View.renderSeriesDetail(data));
    Bridge.on('seriesError', () => {
      $('#ep-list').innerHTML = `<div class="empty">${I18N.t('تعذّر تحميل الحلقات.', 'Could not load episodes.')}</div>`;
    });

    let favoritesRefresh = null;
    Bridge.on('favorites', () => {
      if (View.currentSection === 'favorites') View.renderFavorites();
      // Home has a Favorites rail; refresh it after the tap settles.
      clearTimeout(favoritesRefresh);
      favoritesRefresh = setTimeout(() => { if (View.currentSection === 'home') View.renderHome(); }, 600);
    });

    Bridge.on('searchResult', (result) => View.onSearchResult(result));

    // Autoplay next episode (Settings › Playback). Native tells us the stream
    // ended; we start the next episode of the open series if the toggle is on.
    Bridge.on('ended', ({ itemId, kind }) => {
      if (kind !== 'episode') return;
      if (localStorage.getItem('nova-pref-toggle-autoplay-next') !== '1') return;
      setTimeout(() => View.playNextEpisode(itemId), 900);
    });

    Bridge.on('progress', () => {
      if (View.currentSection === 'home') View.renderHome();
    });

    Bridge.on('status', (payload) => {
      if (payload.kind === 'auth' && payload.state === 'restoring') {
        // Native is reconnecting a saved session: keep the splash up instead
        // of flashing the login form; a catalog or an error ends it.
        clearTimeout(splashTimer);
        splashTimer = setTimeout(() => {
          if (!$('#screen-app').classList.contains('active')) showScreen('login');
        }, 20000);
        return;
      }
      if (payload.kind !== 'playlist') return;
      const errorEl = $('#login-error');
      const submit = $('#login-submit');
      if (payload.state === 'loading') {
        submit.disabled = true;
        errorEl.classList.add('show', 'loading');
        errorEl.querySelector('span').textContent = payload.message
          || I18N.t('جارٍ تجهيز مكتبتك…', 'Preparing your library…');
      } else if (payload.state === 'error') {
        errorEl.classList.remove('loading');
        if (!$('#screen-app').classList.contains('active')) { clearTimeout(splashTimer); showScreen('login'); }
        if (payload.message !== 'missing-fields' && $('#screen-app').classList.contains('active')) Notify.onPlaylistError(payload.message);
        submit.disabled = false;
        errorEl.querySelector('span').textContent = payload.message === 'missing-fields'
          ? I18N.t('يرجى إدخال جميع الحقول المطلوبة.', 'Please fill in all required fields.')
          : payload.message;
        errorEl.classList.add('show');
      } else {
        submit.disabled = false;
        errorEl.classList.remove('show', 'loading');
      }
    });
  }

  /* -------------------------- boot -------------------------- */

  function boot() {
    I18N.apply();
    wireLogin();
    wireNav();
    wirePackages();
    wireSectionSearch();
    wireSettings();
    wireNotifications();
    wireHeaderSearch();
    wireBridge();
    View.wireScrollPaging();
    // Floating header turns solid once content scrolls underneath it.
    const header = $('.app-header');
    $('#app-body').addEventListener('scroll', function () { header.classList.toggle('scrolled', this.scrollTop > 24); }, { passive: true });

    splashTimer = setTimeout(() => {
      if (!$('#screen-app').classList.contains('active')) showScreen('login');
    }, 1400);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();

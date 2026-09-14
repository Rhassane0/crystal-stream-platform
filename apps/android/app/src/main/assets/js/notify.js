/* +Nova — in-app notifications.
 *
 * There is no notification feed in the backend (its "notifications" module
 * is the order e-mail/WhatsApp outbox) and no push transport in the APK, so
 * everything here is derived on the device from real state: what the
 * provider added since the last visit, what the user left half-watched, and
 * session events. Stored in localStorage, newest first, capped at 40.
 *
 * Reads Bridge state and calls View for actions; never talks to native.
 */

const Notify = (function () {
  const KEY = 'nova-notifs';
  const SEEN_KEY = 'nova-seen-latest';
  const $ = (sel) => document.querySelector(sel);

  let list = load();

  function load() {
    try { const raw = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch (e) { return []; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 40))); } catch (e) { /* best effort */ }
  }
  function dayStamp() { return new Date().toISOString().slice(0, 10); }

  /* ---------------------------- model ---------------------------- */

  // n: { id, icon, ar, en, bodyAr, bodyEn, action: { type, ... } }
  function push(n) {
    if (!n || !n.id || list.some((x) => x.id === n.id)) return false;
    list.unshift(Object.assign({ at: Date.now(), read: false }, n));
    list = list.slice(0, 40);
    save();
    render();
    return true;
  }

  function unreadCount() { return list.filter((n) => !n.read).length; }

  function markAllRead() { list.forEach((n) => { n.read = true; }); save(); render(); }

  function markRead(id) { const n = list.find((x) => x.id === id); if (n) { n.read = true; save(); render(); } }

  function clearAll() { list = []; save(); render(); }

  /* ---------------------------- sources ---------------------------- */

  // New titles: the backend's "latest" rail is ordered by first-discovered
  // time, so anything in it that this device has not seen before is genuinely
  // new since the last visit. The first ever load only seeds the memory.
  function noteLatest() {
    const rails = Bridge.state.catalog && Bridge.state.catalog.rails;
    const latest = (rails && rails.latest) || [];
    if (!latest.length) return;
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch (e) { seen = []; }
    const seenSet = new Set(Array.isArray(seen) ? seen : []);
    const fresh = latest.filter((it) => !seenSet.has(Bridge.itemKey(it.kind, it.id)));
    if (seenSet.size && fresh.length) {
      const names = fresh.slice(0, 3).map((it) => it.title).join('، ');
      push({
        id: 'new-' + dayStamp() + '-' + fresh.length,
        icon: '🆕',
        ar: fresh.length === 1 ? 'عنوان جديد أُضيف' : `${fresh.length} عناوين جديدة أُضيفت`,
        en: fresh.length === 1 ? 'A new title was added' : `${fresh.length} new titles were added`,
        bodyAr: names + (fresh.length > 3 ? '…' : ''),
        bodyEn: fresh.slice(0, 3).map((it) => it.title).join(', ') + (fresh.length > 3 ? '…' : ''),
        action: { type: 'browse', ar: 'أضيف حديثاً', en: 'Recently added', icon: '🆕', keys: fresh.map((it) => Bridge.itemKey(it.kind, it.id)) },
      });
    }
    latest.forEach((it) => seenSet.add(Bridge.itemKey(it.kind, it.id)));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seenSet).slice(-2000))); } catch (e) { /* best effort */ }
  }

  // Resume reminder: the most recently opened title that still has a resume
  // position between 5% and 95%. One reminder per title per day.
  function noteResume() {
    const history = View.historyItems ? View.historyItems() : [];
    const candidate = history.find((it) => {
      const p = Bridge.state.playbackProgress[it.id];
      if (!p || !p.durationMs) return false;
      const ratio = p.positionMs / p.durationMs;
      return ratio > 0.05 && ratio < 0.95;
    });
    if (!candidate) return;
    const p = Bridge.state.playbackProgress[candidate.id];
    const left = Math.max(1, Math.round((p.durationMs - p.positionMs) / 60000));
    push({
      id: 'resume-' + candidate.id + '-' + dayStamp(),
      icon: '⏯️',
      ar: 'أكمل المشاهدة',
      en: 'Pick up where you left off',
      bodyAr: `${candidate.title} · تبقّى ${left} دقيقة`,
      bodyEn: `${candidate.title} · ${left} min left`,
      action: { type: 'play', kind: candidate.kind, id: candidate.id },
    });
  }

  // Session: once per day, confirm the library is ready and how big it is.
  function noteSession() {
    const cats = Bridge.state.catalog ? Bridge.state.catalog.categories : [];
    const live = cats.filter((c) => c.kind === 'live').length;
    const vod = cats.filter((c) => c.kind === 'vod').length;
    const series = cats.filter((c) => c.kind === 'series').length;
    if (!cats.length) return;
    push({
      id: 'session-' + dayStamp(),
      icon: '✅',
      ar: 'مكتبتك جاهزة',
      en: 'Your library is ready',
      bodyAr: `${live} حزمة قنوات · ${vod} حزمة أفلام · ${series} حزمة مسلسلات`,
      bodyEn: `${live} channel packages · ${vod} movie packages · ${series} series packages`,
      action: { type: 'section', name: 'home' },
    });
  }

  function onCatalogLoaded() {
    noteSession();
    noteLatest();
    noteResume();
  }

  function onPlaylistError(message) {
    push({
      id: 'error-' + Date.now(),
      icon: '⚠️',
      ar: 'تعذّر تحميل القائمة',
      en: 'Could not load the playlist',
      bodyAr: message || 'تحقق من الاتصال أو بيانات الدخول ثم حاول مجدداً.',
      bodyEn: message || 'Check your connection or credentials and try again.',
      action: null,
    });
  }

  /* ---------------------------- actions ---------------------------- */

  function run(n) {
    markRead(n.id);
    const a = n.action;
    if (!a) return;
    if (a.type === 'play') {
      const item = Bridge.getItem(a.kind, a.id);
      if (item) View.playItem(item);
    } else if (a.type === 'browse') {
      const items = (a.keys || []).map((k) => { const i = k.indexOf(':'); return Bridge.getItem(k.slice(0, i), k.slice(i + 1)); }).filter(Boolean);
      if (items.length) View.openBrowse({ ar: a.ar, en: a.en, icon: a.icon, items, tab: 'home' });
    } else if (a.type === 'section') {
      View.goSection(a.name);
    }
    $('#notif-panel').classList.remove('open');
  }

  /* ---------------------------- view ---------------------------- */

  function timeAgo(at) {
    const m = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (m < 1) return I18N.t('الآن', 'now');
    if (m < 60) return I18N.t(`قبل ${m} د`, `${m}m ago`);
    const h = Math.round(m / 60);
    if (h < 24) return I18N.t(`قبل ${h} س`, `${h}h ago`);
    const d = Math.round(h / 24);
    return I18N.t(`قبل ${d} ي`, `${d}d ago`);
  }

  function render() {
    const badge = $('#notif-badge');
    const count = unreadCount();
    if (badge) { badge.hidden = count === 0; badge.textContent = count > 9 ? '9+' : String(count); }
    const listEl = $('#notif-list');
    const empty = $('#notif-empty');
    const tools = $('#notif-tools');
    if (!listEl) return;
    listEl.innerHTML = '';
    if (empty) empty.hidden = list.length > 0;
    if (tools) tools.hidden = list.length === 0;
    list.forEach((n) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'notif-item' + (n.read ? '' : ' unread');
      const title = I18N.t(n.ar, n.en);
      const body = I18N.t(n.bodyAr, n.bodyEn);
      row.innerHTML = `
        <span class="notif-icon">${n.icon || '🔔'}</span>
        <span class="notif-copy">
          <span class="notif-title">${escape(title)}</span>
          ${body ? `<span class="notif-body">${escape(body)}</span>` : ''}
          <span class="notif-time">${timeAgo(n.at)}</span>
        </span>
        <span class="notif-dot"></span>`;
      row.addEventListener('click', () => run(n));
      listEl.appendChild(row);
    });
  }

  function escape(v) { return String(v || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  return { push, render, markAllRead, clearAll, unreadCount, onCatalogLoaded, onPlaylistError };
})();

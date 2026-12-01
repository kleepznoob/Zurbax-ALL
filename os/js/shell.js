/* Zurbax OS shell - system UI: boot, lock, status bar, dock, launcher,
 * quick settings, notifications, context menu, power, shortcuts. */
(function () {
  'use strict';
  const Z = window.Z;
  const $ = (s) => document.querySelector(s);
  const body = document.body;
  const S = Z.settings;

  /* ============================================================ wallpaper */
  function applyWallpaper() {
    const w = Z.wallpapers[S.get('wallpaper')] || Z.wallpapers[0];
    const st = $('#wallpaper').style;
    st.setProperty('--wp-a', w.bg[0]); st.setProperty('--wp-b', w.bg[1]);
    st.setProperty('--wp-1', w.blobs[0]); st.setProperty('--wp-2', w.blobs[1]); st.setProperty('--wp-3', w.blobs[2]);
    body.classList.toggle('wp-light', !!w.light);
    body.classList.toggle('live-wp', !!S.get('liveWallpaper'));
  }
  // Pause the live wallpaper while a window covers the screen (saves GPU/battery).
  function updateLiveWp() {
    const covered = Z.wm.list().some((w) => w.maximized && !w.minimized);
    body.classList.toggle('live-wp', !!S.get('liveWallpaper') && !covered && !document.hidden);
  }

  /* ============================================================ clock */
  function tick() {
    const d = new Date();
    $('#sb-time').textContent = Z.fmtTime(d, S.get('showSeconds'));
    $('#sb-date').textContent = Z.fmtDate(d);
    const h24 = S.get('clock24');
    const hh = h24 ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const lc = $('#lock-clock');
    if (lc.dataset.v !== hh + mm) { lc.dataset.v = hh + mm; lc.querySelector('.h').textContent = hh; lc.querySelector('.m').textContent = mm; }
    $('#lock-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    renderGlance(d, hh, mm);
  }
  let lastGlance = '';
  function renderGlance(d, hh, mm) {
    const key = hh + mm + d.getDate() + (battery ? battery.percent : '');
    if (key === lastGlance) return; lastGlance = key;
    const greet = d.getHours() < 5 ? 'Good night' : d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening';
    const name = (S.get('userName') || '').split(' ')[0];
    $('#glance').innerHTML =
      `<div class="g-clock"><span class="h">${hh}</span><span class="m">${mm}</span></div>
       <div class="g-line">${Z.icon('sparkle', 18)}<span>${Z.esc(greet)}${name ? ', ' + Z.esc(name) : ''}</span></div>
       <div class="g-sub">${Z.esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}${battery ? ' · ' + battery.percent + '% battery' : ''}</div>`;
  }

  /* ============================================================ status icons */
  let battery = null;
  function renderStatus() {
    const wifi = S.get('airplane') || !S.get('wifi') ? 'wifiOff' : 'wifi';
    let h = '';
    if (S.get('dnd')) h += Z.icon('dnd', 17);
    if (S.get('airplane')) h += Z.icon('plane', 17);
    h += Z.icon(wifi, 17);
    h += Z.icon(S.get('muted') || S.get('volume') === 0 ? 'mute' : 'volume', 17);
    if (battery) h += Z.icon('battery', 19) + `<span class="batt-pct">${battery.percent}%</span>`;
    $('#sb-status').innerHTML = h;
  }
  async function pollBattery() {
    try {
      if (Z.host.real) { const i = await Z.host.sysinfo(); battery = i.battery || null; }
      else if (navigator.getBattery) {
        const b = await navigator.getBattery();
        const upd = () => { battery = { percent: Math.round(b.level * 100), charging: b.charging }; renderStatus(); lastGlance = ''; tick(); };
        b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd); upd();
        return;
      }
    } catch (e) { /* no battery info */ }
    renderStatus();
  }

  /* ============================================================ overlays */
  const scrim = $('#scrim');
  let openOverlay = null;
  function showOverlay(name) {
    if (openOverlay === name) return hideOverlay();
    hideOverlay(true);
    openOverlay = name;
    const el = { launcher: $('#launcher'), qs: $('#qs'), notifs: $('#notifs') }[name];
    if (name === 'qs') renderQS();
    if (name === 'notifs') renderNotifs();
    if (name === 'launcher') renderLauncher('');
    el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    scrim.classList.toggle('soft', name !== 'launcher');
    scrim.classList.add('show');
    $('#sb-status').classList.toggle('open', name === 'qs');
    $('#sb-clock').classList.toggle('open', name === 'notifs');
    Z.host.overlay(true);
    if (name === 'launcher') {
      const inp = $('#launcher-search'); inp.value = '';
      setTimeout(() => inp.focus(), 30);
    }
  }
  function hideOverlay(quiet) {
    if (!openOverlay) return;
    ['#launcher', '#qs', '#notifs'].forEach((s) => { const e = $(s); e.classList.remove('open'); e.setAttribute('aria-hidden', 'true'); });
    $('#sb-status').classList.remove('open'); $('#sb-clock').classList.remove('open');
    scrim.classList.remove('show');
    openOverlay = null;
    if (!quiet) Z.host.overlay(false);
  }
  scrim.addEventListener('pointerdown', () => hideOverlay());
  Z.shell = { showOverlay, hideOverlay };

  /* ============================================================ dock */
  const nativeWins = []; // from the host (real OS only)
  function dockItems() {
    const pinned = S.get('pinned').filter((id) => Z.apps[id]);
    const running = [];
    Z.wm.list().forEach((w) => { if (!pinned.includes(w.app.id) && !running.includes(w.app.id)) running.push(w.app.id); });
    return { pinned, running };
  }
  function renderDock() {
    const box = $('#dock-apps');
    const { pinned, running } = dockItems();
    const ids = pinned.concat(running);
    const existing = {};
    box.querySelectorAll('.dock-btn').forEach((b) => { existing[b.dataset.app] = b; });
    const frag = document.createDocumentFragment();
    ids.forEach((id) => {
      const app = Z.apps[id];
      let b = existing[id];
      if (!b) {
        b = Z.el('button', { class: 'dock-btn enter', 'data-app': id, 'aria-label': app.name });
        b.appendChild(Z.appIcon(app, 40));
        b.appendChild(Z.el('span', { class: 'tip', text: app.name }));
        b.addEventListener('click', () => dockClick(id));
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); dockMenu(e, id); });
        b.addEventListener('animationend', () => b.classList.remove('enter'), { once: true });
      }
      delete existing[id];
      const ws = Z.wm.byApp(id);
      b.classList.toggle('running', ws.length > 0 || nativeRunning(app));
      b.classList.toggle('focused', !!(Z.wm.active && Z.wm.active.app.id === id) || nativeFocused(app));
      frag.appendChild(b);
    });
    // native windows that are not covered by a pinned native app
    nativeWins.forEach((nw) => {
      if (ids.some((id) => Z.apps[id] && Z.apps[id].native && matchNative(Z.apps[id], nw))) return;
      const key = 'nw:' + nw.id;
      let b = existing[key];
      if (!b) {
        const fake = { name: nw.title || nw.app_id, icon: 'window', hue: 200, img: nw.icon || null };
        b = Z.el('button', { class: 'dock-btn enter', 'data-app': key, 'aria-label': fake.name });
        b.appendChild(Z.appIcon(fake, 40));
        b.appendChild(Z.el('span', { class: 'tip', text: fake.name }));
        b.addEventListener('click', () => nativeToggle(nw.id));
      }
      delete existing[key];
      b.classList.add('running');
      b.classList.toggle('focused', !!nw.focused);
      frag.appendChild(b);
    });
    Object.values(existing).forEach((b) => b.remove());
    box.appendChild(frag);
  }
  function matchNative(app, nw) {
    const k = (app.wmClass || app.nativeId || '').toLowerCase();
    return k && ((nw.app_id || '').toLowerCase().includes(k) || (nw.class || '').toLowerCase().includes(k));
  }
  const nativeRunning = (app) => !!app.native && nativeWins.some((w) => matchNative(app, w));
  const nativeFocused = (app) => !!app.native && nativeWins.some((w) => w.focused && matchNative(app, w));
  function nativeToggle(id) {
    const nw = nativeWins.find((w) => w.id === id);
    Z.host.win(nw && nw.focused && !nw.hidden ? 'minimize' : 'focus', id).then(pollWindows).catch(() => {});
  }
  function dockClick(id) {
    hideOverlay();
    const app = Z.apps[id];
    if (app.native && Z.host.real) {
      const nw = nativeWins.filter((w) => matchNative(app, w));
      if (nw.length) return nativeToggle(nw[0].id);
      return Z.wm.open(id);
    }
    const ws = Z.wm.byApp(id);
    if (!ws.length) return Z.wm.open(id);
    const w = ws.sort((a, b) => b.lastFocus - a.lastFocus)[0];
    if (w.minimized) Z.wm.restore(w);
    else if (Z.wm.active === w) Z.wm.minimize(w);
    else Z.wm.focus(w);
  }
  function dockMenu(e, id) {
    const pinned = S.get('pinned');
    const isPinned = pinned.includes(id);
    const items = [
      { icon: 'plus', label: 'New window', fn: () => Z.wm.open(id) },
      { icon: isPinned ? 'close' : 'check', label: isPinned ? 'Unpin from taskbar' : 'Pin to taskbar', fn: () => S.set('pinned', isPinned ? pinned.filter((x) => x !== id) : pinned.concat(id)) },
    ];
    if (Z.wm.byApp(id).length) items.push('-', { icon: 'close', label: 'Close all', fn: () => Z.wm.byApp(id).forEach((w) => Z.wm.close(w)) });
    showMenu(e.clientX, e.clientY - 10, items, true);
  }
  $('#dock-launcher').innerHTML = Z.icon('apps', 22);
  $('#dock-launcher').addEventListener('click', () => showOverlay('launcher'));

  // Auto-hide dock: hidden while a window overlaps it; reveal at bottom edge.
  function updateDockHide() {
    if (!S.get('dockAutohide')) { body.classList.remove('dock-hidden'); return; }
    const H = window.innerHeight;
    const overlap = Z.wm.list().some((w) => !w.minimized && w.y + w.h > H - 90);
    body.classList.toggle('dock-hidden', overlap && !dockHover);
  }
  let dockHover = false;
  window.addEventListener('pointermove', (e) => {
    const near = e.clientY > window.innerHeight - 8 || (dockHover && e.clientY > window.innerHeight - 96);
    if (near !== dockHover) { dockHover = near; updateDockHide(); }
  }, { passive: true });

  /* ============================================================ launcher */
  let selIndex = 0, results = [];
  function safeMath(q) {
    if (!/^[\d\s+\-*/().,%^]+$/.test(q) || !/[\d]/.test(q) || !/[+\-*/%^]/.test(q)) return null;
    try {
      const v = Function('"use strict";return (' + q.replace(/\^/g, '**').replace(/,/g, '.') + ')')();
      return typeof v === 'number' && isFinite(v) ? +v.toPrecision(12) : null;
    } catch (e) { return null; }
  }
  const settingsLinks = [
    ['Wallpaper & style', 'style', 'palette'], ['Display', 'display', 'display'], ['Network & internet', 'network', 'wifi'],
    ['Sound', 'sound', 'volume'], ['Animations', 'motion', 'motion'], ['Windows apps', 'windows', 'windowsApp'],
    ['Notifications', 'notifications', 'bell'], ['Storage', 'storage', 'storage'], ['Accessibility', 'access', 'access'], ['About Zurbax OS', 'about', 'info'],
  ];
  function renderLauncher(q) {
    q = q.trim();
    const grid = $('#launcher-grid');
    const suggest = $('#launcher-suggest');
    grid.innerHTML = ''; results = []; selIndex = 0;
    const ql = q.toLowerCase();
    const apps = Z.appOrder.map((id) => Z.apps[id]).filter((a) => !a.hidden)
      .filter((a) => !ql || a.name.toLowerCase().includes(ql) || (a.keywords || '').toLowerCase().includes(ql))
      .sort((a, b) => (q ? (b.name.toLowerCase().startsWith(ql) - a.name.toLowerCase().startsWith(ql)) : 0) || (q ? 0 : a.name.localeCompare(b.name)));

    suggest.innerHTML = '';
    if (!q) {
      ['files', 'firefox', 'terminal', 'settings'].filter((id) => Z.apps[id]).forEach((id) => {
        suggest.appendChild(Z.el('button', { class: 'chip', html: Z.icon(Z.apps[id].icon, 16) + Z.esc(Z.apps[id].name), onclick: () => launch(id) }));
      });
    }
    if (q) {
      const m = safeMath(q);
      if (m != null) addResult(grid, 'calc', '= ' + m.toLocaleString(), 'Copy result', () => { try { navigator.clipboard.writeText(String(m)); } catch (e) { /* */ } Z.notify({ title: 'Copied ' + m, icon: 'copy' }); });
      settingsLinks.filter((s) => s[0].toLowerCase().includes(ql)).slice(0, 3).forEach((s) => addResult(grid, s[2], s[0], 'Settings', () => Z.wm.open('settings', { page: s[1] })));
      if (q.length > 1) addResult(grid, 'terminal', 'Run "' + q + '"', 'In Terminal', () => Z.wm.open('terminal', { run: q.replace(/^>\s*/, '') }));
      if (q.length > 1) addResult(grid, 'globe', 'Search the web for "' + q + '"', 'Firefox', () => Z.wm.open('firefox', { url: 'https://duckduckgo.com/?q=' + encodeURIComponent(q) }));
    }
    if (apps.length) grid.insertBefore(Z.el('div', { class: 'section-label', text: q ? 'Apps' : 'All apps' }), grid.firstChild);
    let i = 0;
    const frag = document.createDocumentFragment();
    apps.forEach((a) => {
      const b = Z.el('button', { class: 'grid-app', style: { animationDelay: Math.min(i++ * 14, 260) * (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--speed')) || 0) + 'ms' }, onclick: () => launch(a.id) },
        [Z.appIcon(a, 56), Z.el('span', { class: 'label', text: a.name })]);
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); dockMenu(e, a.id); });
      frag.appendChild(b);
    });
    const label = grid.querySelector('.section-label');
    if (label) grid.insertBefore(frag, label.nextSibling);
    if (!apps.length && !grid.children.length) grid.appendChild(Z.el('div', { class: 'empty-note', style: { gridColumn: '1/-1' }, text: 'Nothing found' }));
    // keyboard order = visual order
    results = Array.from(grid.querySelectorAll('.grid-app, .cmd-result')).map((el) => ({ el, fn: () => el.click() }));
    markSel();
  }
  function addResult(grid, icon, title, sub, fn) {
    const b = Z.el('button', { class: 'cmd-result', onclick: () => { hideOverlay(); fn(); } }, [
      Z.el('span', { class: 'app-icon', style: { width: '40px', height: '40px' }, html: Z.icon(icon, 20) }),
      Z.el('span', { html: Z.esc(title) + '<small>' + Z.esc(sub) + '</small>' }),
    ]);
    grid.appendChild(b);
  }
  function markSel() { results.forEach((r, i) => r.el.classList.toggle('sel', i === selIndex && $('#launcher-search').value.trim() !== '')); }
  function launch(id) { hideOverlay(); Z.wm.open(id); }
  $('#launcher-search').addEventListener('input', (e) => renderLauncher(e.target.value));
  $('#launcher-search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && results[selIndex]) { e.preventDefault(); results[selIndex].fn(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { selIndex = Math.min(results.length - 1, selIndex + 1); markSel(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { selIndex = Math.max(0, selIndex - 1); markSel(); }
  });

  /* ============================================================ quick settings */
  function renderQS() {
    const qs = $('#qs');
    const d = new Date();
    const tile = (key, icon, label, sub, onFn, isOn, custom) => {
      const on = isOn != null ? isOn : !!S.get(key);
      const b = Z.el('button', { class: 'tile' + (on ? ' on' : ''), 'aria-pressed': String(on) }, [
        Z.el('span', { html: Z.icon(icon, 22) }),
        Z.el('span', {}, [Z.el('div', { class: 't-label', text: label }), Z.el('div', { class: 't-sub', text: typeof sub === 'function' ? sub(on) : sub })]),
      ]);
      b.addEventListener('click', () => {
        if (custom) custom(); else { S.set(key, !S.get(key)); if (onFn) onFn(S.get(key)); }
        renderQS();
      });
      return b;
    };
    qs.innerHTML = '';
    qs.appendChild(Z.el('div', { class: 'qs-head' }, [
      Z.el('div', {}, [Z.el('div', { class: 'big', text: Z.fmtTime(d) }), Z.el('div', { class: 'muted', text: d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) })]),
      Z.el('div', { class: 'row' }, [
        Z.el('button', { class: 'icon-btn filled', title: 'Settings', 'aria-label': 'Settings', html: Z.icon('settings', 20), onclick: () => { hideOverlay(); Z.wm.open('settings'); } }),
        Z.el('button', { class: 'icon-btn filled', title: 'Lock', 'aria-label': 'Lock', html: Z.icon('lock', 20), onclick: () => { hideOverlay(); lock(); } }),
        Z.el('button', { class: 'icon-btn filled', title: 'Power', 'aria-label': 'Power', html: Z.icon('power', 20), onclick: () => { hideOverlay(); showPower(); } }),
      ]),
    ]));
    const tiles = Z.el('div', { class: 'tiles' });
    tiles.appendChild(tile('wifi', 'wifi', 'Internet', (on) => on ? (Z.host.real ? 'Wi-Fi on' : 'Connected') : 'Off', (on) => Z.host.wifiPower(on)));
    tiles.appendChild(tile('bluetooth', 'bluetooth', 'Bluetooth', (on) => on ? 'On' : 'Off'));
    tiles.appendChild(tile(null, Z.isDark() ? 'moon' : 'sun', 'Dark theme', Z.isDark() ? 'On' : 'Off', null, Z.isDark(), () => S.set('dark', Z.isDark() ? 'light' : 'dark')));
    tiles.appendChild(tile('dnd', 'dnd', 'Do Not Disturb', (on) => on ? 'On' : 'Off'));
    tiles.appendChild(tile('nightLight', 'night', 'Night Light', (on) => on ? 'Warm' : 'Off'));
    tiles.appendChild(tile('airplane', 'plane', 'Airplane mode', (on) => on ? 'On' : 'Off'));
    qs.appendChild(tiles);
    const slider = (icon, key, set) => {
      const r = Z.el('input', { type: 'range', class: 'zr', min: key === 'brightness' ? 10 : 0, max: 100, value: S.get(key), 'aria-label': key });
      const fill = () => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
      fill();
      r.addEventListener('input', () => { fill(); set(+r.value); });
      return Z.el('div', { class: 'slider-row' }, [Z.el('span', { html: Z.icon(icon, 20) }), r]);
    };
    qs.appendChild(slider('brightness', 'brightness', (v) => S.set('brightness', v)));
    qs.appendChild(slider(S.get('muted') ? 'mute' : 'volume', 'volume', (v) => { S.set('volume', v); S.set('muted', false); }));
  }

  /* ============================================================ notifications */
  const notifs = Z.store.get('notifs', []).map((n) => Object.assign(n, { time: new Date(n.time) }));
  function saveNotifs() { Z.store.set('notifs', notifs.slice(0, 40)); }
  function notifEl(n, onDismiss) {
    const app = Z.apps[n.appId] || { icon: n.icon || 'bell', hue: 220 };
    const el = Z.el('div', { class: 'notif' }, [
      Z.appIcon(Object.assign({}, app, { icon: n.icon || app.icon }), 40),
      Z.el('div', {}, [Z.el('div', { class: 'n-title', text: n.title }), n.body ? Z.el('div', { class: 'n-body', text: n.body }) : null]),
      Z.el('div', { class: 'n-meta', text: Z.fmtTime(n.time) }),
    ]);
    if (onDismiss) el.addEventListener('click', onDismiss);
    return el;
  }
  function renderNotifs() {
    const box = $('#notifs');
    box.innerHTML = '';
    box.appendChild(Z.el('div', { class: 'qs-head' }, [
      Z.el('div', {}, [Z.el('div', { class: 'big', text: 'Notifications' })]),
      notifs.length ? Z.el('button', { class: 'btn text', text: 'Clear all', onclick: () => { notifs.length = 0; saveNotifs(); renderNotifs(); } }) : null,
    ]));
    const list = Z.el('div', { class: 'notif-list' });
    if (!notifs.length) list.appendChild(Z.el('div', { class: 'empty-note', html: Z.icon('bell', 36).replace('class="zi"', 'class="zi" style="margin:0 auto 10px;opacity:.5"') + 'No notifications' }));
    notifs.forEach((n) => list.appendChild(notifEl(n, (e) => {
      const el = e.currentTarget; el.classList.add('leaving');
      setTimeout(() => { const i = notifs.indexOf(n); if (i >= 0) notifs.splice(i, 1); saveNotifs(); renderNotifs(); }, Z.dur(250));
    })));
    box.appendChild(list);
  }
  Z.on('notify', (n) => {
    notifs.unshift(n); if (notifs.length > 40) notifs.pop(); saveNotifs();
    if (S.get('dnd') || openOverlay === 'notifs') { if (openOverlay === 'notifs') renderNotifs(); return; }
    const t = notifEl(n, () => dismiss());
    t.classList.add('in');
    const box = $('#toasts'); box.prepend(t);
    while (box.children.length > 3) box.lastChild.remove();
    let gone = false;
    const dismiss = () => { if (gone) return; gone = true; t.classList.add('leaving'); setTimeout(() => t.remove(), Z.dur(280) + 20); };
    setTimeout(dismiss, 4500);
  });

  /* ============================================================ context menu */
  const ctx = $('#ctxmenu');
  function showMenu(x, y, items, above) {
    ctx.innerHTML = '';
    items.forEach((it) => {
      if (it === '-') { ctx.appendChild(Z.el('hr')); return; }
      ctx.appendChild(Z.el('button', { role: 'menuitem', html: Z.icon(it.icon, 18) + '<span>' + Z.esc(it.label) + '</span>', onclick: () => { hideMenu(); it.fn(); } }));
    });
    ctx.style.left = '0px'; ctx.style.top = '0px';
    ctx.classList.add('open');
    const r = ctx.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    const left = Math.min(x, W - r.width - 8);
    const top = above ? Math.max(8, y - r.height) : Math.min(y, H - r.height - 8);
    ctx.style.left = left + 'px'; ctx.style.top = top + 'px';
    ctx.style.transformOrigin = above ? '0 100%' : '0 0';
  }
  function hideMenu() { ctx.classList.remove('open'); }
  Z.showMenu = showMenu;
  window.addEventListener('pointerdown', (e) => { if (!ctx.contains(e.target)) hideMenu(); }, true);
  $('#desktop').addEventListener('contextmenu', (e) => {
    if (e.target.closest('.win')) return;
    e.preventDefault();
    showMenu(e.clientX, e.clientY, [
      { icon: 'image', label: 'Change wallpaper', fn: () => Z.wm.open('settings', { page: 'style' }) },
      { icon: 'refresh', label: 'Next wallpaper', fn: () => S.set('wallpaper', (S.get('wallpaper') + 1) % Z.wallpapers.length) },
      '-',
      { icon: 'terminal', label: 'Open Terminal', fn: () => Z.wm.open('terminal') },
      { icon: 'folder', label: 'Open Files', fn: () => Z.wm.open('files') },
      { icon: 'settings', label: 'Settings', fn: () => Z.wm.open('settings') },
    ]);
  });

  /* ============================================================ desktop icons */
  function renderDesktopIcons() {
    const box = $('#desktop-icons'); box.innerHTML = '';
    if (!S.get('desktopIcons')) return;
    ['files', 'firefox', 'bridge', 'care'].concat(Z.host.real && Z.apps.installer ? ['installer'] : []).filter((id) => Z.apps[id]).forEach((id) => {
      const a = Z.apps[id];
      box.appendChild(Z.el('button', { class: 'desk-icon', ondblclick: () => Z.wm.open(id), onkeydown: (e) => { if (e.key === 'Enter') Z.wm.open(id); } }, [Z.appIcon(a, 48), Z.el('span', { text: a.name })]));
    });
  }

  /* ============================================================ lock */
  let needPass = false;
  function lock() {
    hideOverlay();
    body.classList.add('locked');
    body.classList.toggle('need-pass', needPass);
    Z.host.lock(true);
    const inp = $('#lock-pass-input'); if (inp) inp.value = '';
  }
  async function unlock() {
    if (!body.classList.contains('locked')) return;
    if (needPass) {
      const inp = $('#lock-pass-input');
      if (document.activeElement !== inp) { inp.focus(); return; }
      if (!inp.value) return;
      let ok = false;
      try { ok = (await Z.host.auth(inp.value)).ok; } catch (e) { ok = false; }
      inp.value = '';
      if (!ok) { const p = $('.lock-pass'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); return; }
    }
    body.classList.remove('locked');
    Z.host.lock(false);
  }
  (function wireLock() {
    const lk = $('#lock');
    const pass = Z.el('form', { class: 'lock-pass', onsubmit: (e) => { e.preventDefault(); unlock(); } }, [
      Z.el('input', { id: 'lock-pass-input', type: 'password', placeholder: 'Password', autocomplete: 'current-password', 'aria-label': 'Password' }),
    ]);
    lk.insertBefore(pass, lk.querySelector('.lock-hint'));
    let sy = null;
    lk.addEventListener('pointerdown', (e) => { sy = e.clientY; });
    lk.addEventListener('pointerup', (e) => { if (sy != null && (sy - e.clientY > 40 || Math.abs(sy - e.clientY) < 6) && !e.target.closest('input')) unlock(); sy = null; });
    window.addEventListener('keydown', (e) => {
      if (!body.classList.contains('locked')) return;
      if (needPass) { if (document.activeElement !== $('#lock-pass-input')) $('#lock-pass-input').focus(); return; }
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) unlock();
    });
  })();
  Z.lock = lock;

  /* ============================================================ power */
  function showPower() {
    const p = $('#power');
    const act = (action, label) => async () => {
      close();
      if (Z.host.real) {
        await Z.host.power(action).catch((e) => Z.notify({ title: 'Could not ' + label.toLowerCase(), body: e.message }));
      } else {
        // preview: play the shutdown/restart animation and come back
        body.classList.add('booting');
        setTimeout(() => {
          if (action === 'reboot') location.reload();
          else { $('#boot .boot-name').textContent = 'see you soon'; }
        }, 900);
      }
    };
    const close = () => { p.classList.remove('open'); p.setAttribute('aria-hidden', 'true'); };
    p.innerHTML = '';
    const dlg = Z.el('div', { class: 'dialog', role: 'dialog', 'aria-label': 'Power' }, [
      Z.el('h2', { text: 'Power' }),
      Z.el('p', { text: Z.host.real ? 'Save your work before shutting down.' : 'This is the web preview, so these only play the animation.' }),
      Z.el('div', { class: 'power-grid' }, [
        Z.el('button', { html: Z.icon('power', 26) + 'Shut down', onclick: act('poweroff', 'Shut down') }),
        Z.el('button', { html: Z.icon('restart', 26) + 'Restart', onclick: act('reboot', 'Restart') }),
        Z.el('button', { html: Z.icon('lock', 26) + 'Lock', onclick: () => { close(); lock(); } }),
        Z.el('button', { html: Z.icon('moon', 26) + 'Sleep', onclick: Z.host.real ? act('suspend', 'Sleep') : () => { close(); lock(); } }),
      ]),
      Z.el('div', { class: 'actions' }, [Z.el('button', { class: 'btn text', text: 'Cancel', onclick: close })]),
    ]);
    p.appendChild(dlg);
    p.onclick = (e) => { if (e.target === p) close(); };
    requestAnimationFrame(() => { p.classList.add('open'); p.setAttribute('aria-hidden', 'false'); });
  }
  Z.showPower = showPower;

  /* ============================================================ shortcuts */
  let metaAlone = false;
  window.addEventListener('keydown', (e) => {
    if (body.classList.contains('locked')) return;
    if (e.key === 'Meta' || e.key === 'OS') { metaAlone = true; return; }
    metaAlone = false;
    const k = e.key.toLowerCase();
    const sup = e.metaKey;
    if (e.key === 'Escape') { if (openOverlay) { hideOverlay(); e.preventDefault(); } hideMenu(); return; }
    if ((e.ctrlKey && k === ' ') || (sup && k === 's')) { e.preventDefault(); showOverlay('launcher'); }
    else if (e.ctrlKey && e.altKey && k === 't') { e.preventDefault(); Z.wm.open('terminal'); }
    else if (sup && k === 'l') { e.preventDefault(); lock(); }
    else if (sup && k === 'e') { e.preventDefault(); Z.wm.open('files'); }
    else if (sup && k === 'i') { e.preventDefault(); Z.wm.open('settings'); }
    else if (sup && k === 'a') { e.preventDefault(); showOverlay('qs'); }
    else if (sup && k === 'n') { e.preventDefault(); showOverlay('notifs'); }
    else if (sup && k === 'd') { e.preventDefault(); Z.wm.minimizeAll(); }
    else if (sup && k === 'arrowup' && Z.wm.active) { e.preventDefault(); Z.wm.toggleMax(Z.wm.active); }
    else if (sup && k === 'arrowdown' && Z.wm.active) { e.preventDefault(); Z.wm.minimize(Z.wm.active); }
    else if (e.altKey && (k === 'w' || k === 'f4') && Z.wm.active) { e.preventDefault(); Z.wm.close(Z.wm.active); }
    else if (e.altKey && k === '`') { e.preventDefault(); Z.wm.cycle(); }
  });
  window.addEventListener('keyup', (e) => {
    if ((e.key === 'Meta' || e.key === 'OS') && metaAlone && !body.classList.contains('locked')) showOverlay('launcher');
    metaAlone = false;
  });
  $('#sb-status').addEventListener('click', () => showOverlay('qs'));
  $('#sb-clock').addEventListener('click', () => showOverlay('notifs'));

  /* ============================================================ native windows (real OS) */
  async function pollWindows() {
    if (!Z.host.real) return;
    try {
      const r = await Z.host.windows();
      nativeWins.length = 0; (r.windows || []).forEach((w) => nativeWins.push(w));
      renderDock();
      const f = nativeWins.find((w) => w.focused);
      $('#sb-active').textContent = f ? (f.title || '') : (Z.wm.active ? Z.wm.active.titleEl.textContent : '');
    } catch (e) { /* host restarting */ }
  }
  async function loadNativeApps() {
    if (!Z.host.real) return;
    try {
      const r = await Z.host.apps();
      (r.apps || []).forEach((a) => {
        const id = 'native:' + a.id;
        if (Object.values(Z.apps).some((x) => x.nativeId === a.id)) return; // already a built-in launcher
        Z.registerApp({ id, name: a.name, img: a.icon || null, icon: 'window', hue: (a.name.charCodeAt(0) * 37) % 360, native: true, nativeId: a.id, wmClass: a.wmclass || a.id, keywords: a.keywords || '', launch() {} });
      });
    } catch (e) { console.warn('apps', e); }
  }

  /* ============================================================ wiring */
  Z.on('setting', (s) => {
    const k = s.key;
    if (!k || ['dark', 'wallpaper', 'seedFromWallpaper', 'seedHue', 'accentChroma', 'highContrast', 'largeText', 'themedIcons'].includes(k)) { Z.applyTheme(); applyWallpaper(); }
    if (!k || k === 'animSpeed') Z.applyMotion();
    if (!k || k === 'liveWallpaper') updateLiveWp();
    if (!k || k === 'pinned') renderDock();
    if (!k || k === 'desktopIcons') renderDesktopIcons();
    if (!k || k === 'dockAutohide') updateDockHide();
    if (!k || k === 'brightness') {
      $('#dimmer').style.opacity = Z.host.real ? 0 : (100 - S.get('brightness')) / 100 * 0.85;
      if (Z.host.real && k) Z.host.brightness(S.get('brightness')).catch(() => {});
    }
    if (!k || k === 'nightLight') $('#nightlight').style.opacity = S.get('nightLight') ? 0.22 : 0;
    if (Z.host.real && (k === 'volume' || k === 'muted')) Z.host.volume(S.get('volume'), S.get('muted')).catch(() => {});
    if (!k || ['wifi', 'airplane', 'dnd', 'volume', 'muted'].includes(k)) renderStatus();
    if (!k || ['clock24', 'showSeconds', 'userName'].includes(k)) { lastGlance = ''; tick(); }
  });
  Z.on('wm:change', () => {
    renderDock(); updateLiveWp(); updateDockHide();
    if (!nativeWins.some((w) => w.focused)) $('#sb-active').textContent = Z.wm.active ? Z.wm.active.titleEl.textContent : '';
  });
  document.addEventListener('visibilitychange', updateLiveWp);

  async function boot() {
    document.querySelectorAll('[data-icon]').forEach((e) => { e.innerHTML = Z.icon(e.dataset.icon, 20); });
    Z.applyTheme(); Z.applyMotion(); applyWallpaper();
    $('#dimmer').style.opacity = Z.host.real ? 0 : (100 - S.get('brightness')) / 100 * 0.85;
    $('#nightlight').style.opacity = S.get('nightLight') ? 0.22 : 0;
    tick(); setInterval(tick, 1000);
    renderStatus(); pollBattery();
    if (Z.host.real) {
      try { const i = await Z.host.sysinfo(); needPass = !!i.lockNeedsPassword; } catch (e) { /* */ }
      await loadNativeApps();
      pollWindows(); setInterval(pollWindows, 1200);
      setInterval(pollBattery, 60000);
    }
    renderDock(); renderDesktopIcons();
    if (S.get('lockOnStart')) body.classList.add('locked'), body.classList.toggle('need-pass', needPass);
    setTimeout(() => {
      body.classList.remove('booting');
      if (!S.get('welcomed')) setTimeout(() => { if (!body.classList.contains('locked')) Z.wm.open('welcome'); else { const once = () => { if (!body.classList.contains('locked')) { Z.wm.open('welcome'); clearInterval(iv); } }; const iv = setInterval(once, 400); } }, 500);
    }, Z.host.real ? 600 : 1700);
  }
  boot();
})();

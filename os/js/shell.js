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
    const w = Z.currentWallpaper();
    const st = $('#wallpaper').style;
    st.setProperty('--wp-a', w.bg[0]); st.setProperty('--wp-b', w.bg[1]);
    st.setProperty('--wp-1', w.blobs[0]); st.setProperty('--wp-2', w.blobs[1]); st.setProperty('--wp-3', w.blobs[2]);
    body.classList.toggle('wp-light', !!w.light);
    body.classList.toggle('wp-photo', !!w.img);
    const ph = $('#wallpaper .photo');
    if (w.img) {
      // fade the new photo in only once it has loaded (no flash of half-drawn image)
      const im = new Image();
      im.onload = () => { ph.style.backgroundImage = 'url("' + w.img + '")'; ph.classList.add('ready'); };
      im.src = w.img;
    } else { ph.classList.remove('ready'); }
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
    const bc = $('#dock-clock');
    const bh = S.get('clock24') ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12).padStart(2, '0');
    bc.querySelector('.h').textContent = bh;
    bc.querySelector('.m').textContent = String(d.getMinutes()).padStart(2, '0');
    bc.querySelector('.d').textContent = d.toLocaleDateString(undefined, { weekday: 'short' });
    bc.title = Z.fmtTime(d, true) + ' · ' + d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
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
    if (S.get('dnd')) h += Z.icon('dnd', 18);
    if (S.get('airplane')) h += Z.icon('plane', 18);
    h += Z.icon(wifi, 18);
    h += Z.icon(S.get('muted') || S.get('volume') === 0 ? 'mute' : 'volume', 18);
    if (battery) h += Z.icon('battery', 18) + `<span class="pct">${battery.percent}</span>`;
    $('#dock-status').innerHTML = h;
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
    const el = { launcher: $('#launcher'), qs: $('#qs'), notifs: $('#notifs'), chat: $('#chat'), game: $('#game') }[name];
    if (name === 'qs') renderQS();
    if (name === 'notifs') renderNotifs();
    if (name === 'launcher') renderLauncher('');
    el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    if (name === 'chat') Z.chat.onShow();
    if (name === 'game') Z.game.onShow();
    scrim.classList.add('soft');   // never dim the desktop behind menus; the scrim only catches outside clicks
    scrim.classList.add('show');
    $('#dock-status').classList.toggle('open', name === 'qs');
    $('#dock-clock').classList.toggle('open', name === 'notifs');
    hideBumps();
    Z.host.overlay(true);
    if (name === 'launcher') {
      const inp = $('#launcher-search'); inp.value = '';
      setTimeout(() => inp.focus(), 30);
    }
  }
  function hideOverlay(quiet) {
    if (!openOverlay) return;
    ['#launcher', '#qs', '#notifs', '#chat', '#game'].forEach((s) => { const e = $(s); e.classList.remove('open'); e.setAttribute('aria-hidden', 'true'); });
    if (openOverlay === 'chat') Z.chat.onHide();
    if (openOverlay === 'game') Z.game.onHide();
    $('#dock-status').classList.remove('open'); $('#dock-clock').classList.remove('open');
    stopCC();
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
    const order = [];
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
        setTimeout(() => b.classList.remove('enter'), 1500);   // no animationend when animations are off
      }
      delete existing[id];
      const ws = Z.wm.byApp(id);
      b.classList.toggle('running', ws.length > 0 || nativeRunning(app));
      b.classList.toggle('focused', !!(Z.wm.active && Z.wm.active.app.id === id) || nativeFocused(app));
      order.push(b);
    });
    // native windows that are not covered by a pinned native app
    nativeWins.forEach((nw) => {
      if (ids.some((id) => Z.apps[id] && Z.apps[id].native && matchNative(Z.apps[id], nw))) return;
      const key = 'nw:' + nw.id;
      let b = existing[key];
      // an installed app this window belongs to (its icon and name), else what hostd found
      const owner = Object.values(Z.apps).find((a) => a.native && a.img && matchNative(a, nw));
      const look = owner ? { name: owner.name, img: owner.img } : { name: nw.name || nw.title || nw.app_id, img: nw.icon || null };
      const sig = (look.img || '') + '|' + look.name;
      if (b && b.dataset.sig !== sig) { b.remove(); b = null; }   // the icon showed up later: redraw it once
      if (!b) {
        const fake = { name: look.name, icon: 'window', hue: 200, img: look.img };
        b = Z.el('button', { class: 'dock-btn enter', 'data-app': key, 'data-sig': sig, 'aria-label': fake.name });
        b.appendChild(Z.appIcon(fake, 40));
        b.appendChild(Z.el('span', { class: 'tip', text: fake.name }));
        b.addEventListener('click', () => nativeToggle(nw.id));
        b.addEventListener('animationend', () => b.classList.remove('enter'), { once: true });
        setTimeout(() => b.classList.remove('enter'), 1500);   // no animationend when animations are off
      }
      delete existing[key];
      b.classList.add('running');
      b.classList.toggle('focused', !!nw.focused);
      order.push(b);
    });
    Object.values(existing).forEach((b) => b.remove());
    // Re-insert only when the order changed: moving buttons restarts their animations
    // (the icons blinked on every refresh).
    const have = Array.from(box.children);
    if (order.length !== have.length || order.some((b, i) => b !== have[i])) order.forEach((b) => box.appendChild(b));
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
  const launching = {};
  function dockClick(id) {
    hideOverlay();
    const app = Z.apps[id];
    if (app.native && Z.host.real) {
      const nw = nativeWins.filter((w) => matchNative(app, w));
      if (nw.length) { delete launching[id]; return nativeToggle(nw[0].id); }
      // still starting (Firefox can take a few seconds): a second click would start a second copy
      if (Date.now() - (launching[id] || 0) < 15000) return;
      launching[id] = Date.now();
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
    const r = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : { right: e.clientX, top: e.clientY };
    showMenu(r.right + 12, r.top, items);
  }
  $('#dock-launcher').innerHTML = Z.logoSVG(30);
  $('#dock-launcher').title = 'Apps (Super)';
  // workspace dots
  const wsBox = $('#ws');
  for (let n = 1; n <= 4; n++) {
    wsBox.appendChild(Z.el('button', { role: 'tab', 'aria-label': 'Workspace ' + n, title: 'Workspace ' + n + ' (Super+' + n + ')', 'data-ws': n, onclick: () => Z.wm.setWorkspace(n) }));
  }
  function renderWs() {
    const used = new Set(Z.wm.list().map((w) => w.ws));
    wsBox.querySelectorAll('button').forEach((b) => {
      const n = +b.dataset.ws;
      b.classList.toggle('on', n === Z.wm.workspace);
      b.classList.toggle('used', used.has(n));
      b.setAttribute('aria-selected', String(n === Z.wm.workspace));
    });
  }
  Z.on('wm:ws', renderWs); Z.on('wm:change', renderWs);
  $('#dock-launcher').addEventListener('click', () => showOverlay('launcher'));

  // Auto-hide dock: hidden while a window overlaps it; reveal at bottom edge.
  function updateDockHide() {
    if (!S.get('dockAutohide')) { body.classList.remove('dock-hidden'); return; }
    const overlap = Z.wm.list().some((w) => !w.minimized && w.x < 66);
    body.classList.toggle('dock-hidden', overlap && !dockHover);
  }
  let dockHover = false;
  window.addEventListener('pointermove', (e) => {
    const near = e.clientX < 6 || (dockHover && e.clientX < 64);
    if (near !== dockHover) { dockHover = near; updateDockHide(); }
  }, { passive: true });

  /* ============================================================ launcher */
  let selIndex = 0, results = [];
  function safeMath(q) {
    if (!/^[\d\s+\-*/().,%^√π]+$/.test(q) || !/[\d]/.test(q) || !/[+\-*/%^√]/.test(q)) return null;
    try { return Z.calc(q.replace(/,/g, '.')); } catch (e) { return null; }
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
  let ccTimer = 0, ccRaf = 0;
  function stopCC() { clearInterval(ccTimer); cancelAnimationFrame(ccRaf); ccTimer = 0; ccRaf = 0; }
  function renderQS() {
    stopCC();
    const qs = $('#qs');
    const d = new Date();
    const el = Z.el;
    const tile = (key, icon, label, sub, onFn, isOn, custom) => {
      const on = isOn != null ? isOn : !!S.get(key);
      const b = el('button', { class: 'tile' + (on ? ' on' : ''), 'aria-pressed': String(on) }, [
        el('span', { html: Z.icon(icon, 22) }),
        el('span', {}, [el('div', { class: 't-label', text: label }), el('div', { class: 't-sub', text: typeof sub === 'function' ? sub(on) : sub })]),
      ]);
      b.addEventListener('click', () => {
        if (custom) custom(); else { S.set(key, !S.get(key)); if (onFn) onFn(S.get(key)); }
        renderQS();
      });
      return b;
    };
    const slider = (icon, key, set) => {
      const r = el('input', { type: 'range', class: 'zr', min: key === 'brightness' ? 10 : 0, max: 100, value: S.get(key), 'aria-label': key });
      const fill = () => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
      fill();
      r.addEventListener('input', () => { fill(); set(+r.value); });
      return el('div', { class: 'slider-row' }, [el('span', { html: Z.icon(icon, 20) }), r]);
    };
    qs.innerHTML = '';
    qs.appendChild(el('div', { class: 'qs-head' }, [
      el('div', {}, [el('div', { class: 'big', text: Z.fmtTime(d) }), el('div', { class: 'muted', text: d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) })]),
      el('div', { class: 'row' }, [
        el('button', { class: 'icon-btn filled', title: 'Settings', 'aria-label': 'Settings', html: Z.icon('settings', 20), onclick: () => { hideOverlay(); Z.wm.open('settings'); } }),
        el('button', { class: 'icon-btn filled', title: 'Lock', 'aria-label': 'Lock', html: Z.icon('lock', 20), onclick: () => { hideOverlay(); lock(); } }),
        el('button', { class: 'icon-btn filled', title: 'Power', 'aria-label': 'Power', html: Z.icon('power', 20), onclick: () => { hideOverlay(); showPower(); } }),
      ]),
    ]));

    // left column: toggles + sliders
    const tiles = el('div', { class: 'tiles' });
    tiles.appendChild(tile('wifi', 'wifi', 'Wi-Fi', (on) => on ? 'On' : 'Off', (on) => Z.host.wifiPower(on)));
    tiles.appendChild(tile('bluetooth', 'bluetooth', 'Bluetooth', (on) => on ? 'On' : 'Off', (on) => Z.host.btPower(on).catch((e) => Z.notify({ title: 'Bluetooth', body: e.message, icon: 'bluetooth' }))));
    tiles.appendChild(tile(null, Z.isDark() ? 'moon' : 'sun', 'Dark theme', Z.isDark() ? 'On' : 'Off', null, Z.isDark(), () => S.set('dark', Z.isDark() ? 'light' : 'dark')));
    tiles.appendChild(tile('dnd', 'dnd', 'Do Not Disturb', (on) => on ? 'On' : 'Off'));
    tiles.appendChild(tile('nightLight', 'night', 'Night Light', (on) => on ? 'Warm' : 'Off'));
    tiles.appendChild(tile('airplane', 'plane', 'Airplane', (on) => on ? 'On' : 'Off'));
    const left = el('div', { class: 'cc-col' }, [tiles,
      slider('brightness', 'brightness', (v) => S.set('brightness', v)),
      slider(S.get('muted') ? 'mute' : 'volume', 'volume', (v) => { S.set('volume', v); S.set('muted', false); })]);

    // right column: network + system monitor
    const net = el('div', { class: 'cc-net' }, [el('div', { class: 'muted', style: { padding: '8px 10px', fontSize: '.86rem' }, text: 'Scanning…' })]);
    const netCard = el('div', { class: 'cc-card' }, [el('h4', { html: Z.icon('wifi', 16) + 'Network' }), net,
      el('button', { class: 'btn text', style: { marginTop: '6px' }, text: 'Network settings', onclick: () => { hideOverlay(); Z.wm.open('settings', { page: 'network' }); } })]);
    const stat = (label) => { const m = el('i', { style: { width: '0%' } }); const v = el('b', { text: '…' }); return { row: el('div', { class: 'cc-stat' }, [el('span', { class: 'muted', text: label }), el('div', { class: 'meter' }, [m]), v]), m, v }; };
    const cpu = stat('CPU'), mem = stat('Memory'), dsk = stat('Disk');
    const fpsLabel = el('b', { text: '…', style: { fontWeight: 600 } });
    const canvas = el('canvas');
    const monCard = el('div', { class: 'cc-card' }, [
      el('h4', { html: Z.icon('pulse', 16) + 'System monitor' }), cpu.row, mem.row, dsk.row,
      el('div', { class: 'cc-stat' }, [el('span', { class: 'muted', text: 'Smoothness' }), el('span'), fpsLabel]), canvas,
      el('button', { class: 'btn text', text: 'Open System Monitor', onclick: () => { hideOverlay(); Z.wm.open('monitor'); } }),
    ]);
    qs.appendChild(el('div', { class: 'cc-grid' }, [left, el('div', { class: 'cc-col' }, [netCard, monCard])]));
    // wrap everything so the panel itself never scrolls (its notch curves sit outside it)
    const wrap = el('div', { class: 'cc-scroll' }); while (qs.firstChild) wrap.appendChild(qs.firstChild); qs.appendChild(wrap);

    (async () => {
      if (!S.get('wifi') || S.get('airplane')) { net.innerHTML = '<div class="muted" style="padding:8px 10px;font-size:.86rem">Wi-Fi is off</div>'; return; }
      try {
        const r = await Z.host.wifiScan();
        net.innerHTML = '';
        if (!r.networks.length) net.appendChild(el('div', { class: 'muted', style: { padding: '8px 10px' }, text: 'No networks found' }));
        r.networks.slice(0, 8).forEach((n) => net.appendChild(el('button', { class: n.connected ? 'on' : '', onclick: () => {
          if (n.connected) return;
          const pass = n.secure ? prompt('Password for "' + n.ssid + '"') : '';
          if (pass === null) return;
          Z.host.wifiConnect(n.ssid, pass).then(() => Z.notify({ title: 'Connecting to ' + n.ssid, icon: 'wifi' }), (e) => Z.notify({ title: 'Could not connect', body: e.message, icon: 'wifiOff' }));
        } }, [el('span', { html: Z.icon('wifi', 18) }), el('span', { text: n.ssid }), el('small', { text: (n.connected ? 'Connected · ' : '') + n.signal + '%' })])));
      } catch (e) { net.innerHTML = ''; net.appendChild(el('div', { class: 'muted', style: { padding: '8px 10px' }, text: e.message })); }
    })();

    const setStat = (st, pct, text) => { st.m.style.width = Z.clamp(pct, 0, 100) + '%'; st.v.textContent = text; };
    const poll = async () => {
      try {
        const i = await Z.host.sysinfo();
        if (i.cpuPercent != null) setStat(cpu, i.cpuPercent, Math.round(i.cpuPercent) + '%'); else setStat(cpu, 0, (i.cores || '?') + ' thr');
        if (i.memUsed != null && i.memTotal) setStat(mem, i.memUsed / i.memTotal * 100, Z.fmtBytes(i.memUsed)); else setStat(mem, 0, Z.fmtBytes(i.memTotal));
        if (i.disk) setStat(dsk, i.disk.used / i.disk.total * 100, Math.round(i.disk.used / i.disk.total * 100) + '%'); else setStat(dsk, 1, Z.fmtBytes(Z.fs.usage ? Z.fs.usage() : 0));
      } catch (e) { /* ignore */ }
    };
    poll(); ccTimer = setInterval(poll, 1500);
    const fps = []; let frames = 0, last = performance.now();
    const loop = (t) => {
      frames++;
      if (t - last >= 500) {
        const f = Math.round(frames * 1000 / (t - last)); frames = 0; last = t;
        fps.push(f); if (fps.length > 40) fps.shift(); fpsLabel.textContent = f + ' fps';
        const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
        if (w) {
          if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
          const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
          const col = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
          c.beginPath(); fps.forEach((v, i) => { const x = i * w / 39, y = h - Math.min(v, 75) / 75 * (h - 4) - 2; i ? c.lineTo(x, y) : c.moveTo(x, y); });
          c.strokeStyle = col; c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
        }
      }
      ccRaf = requestAnimationFrame(loop);
    };
    ccRaf = requestAnimationFrame(loop);
  }

  /* ============================================================ notifications */
  const notifs = Z.store.get('notifs', []).map((n) => Object.assign(n, { time: new Date(n.time) }));
  function saveNotifs() { Z.store.set('notifs', notifs.slice(0, 40)); $('#dock-clock').classList.toggle('has-notifs', notifs.length > 0); }
  function notifEl(n, onDismiss) {
    const app = Z.apps[n.appId] || { icon: n.icon || 'bell', hue: 220 };
    const el = Z.el('div', { class: 'notif' }, [
      Z.appIcon(Object.assign({}, app, { icon: n.icon || app.icon }), 40),
      Z.el('div', {}, [Z.el('div', { class: 'n-title', text: n.title }), n.body ? Z.el('div', { class: 'n-body', text: n.body }) : null]),
      Z.el('div', { class: 'n-meta', text: Z.fmtTime(n.time) }),
    ]);
    if (n.onclick) el.addEventListener('click', () => n.onclick());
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
    if (Z.miniMonth) box.appendChild(Z.miniMonth());
    const list = Z.el('div', { class: 'notif-list' });
    if (!notifs.length) list.appendChild(Z.el('div', { class: 'empty-note', html: Z.icon('bell', 36).replace('class="zi"', 'class="zi" style="margin:0 auto 10px;opacity:.5"') + 'No notifications' }));
    notifs.forEach((n) => list.appendChild(notifEl(n, (e) => {
      const el = e.currentTarget; el.classList.add('leaving');
      setTimeout(() => { const i = notifs.indexOf(n); if (i >= 0) notifs.splice(i, 1); saveNotifs(); renderNotifs(); }, Z.dur(250));
    })));
    box.appendChild(list);
  }
  Z.on('notify', (n) => {
    // { replaces: id } swaps out an earlier notice ("Extracting…" -> "Extracted")
    if (n.replaces != null) {
      const i = notifs.findIndex((x) => x.id === n.replaces); if (i >= 0) notifs.splice(i, 1);
      document.querySelectorAll('#toasts > *').forEach((el) => { if (el.dataset.nid === String(n.replaces)) el.remove(); });
    }
    notifs.unshift(n); if (notifs.length > 40) notifs.pop(); saveNotifs();
    if (S.get('dnd') || openOverlay === 'notifs') { if (openOverlay === 'notifs') renderNotifs(); return; }
    const priv = S.get('privateNotifs') && body.classList.contains('locked');
    const t = notifEl(priv ? Object.assign({}, n, { body: 'New notification' }) : n, () => dismiss());
    t.classList.add('in'); t.dataset.nid = String(n.id);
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
    ['files', 'firefox', 'care', 'monitor'].concat(Z.host.real && Z.apps.installer ? ['installer'] : []).filter((id) => Z.apps[id]).forEach((id) => {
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

  // Small yes/no dialog (resolves true/false).
  // App windows (Firefox, games...) always sit above the desktop page: move the ones
  // covering a dialog out of the way (they stay in the taskbar), like Zurbax windows do.
  function yieldDialog(wrap) {
    const d = wrap.querySelector('.dialog');
    if (!d || !Z.host.real || !Z.host.yieldTo) return;
    const r = d.getBoundingClientRect(), m = 24;
    Z.host.yieldTo({ x: r.left - m, y: r.top - m, w: r.width + 2 * m, h: r.height + 2 * m });
  }
  Z.confirmDialog = function (title, text, okLabel) {
    return new Promise((resolve) => {
      const wrap = Z.el('section', { class: 'dialog-wrap confirm', role: 'presentation' });
      const done = (v) => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), Z.dur(300)); document.removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(false); } };
      const ok = Z.el('button', { class: 'btn filled', text: okLabel || 'OK', onclick: () => done(true) });
      wrap.appendChild(Z.el('div', { class: 'dialog', role: 'alertdialog', 'aria-label': title }, [
        Z.el('h2', { text: title }), text ? Z.el('p', { text }) : null,
        Z.el('div', { class: 'actions' }, [Z.el('button', { class: 'btn text', text: 'Cancel', onclick: () => done(false) }), ok]),
      ]));
      wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(false); });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(wrap);
      requestAnimationFrame(() => { wrap.classList.add('open'); ok.focus(); yieldDialog(wrap); });
    });
  };

  // "Open with" picker. apps: [{id, name, img?, app?}]. Resolves {app, always} or null.
  Z.chooseApp = function (title, apps, current) {
    return new Promise((resolve) => {
      const wrap = Z.el('section', { class: 'dialog-wrap confirm', role: 'presentation' });
      let pick = apps.find((a) => a.id === current) || apps[0];
      const done = (v) => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), Z.dur(300)); document.removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(null); } };
      const always = Z.el('input', { type: 'checkbox' });
      const list = Z.el('div', { class: 'ow-list', role: 'listbox' });
      const ok = Z.el('button', { class: 'btn filled', text: 'Open', onclick: () => done({ app: pick, always: always.checked }) });
      apps.forEach((a) => {
        const b = Z.el('button', { class: 'ow-item' + (a === pick ? ' on' : ''), role: 'option', 'aria-selected': String(a === pick) }, [
          Z.appIcon(a.app ? Z.apps[a.app] : { img: a.icon, icon: 'window', hue: (a.name.charCodeAt(0) * 37) % 360 }, 32),
          Z.el('span', { text: a.name + (a.id === current ? '  (default)' : '') }),
        ]);
        b.addEventListener('click', () => { pick = a; list.querySelectorAll('.ow-item').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); }); });
        b.addEventListener('dblclick', () => done({ app: a, always: always.checked }));
        list.appendChild(b);
      });
      wrap.appendChild(Z.el('div', { class: 'dialog ow', role: 'dialog', 'aria-label': title }, [
        Z.el('h2', { text: title }), list,
        Z.el('label', { class: 'ow-always' }, [always, Z.el('span', { text: 'Always use this app for this kind of file' })]),
        Z.el('div', { class: 'actions' }, [Z.el('button', { class: 'btn text', text: 'Cancel', onclick: () => done(null) }), ok]),
      ]));
      wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(null); });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(wrap);
      requestAnimationFrame(() => { wrap.classList.add('open'); ok.focus(); yieldDialog(wrap); });
    });
  };

  /* ============================================================ shortcuts */
  let metaAlone = false;
  window.addEventListener('keydown', (e) => {
    if (body.classList.contains('locked')) return;
    if (e.key === 'Meta' || e.key === 'OS') { metaAlone = true; return; }
    metaAlone = false;
    const k = e.key.toLowerCase();
    const sup = e.metaKey;
    if (e.key === 'Escape') { if (openOverlay) { hideOverlay(); e.preventDefault(); } hideMenu(); return; }
    if (!Z.host.real && (e.metaKey || (e.ctrlKey && e.altKey)) && e.key.toLowerCase() === 'g') { e.preventDefault(); showOverlay('game'); return; }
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
    else if (sup && /^digit[1-4]$/i.test(e.code)) { e.preventDefault(); const n = +e.code.slice(-1); if (e.shiftKey) Z.wm.moveToWorkspace(Z.wm.active, n); else Z.wm.setWorkspace(n); }
  });
  window.addEventListener('keyup', (e) => {
    // On the real OS sway owns the Super key and tells us through hostd events.
    if (!Z.host.real && (e.key === 'Meta' || e.key === 'OS') && metaAlone && !body.classList.contains('locked')) showOverlay('launcher');
    metaAlone = false;
  });
  // The shell page lives inside Firefox on the real OS: never let browser
  // shortcuts close, reload or navigate it. Ctrl+W closes the Zurbax window instead.
  window.addEventListener('keydown', (e) => {
    if (!Z.host.real) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey && ['w', 'q', 'n', 't', 'r', 'l', 'p', 's', 'o', 'u', 'h', 'j', 'b', 'd', 'k', 'g', 'f', 'tab', '+', '-', '=', '0'].includes(k) && !e.target.closest('input, textarea')) || k === 'f5' || k === 'f11' || k === 'f12' || (e.altKey && (k === 'arrowleft' || k === 'arrowright' || k === 'home'))) {
      e.preventDefault();
      if (e.ctrlKey && k === 'w' && Z.wm.active) Z.wm.close(Z.wm.active);
    }
  }, true);
  window.addEventListener('beforeunload', (e) => { if (Z.host.real) { e.preventDefault(); e.returnValue = ''; } });
  $('#dock-status').addEventListener('click', () => showOverlay('qs'));
  $('#dock-clock').addEventListener('click', () => showOverlay('notifs'));
  $('#dock-power').innerHTML = Z.icon('power', 20);
  $('#dock-power').addEventListener('click', () => showPower());

  /* ============================================================ edge bumps */
  const bumps = {
    'bump-top': { label: Z.icon('pulse', 16) + Z.icon('wifi', 16) + '<span>Control center</span>', open: () => showOverlay('qs') },
    'bump-corner': { label: Z.icon('apps', 22), open: () => showOverlay('launcher') },
    'bump-chat': { label: Z.icon('chat', 22), open: () => Z.chat.open() },
  };
  const bumpTimers = {};
  function showBump(id) { clearTimeout(bumpTimers[id]); $('#' + id).classList.add('show'); }
  function hideBump(id, now) { clearTimeout(bumpTimers[id]); bumpTimers[id] = setTimeout(() => $('#' + id).classList.remove('show'), now ? 0 : 450); }
  function hideBumps() { Object.keys(bumps).forEach((id) => hideBump(id, true)); }
  Object.keys(bumps).forEach((id) => {
    const b = $('#' + id);
    b.querySelector('.bump-in').innerHTML = bumps[id].label;
    const hot = document.querySelector('.hot[data-bump="' + id + '"]');
    hot.addEventListener('pointerenter', () => showBump(id));
    hot.addEventListener('pointerleave', () => hideBump(id));
    b.addEventListener('pointerenter', () => showBump(id));
    b.addEventListener('pointerleave', () => hideBump(id));
    b.addEventListener('click', () => { hideBump(id, true); bumps[id].open(); });
  });

  /* ============================================================ native windows (real OS) */
  async function pollWindows() {
    if (!Z.host.real) return;
    try {
      const r = await Z.host.windows();
      nativeWins.length = 0; (r.windows || []).forEach((w) => nativeWins.push(w));
      renderDock();
      renderNativeBars();
    } catch (e) { /* host restarting */ }
  }
  // Faster while app windows with a Zurbax title bar are open, so the bar keeps up
  // when an app moves or resizes itself.
  async function windowLoop() {
    for (;;) {
      await pollWindows();
      await new Promise((res) => setTimeout(res, nbars.size ? 400 : 1200));
    }
  }

  /* ---------------- Zurbax title bars on app windows (Firefox, terminal, Qt apps, games...)
     sway can't draw buttons, so the shell draws the bar in the page right above each
     native window (which floats on top of the page) and moves the window with it.
     Apps that draw their own title bar (GTK 4, frameless X11 apps) get none. */
  const NB_H = 36;
  const nbLayer = Z.el('div', { id: 'native-bars' });
  document.body.appendChild(nbLayer);
  const nbars = new Map();   // window id -> bar
  const nmax = new Map();    // window id -> geometry before maximize
  const wantsBar = (nw) => !nw.csd && !nw.hidden && nw.visible !== false && nw.floating && !nw.fullscreen && nw.rect;
  function nbArea() {
    const d = $('#dock'), left = S.get('dockAutohide') || !d ? 0 : Math.round(d.getBoundingClientRect().right);
    return { x: left, y: NB_H, w: window.innerWidth - left, h: window.innerHeight - NB_H };
  }
  function nbGeom(id, g) { return Z.host.win('geom', id, g).catch(() => {}); }
  function nbToggleMax(nw) {
    const r = nw.rect;
    if (nmax.has(nw.id)) { const g = nmax.get(nw.id); nmax.delete(nw.id); nbGeom(nw.id, g); }
    else { nmax.set(nw.id, { x: r.x, y: r.y, w: r.width, h: r.height }); nbGeom(nw.id, nbArea()); }
    setTimeout(pollWindows, 120);
  }
  function makeBar(nw) {
    const bar = { id: nw.id, dragging: false };
    const btn = (icon, label, fn) => Z.el('button', { class: 'win-btn ' + icon, 'aria-label': label, title: label, html: Z.icon(icon, 18),
      onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); fn(); } });
    bar.icon = Z.el('span', { class: 'nb-icon' });
    bar.title = Z.el('div', { class: 'win-title' });
    bar.maxBtn = btn('maximize', 'Maximize', () => { const w = nativeWins.find((x) => x.id === bar.id); if (w) nbToggleMax(w); });
    bar.el = Z.el('header', { class: 'nbar win-head' }, [bar.icon, bar.title, Z.el('div', { class: 'win-tools' }),
      Z.el('div', { class: 'win-btns' }, [
        btn('minimize', 'Minimize', () => Z.host.win('minimize', bar.id).then(pollWindows).catch(() => {})),
        bar.maxBtn,
        btn('close', 'Close', () => Z.host.win('close', bar.id).then(() => setTimeout(pollWindows, 300)).catch(() => {})),
      ])]);
    bar.el.addEventListener('dblclick', (e) => { if (e.target.closest('button')) return; const w = nativeWins.find((x) => x.id === bar.id); if (w) nbToggleMax(w); });
    // drag: move the bar at once, the window follows (one request at a time)
    bar.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const w = nativeWins.find((x) => x.id === bar.id);
      if (!w) return;
      Z.host.win('focus', bar.id).catch(() => {});
      let r = { x: w.rect.x, y: w.rect.y, w: w.rect.width, h: w.rect.height };
      const sx = e.clientX, sy = e.clientY;
      let moved = false, busy = false, next = null;
      const send = (g) => {
        if (busy) { next = g; return; }
        busy = true;
        nbGeom(bar.id, g).then(() => { busy = false; if (next) { const n = next; next = null; send(n); } });
      };
      bar.el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!moved && nmax.has(bar.id)) {
          // dragging a maximized window: back to its old size, under the pointer
          const old = nmax.get(bar.id); nmax.delete(bar.id);
          const fx = (sx - r.x) / r.w;
          r = { x: Math.round(sx - old.w * fx), y: r.y, w: old.w, h: old.h };
          send({ x: r.x, y: r.y, w: r.w, h: r.h });
        }
        moved = true; bar.dragging = true;
        const g = { x: Math.round(r.x + dx), y: Math.max(NB_H, Math.round(r.y + dy)) };
        nbPlace(bar, g.x, g.y, r.w);
        send(g);
      };
      const up = () => {
        bar.el.removeEventListener('pointermove', move);
        bar.el.removeEventListener('pointerup', up);
        bar.el.removeEventListener('pointercancel', up);
        setTimeout(() => { bar.dragging = false; pollWindows(); }, 250);
      };
      bar.el.addEventListener('pointermove', move);
      bar.el.addEventListener('pointerup', up);
      bar.el.addEventListener('pointercancel', up);
    });
    nbLayer.appendChild(bar.el);
    nbars.set(nw.id, bar);
    return bar;
  }
  function nbPlace(bar, x, y, w) {
    bar.el.style.transform = `translate(${x}px, ${y - NB_H}px)`;
    bar.el.style.width = w + 'px';
  }
  function renderNativeBars() {
    const seen = new Set();
    nativeWins.forEach((nw) => {
      if (!wantsBar(nw)) return;
      seen.add(nw.id);
      const bar = nbars.get(nw.id) || makeBar(nw);
      const r = nw.rect;
      if (!bar.checked) {
        // a new window placed at the very top (or taller than the screen): make room for its bar
        bar.checked = true;
        const a = nbArea();
        if (r.y < NB_H) nbGeom(nw.id, { x: r.x, y: NB_H, w: r.width, h: Math.min(r.height, a.h) });
      }
      if (!bar.dragging) nbPlace(bar, r.x, Math.max(r.y, NB_H), r.width);
      // a window titled just "foot" reads better as "Terminal"
      const owner = Object.values(Z.apps).find((a) => a.native && matchNative(a, nw));
      const appName = (owner && owner.name) || nw.name || nw.app_id;
      const title = nw.title && nw.title !== nw.app_id ? nw.title : appName;
      if (bar.title.textContent !== title) bar.title.textContent = title;
      const sig = (owner ? owner.id : nw.icon || '') + '|' + appName;
      if (bar.icon.dataset.sig !== sig) {
        bar.icon.dataset.sig = sig;
        bar.icon.replaceChildren(Z.appIcon(owner && (owner.img || owner.icon !== 'window') ? owner : { name: appName, img: nw.icon || null, icon: 'window', hue: 200 }, 22));
      }
      bar.el.classList.toggle('active', !!nw.focused);
      const isMax = nmax.has(nw.id);
      if (bar.isMax !== isMax) {
        bar.isMax = isMax;
        bar.maxBtn.innerHTML = Z.icon(isMax ? 'restore' : 'maximize', 18);
        bar.maxBtn.title = isMax ? 'Restore' : 'Maximize';
      }
    });
    nbars.forEach((bar, id) => {
      if (seen.has(id)) return;
      bar.el.remove(); nbars.delete(id);
      if (!nativeWins.some((w) => w.id === id)) nmax.delete(id);   // closed (not just minimized)
    });
  }
  // Long-poll hostd for commands coming from global keyboard shortcuts.
  async function hostEvents() {
    let after = 0;
    for (;;) {
      try {
        const r = await Z.host.events(after);
        for (const ev of r.events || []) {
          after = Math.max(after, ev.seq);
          if (ev.type === 'apps') { await loadNativeApps(); renderDock(); continue; }
          if (ev.type === 'notify') { Z.notify({ title: ev.title || 'Notification', body: ev.body || '', icon: 'bell' }); continue; }
          if (ev.type === 'drives') {
            Z.emit('drives:change', ev);
            if (ev.added) Z.notify({ title: ev.added.name + ' is ready', body: 'Click to open it in Files', icon: 'storage', appId: 'files', onclick: () => Z.wm.open('files', { path: ev.added.mount }) });
            if (ev.failed) Z.notify({ title: 'Couldn’t open ' + ev.failed.name, body: ev.failed.error || '', icon: 'storage', appId: 'files' });
            continue;
          }
          if (ev.type !== 'shell') continue;
          if (ev.cmd === 'lock') lock();
          else if (body.classList.contains('locked')) continue;
          else if (ev.cmd === 'launcher' || ev.cmd === 'qs' || ev.cmd === 'notifs' || ev.cmd === 'game') showOverlay(ev.cmd);
          else if (ev.cmd === 'power') showPower();
          else if (ev.cmd === 'files' || ev.cmd === 'settings') Z.wm.open(ev.cmd);
        }
      } catch (e) { await new Promise((res) => setTimeout(res, 2000)); }
    }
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
      try {
        const i = await Z.host.sysinfo(); needPass = !!i.lockNeedsPassword;
        if (!i.live && Z.apps.installer) { delete Z.apps.installer; Z.appOrder = Z.appOrder.filter((x) => x !== 'installer'); }
      } catch (e) { /* */ }
      await loadNativeApps();
      windowLoop();
      hostEvents();
      setInterval(pollBattery, 60000);
    }
    renderDock(); renderDesktopIcons(); saveNotifs(); renderWs();
    const firstRun = !S.get('welcomed');
    // First start: no lock screen, the setup screen takes over after the boot animation.
    if (S.get('lockOnStart') && !firstRun) body.classList.add('locked'), body.classList.toggle('need-pass', needPass);
    if (firstRun) body.classList.add('in-setup');
    // Put the setup screen in place under the boot animation, so the desktop
    // never shows for a moment between the two.
    if (firstRun && Z.setup) Z.setup.start();
    (Z.bootAnimation ? Z.bootAnimation().catch(() => {}) : Promise.resolve()).then(() => {
      body.classList.remove('booting');
    });
  }
  boot();
})();

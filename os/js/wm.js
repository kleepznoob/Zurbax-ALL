/* Zurbax OS shell - window manager.
 * Smoothness rules: windows move with transform only (no layout per frame),
 * pointer moves are coalesced with requestAnimationFrame, open/close/minimise
 * animate an inner surface (scale + opacity), maximise uses FLIP.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const layer = document.getElementById('windows');
  const snapEl = document.getElementById('snap-preview');
  const wins = [];
  let zTop = 10;
  let seq = 0;
  const GAP = 10;      // Hyprland-style outer gap
  const BAR = 58;      // attached left bar
  let ws = 1;          // current workspace
  const MIN_W = 300, MIN_H = 200;

  function area() {
    const W = window.innerWidth, H = window.innerHeight;
    const left = (Z.settings.get('dockAutohide') ? 0 : BAR) + GAP;
    return { x: left, y: GAP, w: W - left - GAP, h: H - GAP * 2 };
  }

  function dockTarget(appId) {
    const b = document.querySelector('#dock [data-app="' + appId + '"]') || document.getElementById('dock-launcher');
    if (!b) return { x: window.innerWidth / 2, y: window.innerHeight - 30 };
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function place(win) {
    win.el.style.transform = `translate3d(${win.x}px, ${win.y}px, 0)`;
    win.el.style.width = win.w + 'px';
    win.el.style.height = win.h + 'px';
  }

  function cascade(w, h) {
    const a = area();
    const n = wins.filter((x) => !x.minimized && x.ws === ws).length % 6;
    const x = Math.round(a.x + (a.w - w) / 2 + (n - 2.5) * 28);
    const y = Math.round(a.y + Math.max(0, (a.h - h) / 2 - 20) + (n - 2.5) * 22);
    return { x: Z.clamp(x, a.x, a.x + a.w - w), y: Z.clamp(y, a.y, Math.max(a.y, a.y + a.h - h)) };
  }

  function animate(el, frames, ms, easing) {
    const d = Z.dur(ms);
    if (!el.animate || d <= 0) return Promise.resolve();
    const a = el.animate(frames, { duration: d, easing: easing || 'cubic-bezier(.2,0,0,1)', fill: 'both' });
    return a.finished.then(() => a.cancel()).catch(() => {});
  }

  function updateFs() {
    const a = Z.wm.active;
    document.body.classList.toggle('win-fullscreen', !!(a && a.fullscreen && !a.minimized && !a.closing));
  }

  function focus(win) {
    if (!win) return;
    if (win.ws !== ws) setWorkspace(win.ws);
    wins.forEach((w) => w.el.classList.toggle('active', w === win));
    zTop += 2;
    win.el.style.zIndex = zTop;
    win.lastFocus = Date.now();
    Z.wm.active = win;
    updateFs();
    // On Zurbax OS native windows float above the shell page: move any that
    // cover this window out of the way so it really comes to the front.
    if (Z.host.real && Z.host.yieldTo && !win.minimized) {
      const r = win.el.getBoundingClientRect();
      Z.host.yieldTo({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    Z.emit('wm:change');
  }

  function topVisible() {
    return wins.filter((w) => !w.minimized && w.ws === ws).sort((a, b) => b.lastFocus - a.lastFocus)[0] || null;
  }

  function open(appId, args) {
    const app = Z.apps[appId];
    if (!app) { Z.notify({ title: 'App not found', body: appId }); return null; }
    if (app.panel) { app.panel(args); return null; } // lives in a shell panel, not a window
    if (app.native && Z.host.real) { // native program on the real OS
      Z.host.launch(app.nativeId || appId, args).catch((e) => Z.notify({ title: 'Could not open ' + app.name, body: e.message, icon: 'info' }));
      return null;
    }
    if (app.single) {
      const ex = wins.find((w) => w.app.id === appId);
      if (ex) {
        if (ex.minimized) restore(ex); else focus(ex);
        if (app.onArgs && args) app.onArgs(ex, args);
        return ex;
      }
    }
    const a = area();
    const w = Math.min(app.w || 720, a.w), h = Math.min(app.h || 500, a.h);
    const pos = cascade(w, h);
    const win = { id: ++seq, ws, app, x: pos.x, y: pos.y, w, h, minimized: false, maximized: false, snapped: null, lastFocus: 0, closers: [] };

    const titleEl = Z.el('div', { class: 'win-title', text: app.name });
    const btn = (icon, label, fn) => Z.el('button', { class: 'win-btn ' + icon, 'aria-label': label, title: label, html: Z.icon(icon, 18), onclick: (e) => { e.stopPropagation(); fn(); } });
    const maxBtn = btn('maximize', 'Maximize', () => toggleMax(win));
    const header = Z.el('header', { class: 'win-head' }, [
      Z.appIcon(app, 22), titleEl, Z.el('div', { class: 'win-tools' }),
      Z.el('div', { class: 'win-btns' }, [btn('minimize', 'Minimize', () => minimize(win)), maxBtn, btn('close', 'Close', () => close(win))]),
    ]);
    const body = Z.el('div', { class: 'win-body' });
    const surface = Z.el('div', { class: 'win-surface' }, [header, body]);
    const el = Z.el('section', { class: 'win', role: 'dialog', 'aria-label': app.name, 'data-app': app.id }, [surface]);
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach((d) => el.appendChild(Z.el('div', { class: 'rz rz-' + d, 'data-dir': d })));

    Object.assign(win, {
      el, surface, header, body, titleEl, maxBtn,
      tools: header.querySelector('.win-tools'),
      setTitle(t) { titleEl.textContent = t; el.setAttribute('aria-label', t); },
      onClose(fn) { win.closers.push(fn); },
      close: () => close(win), focus: () => focus(win),
    });

    place(win);
    layer.appendChild(el);
    wins.push(win);
    focus(win);
    wireDrag(win);
    wireResize(win);
    el.addEventListener('pointerdown', () => { if (Z.wm.active !== win) focus(win); }, true);
    header.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) toggleMax(win); });

    try { app.launch(win, args || {}); } catch (e) {
      console.error(e);
      body.innerHTML = '<div class="empty">This app hit a problem: ' + Z.esc(e.message) + '</div>';
    }
    // Open animation: grow out of the dock icon.
    const t = dockTarget(app.id);
    surface.style.transformOrigin = `${t.x - win.x}px ${t.y - win.y}px`;
    animate(surface, [{ transform: 'scale(.82)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 420, 'cubic-bezier(.05,.9,.1,1.05)');
    Z.emit('wm:open', win);
    Z.emit('wm:change');
    return win;
  }

  function close(win) {
    if (win.closing) return;
    for (const fn of win.closers) { try { if (fn() === false) return; } catch (e) { console.error(e); } }
    win.closing = true;
    updateFs();
    animate(win.surface, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.94)', opacity: 0 }], 180, 'cubic-bezier(.3,0,.8,.15)').then(() => {
      win.el.remove();
      const i = wins.indexOf(win); if (i >= 0) wins.splice(i, 1);
      if (Z.wm.active === win) { Z.wm.active = null; focus(topVisible()); }
      Z.emit('wm:close', win);
      Z.emit('wm:change');
    });
  }

  function minimize(win) {
    if (win.minimized) return;
    win.minimized = true;
    updateFs();
    const t = dockTarget(win.app.id);
    win.surface.style.transformOrigin = `${t.x - win.x}px ${t.y - win.y}px`;
    animate(win.surface, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.15)', opacity: 0 }], 260, 'cubic-bezier(.3,0,.8,.15)').then(() => {
      if (win.minimized) win.el.classList.add('minimized');
    });
    if (Z.wm.active === win) { Z.wm.active = null; focus(topVisible()); }
    Z.emit('wm:change');
  }

  function restore(win) {
    if (!win.minimized) return focus(win);
    win.minimized = false;
    win.el.classList.remove('minimized');
    const t = dockTarget(win.app.id);
    win.surface.style.transformOrigin = `${t.x - win.x}px ${t.y - win.y}px`;
    focus(win);
    animate(win.surface, [{ transform: 'scale(.15)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 340, 'cubic-bezier(.05,.7,.1,1)');
  }

  // FLIP: jump to the new geometry, then animate from the old one.
  function morph(win, g) {
    const old = { x: win.x, y: win.y, w: win.w, h: win.h };
    Object.assign(win, g);
    place(win);
    const sx = old.w / win.w, sy = old.h / win.h;
    win.surface.style.transformOrigin = '0 0';
    animate(win.surface, [
      { transform: `translate(${old.x - win.x}px, ${old.y - win.y}px) scale(${sx}, ${sy})` },
      { transform: 'none' },
    ], 320, 'cubic-bezier(.2,0,0,1)');
  }

  function setMaxIcon(win) {
    win.el.classList.toggle('maximized', win.maximized);
    win.maxBtn.innerHTML = Z.icon(win.maximized ? 'restore' : 'maximize', 18);
    win.maxBtn.title = win.maximized ? 'Restore' : 'Maximize';
  }

  function toggleMax(win) {
    if (win.maximized || win.snapped) {
      const g = win.saved || { x: win.x + 40, y: win.y + 40, w: Math.max(MIN_W, win.w * 0.7), h: Math.max(MIN_H, win.h * 0.7) };
      win.maximized = false; win.snapped = null;
      morph(win, g);
    } else {
      win.saved = { x: win.x, y: win.y, w: win.w, h: win.h };
      win.maximized = true;
      morph(win, area());
    }
    setMaxIcon(win);
    Z.emit('wm:change');
  }

  // F11: the whole screen, over the taskbar, no title bar. F11 again (or opening
  // something else in front) brings it back.
  function toggleFullscreen(win) {
    if (win.fullscreen) {
      win.fullscreen = false;
      win.el.classList.remove('fullscreen');
      morph(win, win.fsSaved || area());
    } else {
      win.fsSaved = { x: win.x, y: win.y, w: win.w, h: win.h };
      win.fullscreen = true;
      win.el.classList.add('fullscreen');
      morph(win, { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight });
      focus(win);
    }
    updateFs();
    Z.emit('wm:change');
  }

  function snapGeom(kind) {
    const a = area();
    if (kind === 'max') return a;
    const half = Math.round(a.w / 2);
    if (kind === 'left') return { x: a.x, y: a.y, w: half - 4, h: a.h };
    if (kind === 'right') return { x: a.x + half + 4, y: a.y, w: a.w - half - 4, h: a.h };
    return null;
  }

  function showSnap(kind) {
    const g = snapGeom(kind);
    if (!g) { snapEl.classList.remove('show'); return; }
    snapEl.style.zIndex = zTop - 1; // just below the window being dragged
    snapEl.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
    snapEl.style.width = g.w + 'px'; snapEl.style.height = g.h + 'px';
    snapEl.classList.add('show');
  }

  function wireDrag(win) {
    let sx, sy, ox, oy, raf = 0, nx, ny, snap = null, moved = false;
    const onMove = (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!moved) {
        moved = true;
        win.el.classList.add('dragging');
        if (win.maximized || win.snapped) {
          // Pull a maximised window out under the cursor, keeping proportion.
          const g = win.saved || { w: win.w * 0.7, h: win.h * 0.7 };
          const ratio = (sx - win.x) / win.w;
          win.maximized = false; win.snapped = null; setMaxIcon(win);
          win.w = g.w; win.h = g.h;
          ox = sx - g.w * ratio; oy = win.y;
          place(win);
        }
      }
      nx = ox + dx; ny = Math.max(GAP - 4, oy + dy);
      const W = window.innerWidth;
      snap = e.clientY <= 6 ? 'max' : e.clientX <= 4 ? 'left' : e.clientX >= W - 5 ? 'right' : null;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0; win.x = nx; win.y = ny; place(win); showSnap(snap);
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (raf) { cancelAnimationFrame(raf); raf = 0; if (moved) { win.x = nx; win.y = ny; place(win); } }
      win.el.classList.remove('dragging');
      snapEl.classList.remove('show');
      if (moved && snap) {
        win.saved = { x: win.x, y: win.y, w: win.w, h: win.h };
        if (snap === 'max') win.maximized = true; else win.snapped = snap;
        morph(win, snapGeom(snap));
        setMaxIcon(win);
      } else if (moved) {
        // keep at least 80px of title bar reachable
        const W = window.innerWidth, H = window.innerHeight;
        const cx = Z.clamp(win.x, 80 - win.w, W - 80), cy = Z.clamp(win.y, GAP - 4, H - 60);
        if (cx !== win.x || cy !== win.y) morph(win, { x: cx, y: cy });
      }
      snap = null;
    };
    win.header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input, select, a')) return;
      e.preventDefault();
      sx = e.clientX; sy = e.clientY; ox = win.x; oy = win.y; moved = false;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  function wireResize(win) {
    win.el.querySelectorAll('.rz').forEach((h) => {
      h.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const d = h.dataset.dir;
        const s = { x: e.clientX, y: e.clientY, gx: win.x, gy: win.y, gw: win.w, gh: win.h };
        let raf = 0, last = e;
        win.maximized = false; win.snapped = null; setMaxIcon(win);
        win.el.classList.add('resizing');
        const apply = () => {
          raf = 0;
          const dx = last.clientX - s.x, dy = last.clientY - s.y;
          let { gx: x, gy: y, gw: w, gh: hh } = s;
          if (d.includes('e')) w = Math.max(MIN_W, s.gw + dx);
          if (d.includes('s')) hh = Math.max(MIN_H, s.gh + dy);
          if (d.includes('w')) { w = Math.max(MIN_W, s.gw - dx); x = s.gx + s.gw - w; }
          if (d.includes('n')) { hh = Math.max(MIN_H, s.gh - dy); y = Math.max(GAP - 4, s.gy + s.gh - hh); hh = s.gy + s.gh - y; }
          Object.assign(win, { x, y, w, h: hh }); place(win);
        };
        const mv = (ev) => { last = ev; if (!raf) raf = requestAnimationFrame(apply); };
        const up = () => {
          window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
          if (raf) { cancelAnimationFrame(raf); apply(); }
          win.el.classList.remove('resizing');
          win.pw = win.w; win.ph = win.h;   // the size the user chose
          Z.emit('wm:resize', win);
        };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      });
    });
  }

  // Keep maximised / snapped windows fitted when the screen changes size.
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      wins.forEach((w) => {
        if (w.maximized) Object.assign(w, area());
        else if (w.snapped) Object.assign(w, snapGeom(w.snapped));
        else {
          // Shrink to fit a smaller screen, but remember the chosen size so the
          // window grows back when the screen does (console switch, new monitor).
          const a = area();
          if (w.pw == null) { w.pw = w.w; w.ph = w.h; }
          w.w = Math.min(w.pw, a.w); w.h = Math.min(w.ph, a.h);
          w.x = Z.clamp(w.x, a.x, a.x + a.w - w.w); w.y = Z.clamp(w.y, a.y, a.y + a.h - Math.min(w.h, a.h));
        }
        place(w);
      });
    }, 120);
  });

  // Workspaces: windows of the old workspace slide out, the new ones slide in.
  function setWorkspace(n) {
    if (n === ws || n < 1 || n > 9) return;
    const dir = n > ws ? 1 : -1;
    wins.forEach((w) => {
      if (w.minimized) return;
      if (w.ws === ws) {
        animate(w.surface, [{ transform: 'none', opacity: 1 }, { transform: `translateY(${-dir * 60}px) scale(.96)`, opacity: 0 }], 260, 'cubic-bezier(.3,0,.8,.15)')
          .then(() => { if (w.ws !== ws) w.el.classList.add('ws-off'); });
      } else if (w.ws === n) {
        w.el.classList.remove('ws-off');
        animate(w.surface, [{ transform: `translateY(${dir * 60}px) scale(.96)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 380, 'cubic-bezier(.05,.9,.1,1.05)');
      }
    });
    ws = n;
    Z.wm.active = null;
    const t = topVisible(); if (t) focus(t); else { wins.forEach((w) => w.el.classList.remove('active')); Z.emit('wm:change'); }
    Z.emit('wm:ws', ws);
  }
  function moveToWorkspace(win, n) {
    if (!win || n === win.ws) return;
    win.ws = n;
    if (n !== ws) {
      animate(win.surface, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.9)', opacity: 0 }], 220).then(() => win.el.classList.add('ws-off'));
      Z.wm.active = null; focus(topVisible());
    }
    Z.emit('wm:ws', ws); Z.emit('wm:change');
  }

  Z.wm = {
    setWorkspace, moveToWorkspace, get workspace() { return ws; },
    open, close, minimize, restore, focus, toggleMax, toggleFullscreen, active: null,
    list: () => wins.slice(),
    byApp: (id) => wins.filter((w) => w.app.id === id),
    minimizeAll() { wins.filter((w) => w.ws === ws).forEach((w) => minimize(w)); },
    cycle() {
      const vis = wins.filter((w) => w.ws === ws).sort((a, b) => b.lastFocus - a.lastFocus);
      if (vis.length < 2) return;
      const next = vis[1]; if (next.minimized) restore(next); else focus(next);
    },
    area,
  };
})();

/* Zurbax OS shell - core: namespace, storage, settings, theme, icons, helpers. */
(function () {
  'use strict';

  const Z = (window.Z = {
    version: '1.0 "Chill"',
    apps: {},          // registered apps by id
    appOrder: [],
  });

  /* ---------------------------------------------------------------- events */
  const listeners = {};
  Z.on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return () => Z.off(ev, fn); };
  Z.off = (ev, fn) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); };
  Z.emit = (ev, data) => { (listeners[ev] || []).slice().forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); };

  /* --------------------------------------------------------------- storage */
  // Wrapped: localStorage can throw (private mode, blocked storage).
  Z.store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('zurbax.' + key); return v == null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('zurbax.' + key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    remove(key) { try { localStorage.removeItem('zurbax.' + key); } catch (e) { /* ignore */ } },
    keys() {
      const out = [];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('zurbax.')) out.push(k.slice(7)); } }
      catch (e) { /* ignore */ }
      return out;
    },
  };

  /* -------------------------------------------------------------- settings */
  const DEFAULTS = {
    dark: 'dark',          // 'auto' | 'light' | 'dark' (Zurbax starts dark)
    wallpaper: 0,
    seedFromWallpaper: false,
    seedHue: 48,          // Zurbax yellow
    accentChroma: 1,       // 0.6 muted .. 1.3 vivid
    animSpeed: 1,          // 0 = off, .5 fast, 1 normal, 1.5 relaxed
    liveWallpaper: true,
    nightLight: false,
    brightness: 100,
    volume: 60,
    muted: false,
    dnd: false,
    wifi: true,
    bluetooth: false,
    airplane: false,
    clock24: false,
    showSeconds: false,
    largeText: false,
    highContrast: false,
    themedIcons: true,
    pinned: ['files', 'firefox', 'terminal', 'chat', 'settings', 'store'],
    desktopIcons: true,
    userName: 'Zurbax User',
    welcomed: false,
    lockOnStart: true,
    dockAutohide: false,
    autoLock: 0,           // minutes, 0 = never
    privateNotifs: false,
  };
  let settings = Object.assign({}, DEFAULTS, Z.store.get('settings', {}));
  Z.settings = {
    get: (k) => settings[k],
    all: () => Object.assign({}, settings),
    defaults: () => Object.assign({}, DEFAULTS),
    set(k, v) {
      if (settings[k] === v) return;
      settings[k] = v;
      Z.store.set('settings', settings);
      Z.emit('setting', { key: k, value: v });
      Z.emit('setting:' + k, v);
    },
    replace(obj) {
      settings = Object.assign({}, DEFAULTS, obj || {});
      Z.store.set('settings', settings);
      Object.keys(settings).forEach((k) => Z.emit('setting:' + k, settings[k]));
      Z.emit('setting', {});
    },
  };

  /* ----------------------------------------------------------- wallpapers */
  // Original generated wallpapers: soft colour fields, no images needed.
  Z.wallpapers = [
    { name: 'Golden Road', hue: 45, img: 'wallpapers/golden-road.jpg', thumb: 'wallpapers/golden-road-thumb.jpg', bg: ['#1b1d12', '#3a3420'], blobs: ['#c9a24a', '#6f7d3a', '#2f3a22'] },
    { name: 'Dusk Bloom', hue: 265, bg: ['#1d1a3a', '#3b2a6b'], blobs: ['#7c5cff', '#ff7ab6', '#4fc3f7'] },
    { name: 'Ocean Calm', hue: 200, bg: ['#06263a', '#0d4a6b'], blobs: ['#29b6f6', '#26a69a', '#7986cb'] },
    { name: 'Matcha', hue: 140, bg: ['#0f2a1d', '#1e4d33'], blobs: ['#66bb6a', '#c5e1a5', '#26a69a'] },
    { name: 'Peach Sky', hue: 25, bg: ['#ffd8c2', '#ffb59b'], blobs: ['#ff8a65', '#ffcc80', '#f48fb1'], light: true },
    { name: 'Lavender Fog', hue: 285, bg: ['#ece4ff', '#d9ccff'], blobs: ['#b39ddb', '#90caf9', '#f8bbd0'], light: true },
    { name: 'Midnight', hue: 230, bg: ['#05070d', '#111827'], blobs: ['#3949ab', '#00838f', '#5e35b1'] },
    { name: 'Sunset Sand', hue: 40, bg: ['#3a1f10', '#6b3a1a'], blobs: ['#ffb74d', '#e57373', '#ffd54f'] },
    { name: 'Mint Paper', hue: 165, bg: ['#e0f7f1', '#c8eee3'], blobs: ['#80cbc4', '#a5d6a7', '#81d4fa'], light: true },
  ];

  /* ------------------------------------------------------------ theming */
  const hsl = (h, s, l) => `hsl(${((h % 360) + 360) % 360} ${Math.max(0, Math.min(100, s))}% ${Math.max(0, Math.min(100, l))}%)`;

  Z.isDark = function () {
    const d = settings.dark;
    if (d === 'dark') return true;
    if (d === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  };

  // The wallpaper in use: one of the built-in ones, or the user's own picture.
  Z.currentWallpaper = function () {
    if (settings.wallpaper === 'custom') {
      const c = Z.store.get('customWallpaper', null);
      if (c && c.img) return { name: 'Your picture', img: c.img, thumb: c.img, hue: c.hue || 45, bg: ['#111', '#222'], blobs: ['#333', '#333', '#333'] };
    }
    return Z.wallpapers[settings.wallpaper] || Z.wallpapers[0];
  };
  Z.seedHue = function () {
    if (settings.seedFromWallpaper) return Z.currentWallpaper().hue;
    return settings.seedHue;
  };

  // Tonal palette derived from one seed hue (Material-You-like dynamic colour).
  Z.applyTheme = function () {
    const h = Z.seedHue();
    const c = settings.accentChroma;
    const dark = Z.isDark();
    const hc = settings.highContrast;
    const t = dark ? {
      primary: hsl(h, 75 * c, 80), onPrimary: hsl(h, 60 * c, 18),
      primaryContainer: hsl(h, 45 * c, 30), onPrimaryContainer: hsl(h, 85 * c, 92),
      secondary: hsl(h + 10, 25 * c, 78), secondaryContainer: hsl(h + 10, 18 * c, 26), onSecondaryContainer: hsl(h + 10, 30 * c, 90),
      tertiary: hsl(h + 60, 45 * c, 80), tertiaryContainer: hsl(h + 60, 30 * c, 28), onTertiaryContainer: hsl(h + 60, 50 * c, 92),
      surface: hsl(h, 12, 7), surfaceDim: hsl(h, 12, 6), surfaceBright: hsl(h, 10, 22),
      sc0: hsl(h, 12, 5), sc1: hsl(h, 11, 10), sc2: hsl(h, 10, 12.5), sc3: hsl(h, 10, 16), sc4: hsl(h, 10, 20),
      onSurface: hsl(h, 15, hc ? 98 : 91), onSurfaceVariant: hsl(h, 10, hc ? 88 : 76),
      outline: hsl(h, 8, hc ? 70 : 56), outlineVariant: hsl(h, 8, 28),
      error: '#ffb4ab', onError: '#690005', scrim: 'rgba(0,0,0,.5)', shadow: 'rgba(0,0,0,.45)',
    } : {
      primary: hsl(h, 55 * c, 40), onPrimary: '#ffffff',
      primaryContainer: hsl(h, 85 * c, 90), onPrimaryContainer: hsl(h, 60 * c, 14),
      secondary: hsl(h + 10, 18 * c, 40), secondaryContainer: hsl(h + 10, 35 * c, 89), onSecondaryContainer: hsl(h + 10, 30 * c, 14),
      tertiary: hsl(h + 60, 35 * c, 38), tertiaryContainer: hsl(h + 60, 60 * c, 90), onTertiaryContainer: hsl(h + 60, 40 * c, 14),
      surface: hsl(h, 30, 98), surfaceDim: hsl(h, 14, 87), surfaceBright: hsl(h, 30, 98),
      sc0: '#ffffff', sc1: hsl(h, 30, 96), sc2: hsl(h, 22, 94), sc3: hsl(h, 18, 91.5), sc4: hsl(h, 16, 89),
      onSurface: hsl(h, 12, hc ? 4 : 11), onSurfaceVariant: hsl(h, 8, hc ? 18 : 30),
      outline: hsl(h, 6, hc ? 30 : 48), outlineVariant: hsl(h, 10, 80),
      error: '#ba1a1a', onError: '#ffffff', scrim: 'rgba(0,0,0,.32)', shadow: 'rgba(20,20,40,.18)',
    };
    // Yellow/amber seeds need their own tones: pure HSL yellow is either washed
    // out (dark theme) or unreadable as text on white (light theme).
    const hn = ((h % 360) + 360) % 360;
    if (hn >= 35 && hn <= 70) {
      Object.assign(t, dark ? {
        primary: hsl(h, 98 * c, 62), onPrimary: hsl(h - 10, 90, 10),
        primaryContainer: hsl(h - 4, 70 * c, 22), onPrimaryContainer: hsl(h, 100, 86),
        secondary: hsl(h, 30, 76), secondaryContainer: hsl(h - 6, 22, 22), onSecondaryContainer: hsl(h, 60, 88),
        tertiary: hsl(h - 22, 90 * c, 68), tertiaryContainer: hsl(h - 22, 45, 24), onTertiaryContainer: hsl(h - 22, 90, 88),
      } : {
        primary: hsl(h - 6, 90 * c, 34), onPrimary: '#ffffff',
        primaryContainer: hsl(h, 100, 72), onPrimaryContainer: hsl(h - 10, 80, 12),
        secondaryContainer: hsl(h, 70, 88), onSecondaryContainer: hsl(h - 10, 50, 14),
        tertiary: hsl(h - 22, 80 * c, 40), tertiaryContainer: hsl(h - 22, 95, 86), onTertiaryContainer: hsl(h - 22, 70, 14),
      });
    }
    const r = document.documentElement.style;
    Object.keys(t).forEach((k) => r.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), t[k]));
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.classList.toggle('large-text', !!settings.largeText);
    document.documentElement.classList.toggle('themed-icons', !!settings.themedIcons);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = dark ? 'dark' : 'light';
    Z.emit('theme');
  };

  Z.applyMotion = function () {
    const s = settings.animSpeed;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const k = reduce ? 0 : s;
    document.documentElement.style.setProperty('--speed', String(k));
    document.documentElement.classList.toggle('no-motion', k === 0);
  };
  // Duration helper for JS-driven animations (respects the speed setting).
  Z.dur = (ms) => {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--speed'));
    return isNaN(v) ? ms : ms * v;
  };

  /* --------------------------------------------------------------- icons */
  // A small original icon set (24x24 viewBox, rounded strokes/fills).
  const P = {
    search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    apps: '<g fill="currentColor"><circle cx="6" cy="6" r="2.2"/><circle cx="12" cy="6" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="6" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="18" cy="12" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/></g>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    minimize: '<path d="M6 12.5h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    maximize: '<rect x="6" y="6" width="12" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>',
    restore: '<rect x="5" y="8.5" width="10.5" height="10.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 5.5h7a3 3 0 013 3v7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    wifi: '<path d="M2.5 9a14 14 0 0119 0M5.5 12.3a9.5 9.5 0 0113 0M8.6 15.5a5 5 0 016.8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/>',
    chat: '<path d="M5 4.5h14a2 2 0 012 2v9a2 2 0 01-2 2h-7l-4.6 3.6c-.5.4-1.4.1-1.4-.6v-3H5a2 2 0 01-2-2v-9a2 2 0 012-2z" fill="currentColor"/><g fill="var(--zi-cut, #000)" opacity=".35"><circle cx="8.5" cy="11" r="1.3"/><circle cx="12" cy="11" r="1.3"/><circle cx="15.5" cy="11" r="1.3"/></g>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    hash: '<path d="M9.5 4l-2 16M16.5 4l-2 16M4.5 9h16M3.5 15h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    send: '<path d="M4 4.8l16.2 6.6c.5.2.5.9 0 1.1L4 19.2c-.5.2-1-.3-.8-.8L6 12 3.2 5.6c-.2-.5.3-1 .8-.8z" fill="currentColor"/><path d="M6 12h6" stroke="var(--sc0, #000)" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>',
    smile: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.3" fill="currentColor"/><circle cx="15" cy="10" r="1.3" fill="currentColor"/><path d="M8.3 14.2a4.4 4.4 0 007.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    people: '<circle cx="9" cy="8.5" r="3.5" fill="currentColor"/><path d="M2.5 19c.4-3.6 3.1-5.6 6.5-5.6s6.1 2 6.5 5.6z" fill="currentColor"/><circle cx="16.8" cy="9.3" r="2.8" fill="currentColor" opacity=".6"/><path d="M15.4 13.6c3.3-.6 5.8 1.2 6.1 4.6h-4.3c-.2-1.8-.8-3.4-1.8-4.6z" fill="currentColor" opacity=".6"/>',
    pin: '<path d="M14.5 3.5l6 6-2.3.8-3.6 3.6.4 4-1.6 1.6-3.7-3.7L5 20.5l-1-1 4.7-4.7L5 11.1l1.6-1.6 4 .4 3.6-3.6z" fill="currentColor"/>',
    reply: '<path d="M10 6L4 11.5 10 17v-3.5c4.5 0 7.5 1.3 10 4.5-.8-5-3.8-8.6-10-9.3z" fill="currentColor"/>',
    bold: '<path d="M7 4.5h6a3.8 3.8 0 012.4 6.8A4 4 0 0113.8 19.5H7z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M7 11.6h6.5" stroke="currentColor" stroke-width="2.4"/>',
    italic: '<path d="M10 4.5h8M6 19.5h8M15 4.5l-6 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    at: '<circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.6 12v1.4a2.6 2.6 0 005.2 0V12a8.8 8.8 0 10-3.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    inbox: '<path d="M3.5 13l2.6-7.2A2 2 0 018 4.5h8a2 2 0 011.9 1.3l2.6 7.2v5a2 2 0 01-2 2h-13a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3.8 13h4.4l1.3 2.5h5l1.3-2.5h4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    star: '<path d="M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.5l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z" fill="currentColor"/>',
    archive: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2" fill="currentColor"/><path d="M5 10.5h14v7.5a2 2 0 01-2 2H7a2 2 0 01-2-2z" fill="currentColor" opacity=".55"/><path d="M10 13.5h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    key: '<circle cx="8" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12h8.5M17.5 12v3M20.5 12v2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    wifiOff: '<path d="M2.5 9a14 14 0 0119 0M8.6 15.5a5 5 0 016.8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".35"/><path d="M4 4l16 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bluetooth: '<path d="M7 7.5l10 9L12 21V3l5 4.5-10 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" fill="currentColor"/>',
    sun: '<circle cx="12" cy="12" r="4.2" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g>',
    dnd: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 12h9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    plane: '<path d="M21 15.5v-2l-8-5V3.8a1.5 1.5 0 00-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z" fill="currentColor"/>',
    night: '<path d="M12 3a9 9 0 109 9 7 7 0 01-9-9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M17 3.5l.6 1.4 1.4.6-1.4.6L17 7.5l-.6-1.4L15 5.5l1.4-.6z" fill="currentColor"/>',
    volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    brightness: '<circle cx="12" cy="12" r="3.6" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3.5v1.5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M6 18l1-1M17 7l1-1"/></g>',
    battery: '<rect x="3" y="7" width="16" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="5.5" y="9.5" width="9" height="5" rx="1.2" fill="currentColor"/><path d="M21 10.5v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    power: '<path d="M12 3v8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 6.3a7.5 7.5 0 1010 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    restart: '<path d="M19 12a7 7 0 11-2.1-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M17.5 3.5v4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="3" fill="currentColor"/><path d="M8 10.5V8a4 4 0 018 0v2.5" fill="none" stroke="currentColor" stroke-width="2"/>',
    logout: '<path d="M14 4.5H7a2 2 0 00-2 2v11a2 2 0 002 2h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M11 12h9M17 8.5l3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    settings: '<path d="M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.3 3h3.4l.5 2.3 1.8 1 2.2-.8 1.7 2.9-1.7 1.6v2l1.7 1.6-1.7 2.9-2.2-.8-1.8 1-.5 2.3h-3.4l-.5-2.3-1.8-1-2.2.8-1.7-2.9L5.8 13v-2L4.1 9.4l1.7-2.9 2.2.8 1.8-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 015.5 5h4l2 2.2h7A2.5 2.5 0 0121 9.7v7.8a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17.5z" fill="currentColor"/>',
    file: '<path d="M6.5 3h7l5 5v11.5A1.5 1.5 0 0117 21H6.5A1.5 1.5 0 015 19.5v-15A1.5 1.5 0 016.5 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.5 3v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    terminal: '<rect x="3" y="4.5" width="18" height="15" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15H17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    globe: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.8 5.4 3.8 8.5s-1.2 5.9-3.8 8.5c-2.6-2.6-3.8-5.4-3.8-8.5S9.4 6.1 12 3.5z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    window: '<rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9h18" stroke="currentColor" stroke-width="2"/><circle cx="6.3" cy="6.8" r=".9" fill="currentColor"/><circle cx="9" cy="6.8" r=".9" fill="currentColor"/>',
    bridge: '<path d="M3 17c3-6 15-6 18 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6.5 13v6M12 11.2V19M17.5 13v6M2.5 19h19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="9" y="3" width="6" height="5" rx="1" fill="currentColor"/>',
    note: '<rect x="4.5" y="3" width="15" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    calc: '<rect x="4.5" y="3" width="15" height="18" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="7.5" y="6" width="9" height="3.5" rx="1" fill="currentColor"/><g fill="currentColor"><circle cx="9" cy="13" r="1.1"/><circle cx="12" cy="13" r="1.1"/><circle cx="15" cy="13" r="1.1"/><circle cx="9" cy="17" r="1.1"/><circle cx="12" cy="17" r="1.1"/><circle cx="15" cy="17" r="1.1"/></g>',
    clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0112 7.3 4.5 4.5 0 0119.5 10c0 5.4-7.5 10-7.5 10z" fill="currentColor"/>',
    sparkle: '<path d="M12 2.5l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z" fill="currentColor"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="currentColor"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 1.5h-15z" fill="currentColor"/><path d="M10 20.5a2 2 0 004 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    palette: '<path d="M12 3a9 9 0 100 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.7 0-1 .8-1.6 1.8-1.6H17a4 4 0 004-4C21 6.6 17 3 12 3z" fill="none" stroke="currentColor" stroke-width="2"/><g fill="currentColor"><circle cx="7.5" cy="11" r="1.4"/><circle cx="10" cy="7.3" r="1.4"/><circle cx="14.5" cy="7.3" r="1.4"/></g>',
    display: '<rect x="3" y="4" width="18" height="12.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 20h6M12 16.5V20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    motion: '<path d="M3 12c3-6 6-6 9 0s6 6 9 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.3" fill="currentColor"/>',
    storage: '<rect x="4" y="4" width="16" height="7" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="13" width="16" height="7" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="7.5" r="1.2" fill="currentColor"/><circle cx="8" cy="16.5" r="1.2" fill="currentColor"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.8 12l2.3 2.3 4.2-4.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    access: '<circle cx="12" cy="4.8" r="2" fill="currentColor"/><path d="M4.5 8.5L12 10l7.5-1.5M12 10v4.5l-3 6M12 14.5l3 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    user: '<circle cx="12" cy="8.5" r="4" fill="currentColor"/><path d="M4.5 20.5a7.5 7.5 0 0115 0z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    forward: '<path d="M9.5 5.5L16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    down: '<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    up: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    refresh: '<path d="M19 12a7 7 0 11-2.1-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M17.5 3.5v4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    home: '<path d="M4 10.5L12 4l8 6.5V19a1.5 1.5 0 01-1.5 1.5H15V15h-6v5.5H5.5A1.5 1.5 0 014 19z" fill="currentColor"/>',
    trash: '<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="M5 18l5-5 3 3 2.5-2.5L20 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    broom: '<path d="M14.5 3.5l-4 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 10.5h8l2.5 10h-13z" fill="currentColor"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></g>',
    memory: '<rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 10v4M11 10v4M15 10v4M6 17v2.5M10 17v2.5M14 17v2.5M18 17v2.5"/></g>',
    network: '<rect x="9" y="3" width="6" height="5" rx="1.2" fill="currentColor"/><rect x="3" y="16" width="6" height="5" rx="1.2" fill="currentColor"/><rect x="15" y="16" width="6" height="5" rx="1.2" fill="currentColor"/><path d="M12 8v4M6 16v-4h12v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" fill="none" stroke="currentColor" stroke-width="2"/>',
    more: '<g fill="currentColor"><circle cx="12" cy="5.5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="18.5" r="1.9"/></g>',
    music: '<path d="M9 17.5V5.5l11-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6.5" cy="17.5" r="2.8" fill="currentColor"/><circle cx="17.5" cy="15.5" r="2.8" fill="currentColor"/>',
    weather: '<circle cx="9" cy="9" r="3.6" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 2.5v1.5M2.5 9H4M4.4 4.4l1.1 1.1M13.6 4.4l-1.1 1.1"/></g><path d="M8 20h9.5a3.5 3.5 0 000-7 5 5 0 00-9.6 1.2A2.9 2.9 0 008 20z" fill="currentColor"/>',
    cloud: '<path d="M7 19h10.5a4 4 0 000-8 5.5 5.5 0 00-10.7 1.4A3.3 3.3 0 007 19z" fill="currentColor"/>',
    rain: '<path d="M7 15h10.5a4 4 0 000-8 5.5 5.5 0 00-10.7 1.4A3.3 3.3 0 007 15z" fill="currentColor"/><path d="M8 18l-1 2.5M12 18l-1 2.5M16 18l-1 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    snow: '<path d="M7 14h10.5a4 4 0 000-8 5.5 5.5 0 00-10.7 1.4A3.3 3.3 0 007 14z" fill="currentColor"/><g fill="currentColor"><circle cx="8" cy="18" r="1.3"/><circle cx="12" cy="20" r="1.3"/><circle cx="16" cy="18" r="1.3"/></g>',
    storm: '<path d="M7 14h10.5a4 4 0 000-8 5.5 5.5 0 00-10.7 1.4A3.3 3.3 0 007 14z" fill="currentColor"/><path d="M12.5 14.5l-2.5 4h3l-2 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="7" y="13" width="3.5" height="3.5" rx="1" fill="currentColor"/>',
    brush: '<path d="M14.5 4.5l5 5-8.5 8.5-5-5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M6 13l5 5c-1.5 2.5-5 3-7.5 2.5C3 18 3.5 14.5 6 13z" fill="currentColor"/>',
    store: '<path d="M4.5 8h15l-1.2 11a2 2 0 01-2 1.8H7.7a2 2 0 01-2-1.8z" fill="currentColor"/><path d="M8.5 8V7a3.5 3.5 0 017 0v1" fill="none" stroke="currentColor" stroke-width="2"/>',
    game: '<path d="M7 7.5h10a4.5 4.5 0 014.4 5.5l-1 4.4a2.6 2.6 0 01-4.4 1.2l-2-2.1h-4l-2 2.1a2.6 2.6 0 01-4.4-1.2l-1-4.4A4.5 4.5 0 017 7.5z" fill="currentColor"/><path d="M8 10.5v3M6.5 12h3" stroke="var(--on-primary-container, #000)" stroke-width="1.6" stroke-linecap="round"/><circle cx="15.5" cy="11" r="1" fill="var(--on-primary-container, #000)"/><circle cx="17" cy="13" r="1" fill="var(--on-primary-container, #000)"/>',
    skipNext: '<path d="M6 5.5v13l9-6.5z" fill="currentColor"/><rect x="16" y="5.5" width="2.5" height="13" rx="1" fill="currentColor"/>',
    skipPrev: '<path d="M18 5.5v13l-9-6.5z" fill="currentColor"/><rect x="5.5" y="5.5" width="2.5" height="13" rx="1" fill="currentColor"/>',
    shuffle: '<path d="M4 7h3.5l9 10H20M4 17h3.5l2.5-2.8M13.8 9.8L16.5 7H20M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    repeat: '<path d="M5 11V9a3 3 0 013-3h11M16 3l3 3-3 3M19 13v2a3 3 0 01-3 3H5M8 21l-3-3 3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    undo: '<path d="M9 7L4.5 11.5 9 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 11.5h9a5.5 5.5 0 010 11h-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    zoom: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5M8 11h6M11 8v6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    windowsApp: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.6" fill="currentColor"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.6" fill="currentColor"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.6" fill="currentColor"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.6" fill="currentColor" opacity=".55"/>',
  };
  Z.icon = function (name, size) {
    const s = size || 24;
    return `<svg class="zi" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${P[name] || P.window}</svg>`;
  };
  Z.hasIcon = (n) => !!P[n];
  // The Zurbax logo: ring (follows the text colour, so it works on light and dark)
  // with the yellow-orange Z and its star cut-out.
  const LOGO_Z = 'M371 309 L371 591 L809 591 L810 596 L359 1119 L359 1332 L1261 1332 L1261 1050 L831 1049 L831 1044 L910 949 L963 787 L820 683 L997 682 L1052 514 L1106 680 L1131 682 L1246 543 L1246 309 Z';
  Z.logoSVG = function (size, opts) {
    const o = opts || {};
    const ring = o.ring || 'currentColor';
    return `<svg class="zlogo" viewBox="0 0 1640 1640" width="${size}" height="${size}" aria-hidden="true">` +
      (o.fill ? `<circle cx="820" cy="820" r="800" fill="${o.fill}"/>` : '') +
      (o.noRing ? '' : `<circle cx="820" cy="820" r="759" fill="none" stroke="${ring}" stroke-width="100"/>`) +
      `<path d="${LOGO_Z}" fill="${o.z || '#FDBC5C'}"/></svg>`;
  };

  /* ------------------------------------------------------------- helpers */
  Z.el = function (tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    if (children) (Array.isArray(children) ? children : [children]).forEach((c) => {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  };
  Z.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  Z.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  Z.fmtBytes = function (n) {
    if (!isFinite(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + u[i];
  };
  Z.fmtTime = function (d, withSeconds) {
    const h24 = Z.settings.get('clock24');
    let h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0');
    const sec = withSeconds ? ':' + String(d.getSeconds()).padStart(2, '0') : '';
    if (h24) return String(h).padStart(2, '0') + ':' + m + sec;
    const ap = h >= 12 ? ' PM' : ' AM'; h = h % 12 || 12;
    return h + ':' + m + sec + ap;
  };
  Z.fmtDate = (d, opts) => d.toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });

  // App registry. def: { id, name, icon, color, launch(win, args), single, w, h, keywords }
  Z.registerApp = function (def) {
    Z.apps[def.id] = def;
    if (!Z.appOrder.includes(def.id)) Z.appOrder.push(def.id);
  };

  // Themed circular app icon (Pixel-style), colour from app hue.
  Z.appIcon = function (app, size) {
    const s = size || 48;
    const hue = app.hue != null ? app.hue : 220;
    const span = Z.el('span', { class: 'app-icon', style: { width: s + 'px', height: s + 'px', '--ah': hue } });
    if (app.img) {
      span.appendChild(Z.el('img', { src: app.img, alt: '', draggable: 'false',
        onerror: () => { span.innerHTML = Z.icon(app.icon || 'window', Math.round(s * 0.5)); } }));
    }
    else span.innerHTML = Z.icon(app.icon || 'window', Math.round(s * 0.5));
    return span;
  };

  // Open a web link: a real Firefox window on Zurbax OS, a new tab in the preview.
  Z.openUrl = function (u) {
    if (!/^https?:\/\//i.test(String(u))) return;
    if (Z.host && Z.host.real) Z.host.launch('firefox', [String(u)]).catch(() => {});
    else window.open(String(u), '_blank', 'noopener,noreferrer');
  };

  /* -------------------------------------------------------------- toasts */
  Z.notify = function (opts) {
    if (typeof opts === 'string') opts = { title: opts };
    const n = Object.assign({ id: Date.now() + Math.random(), time: new Date(), icon: 'bell', app: 'System' }, opts);
    Z.emit('notify', n);
    return n;
  };

  // Re-theme when the OS colour scheme flips (for "auto").
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => { if (settings.dark === 'auto') Z.applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn);
  }
})();

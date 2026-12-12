/* zurbax.com: 3D dot ocean, live widgets, particle logo, cursor, tilt, reveals. */
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0 };
  addEventListener('pointermove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.nx = e.clientX / innerWidth - 0.5; mouse.ny = e.clientY / innerHeight - 0.5;
  }, { passive: true });
  let scrollY = scrollY0();
  function scrollY0() { return window.scrollY || 0; }
  addEventListener('scroll', () => { scrollY = scrollY0(); }, { passive: true });

  /* --------------------------------------------- the 3D dot ocean (background) */
  const cv = $('#dots'), cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const ripples = [];
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  size(); addEventListener('resize', size);
  addEventListener('pointerdown', (e) => { ripples.push({ t: performance.now(), x: e.clientX / innerWidth }); if (ripples.length > 5) ripples.shift(); });
  const COLS = innerWidth < 700 ? 60 : 96, ROWS = 52, SPREAD = 2.2;
  let yaw = 0;
  function ocean(now) {
    const t = now / 1000;
    cx.clearRect(0, 0, W, H);
    const fade = Math.max(0.28, 1 - scrollY / (H * 1.2));
    yaw += (mouse.nx * 0.35 - yaw) * 0.04;
    const camH = 1.25 + mouse.ny * 0.25, horizon = H * 0.46, f = H * 0.9;
    for (let j = ROWS - 1; j >= 0; j--) {          // far rows first
      const z = 0.9 + j * 0.2;
      for (let i = 0; i < COLS; i++) {
        const x = (i / (COLS - 1) - 0.5) * SPREAD * 5;   // a fixed grid on the water: rows converge toward the horizon
        const xr = x * Math.cos(yaw) - z * Math.sin(yaw) * 0.25;
        let y = Math.sin(x * 1.3 + t * 1.2) * 0.18 + Math.cos(z * 1.1 - t * 1.6) * 0.2 + Math.sin((x + z) * 0.7 + t * 0.6) * 0.12;
        let red = 0;
        for (const r of ripples) {                  // click: a ring rolls out over the water
          const age = (now - r.t) / 1000, cxr = (r.x - 0.5) * SPREAD * 3;
          const d = Math.hypot(x - cxr, z - 2.4) - age * 4.2;
          if (Math.abs(d) < 0.5) { const k = (1 - Math.abs(d) / 0.5) * Math.max(0, 1 - age / 2.2); y += k * 0.45; red = Math.max(red, k); }
        }
        const sx = W / 2 + (xr / z) * f, sy = horizon + ((camH - y) / z) * f * 0.55;
        if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
        const near = 1 - j / ROWS, lift = (y + 0.5);
        const a = (0.08 + near * 0.55) * Math.min(1, lift) * fade;
        const rad = 0.5 + near * 2.1 + Math.max(0, y) * 1.2;
        cx.fillStyle = red > 0.2 ? `rgba(229,48,42,${Math.min(1, a + red)})` : `rgba(255,255,255,${a})`;
        cx.beginPath(); cx.arc(sx, sy, rad, 0, 6.283); cx.fill();
      }
    }
    while (ripples.length && now - ripples[0].t > 2500) ripples.shift();
  }

  /* --------------------------------------------------- hero: title + widgets */
  const title = $('.matrix');
  if (title) {
    const txt = title.dataset.text || title.textContent; title.textContent = '';
    [...txt].forEach((c, i) => { const s = document.createElement('span'); s.className = 'ch' + (i === 0 ? ' red' : ''); s.textContent = c; s.style.animationDelay = (0.25 + i * 0.09) + 's'; title.appendChild(s); });
  }
  const widgets = $$('.w');
  let focusLeft = 25 * 60;
  const focusEl = $('#focus');
  setInterval(() => { focusLeft = focusLeft > 0 ? focusLeft - 1 : 25 * 60; if (focusEl) focusEl.textContent = String(Math.floor(focusLeft / 60)).padStart(2, '0') + ':' + String(focusLeft % 60).padStart(2, '0'); }, 1000);
  const hh = $('#hh'), mh = $('#mh'), sh = $('#sh');
  function hands() {
    const d = new Date(), s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    if (hh) { hh.style.transform = `rotate(${h * 30}deg)`; mh.style.transform = `rotate(${m * 6}deg)`; sh.style.transform = `rotate(${s * 6}deg)`; }
  }

  /* ------------------------------------------------------------- dot clock */
  const clock = $('#dclock'), day = $('#dday');
  function tick() {
    const d = new Date(), h = String(d.getHours()).padStart(2, '0'), m = String(d.getMinutes()).padStart(2, '0');
    clock.innerHTML = h + '<span class="c">:</span><span class="m">' + m + '</span>';
    day.textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  tick(); setInterval(tick, 5000);

  /* ------------------------------------------------------------- cursor */
  const cur = $('.cur'), ring = $('.cur-ring');
  const rp = { x: mouse.x, y: mouse.y };
  if (fine && !reduce) {
    document.body.classList.add('has-cursor');
    document.addEventListener('pointerover', (e) => { document.body.classList.toggle('hovering', !!e.target.closest('a, button, .pill, .card')); });
    document.addEventListener('pointerleave', () => document.body.classList.remove('has-cursor'));
    document.addEventListener('pointerenter', () => document.body.classList.add('has-cursor'));
  }

  /* ------------------------------------------------- dot glyphs on the cards */
  const GLYPHS = {
    controller: ['0000000', '0111110', '1101011', '1000001', '1101101', '0110110', '0000000'],
    chip: ['0101010', '1111111', '0100010', '1102011', '0100010', '1111111', '0101010'],
    bolt: ['0000110', '0001100', '0011000', '0111110', '0001100', '0011000', '0110000'],
    shield: ['0111110', '1100011', '1102011', '1102011', '0100010', '0011100', '0001000'],
  };
  $$('.glyph').forEach((g) => {
    (GLYPHS[g.dataset.glyph] || GLYPHS.bolt).join('').split('').forEach((c) => {
      const i = document.createElement('i'); if (c === '1') i.className = 'on'; else if (c === '2') i.className = 'r'; g.appendChild(i);
    });
  });

  /* ------------------------------------------- cards: 3D tilt + red spotlight */
  $$('.card').forEach((c) => {
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', px * 100 + '%'); c.style.setProperty('--my', py * 100 + '%');
      if (!reduce) c.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 10}deg) rotateY(${(px - 0.5) * 12}deg) translateY(-4px)`;
    });
    c.addEventListener('pointerleave', () => { c.style.transform = ''; });
  });

  /* ------------------------------------------------------ app chips (marquee) */
  const APPS = [
    ['Steam', 1], ['Heroic Games Launcher', 1], ['Sober', 0], ['Prism Launcher', 0], ['Lutris', 0], ['Bottles', 0], ['ProtonUp-Qt', 0], ['RetroArch', 0], ['Dolphin', 0], ['PCSX2', 0], ['DuckStation', 0], ['PPSSPP', 0], ['RPCS3', 0], ['Cemu', 0], ['SuperTuxKart', 0], ['0 A.D.', 0],
    ['Discord', 0], ['Telegram', 0], ['Thunderbird', 0], ['qBittorrent', 0], ['LibreOffice', 0], ['ONLYOFFICE', 0], ['VLC', 0], ['OBS Studio', 0], ['GIMP', 0], ['Krita', 0], ['Inkscape', 0], ['darktable', 0], ['Kdenlive', 0], ['Shotcut', 0],
    ['HandBrake', 0], ['Blender', 0], ['Audacity', 0], ['Ardour', 0], ['MuseScore', 0], ['VSCodium', 0], ['GitHub Desktop', 0], ['Meld', 0], ['Godot', 0], ['IntelliJ IDEA', 0], ['PyCharm', 0], ['Android Studio', 0], ['FreeCAD', 0], ['KiCad', 0], ['Xonotic', 0], ['Luanti', 0],
  ];
  const chips = $('#chips');
  if (chips) {
    const per = Math.ceil(APPS.length / 3);
    for (let r = 0; r < 3; r++) {
      const row = document.createElement('div'); row.className = 'row';
      const part = APPS.slice(r * per, (r + 1) * per);
      [...part, ...part].forEach(([n, on]) => { const s = document.createElement('span'); s.textContent = n; if (on) s.className = 'on'; row.appendChild(s); });
      chips.appendChild(row);
    }
  }

  /* --------------------------------------------- the logo, built out of dots */
  const lc = $('#logoDots');
  const parts = [];
  let logoOn = false, logoRect = null;
  if (lc) {
    const Z = 'M371 309 L371 591 L809 591 L810 596 L359 1119 L359 1332 L1261 1332 L1261 1050 L831 1049 L831 1044 L910 949 L963 787 L820 683 L997 682 L1052 514 L1106 680 L1131 682 L1246 543 L1246 309 Z';
    const N = 120, off = document.createElement('canvas'); off.width = off.height = N;
    const o = off.getContext('2d'), k = N / 1640;
    o.scale(k, k);
    o.lineWidth = 100; o.strokeStyle = '#fff'; o.beginPath(); o.arc(820, 820, 759, 0, 6.283); o.stroke();
    o.fillStyle = '#f00'; o.fill(new Path2D(Z));
    const px = o.getImageData(0, 0, N, N).data, step = 3;
    for (let y = 0; y < N; y += step) for (let x = 0; x < N; x += step) {
      const p = (y * N + x) * 4;
      if (px[p + 3] > 128) parts.push({ tx: x / N, ty: y / N, red: px[p] > 200 && px[p + 1] < 80, x: Math.random(), y: Math.random() * 1.6 - 0.3, vx: 0, vy: 0 });
    }
  }
  function logoFrame() {
    if (!lc || !logoRect) return;
    const w = lc.clientWidth, h = lc.clientHeight, dpr2 = Math.min(devicePixelRatio || 1, 2);
    if (lc.width !== Math.round(w * dpr2)) { lc.width = Math.round(w * dpr2); lc.height = Math.round(h * dpr2); }
    const c = lc.getContext('2d'); c.setTransform(dpr2, 0, 0, dpr2, 0, 0); c.clearRect(0, 0, w, h);
    const r = lc.getBoundingClientRect(), mx = (mouse.x - r.left) / w, my = (mouse.y - r.top) / h;
    const size = Math.min(w, h) * 0.012 + 1;
    for (const p of parts) {
      const tx = logoOn ? p.tx : p.x, ty = logoOn ? p.ty : p.y;
      let ax = (tx - p.x) * 0.06, ay = (ty - p.y) * 0.06;
      const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
      if (d2 < 0.012) { const f = (0.012 - d2) * 2.2; ax += dx * f * 12; ay += dy * f * 12; }
      p.vx = (p.vx + ax) * 0.82; p.vy = (p.vy + ay) * 0.82; p.x += p.vx; p.y += p.vy;
      c.fillStyle = p.red ? '#e5302a' : '#f2f2f2';
      c.beginPath(); c.arc(p.x * w, p.y * h, size, 0, 6.283); c.fill();
    }
  }

  /* ---------------------------------------------- scroll-driven 3D screenshot */
  const shot = $('#shot3d');
  function shotFrame() {
    if (!shot) return;
    const r = shot.getBoundingClientRect(), p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.9)));
    shot.style.setProperty('--rx', (28 * (1 - p)).toFixed(2) + 'deg');
    shot.style.setProperty('--sc', (0.9 + 0.1 * p).toFixed(3));
    shot.style.setProperty('--sx', (-60 + p * 160).toFixed(1) + '%');
  }

  /* ------------------------------------------- giant footer word follows mouse */
  const giant = $('#giant');
  if (giant) giant.addEventListener('pointermove', (e) => {
    const r = giant.getBoundingClientRect();
    giant.style.setProperty('--gx', (e.clientX - r.left) + 'px'); giant.style.setProperty('--gy', (e.clientY - r.top) + 'px');
  });

  /* -------------------------------------------------- one loop for everything */
  function loop(now) {
    ocean(now);
    hands();
    // widgets drift with the mouse (deeper ones move more)
    widgets.forEach((w) => { const d = +w.dataset.depth || 1; w.style.transform = `translate(${mouse.nx * d * -28}px, ${mouse.ny * d * -22 - scrollY * d * 0.12}px)`; });
    if (cur && document.body.classList.contains('has-cursor')) {
      rp.x += (mouse.x - rp.x) * 0.18; rp.y += (mouse.y - rp.y) * 0.18;
      cur.style.transform = `translate(${mouse.x}px, ${mouse.y}px)`; ring.style.transform = `translate(${rp.x}px, ${rp.y}px)`;
    }
    shotFrame();
    if (logoRect) logoFrame();
    if (!document.hidden) requestAnimationFrame(loop);
  }
  if (reduce) { ocean(0); hands(); setInterval(hands, 1000); }
  else { requestAnimationFrame(loop); document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(loop); }); }

  /* ------------------------------------------------------- scroll reveals */
  function countUp(el) {
    const end = +el.dataset.count, start = +el.textContent || 0, t0 = performance.now(), dur = 1200;
    (function f(now) { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(start + (end - start) * e); if (p < 1) requestAnimationFrame(f); })(t0);
  }
  const GL = '01#%*+=·:ZXRB';
  function scramble(el) {
    const final = el.textContent, len = final.length, t0 = performance.now(), dur = 700;
    el.classList.add('scrambling');
    (function f(now) {
      const p = Math.min(1, (now - t0) / dur), n = Math.floor(p * len);
      el.textContent = final.slice(0, n) + [...final.slice(n)].map((ch) => (ch === ' ' ? ' ' : GL[(Math.random() * GL.length) | 0])).join('');
      if (p < 1) requestAnimationFrame(f); else { el.textContent = final; el.classList.remove('scrambling'); }
    })(t0);
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      el.classList.add('on');
      if (el.classList.contains('reveal-dots')) setTimeout(() => el.classList.add('done'), 1700);
      if (el.tagName === 'H2' && !reduce) scramble(el);
      $$('[data-count]', el).forEach(countUp);
      io.unobserve(el);
    });
  }, { threshold: 0.18 });
  $$('.reveal, .reveal-dots').forEach((el) => {
    if (reduce) { el.classList.add('on', 'done'); $$('[data-count]', el).forEach((n) => { n.textContent = n.dataset.count; }); }
    else io.observe(el);
  });
  if (lc) new IntersectionObserver((en) => {
    en.forEach((e) => {
      logoRect = e.isIntersecting ? true : null;
      if (!e.isIntersecting) return;
      if (reduce) { logoOn = true; parts.forEach((p) => { p.x = p.tx; p.y = p.ty; }); logoFrame(); }
      else setTimeout(() => { logoOn = true; }, 250);
    });
  }, { threshold: 0.25 }).observe(lc);
})();

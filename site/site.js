/* zurbax.com: dot-wave field, dot-matrix title, dot clock, reveals, glyphs. */
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------- the dot-wave background */
  const cv = document.getElementById('dots');
  const cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, gap = 22, cols = 0, rows = 0;
  const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999 };
  const ripples = [];
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    gap = W < 700 ? 18 : 22;
    cv.width = W * dpr; cv.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(W / gap) + 1; rows = Math.ceil(H / gap) + 1;
  }
  size();
  addEventListener('resize', size);
  addEventListener('pointermove', (e) => { mouse.tx = e.clientX; mouse.ty = e.clientY; }, { passive: true });
  addEventListener('pointerdown', (e) => { ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (ripples.length > 6) ripples.shift(); });

  let scrollY = 0;
  addEventListener('scroll', () => { scrollY = window.scrollY; }, { passive: true });

  function frame(now) {
    const t = now / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.12; mouse.y += (mouse.ty - mouse.y) * 0.12;
    cx.clearRect(0, 0, W, H);
    // the wave fades a little as you scroll down, so text stays easy to read
    const fade = Math.max(0.35, 1 - scrollY / (H * 1.4));
    const off = (scrollY * 0.15) % gap;
    for (let j = 0; j < rows; j++) {
      const y = j * gap - off;
      for (let i = 0; i < cols; i++) {
        const x = i * gap;
        // two travelling waves across the field
        let w = Math.sin(x * 0.012 + t * 1.1) * Math.cos(y * 0.016 - t * 0.8) * 0.5 + 0.5;
        w = w * w;
        // brighter dots near the cursor
        const dx = x - mouse.x, dy = y - mouse.y, d = Math.sqrt(dx * dx + dy * dy);
        const near = Math.max(0, 1 - d / 190);
        // click ripples
        let rp = 0;
        for (const r of ripples) {
          const age = (now - r.t) / 1000, rr = age * 520;
          const rd = Math.abs(Math.hypot(x - r.x, y - r.y) - rr);
          if (rd < 40) rp = Math.max(rp, (1 - rd / 40) * Math.max(0, 1 - age / 1.6));
        }
        const v = Math.min(1, w * 0.55 + near * 0.9 + rp);
        if (v < 0.06) continue;
        const rad = 0.6 + v * 1.9;
        const red = rp > 0.35 || (near > 0.8);
        cx.fillStyle = red ? `rgba(229,48,42,${(0.25 + v * 0.75) * fade})` : `rgba(255,255,255,${(0.05 + v * 0.42) * fade})`;
        cx.beginPath(); cx.arc(x, y, rad, 0, 6.283); cx.fill();
      }
    }
    while (ripples.length && now - ripples[0].t > 1800) ripples.shift();
    if (!document.hidden) requestAnimationFrame(frame);
  }
  if (reduce) {
    frame(0);
  } else {
    requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(frame); });
  }

  /* --------------------------------------------------- the dot-matrix title */
  const title = document.querySelector('.matrix');
  if (title) {
    const txt = title.dataset.text || title.textContent;
    title.textContent = '';
    [...txt].forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'ch' + (i === 0 ? ' red' : '');
      s.textContent = c;
      s.style.animationDelay = (0.25 + i * 0.09) + 's';
      title.appendChild(s);
    });
  }

  /* ------------------------------------------------------------- dot clock */
  const clock = document.getElementById('dclock'), day = document.getElementById('dday');
  function tick() {
    const d = new Date(), h = String(d.getHours()).padStart(2, '0'), m = String(d.getMinutes()).padStart(2, '0');
    clock.innerHTML = h + '<span class="c">:</span><span class="m">' + m + '</span>';
    day.textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  tick(); setInterval(tick, 5000);

  /* ------------------------------------------------ dot glyphs on the cards */
  const GLYPHS = {
    controller: ['0000000', '0111110', '1101011', '1000001', '1101101', '0110110', '0000000'],
    chip: ['0101010', '1111111', '0100010', '1102011', '0100010', '1111111', '0101010'],
    bolt: ['0000110', '0001100', '0011000', '0111110', '0001100', '0011000', '0110000'],
    shield: ['0111110', '1100011', '1102011', '1102011', '0100010', '0011100', '0001000'],
  };
  document.querySelectorAll('.glyph').forEach((g) => {
    const rows = GLYPHS[g.dataset.glyph] || GLYPHS.bolt;
    rows.join('').split('').forEach((c) => {
      const i = document.createElement('i');
      if (c === '1') i.className = 'on'; else if (c === '2') i.className = 'r';
      g.appendChild(i);
    });
  });

  /* -------------------------------------------------- app chips (marquee) */
  const APPS = [
    ['Steam', 1], ['Heroic Games Launcher', 1], ['Sober', 0], ['Prism Launcher', 0], ['Lutris', 0], ['Bottles', 0], ['ProtonUp-Qt', 0], ['RetroArch', 0], ['Dolphin', 0], ['PCSX2', 0], ['DuckStation', 0], ['PPSSPP', 0], ['RPCS3', 0], ['Cemu', 0], ['SuperTuxKart', 0], ['0 A.D.', 0],
    ['Discord', 0], ['Telegram', 0], ['Thunderbird', 0], ['qBittorrent', 0], ['LibreOffice', 0], ['ONLYOFFICE', 0], ['VLC', 0], ['OBS Studio', 0], ['GIMP', 0], ['Krita', 0], ['Inkscape', 0], ['darktable', 0], ['Kdenlive', 0], ['Shotcut', 0],
    ['HandBrake', 0], ['Blender', 0], ['Audacity', 0], ['Ardour', 0], ['MuseScore', 0], ['VSCodium', 0], ['GitHub Desktop', 0], ['Meld', 0], ['Godot', 0], ['IntelliJ IDEA', 0], ['PyCharm', 0], ['Android Studio', 0], ['FreeCAD', 0], ['KiCad', 0], ['Xonotic', 0], ['Luanti', 0],
  ];
  const chips = document.getElementById('chips');
  if (chips) {
    const per = Math.ceil(APPS.length / 3);
    for (let r = 0; r < 3; r++) {
      const row = document.createElement('div'); row.className = 'row';
      const part = APPS.slice(r * per, (r + 1) * per);
      [...part, ...part].forEach(([n, on]) => { const s = document.createElement('span'); s.textContent = n; if (on) s.className = 'on'; row.appendChild(s); });
      chips.appendChild(row);
    }
  }

  /* ------------------------------------------------------ scroll reveals */
  function countUp(el) {
    const end = +el.dataset.count, start = +el.textContent || 0, t0 = performance.now(), dur = 1200;
    (function f(now) {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(start + (end - start) * e);
      if (p < 1) requestAnimationFrame(f);
    })(t0);
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      el.classList.add('on');
      if (el.classList.contains('reveal-dots')) setTimeout(() => el.classList.add('done'), 1700);
      el.querySelectorAll('[data-count]').forEach(countUp);
      io.unobserve(el);
    });
  }, { threshold: 0.18 });
  document.querySelectorAll('.reveal, .reveal-dots').forEach((el) => {
    if (reduce) { el.classList.add('on', 'done'); el.querySelectorAll('[data-count]').forEach((n) => { n.textContent = n.dataset.count; }); }
    else io.observe(el);
  });
})();

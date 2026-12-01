/* Zurbax OS - Sketch: smooth pressure-aware drawing. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  Z.registerApp({
    id: 'sketch', name: 'Sketch', icon: 'brush', hue: 330, w: 900, h: 620, keywords: 'draw paint art canvas',
    launch(win) {
      const COLORS = ['#1b1b1f', '#ffffff', '#FDBC5C', '#ff6b4a', '#f06292', '#9575cd', '#4fc3f7', '#4db6ac', '#81c784', '#8d6e63'];
      let color = COLORS[2], size = 8, tool = 'pen';
      const cv = el('canvas', { class: 'sk-canvas' });
      const wrap = el('div', { class: 'sk-wrap' }, [cv]);
      const sizeIn = el('input', { type: 'range', class: 'zr', min: 1, max: 60, value: size, 'aria-label': 'Brush size', style: { width: '120px' } });
      const tools = el('div', { class: 'seg' });
      [['pen', 'Pen'], ['marker', 'Marker'], ['eraser', 'Eraser']].forEach(([t, l]) => tools.appendChild(el('button', { class: t === tool ? 'on' : '', text: l, onclick: (e) => { tool = t; tools.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } })));
      const sw = el('div', { class: 'sk-sw' });
      COLORS.forEach((c) => sw.appendChild(el('button', { class: 'sk-c' + (c === color ? ' on' : ''), style: { background: c }, 'aria-label': 'Colour ' + c, onclick: (e) => { color = c; sw.querySelectorAll('.sk-c').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } })));
      const pick = el('input', { type: 'color', value: '#FDBC5C', 'aria-label': 'Custom colour', class: 'sk-pick' });
      pick.addEventListener('input', () => { color = pick.value; sw.querySelectorAll('.sk-c').forEach((b) => b.classList.remove('on')); });
      sw.appendChild(pick);
      const bar = el('div', { class: 'sk-bar' }, [tools, sw, el('div', { class: 'spacer' }), sizeIn,
        el('button', { class: 'icon-btn', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: Z.icon('undo', 20), onclick: () => undo() }),
        el('button', { class: 'icon-btn', title: 'Clear', 'aria-label': 'Clear', html: Z.icon('trash', 20), onclick: () => { snap(); fill(); } }),
        el('button', { class: 'btn tonal', style: { height: '34px' }, html: Z.icon('download', 18) + 'Save', onclick: save })]);
      win.body.appendChild(el('div', { class: 'sk' }, [bar, wrap]));
      sizeIn.addEventListener('input', () => { size = +sizeIn.value; sizeIn.style.setProperty('--p', (size / 60 * 100) + '%'); });
      sizeIn.style.setProperty('--p', (size / 60 * 100) + '%');
      const g = cv.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      let hist = [];
      function fill() { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, cv.width, cv.height); g.restore(); }
      function fit() {
        const r = wrap.getBoundingClientRect();
        const old = cv.width ? g.getImageData(0, 0, cv.width, cv.height) : null;
        cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr);
        cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
        g.setTransform(dpr, 0, 0, dpr, 0, 0); fill();
        if (old) g.putImageData(old, 0, 0);
      }
      const snap = () => { hist.push(g.getImageData(0, 0, cv.width, cv.height)); if (hist.length > 25) hist.shift(); };
      const undo = () => { const s = hist.pop(); if (s) g.putImageData(s, 0, 0); };
      let drawing = false, pts = [];
      cv.addEventListener('pointerdown', (e) => {
        cv.setPointerCapture(e.pointerId); drawing = true; snap();
        const r = cv.getBoundingClientRect(); pts = [{ x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 }];
        stroke(true);
      });
      cv.addEventListener('pointermove', (e) => {
        if (!drawing) return;
        const r = cv.getBoundingClientRect();
        (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).forEach((ev) => pts.push({ x: ev.clientX - r.left, y: ev.clientY - r.top, p: ev.pressure || 0.5 }));
        stroke(false);
      });
      const end = () => { drawing = false; pts = []; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      function stroke(dot) {
        g.lineCap = 'round'; g.lineJoin = 'round';
        g.globalCompositeOperation = 'source-over';
        g.strokeStyle = tool === 'eraser' ? '#fbfaf6' : color; g.fillStyle = g.strokeStyle;
        g.globalAlpha = tool === 'marker' ? 0.35 : 1;
        const w = (p) => size * (tool === 'pen' ? 0.4 + p * 1.2 : 1) * (tool === 'marker' ? 1.8 : 1);
        if (dot) { const p = pts[0]; g.beginPath(); g.arc(p.x, p.y, w(p.p) / 2, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; return; }
        // smooth: quadratic curves through midpoints of the last three points
        while (pts.length >= 3) {
          const [a, b, c] = pts;
          g.lineWidth = w(b.p);
          g.beginPath(); g.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); g.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2); g.stroke();
          pts.shift();
        }
        g.globalAlpha = 1;
      }
      function save() {
        const a = el('a', { href: cv.toDataURL('image/png'), download: 'sketch-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png' });
        document.body.appendChild(a); a.click(); a.remove();
        Z.notify({ title: 'Sketch saved', body: 'Saved to your Downloads folder.', icon: 'brush', appId: 'sketch' });
      }
      win.el.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } });
      requestAnimationFrame(fit);
      const off = Z.on('wm:resize', (w) => { if (w === win) fit(); });
      win.onClose(off);
    },
  });
})();

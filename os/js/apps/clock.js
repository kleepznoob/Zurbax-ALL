/* Zurbax OS - Clock: clock, timer, stopwatch. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  Z.registerApp({
    id: 'clock', name: 'Clock', icon: 'clock', hue: 190, w: 460, h: 520, single: true, keywords: 'timer stopwatch alarm time',
    launch(win) {
      const tabs = el('div', { class: 'seg' });
      const main = el('div', { class: 'clock-main' });
      win.body.appendChild(el('div', { class: 'clock-app' }, [el('div', { class: 'clock-tabs' }, [tabs]), main]));
      let stop = null;
      const modes = { clock, timer, stopwatch };
      Object.keys(modes).forEach((m, i) => tabs.appendChild(el('button', { class: i ? '' : 'on', text: m[0].toUpperCase() + m.slice(1), onclick: (e) => { tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); go(m); } })));
      function go(m) { if (stop) stop(); main.innerHTML = ''; stop = modes[m](); }
      function clock() {
        const svgNS = 'http://www.w3.org/2000/svg';
        main.innerHTML = '<svg class="dial" viewBox="0 0 200 200"><circle cx="100" cy="100" r="96" fill="var(--sc3)"/>' +
          Array.from({ length: 12 }, (_, i) => `<circle cx="${100 + 80 * Math.sin(i * Math.PI / 6)}" cy="${100 - 80 * Math.cos(i * Math.PI / 6)}" r="3" fill="var(--outline)"/>`).join('') +
          '<line id="hh" x1="100" y1="100" x2="100" y2="55" stroke="var(--primary)" stroke-width="9" stroke-linecap="round"/><line id="mh" x1="100" y1="100" x2="100" y2="30" stroke="var(--tertiary)" stroke-width="6" stroke-linecap="round"/><line id="sh" x1="100" y1="112" x2="100" y2="24" stroke="var(--error)" stroke-width="2.5" stroke-linecap="round"/><circle cx="100" cy="100" r="6" fill="var(--on-surface)"/></svg>';
        void svgNS;
        const t = el('div', { class: 'big-time' }); const d = el('div', { class: 'muted' });
        main.appendChild(t); main.appendChild(d);
        let raf;
        const f = () => {
          const n = new Date(); const s = n.getSeconds() + n.getMilliseconds() / 1000; const m = n.getMinutes() + s / 60; const h = (n.getHours() % 12) + m / 60;
          main.querySelector('#hh').setAttribute('transform', `rotate(${h * 30} 100 100)`);
          main.querySelector('#mh').setAttribute('transform', `rotate(${m * 6} 100 100)`);
          main.querySelector('#sh').setAttribute('transform', `rotate(${s * 6} 100 100)`);
          t.textContent = Z.fmtTime(n); d.textContent = n.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
          raf = requestAnimationFrame(f);
        };
        f();
        return () => cancelAnimationFrame(raf);
      }
      function timer() {
        let left = 300, total = 300, running = false, last = 0, raf;
        const t = el('div', { class: 'big-time' });
        const presets = el('div', { class: 'row' }, [60, 300, 600, 1500].map((s) => el('button', { class: 'chip', text: s / 60 + ' min', onclick: () => { left = total = s; running = false; draw(); } })));
        const start = el('button', { class: 'btn filled', onclick: () => { running = !running; last = performance.now(); loop(); draw(); } });
        main.appendChild(t); main.appendChild(presets); main.appendChild(el('div', { class: 'row' }, [start, el('button', { class: 'btn tonal', text: 'Reset', onclick: () => { left = total; running = false; draw(); } })]));
        function draw() {
          const s = Math.ceil(left); t.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
          start.innerHTML = Z.icon(running ? 'pause' : 'play', 18) + (running ? 'Pause' : 'Start');
        }
        function loop() {
          if (!running) return;
          const now = performance.now(); left -= (now - last) / 1000; last = now;
          if (left <= 0) { left = 0; running = false; Z.notify({ title: 'Time’s up!', body: 'Your ' + Math.round(total / 60) + ' minute timer finished.', icon: 'clock', appId: 'clock' }); }
          draw(); raf = requestAnimationFrame(loop);
        }
        draw();
        return () => { running = false; cancelAnimationFrame(raf); };
      }
      function stopwatch() {
        let acc = 0, start = 0, running = false, raf;
        const t = el('div', { class: 'big-time' }); const laps = el('div', { class: 'muted', style: { maxHeight: '120px', overflow: 'auto', textAlign: 'center' } });
        const go2 = el('button', { class: 'btn filled', onclick: () => { if (running) { acc += performance.now() - start; running = false; } else { start = performance.now(); running = true; loop(); } draw(); } });
        main.appendChild(t); main.appendChild(el('div', { class: 'row' }, [go2, el('button', { class: 'btn tonal', text: 'Lap', onclick: () => laps.prepend(el('div', { text: 'Lap ' + (laps.children.length + 1) + ' · ' + fmt(cur()) })) }), el('button', { class: 'btn text', text: 'Reset', onclick: () => { acc = 0; running = false; laps.innerHTML = ''; draw(); } })]), laps);
        const cur = () => acc + (running ? performance.now() - start : 0);
        const fmt = (ms) => String(Math.floor(ms / 60000)).padStart(2, '0') + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(Math.floor(ms / 10) % 100).padStart(2, '0');
        function draw() { t.textContent = fmt(cur()); go2.innerHTML = Z.icon(running ? 'pause' : 'play', 18) + (running ? 'Stop' : 'Start'); }
        function loop() { if (!running) return; draw(); raf = requestAnimationFrame(loop); }
        draw();
        return () => { running = false; cancelAnimationFrame(raf); };
      }
      go('clock');
      win.onClose(() => stop && stop());
    },
  });
})();

/* Zurbax OS - first-run setup.
 * Full screen, step by step: hello -> Wi-Fi -> name -> look -> feel -> done.
 * Every choice applies live, so you see the system change behind each step.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const S = Z.settings;
  const el = Z.el;
  const HELLOS = ['hello', 'hola', 'bonjour', 'hallo', 'ciao', 'olá', 'merhaba', 'cześć', 'hej', 'こんにちは', '你好', '안녕하세요', 'привет', 'नमस्ते', 'salut'];

  function seg(key, opts) {
    const s = el('div', { class: 'seg' });
    opts.forEach(([v, l]) => {
      const b = el('button', { class: S.get(key) === v ? 'on' : '', text: l, onclick: () => { S.set(key, v); s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } });
      s.appendChild(b);
    });
    return s;
  }

  Z.setup = {
    start() {
      return new Promise((resolve) => {
        const root = el('section', { id: 'setup', 'aria-label': 'Set up Zurbax OS' });
        const bg = el('div', { class: 'su-bg', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')]);
        const bar = el('div', { class: 'su-progress' });
        const stage = el('div', { class: 'su-stage' });
        const back = el('button', { class: 'btn text', text: 'Back' });
        const skip = el('button', { class: 'btn text', text: 'Skip' });
        const next = el('button', { class: 'btn filled big', text: 'Next' });
        root.append(bg, bar, stage, el('footer', { class: 'su-foot' }, [back, el('div', { class: 'spacer' }), skip, next]));
        document.body.appendChild(root);
        document.body.classList.add('in-setup');

        let helloTimer = 0;
        const steps = [
          { id: 'hello', noFoot: true, build(p) {
            const word = el('div', { class: 'su-hello' }, [el('span', { text: HELLOS[0] })]);
            let i = 0;
            helloTimer = setInterval(() => {
              i = (i + 1) % HELLOS.length;
              const old = word.firstChild; old.classList.add('out');
              const nw = el('span', { class: 'in', text: HELLOS[i] }); word.appendChild(nw);
              setTimeout(() => old.remove(), Z.dur(600) + 50);
            }, 1700);
            p.append(
              el('div', { class: 'su-mark', html: '<svg viewBox="0 0 120 120" width="64" height="64"><path d="M36 36 H84 L36 84 H84" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
              word,
              el('p', { class: 'su-sub', text: 'Welcome to Zurbax OS. Let’s get you set up. It only takes a minute.' }),
              el('button', { class: 'btn filled big su-go', html: 'Get started ' + Z.icon('forward', 20), onclick: () => go(1) }),
            );
          } },
          { id: 'wifi', title: 'Get connected', sub: 'Pick a network. You can also plug in a cable, or do this later.', build(p) {
            const list = el('div', { class: 'su-list' }, [el('div', { class: 'su-scan', html: '<i></i><i></i><i></i> Looking for networks' })]);
            p.append(list);
            Z.host.wifiScan().then((r) => {
              list.innerHTML = '';
              if (!r.networks.length) list.appendChild(el('div', { class: 'muted', style: { padding: '16px' }, text: 'No Wi-Fi networks found. A cable works too.' }));
              r.networks.forEach((n, idx) => {
                const row = el('button', { class: 'su-row' + (n.connected ? ' on' : ''), style: { animationDelay: idx * 60 + 'ms' } }, [
                  el('span', { html: Z.icon('wifi', 22) }), el('span', { class: 'grow', text: n.ssid }),
                  el('small', { text: n.connected ? 'Connected' : (n.secure ? 'Secured' : 'Open') + ' · ' + n.signal + '%' }),
                ]);
                row.addEventListener('click', () => {
                  if (n.connected) return;
                  const pass = n.secure ? prompt('Password for "' + n.ssid + '"') : '';
                  if (pass === null) return;
                  row.querySelector('small').textContent = 'Connecting…';
                  Z.host.wifiConnect(n.ssid, pass).then(() => { list.querySelectorAll('.su-row').forEach((x) => x.classList.remove('on')); row.classList.add('on'); row.querySelector('small').textContent = 'Connected'; },
                    (e) => { row.querySelector('small').textContent = e.message; });
                });
                list.appendChild(row);
              });
            }).catch((e) => { list.innerHTML = ''; list.appendChild(el('div', { class: 'muted', style: { padding: '16px' }, text: e.message })); });
          } },
          { id: 'name', title: 'What should we call you?', sub: 'Shown in your greeting. Only on this computer.', build(p) {
            const greet = el('div', { class: 'su-greet' });
            const input = el('input', { class: 'su-input', placeholder: 'Your first name', value: S.get('userName') === 'Zurbax User' ? '' : S.get('userName'), 'aria-label': 'Your name', maxlength: '40' });
            const upd = () => {
              const n = input.value.trim();
              S.set('userName', n || 'Zurbax User');
              greet.textContent = n ? 'Nice to meet you, ' + n.split(' ')[0] + '.' : 'Nice to meet you.';
            };
            input.addEventListener('input', upd); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(cur + 1); });
            upd();
            p.append(input, greet);
            setTimeout(() => input.focus(), Z.dur(500));
          } },
          { id: 'look', title: 'Make it yours', sub: 'Everything changes live. Look behind this screen.', build(p) {
            const sw = el('div', { class: 'swatches su-swatches' });
            [48, 30, 15, 345, 300, 265, 220, 195, 160, 120].forEach((h) => {
              const b = el('button', { class: 'swatch' + (!S.get('seedFromWallpaper') && S.get('seedHue') === h ? ' on' : ''), 'aria-label': 'Accent hue ' + h, style: { background: `hsl(${h} ${h === 48 ? 98 : 70}% 58%)` } });
              b.addEventListener('click', () => { S.set('seedFromWallpaper', false); S.set('seedHue', h); sw.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b)); });
              sw.appendChild(b);
            });
            p.append(
              el('div', { class: 'su-label', text: 'Theme' }), seg('dark', [['light', 'Light'], ['auto', 'Auto'], ['dark', 'Dark']]),
              el('div', { class: 'su-label', text: 'Accent colour' }), sw,
              el('div', { class: 'su-label', text: 'Wallpaper' }), Z.wallpaperPicker(5),
            );
          } },
          { id: 'feel', title: 'How should it feel?', sub: 'Pick an animation speed. You can change it in Settings any time.', build(p) {
            const track = el('div', { class: 'su-demo' }, [el('i')]);
            let side = false;
            const demo = () => { side = !side; track.classList.toggle('right', side); };
            const iv = setInterval(demo, 1300); p._cleanup = () => clearInterval(iv);
            p.append(seg('animSpeed', [[0.5, 'Snappy'], [1, 'Smooth'], [1.5, 'Relaxed'], [0, 'Off']]), track,
              el('label', { class: 'su-check' }, [(() => { const c = el('input', { type: 'checkbox' }); c.checked = !!S.get('liveWallpaper'); c.onchange = () => S.set('liveWallpaper', c.checked); return c; })(), el('span', { text: 'Gently moving wallpaper' })]));
          } },
          { id: 'done', noSkip: true, build(p) {
            const name = (S.get('userName') || '').split(' ')[0];
            const burst = el('canvas', { class: 'su-burst', 'aria-hidden': 'true' });
            p.append(burst,
              el('div', { class: 'su-check-big', html: '<svg viewBox="0 0 52 52" width="96" height="96"><circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15 27l7 7 15-15" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
              el('h1', { class: 'su-title', text: name && name !== 'Zurbax' ? 'You’re all set, ' + name + '!' : 'You’re all set!' }),
              el('p', { class: 'su-sub', html: 'Press <b>Super</b> for your apps, hover the <b>top edge</b> for the control center, and type <span class="mono">zfetch</span> in the Terminal.' }));
            setTimeout(() => confetti(burst), Z.dur(350));
          } },
        ];

        let cur = -1;
        const pages = steps.map(() => null);
        steps.forEach(() => bar.appendChild(el('i')));
        function go(n) {
          if (n < 0) return;
          if (n >= steps.length) return finish();
          const dir = n > cur ? 1 : -1;
          const old = pages[cur];
          if (old) {
            if (old._cleanup) old._cleanup();
            old.classList.remove('now'); old.classList.add(dir > 0 ? 'gone-left' : 'gone-right');
            setTimeout(() => old.remove(), Z.dur(700) + 50);
            pages[cur] = null;
          }
          if (cur === 0) clearInterval(helloTimer);
          cur = n;
          const st = steps[n];
          const p = el('div', { class: 'su-page ' + (dir > 0 ? 'from-right' : 'from-left') + ' su-step-' + st.id });
          if (st.title) p.append(el('h1', { class: 'su-title', text: st.title }), el('p', { class: 'su-sub', text: st.sub }));
          st.build(p);
          Array.from(p.children).forEach((c, i) => { c.style.setProperty('--i', i); });
          stage.appendChild(p); pages[n] = p;
          requestAnimationFrame(() => requestAnimationFrame(() => { p.classList.remove('from-right', 'from-left'); p.classList.add('now'); }));
          root.classList.toggle('no-foot', !!st.noFoot);
          skip.style.visibility = st.noSkip || st.noFoot ? 'hidden' : 'visible';
          back.style.visibility = n > 1 ? 'visible' : 'hidden';
          next.innerHTML = n === steps.length - 1 ? 'Start using Zurbax ' + Z.icon('forward', 20) : 'Next';
          bar.querySelectorAll('i').forEach((b, i) => b.classList.toggle('on', i <= n));
        }
        function finish() {
          S.set('welcomed', true);
          root.classList.add('leaving');
          document.body.classList.remove('in-setup');
          setTimeout(() => { root.remove(); resolve(); }, Z.dur(900) + 60);
        }
        back.onclick = () => go(cur - 1);
        next.onclick = () => go(cur + 1);
        skip.onclick = () => go(cur + 1);
        root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'INPUT' && cur > 0) go(cur + 1); });
        go(0);
      });
    },
  };

  // Celebration: yellow 0/1 digits burst out and fall (canvas, ~1.6 s).
  function confetti(cv) {
    const r = cv.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const cx = r.width / 2, cy = r.height * 0.32;
    const cols = ['#fff7c2', '#ffe14d', '#ffc61a', '#ff9f1c'];
    const ps = Array.from({ length: 140 }, () => {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
      return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, d: Math.random() < 0.5 ? '0' : '1', c: cols[(Math.random() * 4) | 0], s: 12 + Math.random() * 14, r: Math.random() * 6 };
    });
    const t0 = performance.now(); let last = t0;
    (function f(now) {
      const k = Math.min(3, (now - last) / 16.67); last = now;
      g.clearRect(0, 0, r.width, r.height);
      const life = (now - t0) / Z.dur(1800 || 1);
      for (const p of ps) {
        p.vy += 0.32 * k; p.vx *= Math.pow(0.985, k); p.x += p.vx * k; p.y += p.vy * k; p.r += 0.05 * k;
        g.save(); g.globalAlpha = Math.max(0, 1 - life); g.translate(p.x, p.y); g.rotate(p.r);
        g.fillStyle = p.c; g.font = `700 ${p.s}px ui-monospace, monospace`; g.fillText(p.d, 0, 0); g.restore();
      }
      if (life < 1) requestAnimationFrame(f); else g.clearRect(0, 0, r.width, r.height);
    })(t0);
  }
})();

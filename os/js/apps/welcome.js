/* Zurbax OS - Welcome tour (first start) and the live-session installer launcher. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const S = Z.settings;

  Z.registerApp({
    id: 'welcome', name: 'Welcome', icon: 'sparkle', hue: 280, w: 620, h: 500, single: true, keywords: 'tour getting started intro',
    launch(win) {
      const stage = el('div', { class: 'welcome-stage' });
      const dots = el('div', { class: 'dots' });
      const back = el('button', { class: 'btn text', text: 'Back' });
      const next = el('button', { class: 'btn filled', text: 'Next' });
      win.body.appendChild(el('div', { class: 'welcome' }, [stage, el('div', { class: 'welcome-foot' }, [dots, el('div', { class: 'spacer' }), back, next])]));
      const seg = (key, opts) => { const s = el('div', { class: 'seg' }); opts.forEach(([v, l]) => { const b = el('button', { class: S.get(key) === v ? 'on' : '', text: l, onclick: () => { S.set(key, v); s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } }); s.appendChild(b); }); return s; };
      const steps = [
        () => [el('div', { class: 'hero-mark', html: '<svg viewBox="0 0 120 120" width="56" height="56"><path d="M38 38 H82 L38 82 H82" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
          el('h1', { text: 'Welcome to Zurbax' }), el('p', { text: 'A calm, smooth operating system. It runs your Linux apps, Firefox and even Windows programs. Let’s make it yours. It takes 20 seconds.' })],
        () => {
          const name = el('input', { class: 'field', value: S.get('userName') === 'Zurbax User' ? '' : S.get('userName'), placeholder: 'Your first name', style: { maxWidth: '320px' }, 'aria-label': 'Your name' });
          name.addEventListener('input', () => S.set('userName', name.value.trim().slice(0, 40) || 'Zurbax User'));
          setTimeout(() => name.focus(), 350);
          return [el('h1', { text: 'What should we call you?' }), el('p', { text: 'Shown in your greeting on the desktop.' }), name];
        },
        () => {
          const grid = el('div', { class: 'wp-grid', style: { gridTemplateColumns: 'repeat(4, 1fr)' } });
          Z.wallpapers.forEach((w, i) => { const t = el('button', { class: 'wp-thumb' + (S.get('wallpaper') === i ? ' on' : ''), 'aria-label': w.name, style: { background: w.thumb ? `center/cover url("${w.thumb}")` : `radial-gradient(circle at 15% 20%, ${w.blobs[0]} 0, transparent 55%), radial-gradient(circle at 85% 35%, ${w.blobs[1]} 0, transparent 50%), linear-gradient(160deg, ${w.bg[0]}, ${w.bg[1]})` } }); t.onclick = () => { S.set('wallpaper', i); grid.querySelectorAll('.wp-thumb').forEach((x) => x.classList.toggle('on', x === t)); }; grid.appendChild(t); });
          return [el('h1', { text: 'Pick your vibe' }), el('p', { text: 'Colours across the system follow your wallpaper.' }), grid, el('div', { class: 'row' }, [seg('dark', [['light', 'Light'], ['auto', 'Auto'], ['dark', 'Dark']])])];
        },
        () => [el('h1', { text: 'Handy shortcuts' }), el('p', { html: '<b>Super</b> opens your apps · <b>Ctrl + Alt + T</b> opens Terminal · <b>Super + A</b> quick settings · drag a window to the top edge to maximise, or to the sides to snap it.' }),
          el('p', { html: 'Try <span class="mono">zfetch</span> in the Terminal, and double-click any <b>.exe</b> to run it with Bridge.' })],
        () => [el('div', { class: 'hero-mark', html: Z.icon('check', 48) }), el('h1', { text: 'You’re all set' }), el('p', { text: Z.host.real ? 'Enjoy Zurbax OS. You can install it to your disk any time with “Install Zurbax”.' : 'This is the web preview. Download the ISO from Zurbax ALL to install the real thing.' })],
      ];
      let i = 0; const nodes = [];
      steps.forEach((fn, k) => { const n = el('div', { class: 'welcome-step ' + (k ? 'after' : '') }); nodes.push(n); stage.appendChild(n); dots.appendChild(el('i')); });
      const built = {};
      function show(k) {
        if (!built[k]) { steps[k]().forEach((c) => nodes[k].appendChild(c)); built[k] = true; }
        nodes.forEach((n, j) => { n.classList.toggle('before', j < k); n.classList.toggle('after', j > k); });
        dots.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', j === k));
        back.style.visibility = k ? 'visible' : 'hidden';
        next.textContent = k === steps.length - 1 ? 'Start using Zurbax' : 'Next';
        i = k;
      }
      back.onclick = () => show(Math.max(0, i - 1));
      next.onclick = () => { if (i === steps.length - 1) { S.set('welcomed', true); win.close(); } else show(i + 1); };
      win.onClose(() => S.set('welcomed', true));
      show(0);
    },
  });

  if (Z.host.real) {
    Z.registerApp({ id: 'installer', name: 'Install Zurbax', icon: 'download', hue: 120, native: true, nativeId: 'installer', keywords: 'install setup disk', launch() {} });
  }
})();

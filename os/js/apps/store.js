/* Zurbax OS - Store: browse Zurbax apps and packages from the Zurbax repository. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const BLURB = {
    music: 'Your songs with a live visualizer', photos: 'Every picture, beautifully', weather: 'Forecasts for your city', calendar: 'Plan your days',
    sketch: 'Draw with silky smooth brushes', tiles: 'A calm memory game', files: 'All your files', firefox: 'The web, by Mozilla', terminal: 'Commands and zfetch',
    settings: 'Make Zurbax yours', care: 'Keep your PC healthy', monitor: 'CPU, memory and smoothness', notes: 'Quick notes', calculator: 'Quick maths', clock: 'Clock, timer, stopwatch', bridge: 'Check Windows programs',
  };
  Z.registerApp({
    id: 'store', name: 'Zurbax Store', icon: 'store', hue: 45, w: 900, h: 620, single: true, keywords: 'apps install download software packages',
    async launch(win) {
      const root = el('div', { class: 'st' });
      win.body.appendChild(root);
      const featured = ['music', 'weather', 'sketch', 'photos'].filter((id) => Z.apps[id]);
      // hero carousel
      const hero = el('div', { class: 'st-hero' });
      let hi = 0;
      function drawHero() {
        const a = Z.apps[featured[hi]];
        hero.innerHTML = '';
        hero.style.setProperty('--ah', a.hue);
        hero.appendChild(el('div', { class: 'st-hero-in' }, [
          Z.appIcon(a, 84),
          el('div', {}, [el('small', { text: 'Featured' }), el('h2', { text: a.name }), el('p', { text: BLURB[a.id] || '' }),
            el('button', { class: 'btn filled', text: 'Open', onclick: () => Z.wm.open(a.id) })]),
        ]));
        const dots = el('div', { class: 'st-dots' });
        featured.forEach((_, i) => dots.appendChild(el('button', { class: i === hi ? 'on' : '', 'aria-label': 'Featured ' + (i + 1), onclick: () => { hi = i; drawHero(); } })));
        hero.appendChild(dots);
      }
      drawHero();
      const iv = setInterval(() => { hi = (hi + 1) % featured.length; drawHero(); }, 5000);
      win.onClose(() => clearInterval(iv));
      root.appendChild(hero);
      root.appendChild(el('h3', { class: 'st-h', text: 'Zurbax apps' }));
      const grid = el('div', { class: 'st-grid' });
      Z.appOrder.map((id) => Z.apps[id]).filter((a) => !a.hidden && !a.native && a.id !== 'store' && a.id !== 'welcome').forEach((a, i) => {
        const pinned = () => Z.settings.get('pinned').includes(a.id);
        const pinBtn = el('button', { class: 'btn text', text: pinned() ? 'Pinned' : 'Pin', onclick: () => { const p = Z.settings.get('pinned'); Z.settings.set('pinned', pinned() ? p.filter((x) => x !== a.id) : p.concat(a.id)); pinBtn.textContent = pinned() ? 'Pinned' : 'Pin'; } });
        grid.appendChild(el('div', { class: 'st-card', style: { animationDelay: Math.min(i, 16) * 35 + 'ms' } }, [
          Z.appIcon(a, 52), el('div', { class: 'grow' }, [el('b', { text: a.name }), el('small', { text: BLURB[a.id] || 'Zurbax app' })]),
          el('div', { class: 'row' }, [pinBtn, el('button', { class: 'btn tonal', text: 'Open', onclick: () => Z.wm.open(a.id) })]),
        ]));
      });
      root.appendChild(grid);
      root.appendChild(el('h3', { class: 'st-h', text: 'From the Zurbax repository' }));
      const repo = el('div', { class: 'card muted' });
      root.appendChild(repo);
      if (!Z.host.real) { repo.textContent = 'More apps install with zpkg on Zurbax OS. The repository opens with the first release.'; return; }
      repo.textContent = 'Checking for packages…';
      try {
        const r = await Z.host.care('update');
        repo.textContent = r.note || (r.updates && r.updates.length ? r.updates.length + ' updates available. Run "zpkg update" in Terminal.' : 'Everything is up to date. Install more with: sudo zpkg install <name>');
      } catch (e) { repo.textContent = 'The repository can’t be reached right now.'; }
    },
  });
})();

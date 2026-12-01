/* Zurbax OS - Tiles: a calm memory-matching game. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const ICONS = ['sun', 'moon', 'heart', 'music', 'sparkle', 'globe', 'weather', 'brush'];
  Z.registerApp({
    id: 'tiles', name: 'Tiles', icon: 'game', hue: 140, w: 560, h: 640, single: true, keywords: 'game memory match play',
    launch(win) {
      const stats = el('div', { class: 'ti-stats' });
      const board = el('div', { class: 'ti-board' });
      const best = () => Z.store.get('tilesBest', null);
      win.body.appendChild(el('div', { class: 'ti' }, [stats, board, el('button', { class: 'btn tonal', html: Z.icon('refresh', 18) + 'New game', onclick: () => start() })]));
      let first = null, lock = false, moves = 0, found = 0, t0 = 0, timer = 0;
      function start() {
        const deck = ICONS.concat(ICONS).map((i) => ({ i, r: Math.random() })).sort((a, b) => a.r - b.r);
        board.innerHTML = ''; first = null; lock = false; moves = 0; found = 0; t0 = 0; clearInterval(timer);
        deck.forEach((c, n) => {
          const card = el('button', { class: 'ti-card', style: { animationDelay: n * 30 + 'ms' }, 'aria-label': 'Hidden tile' }, [
            el('span', { class: 'ti-face ti-back', html: Z.logoSVG(34, { noRing: true }) }),
            el('span', { class: 'ti-face ti-front', html: Z.icon(c.i, 36) }),
          ]);
          card.dataset.i = c.i;
          card.addEventListener('click', () => flip(card));
          board.appendChild(card);
        });
        upd();
      }
      function upd() {
        const s = t0 ? Math.floor((Date.now() - t0) / 1000) : 0;
        const b = best();
        stats.innerHTML = '';
        stats.append(el('span', { html: '<b>' + moves + '</b> moves' }), el('span', { html: '<b>' + s + '</b> s' }), el('span', { class: 'muted', text: b ? 'Best: ' + b.moves + ' moves' : 'Match all the pairs' }));
      }
      function flip(card) {
        if (lock || card.classList.contains('up') || card.classList.contains('done')) return;
        if (!t0) { t0 = Date.now(); timer = setInterval(upd, 1000); }
        card.classList.add('up'); card.setAttribute('aria-label', card.dataset.i);
        if (!first) { first = card; return; }
        moves++; upd();
        if (first.dataset.i === card.dataset.i) {
          const a = first; first = null;
          setTimeout(() => { a.classList.add('done'); card.classList.add('done'); }, Z.dur(250));
          if (++found === ICONS.length) win_();
        } else {
          lock = true; const a = first; first = null;
          setTimeout(() => { a.classList.remove('up'); card.classList.remove('up'); a.classList.add('nope'); card.classList.add('nope'); setTimeout(() => { a.classList.remove('nope'); card.classList.remove('nope'); }, 400); lock = false; }, Z.dur(750) + 200);
        }
      }
      function win_() {
        clearInterval(timer);
        const s = Math.floor((Date.now() - t0) / 1000);
        const b = best(); if (!b || moves < b.moves) Z.store.set('tilesBest', { moves, s });
        upd();
        setTimeout(() => Z.notify({ title: 'You matched them all!', body: moves + ' moves in ' + s + ' seconds.', icon: 'game', appId: 'tiles' }), Z.dur(400));
        board.classList.add('won'); setTimeout(() => board.classList.remove('won'), 1200);
      }
      win.onClose(() => clearInterval(timer));
      start();
    },
  });
})();

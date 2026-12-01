/* Zurbax OS - mini calendar for the notification panel. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const key = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const events = () => Z.store.get('events', {});
  Z.calendar = { events, key };

  // Small month grid, reused by the notification panel.
  Z.miniMonth = function (onPick) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    const first = new Date(y, m, 1), start = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
    const ev = events();
    const g = el('div', { class: 'cal-mini' }, [el('div', { class: 'cal-mini-h', text: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) })]);
    const grid = el('div', { class: 'cal-mini-g' });
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d) => grid.appendChild(el('span', { class: 'wd', text: d })));
    for (let i = 0; i < start; i++) grid.appendChild(el('span'));
    for (let d = 1; d <= days; d++) {
      const k = key(new Date(y, m, d));
      grid.appendChild(el('button', { class: (d === now.getDate() ? 'today ' : '') + (ev[k] && ev[k].length ? 'has' : ''), text: String(d), onclick: () => onPick && onPick(k) }));
    }
    g.appendChild(grid);
    return g;
  };

})();

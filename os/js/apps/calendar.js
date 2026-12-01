/* Zurbax OS - Calendar: month view with simple local events. */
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

  Z.registerApp({
    id: 'calendar', name: 'Calendar', icon: 'calendar', hue: 230, w: 880, h: 600, single: true, keywords: 'events schedule date',
    launch(win, args) {
      let view = new Date(); view.setDate(1);
      let sel = args && args.date ? args.date : key(new Date());
      const head = el('div', { class: 'cal-head' });
      const grid = el('div', { class: 'cal-grid' });
      const side = el('div', { class: 'cal-side' });
      win.body.appendChild(el('div', { class: 'cal' }, [el('div', { class: 'cal-main' }, [head, grid]), side]));
      function draw(dir) {
        const y = view.getFullYear(), m = view.getMonth();
        head.innerHTML = '';
        head.append(
          el('h2', { text: view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }),
          el('div', { class: 'spacer' }),
          el('button', { class: 'btn text', text: 'Today', onclick: () => { view = new Date(); view.setDate(1); sel = key(new Date()); draw(0); } }),
          el('button', { class: 'icon-btn', 'aria-label': 'Previous month', html: Z.icon('back', 20), onclick: () => { view = new Date(y, m - 1, 1); draw(-1); } }),
          el('button', { class: 'icon-btn', 'aria-label': 'Next month', html: Z.icon('forward', 20), onclick: () => { view = new Date(y, m + 1, 1); draw(1); } }),
        );
        grid.innerHTML = '';
        grid.className = 'cal-grid' + (dir ? (dir > 0 ? ' in-r' : ' in-l') : '');
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d) => grid.appendChild(el('div', { class: 'cal-wd', text: d })));
        const start = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), prevDays = new Date(y, m, 0).getDate();
        const ev = events(), today = key(new Date());
        for (let i = 0; i < 42; i++) {
          const dn = i - start + 1;
          const date = new Date(y, m, dn), k = key(date), other = dn < 1 || dn > days;
          const cell = el('button', { class: 'cal-day' + (other ? ' other' : '') + (k === today ? ' today' : '') + (k === sel ? ' sel' : ''), onclick: () => { sel = k; draw(0); } },
            [el('span', { class: 'n', text: String(other ? (dn < 1 ? prevDays + dn : dn - days) : dn) })]);
          (ev[k] || []).slice(0, 2).forEach((e) => cell.appendChild(el('span', { class: 'cal-ev', text: (e.time ? e.time + ' ' : '') + e.title })));
          if ((ev[k] || []).length > 2) cell.appendChild(el('span', { class: 'cal-more', text: '+' + (ev[k].length - 2) + ' more' }));
          grid.appendChild(cell);
        }
        drawSide();
      }
      function drawSide() {
        const d = new Date(sel + 'T12:00');
        const list = events()[sel] || [];
        side.innerHTML = '';
        side.append(el('div', { class: 'cal-big' }, [el('b', { text: String(d.getDate()) }), el('span', { text: d.toLocaleDateString(undefined, { weekday: 'long', month: 'long' }) })]));
        const ul = el('div', { class: 'cal-list' });
        if (!list.length) ul.appendChild(el('div', { class: 'muted', style: { padding: '8px 2px' }, text: 'No events' }));
        list.forEach((e, i) => ul.appendChild(el('div', { class: 'cal-item' }, [el('span', { class: 'cal-time', text: e.time || 'All day' }), el('span', { class: 'grow', text: e.title }),
          el('button', { class: 'icon-btn', 'aria-label': 'Delete event', html: Z.icon('close', 16), onclick: () => { const ev = events(); ev[sel].splice(i, 1); if (!ev[sel].length) delete ev[sel]; Z.store.set('events', ev); draw(0); } })])));
        const title = el('input', { class: 'field', placeholder: 'New event', 'aria-label': 'Event title' });
        const time = el('input', { class: 'field', type: 'time', 'aria-label': 'Time', style: { width: '120px' } });
        const add = () => {
          if (!title.value.trim()) return;
          const ev = events(); (ev[sel] = ev[sel] || []).push({ title: title.value.trim().slice(0, 80), time: time.value });
          ev[sel].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
          Z.store.set('events', ev); draw(0);
        };
        title.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        side.append(ul, el('div', { class: 'cal-add' }, [title, el('div', { class: 'row' }, [time, el('button', { class: 'btn filled', text: 'Add', onclick: add })])]));
      }
      draw(0);
    },
  });
})();

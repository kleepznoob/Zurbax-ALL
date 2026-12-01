/* Zurbax OS - Firefox launcher.
 * Real OS: starts the real Mozilla Firefox that ships with Zurbax OS.
 * Preview: a lightweight browser frame (many sites refuse to be framed,
 * so every page can also be opened in a real tab).
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const SITES = [['Zurbax', 'https://zurbax.com/', 'Z'], ['Wikipedia', 'https://www.wikipedia.org/', 'W'], ['DuckDuckGo', 'https://duckduckgo.com/', 'D'], ['OpenStreetMap', 'https://www.openstreetmap.org/export/embed.html', 'M']];

  Z.registerApp({
    id: 'firefox', name: 'Firefox', icon: 'globe', hue: 25, w: 1000, h: 660,
    get native() { return Z.host.real; }, nativeId: 'firefox', wmClass: 'firefox',
    keywords: 'browser web internet mozilla',
    launch(win, args) {
      const url = el('input', { class: 'b-url', placeholder: 'Search or enter address', spellcheck: 'false', 'aria-label': 'Address' });
      const view = el('div', { class: 'b-view' });
      const home = el('div', { class: 'b-home' }, [
        el('div', { class: 'logo', html: Z.icon('globe', 44) }),
        el('div', { style: { fontSize: '1.6rem' }, text: 'Firefox' }),
        el('div', { class: 'tiles' }, SITES.map(([n, u, l]) => el('button', { class: 'site', onclick: () => nav(u) }, [el('b', { text: l }), el('span', { text: n })]))),
        el('div', { class: 'b-note', text: 'On Zurbax OS this opens the full Mozilla Firefox. In the web preview, pages load in a frame; some sites block that, so use ↗ to open them in a real tab.' }),
      ]);
      view.appendChild(home);
      let frame = null;
      const ib = (icon, title, fn) => el('button', { class: 'icon-btn', title, 'aria-label': title, html: Z.icon(icon, 20), onclick: fn });
      win.body.appendChild(el('div', { class: 'browser' }, [
        el('div', { class: 'b-bar' }, [ib('back', 'Back', () => { try { frame.contentWindow.history.back(); } catch (e) { /* cross-origin */ } }), ib('refresh', 'Reload', () => { if (frame) frame.src = frame.src; }), ib('home', 'Home', () => { if (frame) { frame.remove(); frame = null; } home.style.display = ''; url.value = ''; win.setTitle('Firefox'); }), url, ib('upload', 'Open in new tab', () => { if (url.value) window.open(toUrl(url.value), '_blank', 'noopener'); })]),
        view,
      ]));
      function toUrl(v) {
        v = v.trim();
        if (/^https?:\/\//i.test(v)) return v;
        if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(v)) return 'https://' + v;
        return 'https://duckduckgo.com/?q=' + encodeURIComponent(v);
      }
      function nav(v) {
        const u = toUrl(v);
        if (!/^https?:/i.test(u)) return;
        url.value = u; home.style.display = 'none';
        if (!frame) { frame = el('iframe', { sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups', referrerpolicy: 'no-referrer', title: 'Web page' }); view.appendChild(frame); }
        frame.src = u;
        win.setTitle(new URL(u).hostname + ' · Firefox');
      }
      url.addEventListener('keydown', (e) => { if (e.key === 'Enter' && url.value.trim()) nav(url.value); });
      if (args.url) nav(args.url); else setTimeout(() => url.focus(), 50);
    },
    onArgs(win, args) { if (args.url) { const u = win.body.querySelector('.b-url'); u.value = args.url; u.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); } },
  });
})();

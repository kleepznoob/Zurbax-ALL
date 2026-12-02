/* Zurbax OS - Store, powered by Flathub (the main app store for Linux).
 * On Zurbax OS apps install with Flatpak (sandboxed, per user, no root).
 * In the web preview it shows a snapshot of Flathub's popular apps. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  let snapshot = null;
  async function getSnapshot() {
    if (!snapshot) { try { snapshot = await (await fetch('assets/flathub-snapshot.json')).json(); } catch (e) { snapshot = { popular: [], trending: [] }; } }
    return snapshot;
  }
  const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n || 0));
  // AppStream descriptions are small HTML; keep only text, paragraphs and list items.
  function richText(html) {
    const box = el('div', { class: 'sto-desc' });
    const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
    doc.body.firstChild.childNodes.forEach(function add(n) {
      if (n.nodeType === 3) { if (n.textContent.trim()) box.appendChild(el('p', { text: n.textContent.trim() })); return; }
      const t = n.tagName;
      if (t === 'P') box.appendChild(el('p', { text: n.textContent.trim() }));
      else if (t === 'UL' || t === 'OL') box.appendChild(el('ul', {}, Array.from(n.querySelectorAll('li')).map((li) => el('li', { text: li.textContent.trim() }))));
      else if (n.textContent.trim()) box.appendChild(el('p', { text: n.textContent.trim() }));
    });
    return box;
  }

  Z.registerApp({
    id: 'store', name: 'Store', icon: 'store', hue: 45, w: 1000, h: 660, single: true, keywords: 'apps install flathub flatpak software download',
    async launch(win) {
      const real = !!(Z.host.real && Z.host.store);
      const S = Z.host.store;
      let installed = new Map();
      const search = el('input', { class: 'fx-search', placeholder: 'Search Flathub', 'aria-label': 'Search apps' });
      win.tools.appendChild(el('div', { class: 'fx-searchbox', style: { height: '32px', width: '240px' }, html: Z.icon('search', 18) }, [search]));
      const tabs = el('div', { class: 'seg sto-tabs' });
      const page = el('div', { class: 'sto-page' });
      const root = el('div', { class: 'sto' }, [el('div', { class: 'sto-top' }, [tabs, el('span', { class: 'sto-by', html: 'Powered by <b>Flathub</b>' })]), page]);
      win.body.appendChild(root);
      const TABS = [['discover', 'Discover'], ['installed', 'Installed'], ['updates', 'Updates'], ['tools', 'Tools from the web']];
      let tab = 'discover';
      TABS.forEach(([id, label]) => tabs.appendChild(el('button', { class: id === tab ? 'on' : '', text: label, onclick: (e) => { tab = id; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); show(); } })));

      async function refreshInstalled() {
        if (!real) return;
        try { const r = await S.installed(); installed = new Map(r.apps.map((a) => [a.app_id, a])); } catch (e) { /* */ }
      }
      function card(h, i) {
        const c = el('button', { class: 'sto-card', style: { animationDelay: Math.min(i, 24) * 25 + 'ms' }, onclick: () => detail(h) }, [
          el('img', { class: 'sto-icon', src: h.icon || '', alt: '', loading: 'lazy', onerror: (e) => { e.target.replaceWith(el('span', { class: 'sto-icon ph', html: Z.icon('store', 30) })); } }),
          el('span', { class: 'sto-txt' }, [el('b', { text: h.name }), el('small', { text: h.summary || '' }),
            el('span', { class: 'sto-meta', html: (h.verification_verified ? Z.icon('check', 14) + ' Verified · ' : '') + (h.installs_last_month ? fmtNum(h.installs_last_month) + ' installs/mo' : '') })]),
          installed.has(h.app_id) ? el('span', { class: 'sto-badge', text: 'Installed' }) : null,
        ]);
        return c;
      }
      function grid(list) { const g = el('div', { class: 'sto-grid' }); list.forEach((h, i) => g.appendChild(card(h, i))); return g; }
      function loading() { page.innerHTML = ''; page.appendChild(el('div', { class: 'su-scan', html: '<i></i><i></i><i></i> Loading' })); }
      function fail(e) { page.innerHTML = ''; page.appendChild(el('div', { class: 'empty', text: e.message || String(e) })); }

      async function discover() {
        loading();
        let pop, tr;
        try {
          if (real) { [pop, tr] = await Promise.all([S.list('popular'), S.list('trending')]); pop = pop.hits; tr = tr.hits; }
          else { const s = await getSnapshot(); pop = s.popular; tr = s.trending; }
        } catch (e) { return fail(e); }
        page.innerHTML = '';
        // hero: top trending app
        const top = tr[0] || pop[0];
        if (top) page.appendChild(el('div', { class: 'sto-hero', onclick: () => detail(top) }, [
          el('img', { src: top.icon, alt: '' }),
          el('div', {}, [el('small', { text: 'Trending this week' }), el('h2', { text: top.name }), el('p', { text: top.summary || '' }), el('span', { class: 'btn filled', text: 'View' })]),
        ]));
        if (!real) page.appendChild(el('div', { class: 'card muted sto-note', html: Z.icon('info', 18) + '<span>This is the web preview, so the list is a snapshot of Flathub. On Zurbax OS the Store is live and installs apps for real.</span>' }));
        page.appendChild(el('h3', { class: 'st-h', text: 'Trending' }));
        page.appendChild(grid(tr.slice(1, 13)));
        page.appendChild(el('h3', { class: 'st-h', text: 'Popular on Flathub' }));
        page.appendChild(grid(pop.slice(0, 36)));
      }
      async function showInstalled(updatesOnly) {
        if (!real) { page.innerHTML = ''; page.appendChild(el('div', { class: 'empty', text: updatesOnly ? 'Updates for store apps run on Zurbax OS.' : 'Apps you install on Zurbax OS show up here.' })); return; }
        loading(); await refreshInstalled();
        page.innerHTML = '';
        if (updatesOnly) {
          const st = el('div', { class: 'muted', style: { padding: '6px 4px 12px' } });
          const btn = el('button', { class: 'btn filled', text: 'Update all apps', onclick: async () => { btn.disabled = true; await S.job('update', ''); track('', st, () => { btn.disabled = false; }); } });
          page.append(el('div', { class: 'card' }, [el('b', { text: 'Keep your apps fresh' }), el('p', { class: 'muted', text: 'Downloads the newest version of every app you installed from Flathub.' }), btn, st]));
          return;
        }
        if (!installed.size) { page.appendChild(el('div', { class: 'empty', text: 'No apps installed from the Store yet.' })); return; }
        const l = el('div', { class: 'list' });
        installed.forEach((a) => l.appendChild(el('div', { class: 'li' }, [
          el('span', { class: 'sto-icon ph', html: Z.icon('store', 24) }),
          el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: a.name }), el('div', { class: 'li-sub', text: a.app_id + (a.version ? ' · ' + a.version : '') + (a.size ? ' · ' + a.size : '') })]),
          el('button', { class: 'btn tonal', text: 'Open', onclick: () => S.launch(a.app_id) }),
          el('button', { class: 'btn text', text: 'Remove', onclick: async (e) => { if (!confirm('Remove ' + a.name + '?')) return; e.target.disabled = true; await S.job('uninstall', a.app_id); track(a.app_id, e.target, () => showInstalled(false)); } }),
        ])));
        page.appendChild(l);
      }
      // Poll install/uninstall progress until it finishes.
      function track(id, out, done) {
        const tick = async () => {
          let r; try { r = await S.status(id); } catch (e) { r = { running: false, ok: false, line: e.message }; }
          if (out) out.textContent = r.running ? (r.percent != null ? r.percent + '%  ' : '') + (r.line || 'Working…') : (r.ok ? 'Done ✓' : 'Failed: ' + (r.line || ''));
          if (r.running) setTimeout(tick, 900); else { await refreshInstalled(); if (done) done(r); }
        };
        tick();
      }
      async function detail(h) {
        loading();
        let a = null;
        if (real) { try { a = await S.app(h.app_id); } catch (e) { a = null; } }
        page.innerHTML = '';
        const isIn = installed.has(h.app_id);
        const act = el('div', { class: 'row' });
        const prog = el('div', { class: 'sto-prog' }, [el('i')]);
        const progTxt = el('small', { class: 'muted' });
        function buttons() {
          act.innerHTML = '';
          if (!real) { act.appendChild(el('button', { class: 'btn filled', disabled: true, text: 'Install on Zurbax OS' })); return; }
          if (installed.has(h.app_id)) {
            act.append(el('button', { class: 'btn filled', text: 'Open', onclick: () => S.launch(h.app_id) }),
              el('button', { class: 'btn tonal', text: 'Remove', onclick: () => job('uninstall') }));
          } else act.appendChild(el('button', { class: 'btn filled', html: Z.icon('download', 18) + 'Install', onclick: () => job('install') }));
        }
        async function job(action) {
          act.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          prog.classList.add('on');
          try { await S.job(action, h.app_id); } catch (e) { progTxt.textContent = e.message; prog.classList.remove('on'); buttons(); return; }
          track(h.app_id, progTxt, (r) => {
            prog.classList.remove('on'); buttons();
            if (r.ok) Z.notify({ title: (action === 'install' ? 'Installed ' : 'Removed ') + h.name, body: action === 'install' ? 'Find it in your apps.' : '', icon: 'store', appId: 'store' });
          });
          const pollBar = setInterval(async () => { const r = await S.status(h.app_id).catch(() => ({})); prog.firstChild.style.width = (r.percent || 5) + '%'; if (!r.running) clearInterval(pollBar); }, 900);
        }
        buttons();
        page.appendChild(el('button', { class: 'btn text sto-back', html: Z.icon('back', 18) + 'Back', onclick: () => show() }));
        page.appendChild(el('div', { class: 'sto-dhead' }, [
          el('img', { class: 'sto-dicon', src: h.icon || (a && a.icon) || '', alt: '' }),
          el('div', { class: 'grow' }, [el('h2', { text: h.name }), el('div', { class: 'muted', html: Z.esc(h.developer_name || (a && a.developer_name) || '') + (h.verification_verified ? ' · ' + Z.icon('check', 14) + ' Verified' : '') }), el('p', { text: h.summary || (a && a.summary) || '' }), act, prog, progTxt]),
        ]));
        if (a && a.screenshots && a.screenshots.length) {
          const shots = el('div', { class: 'sto-shots' });
          a.screenshots.slice(0, 6).forEach((sc) => {
            const sizes = (sc.sizes || []).slice().sort((x, y) => (+x.width) - (+y.width));
            const pick = sizes.find((z) => +z.width >= 600) || sizes[sizes.length - 1];
            if (pick) shots.appendChild(el('img', { src: pick.src, alt: 'Screenshot', loading: 'lazy' }));
          });
          page.appendChild(shots);
        }
        if (a && a.description) page.appendChild(richText(a.description));
        else if (!real) page.appendChild(el('p', { class: 'muted', text: 'Screenshots and full details load from Flathub on Zurbax OS.' }));
        const kv = el('dl', { class: 'kv card' });
        [['App ID', h.app_id], ['Category', h.main_categories], ['Installs last month', h.installs_last_month ? fmtNum(h.installs_last_month) : null], ['License', a && a.project_license], ['Status', isIn ? 'Installed' : null]]
          .forEach(([k, v]) => { if (v) kv.append(el('dt', { text: k }), el('dd', { text: String(v) })); });
        page.appendChild(kv);
        page.scrollTop = 0;
      }
      async function doSearch(q) {
        loading();
        let hits = [];
        try {
          if (real) hits = (await S.search(q)).hits || [];
          else { const s = await getSnapshot(); const ql = q.toLowerCase(); const all = s.popular.concat(s.trending); const seen = new Set(); hits = all.filter((h) => !seen.has(h.app_id) && seen.add(h.app_id) && (h.name + ' ' + h.summary).toLowerCase().includes(ql)); }
        } catch (e) { return fail(e); }
        page.innerHTML = '';
        page.appendChild(el('h3', { class: 'st-h', text: hits.length + ' results for “' + q + '”' }));
        if (!hits.length) page.appendChild(el('div', { class: 'empty', text: real ? 'Nothing found on Flathub.' : 'Not in the preview snapshot. Search all of Flathub on Zurbax OS.' }));
        else page.appendChild(grid(hits.slice(0, 48)));
      }
      let st = 0;
      search.addEventListener('input', () => { clearTimeout(st); const q = search.value.trim(); st = setTimeout(() => (q.length > 1 ? doSearch(q) : show()), 350); });
      // Tools from the web: programs that aren't on Flathub, fetched from the maker's
      // official release and checked against the checksums they publish.
      const T = Z.host.tools;
      const PREVIEW_TOOLS = [{ id: 'ventoy', name: 'Ventoy', summary: 'Make bootable USB drives for Windows 10/11 and Linux: put ISO files on the stick and choose one when the PC starts.', publisher: 'ventoy.net', license: 'GPL-3.0', home: 'https://www.ventoy.net/', installed: '' }];
      async function showTools() {
        if (tab !== 'tools') return;
        let list;
        try { list = real && T ? (await T.list()).tools : PREVIEW_TOOLS; } catch (e) { return fail(e); }
        if (tab !== 'tools') return;
        page.innerHTML = '';
        page.appendChild(el('div', { class: 'card sto-note' }, [el('span', { html: Z.icon('download', 20) }), el('span', { html:
          '<b>Tools from the web</b><br>Useful programs that aren\u2019t on Flathub, downloaded straight from their makers\u2019 official releases. ' +
          'Zurbax checks every download against the checksum the maker publishes, and won\u2019t install it if they don\u2019t match. These tools aren\u2019t sandboxed.' })]));
        if (!real) page.appendChild(el('div', { class: 'card muted sto-note', html: Z.icon('info', 18) + '<span>This is the web preview. On Zurbax OS these tools install for real.</span>' }));
        const l = el('div', { class: 'list', style: { marginTop: '12px' } });
        let busy = false;
        list.forEach((t) => {
          busy = busy || !!t.running;
          const status = t.running ? (t.percent != null ? t.percent + '%  ' : '') + (t.step || 'Working\u2026')
            : t.error ? 'Failed: ' + t.error : t.installed ? 'Installed \u00b7 version ' + t.installed : '';
          const acts = [];
          if (!real) acts.push(el('button', { class: 'btn filled', text: 'Install', disabled: true }));
          else if (t.running) acts.push(el('button', { class: 'btn tonal', text: 'Installing\u2026', disabled: true }));
          else if (t.installed) {
            acts.push(el('button', { class: 'btn filled', text: 'Open', onclick: () => Z.host.launch('zurbax-tool-' + t.id) }));
            acts.push(el('button', { class: 'btn text', text: 'Remove', onclick: async (e) => { if (!confirm('Remove ' + t.name + '?')) return; e.target.disabled = true; try { await T.remove(t.id); } catch (err) { alert(err.message); } showTools(); } }));
          } else acts.push(el('button', { class: 'btn filled', text: t.error ? 'Try again' : 'Install', onclick: async (e) => { e.target.disabled = true; try { await T.install(t.id); } catch (err) { alert(err.message); } showTools(); } }));
          l.appendChild(el('div', { class: 'li' }, [
            el('span', { class: 'sto-icon ph', html: Z.icon('download', 26) }),
            el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: t.name }), el('div', { class: 'li-sub', text: t.summary }),
              el('div', { class: 'li-sub', text: 'From ' + t.publisher + ' \u00b7 ' + t.license + (status ? ' \u00b7 ' + status : '') })]),
          ].concat(acts)));
        });
        page.appendChild(l);
        if (busy) setTimeout(showTools, 1000);
      }
      function show() { if (tab === 'discover') discover(); else if (tab === 'tools') { loading(); showTools(); } else showInstalled(tab === 'updates'); }
      await refreshInstalled();
      show();
    },
  });
})();

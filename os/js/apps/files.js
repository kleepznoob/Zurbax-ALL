/* Zurbax OS - Files */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  const TEXT_EXT = /\.(txt|md|json|js|css|html?|sh|py|c|h|conf|cfg|ini|log|csv|xml|yml|yaml|toml)$/i;
  const WIN_EXT = /\.(exe|msi|bat|lnk)$/i;
  function iconFor(e) {
    if (e.dir) return 'folder';
    if (WIN_EXT.test(e.name)) return 'windowsApp';
    if (/\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(e.name)) return 'image';
    if (/\.(mp3|ogg|flac|wav|m4a)$/i.test(e.name)) return 'volume';
    if (/\.(mp4|mkv|webm|avi|mov)$/i.test(e.name)) return 'play';
    return 'file';
  }

  Z.registerApp({
    id: 'files', name: 'Files', icon: 'folder', hue: 45, w: 860, h: 560, keywords: 'explorer folders documents downloads',
    async launch(win, args) {
      const home = await Z.fs.home();
      let cwd = args.path || home;
      const back = [], fwd = [];
      let sel = null;
      const crumbs = el('div', { class: 'crumbs' });
      const ib = (icon, title, fn) => el('button', { class: 'icon-btn', title, 'aria-label': title, html: Z.icon(icon, 20), onclick: fn });
      const bBack = ib('back', 'Back', () => { if (back.length) { fwd.push(cwd); go(back.pop(), true); } });
      const bFwd = ib('forward', 'Forward', () => { if (fwd.length) { back.push(cwd); go(fwd.pop(), true); } });
      const bar = el('div', { class: 'files-bar' }, [bBack, bFwd, ib('up', 'Up', () => { const p = cwd.replace(/\/[^/]+\/?$/, '') || '/'; go(p); }), crumbs,
        ib('plus', 'New folder', newFolder), ib('note', 'New text file', newFile), ib('refresh', 'Refresh', () => go(cwd, true))]);
      const side = el('nav', { class: 'files-side', 'aria-label': 'Places' });
      const grid = el('div', { class: 'files-grid', tabindex: '0' });
      const status = el('div', { class: 'files-status' });
      win.body.appendChild(el('div', { class: 'files' }, [bar, el('div', { class: 'files-main' }, [side, grid]), status]));

      const places = [['Home', home, 'home'], ['Desktop', home + '/Desktop', 'display'], ['Documents', home + '/Documents', 'note'], ['Downloads', home + '/Downloads', 'download'],
        ['Pictures', home + '/Pictures', 'image'], ['Music', home + '/Music', 'volume'], ['Windows Apps', home + '/Windows Apps', 'windowsApp'], ['Computer', '/', 'storage']];
      places.forEach(([n, p, i]) => side.appendChild(el('button', { 'data-p': p, html: Z.icon(i, 20) + Z.esc(n), onclick: () => go(p) })));

      async function go(p, noHist) {
        let entries;
        try { entries = await Z.fs.list(p); }
        catch (e) { Z.notify({ title: 'Can’t open folder', body: e.message, icon: 'folder', appId: 'files' }); return; }
        if (!noHist && p !== cwd) { back.push(cwd); fwd.length = 0; }
        cwd = p; sel = null;
        bBack.disabled = !back.length; bFwd.disabled = !fwd.length;
        bBack.style.opacity = back.length ? 1 : .35; bFwd.style.opacity = fwd.length ? 1 : .35;
        side.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
        crumbs.innerHTML = '';
        const parts = p.split('/').filter(Boolean);
        crumbs.appendChild(el('button', { text: '/', onclick: () => go('/') }));
        parts.forEach((s, i) => {
          if (i) crumbs.appendChild(el('span', { class: 'sep', text: '›' }));
          const to = '/' + parts.slice(0, i + 1).join('/');
          crumbs.appendChild(el('button', { text: to === home ? 'Home' : s, onclick: () => go(to) }));
        });
        win.setTitle(p === home ? 'Home' : (parts[parts.length - 1] || 'Computer'));
        grid.innerHTML = '';
        if (!entries.length) grid.appendChild(el('div', { class: 'empty', style: { gridColumn: '1/-1' }, text: 'This folder is empty' }));
        const frag = document.createDocumentFragment();
        entries.filter((e) => !e.name.startsWith('.')).forEach((e) => {
          const it = el('button', { class: 'fitem' + (e.dir ? ' dir' : ''), title: e.name }, [
            el('span', { class: 'ficon', html: Z.icon(iconFor(e), 28) }), el('span', { class: 'fname', text: e.name }),
          ]);
          it.addEventListener('click', () => { grid.querySelectorAll('.fitem').forEach((x) => x.classList.remove('sel')); it.classList.add('sel'); sel = e; showStatus(entries); });
          it.addEventListener('dblclick', () => openEntry(e));
          it.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') openEntry(e); if (ev.key === 'Delete') del(e); if (ev.key === 'F2') rename(e); });
          it.addEventListener('contextmenu', (ev) => {
            ev.preventDefault(); ev.stopPropagation();
            const items = [{ icon: 'forward', label: 'Open', fn: () => openEntry(e) }];
            if (WIN_EXT.test(e.name)) items.push({ icon: 'windowsApp', label: 'Install with Bridge', fn: () => Z.wm.open('bridge', { path: e.path }) });
            items.push({ icon: 'edit', label: 'Rename', fn: () => rename(e) }, '-', { icon: 'trash', label: 'Delete', fn: () => del(e) });
            Z.showMenu(ev.clientX, ev.clientY, items);
          });
          frag.appendChild(it);
        });
        grid.appendChild(frag);
        showStatus(entries);
      }
      function showStatus(entries) {
        const vis = entries.filter((e) => !e.name.startsWith('.'));
        status.textContent = vis.length + ' items' + (sel ? ' · ' + sel.name + (sel.dir ? '' : ' · ' + Z.fmtBytes(sel.size)) : '') + (Z.fs.virtual ? ' · preview storage' : '');
      }
      function openEntry(e) {
        if (e.dir) return go(e.path);
        if (WIN_EXT.test(e.name)) return Z.wm.open('bridge', { path: e.path });
        if (TEXT_EXT.test(e.name) || Z.fs.virtual) return Z.wm.open('notes', { path: e.path });
        Z.fs.open(e.path).catch((err) => Z.notify({ title: 'No app to open ' + e.name, body: err.message }));
      }
      async function newFolder() {
        const n = prompt('Folder name', 'New folder'); if (!n) return;
        try { await Z.fs.mkdir(Z.fs.join(cwd, n.trim())); go(cwd, true); } catch (e) { Z.notify({ title: 'Couldn’t create folder', body: e.message }); }
      }
      async function newFile() {
        const n = prompt('File name', 'Untitled.txt'); if (!n) return;
        try { await Z.fs.write(Z.fs.join(cwd, n.trim()), ''); go(cwd, true); } catch (e) { Z.notify({ title: 'Couldn’t create file', body: e.message }); }
      }
      async function rename(e) {
        const n = prompt('Rename to', e.name); if (!n || n === e.name) return;
        try { await Z.fs.rename(e.path, Z.fs.join(cwd, n.trim())); go(cwd, true); } catch (err) { Z.notify({ title: 'Couldn’t rename', body: err.message }); }
      }
      async function del(e) {
        if (!confirm('Delete "' + e.name + '"?' + (Z.fs.virtual ? '' : ' It will be moved to the Trash.'))) return;
        try { await Z.fs.remove(e.path); go(cwd, true); } catch (err) { Z.notify({ title: 'Couldn’t delete', body: err.message }); }
      }
      grid.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        Z.showMenu(ev.clientX, ev.clientY, [{ icon: 'plus', label: 'New folder', fn: newFolder }, { icon: 'note', label: 'New text file', fn: newFile }, '-', { icon: 'terminal', label: 'Open Terminal here', fn: () => Z.wm.open('terminal', { cwd }) }]);
      });
      grid.addEventListener('keydown', (ev) => { if (ev.key === 'Backspace') { const p = cwd.replace(/\/[^/]+\/?$/, '') || '/'; go(p); } });
      const off = Z.on('fs:change', () => go(cwd, true));
      win.onClose(off);
      go(cwd, true);
    },
  });
})();

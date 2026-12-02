/* Zurbax OS - Files: a full file explorer.
 * Grid & list views, sortable columns, search, multi-select (Ctrl/Shift),
 * copy/cut/paste, drag & drop, inline rename, Trash with restore,
 * details pane with previews, keyboard navigation.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  const TEXT_EXT = /\.(txt|md|json|js|ts|css|html?|sh|py|c|h|cpp|rs|go|java|conf|cfg|ini|log|csv|xml|ya?ml|toml)$/i;
  const IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
  const AUD_EXT = /\.(mp3|ogg|flac|wav|m4a|aac|opus)$/i;
  const VID_EXT = /\.(mp4|mkv|webm|avi|mov)$/i;
  const ARC_EXT = /\.(zip|tar|gz|xz|zst|7z|rar|zpk)$/i;
  const WIN_EXT = /\.(exe|msi|bat|lnk)$/i;
  function kind(e) {
    if (e.dir) return ['folder', 'Folder'];
    if (IMG_EXT.test(e.name)) return ['image', 'Image'];
    if (AUD_EXT.test(e.name)) return ['volume', 'Audio'];
    if (VID_EXT.test(e.name)) return ['play', 'Video'];
    if (TEXT_EXT.test(e.name)) return ['note', 'Text'];
    if (ARC_EXT.test(e.name)) return ['archive', 'Archive'];
    if (WIN_EXT.test(e.name)) return ['windowsApp', 'Windows program'];
    return ['file', (e.name.includes('.') ? e.name.split('.').pop().toUpperCase() + ' file' : 'File')];
  }
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  // Clipboard shared by every Files window.
  const clip = { items: [], cut: false };

  Z.registerApp({
    id: 'files', name: 'Files', icon: 'folder', hue: 45, w: 980, h: 620, keywords: 'explorer folders documents downloads file manager',
    async launch(win, args) {
      const home = await Z.fs.home();
      const TRASH = Z.fs.trash ? await Z.fs.trash() : home + '/.local/share/Trash/files';
      let cwd = args.path || home, entries = [], shown = [];
      const back = [], fwd = [];
      let sel = new Set(), anchor = -1, focusIdx = -1;
      let view = Z.store.get('filesView', 'grid'), sortKey = Z.store.get('filesSort', 'name'), sortDir = 1, showHidden = false, query = '';
      let details = Z.store.get('filesDetails', true);

      // ------------------------------------------------------------ layout
      const ib = (icon, title, fn) => el('button', { class: 'icon-btn', title, 'aria-label': title, html: Z.icon(icon, 20), onclick: fn });
      const bBack = ib('back', 'Back (Alt+←)', () => { if (back.length) { fwd.push(cwd); go(back.pop(), true); } });
      const bFwd = ib('forward', 'Forward (Alt+→)', () => { if (fwd.length) { back.push(cwd); go(fwd.pop(), true); } });
      const bUp = ib('up', 'Up (Backspace)', () => go(parentOf(cwd)));
      const crumbs = el('div', { class: 'fx-crumbs', title: 'Click to type a path' });
      const pathIn = el('input', { class: 'fx-path', spellcheck: 'false', 'aria-label': 'Path' });
      const pathBox = el('div', { class: 'fx-pathbox' }, [crumbs, pathIn]);
      const search = el('input', { class: 'fx-search', placeholder: 'Search this folder', 'aria-label': 'Search', spellcheck: 'false' });
      const viewBtn = ib(view === 'grid' ? 'apps' : 'note', 'Switch view', () => setView(view === 'grid' ? 'list' : 'grid'));
      const detBtn = ib('info', 'Details pane', () => { details = !details; Z.store.set('filesDetails', details); root.classList.toggle('no-det', !details); });
      const more = ib('more', 'More', (e) => moreMenu(e));
      const toolbar = el('div', { class: 'fx-bar' }, [bBack, bFwd, bUp, pathBox, el('div', { class: 'fx-searchbox', html: Z.icon('search', 18) }, [search]), viewBtn, detBtn, more]);
      const side = el('nav', { class: 'fx-side', 'aria-label': 'Places' });
      const head = el('div', { class: 'fx-head' });
      const list = el('div', { class: 'fx-list', tabindex: '0', role: 'listbox', 'aria-multiselectable': 'true' });
      const main = el('div', { class: 'fx-main' }, [head, list]);
      const det = el('aside', { class: 'fx-det' });
      const status = el('div', { class: 'fx-status' });
      const trashBar = el('div', { class: 'fx-trashbar' });
      const root = el('div', { class: 'fx' + (details ? '' : ' no-det') }, [toolbar, el('div', { class: 'fx-body' }, [side, el('div', { class: 'fx-center' }, [trashBar, main]), det]), status]);
      win.body.appendChild(root);

      // ------------------------------------------------------------ sidebar
      const places = [['Home', home, 'home'], ['Desktop', home + '/Desktop', 'display'], ['Documents', home + '/Documents', 'note'], ['Downloads', home + '/Downloads', 'download'],
        ['Pictures', home + '/Pictures', 'image'], ['Music', home + '/Music', 'volume'], ['Videos', home + '/Videos', 'play']];
      function drawSide() {
        side.innerHTML = '';
        side.appendChild(el('div', { class: 'fx-sh', text: 'Places' }));
        places.forEach(([n, p, i]) => side.appendChild(placeBtn(n, p, i)));
        side.appendChild(drivesBox);
        drawDrives();
        side.appendChild(el('div', { class: 'fx-sh', text: 'Other' }));
        side.appendChild(placeBtn('Trash', TRASH, 'trash'));
        side.appendChild(placeBtn('Computer', '/', 'storage'));
        const usage = el('div', { class: 'fx-usage' });
        side.appendChild(usage);
        Z.host.sysinfo().then((i) => {
          if (i.disk) { usage.innerHTML = ''; usage.append(el('small', { text: Z.fmtBytes(i.disk.total - i.disk.used) + ' free of ' + Z.fmtBytes(i.disk.total) }), el('div', { class: 'meter' }, [el('i', { style: { width: (i.disk.used / i.disk.total * 100) + '%' } })])); }
          else if (Z.fs.usage) usage.append(el('small', { text: 'Preview storage · ' + Z.fmtBytes(Z.fs.usage()) }));
        }).catch(() => {});
      }
      // USB sticks, SD cards and discs (mounted under /run/media/<user>/)
      const drivesBox = el('div', { class: 'fx-drives' });
      let drives = [];
      async function drawDrives() {
        if (!Z.host.real || !Z.host.drives) return;
        try { drives = (await Z.host.drives()).drives || []; } catch (e) { drives = []; }
        drivesBox.innerHTML = '';
        if (!drives.length) return;
        drivesBox.appendChild(el('div', { class: 'fx-sh', text: 'Drives' }));
        drives.forEach((d) => {
          const name = d.name + (d.size ? ' · ' + Z.fmtBytes(d.size) : '');
          const row = el('div', { class: 'fx-drive' });
          const b = el('button', { 'data-p': d.mount || '', title: d.mount ? (Z.fmtBytes(d.free || 0) + ' free') : 'Click to open', html: Z.icon('storage', 20) + '<span>' + Z.esc(name) + '</span>',
            onclick: async () => {
              if (d.mount) return go(d.mount);
              try { const r = await Z.host.drive('mount', d.path); await drawDrives(); if (r.mount) go(r.mount); } catch (er) { toast('Couldn’t open ' + d.name, er); }
            } });
          if (d.mount) dropTarget(b, () => d.mount);
          row.appendChild(b);
          if (d.mount || !d.optical) row.appendChild(el('button', { class: 'fx-eject', title: 'Eject ' + d.name, 'aria-label': 'Eject ' + d.name, html: Z.icon('upload', 18), onclick: () => eject(d) }));
          drivesBox.appendChild(row);
        });
        drivesBox.querySelectorAll('button[data-p]').forEach((b) => b.classList.toggle('on', !!b.dataset.p && b.dataset.p === cwd));
      }
      async function eject(d) {
        if (d.mount && (cwd === d.mount || cwd.startsWith(d.mount + '/'))) await go(home);
        try {
          await Z.host.drive('eject', d.path);
          Z.notify({ title: 'You can now remove ' + d.name, icon: 'storage', appId: 'files' });
        } catch (er) { toast('Couldn’t eject ' + d.name, er); }
        drawDrives();
      }
      const onDrive = (p) => /^\/run\/media\//.test(p);
      function placeBtn(n, p, i) {
        const b = el('button', { 'data-p': p, html: Z.icon(i, 20) + '<span>' + Z.esc(n) + '</span>', onclick: () => go(p) });
        dropTarget(b, () => p);
        return b;
      }

      // ------------------------------------------------------------ navigation
      function parentOf(p) { return p.replace(/\/[^/]+\/?$/, '') || '/'; }
      const join = (d, n) => (d === '/' ? '' : d) + '/' + n;
      async function go(p, noHist, keepSel) {
        let got;
        try { got = await Z.fs.list(p); }
        catch (e) { Z.notify({ title: 'Can’t open folder', body: e.message, icon: 'folder', appId: 'files' }); return; }
        if (!noHist && p !== cwd) { back.push(cwd); fwd.length = 0; }
        const changed = p !== cwd; cwd = p; entries = got;
        if (changed && !keepSel) { sel = new Set(); anchor = -1; focusIdx = -1; search.value = ''; query = ''; }
        bBack.disabled = !back.length; bFwd.disabled = !fwd.length; bUp.disabled = cwd === '/';
        side.querySelectorAll('button[data-p]').forEach((b) => b.classList.toggle('on', b.dataset.p === cwd));
        drawCrumbs();
        win.setTitle((cwd === home ? 'Home' : cwd === TRASH ? 'Trash' : (cwd.split('/').pop() || 'Computer')) + ' · Files');
        render(changed);
      }
      function drawCrumbs() {
        crumbs.innerHTML = '';
        if (cwd === TRASH || cwd.startsWith(TRASH + '/')) {
          crumbs.appendChild(el('button', { html: Z.icon('trash', 16) + 'Trash', onclick: (e) => { e.stopPropagation(); go(TRASH); } }));
          cwd.slice(TRASH.length).split('/').filter(Boolean).forEach((s2, i, arr) => {
            crumbs.appendChild(el('span', { class: 'sep', html: Z.icon('forward', 14) }));
            const to = TRASH + '/' + arr.slice(0, i + 1).join('/');
            crumbs.appendChild(el('button', { text: s2, onclick: (e) => { e.stopPropagation(); go(to); } }));
          });
          return;
        }
        const parts = cwd.split('/').filter(Boolean);
        const inHome = cwd === home || cwd.startsWith(home + '/');
        const start = inHome ? home.split('/').filter(Boolean).length : 0;
        crumbs.appendChild(el('button', { html: inHome ? Z.icon('home', 16) + 'Home' : Z.icon('storage', 16), onclick: (e) => { e.stopPropagation(); go(inHome ? home : '/'); } }));
        parts.slice(start).forEach((s, i) => {
          crumbs.appendChild(el('span', { class: 'sep', html: Z.icon('forward', 14) }));
          const to = '/' + parts.slice(0, start + i + 1).join('/');
          const b = el('button', { text: to === TRASH ? 'Trash' : s, onclick: (e) => { e.stopPropagation(); go(to); } });
          dropTarget(b, () => to);
          crumbs.appendChild(b);
        });
      }
      crumbs.addEventListener('click', () => { pathBox.classList.add('edit'); pathIn.value = cwd; pathIn.focus(); pathIn.select(); });
      pathIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { const v = pathIn.value.trim().replace(/^~/, home); pathBox.classList.remove('edit'); if (v) go(v); }
        if (e.key === 'Escape') pathBox.classList.remove('edit');
      });
      pathIn.addEventListener('blur', () => pathBox.classList.remove('edit'));

      // ------------------------------------------------------------ rendering
      function setView(v) { view = v; Z.store.set('filesView', v); viewBtn.innerHTML = Z.icon(v === 'grid' ? 'apps' : 'note', 20); render(false); }
      function sorted() {
        const q = query.toLowerCase();
        const list2 = entries.filter((e) => (showHidden || !e.name.startsWith('.')) && (!q || e.name.toLowerCase().includes(q)));
        const cmp = { name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }), size: (a, b) => a.size - b.size, mtime: (a, b) => a.mtime - b.mtime, type: (a, b) => kind(a)[1].localeCompare(kind(b)[1]) }[sortKey];
        return list2.sort((a, b) => (b.dir - a.dir) || cmp(a, b) * sortDir || a.name.localeCompare(b.name));
      }
      function drawHead() {
        head.innerHTML = '';
        head.classList.toggle('show', view === 'list');
        if (view !== 'list') return;
        [['name', 'Name'], ['size', 'Size'], ['mtime', 'Modified'], ['type', 'Type']].forEach(([k, l]) => head.appendChild(el('button', { class: 'c-' + k + (sortKey === k ? ' on' : ''), html: Z.esc(l) + (sortKey === k ? Z.icon(sortDir > 0 ? 'up' : 'down', 14) : ''), onclick: () => { if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; Z.store.set('filesSort', k); } render(false); } })));
      }
      function render(animate) {
        shown = sorted();
        drawHead();
        list.className = 'fx-list ' + view;
        list.innerHTML = '';
        trashBar.innerHTML = '';
        if (cwd === TRASH) {
          trashBar.append(el('span', { html: Z.icon('trash', 18) + ' Items in the Trash' }), el('div', { class: 'spacer' }),
            el('button', { class: 'btn text', text: 'Restore selected', onclick: restoreSel }),
            el('button', { class: 'btn tonal', text: 'Empty Trash', onclick: emptyTrash }));
        }
        if (!shown.length) list.appendChild(el('div', { class: 'fx-empty' }, [el('span', { html: Z.icon(query ? 'search' : cwd === TRASH ? 'trash' : 'folder', 52) }), el('div', { text: query ? 'Nothing matches "' + query + '"' : cwd === TRASH ? 'The Trash is empty' : 'This folder is empty' })]));
        const frag = document.createDocumentFragment();
        shown.forEach((e, i) => {
          const [icon, type] = kind(e);
          const thumb = el('span', { class: 'fx-ic ' + (e.dir ? 'dir' : '') + (IMG_EXT.test(e.name) ? ' img' : ''), html: Z.icon(icon, view === 'grid' ? 30 : 20) });
          if (IMG_EXT.test(e.name) && Z.host.real && Z.host.mediaUrl && view === 'grid') { thumb.innerHTML = ''; thumb.appendChild(el('img', { src: Z.host.mediaUrl(e.path), alt: '', loading: 'lazy', draggable: 'false' })); }
          const item = el('div', { class: 'fx-item' + (sel.has(e.path) ? ' sel' : '') + (clip.cut && clip.items.some((c) => c.path === e.path) ? ' cut' : ''), role: 'option', 'aria-selected': String(sel.has(e.path)), draggable: 'true', 'data-i': i, title: e.name,
            style: animate && i < 60 ? { animationDelay: i * 12 + 'ms' } : null },
          view === 'grid' ? [thumb, el('span', { class: 'fx-name', text: e.name })]
            : [el('span', { class: 'c-name' }, [thumb, el('span', { class: 'fx-name', text: e.name })]), el('span', { class: 'c-size', text: e.dir ? '—' : Z.fmtBytes(e.size) }),
              el('span', { class: 'c-mtime', text: e.mtime ? new Date(e.mtime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—' }), el('span', { class: 'c-type', text: type })]);
          if (animate) item.classList.add('in');
          item.addEventListener('mousedown', (ev) => { if (ev.button === 0) clickItem(i, ev); });
          item.addEventListener('click', (ev) => { if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey && sel.size > 1) { sel = new Set([e.path]); anchor = i; paintSel(); } });
          item.addEventListener('dblclick', () => openEntry(e));
          item.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (!sel.has(e.path)) { sel = new Set([e.path]); anchor = i; focusIdx = i; paintSel(); } itemMenu(ev, e); });
          item.addEventListener('dragstart', (ev) => {
            if (!sel.has(e.path)) { sel = new Set([e.path]); paintSel(); }
            ev.dataTransfer.setData('application/x-zurbax-files', JSON.stringify([...sel]));
            ev.dataTransfer.effectAllowed = 'copyMove';
          });
          if (e.dir) dropTarget(item, () => e.path);
          frag.appendChild(item);
        });
        list.appendChild(frag);
        paintSel();
      }
      function paintSel() {
        list.querySelectorAll('.fx-item').forEach((it) => {
          const e = shown[+it.dataset.i]; const on = sel.has(e.path);
          it.classList.toggle('sel', on); it.setAttribute('aria-selected', String(on));
          it.classList.toggle('focus', +it.dataset.i === focusIdx);
        });
        drawStatus(); drawDetails();
      }
      function drawStatus() {
        const items = shown.filter((e) => sel.has(e.path));
        const size = items.reduce((t, e) => t + (e.dir ? 0 : e.size), 0);
        status.textContent = plural(shown.length, 'item') + (items.length ? '  ·  ' + items.length + ' selected' + (size ? ' (' + Z.fmtBytes(size) + ')' : '') : '') + (clip.items.length ? '  ·  ' + clip.items.length + (clip.cut ? ' to move' : ' copied') : '') + (Z.fs.virtual ? '  ·  preview storage' : '');
      }
      async function drawDetails() {
        const items = shown.filter((e) => sel.has(e.path));
        det.innerHTML = '';
        if (items.length !== 1) {
          det.append(el('div', { class: 'fx-det-ic', html: Z.icon(items.length ? 'copy' : 'folder', 56) }),
            el('b', { text: items.length ? plural(items.length, 'item') + ' selected' : (cwd === home ? 'Home' : cwd === TRASH ? 'Trash' : cwd.split('/').pop() || 'Computer') }),
            el('small', { class: 'muted', text: items.length ? Z.fmtBytes(items.reduce((t, e) => t + (e.dir ? 0 : e.size), 0)) : plural(shown.length, 'item') }));
          return;
        }
        const e = items[0]; const [icon, type] = kind(e);
        const pv = el('div', { class: 'fx-det-ic', html: Z.icon(icon, 56) });
        det.append(pv, el('b', { class: 'fx-det-name', text: e.name }));
        const kv = el('dl', { class: 'fx-kv' });
        [['Type', type], ['Size', e.dir ? null : Z.fmtBytes(e.size)], ['Modified', e.mtime ? new Date(e.mtime).toLocaleString() : null], ['Location', parentOf(e.path)]].forEach(([k, v]) => { if (v) kv.append(el('dt', { text: k }), el('dd', { text: v })); });
        det.append(kv);
        if (e.dir) { try { const n = (await Z.fs.list(e.path)).length; kv.append(el('dt', { text: 'Contains' }), el('dd', { text: plural(n, 'item') })); } catch (er) { /* */ } }
        else if (IMG_EXT.test(e.name) && Z.host.mediaUrl && Z.host.mediaUrl(e.path)) { pv.className = 'fx-det-pv'; pv.innerHTML = ''; pv.appendChild(el('img', { src: Z.host.mediaUrl(e.path), alt: '' })); }
        else if (TEXT_EXT.test(e.name) || (Z.fs.virtual && !e.dir)) {
          try { const t = await Z.fs.read(e.path); pv.className = 'fx-det-txt'; pv.textContent = t.slice(0, 1200) || '(empty)'; } catch (er) { /* */ }
        }
        det.append(el('div', { class: 'row', style: { marginTop: '10px', flexWrap: 'wrap' } }, [
          el('button', { class: 'btn tonal', text: 'Open', onclick: () => openEntry(e) }),
          cwd === TRASH ? el('button', { class: 'btn text', text: 'Restore', onclick: restoreSel }) : el('button', { class: 'btn text', text: 'Rename', onclick: () => rename(e) }),
        ]));
      }

      // ------------------------------------------------------------ selection
      function clickItem(i, ev) {
        const e = shown[i];
        if (ev.shiftKey && anchor >= 0) {
          const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)];
          if (!ev.ctrlKey && !ev.metaKey) sel = new Set();
          for (let k = a; k <= b; k++) sel.add(shown[k].path);
        } else if (ev.ctrlKey || ev.metaKey) {
          if (sel.has(e.path)) sel.delete(e.path); else sel.add(e.path);
          anchor = i;
        } else if (!sel.has(e.path)) {
          sel = new Set([e.path]); anchor = i;
        } // clicking an already-selected item keeps the selection so it can be dragged
        focusIdx = i; paintSel(); list.focus({ preventScroll: true });
      }
      list.addEventListener('mousedown', (ev) => { if (ev.target === list && !ev.ctrlKey && !ev.shiftKey) { sel = new Set(); focusIdx = -1; paintSel(); list.focus(); } });
      const selected = () => shown.filter((e) => sel.has(e.path));

      // ------------------------------------------------------------ actions
      // Built-in apps that can open files, as "Open with" choices (saved as zurbax-<app>).
      const BUILTIN = [{ re: IMG_EXT, app: 'photos' }, { re: TEXT_EXT, app: 'notes' }];
      async function openEntry(e, choose) {
        if (e.dir) return go(e.path);
        if (cwd === TRASH) return Z.notify({ title: 'Restore it first', body: 'Items in the Trash can’t be opened.', icon: 'trash' });
        if (WIN_EXT.test(e.name) && !choose) return Z.wm.open('bridge', { path: e.path });
        if (Z.fs.virtual) return Z.wm.open('notes', { path: e.path });
        const own = BUILTIN.filter((b) => b.re.test(e.name) && Z.apps[b.app]).map((b) => ({ id: 'zurbax-' + b.app, name: Z.apps[b.app].name, app: b.app }));
        // archives: Files itself can unpack them (like Windows' "Extract all")
        if (CAN_EXTRACT.test(e.name) && Z.host.real) own.unshift({ id: 'zurbax-extract', name: 'Extract here (Files)', app: 'files', extract: true });
        let h = { mime: null, apps: [], default: null };
        try { h = await Z.fs.handlers(e.path); } catch (er) { /* fall back to the built-in apps */ }
        const all = own.concat(h.apps);
        const run = (a) => a.extract ? extract([e]) : a.app ? Z.wm.open(a.app, { path: e.path })
          : Z.fs.open(e.path, a.id).catch((er) => Z.notify({ title: 'Couldn’t open ' + e.name, body: er.message, icon: 'info' }));
        if (!choose) {
          const d = all.find((a) => a.id === h.default);
          if (d) return run(d);
          if (CAN_EXTRACT.test(e.name)) return extract([e]);
          if (all.length) return run(all[0]);
        }
        if (!all.length) return Z.notify({ title: 'No app can open ' + e.name, body: 'You can find apps for it in the Store.', icon: 'info', appId: 'files' });
        const r = await Z.chooseApp('Open “' + e.name + '” with', all, h.default);
        if (!r) return;
        if (r.always && h.mime) { try { await Z.fs.setDefault(h.mime, r.app.id); } catch (er) { toast('Couldn’t save the default app', er); } }
        run(r.app);
      }
      async function extract(items) {
        for (const e of items) {
          const busy = toast('Extracting ' + e.name + '…');
          try { const r = await Z.fs.extract(e.path); await go(cwd, true); const n = r.path.split('/').pop(); sel = new Set([r.path]); paintSel(); toast('Extracted to “' + n + '”', null, busy.id); }
          catch (er) { toast('Couldn’t extract ' + e.name, er, busy.id); }
        }
      }
      async function compress(items) {
        if (!items.length) return;
        try { const r = await Z.fs.compress(items.map((x) => x.path), items.length === 1 ? items[0].name.replace(/\.[^./]*$/, '') || items[0].name : ''); await go(cwd, true); sel = new Set([r.path]); paintSel(); }
        catch (er) { toast('Couldn’t make the ZIP', er); }
      }
      const CAN_EXTRACT = /\.(zip|tar|tgz|txz|tzst|gz|xz|zst)$/i;
      async function uniqueName(dir, name) {
        const names = new Set((await Z.fs.list(dir)).map((x) => x.name));
        if (!names.has(name)) return name;
        const m = name.match(/^(.*?)(\.[^.]*)?$/); let n = 2;
        while (names.has(m[1] + ' (' + n + ')' + (m[2] || ''))) n++;
        return m[1] + ' (' + n + ')' + (m[2] || '');
      }
      async function newFolder() {
        const n = await uniqueName(cwd, 'New folder');
        try { await Z.fs.mkdir(join(cwd, n)); await go(cwd, true); selectByName(n); rename(shown.find((e) => e.name === n)); } catch (e) { toast('Couldn’t create folder', e); }
      }
      async function newFile() {
        const n = await uniqueName(cwd, 'Untitled.txt');
        try { await Z.fs.write(join(cwd, n), ''); await go(cwd, true); selectByName(n); rename(shown.find((e) => e.name === n)); } catch (e) { toast('Couldn’t create file', e); }
      }
      function selectByName(n) { const i = shown.findIndex((e) => e.name === n); if (i >= 0) { sel = new Set([shown[i].path]); anchor = focusIdx = i; paintSel(); } }
      function rename(e) {
        if (!e) return;
        const i = shown.indexOf(e);
        const item = list.querySelector('.fx-item[data-i="' + i + '"] .fx-name');
        if (!item) return;
        const input = el('input', { class: 'fx-rename', value: e.name, spellcheck: 'false', 'aria-label': 'New name' });
        item.replaceWith(input);
        const dot = e.dir ? -1 : e.name.lastIndexOf('.');
        input.focus(); input.setSelectionRange(0, dot > 0 ? dot : e.name.length);
        let done = false;
        const finish = async (ok) => {
          if (done) return; done = true;
          const v = input.value.trim();
          if (ok && v && v !== e.name) {
            if (/[/\0]/.test(v)) { toast('Names can’t contain “/”'); }
            else { try { await Z.fs.rename(e.path, join(cwd, v)); await go(cwd, true); selectByName(v); return; } catch (er) { toast('Couldn’t rename', er); } }
          }
          render(false);
        };
        input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); });
        input.addEventListener('blur', () => finish(true));
        input.addEventListener('mousedown', (ev) => ev.stopPropagation());
      }
      async function del(permanent) {
        const items = selected(); if (!items.length) return;
        const drive = onDrive(cwd);
        const perm = permanent || drive || cwd === TRASH || cwd.startsWith(TRASH + '/');
        const what = items.length === 1 ? '“' + items[0].name + '”' : items.length + ' items';
        if (perm && !(await Z.confirmDialog('Delete ' + what + ' forever?', drive ? 'Files on a drive don’t go to the Trash. This can’t be undone.' : 'This can’t be undone.', 'Delete'))) return;
        let ok = 0;
        for (const e of items) { try { await Z.fs.remove(e.path, perm); ok++; } catch (er) { toast('Couldn’t delete ' + e.name, er); } }
        sel = new Set(); await go(cwd, true);
        if (ok && !perm) Z.notify({ title: ok + (ok === 1 ? ' item' : ' items') + ' moved to the Trash', icon: 'trash', appId: 'files' });
      }
      async function restoreSel() {
        const items = selected(); if (!items.length) return toast('Select something to restore');
        for (const e of items) { try { await Z.fs.restore(e.path); } catch (er) { toast('Couldn’t restore ' + e.name, er); } }
        sel = new Set(); await go(cwd, true);
        Z.notify({ title: 'Restored ' + items.length + (items.length === 1 ? ' item' : ' items'), icon: 'restart', appId: 'files' });
      }
      async function emptyTrash() {
        if (!(await Z.confirmDialog('Empty the Trash?', 'Everything in the Trash will be deleted forever.', 'Empty Trash'))) return;
        try { await Z.fs.emptyTrash(); } catch (er) { toast('Couldn’t empty the Trash', er); }
        go(cwd, true);
      }
      function copySel(cut) { const items = selected(); if (!items.length) return; clip.items = items.map((e) => ({ path: e.path, name: e.name })); clip.cut = cut; render(false); }
      async function paste(target) {
        const dest = target || cwd;
        if (!clip.items.length) return;
        if (dest === TRASH) return toast('Use Delete to move things to the Trash');
        for (const c of clip.items) {
          try {
            const name = await uniqueName(dest, c.name);
            if (clip.cut) { if (parentOf(c.path) === dest) continue; await Z.fs.rename(c.path, join(dest, name)); }
            else await Z.fs.copy(c.path, join(dest, name));
          } catch (er) { toast('Couldn’t ' + (clip.cut ? 'move ' : 'copy ') + c.name, er); }
        }
        if (clip.cut) clip.items = [];
        await go(cwd, true);
      }
      async function moveOrCopy(paths, dest, copy) {
        if (dest === TRASH) { sel = new Set(paths); return del(false); }
        for (const p of paths) {
          if (p === dest || parentOf(p) === dest && !copy) continue;
          try { const name = await uniqueName(dest, p.split('/').pop()); if (copy) await Z.fs.copy(p, join(dest, name)); else await Z.fs.rename(p, join(dest, name)); }
          catch (er) { toast('Couldn’t ' + (copy ? 'copy ' : 'move ') + p.split('/').pop(), er); }
        }
        go(cwd, true);
      }
      function dropTarget(node, pathFn) {
        node.addEventListener('dragover', (ev) => { if (ev.dataTransfer.types.includes('application/x-zurbax-files')) { ev.preventDefault(); ev.dataTransfer.dropEffect = ev.ctrlKey ? 'copy' : 'move'; node.classList.add('drop'); } });
        node.addEventListener('dragleave', () => node.classList.remove('drop'));
        node.addEventListener('drop', (ev) => {
          node.classList.remove('drop');
          const raw = ev.dataTransfer.getData('application/x-zurbax-files'); if (!raw) return;
          ev.preventDefault(); ev.stopPropagation();
          moveOrCopy(JSON.parse(raw), pathFn(), ev.ctrlKey);
        });
      }
      // import files from the computer (web preview: text files into preview storage)
      const imp = el('input', { type: 'file', multiple: true, style: { display: 'none' } });
      root.appendChild(imp);
      imp.addEventListener('change', async () => {
        for (const f of imp.files) {
          if (f.size > 1048576 || !(f.type.startsWith('text') || TEXT_EXT.test(f.name))) { toast('Only text files under 1 MB can be added in the preview', { message: f.name }); continue; }
          try { await Z.fs.write(join(cwd, await uniqueName(cwd, f.name)), await f.text()); } catch (er) { toast('Couldn’t add ' + f.name, er); }
        }
        imp.value = ''; go(cwd, true);
      });
      list.addEventListener('dragover', (ev) => { if (ev.dataTransfer.types.includes('Files') && Z.fs.virtual) ev.preventDefault(); });
      list.addEventListener('drop', async (ev) => {
        if (!ev.dataTransfer.files.length || !Z.fs.virtual) return;
        ev.preventDefault();
        for (const f of ev.dataTransfer.files) { if (f.size < 1048576) { try { await Z.fs.write(join(cwd, await uniqueName(cwd, f.name)), await f.text()); } catch (er) { /* */ } } }
        go(cwd, true);
      });

      // ------------------------------------------------------------ menus
      function itemMenu(ev, e) {
        const many = sel.size > 1;
        const items = [];
        if (cwd === TRASH) {
          items.push({ icon: 'restart', label: 'Restore', fn: restoreSel }, { icon: 'trash', label: 'Delete forever', fn: () => del(true) });
        } else {
          if (!many) items.push({ icon: 'forward', label: 'Open', fn: () => openEntry(e) });
          if (!many && !e.dir && Z.host.real) items.push({ icon: 'apps', label: 'Open with…', fn: () => openEntry(e, true) });
          if (!many && e.dir) items.push({ icon: 'window', label: 'Open in new window', fn: () => Z.wm.open('files', { path: e.path }) });
          if (!many && WIN_EXT.test(e.name)) items.push({ icon: 'windowsApp', label: 'Check with Bridge', fn: () => Z.wm.open('bridge', { path: e.path }) });
          if (Z.host.real && selected().some((x) => !x.dir && CAN_EXTRACT.test(x.name))) items.push({ icon: 'download', label: 'Extract here', fn: () => extract(selected().filter((x) => !x.dir && CAN_EXTRACT.test(x.name))) });
          if (Z.host.real) items.push({ icon: 'archive', label: 'Compress to ZIP', fn: () => compress(selected()) });
          if (!many && IMG_EXT.test(e.name) && Z.setWallpaperFromUrl && Z.host.mediaUrl(e.path)) items.push({ icon: 'image', label: 'Set as wallpaper', fn: () => Z.setWallpaperFromUrl(Z.host.mediaUrl(e.path)) });
          items.push('-', { icon: 'copy', label: 'Copy', fn: () => copySel(false) }, { icon: 'edit', label: 'Cut', fn: () => copySel(true) });
          if (!many && e.dir && clip.items.length) items.push({ icon: 'download', label: 'Paste into folder', fn: () => paste(e.path) });
          if (!many) items.push({ icon: 'edit', label: 'Rename', fn: () => rename(e) });
          items.push({ icon: 'copy', label: 'Duplicate', fn: async () => { for (const x of selected()) { try { await Z.fs.copy(x.path, join(cwd, await uniqueName(cwd, x.name))); } catch (er) { toast('Couldn’t duplicate', er); } } go(cwd, true); } });
          if (!many && !e.dir) items.push({ icon: 'copy', label: 'Copy path', fn: () => { try { navigator.clipboard.writeText(e.path); } catch (er) { /* */ } } });
          items.push('-', onDrive(cwd) ? { icon: 'trash', label: 'Delete', fn: () => del(true) } : { icon: 'trash', label: 'Move to Trash', fn: () => del(false) });
        }
        Z.showMenu(ev.clientX, ev.clientY, items);
      }
      function bgMenu(ev) {
        const items = cwd === TRASH ? [{ icon: 'trash', label: 'Empty Trash', fn: emptyTrash }] : [
          { icon: 'plus', label: 'New folder', fn: newFolder }, { icon: 'note', label: 'New text file', fn: newFile },
          clip.items.length ? { icon: 'download', label: 'Paste', fn: () => paste() } : null,
          '-', { icon: 'check', label: 'Select all', fn: selectAll },
          { icon: showHidden ? 'check' : 'info', label: showHidden ? 'Hide hidden files' : 'Show hidden files', fn: () => { showHidden = !showHidden; render(false); } },
          { icon: 'terminal', label: 'Open Terminal here', fn: () => Z.wm.open('terminal', { cwd }) },
          { icon: 'refresh', label: 'Refresh', fn: () => go(cwd, true) },
        ].filter(Boolean);
        Z.showMenu(ev.clientX, ev.clientY, items);
      }
      function moreMenu(ev) {
        const r = ev.currentTarget.getBoundingClientRect();
        Z.showMenu(r.left - 150, r.bottom + 6, [
          { icon: 'plus', label: 'New folder', fn: newFolder }, { icon: 'note', label: 'New text file', fn: newFile },
          Z.fs.virtual ? { icon: 'upload', label: 'Add files from your computer', fn: () => imp.click() } : null,
          '-', { icon: showHidden ? 'check' : 'info', label: (showHidden ? 'Hide' : 'Show') + ' hidden files', fn: () => { showHidden = !showHidden; render(false); } },
          { icon: 'apps', label: 'Sort by name', fn: () => { sortKey = 'name'; render(false); } }, { icon: 'storage', label: 'Sort by size', fn: () => { sortKey = 'size'; sortDir = -1; render(false); } },
          { icon: 'clock', label: 'Sort by date', fn: () => { sortKey = 'mtime'; sortDir = -1; render(false); } },
          '-', { icon: 'trash', label: 'Open Trash', fn: () => go(TRASH) },
        ].filter(Boolean));
      }
      list.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.fx-item')) return; ev.preventDefault(); bgMenu(ev); });
      function selectAll() { sel = new Set(shown.map((e) => e.path)); paintSel(); }

      // ------------------------------------------------------------ keyboard
      list.addEventListener('keydown', (ev) => {
        const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
        const cols = view === 'grid' ? Math.max(1, Math.floor(list.clientWidth / 124)) : 1;
        const moveTo = (i) => {
          i = Z.clamp(i, 0, shown.length - 1); if (!shown.length) return;
          if (ev.shiftKey) { if (anchor < 0) anchor = focusIdx < 0 ? i : focusIdx; sel = new Set(); for (let q = Math.min(anchor, i); q <= Math.max(anchor, i); q++) sel.add(shown[q].path); }
          else { sel = new Set([shown[i].path]); anchor = i; }
          focusIdx = i; paintSel();
          const it = list.querySelector('.fx-item[data-i="' + i + '"]'); if (it) it.scrollIntoView({ block: 'nearest' });
        };
        if (k === 'ArrowRight' && view === 'grid') { ev.preventDefault(); moveTo(focusIdx + 1); }
        else if (k === 'ArrowLeft' && view === 'grid') { ev.preventDefault(); moveTo(focusIdx - 1); }
        else if (k === 'ArrowDown') { ev.preventDefault(); moveTo(focusIdx < 0 ? 0 : focusIdx + cols); }
        else if (k === 'ArrowUp') { ev.preventDefault(); moveTo(focusIdx - cols); }
        else if (k === 'Home') { ev.preventDefault(); moveTo(0); }
        else if (k === 'End') { ev.preventDefault(); moveTo(shown.length - 1); }
        else if (k === 'Enter') { const s = selected(); if (s.length === 1) openEntry(s[0]); }
        else if (k === 'Backspace' || (ev.altKey && k === 'ArrowUp')) { ev.preventDefault(); go(parentOf(cwd)); }
        else if (k === 'Delete') { ev.preventDefault(); del(ev.shiftKey); }
        else if (k === 'F2') { ev.preventDefault(); const s = selected(); if (s.length === 1) rename(s[0]); }
        else if (ctrl && k.toLowerCase() === 'a') { ev.preventDefault(); selectAll(); }
        else if (ctrl && k.toLowerCase() === 'c') { ev.preventDefault(); copySel(false); }
        else if (ctrl && k.toLowerCase() === 'x') { ev.preventDefault(); copySel(true); }
        else if (ctrl && k.toLowerCase() === 'v') { ev.preventDefault(); paste(); }
        else if (ctrl && k.toLowerCase() === 'f') { ev.preventDefault(); search.focus(); }
        else if (ctrl && ev.shiftKey && k.toLowerCase() === 'n') { ev.preventDefault(); newFolder(); }
        else if (ctrl && k.toLowerCase() === 'h') { ev.preventDefault(); showHidden = !showHidden; render(false); }
        else if (ev.altKey && k === 'ArrowLeft') { ev.preventDefault(); bBack.click(); }
        else if (ev.altKey && k === 'ArrowRight') { ev.preventDefault(); bFwd.click(); }
        else if (k === 'Escape') { sel = new Set(); paintSel(); }
        else if (k.length === 1 && !ctrl && !ev.altKey) { // type-ahead
          const i = shown.findIndex((e) => e.name.toLowerCase().startsWith(k.toLowerCase())); if (i >= 0) moveTo(i);
        }
      });
      let qt = 0;
      search.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { query = search.value.trim(); render(false); }, 120); });
      search.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { search.value = ''; query = ''; render(false); list.focus(); } if (ev.key === 'ArrowDown') { list.focus(); } });

      function toast(title, e, replaces) { return Z.notify({ title, body: e ? e.message : '', icon: 'folder', appId: 'files', replaces }); }
      const off = Z.on('fs:change', () => go(cwd, true, true));
      win.onClose(off);
      const offD = Z.on('drives:change', async () => {
        await drawDrives();
        // the drive we were looking at was pulled out
        if (onDrive(cwd) && !drives.some((d) => d.mount && (cwd === d.mount || cwd.startsWith(d.mount + '/')))) go(home);
      });
      win.onClose(offD);
      drawSide();
      await go(cwd, true);
      list.focus();
    },
  });
})();

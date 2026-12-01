/* Zurbax OS - Notes (also the text editor for files). */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  Z.registerApp({
    id: 'notes', name: 'Notes', icon: 'note', hue: 50, w: 780, h: 520, keywords: 'text editor write memo',
    async launch(win, args) {
      const home = await Z.fs.home();
      const dir = home + '/Documents/Notes';
      await Z.fs.mkdir(dir).catch(() => {});
      const listEl = el('nav', { class: 'notes-list', 'aria-label': 'Notes' });
      const title = el('input', { placeholder: 'Title', 'aria-label': 'Title', spellcheck: 'false' });
      const text = el('textarea', { placeholder: 'Start writing…', 'aria-label': 'Note text' });
      const saved = el('span', { class: 'muted', style: { fontSize: '.8rem', marginRight: '6px' } });
      win.tools.appendChild(saved);
      win.tools.appendChild(el('button', { class: 'icon-btn', title: 'New note', 'aria-label': 'New note', html: Z.icon('plus', 20), onclick: () => openNote(null) }));
      win.body.appendChild(el('div', { class: 'notes' }, [listEl, el('div', { class: 'notes-edit' }, [title, text])]));
      let path = null, timer = 0, dirty = false;

      async function refreshList() {
        listEl.innerHTML = '';
        let items = [];
        try { items = (await Z.fs.list(dir)).filter((e) => !e.dir).sort((a, b) => b.mtime - a.mtime); } catch (e) { /* */ }
        for (const it of items) {
          const b = el('button', { class: it.path === path ? 'on' : '', onclick: () => openNote(it.path) }, [el('div', { text: it.name.replace(/\.(txt|md)$/, '') }), el('small', { text: new Date(it.mtime).toLocaleString() })]);
          listEl.appendChild(b);
        }
        if (!items.length) listEl.appendChild(el('div', { class: 'muted', style: { padding: '12px' }, text: 'No notes yet' }));
      }
      const external = !!args.path; // editing a file opened from Files
      const exists = (p) => Z.fs.read(p).then(() => true, () => false);
      async function freeName(base) {
        let np = dir + '/' + base + '.md', n = 2;
        while (np !== path && await exists(np)) np = dir + '/' + base + ' ' + (n++) + '.md';
        return np;
      }
      async function save() {
        if (!dirty) return;
        let target = path;
        if (!external) {
          const base = (title.value.trim() || 'Untitled').replace(/[\/\0]/g, '-').slice(0, 80);
          const np = await freeName(base);
          if (path && np !== path) {
            try { await Z.fs.rename(path, np); target = np; } catch (e) { target = path; }
          } else if (!path) target = np;
        }
        try { await Z.fs.write(target, text.value); path = target; dirty = false; saved.textContent = 'Saved'; if (!external) refreshList(); }
        catch (e) { saved.textContent = 'Not saved: ' + e.message; }
      }
      const queue = () => { dirty = true; saved.textContent = 'Editing…'; clearTimeout(timer); timer = setTimeout(save, 700); };
      title.addEventListener('input', queue); text.addEventListener('input', queue);
      async function openNote(p) {
        await save();
        path = p; dirty = false; saved.textContent = '';
        if (p) {
          try { text.value = await Z.fs.read(p); } catch (e) { text.value = ''; Z.notify({ title: 'Couldn’t open', body: e.message }); }
          title.value = p.split('/').pop().replace(/\.(txt|md)$/, '');
        } else { title.value = ''; text.value = ''; setTimeout(() => title.focus(), 30); }
        win.setTitle(p ? p.split('/').pop() + ' · Notes' : 'Notes');
        refreshList();
      }
      win.onClose(() => { clearTimeout(timer); save(); });
      if (external) { listEl.style.display = 'none'; title.readOnly = true; openNote(args.path); } else { refreshList(); openNote(null); }
    },
  });
})();

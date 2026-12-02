/* Zurbax OS shell - file system.
 * Z.fs is async and has the same shape on both backends:
 *   real OS  -> zurbax-hostd (the user's actual home directory)
 *   preview  -> a small virtual disk kept in browser storage
 * Entries: { name, path, dir: bool, size, mtime }
 */
(function () {
  'use strict';
  const Z = window.Z;

  if (Z.host.real) {
    const h = Z.host.fs;
    Z.fs = {
      home: async () => (await h.home()).home,
      list: async (p) => (await h.list(p)).entries,
      read: async (p) => (await h.read(p)).text,
      write: (p, t) => h.write(p, t),
      mkdir: (p) => h.mkdir(p),
      remove: (p, perm) => h.remove(p, perm),
      copy: (p, to) => h.copy(p, to),
      restore: (p) => h.restore(p),
      emptyTrash: () => h.emptyTrash(),
      trash: async () => (await h.home()).home + '/.local/share/Trash/files',
      rename: (p, to) => h.rename(p, to),
      open: (p, app) => h.open(p, app),
      handlers: (p) => h.handlers(p),
      extract: (p) => h.extract(p),
      compress: (ps, n) => h.compress(ps, n),
      setDefault: (m, a) => h.setDefault(m, a),
      join: (a, b) => (a.endsWith('/') ? a : a + '/') + b,
      virtual: false,
    };
    return;
  }

  const HOME = '/home/zurbax';
  const TRASH = HOME + '/.local/share/Trash/files';
  const now = () => Date.now();
  function seed() {
    const d = (children) => ({ dir: true, mtime: now(), children });
    const f = (text) => ({ dir: false, mtime: now(), text });
    return d({
      home: d({
        zurbax: d({
          Desktop: d({}),
          Documents: d({
            'welcome.txt': f('Welcome to Zurbax OS!\n\nThis is the web preview. Files you create here are kept in this browser.\nDownload the ISO from Zurbax ALL to install the real thing.\n'),
            'ideas.md': f('# Ideas\n- Make something chill\n- Try `zfetch` in the Terminal\n- Change the wallpaper in Settings\n'),
          }),
          Downloads: d({}),
          Music: d({}),
          Pictures: d({}),
          Videos: d({}),
          'Windows Apps': d({}),
        }),
      }),
      etc: d({ 'os-release': f('NAME="Zurbax OS"\nID=zurbax\nPRETTY_NAME="Zurbax OS 1.0 (Chill)"\nVERSION_ID=1.0\nHOME_URL="https://zurbax.com/"\n') }),
      tmp: d({}),
    });
  }
  let root = Z.store.get('vfs', null);
  if (!root || !root.dir) { root = seed(); save(); }
  function save() {
    if (!Z.store.set('vfs', root)) Z.notify({ title: 'Storage is full', body: 'Could not save files in this browser.', icon: 'storage' });
  }

  function norm(p) {
    if (!p) return HOME;
    if (p === '~' || p.startsWith('~/')) p = HOME + p.slice(1);
    const parts = [];
    p.split('/').forEach((s) => {
      if (!s || s === '.') return;
      if (s === '..') parts.pop(); else parts.push(s);
    });
    return '/' + parts.join('/');
  }
  function node(p) {
    const parts = norm(p).split('/').filter(Boolean);
    let n = root;
    for (const s of parts) {
      if (!n.dir || !Object.prototype.hasOwnProperty.call(n.children, s)) return null;
      n = n.children[s];
    }
    return n;
  }
  function parent(p) {
    const n = norm(p); const i = n.lastIndexOf('/');
    return { dir: node(n.slice(0, i) || '/'), name: n.slice(i + 1) };
  }
  const fail = (msg) => { throw new Error(msg); };
  function ensureDir(path) {
    let n = root;
    norm(path).split('/').filter(Boolean).forEach((part) => {
      if (!n.children[part]) n.children[part] = { dir: true, mtime: now(), children: {} };
      n = n.children[part];
    });
  }
  const validName = (n) => n && !/[\/\0]/.test(n) && n !== '.' && n !== '..';

  Z.fs = {
    virtual: true,
    norm,
    home: async () => HOME,
    join: (a, b) => norm(a + '/' + b),
    async list(p) {
      const n = node(p);
      if (!n) fail('No such folder: ' + norm(p));
      if (!n.dir) fail('Not a folder: ' + norm(p));
      return Object.keys(n.children).map((k) => {
        const c = n.children[k];
        return { name: k, path: norm(p + '/' + k), dir: !!c.dir, size: c.dir ? 0 : (c.text || '').length, mtime: c.mtime };
      }).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    },
    async stat(p) { const n = node(p); return n ? { dir: !!n.dir, size: n.dir ? 0 : (n.text || '').length, mtime: n.mtime } : null; },
    async read(p) {
      const n = node(p);
      if (!n) fail('No such file: ' + norm(p));
      if (n.dir) fail('Is a folder: ' + norm(p));
      return n.text || '';
    },
    async write(p, text) {
      const { dir, name } = parent(p);
      if (!dir || !dir.dir) fail('Folder does not exist');
      if (!validName(name)) fail('Invalid name');
      const ex = dir.children[name];
      if (ex && ex.dir) fail('Is a folder');
      dir.children[name] = { dir: false, mtime: now(), text: String(text) };
      dir.mtime = now(); save(); Z.emit('fs:change', norm(p));
    },
    async mkdir(p) {
      const { dir, name } = parent(p);
      if (!dir || !dir.dir) fail('Folder does not exist');
      if (!validName(name)) fail('Invalid name');
      if (dir.children[name]) fail('Already exists: ' + name);
      dir.children[name] = { dir: true, mtime: now(), children: {} };
      save(); Z.emit('fs:change', norm(p));
    },
    async remove(p, permanent) {
      const n = norm(p);
      if (n === '/' || n === HOME || n === TRASH) fail('Refusing to remove ' + n);
      const { dir, name } = parent(n);
      if (!dir || !dir.children[name]) fail('No such file: ' + n);
      if (permanent || n.startsWith(TRASH + '/')) { delete dir.children[name]; save(); Z.emit('fs:change', n); return; }
      ensureDir(TRASH);
      const t = node(TRASH);
      let dn = name, k = 1; while (t.children[dn]) dn = name + '.' + (++k);
      const item = dir.children[name]; item.orig = n; item.mtime = now();
      t.children[dn] = item; delete dir.children[name]; save(); Z.emit('fs:change', n);
    },
    async restore(p) {
      const n = norm(p); const { dir, name } = parent(n);
      if (!n.startsWith(TRASH + '/') || !dir || !dir.children[name]) fail('Not in the Trash');
      const item = dir.children[name];
      let dest = item.orig || (HOME + '/' + name), k = 1;
      while (node(dest)) dest = (item.orig || HOME + '/' + name) + ' (' + (++k) + ')';
      const pd = parent(dest); ensureDir(dest.slice(0, dest.lastIndexOf('/')) || '/');
      delete item.orig; parent(dest).dir.children[pd.name] = item; delete dir.children[name]; save(); Z.emit('fs:change', dest);
      return { path: dest };
    },
    async emptyTrash() { const t = node(TRASH); if (t) t.children = {}; save(); Z.emit('fs:change', TRASH); },
    trash: async () => TRASH,
    async copy(p, to) {
      const a = node(p); if (!a) fail('No such file');
      const b = parent(to);
      if (!b.dir || !b.dir.dir) fail('Destination folder does not exist');
      if (b.dir.children[b.name]) fail('Already exists: ' + b.name);
      if (a.dir && (norm(to) + '/').startsWith(norm(p) + '/')) fail('Can’t copy a folder into itself');
      b.dir.children[b.name] = JSON.parse(JSON.stringify(a)); save(); Z.emit('fs:change', norm(to));
    },
    async rename(p, to) {
      const a = parent(p); const b = parent(to);
      if (!a.dir || !a.dir.children[a.name]) fail('No such file');
      if (a.dir.children[a.name].dir && (norm(to) + '/').startsWith(norm(p) + '/')) fail('Can’t move a folder into itself');
      if (!b.dir || !b.dir.dir) fail('Destination folder does not exist');
      if (!validName(b.name)) fail('Invalid name');
      if (b.dir.children[b.name]) fail('Already exists: ' + b.name);
      b.dir.children[b.name] = a.dir.children[a.name];
      delete a.dir.children[a.name]; save(); Z.emit('fs:change', norm(to));
    },
    async open(p) { return { ok: false }; },
    async handlers() { return { mime: null, apps: [], default: null }; },
    async extract() { throw new Error('Available on the installed Zurbax OS'); },
    async compress() { throw new Error('Available on the installed Zurbax OS'); },
    async setDefault() { return { ok: true }; },
    usage() { try { return JSON.stringify(root).length; } catch (e) { return 0; } },
    reset() { root = seed(); save(); Z.emit('fs:change', '/'); },
  };
})();

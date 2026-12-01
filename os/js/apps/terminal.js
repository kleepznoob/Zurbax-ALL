/* Zurbax OS - Terminal.
 * On the real OS this opens the native terminal (foot + bash with the
 * Zurbax commands). In the web preview it is a built-in console that
 * implements the same custom commands against the virtual file system.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  // Original Zurbax logo, shared with the real `zfetch` (see distro tools).
  const LOGO = [
    '  ▄▄▄▄▄▄▄▄▄▄▄▄▄▄  ',
    '  ▀▀▀▀▀▀▀▀▀▀▀█▀▀  ',
    '           ▄█▀    ',
    '         ▄█▀      ',
    '       ▄█▀        ',
    '     ▄█▀          ',
    '   ▄█▀            ',
    '  ▄█▄▄▄▄▄▄▄▄▄▄▄▄  ',
    '  ▀▀▀▀▀▀▀▀▀▀▀▀▀▀  ',
  ];

  Z.registerApp({
    id: 'terminal', name: 'Terminal', icon: 'terminal', hue: 160, w: 760, h: 480,
    get native() { return Z.host.real; }, nativeId: 'terminal', wmClass: 'foot',
    keywords: 'console shell command zfetch bash',
    async launch(win, args) {
      const box = el('div', { class: 'term', role: 'log', 'aria-live': 'polite' });
      win.body.appendChild(box);
      win.body.style.background = '#0d0f14';
      const home = await Z.fs.home();
      let cwd = args.cwd || home;
      const hist = Z.store.get('termHist', []);
      let hIdx = hist.length;
      const user = 'zurbax', host = 'zurbax';
      const prettyPath = (p) => (p === home ? '~' : p.startsWith(home + '/') ? '~' + p.slice(home.length) : p);

      function print(html, cls) { const l = el('div', { class: 'line' + (cls ? ' ' + cls : '') }); l.innerHTML = html; box.insertBefore(l, inLine); return l; }
      const out = (t, cls) => print(Z.esc(t), cls);
      const promptHtml = () => `<span class="p-user">${user}@${host}</span>:<span class="p-path">${Z.esc(prettyPath(cwd))}</span>$ `;

      const inLine = el('div', { class: 'line in-line' });
      const pr = el('span'); const inp = el('input', { 'aria-label': 'Command', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
      inLine.appendChild(pr); inLine.appendChild(inp); box.appendChild(inLine);
      const refreshPrompt = () => { pr.innerHTML = promptHtml(); };
      refreshPrompt();
      box.addEventListener('mouseup', () => { if (!window.getSelection().toString()) inp.focus(); });
      setTimeout(() => inp.focus(), 60);
      const scroll = () => { box.scrollTop = box.scrollHeight; };

      const resolve = (p) => (Z.fs.norm ? Z.fs.norm(p.startsWith('/') || p.startsWith('~') ? p : cwd + '/' + p) : p);

      async function zfetch() {
        const i = await Z.host.sysinfo();
        const ac = 'c-acc c-b';
        const info = [
          `<span class="${ac}">${user}</span>@<span class="${ac}">${host}</span>`,
          '<span class="c-dim">' + '─'.repeat(22) + '</span>',
          ['OS', i.os], ['Kernel', i.kernel], ['Host', i.host], ['Uptime', Z.fmtUptime(i.uptime)], ['Shell', i.shell || 'bash'],
          ['Desktop', 'Zurbax Shell (Pixel style)'], ['Theme', (Z.isDark() ? 'Dark' : 'Light') + ' · hue ' + Z.seedHue() + '°'],
          ['Resolution', i.resolution], ['CPU', i.cpu], ['GPU', i.gpu], ['Memory', i.memTotal ? (i.memUsed ? Z.fmtBytes(i.memUsed) + ' / ' : '') + Z.fmtBytes(i.memTotal) : null],
          ['Apps', String(Object.keys(Z.apps).length)],
          '',
          ['#8ab4ff', '#c58af9', '#f28b82', '#fdd663', '#81c995', '#78d9ec', '#e8eaed', '#5f6368'].map((c) => `<span class="blk" style="background:${c}"></span>`).join(''),
        ].filter((r) => !(Array.isArray(r) && !r[1])).map((r) => Array.isArray(r) ? `<span class="${ac}">${r[0]}</span>: ${Z.esc(r[1])}` : r);
        // Detailed full-colour logo drawn pixel-perfect on a canvas, info beside it.
        const cells = Z.LOGO_CELLS || [];
        const block = el('div', { class: 'line zf' });
        if (cells.length) {
          const cv = el('canvas', { class: 'zf-logo', width: cells[0].length, height: cells.length * 2, 'aria-label': 'Zurbax logo' });
          const g = cv.getContext('2d');
          cells.forEach((row, r) => row.forEach(([ch, fg, bg], c) => {
            const top = ch === '▀' ? fg : (ch === '▄' ? bg : '') || '';
            const bot = ch === '▄' ? fg : (ch === '▀' ? bg : '');
            if (top) { g.fillStyle = top; g.fillRect(c, r * 2, 1, 1); }
            if (bot) { g.fillStyle = bot; g.fillRect(c, r * 2 + 1, 1, 1); }
          }));
          block.appendChild(cv);
        } else {
          block.appendChild(el('pre', { class: 'c-p c-b zf-plain', text: LOGO.join('\n') }));
        }
        const col = el('div', { class: 'zf-info' });
        info.forEach((l) => { const d = el('div'); d.innerHTML = l || '&nbsp;'; col.appendChild(d); });
        block.appendChild(col);
        box.insertBefore(block, inLine);
      }

      const HELP = [
        ['help', 'show this list'], ['zfetch', 'system info with the Zurbax logo (alias: fastfetch, neofetch)'],
        ['ls [dir]', 'list files'], ['cd <dir>', 'change folder'], ['pwd', 'print folder'], ['cat <file>', 'show a file'],
        ['echo <text> [> file]', 'print or write text'], ['mkdir / touch / rm / mv', 'manage files'],
        ['open <app|file>', 'open an app or file'], ['apps', 'list apps'],
        ['zurbax <cmd>', 'system helper: info, theme, wallpaper, update, doctor, clean'],
        ['zbridge <cmd>', 'Windows apps: list, install, run, info'], ['zpkg <cmd>', 'package manager: search, install, remove, list'],
        ['theme dark|light|auto', 'switch theme'], ['wallpaper [n]', 'change wallpaper'],
        ['calc <expr>', 'calculate'], ['notify <text>', 'send a notification'],
        ['date, uptime, whoami, uname, hostname', 'the classics'], ['history, clear', 'terminal helpers'], ['lock, reboot, shutdown', 'power'],
      ];

      const cmds = {
        help() { print('<span class="c-acc c-b">Zurbax console</span> <span class="c-dim">— web preview of the Zurbax OS terminal</span>'); HELP.forEach(([c, d]) => print(`  <span class="c-y">${Z.esc(c.padEnd(30))}</span><span class="c-dim">${Z.esc(d)}</span>`)); },
        zfetch, fastfetch: zfetch, neofetch: zfetch,
        clear() { box.querySelectorAll('.line:not(.in-line)').forEach((l) => l.remove()); },
        pwd() { out(cwd); },
        whoami() { out(user); }, hostname() { out(host); },
        uname(a) { out(a.includes('-a') ? 'Zurbax zurbax 6.x-zurbax #1 SMP PREEMPT x86_64 Zurbax/Linux' : 'Zurbax'); },
        date() { out(new Date().toString()); },
        async uptime() { const i = await Z.host.sysinfo(); out('up ' + Z.fmtUptime(i.uptime)); },
        echo(a, raw) {
          const m = raw.match(/^echo\s+(.*?)\s*(>>?)\s*(\S+)\s*$/);
          if (m) {
            const p = resolve(m[3]); const text = m[1].replace(/^["']|["']$/g, '');
            return (m[2] === '>>' ? Z.fs.read(p).catch(() => '') : Promise.resolve('')).then((prev) => Z.fs.write(p, prev + text + '\n'));
          }
          out(raw.replace(/^echo\s?/, '').replace(/^["']|["']$/g, ''));
        },
        async ls(a) {
          const show = a.includes('-a'); const long = a.includes('-l');
          const target = a.find((x) => !x.startsWith('-'));
          const items = await Z.fs.list(target ? resolve(target) : cwd);
          const vis = items.filter((e) => show || !e.name.startsWith('.'));
          if (long) vis.forEach((e) => print(`${e.dir ? 'd' : '-'}rw-r--r--  ${String(e.size).padStart(7)}  ${new Date(e.mtime).toLocaleDateString()}  ${e.dir ? '<span class="c-acc c-b">' + Z.esc(e.name) + '/</span>' : Z.esc(e.name)}`));
          else print(vis.map((e) => e.dir ? `<span class="c-acc c-b">${Z.esc(e.name)}/</span>` : /\.(exe|msi)$/i.test(e.name) ? `<span class="c-ok">${Z.esc(e.name)}</span>` : Z.esc(e.name)).join('   ') || '<span class="c-dim">(empty)</span>');
        },
        async cd(a) {
          const p = a[0] ? resolve(a[0]) : home;
          const items = await Z.fs.list(p); void items; cwd = p; refreshPrompt();
        },
        async cat(a) { if (!a[0]) throw new Error('cat: missing file'); for (const f of a) out(await Z.fs.read(resolve(f))); },
        async mkdir(a) { if (!a.length) throw new Error('mkdir: missing name'); for (const d of a.filter((x) => !x.startsWith('-'))) await Z.fs.mkdir(resolve(d)); },
        async touch(a) { for (const f of a) { const p = resolve(f); const ex = await Z.fs.read(p).catch(() => null); if (ex === null) await Z.fs.write(p, ''); } },
        async rm(a) { const f = a.filter((x) => !x.startsWith('-')); if (!f.length) throw new Error('rm: missing file'); for (const x of f) await Z.fs.remove(resolve(x)); },
        async mv(a) { if (a.length < 2) throw new Error('mv: need source and destination'); await Z.fs.rename(resolve(a[0]), resolve(a[1])); },
        apps() { Z.appOrder.forEach((id) => print(`  <span class="c-y">${Z.esc(id.padEnd(12))}</span>${Z.esc(Z.apps[id].name)}`)); },
        open(a) {
          if (!a[0]) throw new Error('open: what should I open? Try `apps`');
          if (Z.apps[a[0]]) { Z.wm.open(a[0]); return; }
          const p = resolve(a[0]);
          return Z.fs.list(p).then(() => Z.wm.open('files', { path: p }), () => Z.wm.open('notes', { path: p }));
        },
        theme(a) { if (!['dark', 'light', 'auto'].includes(a[0])) throw new Error('usage: theme dark|light|auto'); Z.settings.set('dark', a[0]); out('Theme set to ' + a[0], 'c-ok'); },
        wallpaper(a) {
          if (!a[0]) { Z.wallpapers.forEach((w, i) => out(`  ${i}  ${w.name}${i === Z.settings.get('wallpaper') ? '  ← current' : ''}`)); return; }
          const n = parseInt(a[0], 10); if (!(n >= 0 && n < Z.wallpapers.length)) throw new Error('wallpaper: pick 0-' + (Z.wallpapers.length - 1));
          Z.settings.set('wallpaper', n); out('Wallpaper: ' + Z.wallpapers[n].name, 'c-ok');
        },
        calc(a, raw) {
          const q = raw.replace(/^calc\s*/, '');
          out(String(Z.calc(q)));
        },
        notify(a, raw) { Z.notify({ title: raw.replace(/^notify\s*/, '') || 'Hello!', icon: 'terminal', appId: 'terminal' }); },
        history() { hist.forEach((h, i) => out(String(i + 1).padStart(4) + '  ' + h)); },
        lock() { Z.lock(); }, reboot() { Z.showPower(); }, shutdown() { Z.showPower(); }, poweroff() { Z.showPower(); },
        exit() { win.close(); },
        sudo(a, raw) { out('[sudo] In the web preview you are already the boss. Running: ' + raw.replace(/^sudo\s+/, ''), 'c-dim'); return run(raw.replace(/^sudo\s+/, ''), true); },
        zurbax(a) {
          const sub = a[0] || 'help';
          if (sub === 'info') return zfetch();
          if (sub === 'theme') return cmds.theme(a.slice(1));
          if (sub === 'wallpaper') return cmds.wallpaper(a.slice(1));
          if (sub === 'update') { out('zurbax update: checking packages…'); setTimeout(() => { out('Everything is up to date. ✓', 'c-ok'); scroll(); }, 700); return; }
          if (sub === 'doctor') {
            [['Display server', true], ['Audio (PipeWire)', true], ['Network', navigator.onLine], ['Windows app support (Bridge)', true], ['Free storage', true]]
              .forEach(([n, ok]) => print(`  ${ok ? '<span class="c-ok">✓</span>' : '<span class="c-err">✗</span>'} ${Z.esc(n)}`));
            return;
          }
          if (sub === 'clean') { out('Cleared caches and temporary files. ✓', 'c-ok'); return; }
          print('<span class="c-acc c-b">zurbax</span> — Zurbax OS system helper\n  info       system information\n  update     update Zurbax OS and apps\n  doctor     check that everything works\n  clean      remove caches and temp files\n  theme      dark | light | auto\n  wallpaper  [n] list or set wallpaper');
        },
        zbridge(a) {
          const sub = a[0] || 'help';
          if (sub === 'list') { out('No Windows apps installed in this preview. On Zurbax OS: zbridge install setup.exe', 'c-dim'); return; }
          if (['install', 'run', 'info'].includes(sub)) { out('zbridge ' + sub + ': opening the Bridge app…', 'c-dim'); Z.wm.open('bridge', a[1] ? { path: resolve(a[1]) } : {}); return; }
          print('<span class="c-acc c-b">zbridge</span> — run Windows apps on Zurbax OS\n  install <setup.exe> [--name N]   install a program into its own bottle\n  run <app|file.exe>              start a program\n  list                            installed Windows apps\n  info <file.exe>                 inspect a Windows program\n  remove <app>                    uninstall an app and its bottle\n  config <app>                    Windows settings for a bottle');
        },
        zpkg(a) {
          const sub = a[0] || 'help';
          if (sub === 'list') { ['zurbax-shell', 'zurbax-tools', 'zinit', 'firefox', 'wine (zurbax-bridge)', 'sway', 'mesa', 'pipewire', 'linux'].forEach((p) => out('  ' + p)); return; }
          if (['install', 'remove', 'search', 'update'].includes(sub)) { out('zpkg ' + sub + ': package management works on the installed Zurbax OS.', 'c-dim'); return; }
          print('<span class="c-acc c-b">zpkg</span> — Zurbax package manager\n  search <name>   find packages\n  install <name>  install a package\n  remove <name>   remove a package\n  update          update everything\n  list            installed packages');
        },
      };

      function parse(line) {
        const out2 = []; let cur = ''; let q = null;
        for (const ch of line) {
          if (q) { if (ch === q) q = null; else cur += ch; }
          else if (ch === '"' || ch === "'") q = ch;
          else if (/\s/.test(ch)) { if (cur) { out2.push(cur); cur = ''; } }
          else cur += ch;
        }
        if (cur) out2.push(cur);
        return out2;
      }

      async function run(line, nested) {
        line = line.trim();
        if (!nested) { print(promptHtml() + Z.esc(line)); if (line) { hist.push(line); if (hist.length > 200) hist.shift(); Z.store.set('termHist', hist); hIdx = hist.length; } }
        if (!line) return;
        for (const part of line.split(/\s*&&\s*/)) {
          const [c, ...a] = parse(part);
          const fn = cmds[c];
          if (!fn) { print(`<span class="c-err">${Z.esc(c)}: command not found</span>. Type <span class="c-y">help</span>.`); return; }
          try { await fn(a, part); } catch (e) { out(e.message, 'c-err'); return; }
        }
      }

      inp.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') { const v = inp.value; inp.value = ''; await run(v); refreshPrompt(); scroll(); }
        else if (e.key === 'ArrowUp') { if (hIdx > 0) { hIdx--; inp.value = hist[hIdx]; } e.preventDefault(); }
        else if (e.key === 'ArrowDown') { if (hIdx < hist.length) { hIdx++; inp.value = hist[hIdx] || ''; } e.preventDefault(); }
        else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); cmds.clear(); }
        else if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) { print(promptHtml() + Z.esc(inp.value) + '^C'); inp.value = ''; scroll(); }
        else if (e.key === 'Tab') {
          e.preventDefault();
          const parts = inp.value.split(/\s+/); const last = parts[parts.length - 1];
          let opts;
          if (parts.length === 1) opts = Object.keys(cmds).filter((c) => c.startsWith(last));
          else {
            const dir = last.includes('/') ? last.slice(0, last.lastIndexOf('/') + 1) : '';
            try { opts = (await Z.fs.list(resolve(dir || '.'))).filter((x) => x.name.startsWith(last.slice(dir.length))).map((x) => dir + x.name + (x.dir ? '/' : '')); } catch (er) { opts = []; }
          }
          if (opts.length === 1) { parts[parts.length - 1] = opts[0]; inp.value = parts.join(' ') + (opts[0].endsWith('/') ? '' : ' '); }
          else if (opts.length > 1) { print(promptHtml() + Z.esc(inp.value)); out(opts.join('   ')); scroll(); }
        }
      });

      print('<span class="c-p c-b">Zurbax OS</span> <span class="c-dim">' + Z.esc(Z.version) + ' — type</span> <span class="c-y">help</span> <span class="c-dim">or</span> <span class="c-y">zfetch</span>');
      if (args.run) { await run(args.run); refreshPrompt(); }
      else { await run('zfetch'); refreshPrompt(); }
      scroll();
    },
  });
})();

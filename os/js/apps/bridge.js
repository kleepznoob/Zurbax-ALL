/* Zurbax OS - Bridge: run Windows apps.
 * Real OS: talks to `zbridge` (Wine with one bottle per app) through hostd.
 * Preview: inspects .exe/.msi files locally (PE header analysis) and
 * explains how they will run on the installed system.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  // ---------------------------------------------------------- PE analysis
  function analyze(buf, name) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    const r = { name, size: buf.byteLength, kind: 'unknown', notes: [] };
    if (u8.length >= 8 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) {
      r.kind = 'msi'; r.arch = 'Windows Installer package'; r.verdict = 'ok';
      r.notes.push('MSI packages are installed with msiexec inside a new bottle.');
      return r;
    }
    if (u8.length < 64 || u8[0] !== 0x4d || u8[1] !== 0x5a) { r.verdict = 'bad'; r.notes.push('Not a Windows program (no MZ header).'); return r; }
    const pe = dv.getUint32(0x3c, true);
    if (pe + 24 > u8.length || dv.getUint32(pe, true) !== 0x00004550) { r.kind = 'dos'; r.arch = 'MS-DOS program'; r.verdict = 'warn'; r.notes.push('16-bit DOS programs need DOSBox, not Bridge.'); return r; }
    const machine = dv.getUint16(pe + 4, true);
    const ts = dv.getUint32(pe + 8, true);
    const ch = dv.getUint16(pe + 22, true);
    const opt = pe + 24;
    const magic = dv.getUint16(opt, true);
    const sub = dv.getUint16(opt + 68, true);
    const ddBase = magic === 0x20b ? opt + 112 : opt + 96;
    const clr = ddBase + 14 * 8 + 4 <= u8.length ? dv.getUint32(ddBase + 14 * 8, true) : 0;
    const arch = { 0x14c: 'x86 (32-bit)', 0x8664: 'x64 (64-bit)', 0xaa64: 'ARM64', 0x1c0: 'ARM', 0x1c4: 'ARM Thumb-2' }[machine] || ('machine 0x' + machine.toString(16));
    r.kind = ch & 0x2000 ? 'dll' : 'exe';
    r.arch = arch;
    r.subsystem = { 2: 'Windows GUI', 3: 'Console', 10: 'EFI application' }[sub] || 'subsystem ' + sub;
    r.dotnet = !!clr;
    if (ts > 0 && ts < 0xf0000000) r.built = new Date(ts * 1000).toLocaleDateString();
    // Installer fingerprinting in the first 2 MB
    const head = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 2 * 1048576)));
    const inst = [['Nullsoft', 'NSIS installer'], ['Inno Setup', 'Inno Setup installer'], ['InstallShield', 'InstallShield installer'], ['WixBurn', 'WiX bundle installer'], ['7zS.sfx', '7-Zip self-extractor'], ['Squirrel', 'Squirrel (auto-updating) installer']].find(([k]) => head.includes(k));
    if (inst) r.installer = inst[1];
    if (machine === 0x14c || machine === 0x8664) {
      r.verdict = 'ok';
      r.notes.push(machine === 0x14c ? '32-bit programs run through Wine’s WoW64 mode. No extra setup needed.' : '64-bit program, runs natively on Zurbax OS.');
    } else { r.verdict = 'bad'; r.notes.push(arch + ' Windows programs are not supported on x86 PCs.'); }
    if (r.dotnet) r.notes.push('.NET program: Bridge sets up Wine Mono automatically the first time.');
    if (r.kind === 'dll') { r.verdict = 'warn'; r.notes.push('This is a library (DLL), not an app you can start.'); }
    if (sub === 3) r.notes.push('Console program: it opens in a Terminal window.');
    if (r.installer) r.notes.push(r.installer + ': Bridge runs it, then adds the installed app to your app list.');
    if (/anticheat|easyanticheat|battleye|vgk\.sys/i.test(head)) { r.verdict = 'warn'; r.notes.push('Kernel anti-cheat detected. Online games with this usually refuse to run outside Windows.'); }
    return r;
  }

  function reportCard(r, actions) {
    const v = { ok: ['ok', 'Should run'], warn: ['warn', 'May not run'], bad: ['', 'Won’t run'] }[r.verdict || 'warn'];
    const kv = el('dl', { class: 'kv', style: { marginTop: '12px' } });
    [['File', r.name], ['Type', r.kind === 'msi' ? 'Installer package (.msi)' : r.installer || (r.kind === 'dll' ? 'Library' : r.kind === 'exe' ? 'Program' : r.kind)],
      ['Architecture', r.arch], ['Interface', r.subsystem], ['Built', r.built], ['.NET', r.dotnet ? 'Yes' : null], ['Size', Z.fmtBytes(r.size)]]
      .forEach(([k, val]) => { if (val) { kv.appendChild(el('dt', { text: k })); kv.appendChild(el('dd', { text: val })); } });
    return el('div', { class: 'card', style: { marginTop: '14px' } }, [
      el('div', { class: 'row' }, [el('span', { class: 'app-icon', style: { width: '44px', height: '44px', '--ah': 200 }, html: Z.icon('windowsApp', 22) }), el('div', { style: { fontSize: '1.1rem', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }, text: r.name }), el('span', { class: 'badge ' + v[0], text: v[1] })]),
      kv,
      el('ul', { style: { margin: '12px 0 0', paddingLeft: '20px', color: 'var(--on-surface-variant)', lineHeight: '1.6', fontSize: '.9rem' } }, r.notes.map((n) => el('li', { text: n }))),
      actions ? el('div', { class: 'row', style: { marginTop: '14px', flexWrap: 'wrap' } }, actions) : null,
    ]);
  }

  Z.registerApp({
    id: 'bridge', name: 'Bridge', icon: 'windowsApp', hue: 200, single: true, w: 760, h: 600, keywords: 'windows exe msi wine apps games compatibility',
    launch(win, args) {
      const pad = el('div', { class: 'app-pad' });
      win.body.appendChild(pad);
      pad.appendChild(el('p', { class: 'muted', style: { margin: '0 0 16px', lineHeight: '1.55' }, html: 'Bridge runs Windows programs on Zurbax OS. Each app lives in its own <b>bottle</b>, a private mini‑Windows, so apps stay separate and are easy to remove.' }));
      const fileIn = el('input', { type: 'file', accept: '.exe,.msi,.dll', style: { display: 'none' } });
      const drop = el('div', { class: 'drop' }, [
        el('span', { class: 'app-icon', style: { width: '64px', height: '64px', '--ah': 200 }, html: Z.icon('upload', 30) }),
        el('div', { style: { fontSize: '1.1rem' }, text: 'Drop a Windows program here' }),
        el('div', { class: 'muted', text: '.exe or .msi. Check if it runs, then install it' }),
        el('div', { class: 'row' }, [el('button', { class: 'btn filled', text: 'Choose file', onclick: () => fileIn.click() }), Z.host.real ? el('button', { class: 'btn tonal', text: 'Browse home folder', onclick: () => Z.wm.open('files', { path: undefined }) }) : null]),
        fileIn,
      ]);
      pad.appendChild(drop);
      const result = el('div'); pad.appendChild(result);
      const installed = el('div'); pad.appendChild(installed);

      async function handleFile(file) {
        const buf = await file.slice(0, Math.min(file.size, 4 * 1048576)).arrayBuffer();
        const r = analyze(buf, file.name); r.size = file.size;
        result.innerHTML = '';
        result.appendChild(reportCard(r, Z.host.real ? null : [el('span', { class: 'muted', style: { fontSize: '.88rem' }, text: 'Install Zurbax OS to run it. Download the ISO from Zurbax ALL.' })]));
        if (Z.host.real) result.appendChild(el('p', { class: 'muted', text: 'To install a file from your computer, save it to your home folder and open it from Files.' }));
      }
      async function handlePath(path) {
        result.innerHTML = '';
        if (!Z.host.real) {
          // preview: the virtual disk holds no real binaries
          result.appendChild(el('div', { class: 'card', style: { marginTop: '14px' }, text: path + ' is a placeholder in the web preview. Choose a real .exe to inspect it.' }));
          return;
        }
        try {
          const r = await Z.host.bridge.info(path);
          const name = el('input', { class: 'field', value: r.suggestedName || r.name.replace(/\.(exe|msi)$/i, ''), style: { maxWidth: '260px' }, 'aria-label': 'App name' });
          result.appendChild(reportCard(r, [
            name,
            el('button', { class: 'btn filled', html: Z.icon('download', 18) + 'Install', onclick: async () => { await Z.host.bridge.install(path, name.value.trim()).then(() => Z.notify({ title: 'Installing ' + name.value, body: 'The installer will open in a moment.', icon: 'windowsApp', appId: 'bridge' }), (e) => Z.notify({ title: 'Install failed', body: e.message })); setTimeout(refresh, 4000); } }),
            el('button', { class: 'btn tonal', html: Z.icon('play', 18) + 'Just run it', onclick: () => Z.host.bridge.run(path).catch((e) => Z.notify({ title: 'Could not start', body: e.message })) }),
          ]));
        } catch (e) { result.appendChild(el('div', { class: 'card', style: { marginTop: '14px' }, text: e.message })); }
      }
      async function refresh() {
        installed.innerHTML = '';
        installed.appendChild(el('h3', { style: { color: 'var(--primary)', fontSize: '.82rem', margin: '22px 4px 8px' }, text: 'Installed Windows apps' }));
        if (!Z.host.real) { installed.appendChild(el('div', { class: 'card muted', text: 'Apps you install on Zurbax OS show up here and in the app list.' })); return; }
        try {
          const r = await Z.host.bridge.list();
          const lst = el('div', { class: 'list' });
          if (!r.apps.length) lst.appendChild(el('div', { class: 'li muted', text: 'Nothing installed yet' }));
          r.apps.forEach((a) => lst.appendChild(el('div', { class: 'li' }, [
            Z.appIcon({ icon: 'windowsApp', hue: 200, img: a.icon }, 36),
            el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: a.name }), el('div', { class: 'li-sub', text: a.bottle + ' · ' + Z.fmtBytes(a.size || 0) })]),
            el('button', { class: 'icon-btn', title: 'Run', html: Z.icon('play', 20), onclick: () => Z.host.bridge.run(a.name) }),
            el('button', { class: 'icon-btn', title: 'Windows settings', html: Z.icon('settings', 20), onclick: () => Z.host.bridge.config(a.name) }),
            el('button', { class: 'icon-btn', title: 'Uninstall', html: Z.icon('trash', 20), onclick: async () => { if (confirm('Remove ' + a.name + ' and its bottle?')) { await Z.host.bridge.remove(a.name).catch((e) => Z.notify({ title: 'Remove failed', body: e.message })); refresh(); } } }),
          ])));
          installed.appendChild(lst);
        } catch (e) { installed.appendChild(el('div', { class: 'card', text: e.message })); }
      }
      fileIn.addEventListener('change', () => { if (fileIn.files[0]) handleFile(fileIn.files[0]); fileIn.value = ''; });
      ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
      drop.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
      win.bridgePath = handlePath;
      if (args.path) handlePath(args.path);
      refresh();
    },
    onArgs(win, args) { if (args.path && win.bridgePath) win.bridgePath(args.path); },
  });
  Z.analyzePE = analyze;
})();

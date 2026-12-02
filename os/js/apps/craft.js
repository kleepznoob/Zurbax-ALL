/* Zurbax OS - Zurbax Craft, a Minecraft launcher.
 * Installations, Fabric + one-click optimisation, mods from Modrinth, saved
 * servers. Playing and Microsoft sign-in go through Prism Launcher (an
 * approved open-source launcher from Flathub) running in the background.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const M = () => Z.host.mc;
  const PRISM = 'org.prismlauncher.PrismLauncher';
  const OPT = ['Sodium', 'Lithium', 'FerriteCore', 'ModernFix', 'EntityCulling', 'ImmediatelyFast'];

  // A small blocky icon generated from the installation's name (original art)
  function blockIcon(seed, size) {
    let h = 0; for (const c of String(seed)) h = (h * 33 + c.charCodeAt(0)) >>> 0;
    const cv = document.createElement('canvas'); cv.width = cv.height = 8;
    const g = cv.getContext('2d');
    const base = h % 360;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      h = (h * 1103515245 + 12345) >>> 0;
      const top = y < 3;
      const l = (top ? 42 : 30) + (h % 14);
      g.fillStyle = top ? `hsl(${(base + 90) % 360} 55% ${l}%)` : `hsl(${(base + 25) % 360} 40% ${l - 6}%)`;
      g.fillRect(x, y, 1, 1);
    }
    const img = el('img', { class: 'cr-icon', alt: '', src: cv.toDataURL(), width: size, height: size });
    return img;
  }

  Z.registerApp({
    id: 'craft', name: 'Zurbax Craft', icon: 'game', hue: 110, w: 1060, h: 680, single: true,
    keywords: 'minecraft launcher mods fabric sodium modrinth servers game',
    launch(win) {
      let tab = 'play', st = { instances: [], servers: [], jobs: {} }, versions = null, poll = 0;
      const nav = el('nav', { class: 'cr-nav', 'aria-label': 'Zurbax Craft' });
      const main = el('section', { class: 'cr-main' });
      win.body.appendChild(el('div', { class: 'cr' }, [nav, main]));
      win.onClose(() => clearTimeout(poll));

      const TABS = [['play', 'Play', 'play'], ['versions', 'Versions', 'storage'], ['mods', 'Mods', 'apps'], ['servers', 'Servers', 'network'], ['notes', 'Patch notes', 'note'], ['settings', 'Settings', 'settings']];
      function drawNav() {
        nav.innerHTML = '';
        nav.appendChild(el('div', { class: 'cr-brand' }, [blockIcon('zurbax', 34), el('div', {}, [el('b', { text: 'Zurbax Craft' }), el('small', { text: 'Minecraft launcher' })])]));
        TABS.forEach(([id, label, icon]) => nav.appendChild(el('button', { class: 'cr-tab' + (tab === id ? ' on' : ''), onclick: () => { tab = id; draw(); } }, [el('span', { html: Z.icon(icon, 20) }), label])));
        nav.appendChild(el('div', { class: 'ch-fill' }));
        nav.appendChild(el('div', { class: 'cr-acct' }, [el('span', { class: 'cr-dot ' + (st.signed_in ? 'ok' : '') }), el('span', { text: st.signed_in ? 'Signed in' : 'Not signed in' })]));
        nav.appendChild(el('small', { class: 'cr-ver', text: 'Zurbax Craft 1.0' }));
      }
      async function refresh() {
        try { st = await M().status(); } catch (e) { /* offline */ }
        draw();
        clearTimeout(poll);
        if (Object.values(st.jobs || {}).some((j) => j.state === 'running')) poll = setTimeout(refresh, 1500);
      }
      const toast = (title, e) => Z.notify({ title, body: e && e.message ? e.message : String(e || ''), icon: 'game', app: 'Zurbax Craft' });

      function draw() {
        drawNav();
        main.innerHTML = '';
        ({ play, versions: create, create, mods, servers, notes, settings })[tab]();
      }
      function hero(title, sub) {
        return el('header', { class: 'cr-hero' }, [el('div', { class: 'cr-hero-art', 'aria-hidden': 'true' }), el('div', { class: 'cr-hero-t' }, [el('h2', { text: title }), el('p', { text: sub })])]);
      }
      function engineBanner() {
        if (st.prism && st.signed_in) return null;
        return el('div', { class: 'cr-banner' }, [
          el('span', { html: Z.icon('info', 20) }),
          el('div', {}, [el('b', { text: !st.prism ? 'One-time setup: install the game engine' : 'Sign in with your Microsoft account' }), el('small', { text: !st.prism ? 'Zurbax Craft plays Minecraft through Prism Launcher (free, open source).' : 'Needed once to play. Your Minecraft account must own the game.' })]),
          el('button', { class: 'btn filled', text: !st.prism ? 'Install' : 'Sign in', onclick: () => { tab = 'settings'; draw(); } }),
        ]);
      }

      // ---- Play: a full scene with one big Play button and a version chooser
      let selected = Z.store.get('craft.selected', null);
      function play() {
        const insts = st.instances;
        if (!insts.find((i) => i.name === selected)) selected = insts[0] ? insts[0].name : null;
        const cur = insts.find((i) => i.name === selected);
        const job = cur && (st.jobs || {})[cur.name];
        const busy = job && job.state === 'running';
        const chooser = el('select', { class: 'cr-choose', 'aria-label': 'Choose a version', onchange: () => { selected = chooser.value; Z.store.set('craft.selected', selected); draw(); } },
          insts.length ? insts.map((i) => el('option', { value: i.name, text: i.name + ' · ' + i.version + (i.loader === 'Fabric' ? ' · Fabric' : ''), selected: i.name === selected })) : [el('option', { text: 'Choose a version' })]);
        let label = 'Play', action = async () => { try { await M().launch(cur.name); Z.notify({ title: 'Starting Minecraft', body: cur.name, icon: 'game', app: 'Zurbax Craft' }); } catch (e) { toast('Couldn’t start', e); } };
        if (!insts.length) { label = 'Choose a version'; action = () => { tab = 'versions'; draw(); }; }
        else if (!st.prism) { label = 'Prepare'; action = () => { tab = 'settings'; draw(); }; }
        else if (!st.signed_in) { label = 'Sign in to play'; action = async () => { try { await M().openPrism(); } catch (e) { toast('Couldn’t open', e); } }; }
        else if (busy) label = 'Preparing…';
        const big = el('button', { class: 'cr-bigplay', disabled: busy, onclick: action }, [el('span', { html: Z.icon(label === 'Play' ? 'play' : label === 'Prepare' ? 'download' : 'forward', 30) }), el('b', { text: label })]);
        main.append(el('section', { class: 'cr-scene' }, [
          el('div', { class: 'cr-scene-art', 'aria-hidden': 'true' }, [el('i', { class: 'sun' }), el('i', { class: 'cloud c1' }), el('i', { class: 'cloud c2' }), el('i', { class: 'hills' }), el('i', { class: 'ground' })]),
          el('div', { class: 'cr-scene-ui' }, [
            el('div', { class: 'cr-scene-title' }, [el('h1', { text: 'Zurbax Craft' }), el('p', { text: cur ? cur.version + ' · ' + cur.loader + (cur.mods.length ? ' · ' + cur.mods.length + ' mods' : '') + ' · ' + Math.round(cur.ram / 1024) + ' GB RAM' : 'Pick a version to get started' })]),
            busy ? el('div', { class: 'cr-job light' }, [el('div', { class: 'ch-spin' }), el('small', { text: job.msg })]) : null,
            el('div', { class: 'cr-playbar' }, [chooser, big]),
          ]),
        ]));
        if (insts.length) {
          const row = el('div', { class: 'cr-row' });
          insts.forEach((inst) => row.appendChild(el('button', { class: 'cr-mini' + (inst.name === selected ? ' on' : ''), onclick: () => { selected = inst.name; Z.store.set('craft.selected', selected); draw(); } }, [blockIcon(inst.name, 40), el('div', {}, [el('b', { text: inst.name }), el('small', { text: inst.version + ' · ' + inst.loader })])])));
          row.appendChild(el('button', { class: 'cr-mini add', onclick: () => { tab = 'versions'; draw(); } }, [el('span', { html: Z.icon('plus', 22) }), el('b', { text: 'Add' })]));
          main.append(el('h3', { class: 'cr-h', text: 'Your installations' }), row);
        }
      }

      // ---- Create
      async function create() {
        main.append(hero('Versions', 'Your installations, and any Minecraft version to add.'));
        if (st.instances.length) {
          const list = el('div', { class: 'cr-vlist' });
          st.instances.forEach((inst) => {
            const job = (st.jobs || {})[inst.name];
            list.appendChild(el('div', { class: 'cr-vrow' }, [blockIcon(inst.name, 40), el('div', { class: 'cr-card-t' }, [el('b', { text: inst.name }), el('div', { class: 'cr-chips' }, [el('span', { class: 'cr-chip', text: inst.version }), el('span', { class: 'cr-chip ' + (inst.loader === 'Fabric' ? 'fab' : ''), text: inst.loader }), el('span', { class: 'cr-chip', text: Math.round(inst.ram / 1024) + ' GB' }), inst.mods.length ? el('span', { class: 'cr-chip', text: inst.mods.length + ' mods' }) : null, job && job.state === 'running' ? el('span', { class: 'cr-chip', text: job.msg }) : null])]),
              el('button', { class: 'btn tonal', text: inst.name === selected ? 'Selected' : 'Use for Play', disabled: inst.name === selected, onclick: () => { selected = inst.name; Z.store.set('craft.selected', selected); tab = 'play'; draw(); } }),
              el('button', { class: 'icon-btn', title: 'Delete', 'aria-label': 'Delete ' + inst.name, html: Z.icon('trash', 20), onclick: async () => { if (await Z.confirmDialog('Delete ' + inst.name + '?', 'Its worlds, mods and settings move to the Trash.', 'Delete')) { st = await M().remove(inst.name); draw(); } } })]));
          });
          main.append(list);
        }
        main.append(el('h3', { class: 'cr-h', text: 'Add a version' }));
        const name = el('input', { class: 'field', maxlength: '40', placeholder: 'My world', value: 'Survival' });
        const ver = el('select', { class: 'field' }, [el('option', { text: 'Loading versions…' })]);
        let loader = 'fabric';
        const seg = el('div', { class: 'seg' });
        const optRow = el('div');
        const ram = el('input', { type: 'range', class: 'zr', min: '2', max: '16', step: '1', value: '4' });
        const ramV = el('b', { text: '4 GB' });
        const paintRam = () => { ram.style.setProperty('--p', ((ram.value - 2) / 14 * 100) + '%'); ramV.textContent = ram.value + ' GB'; };
        ram.addEventListener('input', paintRam); paintRam();
        let optimize = true;
        const optSw = el('input', { type: 'checkbox', class: 'zsw', checked: true, onchange: (e) => { optimize = e.target.checked; } });
        const drawSeg = () => {
          seg.innerHTML = '';
          [['vanilla', 'Vanilla'], ['fabric', 'Fabric (mods)']].forEach(([v, l]) => seg.appendChild(el('button', { class: loader === v ? 'on' : '', text: l, onclick: () => { loader = v; drawSeg(); } })));
          optRow.innerHTML = '';
          if (loader === 'fabric') optRow.appendChild(el('label', { class: 'cr-opt' }, [el('div', {}, [el('b', { text: 'Optimize performance' }), el('small', { text: 'Adds ' + OPT.join(', ') + ' (when available for this version)' })]), optSw]));
        };
        drawSeg();
        const go = el('button', { class: 'btn filled', html: Z.icon('plus', 18) + 'Create', onclick: async () => {
          go.disabled = true;
          try {
            await M().create({ name: name.value.trim(), version: ver.value, loader, ram: +ram.value * 1024, optimize: loader === 'fabric' && optimize, mods: [] });
            selected = name.value.trim(); Z.store.set('craft.selected', selected); tab = 'play'; await refresh();
          } catch (e) { toast('Couldn’t create it', e); go.disabled = false; }
        } });
        main.append(el('div', { class: 'cr-form' }, [
          el('label', { class: 'ch-field' }, [el('span', { text: 'Name' }), name]),
          el('label', { class: 'ch-field' }, [el('span', { text: 'Minecraft version' }), ver]),
          el('div', { class: 'ch-field' }, [el('span', { text: 'Type' }), seg]),
          optRow,
          el('div', { class: 'ch-field' }, [el('span', { text: 'Memory (RAM)' }), el('div', { class: 'cr-ram' }, [ram, ramV])]),
          el('div', { class: 'ch-row' }, [go]),
        ]));
        try {
          versions = versions || await M().versions();
          ver.innerHTML = '';
          versions.releases.forEach((v) => ver.appendChild(el('option', { value: v, text: v + (v === versions.latest ? ' (latest)' : ''), selected: v === versions.latest })));
        } catch (e) { ver.innerHTML = ''; ver.appendChild(el('option', { text: 'Can’t load versions (offline?)' })); }
      }

      // ---- Mods
      let modsFor = null;
      async function mods() {
        const fabric = st.instances.filter((i) => i.loader === 'Fabric');
        main.append(hero('Mods', 'Thousands of free mods from Modrinth. Required extras are added for you.'));
        if (!fabric.length) { main.appendChild(el('div', { class: 'ml-empty' }, [el('span', { html: Z.icon('apps', 34) }), el('div', { text: 'Mods need a Fabric installation.' }), el('button', { class: 'btn tonal', text: 'Create one', onclick: () => { tab = 'versions'; draw(); } })])); return; }
        if (!fabric.find((i) => i.name === modsFor)) modsFor = fabric[0].name;
        const inst = fabric.find((i) => i.name === modsFor);
        const pick = el('select', { class: 'field', onchange: () => { modsFor = pick.value; draw(); } }, fabric.map((i) => el('option', { value: i.name, text: i.name + ' · ' + i.version, selected: i.name === modsFor })));
        const q = el('input', { class: 'field', type: 'search', placeholder: 'Search mods (minimap, shaders, recipes…)' });
        const res = el('div', { class: 'cr-mods' });
        const installed = el('div', { class: 'cr-installed' });
        const drawInstalled = () => {
          installed.innerHTML = '';
          installed.appendChild(el('h4', { text: 'Installed in ' + inst.name + ' (' + inst.mods.length + ')' }));
          inst.mods.forEach((f) => installed.appendChild(el('div', { class: 'cr-imod' }, [el('span', { text: f.replace(/\.jar$/, '') }), el('button', { class: 'icon-btn sm', 'aria-label': 'Remove ' + f, html: Z.icon('close', 16), onclick: async () => { st = await M().removeMod(inst.name, f); draw(); } })])));
        };
        drawInstalled();
        let t = 0;
        const search = async () => {
          res.innerHTML = ''; res.appendChild(el('div', { class: 'ch-spin' }));
          try {
            const r = await M().search(q.value.trim(), inst.version);
            res.innerHTML = '';
            r.hits.forEach((m) => res.appendChild(el('div', { class: 'cr-mod' }, [
              m.icon ? el('img', { src: m.icon, alt: '', loading: 'lazy' }) : el('span', { class: 'cr-mod-ph', html: Z.icon('apps', 22) }),
              el('div', { class: 'cr-mod-t' }, [el('b', { text: m.title }), el('small', { text: m.description }), el('small', { class: 'muted', text: 'by ' + m.author + ' · ' + Intl.NumberFormat(undefined, { notation: 'compact' }).format(m.downloads) + ' downloads' })]),
              el('button', { class: 'btn tonal', text: 'Install', onclick: async (e) => { e.currentTarget.disabled = true; try { await M().addMod(inst.name, m.slug); Z.notify({ title: 'Installing ' + m.title, body: 'into ' + inst.name, icon: 'download', app: 'Zurbax Craft' }); refresh(); } catch (er) { toast('Couldn’t install', er); } } }),
            ])));
            if (!r.hits.length) res.appendChild(el('div', { class: 'muted', text: 'Nothing found for this version.' }));
          } catch (e) { res.innerHTML = ''; res.appendChild(el('div', { class: 'muted', text: e.message })); }
        };
        q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 350); });
        main.append(el('div', { class: 'cr-modbar' }, [pick, q]), el('div', { class: 'cr-modwrap' }, [res, installed]));
        search();
      }

      // ---- Servers
      function servers() {
        main.append(hero('Servers', 'Save your servers and join with one click.'));
        const list = el('div', { class: 'cr-servers' });
        const insts = st.instances;
        const pick = el('select', { class: 'field' }, insts.length ? insts.map((i) => el('option', { value: i.name, text: 'Play with ' + i.name })) : [el('option', { text: 'Create an installation first' })]);
        (st.servers || []).forEach((s, i) => list.appendChild(el('div', { class: 'cr-server' }, [
          blockIcon(s.address, 40),
          el('div', { class: 'cr-card-t' }, [el('b', { text: s.name }), el('small', { class: 'muted', text: s.address })]),
          el('button', { class: 'btn filled', disabled: !insts.length, text: 'Join', onclick: async () => { try { await M().launch(pick.value, s.address); Z.notify({ title: 'Joining ' + s.name, icon: 'game', app: 'Zurbax Craft' }); } catch (e) { toast('Couldn’t join', e); } } }),
          el('button', { class: 'icon-btn', 'aria-label': 'Remove ' + s.name, html: Z.icon('trash', 20), onclick: async () => { const l = st.servers.slice(); l.splice(i, 1); st = await M().servers(l); draw(); } }),
        ])));
        const n = el('input', { class: 'field', placeholder: 'Server name', maxlength: '40' });
        const a = el('input', { class: 'field', placeholder: 'play.example.net', spellcheck: 'false' });
        main.append(pick, list, el('form', { class: 'cr-addsrv', onsubmit: async (e) => {
          e.preventDefault();
          if (!n.value.trim() || !/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(a.value.trim())) { toast('Check the server', new Error('Enter a name and an address like play.example.net or 1.2.3.4:25565')); return; }
          st = await M().servers((st.servers || []).concat([{ name: n.value.trim(), address: a.value.trim() }])); draw();
        } }, [n, a, el('button', { class: 'btn tonal', type: 'submit', html: Z.icon('plus', 18) + 'Add server' })]));
      }

      // ---- Patch notes (Mojang's official notes)
      async function notes() {
        main.append(hero('Patch notes', 'What’s new in each Minecraft version.'));
        const box = el('div', { class: 'cr-notes' }, [el('div', { class: 'ch-spin' })]);
        main.append(box);
        try {
          const r = await M().patchnotes();
          box.innerHTML = '';
          r.notes.forEach((n) => box.appendChild(el('article', { class: 'cr-note' }, [
            n.image ? el('img', { src: n.image, alt: '', loading: 'lazy' }) : el('span', { class: 'cr-mod-ph', html: Z.icon('note', 22) }),
            el('div', {}, [el('div', { class: 'cr-chips' }, [el('span', { class: 'cr-chip ' + (n.type === 'release' ? 'fab' : ''), text: n.type === 'release' ? 'Release' : 'Snapshot' }), el('span', { class: 'muted', style: { fontSize: '.75rem' }, text: new Date(n.date).toLocaleDateString() })]), el('b', { text: n.title }), el('p', { text: n.text })]),
          ])));
        } catch (e) { box.innerHTML = ''; box.appendChild(el('div', { class: 'muted', text: e.message })); }
      }

      // ---- Settings
      function settings() {
        main.append(hero('Settings', 'Account and game engine.'));
        const rows = [];
        rows.push(el('div', { class: 'cr-set' }, [
          el('div', {}, [el('b', { text: 'Game engine (Prism Launcher)' }), el('small', { text: st.prism ? 'Installed. It downloads Java and the game files automatically.' : 'Free and open source, from Flathub. About 60 MB.' })]),
          st.prism ? el('span', { class: 'cr-chip fab', text: 'Installed' }) : el('button', { class: 'btn filled', text: 'Install', onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await Z.host.store.job('install', PRISM); Z.notify({ title: 'Installing the game engine', body: 'This takes a minute.', icon: 'download', app: 'Zurbax Craft' }); const wait = async () => { st = await M().status(); if (st.prism) draw(); else setTimeout(wait, 3000); }; wait(); }
            catch (er) { toast('Couldn’t install', er); }
          } }),
        ]));
        rows.push(el('div', { class: 'cr-set' }, [
          el('div', {}, [el('b', { text: 'Microsoft account' }), el('small', { text: st.signed_in ? 'Signed in. Manage accounts in the engine window.' : 'Sign in once in the engine window: Accounts › Add Microsoft. Your account must own Minecraft.' })]),
          el('button', { class: 'btn tonal', disabled: !st.prism, text: st.signed_in ? 'Manage' : 'Sign in', onclick: async () => { try { await M().openPrism(); setTimeout(refresh, 8000); } catch (e) { toast('Couldn’t open', e); } } }),
        ]));
        rows.push(el('div', { class: 'cr-set' }, [
          el('div', {}, [el('b', { text: 'Performance' }), el('small', { text: 'New installations use tuned Java settings (G1 garbage collector). Turn on Performance mode from the game menu (Super + G) while playing.' })]),
          el('button', { class: 'btn text', text: 'Game menu', onclick: () => Z.shell.showOverlay('game') }),
        ]));
        main.append(el('div', { class: 'cr-sets' }, rows), el('p', { class: 'muted cr-legal', text: 'Minecraft is a trademark of Mojang/Microsoft. Zurbax Craft is not affiliated with them; you need your own copy of the game.' }));
      }

      refresh();
    },
  });
})();

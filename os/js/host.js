/* Zurbax OS shell - host bridge.
 *
 * On an installed / live Zurbax OS the shell page is served by zurbax-hostd,
 * which injects <meta name="zurbax-host" content="TOKEN">. Every API call
 * carries that token, so other web pages cannot drive the host.
 * In a normal browser (the website preview) a simulated host is used.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const meta = document.querySelector('meta[name="zurbax-host"]');
  const token = meta ? meta.content : null;

  async function api(path, body) {
    const res = await fetch('/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: Object.assign({ 'X-Zurbax-Token': token }, body === undefined ? {} : { 'Content-Type': 'application/json' }),
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
    return data;
  }

  const real = {
    mediaUrl: (path) => '/media?t=' + encodeURIComponent(token) + '&path=' + encodeURIComponent(path),
    real: true,
    sysinfo: () => api('sysinfo'),
    dmesg: () => api('dmesg'),
    apps: () => api('apps'),
    launch: (id, args) => api('launch', { id, args: args || [] }),
    windows: () => api('windows'),
    drives: () => api('drives'),
    drive: (action, dev) => api('drives/action', { action, dev }),
    win: (action, id, geom) => api('win', { action, id, geom }),
    yieldTo: (rect) => api('win/yield', { rect }).catch(() => {}),
    overlay: (on) => api('overlay', { on: !!on }).catch(() => {}),
    power: (action) => api('power', { action }),
    volume: (v, muted) => api('volume', { value: v, muted: !!muted }),
    brightness: (v) => api('brightness', { value: v }),
    wifiScan: () => api('wifi/scan'),
    wifiConnect: (ssid, pass) => api('wifi/connect', { ssid, pass }),
    wifiPower: (on) => api('wifi/power', { on: !!on }),
    btPower: (on) => api('bluetooth/power', { on: !!on }),
    btDevices: () => api('bluetooth/devices'),
    btScan: () => api('bluetooth/scan', {}),
    btDevice: (action, mac) => api('bluetooth/device', { action, mac }),
    display: () => api('display'),
    displaySet: (output, mode, scale) => api('display/set', { output, mode, scale }),
    keyboard: () => api('keyboard'),
    keyboardSet: (layout) => api('keyboard/set', { layout }),
    soundOutputs: () => api('sound/outputs'),
    soundOutput: (id) => api('sound/output', { id }),
    timezone: () => api('timezone'),
    timezoneSet: (zone) => api('timezone/set', { zone }),
    fileDefaults: () => api('fs/defaults'),
    clearDefault: (mime) => api('fs/clear_default', { mime }),
    restartShell: () => api('shell/restart', {}),
    auth: (password) => api('auth', { password }),
    lock: (on) => api('lock', { on: !!on }).catch(() => {}),
    fs: {
      list: (path) => api('fs/list', { path }),
      read: (path) => api('fs/read', { path }),
      write: (path, text) => api('fs/write', { path, text }),
      mkdir: (path) => api('fs/mkdir', { path }),
      remove: (path, permanent) => api('fs/remove', { path, permanent: !!permanent }),
      copy: (path, to) => api('fs/copy', { path, to }),
      restore: (path) => api('fs/restore', { path }),
      emptyTrash: () => api('fs/empty_trash', {}),
      rename: (path, to) => api('fs/rename', { path, to }),
      open: (path, app) => api('fs/open', app ? { path, app } : { path }),
      handlers: (path) => api('fs/handlers', { path }),
      extract: (path) => api('fs/extract', { path }),
      compress: (paths, name) => api('fs/compress', { paths, name: name || '' }),
      setDefault: (mime, app) => api('fs/set_default', { mime, app }),
      home: () => api('fs/home'),
    },
    mc: {
      status: () => api('mc/status'),
      versions: () => api('mc/versions'),
      patchnotes: () => api('mc/patchnotes'),
      create: (o) => api('mc/create', o),
      addMod: (name, slug) => api('mc/add_mod', { name, slug }),
      removeMod: (name, file) => api('mc/remove_mod', { name, file }),
      search: (query, version) => api('mc/search', { query, version }),
      launch: (name, server) => api('mc/launch', { name, server: server || '' }),
      remove: (name) => api('mc/delete', { name }),
      servers: (servers) => api('mc/servers', { servers }),
      openPrism: () => api('mc/prism', {}),
    },
    security: {
      status: () => api('security/status'),
      firewall: (on) => api('security/firewall', { on: !!on }),
    },
    game: {
      status: () => api('game/status'),
      record: (on) => api('game/record', { on: !!on }),
      screenshot: () => api('game/screenshot', {}),
      set: (key, on) => api('game/set', { key, on: !!on }),
    },
    mail: {
      account: () => api('mail/account'),
      setAccount: (a) => api('mail/account', a),
      clearAccount: () => api('mail/account/clear', {}),
      folders: () => api('mail/folders', {}),
      list: (folder, page, search) => api('mail/list', { folder, page: page || 0, search: search || '' }),
      message: (folder, uid) => api('mail/message', { folder, uid }),
      attachment: (folder, uid, index) => api('mail/attachment', { folder, uid, index }),
      flag: (folder, uid, seen) => api('mail/flag', { folder, uid, seen: !!seen }),
      move: (folder, uid, to) => api('mail/move', { folder, uid, to }),
      send: (msg) => api('mail/send', msg),
    },
    bridge: {
      list: () => api('bridge/list'),
      info: (path) => api('bridge/info', { path }),
      install: (path, name) => api('bridge/install', { path, name }),
      run: (target) => api('bridge/run', { target }),
      remove: (name) => api('bridge/remove', { name }),
      config: (name) => api('bridge/config', { name }),
    },
    care: (action) => api('care', { action }),
    store: {
      list: (kind) => api('store/list', { kind }),
      search: (query) => api('store/search', { query }),
      app: (id) => api('store/app', { id }),
      installed: () => api('store/installed'),
      job: (action, id) => api('store/job', { action, id }),
      status: (id) => api('store/status?id=' + encodeURIComponent(id || '')),
      launch: (id) => api('store/launch', { id }),
      online: () => api('store/online'),
      batch: (ids) => api('store/batch', { ids }),
    },
    events: (after) => api('events?after=' + (after | 0)),
  };

  // ------------------------------------------------------------ simulated
  const bootTime = Date.now();
  const simApps = [];
  const simGame = { recording: false, since: 0, performance: false, fps: false };
  const sim = {
    real: false,
    mediaUrl: () => null,
    mc: (() => {
      const st = { prism: false, signed_in: false, instances: [], servers: [{ name: 'Hypixel', address: 'mc.hypixel.net' }], jobs: {} };
      const mr = async (path) => { const r = await fetch('https://api.modrinth.com/v2' + path); if (!r.ok) throw new Error('Modrinth answered ' + r.status); return r.json(); };
      return {
        async status() { return JSON.parse(JSON.stringify(st)); },
        async versions() {
          try { const m = await (await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')).json(); return { latest: m.latest.release, releases: m.versions.filter((v) => v.type === 'release').map((v) => v.id).slice(0, 80) }; }
          catch (e) { return { latest: '1.21.4', releases: ['1.21.4', '1.21.1', '1.20.1'] }; }
        },
        async create(o) {
          if (st.instances.find((i) => i.name === o.name)) throw new Error('There’s already an installation called ' + o.name);
          const mods = o.loader === 'fabric' ? (o.optimize ? ['sodium.jar', 'lithium.jar', 'ferrite-core.jar', 'modernfix.jar', 'entityculling.jar', 'immediatelyfast.jar', 'fabric-api.jar'] : []).concat((o.mods || []).map((m) => m + '.jar')) : [];
          st.instances.push({ name: o.name, version: o.version, loader: o.loader === 'fabric' ? 'Fabric' : 'Vanilla', ram: o.ram, mods, played: '' });
          return { ok: true };
        },
        async addMod(name, slug) { const i = st.instances.find((x) => x.name === name); if (i) i.mods.push(slug + '.jar'); return { ok: true }; },
        async removeMod(name, file) { const i = st.instances.find((x) => x.name === name); if (i) i.mods = i.mods.filter((m) => m !== file); return sim.mc.status(); },
        async search(query, version) {
          const facets = [['project_type:mod'], ['categories:fabric']]; if (version) facets.push(['versions:' + version]);
          const r = await mr('/search?' + new URLSearchParams({ query: query || '', limit: '24', facets: JSON.stringify(facets), index: query ? 'relevance' : 'downloads' }));
          return { hits: r.hits.map((h) => ({ slug: h.slug, title: h.title, description: h.description, downloads: h.downloads, icon: h.icon_url || '', author: h.author })) };
        },
        async patchnotes() {
          const d = await (await fetch('https://launchercontent.mojang.com/v2/javaPatchNotes.json')).json();
          return { notes: d.entries.slice(0, 40).map((e) => ({ title: e.title, version: e.version, type: e.type, date: e.date, text: e.shortText, image: e.image && e.image.url ? 'https://launchercontent.mojang.com' + e.image.url : '' })) };
        },
        async launch() { throw new Error('Minecraft runs on the installed Zurbax OS'); },
        async remove(name) { st.instances = st.instances.filter((i) => i.name !== name); return sim.mc.status(); },
        async servers(list) { st.servers = list; return sim.mc.status(); },
        async openPrism() { throw new Error('Available on the installed Zurbax OS'); },
      };
    })(),
    security: {
      async status() { return { firewall: true, ptrace: true, kptr: true, bpf: true, symlinks: true, syncookies: true, live: true, preview: true }; },
      async firewall(on) { return Object.assign(await sim.security.status(), { firewall: !!on }); },
    },
    game: {
      async status() {
        let pads = [];
        try { pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean).map((g) => g.id); } catch (e) { /* */ }
        return Object.assign({}, simGame, { controllers: pads, gpus: ['Browser'], software_render: false, games: [] });
      },
      async record(on) { simGame.recording = !!on; simGame.since = on ? Date.now() / 1000 : 0; return sim.game.status(); },
      async screenshot() { throw new Error('Screenshots work on the installed Zurbax OS'); },
      async set(key, on) { simGame[key] = !!on; return sim.game.status(); },
    },
    async sysinfo() {
      const ua = navigator.userAgent;
      const mem = performance && performance.memory;
      let gpu = 'Browser renderer';
      try {
        const c = document.createElement('canvas').getContext('webgl');
        const d = c && c.getExtension('WEBGL_debug_renderer_info');
        if (d) gpu = c.getParameter(d.UNMASKED_RENDERER_WEBGL);
      } catch (e) { /* ignore */ }
      let battery = null;
      try {
        if (navigator.getBattery) { const b = await navigator.getBattery(); battery = { percent: Math.round(b.level * 100), charging: b.charging }; }
      } catch (e) { /* ignore */ }
      return {
        os: 'Zurbax OS ' + Z.version + ' (web preview)',
        kernel: 'zurbax-web',
        host: (navigator.platform || 'Web') + ' browser',
        cpu: (navigator.hardwareConcurrency || '?') + '-thread CPU',
        cores: navigator.hardwareConcurrency || 1,
        memTotal: (navigator.deviceMemory || 4) * 1073741824,
        memUsed: mem ? mem.usedJSHeapSize : null,
        uptime: Math.floor((Date.now() - bootTime) / 1000),
        gpu,
        shell: 'zsh-z (Zurbax console)',
        resolution: screen.width + 'x' + screen.height,
        browser: /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chromium-based' : 'Web browser',
        battery,
        disk: null,
        packages: Object.keys(Z.apps).length,
      };
    },
    async dmesg() { return { lines: [] }; },
    async apps() { return simApps; },
    async launch(id) { throw new Error('Native apps run on the installed Zurbax OS'); },
    async windows() { return []; },
    async win() { return {}; },
    async overlay() {},
    async power(action) { return { simulated: true, action }; },
    async volume() {}, async brightness() {},
    async wifiScan() {
      return { networks: [
        { ssid: 'Home Wi-Fi', signal: 92, secure: true, connected: true },
        { ssid: 'Cafe Guest', signal: 61, secure: false },
        { ssid: 'Neighbour 5G', signal: 34, secure: true },
      ] };
    },
    async wifiConnect(ssid) { return { ok: true, ssid }; },
    async wifiPower() {},
    async btPower() {},
    async auth() { return { ok: true }; },
    async lock() {},
    fs: null, // the virtual file system (vfs.js) is used instead
    bridge: null, // Bridge app runs analysis locally in preview mode
    async care(action) {
      await new Promise((r) => setTimeout(r, 900));
      if (action === 'doctor') return { checks: [
        { name: 'Display & animations', ok: true, detail: 'Smooth' },
        { name: 'Internet', ok: navigator.onLine, detail: navigator.onLine ? 'Connected' : 'Offline' },
        { name: 'Storage', ok: true, detail: 'Plenty of space' },
        { name: 'Windows app support', ok: true, detail: 'Bridge ready (on installed OS)' },
        { name: 'Updates', ok: true, detail: 'Up to date' },
      ] };
      if (action === 'clean') return { freed: 0, note: 'The web preview has no caches to clean.' };
      if (action === 'update') return { updates: [], note: 'Updates are installed on the real Zurbax OS with zpkg.' };
      return {};
    },
    store: null,
    async events() { return {}; },
  };

  Z.host = token ? real : sim;
  document.documentElement.classList.toggle('host-real', !!token);
})();

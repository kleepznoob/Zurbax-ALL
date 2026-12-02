/* Zurbax OS - Zurbax AI, the assistant on the right edge.
 * It can use the computer through a fixed set of tools (open apps, change
 * settings, work with files, Wi-Fi, captures...). Anything that changes or
 * removes something asks the user first.
 *
 * Claude is called with the official Anthropic SDK (vendor/anthropic-sdk-*.js).
 * Requests go to zurbax-hostd (/anthropic/v1/messages), which adds the user's
 * API key; the key is stored by hostd (0600) and never reaches this page.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const MODEL = 'claude-opus-5-5';

  const SYSTEM = [
    'You are Zurbax AI, the assistant built into Zurbax OS, a desktop operating system.',
    'You can operate this computer with the tools provided: open apps, change settings, browse and edit files in the user’s home folder, manage Wi-Fi, take screenshots and recordings, and more.',
    'Prefer doing the task with tools over explaining how to do it. Call several tools in one turn when they are independent.',
    'Tools that change or delete something ask the user for permission automatically; if the user declines, accept that and do not retry the same action.',
    'Keep replies short and friendly, in plain text (a few short lines; simple lists are fine). Say what you did, not how the tools work.',
    'File paths are absolute; the user’s home folder is given by get_system_info.',
  ].join('\n');

  const obj = (props, req) => ({ type: 'object', properties: props, required: req || Object.keys(props), additionalProperties: false });
  const str = (d) => ({ type: 'string', description: d });
  const SETTING_KEYS = ['dark', 'volume', 'muted', 'brightness', 'wifi', 'bluetooth', 'dnd', 'nightLight', 'animSpeed', 'clock24', 'seedHue', 'largeText', 'autoLock'];

  // name -> { description, input_schema, confirm(input) => text | null, run(input) => result }
  const TOOLS = {
    get_system_info: {
      description: 'Get information about this computer: OS version, CPU, memory, battery, network, home folder, current time.',
      input_schema: obj({}),
      async run() { const i = await Z.host.sysinfo().catch(() => ({})); return Object.assign({ home: await Z.fs.home(), time: new Date().toString(), theme: Z.settings.get('dark') }, i); },
    },
    list_apps: {
      description: 'List the apps that can be opened, with their ids.',
      input_schema: obj({}),
      async run() { return Z.appOrder.filter((id) => Z.apps[id]).map((id) => ({ id, name: Z.apps[id].name })); },
    },
    open_app: {
      description: 'Open an app by id (see list_apps). Optional path for Files or Notes.',
      input_schema: obj({ id: str('App id'), path: { type: ['string', 'null'], description: 'Folder or file to open, or null' } }),
      async run({ id, path }) { if (!Z.apps[id]) throw new Error('No app with id ' + id); Z.wm.open(id, path ? { path } : undefined); return 'Opened ' + Z.apps[id].name; },
    },
    list_windows: {
      description: 'List the open windows.',
      input_schema: obj({}),
      async run() { return Z.wm.list().map((w) => ({ id: w.id, app: w.app.id, title: w.title || w.app.name })); },
    },
    close_window: {
      description: 'Close an open window by its id (from list_windows).',
      input_schema: obj({ id: { type: 'number', description: 'Window id' } }),
      confirm: ({ id }) => { const w = Z.wm.list().find((x) => x.id === id); return 'Close the window “' + (w ? (w.title || w.app.name) : id) + '”?'; },
      async run({ id }) { const w = Z.wm.list().find((x) => x.id === id); if (!w) throw new Error('No such window'); Z.wm.close(w); return 'Closed'; },
    },
    change_setting: {
      description: 'Change a system setting. dark: "auto"|"light"|"dark". volume/brightness: 0-100. muted, wifi, bluetooth, dnd (do not disturb), nightLight, clock24, largeText: true/false. animSpeed: 0, 0.5, 1 or 1.5. seedHue: accent colour hue 0-359. autoLock: minutes (0 = never). Value is given as a string.',
      input_schema: obj({ key: { type: 'string', enum: SETTING_KEYS }, value: str('New value, e.g. "dark", "70", "true"') }),
      async run({ key, value }) {
        const cur = Z.settings.get(key);
        let v = value;
        if (typeof cur === 'boolean') v = /^(true|on|yes|1)$/i.test(value);
        else if (typeof cur === 'number') { v = Number(value); if (!isFinite(v)) throw new Error('Expected a number'); }
        if (key === 'volume' || key === 'brightness') v = Z.clamp(v, key === 'brightness' ? 10 : 0, 100);
        Z.settings.set(key, v);
        if (Z.host.real) {
          if (key === 'volume' || key === 'muted') Z.host.volume(Z.settings.get('volume'), Z.settings.get('muted')).catch(() => {});
          if (key === 'brightness') Z.host.brightness(v).catch(() => {});
          if (key === 'wifi') Z.host.wifiPower(v).catch(() => {});
          if (key === 'bluetooth') Z.host.btPower(v).catch(() => {});
        }
        return key + ' is now ' + JSON.stringify(v);
      },
    },
    set_wallpaper: {
      description: 'Change the wallpaper to one of the built-in ones by number (0-based).',
      input_schema: obj({ index: { type: 'integer', description: 'Wallpaper number' } }),
      async run({ index }) { const n = Z.wallpapers.length; Z.settings.set('wallpaper', ((index % n) + n) % n); return 'Wallpaper ' + index + ' of ' + n; },
    },
    list_files: {
      description: 'List a folder (absolute path, or "~" for the home folder).',
      input_schema: obj({ path: str('Folder path') }),
      async run({ path }) { return (await Z.fs.list(path)).slice(0, 300).map((e) => ({ name: e.name, dir: e.dir, size: e.size })); },
    },
    read_text_file: {
      description: 'Read a text file (up to 60 000 characters).',
      input_schema: obj({ path: str('File path') }),
      async run({ path }) { const t = await Z.fs.read(path); return t.length > 60000 ? t.slice(0, 60000) + '\n[…truncated]' : t; },
    },
    write_text_file: {
      description: 'Create or overwrite a text file.',
      input_schema: obj({ path: str('File path'), text: str('Full file content') }),
      confirm: ({ path, text }) => 'Save ' + text.length + ' characters to ' + path + '? (replaces the file if it exists)',
      async run({ path, text }) { await Z.fs.write(path, text); return 'Saved ' + path; },
    },
    create_folder: {
      description: 'Create a folder.',
      input_schema: obj({ path: str('Folder path') }),
      confirm: ({ path }) => 'Create the folder ' + path + '?',
      async run({ path }) { await Z.fs.mkdir(path); return 'Created ' + path; },
    },
    move_to_trash: {
      description: 'Move a file or folder to the Trash (it can be restored from Files).',
      input_schema: obj({ path: str('File or folder path') }),
      confirm: ({ path }) => 'Move ' + path + ' to the Trash?',
      async run({ path }) { await Z.fs.remove(path, false); return 'Moved to the Trash'; },
    },
    open_url: {
      description: 'Open a web page in Firefox.',
      input_schema: obj({ url: str('https:// URL') }),
      async run({ url }) { if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) links'); Z.openUrl(url); return 'Opened'; },
    },
    wifi_networks: {
      description: 'Scan for Wi-Fi networks.',
      input_schema: obj({}),
      async run() { return (await Z.host.wifiScan()).networks; },
    },
    wifi_connect: {
      description: 'Connect to a Wi-Fi network. Password may be null for open networks.',
      input_schema: obj({ ssid: str('Network name'), password: { type: ['string', 'null'] } }),
      confirm: ({ ssid }) => 'Connect to the Wi-Fi network “' + ssid + '”?',
      async run({ ssid, password }) { await Z.host.wifiConnect(ssid, password || ''); return 'Connecting to ' + ssid; },
    },
    notify: {
      description: 'Show a notification to the user.',
      input_schema: obj({ title: str('Title'), body: str('Text') }),
      async run({ title, body }) { Z.notify({ title, body, icon: 'sparkle', app: 'Zurbax AI' }); return 'Shown'; },
    },
    take_screenshot: {
      description: 'Take a screenshot (saved to Pictures/Screenshots).',
      input_schema: obj({}),
      async run() { return await Z.host.game.screenshot(); },
    },
    screen_recording: {
      description: 'Start or stop recording the screen with sound (saved to Videos/Zurbax Captures).',
      input_schema: obj({ on: { type: 'boolean' } }),
      confirm: ({ on }) => (on ? 'Start recording the screen?' : null),
      async run({ on }) { const s = await Z.host.game.record(on); return s.recording ? 'Recording' : 'Stopped'; },
    },
    performance_mode: {
      description: 'Turn performance (game) mode on or off: full CPU and GPU clocks.',
      input_schema: obj({ on: { type: 'boolean' } }),
      async run({ on }) { await Z.host.game.set('performance', on); return 'Performance mode ' + (on ? 'on' : 'off'); },
    },
    install_app: {
      description: 'Install an app from the Zurbax Store (Flathub) by its Flathub id, e.g. com.valvesoftware.Steam. Use search_store first.',
      input_schema: obj({ id: str('Flathub app id') }),
      confirm: ({ id }) => 'Install ' + id + ' from Flathub?',
      async run({ id }) { await Z.host.store.job('install', id); return 'Installing ' + id + ' (it shows up in the app menu when done)'; },
    },
    search_store: {
      description: 'Search the Zurbax Store (Flathub) for apps.',
      input_schema: obj({ query: str('Search words') }),
      async run({ query }) { const r = await Z.host.store.search(query); return (r.hits || r.apps || r || []).slice(0, 10).map((a) => ({ id: a.app_id || a.id, name: a.name, summary: a.summary })); },
    },
    power: {
      description: 'Lock, sleep, restart or shut down the computer.',
      input_schema: obj({ action: { type: 'string', enum: ['lock', 'suspend', 'reboot', 'poweroff'] } }),
      confirm: ({ action }) => (action === 'lock' ? null : ({ suspend: 'Put the computer to sleep?', reboot: 'Restart the computer?', poweroff: 'Shut down the computer?' })[action]),
      async run({ action }) { if (action === 'lock') { Z.lock(); return 'Locked'; } await Z.host.power(action); return 'OK'; },
    },
  };
  const toolDefs = () => Object.keys(TOOLS).map((name) => ({ name, description: TOOLS[name].description, input_schema: TOOLS[name].input_schema, strict: true }));

  // ------------------------------------------------------------ client
  let client = null;
  function getClient() {
    if (client) return client;
    if (!window.Anthropic) throw new Error('The assistant can’t load.');
    const meta = document.querySelector('meta[name="zurbax-host"]');
    client = new window.Anthropic({
      apiKey: 'added-by-zurbax-hostd', // placeholder: hostd replaces it with the stored key
      baseURL: location.origin + '/anthropic',
      dangerouslyAllowBrowser: true, // safe here: the real key stays in hostd
      defaultHeaders: { 'X-Zurbax-Token': meta ? meta.content : '' },
      maxRetries: 2,
    });
    return client;
  }

  // ------------------------------------------------------------ conversation
  let messages = [];
  let busy = false;
  let ui = {};

  function addBubble(role, text) {
    const b = el('div', { class: 'ai-msg ' + role }, [el('div', { class: 'ai-bub', text })]);
    ui.log.appendChild(b); ui.log.scrollTop = ui.log.scrollHeight;
    return b;
  }
  function addChip(text, ok) {
    const c = el('div', { class: 'ai-chip' + (ok === false ? ' err' : '') }, [el('span', { html: Z.icon(ok === false ? 'close' : 'check', 14) }), el('span', { text })]);
    ui.log.appendChild(c); ui.log.scrollTop = ui.log.scrollHeight;
  }
  function askPermission(text) {
    return new Promise((resolve) => {
      const card = el('div', { class: 'ai-ask' }, [
        el('div', { class: 'ai-ask-t' }, [el('span', { html: Z.icon('shield', 18) }), el('span', { text })]),
        el('div', { class: 'ch-row end' }, [
          el('button', { class: 'btn text', text: 'Don’t allow', onclick: () => done(false) }),
          el('button', { class: 'btn filled', text: 'Allow', onclick: () => done(true) }),
        ]),
      ]);
      function done(v) { card.classList.add('answered'); card.querySelectorAll('button').forEach((b) => { b.disabled = true; }); resolve(v); }
      ui.log.appendChild(card); ui.log.scrollTop = ui.log.scrollHeight;
    });
  }

  async function runTool(block) {
    const t = TOOLS[block.name];
    if (!t) return { type: 'tool_result', tool_use_id: block.id, content: 'Unknown tool', is_error: true };
    try {
      const q = t.confirm ? t.confirm(block.input || {}) : null;
      if (q && !(await askPermission(q))) {
        addChip('Not allowed: ' + block.name.replace(/_/g, ' '), false);
        return { type: 'tool_result', tool_use_id: block.id, content: 'The user declined this action.', is_error: true };
      }
      const out = await t.run(block.input || {});
      addChip(block.name.replace(/_/g, ' '));
      return { type: 'tool_result', tool_use_id: block.id, content: typeof out === 'string' ? out : JSON.stringify(out).slice(0, 100000) };
    } catch (e) {
      addChip(block.name.replace(/_/g, ' ') + ' failed', false);
      return { type: 'tool_result', tool_use_id: block.id, content: 'Error: ' + e.message, is_error: true };
    }
  }

  async function send(text) {
    if (busy || !text.trim()) return;
    busy = true; ui.input.value = ''; ui.send.disabled = true;
    addBubble('user', text);
    messages.push({ role: 'user', content: text });
    const thinking = el('div', { class: 'ai-typing' }, [el('i'), el('i'), el('i')]);
    try {
      const api = getClient();
      for (let step = 0; step < 24; step++) {
        ui.log.appendChild(thinking); ui.log.scrollTop = ui.log.scrollHeight;
        const res = await api.beta.messages.create({
          model: MODEL,
          max_tokens: 16000,
          system: SYSTEM,
          tools: toolDefs(),
          messages,
          output_config: { effort: 'medium' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        });
        thinking.remove();
        messages.push({ role: 'assistant', content: res.content }); // keep every block, thinking included
        const said = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        if (said) addBubble('assistant', said);
        if (res.stop_reason === 'refusal') { addBubble('assistant note', 'I can’t help with that one.'); break; }
        if (res.stop_reason === 'max_tokens') { addBubble('assistant note', '(The reply was cut short.)'); break; }
        if (res.stop_reason === 'pause_turn') continue;
        if (res.stop_reason !== 'tool_use') break;
        const results = [];
        for (const b of res.content) if (b.type === 'tool_use') results.push(await runTool(b));
        messages.push({ role: 'user', content: results }); // all results in one message
      }
    } catch (e) {
      thinking.remove();
      messages.pop(); // drop the unanswered user turn so the history stays valid
      const msg = e && e.status === 401 ? 'Add your Anthropic API key in Settings › AI assistant.' : (e && e.message) || String(e);
      addBubble('assistant note', msg);
    }
    busy = false; ui.send.disabled = false; ui.input.focus();
  }

  // ------------------------------------------------------------ panel
  function suggestions() {
    return el('div', { class: 'ai-sugs' }, ['Make it dark and turn the volume to 30', 'What’s using my memory?', 'Create a folder called Projects in Documents', 'Take a screenshot'].map((s) => el('button', { text: s, onclick: () => send(s) })));
  }
  async function build(side) {
    side.innerHTML = '';
    ui = {};
    side.appendChild(el('div', { class: 'side-head' }, [
      el('span', { class: 'ai-logo', html: Z.icon('sparkle', 18) }),
      el('span', { class: 't', text: 'Zurbax AI' }),
      el('button', { class: 'icon-btn', title: 'New chat', 'aria-label': 'New chat', html: Z.icon('plus', 20), onclick: () => { messages = []; build(side); } }),
      el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', html: Z.icon('close', 20), onclick: () => Z.toggleSide() }),
    ]));
    if (!Z.host.real) {
      side.appendChild(el('div', { class: 'side-body' }, [
        el('div', { class: 'claude-mark', html: Z.icon('sparkle', 44) }),
        el('div', { style: { fontSize: '1.3rem' }, text: 'Zurbax AI' }),
        el('div', { class: 'muted', style: { maxWidth: '320px', lineHeight: '1.55' }, text: 'On Zurbax OS this assistant can open apps, change settings, organise files, connect Wi-Fi and more, powered by Claude. It needs the installed OS, so it isn’t available in the web preview.' }),
        el('button', { class: 'btn tonal', html: Z.icon('upload', 18) + 'Open claude.ai', onclick: () => window.open('https://claude.ai/', '_blank', 'noopener') }),
      ]));
      return;
    }
    const st = await Z.host.ai.status().catch(() => ({ configured: false }));
    if (!st.configured) {
      const key = el('input', { type: 'password', class: 'ai-key', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Anthropic API key' });
      const err = el('div', { class: 'acct-err' });
      side.appendChild(el('div', { class: 'side-body ai-setup' }, [
        el('div', { class: 'claude-mark', html: Z.icon('sparkle', 40) }),
        el('div', { style: { fontSize: '1.25rem' }, text: 'Set up Zurbax AI' }),
        el('div', { class: 'muted', style: { lineHeight: '1.5' }, text: 'Zurbax AI uses Claude. Paste an Anthropic API key from console.anthropic.com. It’s stored only on this computer, readable only by your account, and never shown again.' }),
        key, err,
        el('button', { class: 'btn filled', text: 'Save key', onclick: async () => {
          err.textContent = '';
          try { await Z.host.ai.setKey(key.value); key.value = ''; build(side); } catch (e) { err.textContent = e.message; }
        } }),
        el('button', { class: 'btn text', text: 'Get a key', onclick: () => Z.openUrl('https://console.anthropic.com/settings/keys') }),
      ]));
      return;
    }
    ui.log = el('div', { class: 'ai-log', role: 'log', 'aria-live': 'polite' });
    ui.input = el('textarea', { rows: '1', placeholder: 'Ask Zurbax AI to do something…', 'aria-label': 'Message Zurbax AI' });
    ui.send = el('button', { class: 'ch-send', title: 'Send', 'aria-label': 'Send', html: Z.icon('send', 18), onclick: () => send(ui.input.value) });
    ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ui.input.value); } });
    ui.input.addEventListener('input', () => { ui.input.style.height = 'auto'; ui.input.style.height = Math.min(ui.input.scrollHeight, 160) + 'px'; });
    side.append(ui.log, el('div', { class: 'ai-compose' }, [ui.input, ui.send]));
    if (!messages.length) {
      ui.log.append(el('div', { class: 'ai-hello' }, [el('b', { text: 'Hi! What should I do?' }), el('span', { class: 'muted', text: 'I can open apps, change settings, sort files, connect Wi-Fi and more. I’ll ask before changing anything important.' })]), suggestions());
    } else {
      // redraw the visible history
      messages.forEach((m) => {
        if (typeof m.content === 'string') addBubble(m.role, m.content);
        else if (m.role === 'assistant') { const t = m.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(); if (t) addBubble('assistant', t); }
      });
    }
    setTimeout(() => ui.input && ui.input.focus(), 80);
  }

  Z.assistant = { build };
})();

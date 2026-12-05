/* Zurbax OS - Settings */
(function () {
  'use strict';
  const Z = window.Z;
  const S = Z.settings;
  const el = Z.el;

  const PAGES = [
    ['account', 'Zurbax account', 'user'],
    ['network', 'Network & internet', 'wifi'],
    ['bluetooth', 'Bluetooth & devices', 'bluetooth'],
    ['style', 'Wallpaper & style', 'palette'],
    ['display', 'Display', 'display'],
    ['sound', 'Sound', 'volume'],
    ['motion', 'Animations', 'motion'],
    ['notifications', 'Notifications', 'bell'],
    ['apps', 'Apps & taskbar', 'apps'],
    ['windows', 'Windows apps', 'windowsApp'],
    ['storage', 'Storage', 'storage'],
    ['privacy', 'Privacy & security', 'shield'],
    ['gaming', 'Gaming', 'game'],
    ['power', 'Power & battery', 'battery'],
    ['shortcuts', 'Keyboard shortcuts', 'key'],
    ['access', 'Accessibility', 'access'],
    ['system', 'Time & language', 'clock'],
    ['about', 'About Zurbax OS', 'info'],
  ];

  // ---------------------------------------------------------------- wallpaper picker (Settings + Setup)
  // Downscale a picked image so it fits in storage, and find its main hue.
  function loadPicture(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error('Pick an image file'));
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        const sc = Math.min(1, 1920 / im.naturalWidth, 1200 / im.naturalHeight);
        const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const t = document.createElement('canvas'); t.width = 32; t.height = 18; t.getContext('2d').drawImage(c, 0, 0, 32, 18);
        const d = t.getContext('2d').getImageData(0, 0, 32, 18).data; let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0;
        if (mx !== mn) h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn);
        resolve({ img: c.toDataURL('image/jpeg', 0.85), hue: Math.round((h * 60 + 360) % 360) });
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be opened')); };
      im.src = url;
    });
  }
  Z.wallpaperPicker = function (cols) {
    const grid = el('div', { class: 'wp-grid', style: cols ? { gridTemplateColumns: 'repeat(' + cols + ', 1fr)' } : null });
    const thumbBg = (w) => w.thumb ? `center/cover url("${w.thumb}")` : w.dots ? `radial-gradient(circle, ${w.dots} 1.2px, transparent 1.7px) 0 0 / 12px 12px, ${w.bg[0]}` : `radial-gradient(circle at 15% 20%, ${w.blobs[0]} 0, transparent 55%), radial-gradient(circle at 85% 35%, ${w.blobs[1]} 0, transparent 50%), radial-gradient(circle at 40% 100%, ${w.blobs[2]} 0, transparent 55%), linear-gradient(160deg, ${w.bg[0]}, ${w.bg[1]})`;
    const mark = (t) => grid.querySelectorAll('.wp-thumb').forEach((x) => x.classList.toggle('on', x === t));
    Z.wallpapers.forEach((w, i) => {
      const t = el('button', { class: 'wp-thumb' + (S.get('wallpaper') === i ? ' on' : '') + (w.light ? ' light' : ''), 'aria-label': w.name, style: { background: thumbBg(w) } }, [el('span', { text: w.name })]);
      t.addEventListener('click', () => { S.set('wallpaper', i); mark(t); });
      grid.appendChild(t);
    });
    const file = el('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    const custom = Z.store.get('customWallpaper', null);
    const own = el('button', { class: 'wp-thumb own' + (S.get('wallpaper') === 'custom' ? ' on' : ''), 'aria-label': 'Use your own picture', style: custom ? { background: `center/cover url("${custom.img}")` } : null },
      [el('div', { class: 'own-in', html: Z.icon('image', 26) + '<b>Your picture</b>' })]);
    own.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      try {
        const pic = await loadPicture(f);
        if (!Z.store.set('customWallpaper', pic)) throw new Error('The picture is too big to save. Try a smaller one.');
        own.style.background = `center/cover url("${pic.img}")`;
        S.set('wallpaper', -1); S.set('wallpaper', 'custom'); mark(own);
      } catch (e) { Z.notify({ title: 'Couldn’t use that picture', body: e.message, icon: 'image' }); }
    });
    grid.appendChild(own); grid.appendChild(file);
    return grid;
  };

  // ---------------------------------------------------------------- helpers
  function switchRow(title, sub, key, onChange) {
    const sw = el('span', { class: 'switch' + (S.get(key) ? ' on' : ''), role: 'switch', 'aria-checked': String(!!S.get(key)) });
    const b = el('button', { class: 'li' }, [el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), sub ? el('div', { class: 'li-sub', text: sub }) : null]), sw]);
    b.addEventListener('click', () => {
      const v = !S.get(key); S.set(key, v);
      sw.classList.toggle('on', v); sw.setAttribute('aria-checked', String(v));
      if (onChange) onChange(v);
    });
    return b;
  }
  function segRow(title, sub, key, options) {
    const seg = el('div', { class: 'seg' });
    options.forEach(([val, label]) => {
      const b = el('button', { class: S.get(key) === val ? 'on' : '', text: label, onclick: () => { S.set(key, val); seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } });
      seg.appendChild(b);
    });
    return el('div', { class: 'li' }, [el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), sub ? el('div', { class: 'li-sub', text: sub }) : null]), seg]);
  }
  function sliderRow(title, icon, key, min, max, step) {
    const r = el('input', { type: 'range', class: 'zr', min, max, step: step || 1, value: S.get(key), 'aria-label': title });
    const fill = () => r.style.setProperty('--p', ((r.value - min) / (max - min)) * 100 + '%');
    fill();
    r.addEventListener('input', () => { fill(); S.set(key, +r.value); });
    return el('div', { class: 'li' }, [el('span', { html: Z.icon(icon, 22) }), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title })]), el('div', { style: { flex: '1.4', display: 'flex' } }, [r])]);
  }
  const infoRow = (title, sub, icon, onclick) => el(onclick ? 'button' : 'div', { class: 'li', onclick }, [icon ? el('span', { html: Z.icon(icon, 22) }) : null, el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), sub != null ? el('div', { class: 'li-sub', text: sub }) : null])]);
  const list = (rows) => el('div', { class: 'list' }, rows);
  // A row with a drop-down: options [[value, label]], onChange(value) may return a promise.
  function selectRow(title, sub, icon, options, current, onChange) {
    const sel = el('select', { class: 'field', style: { height: '40px', maxWidth: '280px' }, 'aria-label': title });
    options.forEach(([v, l]) => sel.appendChild(el('option', { value: String(v), text: l })));
    sel.value = String(current);
    let last = sel.value;
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      try { const ok = await onChange(sel.value); if (ok === false) sel.value = last; else last = sel.value; }
      catch (e) { sel.value = last; Z.notify({ title: title, body: e.message, icon: icon || 'info' }); }
      sel.disabled = false;
    });
    return el('div', { class: 'li' }, [icon ? el('span', { html: Z.icon(icon, 22) }) : null, el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), sub ? el('div', { class: 'li-sub', text: sub }) : null]), sel]);
  }
  // Windows-style "Keep these display settings?" that undoes the change after 15 s.
  function keepDialog(revert) {
    return new Promise((resolve) => {
      let n = 15, done = false;
      const p = Z.confirmDialog('Keep these display settings?', 'Going back to the previous settings in ' + n + ' seconds.', 'Keep changes');
      const t = setInterval(() => {
        n--; const msg = document.querySelector('.dialog-wrap.confirm .dialog p'); if (msg) msg.textContent = 'Going back to the previous settings in ' + n + ' seconds.';
        if (n <= 0) { clearInterval(t); const c = document.querySelector('.dialog-wrap.confirm .btn.text'); if (c) c.click(); }
      }, 1000);
      p.then(async (keep) => { clearInterval(t); if (done) return; done = true; if (!keep) await revert(); resolve(keep); });
    });
  }
  const h3 = (t) => el('h3', { text: t });

  // ------------------------------------------------------------------ pages
  const render = {
    network(page) {
      page.appendChild(list([
        switchRow('Wi-Fi', S.get('wifi') ? 'On' : 'Off', 'wifi', (v) => { Z.host.wifiPower(v); scan(); }),
        switchRow('Airplane mode', 'Turns off all wireless radios', 'airplane'),
      ]));
      page.appendChild(h3('Available networks'));
      const nets = el('div', { class: 'list' }, [infoRow('Scanning…', null, 'wifi')]);
      page.appendChild(nets);
      async function scan() {
        if (!S.get('wifi') || S.get('airplane')) { nets.innerHTML = ''; nets.appendChild(infoRow('Wi-Fi is off', null, 'wifiOff')); return; }
        try {
          const r = await Z.host.wifiScan();
          nets.innerHTML = '';
          if (!r.networks.length) nets.appendChild(infoRow('No networks found', 'Wired connections are used automatically', 'network'));
          r.networks.forEach((n) => nets.appendChild(infoRow(n.ssid, (n.connected ? 'Connected · ' : '') + (n.secure ? 'Secured' : 'Open') + ' · ' + n.signal + '%', 'wifi', () => connect(n))));
        } catch (e) { nets.innerHTML = ''; nets.appendChild(infoRow('Could not scan', e.message, 'info')); }
      }
      function connect(n) {
        if (n.connected) return;
        const pass = n.secure ? prompt('Password for "' + n.ssid + '"') : '';
        if (pass === null) return;
        Z.host.wifiConnect(n.ssid, pass).then(() => { Z.notify({ title: 'Connecting to ' + n.ssid, icon: 'wifi' }); setTimeout(scan, 3000); })
          .catch((e) => Z.notify({ title: 'Could not connect', body: e.message, icon: 'wifiOff' }));
      }
      scan();
      page.appendChild(h3('Wired'));
      page.appendChild(list([infoRow('Ethernet', 'Connects automatically when a cable is plugged in', 'network')]));
    },

    style(page) {
      page.appendChild(Z.wallpaperPicker());
      page.appendChild(h3('Colours'));
      page.appendChild(list([switchRow('Colours from wallpaper', 'Pick the system accent from the wallpaper', 'seedFromWallpaper', () => sw.style.opacity = S.get('seedFromWallpaper') ? .4 : 1)]));
      const sw = el('div', { class: 'swatches', style: { padding: '14px 4px', opacity: S.get('seedFromWallpaper') ? .4 : 1, transition: 'opacity .3s' } });
      // the accent: the one colour the monochrome design uses (badges, the running dot...)
      [[2, 'Signal red'], [24, 'Orange'], [48, 'Zurbax yellow'], [140, 'Green'], [190, 'Cyan'], [215, 'Blue'], [265, 'Violet'], [320, 'Pink']].forEach(([h, name]) => {
        const b = el('button', { title: name, class: 'swatch' + (!S.get('seedFromWallpaper') && S.get('seedHue') === h ? ' on' : ''), 'aria-label': name, style: { background: `radial-gradient(circle, hsl(${h} 84% 55%) 0 38%, var(--sc3) 40%)` } });
        b.addEventListener('click', () => { S.set('seedFromWallpaper', false); S.set('seedHue', h); sw.style.opacity = 1; sw.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b)); });
        sw.appendChild(b);
      });
      page.appendChild(sw);
      page.appendChild(list([
        segRow('Theme', 'Auto follows your system', 'dark', [['light', 'Light'], ['auto', 'Auto'], ['dark', 'Dark']]),
        segRow('Colour intensity', null, 'accentChroma', [[0.6, 'Calm'], [1, 'Normal'], [1.3, 'Vivid']]),
        switchRow('Monochrome icons', 'App icons in black and white, like the rest of the system', 'themedIcons'),
        switchRow('Live wallpaper', 'Slow drifting colours. Pauses when a window is maximised', 'liveWallpaper'),
        switchRow('Desktop shortcuts', null, 'desktopIcons'),
      ]));
    },

    display(page) {
      page.appendChild(list([
        sliderRow('Brightness', 'brightness', 'brightness', 10, 100),
        switchRow('Night Light', 'Warmer colours to help you sleep', 'nightLight'),
        segRow('Dark theme', null, 'dark', [['light', 'Off'], ['auto', 'Auto'], ['dark', 'On']]),
      ]));
      const dpr = window.devicePixelRatio || 1;
      if (!Z.host.real) {
        page.appendChild(h3('Screen'));
        page.appendChild(list([
          infoRow('Resolution', Math.round(screen.width * dpr) + ' × ' + Math.round(screen.height * dpr), 'display'),
          infoRow('Scale', Math.round(dpr * 100) + '%', 'display'),
        ]));
        return;
      }
      const box = el('div');
      page.appendChild(box);
      const draw = async () => {
        let info;
        try { info = await Z.host.display(); } catch (e) { box.innerHTML = ''; box.appendChild(list([infoRow('Couldn’t read the screens', e.message, 'info')])); return; }
        box.innerHTML = '';
        info.outputs.forEach((o) => {
          box.appendChild(h3(info.outputs.length > 1 ? o.label : 'Screen'));
          const modes = o.modes.map((m) => [m.id, m.w + ' × ' + m.h + ' · ' + m.hz + ' Hz']);
          if (o.mode && !modes.some((m) => m[0] === o.mode)) modes.unshift([o.mode, o.mode.replace(/@.*/, '').replace('x', ' × ')]);
          const scales = [[1, '100%'], [1.25, '125%'], [1.5, '150%'], [1.75, '175%'], [2, '200%']];
          if (!scales.some((x) => x[0] === o.scale)) scales.push([o.scale, Math.round(o.scale * 100) + '%']);
          box.appendChild(list([
            selectRow('Resolution', 'Your screen’s best setting is first', 'display', modes, o.mode, async (v) => {
              const old = o.mode; await Z.host.displaySet(o.name, v, null);
              const keep = await keepDialog(() => Z.host.displaySet(o.name, old, null));
              draw(); return keep;
            }),
            selectRow('Scale', 'Makes text, apps and the desktop bigger', 'display', scales, o.scale, async (v) => {
              const old = o.scale; await Z.host.displaySet(o.name, null, +v);
              const keep = await keepDialog(() => Z.host.displaySet(o.name, null, old));
              draw(); return keep;
            }),
          ]));
        });
      };
      draw();
    },

    sound(page) {
      page.appendChild(list([
        sliderRow('Volume', 'volume', 'volume', 0, 100),
        switchRow('Mute', null, 'muted'),
      ]));
      if (Z.host.real) {
        const out = el('div');
        page.appendChild(h3('Output'));
        page.appendChild(out);
        Z.host.soundOutputs().then((r) => {
          const outs = r.outputs || [];
          if (!outs.length) { out.appendChild(list([infoRow('No speakers or headphones found', null, 'volume')])); return; }
          const cur = (outs.find((o) => o.default) || outs[0]).id;
          out.appendChild(list([selectRow('Play sound through', null, 'volume', outs.map((o) => [o.id, o.name]), cur, (v) => Z.host.soundOutput(+v))]));
        }).catch((e) => out.appendChild(list([infoRow('Couldn’t read the sound devices', e.message, 'info')])));
      }
      page.appendChild(h3('Test'));
      page.appendChild(list([infoRow('Play a test chime', 'Uses your default output', 'play', () => chime())]));
    },

    motion(page) {
      page.appendChild(el('p', { class: 'muted', style: { margin: '0 4px 14px' }, text: 'Zurbax animates only position, scale and opacity so it stays smooth even on older computers.' }));
      page.appendChild(list([
        segRow('Animation speed', null, 'animSpeed', [[0, 'Off'], [0.5, 'Fast'], [1, 'Normal'], [1.5, 'Relaxed']]),
        switchRow('Live wallpaper', null, 'liveWallpaper'),
      ]));
      const demo = el('div', { class: 'card', style: { marginTop: '14px', display: 'flex', alignItems: 'center', gap: '16px' } });
      const ball = el('div', { style: { width: '48px', height: '48px', borderRadius: '50%', background: 'var(--primary)', transition: 'transform var(--d-xl) var(--ease-spring)' } });
      let side = false;
      demo.appendChild(el('button', { class: 'btn tonal', text: 'Try it', onclick: () => { side = !side; ball.style.transform = side ? 'translateX(220px) scale(1.2)' : 'none'; } }));
      demo.appendChild(ball);
      page.appendChild(demo);
    },

    notifications(page) {
      page.appendChild(list([
        switchRow('Do Not Disturb', 'Silences pop-ups. They still go to the notification shade', 'dnd'),
        infoRow('Send a test notification', null, 'bell', () => Z.notify({ title: 'Hello from Zurbax', body: 'Notifications look like this.', icon: 'sparkle' })),
      ]));
    },

    apps(page) {
      page.appendChild(list([
        switchRow('Auto-hide taskbar', 'Hide when a window touches it', 'dockAutohide'),
      ]));
      page.appendChild(h3('Pinned to the taskbar'));
      const box = el('div', { class: 'list' });
      const draw = () => {
        box.innerHTML = '';
        Z.appOrder.map((id) => Z.apps[id]).filter((a) => !a.hidden).forEach((a) => {
          const on = S.get('pinned').includes(a.id);
          const sw = el('span', { class: 'switch' + (on ? ' on' : '') });
          box.appendChild(el('button', { class: 'li', onclick: () => {
            const p = S.get('pinned'); S.set('pinned', on ? p.filter((x) => x !== a.id) : p.concat(a.id)); draw();
          } }, [Z.appIcon(a, 36), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: a.name }), el('div', { class: 'li-sub', text: a.native ? 'Linux app' : 'Zurbax app' })]), sw]));
        });
      };
      draw();
      page.appendChild(box);
      if (Z.host.real) {
        page.appendChild(h3('Default apps'));
        const defs = el('div', { class: 'list' });
        page.appendChild(defs);
        const drawDefs = (r) => {
          defs.innerHTML = '';
          if (!r.defaults.length) { defs.appendChild(infoRow('No default apps chosen yet', 'In Files, right-click a file › Open with… › Always use this app', 'apps')); return; }
          r.defaults.forEach((d) => defs.appendChild(el('div', { class: 'li' }, [
            el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: d.name }), el('div', { class: 'li-sub', text: d.mime })]),
            el('button', { class: 'btn text', text: 'Reset', onclick: () => Z.host.clearDefault(d.mime).then(drawDefs) }),
          ])));
        };
        Z.host.fileDefaults().then(drawDefs).catch(() => {});
      }
    },

    bluetooth(page) {
      page.appendChild(list([switchRow('Bluetooth', null, 'bluetooth', (v) => Z.host.real && Z.host.btPower(v).then(() => setTimeout(refresh, 800)).catch((e) => Z.notify({ title: 'Bluetooth', body: e.message, icon: 'bluetooth' })))]));
      if (!Z.host.real) return;
      const head = el('h3', { text: 'Devices' });
      const devs = el('div', { class: 'list' });
      const scanBtn = el('button', { class: 'btn tonal', html: Z.icon('refresh', 18) + 'Add device', onclick: async () => {
        scanBtn.disabled = true; scanBtn.lastChild.textContent = 'Looking for devices…';
        try { draw(await Z.host.btScan()); } catch (e) { Z.notify({ title: 'Bluetooth', body: e.message, icon: 'bluetooth' }); }
        scanBtn.disabled = false; scanBtn.lastChild.textContent = 'Add device';
      } });
      page.append(head, devs, el('p', { class: 'muted', style: { margin: '10px 4px' }, text: 'Put your headphones, mouse or controller in pairing mode, then press Add device and click it in the list.' }), scanBtn);
      function draw(r) {
        devs.innerHTML = '';
        if (!r.available) { devs.appendChild(infoRow('No Bluetooth adapter found', null, 'bluetooth')); scanBtn.style.display = 'none'; return; }
        if (!r.powered) { devs.appendChild(infoRow('Bluetooth is off', null, 'bluetooth')); return; }
        if (!r.devices.length) devs.appendChild(infoRow('No devices yet', null, 'bluetooth'));
        r.devices.forEach((d) => {
          const act = async (a, label) => {
            Z.notify({ title: label + ' ' + d.name + '…', icon: 'bluetooth' });
            try { draw(await Z.host.btDevice(a, d.mac)); } catch (e) { Z.notify({ title: 'Bluetooth', body: e.message, icon: 'bluetooth' }); }
          };
          devs.appendChild(el('div', { class: 'li' }, [
            el('span', { html: Z.icon('bluetooth', 22) }),
            el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: d.name }), el('div', { class: 'li-sub', text: d.connected ? 'Connected' : d.paired ? 'Paired' : 'Not paired' })]),
            d.connected ? el('button', { class: 'btn text', text: 'Disconnect', onclick: () => act('disconnect', 'Disconnecting') })
              : el('button', { class: 'btn tonal', text: d.paired ? 'Connect' : 'Pair', onclick: () => act('connect', d.paired ? 'Connecting' : 'Pairing with') }),
            d.paired ? el('button', { class: 'btn text', text: 'Remove', onclick: () => act('remove', 'Removing') }) : null,
          ]));
        });
      }
      const refresh = () => Z.host.btDevices().then(draw).catch(() => {});
      refresh();
    },

    windows(page) {
      page.appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [el('span', { class: 'app-icon', style: { width: '48px', height: '48px', '--ah': 200 }, html: Z.icon('windowsApp', 24) }), el('div', {}, [el('div', { style: { fontSize: '1.1rem' }, text: 'Zurbax Bridge' }), el('div', { class: 'muted', text: 'Checks Windows programs (.exe, .msi)' })])]),
        el('p', { class: 'muted', style: { lineHeight: '1.6' }, text: 'Running Windows programs needs Wine, which is not included in this version of Zurbax OS. Bridge can still check an .exe or .msi and tell you whether it would run.' }),
        el('button', { class: 'btn filled', html: Z.icon('bridge', 18) + 'Open Bridge', onclick: () => Z.wm.open('bridge') }),
      ]));
    },

    async storage(page) {
      const card = el('div', { class: 'card' }, [el('div', { class: 'muted', text: 'Measuring…' })]);
      page.appendChild(card);
      let used = 0, total = 0, label = '';
      if (Z.host.real) {
        try { const i = await Z.host.sysinfo(); if (i.disk) { used = i.disk.used; total = i.disk.total; label = 'System disk'; } } catch (e) { /* */ }
      } else if (navigator.storage && navigator.storage.estimate) {
        try { const e = await navigator.storage.estimate(); used = e.usage || Z.fs.usage(); total = e.quota || 0; label = 'Browser storage for the preview'; } catch (e) { /* */ }
      }
      card.innerHTML = '';
      card.appendChild(el('div', { style: { fontSize: '1.6rem' }, text: Z.fmtBytes(used) + ' used' }));
      card.appendChild(el('div', { class: 'muted', style: { margin: '4px 0 12px' }, text: total ? 'of ' + Z.fmtBytes(total) + ' · ' + label : label }));
      card.appendChild(el('div', { class: 'meter' }, [el('i', { style: { width: (total ? Math.max(1, used / total * 100) : 2) + '%' } })]));
      page.appendChild(list([infoRow('Free up space', 'Open Zurbax Care', 'broom', () => Z.wm.open('care'))]));
    },

    access(page) {
      page.appendChild(list([
        switchRow('Larger text', 'Makes all text about 12% bigger', 'largeText'),
        switchRow('High contrast text', null, 'highContrast'),
        segRow('Animations', 'Turn off if motion bothers you', 'animSpeed', [[0, 'Off'], [1, 'On']]),
      ]));
      page.appendChild(h3('Keyboard shortcuts'));
      const keys = [['Super', 'Open apps'], ['Ctrl + Space', 'Search apps'], ['Ctrl + Alt + T', 'Terminal'], ['Super + E', 'Files'], ['Super + I', 'Settings'], ['Super + A', 'Quick settings'], ['Super + L', 'Lock'], ['Super + D', 'Show desktop'], ['Super + ↑ / ↓', 'Maximize / minimize'], ['Alt + W', 'Close window'], ['Alt + `', 'Switch windows']];
      page.appendChild(list(keys.map(([k, d]) => infoRow(d, k))));
    },

    system(page) {
      const name = el('input', { class: 'field', value: S.get('userName'), 'aria-label': 'Your name' });
      name.addEventListener('change', () => S.set('userName', name.value.trim().slice(0, 40) || 'Zurbax User'));
      page.appendChild(el('div', { class: 'card' }, [el('div', { class: 'muted', style: { marginBottom: '8px' }, text: 'Your name' }), name]));
      page.appendChild(h3('Date & time'));
      page.appendChild(list([
        switchRow('Use 24-hour format', null, 'clock24'),
        switchRow('Show seconds in the status bar', null, 'showSeconds'),
        switchRow('Lock screen on start', null, 'lockOnStart'),
      ]));
      if (Z.host.real) {
        const tzBox = el('div'); page.appendChild(tzBox);
        Z.host.timezone().then((r) => {
          tzBox.appendChild(list([selectRow('Time zone', null, 'clock', r.zones.map((z) => [z, z.replace(/_/g, ' ')]), r.zone, async (v) => {
            await Z.host.timezoneSet(v);  // the clock follows within a few seconds
          })]));
        }).catch(() => {});
        page.appendChild(h3('Keyboard'));
        const kbBox = el('div'); page.appendChild(kbBox);
        Z.host.keyboard().then((r) => {
          kbBox.appendChild(list([selectRow('Keyboard layout', 'Takes effect right away', 'key', r.layouts.map((l) => [l.id, l.name]), r.layout, (v) => Z.host.keyboardSet(v))]));
        }).catch(() => {});
      }
      page.appendChild(h3('Reset'));
      page.appendChild(list([infoRow('Reset all settings', 'Wallpaper, colours, taskbar and preferences', 'restart', () => {
        Z.confirmDialog('Reset all settings?', 'Wallpaper, colours, taskbar and preferences go back to how they were at the start.', 'Reset').then((ok) => { if (ok) { S.replace({ welcomed: true }); Z.notify({ title: 'Settings reset', icon: 'restart' }); } });
      })]));
    },

    async about(page) {
      page.appendChild(el('div', { class: 'about-hero' }, [
        el('div', { class: 'hero-mark', html: Z.logoSVG(72) }),
        el('div', {}, [el('div', { class: 'big', text: 'Zurbax OS' }), el('div', { text: 'Version ' + Z.version + (Z.host.real ? '' : ' · web preview') })]),
      ]));
      const kv = el('dl', { class: 'kv card', style: { marginTop: '12px' } });
      page.appendChild(kv);
      try {
        const i = await Z.host.sysinfo();
        const rows = [['Operating system', i.os], ['Kernel', i.kernel], ['Computer', i.host], ['Processor', i.cpu], ['Memory', i.memTotal ? Z.fmtBytes(i.memTotal) : '—'], ['Graphics', i.gpu], ['Resolution', i.resolution], ['Uptime', fmtUp(i.uptime)]];
        if (i.disk) rows.push(['Disk', Z.fmtBytes(i.disk.used) + ' / ' + Z.fmtBytes(i.disk.total)]);
        rows.forEach(([k, v]) => { if (v) { kv.appendChild(el('dt', { text: k })); kv.appendChild(el('dd', { text: String(v) })); } });
      } catch (e) { kv.appendChild(el('dd', { text: 'Could not read system info: ' + e.message })); }
      page.appendChild(el('p', { class: 'muted', style: { fontSize: '.82rem', lineHeight: '1.6', margin: '14px 4px' }, text: 'Zurbax OS is an independent system built from source on the Linux kernel. Interface font: Google Sans Flex (SIL Open Font License). Firefox is a trademark of the Mozilla Foundation. Windows is a trademark of Microsoft.' }));
    },
  };

  function fmtUp(s) {
    if (s == null) return null;
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return (d ? d + 'd ' : '') + (h ? h + 'h ' : '') + m + 'm';
  }
  Z.fmtUptime = fmtUp;

  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC();
      [523.25, 659.25, 783.99].forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        const t = ac.currentTime + i * 0.12; const v = (S.get('muted') ? 0 : S.get('volume') / 100) * 0.25;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.start(t); o.stop(t + 0.65);
      });
      setTimeout(() => ac.close(), 1200);
    } catch (e) { /* no audio */ }
  }

  // ---------------------------------------------------------------- extra pages
  const okRow = (ok, title, sub) => el('div', { class: 'li' }, [el('span', { class: 'sec-dot ' + (ok ? 'ok' : 'warn'), html: Z.icon(ok ? 'check' : 'info', 18) }), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), el('div', { class: 'li-sub', text: sub })])]);
  const realSwitch = (title, sub, on, fn) => {
    const sw = el('span', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on) });
    const b = el('button', { class: 'li' }, [el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: title }), el('div', { class: 'li-sub', text: sub })]), sw]);
    b.addEventListener('click', async () => {
      const v = !sw.classList.contains('on'); b.disabled = true;
      try { await fn(v); sw.classList.toggle('on', v); sw.setAttribute('aria-checked', String(v)); }
      catch (e) { Z.notify({ title: title, body: e.message, icon: 'info' }); }
      b.disabled = false;
    });
    return b;
  };
  Object.assign(render, {
    account(p) {
      const draw = () => {
        p.querySelectorAll('.acct-area').forEach((x) => x.remove());
        const area = el('div', { class: 'acct-area' });
        const st = Z.account.state;
        if (st.user) {
          const pr = st.profile || {};
          area.append(list([
            infoRow(pr.display_name || Z.account.username(), '@' + Z.account.username() + ' · signed in', 'user'),
            infoRow('Open Zurbax Chat', 'Servers, friends and messages', 'chat', () => Z.chat.open()),
            infoRow('Sign out', 'You can sign back in any time', 'logout', async () => { await Z.account.signOut(); draw(); }),
          ]));
        } else {
          area.append(el('p', { class: 'muted', text: 'One free account for Zurbax Chat and everything coming next. Just a username and a password.' }), Z.accountForm({ onDone: draw }));
        }
        p.appendChild(area);
      };
      draw();
    },
    async privacy(p) {
      const box = el('div');
      p.appendChild(box);
      const draw = (st) => {
        box.innerHTML = '';
        const all = st.firewall && st.ptrace && st.kptr && st.bpf && st.symlinks;
        box.append(
          el('div', { class: 'sec-hero ' + (all ? 'ok' : 'warn') }, [el('span', { html: Z.icon('shield', 34) }), el('div', {}, [el('b', { text: all ? 'Your computer is protected' : 'Some protection is off' }), el('div', { class: 'li-sub', text: st.preview ? 'Web preview: these show what the installed OS does.' : 'Firewall, kernel hardening and sandboxed apps.' })])]),
          el('h3', { class: 'sec-h', text: 'Protection' }),
          list([
            realSwitch('Firewall', 'Block every incoming connection this computer didn’t ask for', st.firewall, async (on) => draw(await Z.host.security.firewall(on))),
            okRow(st.ptrace && st.kptr, 'Process isolation', 'Apps can’t read each other’s memory or kernel addresses'),
            okRow(st.bpf && st.symlinks, 'Kernel hardening', 'Locked-down BPF, protected links and files, network spoofing filters'),
            okRow(true, 'Sandboxed store apps', 'Apps from the store run in a Flatpak sandbox with only the access they need'),
            okRow(true, 'Safer browsing', 'Firefox uses HTTPS-only mode and strict tracking protection'),
          ]),
          el('h3', { class: 'sec-h', text: 'Screen lock' }),
          list([
            segRow('Lock automatically', 'After this long without using the computer', 'autoLock', [[0, 'Never'], [2, '2 min'], [5, '5 min'], [15, '15 min']]),
            switchRow('Lock when Zurbax starts', 'Ask for your password after starting up', 'lockOnStart'),
            switchRow('Hide notification text when locked', 'Only show which app sent it', 'privateNotifs'),
          ]),
        );
      };
      draw(await Z.host.security.status());
    },
    async gaming(p) {
      const st = await Z.host.game.status().catch(() => ({ controllers: [] }));
      p.append(
        list([
          infoRow('Game menu', 'Press Super + G in any game · capture, performance, FPS counters', 'game'),
          realSwitch('Performance mode', 'Full CPU and GPU clocks while you play', st.performance, async (on) => Z.host.game.set('performance', on)),
          realSwitch('FPS counter in games', 'MangoHud for Flathub games such as Steam', st.fps, async (on) => Z.host.game.set('fps', on)),
          infoRow('Get games', 'Steam, Lutris, Heroic, emulators and more from the store', 'store', () => Z.wm.open('store')),
        ]),
        el('h3', { class: 'sec-h', text: 'Controllers' }),
        list((st.controllers || []).length ? st.controllers.map((n) => infoRow(n, 'Connected', 'game')) : [infoRow('No controller connected', 'Xbox, PlayStation, Switch, Steam and most USB or Bluetooth pads work', 'game')]),
      );
    },
    async power(p) {
      let bat = null;
      try { bat = (await Z.host.sysinfo()).battery; } catch (e) { /* */ }
      const st = await Z.host.game.status().catch(() => ({}));
      p.append(
        list([
          infoRow('Battery', bat ? Math.round(bat.level) + '%' + (bat.charging ? ' · charging' : '') : 'No battery (desktop computer)', 'battery'),
          realSwitch('Best performance', 'Highest CPU and GPU speed. On battery this uses more power.', st.performance, async (on) => Z.host.game.set('performance', on)),
          infoRow('When plugged in', 'Zurbax automatically asks the CPU for full speed', 'power'),
          infoRow('On battery', 'Zurbax keeps the CPU balanced to save power', 'battery'),
        ]),
        el('h3', { class: 'sec-h', text: 'Screen' }),
        list([sliderRow('Brightness', 'brightness', 'brightness', 10, 100), segRow('Lock automatically', 'After this long without using the computer', 'autoLock', [[0, 'Never'], [2, '2 min'], [5, '5 min'], [15, '15 min']])]),
      );
    },
    shortcuts(p) {
      const K = [['Super', 'Open apps'], ['Super + G', 'Game menu'], ['Super + A', 'Control center'], ['Super + N', 'Notifications'], ['Super + E', 'Files'], ['Super + I', 'Settings'], ['Super + L', 'Lock'], ['Super + Enter', 'Terminal'], ['Ctrl + Alt + T', 'Terminal'], ['Super + F', 'Full screen'], ['Super + Down', 'Minimize window'], ['Alt + Tab', 'Switch windows'], ['Super + 1…4', 'Switch workspace'], ['Ctrl + Alt + Del', 'Power menu'], ['Super + drag', 'Move any window'], ['Super + right-drag', 'Resize any window']];
      p.append(el('div', { class: 'list' }, K.map(([k, d]) => el('div', { class: 'li' }, [el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: d })]), el('div', { class: 'kbd-row' }, k.split(' + ').map((x) => el('kbd', { text: x })))]))));
    },
  });

  // Lock after a while without input (Settings > Privacy & security)
  (function autoLock() {
    let last = Date.now();
    ['pointermove', 'keydown', 'pointerdown', 'wheel'].forEach((e) => window.addEventListener(e, () => { last = Date.now(); }, { passive: true, capture: true }));
    setInterval(() => {
      const m = +S.get('autoLock') || 0;
      if (m > 0 && Date.now() - last > m * 60000 && !document.body.classList.contains('locked') && Z.lock) { last = Date.now(); Z.lock(); }
    }, 15000);
  })();

  Z.registerApp({
    id: 'settings', name: 'Settings', icon: 'settings', hue: 210, single: true, w: 900, h: 620, keywords: 'preferences wallpaper theme wifi display sound',
    launch(win, args) {
      const nav = el('nav', { class: 'set-nav', 'aria-label': 'Settings sections' });
      const page = el('section', { class: 'set-page' });
      win.body.appendChild(el('div', { class: 'settings' }, [nav, page]));
      const search = el('input', { class: 'field', placeholder: 'Search settings', style: { height: '38px', width: '220px', borderRadius: '20px' }, 'aria-label': 'Search settings' });
      win.tools.appendChild(search);
      let current = null;
      function go(id) {
        current = id;
        nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
        const p = PAGES.find((x) => x[0] === id);
        page.innerHTML = '';
        const inner = el('div', { class: 'enter' }, [el('h1', { text: p[1] })]);
        page.appendChild(inner); page.scrollTop = 0;
        Promise.resolve(render[id](inner)).catch((e) => inner.appendChild(el('div', { class: 'empty', text: e.message })));
        win.setTitle('Settings · ' + p[1]);
      }
      PAGES.forEach(([id, label, icon]) => nav.appendChild(el('button', { 'data-id': id, html: Z.icon(icon, 22) + '<span>' + Z.esc(label) + '</span>', onclick: () => go(id) })));
      search.addEventListener('input', () => {
        const q = search.value.toLowerCase();
        nav.querySelectorAll('button').forEach((b) => { b.style.display = !q || b.textContent.toLowerCase().includes(q) ? '' : 'none'; });
        const first = Array.from(nav.querySelectorAll('button')).find((b) => b.style.display !== 'none');
        if (q && first && first.dataset.id !== current) go(first.dataset.id);
      });
      go(args && args.page && render[args.page] ? args.page : 'style');
    },
    onArgs(win, args) { if (args.page) { const b = win.body.querySelector('.set-nav [data-id="' + args.page + '"]'); if (b) b.click(); } },
  });
})();

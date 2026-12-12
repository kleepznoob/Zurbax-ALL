/* Zurbax OS - first-run setup.
 * Full screen, step by step: hello -> Wi-Fi -> apps -> name -> look -> feel -> done.
 * Every choice applies live, so you see the system change behind each step.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const S = Z.settings;
  const el = Z.el;
  const HELLOS = ['hello', 'hola', 'bonjour', 'hallo', 'ciao', 'olá', 'merhaba', 'cześć', 'hej', 'こんにちは', '你好', '안녕하세요', 'привет', 'नमस्ते', 'salut'];

  // The first-boot app picker: Flathub IDs, name, what it's for, on by default.
  const APP_GROUPS = [
    ['Games', [
      ['com.valvesoftware.Steam', 'Steam', 'Your Steam library', true],
      ['com.heroicgameslauncher.hgl', 'Heroic Games Launcher', 'Epic Games (Fortnite), GOG and Amazon games', true],
      ['org.vinegarhq.Sober', 'Sober', 'Roblox'],
      ['org.prismlauncher.PrismLauncher', 'Prism Launcher', 'Minecraft'],
      ['net.lutris.Lutris', 'Lutris', 'Games from any store, in one place'],
      ['com.usebottles.bottles', 'Bottles', 'Run Windows apps'],
      ['net.davidotek.pupgui2', 'ProtonUp-Qt', 'Newer Proton and Wine versions'],
      ['org.libretro.RetroArch', 'RetroArch', 'Retro consoles'],
      ['org.DolphinEmu.dolphin-emu', 'Dolphin', 'GameCube and Wii'],
      ['net.pcsx2.PCSX2', 'PCSX2', 'PlayStation 2'],
      ['org.duckstation.DuckStation', 'DuckStation', 'PlayStation'],
      ['org.ppsspp.PPSSPP', 'PPSSPP', 'PSP'],
      ['net.rpcs3.RPCS3', 'RPCS3', 'PlayStation 3'],
      ['info.cemu.Cemu', 'Cemu', 'Wii U'],
      ['net.supertuxkart.SuperTuxKart', 'SuperTuxKart', 'Kart racing'],
      ['com.play0ad.zeroad', '0 A.D.', 'Historical strategy'],
      ['org.xonotic.Xonotic', 'Xonotic', 'Arena shooter'],
      ['org.luanti.luanti', 'Luanti', 'Block building'],
    ]],
    ['Chat and internet', [
      ['com.discordapp.Discord', 'Discord', 'Voice and text chat'],
      ['org.telegram.desktop', 'Telegram', 'Messaging'],
      ['org.mozilla.thunderbird_esr', 'Thunderbird', 'Email'],
      ['org.qbittorrent.qBittorrent', 'qBittorrent', 'Torrents'],
    ]],
    ['Office', [
      ['org.libreoffice.LibreOffice', 'LibreOffice', 'Documents, spreadsheets, slides'],
      ['org.onlyoffice.desktopeditors', 'ONLYOFFICE', 'Office files, Microsoft-style'],
    ]],
    ['Photo, video and music', [
      ['org.videolan.VLC', 'VLC', 'Plays any video or music'],
      ['com.obsproject.Studio', 'OBS Studio', 'Record and stream'],
      ['org.gimp.GIMP', 'GIMP', 'Photo editing'],
      ['org.kde.krita', 'Krita', 'Drawing and painting'],
      ['org.inkscape.Inkscape', 'Inkscape', 'Vector graphics'],
      ['org.darktable.Darktable', 'darktable', 'RAW photos'],
      ['org.kde.kdenlive', 'Kdenlive', 'Video editing'],
      ['org.shotcut.Shotcut', 'Shotcut', 'Simple video editing'],
      ['fr.handbrake.ghb', 'HandBrake', 'Convert videos'],
      ['org.blender.Blender', 'Blender', '3D modelling and animation'],
      ['org.audacityteam.Audacity', 'Audacity', 'Record and edit audio'],
      ['org.ardour.Ardour', 'Ardour', 'Music production'],
      ['org.musescore.MuseScore', 'MuseScore', 'Sheet music'],
    ]],
    ['Making things', [
      ['com.vscodium.codium', 'VSCodium', 'Code editor'],
      ['io.github.shiftey.Desktop', 'GitHub Desktop', 'Git, made simple'],
      ['org.gnome.meld', 'Meld', 'Compare files'],
      ['org.godotengine.Godot', 'Godot', 'Make games'],
      ['com.jetbrains.IntelliJ-IDEA-Community', 'IntelliJ IDEA', 'Java and Kotlin'],
      ['com.jetbrains.PyCharm-Community', 'PyCharm', 'Python'],
      ['com.google.AndroidStudio', 'Android Studio', 'Android apps'],
      ['org.freecad.FreeCAD', 'FreeCAD', '3D design for making parts'],
      ['org.kicad.KiCad', 'KiCad', 'Circuit boards'],
    ]],
  ];

  function seg(key, opts) {
    const s = el('div', { class: 'seg' });
    opts.forEach(([v, l]) => {
      const b = el('button', { class: S.get(key) === v ? 'on' : '', text: l, onclick: () => { S.set(key, v); s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } });
      s.appendChild(b);
    });
    return s;
  }

  Z.setup = {
    start() {
      return new Promise((resolve) => {
        const root = el('section', { id: 'setup', 'aria-label': 'Set up Zurbax OS' });
        const bg = el('div', { class: 'su-bg', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')]);
        // Pixel-style floating cards around the greeting (decoration only)
        const ic = (n, sz) => Z.icon(n, sz || 16);
        const card = (cls, pos, d, r, kids) => { const c = el('div', { class: 'suc ' + cls, style: Object.assign({ '--d': d, '--r': (r || 0) + 'deg' }, pos) }, kids); return c; };
        const cards = el('div', { class: 'su-cards', 'aria-hidden': 'true' }, [
          card('con', { left: '5%', top: '9%', width: '170px' }, 0, -4, [el('div', { class: 'row' }, [el('b', { text: 'Alarm' })]), el('div', { class: 'big', text: '7:30' }), el('div', { class: 'row' }, [el('span', { text: 'Weekdays' }), el('div', { style: { flex: 1 } }), el('div', { class: 'tog' })])]),
          card('', { left: '3%', top: '44%', width: '210px' }, 2, 3, [el('div', { class: 'row' }, [el('span', { class: 'pill', html: ic('music', 14) + 'Now playing' })]), el('b', { text: 'Golden Hour Drive' }), el('div', { class: 'bar' }), el('div', { class: 'play', html: ic('play', 22) })]),
          card('blob', { left: '16%', bottom: '8%' }, 4, 0, [el('div', { class: 'big', style: { fontSize: '40px' }, text: '21°' })]),
          card('', { right: '4%', top: '8%', width: '230px' }, 1, 3, [el('div', { class: 'bub', text: 'Did you try Zurbax yet? 👀' }), el('div', { class: 'bub me', text: 'Setting it up right now!' }), el('div', { class: 'bub', text: 'NICE 🎉' })]),
          card('pri', { right: '6%', top: '46%', width: '150px' }, 3, -3, [el('b', { text: 'Focus' }), el('div', { class: 'big', text: '25:00' }), el('div', { class: 'row', html: ic('pause', 16) + '<span>Pause</span>' })]),
          card('dial', { right: '18%', bottom: '7%' }, 5, 0, [el('i', { class: 'h' }), el('i', { class: 'm' }), el('b')]),
          card('search', { left: '50%', bottom: '5%', marginLeft: '-130px' }, 6, 0, [el('span', { html: ic('search', 18) }), el('span', { text: 'Search apps and settings' }), el('span', { html: ic('sparkle', 18) })]),
          card('ter', { left: '20%', top: '6%', width: '120px' }, 7, 6, [el('div', { html: ic('wifi', 22) }), el('b', { text: 'Tap to connect' })]),
        ]);
        const bar = el('div', { class: 'su-progress' });
        const stage = el('div', { class: 'su-stage' });
        const back = el('button', { class: 'btn text', text: 'Back' });
        const skip = el('button', { class: 'btn text', text: 'Skip' });
        const next = el('button', { class: 'btn filled big', text: 'Next' });
        root.append(bg, cards, bar, stage, el('footer', { class: 'su-foot' }, [back, el('div', { class: 'spacer' }), skip, next]));
        document.body.appendChild(root);
        document.body.classList.add('in-setup');

        let helloTimer = 0;
        let picked = null, online = false, installing = 0, skipping = false;   // the app picker
        const requested = new Set();
        const steps = [
          { id: 'hello', noFoot: true, build(p) {
            const word = el('div', { class: 'su-hello' }, [el('span', { text: HELLOS[0] })]);
            let i = 0;
            helloTimer = setInterval(() => {
              i = (i + 1) % HELLOS.length;
              const old = word.firstChild; old.classList.add('out');
              const nw = el('span', { class: 'in', text: HELLOS[i] }); word.appendChild(nw);
              setTimeout(() => old.remove(), Z.dur(600) + 50);
            }, 1700);
            p.append(
              el('div', { class: 'su-mark', html: Z.logoSVG(112) }),
              word,
              el('p', { class: 'su-sub', text: 'Welcome to Zurbax OS. Let’s get you set up. It only takes a minute.' }),
              el('button', { class: 'btn filled big su-go', html: 'Get started ' + Z.icon('forward', 20), onclick: () => go(1) }),
            );
          } },
          { id: 'wifi', title: 'Get connected', sub: 'Pick a network. You can also plug in a cable, or do this later.', build(p) {
            const list = el('div', { class: 'su-list' }, [el('div', { class: 'su-scan', html: '<i></i><i></i><i></i> Looking for networks' })]);
            p.append(list);
            Z.host.wifiScan().then((r) => {
              list.innerHTML = '';
              if (!r.networks.length) list.appendChild(el('div', { class: 'muted', style: { padding: '16px' }, text: 'No Wi-Fi networks found. A cable works too.' }));
              r.networks.forEach((n, idx) => {
                const row = el('button', { class: 'su-row' + (n.connected ? ' on' : ''), style: { animationDelay: idx * 60 + 'ms' } }, [
                  el('span', { html: Z.icon('wifi', 22) }), el('span', { class: 'grow', text: n.ssid }),
                  el('small', { text: n.connected ? 'Connected' : (n.secure ? 'Secured' : 'Open') + ' · ' + n.signal + '%' }),
                ]);
                row.addEventListener('click', () => {
                  if (n.connected) return;
                  const pass = n.secure ? prompt('Password for "' + n.ssid + '"') : '';
                  if (pass === null) return;
                  row.querySelector('small').textContent = 'Connecting…';
                  Z.host.wifiConnect(n.ssid, pass).then(() => { list.querySelectorAll('.su-row').forEach((x) => x.classList.remove('on')); row.classList.add('on'); row.querySelector('small').textContent = 'Connected'; },
                    (e) => { row.querySelector('small').textContent = e.message; });
                });
                list.appendChild(row);
              });
            }).catch((e) => { list.innerHTML = ''; list.appendChild(el('div', { class: 'muted', style: { padding: '16px' }, text: e.message })); });
          } },
          { id: 'apps', title: 'Pick your apps', sub: 'They download from Flathub, so you need the internet. They install in the background while you finish setting up. You can add more in Store later.', build(p) {
            const store = Z.host.store;
            const status = el('div', { class: 'su-net muted', text: 'Checking the internet…' });
            const grid = el('div', { class: 'su-apps' });
            p.append(status, grid);
            const boxes = [];
            APP_GROUPS.forEach(([group, apps]) => {
              const sec = el('div', { class: 'su-apps-group' }, [el('div', { class: 'su-label', text: group })]);
              apps.forEach(([id, name, note, on]) => {
                const c = el('input', { type: 'checkbox' }); c.checked = picked ? picked.has(id) : !!on; c.disabled = true;
                c.onchange = () => { picked = new Set(boxes.filter((b) => b.c.checked).map((b) => b.id)); };
                boxes.push({ id, c });
                sec.appendChild(el('label', { class: 'su-app' }, [c, el('span', { class: 'grow' }, [el('b', { text: name }), el('small', { text: note })])]));
              });
              grid.appendChild(sec);
            });
            if (!picked) picked = new Set(boxes.filter((b) => b.c.checked).map((b) => b.id));
            const check = () => {
              if (!store || !store.online) { status.textContent = 'Apps can be added from Store once Zurbax is running.'; return; }
              status.textContent = 'Checking the internet…';
              store.online().then((r) => {
                online = !!r.online;
                boxes.forEach((b) => { b.c.disabled = !online; });
                status.innerHTML = '';
                if (online) status.append(el('span', { text: 'Connected. Pick what you want; nothing is installed until you press Next.' }));
                else status.append(el('span', { text: 'Not connected. Go back to connect, or skip and add apps from Store later. ' }),
                  el('button', { class: 'btn text', text: 'Try again', onclick: check }));
              }, () => { online = false; status.textContent = 'Can’t check the internet right now. You can add apps from Store later.'; });
            };
            check();
            p._leave = () => {
              if (!online || !store || !store.batch) return;
              const ids = Array.from(picked).filter((id) => !requested.has(id));   // Back, then Next again
              if (!ids.length) return;
              ids.forEach((id) => requested.add(id));
              store.batch(ids).then(() => { installing += ids.length; }, () => { ids.forEach((id) => requested.delete(id)); });
            };
          } },
          { id: 'name', title: 'What should we call you?', sub: 'Shown in your greeting. Only on this computer.', build(p) {
            const greet = el('div', { class: 'su-greet' });
            const input = el('input', { class: 'su-input', placeholder: 'Your first name', value: S.get('userName') === 'Zurbax User' ? '' : S.get('userName'), 'aria-label': 'Your name', maxlength: '40' });
            const upd = () => {
              const n = input.value.trim();
              S.set('userName', n || 'Zurbax User');
              greet.textContent = n ? 'Nice to meet you, ' + n.split(' ')[0] + '.' : 'Nice to meet you.';
            };
            input.addEventListener('input', upd); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(cur + 1); });
            upd();
            p.append(input, greet);
            setTimeout(() => input.focus(), Z.dur(500));
          } },
          { id: 'look', title: 'Make it yours', sub: 'Everything changes live. Look behind this screen.', build(p) {
            const sw = el('div', { class: 'swatches su-swatches' });
            [48, 30, 15, 345, 300, 265, 220, 195, 160, 120].forEach((h) => {
              const b = el('button', { class: 'swatch' + (!S.get('seedFromWallpaper') && S.get('seedHue') === h ? ' on' : ''), 'aria-label': 'Accent hue ' + h, style: { background: `hsl(${h} ${h === 48 ? 98 : 70}% 58%)` } });
              b.addEventListener('click', () => { S.set('seedFromWallpaper', false); S.set('seedHue', h); sw.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b)); });
              sw.appendChild(b);
            });
            p.append(
              el('div', { class: 'su-label', text: 'Theme' }), seg('dark', [['light', 'Light'], ['auto', 'Auto'], ['dark', 'Dark']]),
              el('div', { class: 'su-label', text: 'Accent colour' }), sw,
              el('div', { class: 'su-label', text: 'Wallpaper' }), Z.wallpaperPicker(5),
            );
          } },
          { id: 'feel', title: 'How should it feel?', sub: 'Pick an animation speed. You can change it in Settings any time.', build(p) {
            const track = el('div', { class: 'su-demo' }, [el('i')]);
            let side = false;
            const demo = () => { side = !side; track.classList.toggle('right', side); };
            const iv = setInterval(demo, 1300); p._cleanup = () => clearInterval(iv);
            p.append(seg('animSpeed', [[0.5, 'Snappy'], [1, 'Smooth'], [1.5, 'Relaxed'], [0, 'Off']]), track,
              el('label', { class: 'su-check' }, [(() => { const c = el('input', { type: 'checkbox' }); c.checked = !!S.get('liveWallpaper'); c.onchange = () => S.set('liveWallpaper', c.checked); return c; })(), el('span', { text: 'Gently moving wallpaper' })]));
          } },
          { id: 'done', noSkip: true, build(p) {
            const name = (S.get('userName') || '').split(' ')[0];
            const burst = el('canvas', { class: 'su-burst', 'aria-hidden': 'true' });
            p.append(burst,
              el('div', { class: 'su-check-big', html: '<svg viewBox="0 0 52 52" width="96" height="96"><circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" stroke-width="3"/><path d="M15 27l7 7 15-15" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
              el('h1', { class: 'su-title', text: name && name !== 'Zurbax' ? 'You’re all set, ' + name + '!' : 'You’re all set!' }),
              el('p', { class: 'su-sub', html: 'Press <b>Super</b> for your apps, hover the <b>top edge</b> for the control center, and type <span class="mono">zfetch</span> in the Terminal.' }),
              installing ? el('p', { class: 'su-sub', text: 'Your ' + installing + (installing === 1 ? ' app is' : ' apps are') + ' downloading in the background. Each one shows up in your apps when it’s ready.' }) : '');
            setTimeout(() => confetti(burst), Z.dur(350));
          } },
        ];

        let cur = -1;
        const pages = steps.map(() => null);
        steps.forEach(() => bar.appendChild(el('i')));
        function go(n) {
          if (n < 0) return;
          if (n >= steps.length) return finish();
          const dir = n > cur ? 1 : -1;
          const old = pages[cur];
          if (old) {
            if (old._cleanup) old._cleanup();
            if (old._leave && dir > 0 && !skipping) old._leave();
            old.classList.remove('now'); old.classList.add(dir > 0 ? 'gone-left' : 'gone-right');
            setTimeout(() => old.remove(), Z.dur(700) + 50);
            pages[cur] = null;
          }
          if (cur === 0) clearInterval(helloTimer);
          cur = n;
          const st = steps[n];
          const p = el('div', { class: 'su-page ' + (dir > 0 ? 'from-right' : 'from-left') + ' su-step-' + st.id });
          if (st.title) p.append(el('h1', { class: 'su-title', text: st.title }), el('p', { class: 'su-sub', text: st.sub }));
          st.build(p);
          Array.from(p.children).forEach((c, i) => { c.style.setProperty('--i', i); });
          stage.appendChild(p); pages[n] = p;
          requestAnimationFrame(() => requestAnimationFrame(() => { p.classList.remove('from-right', 'from-left'); p.classList.add('now'); }));
          root.classList.toggle('no-foot', !!st.noFoot);
          root.classList.toggle('at-hello', st.id === 'hello');
          skip.style.visibility = st.noSkip || st.noFoot ? 'hidden' : 'visible';
          back.style.visibility = n > 1 ? 'visible' : 'hidden';
          next.innerHTML = n === steps.length - 1 ? 'Start using Zurbax ' + Z.icon('forward', 20) : 'Next';
          bar.querySelectorAll('i').forEach((b, i) => b.classList.toggle('on', i <= n));
        }
        function finish() {
          S.set('welcomed', true);
          root.classList.add('leaving');
          document.body.classList.remove('in-setup');
          setTimeout(() => { root.remove(); resolve(); }, Z.dur(900) + 60);
        }
        back.onclick = () => go(cur - 1);
        next.onclick = () => go(cur + 1);
        skip.onclick = () => { skipping = true; go(cur + 1); skipping = false; };
        root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'INPUT' && cur > 0) go(cur + 1); });
        go(0);
      });
    },
  };

  // Celebration: yellow 0/1 digits burst out and fall (canvas, ~1.6 s).
  function confetti(cv) {
    const r = cv.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const cx = r.width / 2, cy = r.height * 0.32;
    const cols = ['#fff7c2', '#ffe14d', '#ffc61a', '#ff9f1c'];
    const ps = Array.from({ length: 140 }, () => {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
      return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, d: Math.random() < 0.5 ? '0' : '1', c: cols[(Math.random() * 4) | 0], s: 12 + Math.random() * 14, r: Math.random() * 6 };
    });
    const t0 = performance.now(); let last = t0;
    (function f(now) {
      const k = Math.min(3, (now - last) / 16.67); last = now;
      g.clearRect(0, 0, r.width, r.height);
      const life = (now - t0) / Z.dur(1800 || 1);
      for (const p of ps) {
        p.vy += 0.32 * k; p.vx *= Math.pow(0.985, k); p.x += p.vx * k; p.y += p.vy * k; p.r += 0.05 * k;
        g.save(); g.globalAlpha = Math.max(0, 1 - life); g.translate(p.x, p.y); g.rotate(p.r);
        g.fillStyle = p.c; g.font = `700 ${p.s}px ui-monospace, monospace`; g.fillText(p.d, 0, 0); g.restore();
      }
      if (life < 1) requestAnimationFrame(f); else g.clearRect(0, 0, r.width, r.height);
    })(t0);
  }
})();

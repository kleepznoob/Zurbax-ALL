/* Zurbax OS - Game menu (Super+G).
 * Capture (screenshot / recording), live performance, performance mode,
 * FPS counters, controllers, audio and your games, in one panel attached to
 * the top of the screen.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const G = () => Z.host.game;
  let panel = null, st = null, timer = 0, fpsRaf = 0, fpsChip = null;

  // ---- desktop FPS counter (a small chip, measured with requestAnimationFrame)
  function desktopFps(on) {
    Z.store.set('game.deskfps', !!on);
    cancelAnimationFrame(fpsRaf);
    if (fpsChip) { fpsChip.remove(); fpsChip = null; }
    if (!on) return;
    fpsChip = el('div', { class: 'gm-fpschip', 'aria-hidden': 'true', text: '-- FPS' });
    document.body.appendChild(fpsChip);
    let frames = 0, last = performance.now();
    const tick = (t) => {
      frames++;
      if (t - last >= 500) { fpsChip.textContent = Math.round(frames * 1000 / (t - last)) + ' FPS'; frames = 0; last = t; }
      fpsRaf = requestAnimationFrame(tick);
    };
    fpsRaf = requestAnimationFrame(tick);
  }
  if (Z.store.get('game.deskfps', false)) setTimeout(() => desktopFps(true), 1500);

  function toggle(label, sub, on, fn) {
    const sw = el('input', { type: 'checkbox', class: 'zsw', checked: !!on });
    sw.addEventListener('change', async () => {
      sw.disabled = true;
      try { await fn(sw.checked); } catch (e) { sw.checked = !sw.checked; Z.notify({ title: 'Game menu', body: e.message, icon: 'game', app: 'Game menu' }); }
      sw.disabled = false;
    });
    return el('label', { class: 'gm-tog' }, [el('div', {}, [el('b', { text: label }), el('small', { text: sub })]), sw]);
  }
  const card = (icon, title, kids, cls) => el('section', { class: 'gm-card ' + (cls || '') }, [el('h4', { html: Z.icon(icon, 18) + '<span>' + title + '</span>' }), ...kids]);
  const fmtDur = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  async function refresh() {
    try { st = await G().status(); } catch (e) { st = st || { controllers: [], games: [] }; }
    render();
  }

  function render() {
    if (!panel) return;
    panel.innerHTML = '';
    const recBtn = el('button', { class: 'gm-big rec' + (st.recording ? ' on' : ''), onclick: async () => {
      try { st = await G().record(!st.recording); render(); } catch (e) { Z.notify({ title: 'Recording', body: e.message, icon: 'game', app: 'Game menu' }); }
    } }, [el('span', { class: 'dot' }), el('b', { class: 'gm-rec-t', text: st.recording ? fmtDur(Date.now() / 1000 - st.since) : 'Record' }), el('small', { text: st.recording ? 'Tap to stop' : 'Screen + audio' })]);
    const shotBtn = el('button', { class: 'gm-big', onclick: async () => {
      Z.shell.hideOverlay();
      setTimeout(async () => {
        try { const r = await G().screenshot(); Z.notify({ title: 'Screenshot saved', body: r.path.split('/').pop(), icon: 'image', app: 'Game menu' }); }
        catch (e) { Z.notify({ title: 'Screenshot', body: e.message, icon: 'image', app: 'Game menu' }); }
      }, 450);
    } }, [el('span', { html: Z.icon('image', 26) }), el('b', { text: 'Screenshot' }), el('small', { text: 'Saved to Pictures' })]);

    const perf = el('div', { class: 'gm-meters' });
    const meter = (label) => { const bar = el('i'); const val = el('b', { text: '–' }); perf.appendChild(el('div', { class: 'gm-meter' }, [el('span', { text: label }), el('div', { class: 'meter' }, [bar]), val])); return { bar, val }; };
    const mCpu = meter('CPU'), mMem = meter('Memory'), mFps = meter('Desktop');
    perf.appendChild(el('div', { class: 'gm-gpu muted', text: 'Graphics: ' + ((st.gpus && st.gpus.length) ? st.gpus.join(', ') : 'unknown') + (st.software_render ? ' · software drawing' : '') }));

    const games = (st.games || []).slice(0, 8);
    panel.append(
      el('header', { class: 'gm-head' }, [
        el('span', { class: 'gm-logo', html: Z.icon('game', 22) }),
        el('div', {}, [el('b', { text: 'Game menu' }), el('small', { text: 'Press Super + G to open or close' })]),
        el('div', { class: 'ch-fill' }),
        el('button', { class: 'icon-btn', 'aria-label': 'Close', title: 'Close', html: Z.icon('close', 20), onclick: () => Z.shell.hideOverlay() }),
      ]),
      el('div', { class: 'gm-scroll' }, [el('div', { class: 'gm-grid' }, [
        card('play', 'Capture', [el('div', { class: 'gm-row' }, [shotBtn, recBtn]), el('button', { class: 'btn text', html: Z.icon('folder', 18) + 'Open captures', onclick: () => { Z.shell.hideOverlay(); Z.fs.home().then((h) => Z.wm.open('files', { path: h + '/Videos/Zurbax Captures' })); } })], 'cap'),
        card('pulse', 'Performance', [perf, toggle('Performance mode', 'Full CPU and GPU clocks (uses more power)', st.performance, async (on) => { st = await G().set('performance', on); })]),
        card('sparkle', 'Overlays', [
          toggle('FPS counter in games', 'MangoHud for Flathub games such as Steam', st.fps, async (on) => { st = await G().set('fps', on); if (on) Z.notify({ title: 'FPS counter', body: 'Installing MangoHud for Flathub games. Restart your game to see it.', icon: 'game', app: 'Game menu' }); }),
          toggle('Desktop FPS counter', 'A small counter in the corner of the screen', Z.store.get('game.deskfps', false), async (on) => desktopFps(on)),
          toggle('Do not disturb', 'Hide notifications while you play', Z.settings.get('dnd'), async (on) => Z.settings.set('dnd', on)),
        ]),
        card('game', 'Controllers', [
          (st.controllers || []).length
            ? el('div', { class: 'gm-list' }, st.controllers.map((n) => el('div', { class: 'gm-item' }, [el('span', { html: Z.icon('game', 18) }), el('span', { text: n })])))
            : el('p', { class: 'muted', text: 'No controller connected. Xbox, PlayStation, Switch, Steam and most USB or Bluetooth pads work.' }),
        ]),
        card('volume', 'Sound', [(() => {
          const v = Z.settings.get('volume');
          const r = el('input', { type: 'range', class: 'zr', min: '0', max: '100', value: String(v), 'aria-label': 'Volume' });
          r.style.setProperty('--p', v + '%');
          r.addEventListener('input', () => { r.style.setProperty('--p', r.value + '%'); Z.settings.set('volume', +r.value); Z.host.volume(+r.value, Z.settings.get('muted')).catch(() => {}); });
          return r;
        })()]),
        card('apps', 'Your games', [
          games.length
            ? el('div', { class: 'gm-games' }, games.map((a) => el('button', { class: 'gm-game', onclick: () => { Z.shell.hideOverlay(); Z.host.launch(a.id).catch((e) => Z.notify({ title: 'Couldn’t start ' + a.name, body: e.message })); } }, [Z.appIcon({ img: a.icon, icon: 'game', hue: 45 }, 48), el('small', { text: a.name })])))
            : el('p', { class: 'muted', text: 'No games yet.' }),
          el('div', { class: 'gm-get' }, [
            el('button', { class: 'btn tonal', html: Z.icon('game', 18) + 'Epic Games', onclick: () => { Z.shell.hideOverlay(); Z.wm.open('epic'); } }),
            el('button', { class: 'btn tonal', html: Z.icon('store', 18) + 'Get games', onclick: () => { Z.shell.hideOverlay(); Z.wm.open('store'); } }),
          ]),
        ]),
      ])]),
    );

    // live meters while open
    let frames = 0, last = performance.now(), raf = 0;
    const tick = (t) => {
      frames++;
      if (t - last >= 500) { const f = Math.round(frames * 1000 / (t - last)); mFps.val.textContent = f + ' fps'; mFps.bar.style.width = Math.min(100, f / 60 * 100) + '%'; frames = 0; last = t; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    clearInterval(timer);
    const poll = async () => {
      if (!panel.classList.contains('open')) { clearInterval(timer); cancelAnimationFrame(raf); return; }
      if (st.recording) { const t = panel.querySelector('.gm-rec-t'); if (t) t.textContent = fmtDur(Date.now() / 1000 - st.since); }
      try {
        const i = await Z.host.sysinfo();
        if (i.cpuPercent != null) { mCpu.bar.style.width = i.cpuPercent + '%'; mCpu.val.textContent = Math.round(i.cpuPercent) + '%'; }
        if (i.memUsed != null && i.memTotal) { mMem.bar.style.width = (i.memUsed / i.memTotal * 100) + '%'; mMem.val.textContent = Z.fmtBytes(i.memUsed); }
      } catch (e) { /* */ }
    };
    poll(); timer = setInterval(poll, 1000);
  }

  Z.game = {
    onShow() { panel = document.getElementById('game'); st = st || { controllers: [], games: [] }; render(); refresh(); },
    onHide() { clearInterval(timer); },
    toggle() { Z.shell.showOverlay('game'); },
  };
  Z.registerApp({ id: 'game', name: 'Game menu', hidden: true, icon: 'game', hue: 45, keywords: 'gaming fps record capture controller performance', panel: () => Z.shell.showOverlay('game') });
})();

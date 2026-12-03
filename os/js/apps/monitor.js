/* Zurbax OS - System Monitor: CPU, memory, disk, shell frame rate, and the open
   apps with "End task" for one that stops responding (like Task Manager). */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  function spark(canvas, data, max, color) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    if (data.length < 2) return;
    const step = w / (data.length - 1);
    c.beginPath(); data.forEach((v, i) => { const y = h - (Math.min(v, max) / max) * (h - 4) - 2; i ? c.lineTo(i * step, y) : c.moveTo(0, y); });
    c.strokeStyle = color; c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.globalAlpha = 0.18; c.fillStyle = color; c.fill(); c.globalAlpha = 1;
  }

  Z.registerApp({
    id: 'monitor', name: 'System Monitor', icon: 'pulse', hue: 340, w: 760, h: 520, single: true, keywords: 'task manager cpu memory performance fps',
    launch(win) {
      const grid = el('div', { class: 'mon' });
      win.body.appendChild(grid);
      const card = (icon, title) => { const v = el('div', { class: 'v', text: '…' }); const sub = el('div', { class: 'muted', style: { fontSize: '.82rem', marginBottom: '8px' } }); const cv = el('canvas'); grid.appendChild(el('div', { class: 'card' }, [el('h4', { html: Z.icon(icon, 20) + Z.esc(title) }), v, sub, cv])); return { v, sub, cv, data: [] }; };
      const fps = card('motion', 'Frame rate');
      const cpu = card('chip', 'Processor');
      const mem = card('memory', 'Memory');
      const disk = card('storage', 'Disk');
      const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#8ab4ff';
      let frames = 0, last = performance.now(), raf, alive = true;
      const loop = (t) => {
        frames++;
        if (t - last >= 1000) {
          const f = Math.round(frames * 1000 / (t - last)); frames = 0; last = t;
          fps.data.push(f); if (fps.data.length > 60) fps.data.shift();
          fps.v.textContent = f + ' fps'; fps.sub.textContent = f >= 55 ? 'Butter smooth' : f >= 40 ? 'Smooth' : 'Busy';
          spark(fps.cv, fps.data, 75, accent());
        }
        if (alive) raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      async function poll() {
        try {
          const i = await Z.host.sysinfo();
          cpu.sub.textContent = i.cpu || '';
          if (i.cpuPercent != null) { cpu.data.push(i.cpuPercent); cpu.v.textContent = Math.round(i.cpuPercent) + '%'; }
          else { cpu.v.textContent = (i.cores || '?') + ' threads'; cpu.data.push(0); }
          if (cpu.data.length > 60) cpu.data.shift(); spark(cpu.cv, cpu.data, 100, accent());
          if (i.memUsed != null && i.memTotal) { mem.data.push(i.memUsed / i.memTotal * 100); mem.v.textContent = Z.fmtBytes(i.memUsed); mem.sub.textContent = 'of ' + Z.fmtBytes(i.memTotal) + (Z.host.real ? '' : ' (this tab)'); }
          else { mem.v.textContent = i.memTotal ? '≈' + Z.fmtBytes(i.memTotal) : '—'; mem.sub.textContent = 'installed'; mem.data.push(0); }
          if (mem.data.length > 60) mem.data.shift(); spark(mem.cv, mem.data, 100, accent());
          if (i.disk) { disk.v.textContent = Math.round(i.disk.used / i.disk.total * 100) + '%'; disk.sub.textContent = Z.fmtBytes(i.disk.used) + ' of ' + Z.fmtBytes(i.disk.total); disk.data.push(i.disk.used / i.disk.total * 100); }
          else { disk.v.textContent = Z.fmtBytes(Z.fs.usage ? Z.fs.usage() : 0); disk.sub.textContent = 'preview files'; disk.data.push(1); }
          if (disk.data.length > 60) disk.data.shift(); spark(disk.cv, disk.data, 100, accent());
        } catch (e) { cpu.sub.textContent = e.message; }
      }
      // Open apps (native windows) with End task
      let drawApps = async () => {};
      if (Z.host.real) {
        const box = el('div', { class: 'list' });
        win.body.appendChild(el('div', { class: 'mon-apps' }, [el('h4', { text: 'Apps' }), box]));
        let shown = null; const subs = {};
        drawApps = async () => {
          let ws = [];
          try { const r = await Z.host.windows(); ws = Array.isArray(r) ? r : (r && r.windows) || []; } catch (e) { /* keep the last list */ return; }
          const sub = (w) => [w.app_id, w.mem ? Z.fmtBytes(w.mem) : ''].filter(Boolean).join(' · ');
          // Rebuild only when the apps change, so a button isn't swapped out under the pointer.
          const key = ws.map((w) => w.id + ':' + w.title).join('|');
          if (key === shown) { ws.forEach((w) => { if (subs[w.id]) subs[w.id].textContent = sub(w); }); return; }
          shown = key; box.innerHTML = '';
          Object.keys(subs).forEach((k) => delete subs[k]);
          if (!ws.length) { box.appendChild(el('div', { class: 'li' }, [el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: 'No other apps are open' })])])); return; }
          ws.forEach((w) => {
            const name = w.title || w.app_id || 'App';
            const end = el('button', { class: 'btn tonal', text: 'End task', onclick: async () => {
              const ok = await Z.confirmDialog('End “' + name + '”?', 'If it isn’t responding, this closes it right away. Anything not saved in it is lost.', 'End task');
              if (!ok) return;
              try { await Z.host.win('end', w.id); end.disabled = true; setTimeout(drawApps, 1500); }
              catch (er) { Z.notify({ title: 'Couldn’t end ' + name, body: er.message, icon: 'info' }); }
            } });
            subs[w.id] = el('div', { class: 'li-sub', text: sub(w) });
            box.appendChild(el('div', { class: 'li' }, [
              el('span', { html: Z.icon('window', 22) }),
              el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: name }), subs[w.id]]),
              end,
            ]));
          });
        };
      }
      const tick = () => { poll(); drawApps(); };
      tick(); const iv = setInterval(tick, 2000);
      win.onClose(() => { alive = false; cancelAnimationFrame(raf); clearInterval(iv); });
    },
  });
})();

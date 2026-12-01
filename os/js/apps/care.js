/* Zurbax OS - Care: health check, clean-up, updates and settings backup. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  Z.registerApp({
    id: 'care', name: 'Zurbax Care', icon: 'heart', hue: 350, w: 640, h: 600, single: true, keywords: 'cleanup clean update doctor health backup restore maintenance',
    launch(win) {
      const pad = el('div', { class: 'app-pad' }); win.body.appendChild(pad);
      const hero = el('div', { class: 'about-hero' }, [el('div', { class: 'hero-mark', html: Z.icon('heart', 44) }), el('div', {}, [el('div', { class: 'big', text: 'Keep Zurbax happy' }), el('div', { text: 'Checks, clean-ups and updates in one tap.' })])]);
      pad.appendChild(hero);
      const out = el('div', { style: { marginTop: '12px' } });
      const busy = (b, on, label) => { b.disabled = on; b.innerHTML = on ? 'Working…' : label; };
      const mk = (icon, label, fn) => { const html = Z.icon(icon, 18) + label; const b = el('button', { class: 'btn tonal', html }); b.addEventListener('click', async () => { busy(b, true, html); try { await fn(); } catch (e) { out.innerHTML = ''; out.appendChild(el('div', { class: 'card', text: e.message })); } busy(b, false, html); }); return b; };
      pad.appendChild(el('div', { class: 'row', style: { marginTop: '14px', flexWrap: 'wrap' } }, [
        mk('shield', 'Health check', async () => {
          const r = await Z.host.care('doctor'); out.innerHTML = '';
          out.appendChild(el('div', { class: 'list' }, r.checks.map((c) => el('div', { class: 'li' }, [el('span', { html: Z.icon(c.ok ? 'check' : 'info', 22), style: { color: c.ok ? '#81c995' : 'var(--error)' } }), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: c.name }), el('div', { class: 'li-sub', text: c.detail || '' })])]))));
        }),
        mk('broom', 'Clean up', async () => {
          const r = await Z.host.care('clean'); out.innerHTML = '';
          out.appendChild(el('div', { class: 'card', text: r.note || ('Freed ' + Z.fmtBytes(r.freed || 0) + '. ✓') }));
          Z.notify({ title: 'Clean-up finished', body: r.note || ('Freed ' + Z.fmtBytes(r.freed || 0)), icon: 'broom', appId: 'care' });
        }),
        mk('download', 'Check for updates', async () => {
          const r = await Z.host.care('update'); out.innerHTML = '';
          out.appendChild(el('div', { class: 'card', text: r.note || (r.updates.length ? r.updates.length + ' updates available. Run `zpkg update` in Terminal.' : 'Zurbax OS is up to date. ✓') }));
        }),
      ]));
      pad.appendChild(out);
      pad.appendChild(el('h3', { style: { color: 'var(--primary)', fontSize: '.82rem', margin: '24px 4px 8px' }, text: 'Backup' }));
      const file = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
      file.addEventListener('change', async () => {
        const f = file.files[0]; file.value = ''; if (!f) return;
        try { const data = JSON.parse(await f.text()); if (!data || data.app !== 'zurbax' || typeof data.settings !== 'object') throw new Error('Not a Zurbax backup file'); Z.settings.replace(data.settings); Z.notify({ title: 'Settings restored', icon: 'upload', appId: 'care' }); }
        catch (e) { Z.notify({ title: 'Restore failed', body: e.message }); }
      });
      pad.appendChild(el('div', { class: 'list' }, [
        el('button', { class: 'li', onclick: () => {
          const blob = new Blob([JSON.stringify({ app: 'zurbax', version: Z.version, date: new Date().toISOString(), settings: Z.settings.all() }, null, 2)], { type: 'application/json' });
          const a = el('a', { href: URL.createObjectURL(blob), download: 'zurbax-settings.json' }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        } }, [el('span', { html: Z.icon('download', 22) }), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: 'Back up settings' }), el('div', { class: 'li-sub', text: 'Saves your look and preferences to a file' })])]),
        el('button', { class: 'li', onclick: () => file.click() }, [el('span', { html: Z.icon('upload', 22) }), el('div', { class: 'li-text' }, [el('div', { class: 'li-title', text: 'Restore settings' }), el('div', { class: 'li-sub', text: 'Load a zurbax-settings.json backup' })])]),
        file,
      ]));
    },
  });
})();

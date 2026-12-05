/* Zurbax OS - Epic Games.
 * Your Epic Games account and library through Heroic Games Launcher (free and
 * open source, from Flathub): sign in with Epic, install and play your games
 * with Proton / Wine. The Full edition has Heroic already; otherwise this
 * installs it first. (Epic's own launcher is a Windows program.)
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const HEROIC = 'com.heroicgameslauncher.hgl';
  const installed = () => !!Z.apps['native:' + HEROIC];

  function openHeroic() {
    return Z.host.launch(HEROIC).catch(() => Z.host.store.launch(HEROIC));
  }

  Z.registerApp({
    id: 'epic', name: 'Epic Games', icon: 'game', hue: 0, w: 560, h: 460,
    keywords: 'epic games store launcher fortnite heroic gog library',
    launch(win) {
      // already there: just open it, no window needed
      if (Z.host.real && installed()) {
        openHeroic().catch((e) => Z.notify({ title: 'Couldn’t open Epic Games', body: e.message, icon: 'info' }));
        setTimeout(() => win.close(), 0);
        return;
      }
      const bar = el('div', { class: 'meter' }, [el('i', { style: { width: '0%' } })]);
      const line = el('div', { class: 'ep-line muted' });
      const go = el('button', { class: 'btn filled', html: Z.icon('download', 18) + 'Install and open' });
      const page = el('div', { class: 'ep' }, [
        el('div', { class: 'ep-kicker', text: 'Games · Epic' }),
        el('h2', { class: 'ep-title', text: 'Epic Games' }),
        el('p', { class: 'ep-sub', text: 'Sign in with your Epic Games account to see your library, install your games and claim the free ones. It runs through Heroic Games Launcher, which brings Epic and GOG games to Linux.' }),
        el('ul', { class: 'ep-list' }, [
          el('li', { text: 'Most Epic games run with Proton, the same tech Steam uses.' }),
          el('li', { text: 'Games whose anti-cheat blocks Linux (Fortnite, for one) won’t start.' }),
          el('li', { text: 'Free download, about 400 MB the first time.' }),
        ]),
        el('div', { class: 'ep-act' }, [go]),
        bar, line,
      ]);
      win.body.appendChild(page);
      if (!Z.host.real || !Z.host.store) {
        go.disabled = true;
        line.textContent = 'Available on the installed Zurbax OS.';
        return;
      }
      go.addEventListener('click', async () => {
        go.disabled = true;
        bar.classList.add('on');
        line.textContent = 'Downloading Heroic Games Launcher…';
        try { await Z.host.store.job('install', HEROIC); } catch (e) { line.textContent = e.message; go.disabled = false; return; }
        const poll = setInterval(async () => {
          let r;
          try { r = await Z.host.store.status(HEROIC); } catch (e) { return; }
          bar.firstChild.style.width = (r.percent || 4) + '%';
          if (r.running) { if (r.line) line.textContent = r.line; return; }
          clearInterval(poll);
          if (r.ok) {
            line.textContent = 'Ready. Opening…';
            bar.firstChild.style.width = '100%';
            openHeroic().catch(() => {});
            setTimeout(() => win.close(), 1200);
          } else {
            line.textContent = 'Couldn’t install: ' + (r.line || 'check your internet connection');
            go.disabled = false;
          }
        }, 900);
        win.onClose(() => clearInterval(poll));
      });
    },
  });
})();

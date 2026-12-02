/* Zurbax Chat outside Zurbax OS (website and desktop apps).
 * Provides the small pieces of the Zurbax shell that chat.js and account.js
 * use: a host stub, overlay open/close, dialogs, toasts and notifications. */
(function () {
  'use strict';
  const Z = window.Z;
  Z.host = { real: false, launch: async () => {} };
  Z.openUrl = (u) => { if (/^https?:\/\//i.test(String(u))) window.open(String(u), '_blank', 'noopener,noreferrer'); };
  Z.wm = { open: () => null, list: () => [] };

  const chat = () => document.getElementById('chat');
  Z.shell = {
    showOverlay(name) { if (name !== 'chat') return; chat().classList.add('open'); chat().setAttribute('aria-hidden', 'false'); Z.chat.onShow(); },
    hideOverlay() { /* the app window *is* the chat: nothing to close */ },
  };

  // Toasts in the page + system notifications when the window is in the background
  Z.on('notify', (n) => {
    const box = document.getElementById('toasts');
    const t = Z.el('div', { class: 'zc-toast' }, [Z.el('b', { text: n.title || '' }), n.body ? Z.el('span', { text: n.body }) : null]);
    box.prepend(t);
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4700);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(n.title || 'Zurbax Chat', { body: n.body || '', icon: 'icon.png' }); } catch (e) { /* */ }
    }
  });
  document.addEventListener('pointerdown', () => {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }, { once: true });

  Z.confirmDialog = function (title, text, okLabel) {
    return new Promise((resolve) => {
      const wrap = Z.el('div', { class: 'zc-dialog' });
      const done = (v) => { wrap.remove(); resolve(v); };
      wrap.appendChild(Z.el('div', { class: 'zc-dialog-card', role: 'alertdialog', 'aria-label': title }, [
        Z.el('h2', { text: title }), text ? Z.el('p', { text }) : null,
        Z.el('div', { class: 'zc-actions' }, [
          Z.el('button', { class: 'btn text', text: 'Cancel', onclick: () => done(false) }),
          Z.el('button', { class: 'btn filled', text: okLabel || 'OK', onclick: () => done(true) }),
        ]),
      ]));
      wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(false); });
      document.body.appendChild(wrap);
    });
  };
})();

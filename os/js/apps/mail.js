/* Zurbax OS - Mail (parked for a later release: not loaded by index.html).
 * On Zurbax OS it talks IMAP/SMTP through zurbax-hostd (works with a
 * name@zurbax.com mailbox, Gmail, Outlook or any other provider).
 * Mail bodies arrive as plain text and are shown as text, never as HTML.
 * The web preview can't open mail servers, so it explains how to use
 * Zurbax Mail from webmail or Gmail instead.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;

  const WEBMAIL = 'https://webmail.zurbax.com/';

  function linkify(text, out) {
    const re = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]']/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.appendChild(document.createTextNode(text.slice(last, m.index)));
      const u = m[0];
      out.appendChild(el('a', { href: u, text: u, rel: 'noopener noreferrer', onclick: (e) => { e.preventDefault(); Z.openUrl(u); } }));
      last = m.index + u.length;
    }
    if (last < text.length) out.appendChild(document.createTextNode(text.slice(last)));
    return out;
  }
  function fmtWhen(ts) {
    if (!ts) return '';
    const d = new Date(ts * 1000), now = new Date();
    if (d.toDateString() === now.toDateString()) return Z.fmtTime(d);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  const initial = (s) => (String(s || '?').trim()[0] || '?').toUpperCase();
  const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

  // ---------------------------------------------------------------- guide (both modes)
  function guide(email) {
    const addr = email || 'yourname@zurbax.com';
    return el('div', { class: 'ml-cards' }, [
      el('div', { class: 'ml-card' }, [
        el('h4', { html: Z.icon('globe', 18) + 'Webmail' }),
        el('div', { text: 'Read your Zurbax mail in any browser.' }),
        el('button', { class: 'btn tonal', style: { justifySelf: 'start' }, html: Z.icon('upload', 18) + 'Open webmail', onclick: () => Z.openUrl(WEBMAIL) }),
      ]),
      el('div', { class: 'ml-card' }, [
        el('h4', { html: Z.icon('mail', 18) + 'Get it in Gmail' }),
        el('ol', {}, [
          el('li', {}, ['Gmail → Settings → ', el('b', { text: 'Accounts and Import' })]),
          el('li', {}, ['“Check mail from other accounts” → add ', el('code', { text: addr })]),
          el('li', {}, ['POP server ', el('code', { text: 'cpanel.zurbax.com' }), ' port ', el('code', { text: '995' }), ', SSL on']),
          el('li', {}, ['“Send mail as” → SMTP ', el('code', { text: 'cpanel.zurbax.com' }), ' port ', el('code', { text: '465' }), ' (SSL)']),
        ]),
      ]),
      el('div', { class: 'ml-card' }, [
        el('h4', { html: Z.icon('settings', 18) + 'Any other mail app' }),
        el('div', {}, ['IMAP ', el('code', { text: 'cpanel.zurbax.com:993' }), ' (SSL)']),
        el('div', {}, ['SMTP ', el('code', { text: 'cpanel.zurbax.com:465' }), ' (SSL)']),
        el('div', {}, ['Username: your full address, password: your Zurbax password.']),
      ]),
    ]);
  }

  // ---------------------------------------------------------------- preview
  function previewView(win) {
    const box = el('div', { class: 'ml-setup' });
    const paint = () => {
      box.innerHTML = '';
      const st = Z.account.state;
      box.append(
        el('h2', { text: st.user ? 'Hi, ' + st.user.email : 'Zurbax Mail' }),
        el('p', { class: 'muted', text: 'Mail opens your inbox directly on Zurbax OS. This web preview can’t connect to mail servers, but your Zurbax address works everywhere:' }),
        guide(st.user && st.user.email),
      );
      if (!st.user) box.appendChild(Z.accountForm({ title: 'Create your free @zurbax.com address' }));
    };
    paint();
    win.onClose(Z.on('account', paint));
    win.body.appendChild(box);
  }

  // ---------------------------------------------------------------- real OS
  function setupView(win, done) {
    const M = Z.host.mail;
    win.body.innerHTML = '';
    const st = Z.account.state;
    const em = el('input', { type: 'email', placeholder: 'you@zurbax.com', value: st.user ? st.user.email : '', autocomplete: 'username' });
    const pw = el('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
    const nm = el('input', { type: 'text', placeholder: 'Your name (optional)', maxlength: '64', value: (st.profile && st.profile.display_name) || '' });
    const ih = el('input', { type: 'text', placeholder: 'IMAP server (auto)' });
    const ip = el('input', { type: 'number', placeholder: 'IMAP port (993)' });
    const sh = el('input', { type: 'text', placeholder: 'SMTP server (auto)' });
    const sp = el('input', { type: 'number', placeholder: 'SMTP port (465)' });
    const err = el('div', { class: 'acct-err' });
    const adv = el('div', { class: 'ml-form', hidden: true }, [ih, ip, sh, sp]);
    const go = el('button', { class: 'btn filled', type: 'submit', text: 'Connect' });
    const form = el('form', { class: 'ch-settings ch-col', style: { maxWidth: '640px' }, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; go.disabled = true; go.textContent = 'Connecting…';
      try {
        await M.setAccount({ email: em.value.trim(), password: pw.value, name: nm.value.trim(), imap_host: ih.value.trim() || null, imap_port: ip.value ? +ip.value : null, smtp_host: sh.value.trim() || null, smtp_port: sp.value ? +sp.value : null });
        done();
      } catch (ex) { err.textContent = ex.message; go.disabled = false; go.textContent = 'Connect'; }
    } }, [
      el('div', { class: 'ml-form' }, [em, pw]), nm,
      el('button', { class: 'btn text', type: 'button', style: { justifySelf: 'start' }, text: 'Server settings', onclick: () => { adv.hidden = !adv.hidden; } }),
      adv, err, el('div', { class: 'ch-row' }, [go]),
    ]);
    form.querySelectorAll('input').forEach((i) => { i.classList.add('ml-in'); });
    win.body.appendChild(el('div', { class: 'ml-setup' }, [
      el('h2', { text: 'Set up Mail' }),
      el('p', { class: 'muted', text: 'Sign in with your @zurbax.com address, or any other mailbox (Gmail needs an app password).' }),
      form,
      st.user ? null : el('details', { class: 'ml-card' }, [el('summary', { text: 'No address yet? Create a free @zurbax.com account' }), Z.accountForm({ compact: true, onDone: () => { if (Z.account.state.user) em.value = Z.account.state.user.email; } })]),
      guide(st.user && st.user.email),
    ]));
    setTimeout(() => (em.value ? pw : em).focus(), 50);
  }

  function mailView(win, account) {
    const M = Z.host.mail;
    let folders = [], folder = 'INBOX', page = 0, items = [], current = null, search = '';
    const nav = el('nav', { class: 'ml-nav', 'aria-label': 'Folders' });
    const listBox = el('div', { class: 'ml-items' });
    const searchIn = el('input', { type: 'search', placeholder: 'Search mail', 'aria-label': 'Search mail' });
    const pager = el('span', { class: 'muted', style: { fontSize: '.75rem' } });
    const list = el('section', { class: 'ml-list' }, [el('div', { class: 'ml-listhead' }, [el('label', { class: 'ch-search' }, [el('span', { html: Z.icon('search', 16) }), searchIn]), el('button', { class: 'icon-btn', title: 'Refresh', 'aria-label': 'Refresh', html: Z.icon('refresh', 20), onclick: () => loadList() })]), listBox, el('div', { class: 'ml-listhead' }, [el('button', { class: 'icon-btn sm', 'aria-label': 'Newer', html: Z.icon('back', 18), onclick: () => { if (page > 0) { page--; loadList(); } } }), pager, el('button', { class: 'icon-btn sm', 'aria-label': 'Older', html: Z.icon('forward', 18), onclick: () => { page++; loadList(); } })])]);
    const read = el('section', { class: 'ml-read' });
    const root = el('div', { class: 'ml' }, [nav, list, read]);
    win.body.innerHTML = ''; win.body.style.position = 'relative';
    win.body.appendChild(root);
    win.tools.innerHTML = '';
    win.tools.appendChild(el('button', { class: 'icon-btn', title: 'Account', 'aria-label': 'Mail account', html: Z.icon('user', 20), onclick: (e) => Z.showMenu(e.clientX, e.clientY, [
      { label: account.email, icon: 'mail', fn: () => {} },
      { label: 'Open webmail', icon: 'globe', fn: () => Z.openUrl(WEBMAIL) },
      { label: 'Sign out of Mail', icon: 'logout', fn: async () => { await M.clearAccount(); start(win); } },
    ]) }));
    let st = 0;
    searchIn.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => { search = searchIn.value.trim(); page = 0; loadList(); }, 400); });

    const special = (k) => (folders.find((f) => f.special === k) || {}).name;
    const ICON = { inbox: 'inbox', sent: 'send', trash: 'trash', drafts: 'edit', junk: 'shield', archive: 'archive' };
    function paintNav() {
      nav.innerHTML = '';
      nav.appendChild(el('button', { class: 'btn filled ml-compose-b', html: Z.icon('edit', 20) + 'Compose', onclick: () => compose() }));
      folders.forEach((f) => nav.appendChild(el('button', { class: 'ml-folder' + (f.name === folder ? ' on' : ''), onclick: () => { folder = f.name; page = 0; current = null; paintNav(); loadList(); paintRead(); } }, [el('span', { html: Z.icon(ICON[f.special] || 'folder', 18) }), f.label])));
    }
    async function loadFolders() {
      try { folders = (await M.folders()).folders; } catch (e) { folders = [{ name: 'INBOX', label: 'Inbox', special: 'inbox' }]; showErr(e); }
      paintNav();
    }
    function showErr(e) {
      listBox.innerHTML = '';
      listBox.appendChild(el('div', { class: 'ml-empty' }, [el('span', { html: Z.icon('wifiOff', 32) }), el('div', { text: e.message }), el('button', { class: 'btn tonal', text: 'Try again', onclick: () => loadList() }), e.message.includes('password') ? el('button', { class: 'btn text', text: 'Change account', onclick: async () => { await M.clearAccount(); start(win); } }) : null]));
    }
    async function loadList() {
      listBox.innerHTML = '';
      listBox.appendChild(el('div', { class: 'ml-empty' }, [el('div', { class: 'ch-spin' })]));
      try {
        const r = await M.list(folder, page, search);
        if (r.pages && page >= r.pages) { page = Math.max(0, r.pages - 1); return loadList(); }
        items = r.items;
        pager.textContent = r.total ? (page * 40 + 1) + '–' + Math.min(r.total, (page + 1) * 40) + ' of ' + r.total : '';
        paintList();
      } catch (e) { showErr(e); }
    }
    function paintList() {
      listBox.innerHTML = '';
      if (!items.length) { listBox.appendChild(el('div', { class: 'ml-empty' }, [el('span', { html: Z.icon('inbox', 32) }), el('div', { text: search ? 'No mail matches “' + search + '”' : 'Nothing here' })])); return; }
      items.forEach((it) => listBox.appendChild(el('button', { class: 'ml-item' + (it.seen ? '' : ' unseen') + (current && current.uid === it.uid ? ' on' : ''), onclick: () => openMsg(it) }, [
        el('span', { class: 'from', text: it.from || it.from_addr || '(unknown)' }), el('time', { text: fmtWhen(it.date) }),
        el('span', { class: 'subj', text: it.subject || '(no subject)' }),
      ])));
    }
    async function openMsg(it) {
      root.classList.add('reading');
      read.innerHTML = ''; read.appendChild(el('div', { class: 'ml-empty' }, [el('div', { class: 'ch-spin' })]));
      try {
        current = await M.message(folder, it.uid);
        it.seen = true; paintList(); paintRead();
      } catch (e) { read.innerHTML = ''; read.appendChild(el('div', { class: 'ml-empty', text: e.message })); }
    }
    function paintRead() {
      read.innerHTML = '';
      if (!current) { root.classList.remove('reading'); read.appendChild(el('div', { class: 'ml-empty' }, [el('span', { html: Z.icon('mail', 40) }), el('div', { text: 'Select a message to read it' })])); return; }
      const m = current;
      const trash = special('trash'), inTrash = folder === trash;
      const archive = special('archive');
      read.append(
        el('div', { class: 'ml-readhead' }, [
          el('div', { class: 'ch-row', style: { marginBottom: '8px' } }, [
            el('button', { class: 'icon-btn', title: 'Back', 'aria-label': 'Back to list', html: Z.icon('back', 20), onclick: () => { current = null; paintRead(); paintList(); } }),
            el('div', { class: 'ch-fill' }),
            el('button', { class: 'icon-btn', title: 'Reply', 'aria-label': 'Reply', html: Z.icon('reply', 20), onclick: () => compose(m, 'reply') }),
            el('button', { class: 'icon-btn', title: 'Forward', 'aria-label': 'Forward', html: Z.icon('send', 20), onclick: () => compose(m, 'forward') }),
            el('button', { class: 'icon-btn', title: 'Mark unread', 'aria-label': 'Mark unread', html: Z.icon('mail', 20), onclick: async () => { await M.flag(folder, m.uid, false).catch(() => {}); const it = items.find((x) => x.uid === m.uid); if (it) it.seen = false; current = null; paintRead(); paintList(); } }),
            archive && folder !== archive ? el('button', { class: 'icon-btn', title: 'Archive', 'aria-label': 'Archive', html: Z.icon('archive', 20), onclick: () => moveTo(archive) }) : null,
            el('button', { class: 'icon-btn', title: inTrash || !trash ? 'Delete forever' : 'Move to Trash', 'aria-label': 'Delete', html: Z.icon('trash', 20), onclick: async () => {
              if (inTrash || !trash) { if (!await Z.confirmDialog('Delete forever?', 'This message will be removed from the server.', 'Delete')) return; moveTo('__delete__'); } else moveTo(trash);
            } }),
          ]),
          el('h2', { text: m.subject || '(no subject)' }),
          el('div', { class: 'ml-meta' }, [
            el('span', { class: 'ch-av', style: { width: '40px', height: '40px', '--uh': hueOf(m.from), fontSize: '17px' }, text: initial(m.from.replace(/^"/, '')) }),
            el('div', {}, [el('b', { text: m.from }), el('small', { text: 'to ' + m.to + (m.cc ? ', cc ' + m.cc : '') }), el('small', { text: m.date })]),
          ]),
        ]),
        linkify(m.text || '(This message has no text.)', el('div', { class: 'ml-body' })),
        m.attachments.length ? el('div', { class: 'ml-atts' }, m.attachments.map((a) => el('button', { class: 'ml-att', title: 'Save to Downloads', onclick: async () => {
          try { const res = await M.attachment(folder, m.uid, a.index); Z.notify({ title: 'Saved to Downloads', body: res.path, icon: 'download', app: 'Mail' }); } catch (e) { Z.notify({ title: 'Couldn’t save', body: e.message, app: 'Mail' }); }
        } }, [el('span', { html: Z.icon('file', 18) }), a.name + ' · ' + Z.fmtBytes(a.size)]))) : null,
      );
    }
    async function moveTo(dest) {
      const m = current;
      try { await M.move(folder, m.uid, dest); items = items.filter((x) => x.uid !== m.uid); current = null; paintList(); paintRead(); }
      catch (e) { Z.notify({ title: 'Mail', body: e.message, app: 'Mail' }); }
    }
    function compose(src, mode) {
      win.body.querySelectorAll('.ml-compose').forEach((x) => x.remove());
      const addr = (s) => { const mm = /<([^>]+)>/.exec(s || ''); return mm ? mm[1] : (s || '').trim(); };
      const to = el('input', { type: 'text', placeholder: 'To', 'aria-label': 'To', value: src && mode === 'reply' ? addr(src.from) : '' });
      const cc = el('input', { type: 'text', placeholder: 'Cc', 'aria-label': 'Cc' });
      const subj = el('input', { type: 'text', placeholder: 'Subject', 'aria-label': 'Subject', maxlength: '300', value: src ? ((mode === 'reply' ? 'Re: ' : 'Fwd: ') + src.subject.replace(/^(re|fwd?):\s*/i, '')) : '' });
      const body = el('textarea', { placeholder: 'Write something chill…', 'aria-label': 'Message' });
      if (src) body.value = '\n\n' + (mode === 'reply' ? 'On ' + src.date + ', ' + src.from + ' wrote:\n' + src.text.split('\n').map((l) => '> ' + l).join('\n') : '---------- Forwarded message ----------\nFrom: ' + src.from + '\nDate: ' + src.date + '\nSubject: ' + src.subject + '\nTo: ' + src.to + '\n\n' + src.text);
      const send = el('button', { class: 'btn filled', html: Z.icon('send', 18) + 'Send' });
      const box = el('div', { class: 'ml-compose', role: 'dialog', 'aria-label': 'New message' }, [
        el('header', {}, [el('span', { text: mode === 'reply' ? 'Reply' : mode === 'forward' ? 'Forward' : 'New message' }), el('button', { class: 'icon-btn sm', 'aria-label': 'Close', html: Z.icon('close', 18), onclick: () => box.remove() })]),
        to, cc, subj, body,
        el('footer', {}, [send, el('span', { class: 'muted', style: { fontSize: '.78rem' }, text: 'from ' + account.email })]),
      ]);
      send.addEventListener('click', async () => {
        send.disabled = true;
        try {
          await M.send({ to: to.value, cc: cc.value, subject: subj.value, text: body.value, in_reply_to: src && mode === 'reply' ? src.message_id : '', references: src && mode === 'reply' ? src.references : '' });
          box.remove(); Z.notify({ title: 'Sent', body: subj.value || '(no subject)', icon: 'send', app: 'Mail' });
        } catch (e) { send.disabled = false; Z.notify({ title: 'Not sent', body: e.message, icon: 'info', app: 'Mail' }); }
      });
      win.body.appendChild(box);
      setTimeout(() => (to.value ? body : to).focus(), 30);
      if (src && mode === 'reply') body.setSelectionRange(0, 0);
    }
    win.compose = compose;
    loadFolders(); loadList(); paintRead();
  }

  async function start(win) {
    if (!Z.host.real) return previewView(win);
    win.body.innerHTML = '';
    win.body.appendChild(el('div', { class: 'ml-empty' }, [el('div', { class: 'ch-spin' })]));
    let acc;
    try { acc = await Z.host.mail.account(); } catch (e) { acc = { configured: false }; }
    if (acc.configured) mailView(win, acc); else setupView(win, () => start(win));
  }

  Z.registerApp({
    id: 'mail', name: 'Mail', icon: 'mail', hue: 205, w: 1100, h: 680, single: true, keywords: 'email inbox zurbax gmail imap',
    launch(win) { start(win); },
  });
})();

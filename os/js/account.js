/* Zurbax OS - Zurbax account (name@zurbax.com).
 * One account for Zurbax Chat and Mail. Accounts are created by the
 * zurbax-signup function (rate limited, username rules, optional real mailbox);
 * after that the session is kept, so Chat signs you in automatically.
 */
(function () {
  'use strict';
  const Z = window.Z;

  const URL = 'https://kbkdtitejsexeatyqwbn.supabase.co';
  // Publishable key: safe to ship, every table is protected by row level security.
  const KEY = 'sb_publishable_kAVtLDkD-u4r0V9KvsLBYA_aPQJZd4q';
  const DOMAIN = 'zurbax.com';
  const USERNAME = /^[a-z0-9][a-z0-9._-]{2,23}$/;

  const state = { ready: false, user: null, profile: null };
  let sb = null;
  if (window.supabase && window.supabase.createClient) {
    sb = window.supabase.createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'zurbax.account', detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 8 } },
    });
  }

  async function loadProfile() {
    if (!state.user) { state.profile = null; return; }
    const { data } = await sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
    state.profile = data || null;
  }
  function changed() { Z.emit('account', state); }

  async function init() {
    if (!sb) { state.ready = true; changed(); return; }
    try {
      const { data } = await sb.auth.getSession();
      state.user = data.session ? data.session.user : null;
      await loadProfile();
    } catch (e) { state.user = null; }
    state.ready = true; changed();
    sb.auth.onAuthStateChange((ev, session) => {
      const was = state.user && state.user.id;
      state.user = session ? session.user : null;
      if ((state.user && state.user.id) !== was) loadProfile().then(changed, changed);
    });
  }

  const toEmail = (name) => {
    name = String(name || '').trim().toLowerCase();
    return name.includes('@') ? name : name + '@' + DOMAIN;
  };

  // Mail on the real OS reads the same credentials (kept by hostd, mode 0600).
  async function rememberForMail(email, password) {
    if (!Z.host.real || !Z.host.mail) return;
    try { await Z.host.mail.setAccount({ email, password, zurbax: true }); } catch (e) { /* Mail can be set up later */ }
  }

  Z.account = {
    DOMAIN, USERNAME,
    get sb() { return sb; },
    get state() { return state; },
    available: () => !!sb,
    signedIn: () => !!state.user,
    email: () => state.user ? state.user.email : null,
    toEmail,
    async signUp({ username, password, displayName }) {
      if (!sb) throw new Error('Zurbax accounts need an internet connection.');
      const r = await fetch(URL + '/functions/v1/zurbax-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: KEY },
        body: JSON.stringify({ username, password, display_name: displayName }),
      });
      let j = {};
      try { j = await r.json(); } catch (e) { /* */ }
      if (!r.ok || !j.ok) throw new Error(j.error || 'Could not create the account (HTTP ' + r.status + ').');
      await Z.account.signIn(j.email, password);
      return j;
    },
    async signIn(name, password) {
      if (!sb) throw new Error('Zurbax accounts need an internet connection.');
      const email = toEmail(name);
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong username or password.' : error.message);
      state.user = data.user; await loadProfile(); changed();
      rememberForMail(email, password);
      return state;
    },
    async signOut() {
      if (sb) await sb.auth.signOut().catch(() => {});
      state.user = null; state.profile = null; changed();
    },
    async updateProfile(fields) {
      const { data, error } = await sb.from('profiles').update(fields).eq('id', state.user.id).select().single();
      if (error) throw new Error(error.message);
      state.profile = data; changed();
      return data;
    },
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw new Error(error.message);
    },
  };

  // A small sign-in / create-account form used by Chat, Mail, Settings and Setup.
  // opts: { compact, onDone, title }
  Z.accountForm = function (opts) {
    const o = opts || {};
    const el = Z.el;
    let mode = 'create';
    const root = el('div', { class: 'acct-form' + (o.compact ? ' compact' : '') });
    const render = () => {
      root.innerHTML = '';
      const user = el('input', { type: 'text', autocomplete: 'username', spellcheck: 'false', maxlength: '24', placeholder: 'yourname', 'aria-label': 'Username' });
      const disp = el('input', { type: 'text', maxlength: '32', placeholder: 'Display name (optional)', 'aria-label': 'Display name' });
      const pw = el('input', { type: 'password', autocomplete: mode === 'create' ? 'new-password' : 'current-password', placeholder: 'Password', 'aria-label': 'Password' });
      const pw2 = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Repeat password', 'aria-label': 'Repeat password' });
      const err = el('div', { class: 'acct-err', role: 'alert' });
      const go = el('button', { class: 'btn filled', type: 'submit', text: mode === 'create' ? 'Create account' : 'Sign in' });
      const addr = el('div', { class: 'acct-addr' }, [user, el('span', { text: '@' + DOMAIN })]);
      const form = el('form', { class: 'acct-fields', novalidate: true }, mode === 'create'
        ? [addr, disp, pw, pw2, err, go]
        : [addr, pw, err, go]);
      user.addEventListener('input', () => { user.value = user.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.textContent = '';
        const u = user.value.trim();
        if (mode === 'create') {
          if (!USERNAME.test(u)) return (err.textContent = 'Usernames are 3-24 characters: a-z, 0-9, dot, dash or underscore.');
          if (pw.value.length < 8) return (err.textContent = 'Use a password with at least 8 characters.');
          if (pw.value !== pw2.value) return (err.textContent = 'The passwords don’t match.');
        } else if (!u || !pw.value) return (err.textContent = 'Enter your username and password.');
        go.disabled = true; go.textContent = mode === 'create' ? 'Creating…' : 'Signing in…';
        try {
          if (mode === 'create') {
            const r = await Z.account.signUp({ username: u, password: pw.value, displayName: disp.value.trim() });
            Z.notify({ title: 'Welcome to Zurbax, ' + u + '!', body: r.mailbox ? r.email + ' is ready in Mail and Chat.' : 'You’re signed in to Zurbax Chat as ' + r.email + '.', icon: 'chat', app: 'Zurbax account' });
          } else await Z.account.signIn(u, pw.value);
          if (o.onDone) o.onDone();
        } catch (ex) {
          err.textContent = ex.message; go.disabled = false; go.textContent = mode === 'create' ? 'Create account' : 'Sign in';
        }
      });
      root.appendChild(el('div', { class: 'acct-head' }, [
        el('div', { class: 'acct-logo', html: Z.logoSVG(44) }),
        el('h3', { text: o.title || (mode === 'create' ? 'Get your free @' + DOMAIN + ' account' : 'Sign in to Zurbax') }),
        el('p', { class: 'muted', text: mode === 'create'
          ? 'One account for Zurbax Chat and Mail. Free, no payments, ever.'
          : 'Use your Zurbax username (or full @' + DOMAIN + ' address).' }),
      ]));
      root.appendChild(form);
      root.appendChild(el('button', { class: 'btn text acct-switch', type: 'button',
        text: mode === 'create' ? 'I already have an account' : 'Create a new account',
        onclick: () => { mode = mode === 'create' ? 'signin' : 'create'; render(); } }));
      if (!sb) { err.textContent = 'Zurbax accounts can’t load right now. Check your connection.'; go.disabled = true; }
      setTimeout(() => { if (root.isConnected) user.focus(); }, 60);
    };
    render();
    return root;
  };

  init();
})();

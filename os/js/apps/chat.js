/* Zurbax OS - Zurbax Chat.
 * A free chat app (servers, channels, DMs, friends, reactions) on Supabase.
 * It lives in a panel attached to the top-right corner, opened from the
 * top-right notch. Everything other people write is rendered as text nodes,
 * never as HTML.
 */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const A = Z.account;

  const EMOJI = ['👍', '❤️', '😂', '🔥', '🎉', '😮', '😢', '👀', '✅', '💯', '🙏', '😎', '🤔', '👏', '🚀', '⭐', '😄', '😅', '🥳', '😴', '💛', '👋', '🤝', '💀', '🍕', '☕', '🎮', '🎵', '📌', '⚡'];
  const PAGE = 50;
  const GROUP_MS = 7 * 60 * 1000;

  // ------------------------------------------------------------ state
  const S = {
    view: 'server',          // server | dms | friends | settings
    serverId: Z.store.get('chat.server', null),
    channelId: null,
    servers: [], categories: {}, channels: {},   // channels: id -> channel
    members: {},             // serverId -> [user ids]
    profiles: {},            // id -> profile
    messages: {},            // channelId -> [msg]  (ascending)
    full: {},                // channelId -> true when no older messages
    reactions: {},           // messageId -> [{user_id, emoji}]
    friends: [],             // friendship rows
    dms: [],                 // [{channel_id, other}]
    online: new Set(),
    lastRead: Z.store.get('chat.read', {}),
    bell: [],                // recent mentions/DMs
    right: Z.store.get('chat.right', 'friends'),
    replyTo: null,
    collapsed: Z.store.get('chat.collapsed', {}),
    loaded: false,
  };
  let rt = null, presence = null, panel = null, ui = {};
  const me = () => A.state.user && A.state.user.id;
  const myName = () => (A.state.profile && A.state.profile.username) || '';
  const sb = () => A.sb;
  const saveRead = () => Z.store.set('chat.read', S.lastRead);

  // ------------------------------------------------------------ helpers
  function avatar(p, size) {
    const s = size || 40;
    const name = p ? (p.display_name || p.username) : '?';
    const a = el('span', { class: 'ch-av', style: { width: s + 'px', height: s + 'px', '--uh': p ? p.avatar_hue : 45, fontSize: Math.round(s * 0.42) + 'px' }, text: (name.trim()[0] || '?').toUpperCase() });
    if (p && S.online.has(p.id) && p.status !== 'invisible') a.appendChild(el('i', { class: 'ch-dot ' + (p.status || 'online') }));
    return a;
  }
  const nameOf = (id) => { const p = S.profiles[id]; return p ? (p.display_name || p.username) : 'Someone'; };
  function when(ts) {
    const d = new Date(ts), now = new Date();
    const y = new Date(now); y.setDate(now.getDate() - 1);
    const t = Z.fmtTime(d);
    if (d.toDateString() === now.toDateString()) return 'Today at ' + t;
    if (d.toDateString() === y.toDateString()) return 'Yesterday at ' + t;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ' ' + t;
  }
  function errToast(e) { Z.notify({ title: 'Zurbax Chat', body: (e && e.message) || String(e), icon: 'info', app: 'Zurbax Chat' }); }
  async function q(promise) { const { data, error } = await promise; if (error) throw new Error(error.message); return data; }

  async function needProfiles(ids) {
    const miss = [...new Set(ids)].filter((id) => id && !S.profiles[id]);
    if (!miss.length) return;
    for (let i = 0; i < miss.length; i += 100) {
      const rows = await q(sb().from('profiles').select('id, username, display_name, avatar_hue, status, bio').in('id', miss.slice(i, i + 100)));
      rows.forEach((p) => { S.profiles[p.id] = p; });
    }
  }

  // Safe little markdown: **bold** *italic* ~~strike~~ `code` ```blocks``` links @mentions
  const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)|(~~[^~\n]+~~)|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])|(@[a-z0-9._-]{3,24})/gi;
  function inline(text, out) {
    let last = 0, m;
    INLINE.lastIndex = 0;
    while ((m = INLINE.exec(text))) {
      if (m.index > last) out.appendChild(document.createTextNode(text.slice(last, m.index)));
      const t = m[0];
      if (m[1]) out.appendChild(el('code', { text: t.slice(1, -1) }));
      else if (m[2]) out.appendChild(el('strong', { text: t.slice(2, -2) }));
      else if (m[3]) out.appendChild(el('em', { text: t.slice(1, -1) }));
      else if (m[4]) out.appendChild(el('s', { text: t.slice(2, -2) }));
      else if (m[5]) out.appendChild(el('a', { href: t, text: t, rel: 'noopener noreferrer', onclick: (e) => { e.preventDefault(); Z.openUrl(t); } }));
      else if (m[6]) out.appendChild(el('span', { class: 'ch-mention' + (t.slice(1).toLowerCase() === myName() ? ' me' : ''), text: t }));
      last = m.index + t.length;
    }
    if (last < text.length) out.appendChild(document.createTextNode(text.slice(last)));
  }
  function richText(text) {
    const frag = el('div', { class: 'ch-text' });
    String(text).split(/```/).forEach((part, i) => {
      if (i % 2) frag.appendChild(el('pre', { text: part.replace(/^\w*\n/, '').replace(/\n$/, '') }));
      else inline(part, frag);
    });
    return frag;
  }
  const mentionsMe = (text) => !!myName() && new RegExp('(^|[^a-z0-9._-])@' + myName().replace(/[.]/g, '\\.') + '(?![a-z0-9._-])', 'i').test(text);

  // ------------------------------------------------------------ loading
  async function loadAll() {
    const uid = me(); if (!uid) return;
    const mem = await q(sb().from('server_members').select('server_id, role').eq('user_id', uid));
    const ids = mem.map((m) => m.server_id);
    S.servers = ids.length ? await q(sb().from('servers').select('*').in('id', ids).order('created_at')) : [];
    S.servers.forEach((s) => { s.role = (mem.find((m) => m.server_id === s.id) || {}).role; });
    S.servers.sort((a, b) => (b.is_official - a.is_official) || (a.created_at < b.created_at ? -1 : 1));
    const [cats, chans] = await Promise.all([
      ids.length ? q(sb().from('categories').select('*').in('server_id', ids).order('position')) : [],
      q(sb().from('channels').select('*').order('position')),
    ]);
    S.categories = {}; cats.forEach((c) => { (S.categories[c.server_id] = S.categories[c.server_id] || []).push(c); });
    S.channels = {}; chans.forEach((c) => { S.channels[c.id] = c; });
    await loadFriends();
    await loadDMs();
    if (!S.servers.find((s) => s.id === S.serverId)) S.serverId = S.servers[0] ? S.servers[0].id : null;
    S.loaded = true;
  }
  async function loadFriends() {
    S.friends = await q(sb().from('friendships').select('*'));
    await needProfiles(S.friends.flatMap((f) => [f.requester, f.addressee]));
  }
  async function loadDMs() {
    const rows = await q(sb().from('dm_members').select('channel_id, user_id'));
    const by = {};
    rows.forEach((r) => { (by[r.channel_id] = by[r.channel_id] || []).push(r.user_id); });
    S.dms = Object.keys(by).map((cid) => ({ channel_id: cid, other: by[cid].find((u) => u !== me()) || me() }));
    await needProfiles(S.dms.map((d) => d.other));
    S.dms.sort((a, b) => ((S.channels[b.channel_id] || {}).last_message_id || 0) - ((S.channels[a.channel_id] || {}).last_message_id || 0));
  }
  async function loadMembers(sid) {
    const rows = await q(sb().from('server_members').select('user_id, role').eq('server_id', sid).limit(1000));
    S.members[sid] = rows;
    await needProfiles(rows.map((r) => r.user_id));
  }
  async function loadMessages(cid, older) {
    const have = S.messages[cid] || [];
    let qy = sb().from('messages').select('*').eq('channel_id', cid).order('id', { ascending: false }).limit(PAGE);
    if (older && have.length) qy = qy.lt('id', have[0].id);
    const rows = (await q(qy)).reverse();
    if (rows.length < PAGE) S.full[cid] = true;
    S.messages[cid] = older ? rows.concat(have) : rows;
    await needProfiles(rows.map((m) => m.author_id));
    if (rows.length) {
      const re = await q(sb().from('reactions').select('message_id, user_id, emoji').in('message_id', rows.map((m) => m.id)));
      rows.forEach((m) => { S.reactions[m.id] = []; });
      re.forEach((r) => S.reactions[r.message_id].push(r));
    }
  }

  // ------------------------------------------------------------ realtime
  function subscribe() {
    unsubscribe();
    rt = sb().channel('zx-db')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => onMessage(p.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, (p) => onMessageEdit(p.new))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) => onMessageDelete(p.old))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reactions' }, (p) => onReaction(p.new, true))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'reactions' }, (p) => onReaction(p.old, false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channels' }, () => softReload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => softReload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'server_members' }, () => softReload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servers' }, () => softReload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, (p) => onFriendship(p))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (p) => { S.profiles[p.new.id] = Object.assign(S.profiles[p.new.id] || {}, p.new); renderSoon(); })
      .subscribe();
    const status = (A.state.profile && A.state.profile.status) || 'online';
    presence = sb().channel('zx-online', { config: { presence: { key: me() } } });
    presence.on('presence', { event: 'sync' }, () => {
      S.online = new Set(Object.keys(presence.presenceState()));
      renderSoon();
    }).subscribe((st) => { if (st === 'SUBSCRIBED' && status !== 'invisible') presence.track({ at: Date.now() }); });
  }
  function unsubscribe() {
    if (rt) { sb().removeChannel(rt); rt = null; }
    if (presence) { sb().removeChannel(presence); presence = null; }
    S.online = new Set();
  }
  let reloadT = 0;
  function softReload() {
    clearTimeout(reloadT);
    reloadT = setTimeout(async () => {
      try { await loadAll(); if (S.serverId) await loadMembers(S.serverId).catch(() => {}); } catch (e) { /* offline */ }
      render();
    }, 400);
  }
  async function onMessage(m) {
    const ch = S.channels[m.channel_id];
    if (!ch) { softReload(); return; }
    ch.last_message_id = Math.max(ch.last_message_id || 0, m.id);
    await needProfiles([m.author_id]).catch(() => {});
    const list = S.messages[m.channel_id];
    if (list && !list.find((x) => x.id === m.id)) { list.push(m); S.reactions[m.id] = []; }
    const looking = isOpen() && S.channelId === m.channel_id && document.hasFocus();
    if (m.author_id === me() || looking) { S.lastRead[m.channel_id] = m.id; saveRead(); }
    else if (ch.kind === 'dm' || mentionsMe(m.content)) {
      const where = ch.kind === 'dm' ? 'Direct message' : '#' + ch.name;
      S.bell.unshift({ id: m.id, channel_id: m.channel_id, author_id: m.author_id, content: m.content, where, at: m.created_at });
      S.bell = S.bell.slice(0, 30);
      if (ch.kind === 'dm') { await loadDMs().catch(() => {}); }
      if (Z.store.get(ch.kind === 'dm' ? 'chat.notify.dm' : 'chat.notify.mention', true)) Z.notify({ title: nameOf(m.author_id) + ' · ' + where, body: m.content.slice(0, 140), icon: 'chat', app: 'Zurbax Chat' });
    }
    if (S.channelId === m.channel_id && isOpen()) appendMessage(m); else renderSoon();
    updatePip();
  }
  function onMessageEdit(m) {
    const list = S.messages[m.channel_id]; if (!list) return;
    const i = list.findIndex((x) => x.id === m.id); if (i < 0) return;
    list[i] = m;
    if (S.channelId === m.channel_id) renderMessages(true);
  }
  function onMessageDelete(old) {
    for (const cid in S.messages) {
      const list = S.messages[cid]; const i = list.findIndex((x) => x.id === old.id);
      if (i >= 0) { list.splice(i, 1); if (S.channelId === cid) renderMessages(true); return; }
    }
  }
  function onReaction(r, add) {
    const list = S.reactions[r.message_id]; if (!list) return;
    const i = list.findIndex((x) => x.user_id === r.user_id && x.emoji === r.emoji);
    if (add && i < 0) list.push({ message_id: r.message_id, user_id: r.user_id, emoji: r.emoji });
    if (!add && i >= 0) list.splice(i, 1);
    const row = ui.msgs && ui.msgs.querySelector('[data-mid="' + r.message_id + '"] .ch-reacts');
    if (row) row.replaceWith(reactionsRow(r.message_id));
  }
  async function onFriendship(p) {
    const row = p.new && p.new.id ? p.new : null;
    await loadFriends().catch(() => {});
    if (row && p.eventType === 'INSERT' && row.addressee === me()) {
      Z.notify({ title: 'Friend request', body: nameOf(row.requester) + ' wants to be friends.', icon: 'people', app: 'Zurbax Chat' });
      S.bell.unshift({ id: 'f' + row.id, friend: row.requester, where: 'Friend request', at: row.created_at });
    }
    renderSoon(); updatePip();
  }

  // ------------------------------------------------------------ unread
  const unread = (cid) => { const c = S.channels[cid]; return !!c && (c.last_message_id || 0) > (S.lastRead[cid] || 0); };
  const serverUnread = (sid) => Object.values(S.channels).some((c) => c.server_id === sid && unread(c.id));
  const dmUnread = () => S.dms.filter((d) => unread(d.channel_id)).length;
  const pending = () => S.friends.filter((f) => f.status === 'pending' && f.addressee === me()).length;
  function markRead(cid) {
    const c = S.channels[cid]; if (!c) return;
    if ((S.lastRead[cid] || 0) < (c.last_message_id || 0)) { S.lastRead[cid] = c.last_message_id; saveRead(); }
  }
  function updatePip() {
    const n = dmUnread() + pending() + S.bell.filter((b) => !b.seen).length;
    const pip = document.getElementById('chat-pip');
    if (pip) pip.classList.toggle('show', n > 0 && !isOpen());
    Z.emit('chat:badge', n);
  }

  // ------------------------------------------------------------ panel
  const isOpen = () => !!panel && panel.classList.contains('open');
  function build() {
    panel = document.getElementById('chat');
    panel.innerHTML = '';
    ui = {};
    ui.top = el('div', { class: 'ch-top' });
    ui.rail = el('nav', { class: 'ch-rail', 'aria-label': 'Chat sections' });
    ui.side = el('aside', { class: 'ch-side' });
    ui.main = el('section', { class: 'ch-main' });
    ui.right = el('aside', { class: 'ch-right' });
    ui.body = el('div', { class: 'ch-body' }, [ui.rail, ui.side, ui.main, ui.right]);
    panel.appendChild(el('div', { class: 'ch-frame' }, [ui.top, ui.body]));
  }
  let renderQueued = false;
  function renderSoon() { if (renderQueued || !isOpen()) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; render(); }); }

  async function open(args) {
    if (!panel) build();
    if (args && args.toggle && isOpen()) return Z.shell.hideOverlay();
    Z.shell.showOverlay('chat');
  }
  async function onShow() {
    if (!panel) build();
    updatePip();
    if (!A.state.ready) { await new Promise((res) => { const off = Z.on('account', () => { off(); res(); }); }); }
    if (!A.signedIn()) return renderSignedOut();
    if (!S.loaded) {
      renderLoading();
      try { await loadAll(); subscribe(); } catch (e) { return renderError(e); }
    }
    if (S.view === 'server') selectServer(S.serverId); else render();
  }
  function renderLoading() {
    ui.top.innerHTML = ''; ui.top.appendChild(topRight());
    ui.body.classList.add('blank');
    ui.main.innerHTML = '';
    ui.main.appendChild(el('div', { class: 'ch-empty' }, [el('div', { class: 'ch-spin' }), el('div', { class: 'muted', text: 'Loading Zurbax Chat…' })]));
  }
  function renderError(e) {
    ui.body.classList.add('blank');
    ui.main.innerHTML = '';
    ui.main.appendChild(el('div', { class: 'ch-empty' }, [
      el('div', { class: 'ch-empty-ic', html: Z.icon('wifiOff', 36) }),
      el('div', { text: 'Can’t reach Zurbax Chat' }),
      el('div', { class: 'muted', text: e.message }),
      el('button', { class: 'btn tonal', text: 'Try again', onclick: () => { S.loaded = false; onShow(); } }),
    ]));
  }
  function renderSignedOut() {
    ui.top.innerHTML = ''; ui.top.appendChild(el('div', { class: 'ch-brand' }, [el('span', { html: Z.icon('chat', 20) }), el('b', { text: 'Zurbax Chat' })])); ui.top.appendChild(el('div', { class: 'ch-fill' })); ui.top.appendChild(closeBtn());
    ui.body.classList.add('blank');
    ui.main.innerHTML = '';
    ui.main.appendChild(el('div', { class: 'ch-welcome' }, [
      el('div', { class: 'ch-hero' }, [
        el('h2', { text: 'Talk with everyone on Zurbax.' }),
        el('p', { class: 'muted', text: 'Servers, channels, friends and direct messages. Create a free @zurbax.com address and you’re in, on every Zurbax OS computer you sign in to.' }),
        el('ul', { class: 'ch-perks' }, ['Free forever, no payments', 'Your own name@zurbax.com', 'Join the Zurbax Lounge right away'].map((t) => el('li', {}, [el('span', { html: Z.icon('check', 16) }), t]))),
      ]),
      Z.accountForm({ onDone: () => { S.loaded = false; onShow(); } }),
    ]));
  }
  function closeBtn() { return el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close chat', html: Z.icon('close', 20), onclick: () => Z.shell.hideOverlay() }); }

  function render() {
    if (!panel || !A.signedIn()) return;
    ui.body.classList.remove('blank');
    renderTop(); renderRail(); renderSide(); renderMain(); renderRight();
    updatePip();
  }

  // ---- top bar: server tabs + icons
  function renderTop() {
    ui.top.innerHTML = '';
    const tabs = el('div', { class: 'ch-tabs', role: 'tablist' });
    S.servers.forEach((s) => {
      const on = S.view === 'server' && S.serverId === s.id;
      const t = el('button', { class: 'ch-tab' + (on ? ' on' : ''), role: 'tab', 'aria-selected': String(on), title: s.name, onclick: () => selectServer(s.id) }, [
        el('span', { class: 'ch-sicon', style: { '--sh': s.hue }, text: s.icon }),
        el('span', { class: 'ch-tab-t' }, [el('b', { text: s.name }), el('small', { text: s.member_count + (s.member_count === 1 ? ' member' : ' members') })]),
      ]);
      if (serverUnread(s.id) && !on) t.appendChild(el('i', { class: 'ch-unread-dot' }));
      tabs.appendChild(t);
    });
    tabs.appendChild(el('button', { class: 'ch-tab add', title: 'Create or join a server', 'aria-label': 'Create or join a server', html: Z.icon('plus', 20), onclick: () => serverDialog() }));
    ui.top.appendChild(tabs);
    ui.top.appendChild(topRight());
  }
  function topRight() {
    const badge = (n) => n ? el('i', { class: 'ch-badge', text: n > 9 ? '9+' : String(n) }) : null;
    const p = A.state.profile;
    const bellN = S.bell.filter((b) => !b.seen).length;
    return el('div', { class: 'ch-icons' }, [
      el('button', { class: 'icon-btn' + (S.view === 'friends' ? ' on' : ''), title: 'Friends', 'aria-label': 'Friends', onclick: () => setView('friends') }, [el('span', { html: Z.icon('people', 20) }), badge(pending())]),
      el('button', { class: 'icon-btn' + (S.view === 'dms' ? ' on' : ''), title: 'Direct messages', 'aria-label': 'Direct messages', onclick: () => setView('dms') }, [el('span', { html: Z.icon('chat', 20) }), badge(dmUnread())]),
      el('button', { class: 'icon-btn', title: 'Notifications', 'aria-label': 'Notifications', onclick: (e) => bellMenu(e.currentTarget) }, [el('span', { html: Z.icon('bell', 20) }), badge(bellN)]),
      el('button', { class: 'ch-me', title: 'You', 'aria-label': 'Your profile', onclick: () => setView('settings') }, [avatar(p ? Object.assign({ id: me() }, p) : null, 32)]),
      closeBtn(),
    ]);
  }

  // ---- left rail
  function renderRail() {
    ui.rail.innerHTML = '';
    const item = (view, icon, label, n) => el('button', { class: 'ch-rail-b' + (S.view === view ? ' on' : ''), title: label, 'aria-label': label, onclick: () => setView(view) }, [el('span', { html: Z.icon(icon, 22) }), n ? el('i', { class: 'ch-badge', text: String(Math.min(n, 9)) }) : null]);
    ui.rail.append(
      el('div', { class: 'ch-rail-logo', html: Z.logoSVG(30) }),
      item('server', 'hash', 'Servers'),
      item('dms', 'chat', 'Direct messages', dmUnread()),
      item('friends', 'people', 'Friends', pending()),
      el('div', { class: 'ch-fill' }),
      item('settings', 'settings', 'Chat settings'),
    );
  }
  function setView(v) { S.view = v; if (v === 'server') selectServer(S.serverId); else { if (v === 'dms' && !S.dms.find((d) => d.channel_id === S.channelId)) S.channelId = S.dms[0] ? S.dms[0].channel_id : null; render(); if (v === 'dms' && S.channelId) openChannel(S.channelId); } }
  async function selectServer(sid) {
    S.view = 'server'; S.serverId = sid; Z.store.set('chat.server', sid);
    const ch = S.channels[S.channelId];
    if (!ch || ch.server_id !== sid) {
      const saved = Z.store.get('chat.last.' + sid, null);
      const list = serverChannels(sid);
      S.channelId = (saved && S.channels[saved] && S.channels[saved].server_id === sid) ? saved : (list.find((c) => c.name === 'general') || list[0] || {}).id || null;
    }
    render();
    if (sid && !S.members[sid]) loadMembers(sid).then(renderSoon, () => {});
    if (S.channelId) openChannel(S.channelId);
  }
  const serverChannels = (sid) => Object.values(S.channels).filter((c) => c.server_id === sid).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  const server = () => S.servers.find((s) => s.id === S.serverId);
  const isAdmin = () => { const s = server(); return !!s && (s.role === 'owner' || s.role === 'admin'); };

  // ---- side column
  function renderSide() {
    ui.side.innerHTML = '';
    if (S.view === 'server') return sideServer();
    if (S.view === 'dms') return sideDMs();
    if (S.view === 'friends') return sideFriends();
    return sideSettings();
  }
  function sideServer() {
    const s = server();
    if (!s) { ui.side.appendChild(el('div', { class: 'ch-side-empty muted', text: 'No servers yet' })); return; }
    ui.side.appendChild(el('div', { class: 'ch-side-head' }, [
      el('span', { class: 'ch-sicon big', style: { '--sh': s.hue }, text: s.icon }),
      el('div', { class: 'ch-side-title' }, [el('b', { text: s.name }), el('small', { text: (s.is_official ? 'Official · ' : '') + s.member_count + (s.member_count === 1 ? ' member' : ' members') })]),
      el('button', { class: 'icon-btn', title: 'Server options', 'aria-label': 'Server options', html: Z.icon('more', 20), onclick: (e) => serverMenu(e.currentTarget) }),
    ]));
    const tree = el('div', { class: 'ch-tree' });
    const chans = serverChannels(s.id);
    const cats = (S.categories[s.id] || []).slice().sort((a, b) => a.position - b.position);
    const groups = cats.map((c) => ({ cat: c, list: chans.filter((x) => x.category_id === c.id) }));
    const loose = chans.filter((x) => !x.category_id || !cats.find((c) => c.id === x.category_id));
    if (loose.length) groups.unshift({ cat: null, list: loose });
    groups.forEach(({ cat, list }) => {
      const key = cat ? cat.id : 'none';
      const col = !!S.collapsed[key];
      if (cat) {
        tree.appendChild(el('div', { class: 'ch-cat' + (col ? ' col' : '') }, [
          el('button', { class: 'ch-cat-b', onclick: () => { S.collapsed[key] = !col; Z.store.set('chat.collapsed', S.collapsed); renderSide(); } }, [el('span', { class: 'chev', html: Z.icon('down', 14) }), cat.name.toUpperCase()]),
          isAdmin() ? el('button', { class: 'icon-btn sm', title: 'New channel', 'aria-label': 'New channel in ' + cat.name, html: Z.icon('plus', 16), onclick: () => channelDialog(cat.id) }) : null,
        ]));
      }
      list.forEach((c) => {
        if (col && c.id !== S.channelId && !unread(c.id)) return;
        tree.appendChild(el('button', { class: 'ch-chan' + (c.id === S.channelId ? ' on' : '') + (unread(c.id) ? ' unread' : ''), onclick: () => openChannel(c.id), oncontextmenu: (e) => { if (isAdmin()) { e.preventDefault(); channelMenu(c, e); } } }, [
          el('span', { class: 'ch-hash', html: Z.icon('hash', 18) }), el('span', { class: 'ch-chan-t', text: c.name }),
        ]));
      });
    });
    if (!chans.length) tree.appendChild(el('div', { class: 'muted ch-side-empty', text: 'No channels yet' }));
    ui.side.appendChild(tree);
    ui.side.appendChild(meCard());
  }
  function sideDMs() {
    ui.side.appendChild(el('div', { class: 'ch-side-head' }, [el('div', { class: 'ch-side-title' }, [el('b', { text: 'Direct messages' }), el('small', { text: 'Only friends can message you' })])]));
    const list = el('div', { class: 'ch-tree' });
    S.dms.forEach((d) => {
      const p = S.profiles[d.other];
      list.appendChild(el('button', { class: 'ch-dm' + (d.channel_id === S.channelId ? ' on' : '') + (unread(d.channel_id) ? ' unread' : ''), onclick: () => openChannel(d.channel_id) }, [avatar(p, 32), el('span', { class: 'ch-chan-t', text: nameOf(d.other) })]));
    });
    if (!S.dms.length) list.appendChild(el('div', { class: 'muted ch-side-empty', text: 'No conversations yet. Message a friend from the Friends list.' }));
    ui.side.appendChild(list);
    ui.side.appendChild(meCard());
  }
  let friendTab = 'online';
  function sideFriends() {
    ui.side.appendChild(el('div', { class: 'ch-side-head' }, [el('div', { class: 'ch-side-title' }, [el('b', { text: 'Friends' }), el('small', { text: myName() + '@' + A.DOMAIN })])]));
    const list = el('div', { class: 'ch-tree' });
    [['online', 'Online'], ['all', 'All friends'], ['pending', 'Pending'], ['add', 'Add friend']].forEach(([k, label]) => {
      const n = k === 'pending' ? pending() : 0;
      list.appendChild(el('button', { class: 'ch-chan' + (friendTab === k ? ' on' : ''), onclick: () => { friendTab = k; render(); } }, [el('span', { class: 'ch-hash', html: Z.icon(k === 'add' ? 'plus' : k === 'pending' ? 'clock' : 'people', 18) }), el('span', { class: 'ch-chan-t', text: label }), n ? el('i', { class: 'ch-badge inline', text: String(n) }) : null]));
    });
    ui.side.appendChild(list);
    ui.side.appendChild(meCard());
  }
  let setTab = 'profile';
  function sideSettings() {
    ui.side.appendChild(el('div', { class: 'ch-side-head' }, [el('div', { class: 'ch-side-title' }, [el('b', { text: 'Settings' }), el('small', { text: 'Zurbax Chat' })])]));
    const list = el('div', { class: 'ch-tree' });
    [['profile', 'user', 'My profile'], ['account', 'key', 'Account'], ['notify', 'bell', 'Notifications']].forEach(([k, ic, label]) => {
      list.appendChild(el('button', { class: 'ch-chan' + (setTab === k ? ' on' : ''), onclick: () => { setTab = k; render(); } }, [el('span', { class: 'ch-hash', html: Z.icon(ic, 18) }), el('span', { class: 'ch-chan-t', text: label })]));
    });
    ui.side.appendChild(list);
    ui.side.appendChild(meCard());
  }
  function meCard() {
    const p = A.state.profile || {};
    return el('div', { class: 'ch-mecard' }, [
      avatar(Object.assign({ id: me() }, p), 34),
      el('div', { class: 'ch-mecard-t' }, [el('b', { text: p.display_name || myName() }), el('small', { text: statusLabel(p.status) })]),
      el('button', { class: 'icon-btn sm', title: 'Settings', 'aria-label': 'Chat settings', html: Z.icon('settings', 18), onclick: () => setView('settings') }),
    ]);
  }
  const statusLabel = (s) => ({ online: 'Online', idle: 'Away', dnd: 'Do not disturb', invisible: 'Invisible' }[s] || 'Online');

  // ---- main column
  function renderMain() {
    ui.main.innerHTML = '';
    if (S.view === 'friends') return mainFriends();
    if (S.view === 'settings') return mainSettings();
    const c = S.channels[S.channelId];
    if (!c || (S.view === 'server' && c.server_id !== S.serverId) || (S.view === 'dms' && c.kind !== 'dm')) {
      ui.main.appendChild(el('div', { class: 'ch-empty' }, [el('div', { class: 'ch-empty-ic', html: Z.icon(S.view === 'dms' ? 'chat' : 'hash', 36) }), el('div', { class: 'muted', text: S.view === 'dms' ? 'Pick a conversation' : 'Pick a channel' })]));
      return;
    }
    const dmWith = c.kind === 'dm' ? (S.dms.find((d) => d.channel_id === c.id) || {}).other : null;
    ui.main.appendChild(el('header', { class: 'ch-head' }, [
      dmWith ? avatar(S.profiles[dmWith], 28) : el('span', { class: 'ch-hash big', html: Z.icon('hash', 22) }),
      el('b', { text: dmWith ? nameOf(dmWith) : c.name }),
      c.topic ? el('span', { class: 'ch-topic', text: c.topic }) : null,
      el('div', { class: 'ch-fill' }),
      el('label', { class: 'ch-search' }, [el('span', { html: Z.icon('search', 16) }), ui.search = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search messages in this channel', oninput: () => renderMessages(true) })]),
      el('button', { class: 'icon-btn' + (S.right === 'members' ? ' on' : ''), title: 'Members', 'aria-label': 'Show members', html: Z.icon('people', 20), onclick: () => { S.right = S.right === 'members' ? 'friends' : 'members'; Z.store.set('chat.right', S.right); renderRight(); renderMain(); } }),
      el('button', { class: 'icon-btn', title: 'More', 'aria-label': 'More', html: Z.icon('more', 20), onclick: (e) => channelMenu(c, null, e.currentTarget) }),
    ]));
    ui.msgs = el('div', { class: 'ch-msgs', role: 'log', 'aria-live': 'polite' });
    ui.msgs.addEventListener('scroll', () => { if (ui.msgs.scrollTop < 60) loadOlder(); });
    ui.main.appendChild(ui.msgs);
    ui.main.appendChild(composer(c, dmWith));
    renderMessages();
  }
  let loadingOlder = false;
  async function loadOlder() {
    const cid = S.channelId;
    if (loadingOlder || S.full[cid] || !S.messages[cid] || !S.messages[cid].length) return;
    loadingOlder = true;
    const h = ui.msgs.scrollHeight;
    try { await loadMessages(cid, true); if (cid === S.channelId) { renderMessages(true); ui.msgs.scrollTop = ui.msgs.scrollHeight - h; } } catch (e) { /* */ }
    loadingOlder = false;
  }
  async function openChannel(cid) {
    S.channelId = cid;
    const c = S.channels[cid];
    if (c && c.server_id) Z.store.set('chat.last.' + c.server_id, cid);
    renderSide(); renderMain();
    if (!S.messages[cid]) {
      try { await loadMessages(cid); } catch (e) { errToast(e); }
      if (S.channelId === cid) renderMessages();
    }
    markRead(cid); renderTop(); renderRail(); updatePip();
  }

  function renderMessages(keepScroll) {
    if (!ui.msgs) return;
    const cid = S.channelId;
    const list = S.messages[cid];
    const atBottom = ui.msgs.scrollHeight - ui.msgs.scrollTop - ui.msgs.clientHeight < 80;
    const top = ui.msgs.scrollTop;
    ui.msgs.innerHTML = '';
    if (!list) { ui.msgs.appendChild(el('div', { class: 'ch-empty' }, [el('div', { class: 'ch-spin' })])); return; }
    const c = S.channels[cid];
    if (S.full[cid]) {
      ui.msgs.appendChild(el('div', { class: 'ch-start' }, [
        el('div', { class: 'ch-start-ic', html: Z.icon(c.kind === 'dm' ? 'chat' : 'hash', 34) }),
        el('h3', { text: c.kind === 'dm' ? 'This is the start of your conversation' : 'Welcome to #' + c.name + '!' }),
        el('p', { class: 'muted', text: c.topic || (c.kind === 'dm' ? 'Only the two of you can see these messages.' : 'This is the start of the #' + c.name + ' channel.') }),
      ]));
    }
    const term = ui.search && ui.search.value.trim().toLowerCase();
    let prev = null, prevDay = '';
    list.forEach((m) => {
      if (term && !m.content.toLowerCase().includes(term) && !nameOf(m.author_id).toLowerCase().includes(term)) return;
      const day = new Date(m.created_at).toDateString();
      if (day !== prevDay) { ui.msgs.appendChild(el('div', { class: 'ch-day' }, [el('span', { text: new Date(m.created_at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) })])); prev = null; prevDay = day; }
      const grouped = prev && prev.author_id === m.author_id && !m.reply_to && (new Date(m.created_at) - new Date(prev.created_at)) < GROUP_MS;
      ui.msgs.appendChild(messageEl(m, grouped));
      prev = m;
    });
    if (term && !ui.msgs.querySelector('.ch-msg')) ui.msgs.appendChild(el('div', { class: 'muted ch-side-empty', text: 'No messages match “' + term + '”.' }));
    if (keepScroll && !atBottom) ui.msgs.scrollTop = top; else ui.msgs.scrollTop = ui.msgs.scrollHeight;
  }
  function appendMessage(m) {
    if (!ui.msgs) return;
    const list = S.messages[m.channel_id] || [];
    const i = list.findIndex((x) => x.id === m.id);
    const prev = list[i - 1];
    if (ui.search && ui.search.value.trim()) return renderMessages(true);
    const atBottom = ui.msgs.scrollHeight - ui.msgs.scrollTop - ui.msgs.clientHeight < 120;
    const sameDay = prev && new Date(prev.created_at).toDateString() === new Date(m.created_at).toDateString();
    if (!sameDay) return renderMessages(!atBottom && m.author_id !== me());
    const grouped = prev && prev.author_id === m.author_id && !m.reply_to && (new Date(m.created_at) - new Date(prev.created_at)) < GROUP_MS;
    const node = messageEl(m, grouped); node.classList.add('new');
    ui.msgs.appendChild(node);
    if (atBottom || m.author_id === me()) ui.msgs.scrollTop = ui.msgs.scrollHeight;
  }
  function messageEl(m, grouped) {
    const p = S.profiles[m.author_id];
    const row = el('div', { class: 'ch-msg' + (grouped ? ' grouped' : '') + (mentionsMe(m.content) ? ' mentioned' : ''), 'data-mid': m.id });
    if (m.reply_to) {
      const r = (S.messages[m.channel_id] || []).find((x) => x.id === m.reply_to);
      row.appendChild(el('div', { class: 'ch-replyline' }, [el('span', { html: Z.icon('reply', 14) }), el('b', { text: r ? nameOf(r.author_id) : 'Earlier message' }), el('span', { class: 'muted', text: r ? r.content.slice(0, 90) : '' })]));
    }
    const gutter = grouped ? el('span', { class: 'ch-gut', text: Z.fmtTime(new Date(m.created_at)).replace(/ [AP]M$/, '') }) : avatar(p, 40);
    const bodyEl = el('div', { class: 'ch-mbody' });
    if (!grouped) bodyEl.appendChild(el('div', { class: 'ch-mhead' }, [el('b', { class: 'ch-name', style: { '--uh': p ? p.avatar_hue : 45 }, text: nameOf(m.author_id), onclick: (e) => profileCard(m.author_id, e.currentTarget) }), el('time', { text: when(m.created_at), title: new Date(m.created_at).toLocaleString() })]));
    const txt = richText(m.content);
    if (m.edited_at) txt.appendChild(el('span', { class: 'ch-edited', text: ' (edited)' }));
    bodyEl.appendChild(txt);
    bodyEl.appendChild(reactionsRow(m.id));
    row.appendChild(el('div', { class: 'ch-mrow' }, [gutter, bodyEl]));
    const tools = el('div', { class: 'ch-mtools' }, [
      el('button', { title: 'Add reaction', 'aria-label': 'Add reaction', html: Z.icon('smile', 18), onclick: (e) => emojiPicker(e.currentTarget, (em) => toggleReaction(m, em)) }),
      el('button', { title: 'Reply', 'aria-label': 'Reply', html: Z.icon('reply', 18), onclick: () => setReply(m) }),
      m.author_id === me() ? el('button', { title: 'Edit', 'aria-label': 'Edit', html: Z.icon('edit', 18), onclick: () => editMessage(m, row) }) : null,
      (m.author_id === me() || isAdmin()) ? el('button', { title: 'Delete', 'aria-label': 'Delete', html: Z.icon('trash', 18), onclick: () => deleteMessage(m) }) : null,
    ]);
    row.appendChild(tools);
    return row;
  }
  function reactionsRow(mid) {
    const row = el('div', { class: 'ch-reacts' });
    const by = {};
    (S.reactions[mid] || []).forEach((r) => { (by[r.emoji] = by[r.emoji] || []).push(r.user_id); });
    Object.keys(by).forEach((em) => {
      const mine = by[em].includes(me());
      row.appendChild(el('button', { class: 'ch-react' + (mine ? ' mine' : ''), title: by[em].map(nameOf).join(', '), onclick: () => { const m = findMsg(mid); if (m) toggleReaction(m, em); } }, [el('span', { text: em }), el('b', { text: String(by[em].length) })]));
    });
    if (Object.keys(by).length) row.appendChild(el('button', { class: 'ch-react add', title: 'Add reaction', 'aria-label': 'Add reaction', html: Z.icon('smile', 16), onclick: (e) => { const m = findMsg(mid); if (m) emojiPicker(e.currentTarget, (em) => toggleReaction(m, em)); } }));
    return row;
  }
  const findMsg = (mid) => { for (const k in S.messages) { const m = S.messages[k].find((x) => x.id === mid); if (m) return m; } return null; };
  async function toggleReaction(m, em) {
    const list = S.reactions[m.id] = S.reactions[m.id] || [];
    const mine = list.find((r) => r.user_id === me() && r.emoji === em);
    try {
      if (mine) { onReaction({ message_id: m.id, user_id: me(), emoji: em }, false); await q(sb().from('reactions').delete().match({ message_id: m.id, user_id: me(), emoji: em })); }
      else { onReaction({ message_id: m.id, user_id: me(), emoji: em }, true); await q(sb().from('reactions').insert({ message_id: m.id, emoji: em, channel_id: m.channel_id })); }
    } catch (e) { onReaction({ message_id: m.id, user_id: me(), emoji: em }, !!mine); errToast(e); }
  }
  function setReply(m) { S.replyTo = m; if (ui.replyBar) fillReply(); if (ui.input) ui.input.focus(); }
  function fillReply() {
    ui.replyBar.innerHTML = '';
    ui.replyBar.hidden = !S.replyTo;
    if (!S.replyTo) return;
    ui.replyBar.append(el('span', { html: Z.icon('reply', 16) }), el('span', {}, ['Replying to ', el('b', { text: nameOf(S.replyTo.author_id) })]), el('div', { class: 'ch-fill' }), el('button', { class: 'icon-btn sm', 'aria-label': 'Cancel reply', html: Z.icon('close', 16), onclick: () => { S.replyTo = null; fillReply(); } }));
  }
  function editMessage(m, row) {
    const body = row.querySelector('.ch-text');
    const ta = el('textarea', { class: 'ch-edit', rows: '2' }); ta.value = m.content;
    const done = async (save) => {
      if (save && ta.value.trim() && ta.value.trim() !== m.content) {
        try { await q(sb().from('messages').update({ content: ta.value.trim().slice(0, 4000), edited_at: new Date().toISOString() }).eq('id', m.id)); } catch (e) { errToast(e); }
      }
      renderMessages(true);
    };
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
    body.replaceWith(el('div', { class: 'ch-editwrap' }, [ta, el('small', { class: 'muted', text: 'Enter to save · Esc to cancel' })]));
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  async function deleteMessage(m) {
    if (!await Z.confirmDialog('Delete this message?', 'This can’t be undone.', 'Delete')) return;
    try { await q(sb().from('messages').delete().eq('id', m.id)); onMessageDelete(m); } catch (e) { errToast(e); }
  }

  function composer(c, dmWith) {
    const ta = ui.input = el('textarea', { rows: '1', placeholder: 'Message ' + (dmWith ? '@' + nameOf(dmWith) : '#' + c.name), 'aria-label': 'Message', maxlength: '4000' });
    const draftKey = 'chat.draft.' + c.id;
    ta.value = Z.store.get(draftKey, '');
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'; };
    const wrap = (a, b) => {
      const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
      const sel = v.slice(s, e) || 'text';
      ta.value = v.slice(0, s) + a + sel + (b || a) + v.slice(e);
      ta.focus(); ta.setSelectionRange(s + a.length, s + a.length + sel.length); grow();
    };
    const insert = (t) => { const s = ta.selectionStart; ta.value = ta.value.slice(0, s) + t + ta.value.slice(ta.selectionEnd); ta.focus(); ta.setSelectionRange(s + t.length, s + t.length); grow(); };
    let sending = false;
    const send = async () => {
      const text = ta.value.trim();
      if (!text || sending) return;
      sending = true;
      const reply = S.replyTo;
      ta.value = ''; Z.store.remove(draftKey); grow(); S.replyTo = null; fillReply();
      try {
        const m = await q(sb().from('messages').insert({ channel_id: c.id, content: text.slice(0, 4000), reply_to: reply ? reply.id : null }).select().single());
        if (S.messages[c.id] && !S.messages[c.id].find((x) => x.id === m.id)) { S.messages[c.id].push(m); S.reactions[m.id] = []; if (S.channelId === c.id) appendMessage(m); }
        S.channels[c.id].last_message_id = Math.max(S.channels[c.id].last_message_id || 0, m.id); markRead(c.id);
      } catch (e) { ta.value = text; grow(); errToast(e); }
      sending = false;
    };
    ta.addEventListener('input', () => { grow(); Z.store.set(draftKey, ta.value); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
      else if (e.key === 'Escape' && S.replyTo) { e.stopPropagation(); S.replyTo = null; fillReply(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); wrap('**'); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); wrap('*'); }
    });
    const tb = (icon, label, fn) => el('button', { type: 'button', title: label, 'aria-label': label, html: Z.icon(icon, 18), onclick: fn });
    ui.replyBar = el('div', { class: 'ch-replybar', hidden: true });
    fillReply();
    const box = el('div', { class: 'ch-compose' }, [
      ui.replyBar,
      el('div', { class: 'ch-cbox' }, [
        ta,
        el('div', { class: 'ch-ctools' }, [
          tb('bold', 'Bold (Ctrl+B)', () => wrap('**')),
          tb('italic', 'Italic (Ctrl+I)', () => wrap('*')),
          tb('code', 'Code', () => wrap('`')),
          tb('at', 'Mention someone', () => insert('@')),
          tb('smile', 'Emoji', (e) => emojiPicker(e.currentTarget, (em) => insert(em))),
          el('div', { class: 'ch-fill' }),
          el('button', { type: 'button', class: 'ch-send', title: 'Send (Enter)', 'aria-label': 'Send', html: Z.icon('send', 18), onclick: send }),
        ]),
      ]),
    ]);
    setTimeout(() => { grow(); if (isOpen()) ta.focus(); }, 30);
    return box;
  }

  // ---- friends page
  function mainFriends() {
    const head = el('header', { class: 'ch-head' }, [el('span', { class: 'ch-hash big', html: Z.icon('people', 22) }), el('b', { text: { online: 'Online', all: 'All friends', pending: 'Pending', add: 'Add friend' }[friendTab] })]);
    ui.main.appendChild(head);
    const box = el('div', { class: 'ch-page' });
    ui.main.appendChild(box);
    if (friendTab === 'add') {
      const inp = el('input', { type: 'text', placeholder: 'username', 'aria-label': 'Username', spellcheck: 'false', maxlength: '24' });
      const msg = el('div', { class: 'acct-err' });
      const go = async (e) => {
        e.preventDefault(); msg.textContent = ''; msg.classList.remove('ok');
        const u = inp.value.trim().toLowerCase().replace(/@zurbax\.com$/, '').replace(/^@/, '');
        if (!u) return;
        try {
          const r = await q(sb().rpc('send_friend_request', { p_username: u }));
          msg.classList.add('ok');
          msg.textContent = r === 'accepted' ? 'You’re now friends with ' + u + '!' : r === 'sent' ? 'Friend request sent to ' + u + '.' : 'Already ' + r + '.';
          inp.value = ''; await loadFriends(); renderSide(); renderRight();
        } catch (ex) { msg.textContent = ex.message; }
      };
      box.appendChild(el('form', { class: 'ch-addfriend', onsubmit: go }, [
        el('h3', { text: 'Add a friend' }), el('p', { class: 'muted', text: 'Type their Zurbax username. They’ll get a request and can message you once they accept.' }),
        el('div', { class: 'ch-addrow' }, [el('span', { class: 'at', text: '@' }), inp, el('button', { class: 'btn filled', type: 'submit', text: 'Send request' })]), msg,
      ]));
      setTimeout(() => inp.focus(), 30);
      return;
    }
    let rows;
    if (friendTab === 'pending') rows = S.friends.filter((f) => f.status === 'pending');
    else rows = S.friends.filter((f) => f.status === 'accepted' && (friendTab === 'all' || S.online.has(other(f))));
    if (!rows.length) {
      box.appendChild(el('div', { class: 'ch-empty' }, [el('div', { class: 'ch-empty-ic', html: Z.icon('people', 36) }), el('div', { class: 'muted', text: friendTab === 'pending' ? 'No pending requests.' : friendTab === 'online' ? 'No friends online right now.' : 'No friends yet — add some!' }), friendTab !== 'pending' ? el('button', { class: 'btn tonal', text: 'Add friend', onclick: () => { friendTab = 'add'; render(); } }) : null]));
      return;
    }
    rows.forEach((f) => {
      const o = other(f), p = S.profiles[o];
      const incoming = f.status === 'pending' && f.addressee === me();
      box.appendChild(el('div', { class: 'ch-frow' }, [
        avatar(p, 40),
        el('div', { class: 'ch-frow-t' }, [el('b', { text: nameOf(o) }), el('small', { text: f.status === 'pending' ? (incoming ? 'Incoming request' : 'Request sent') : '@' + (p ? p.username : '') + ' · ' + (S.online.has(o) ? statusLabel(p && p.status) : 'Offline') })]),
        f.status === 'accepted' ? el('button', { class: 'icon-btn', title: 'Message', 'aria-label': 'Message ' + nameOf(o), html: Z.icon('chat', 20), onclick: () => openDM(o) }) : null,
        incoming ? el('button', { class: 'icon-btn', title: 'Accept', 'aria-label': 'Accept', html: Z.icon('check', 20), onclick: () => acceptFriend(f) }) : null,
        el('button', { class: 'icon-btn', title: f.status === 'pending' ? (incoming ? 'Decline' : 'Cancel') : 'Remove friend', 'aria-label': 'Remove', html: Z.icon('close', 20), onclick: () => removeFriend(f) }),
      ]));
    });
  }
  const other = (f) => (f.requester === me() ? f.addressee : f.requester);
  async function acceptFriend(f) { try { await q(sb().from('friendships').update({ status: 'accepted' }).eq('id', f.id)); await loadFriends(); render(); } catch (e) { errToast(e); } }
  async function removeFriend(f) {
    if (f.status === 'accepted' && !await Z.confirmDialog('Remove ' + nameOf(other(f)) + '?', 'You won’t be able to message each other until one of you sends a new request.', 'Remove')) return;
    try { await q(sb().from('friendships').delete().eq('id', f.id)); await loadFriends(); render(); } catch (e) { errToast(e); }
  }
  async function openDM(uid) {
    try {
      const cid = await q(sb().rpc('open_dm', { p_user: uid }));
      if (!S.channels[cid]) { const c = await q(sb().from('channels').select('*').eq('id', cid).single()); S.channels[cid] = c; }
      await loadDMs();
      S.view = 'dms'; render(); openChannel(cid);
    } catch (e) { errToast(e); }
  }

  // ---- settings page
  function mainSettings() {
    const p = A.state.profile || {};
    ui.main.appendChild(el('header', { class: 'ch-head' }, [el('span', { class: 'ch-hash big', html: Z.icon('settings', 22) }), el('b', { text: { profile: 'My profile', account: 'Account', notify: 'Notifications' }[setTab] })]));
    const box = el('div', { class: 'ch-page ch-settings' });
    ui.main.appendChild(box);
    if (setTab === 'profile') {
      const dn = el('input', { type: 'text', maxlength: '32', value: p.display_name || '' });
      const bio = el('textarea', { maxlength: '190', rows: '3' }); bio.value = p.bio || '';
      const hue = el('input', { type: 'range', class: 'zr', min: '0', max: '359', value: String(p.avatar_hue || 0) });
      const st = el('select', {}, ['online', 'idle', 'dnd', 'invisible'].map((s) => el('option', { value: s, text: statusLabel(s), selected: s === (p.status || 'online') })));
      const prev = el('div', { class: 'ch-prof-prev' });
      const paint = () => { prev.innerHTML = ''; const fake = Object.assign({}, p, { id: me(), display_name: dn.value || p.username, avatar_hue: +hue.value, status: st.value }); prev.append(avatar(fake, 72), el('div', {}, [el('b', { class: 'ch-name', style: { '--uh': +hue.value }, text: fake.display_name }), el('div', { class: 'muted', text: p.username + '@' + A.DOMAIN })])); hue.style.setProperty('--p', (hue.value / 359 * 100) + '%'); };
      [dn, hue, st].forEach((x) => x.addEventListener('input', paint)); paint();
      const msg = el('div', { class: 'acct-err' });
      box.append(prev,
        field('Display name', dn), field('Avatar colour', hue), field('Status', st), field('About me', bio), msg,
        el('button', { class: 'btn filled', text: 'Save profile', onclick: async () => {
          msg.textContent = ''; msg.classList.remove('ok');
          try { await A.updateProfile({ display_name: dn.value.trim() || p.username, bio: bio.value.trim() || null, avatar_hue: +hue.value, status: st.value }); S.profiles[me()] = Object.assign(S.profiles[me()] || {}, A.state.profile); msg.classList.add('ok'); msg.textContent = 'Saved.'; if (presence) { if (st.value === 'invisible') presence.untrack(); else presence.track({ at: Date.now() }); } render(); }
          catch (e) { msg.textContent = e.message; }
        } }));
    } else if (setTab === 'account') {
      const pw = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'New password' });
      const pw2 = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Repeat new password' });
      const msg = el('div', { class: 'acct-err' });
      box.append(
        el('div', { class: 'ch-card' }, [el('span', { html: Z.icon('mail', 22) }), el('div', {}, [el('b', { text: A.email() }), el('div', { class: 'muted', text: p.has_mailbox ? 'Mailbox active · open the Mail app' : 'Chat account · mailbox not set up on the mail server yet' })])]),
        field('Change password', el('div', { class: 'ch-col' }, [pw, pw2])), msg,
        el('div', { class: 'ch-row' }, [
          el('button', { class: 'btn tonal', text: 'Update password', onclick: async () => {
            msg.textContent = ''; msg.classList.remove('ok');
            if (pw.value.length < 8) return (msg.textContent = 'Use at least 8 characters.');
            if (pw.value !== pw2.value) return (msg.textContent = 'The passwords don’t match.');
            try { await A.changePassword(pw.value); msg.classList.add('ok'); msg.textContent = 'Password updated for Chat. If you have a mailbox, change it in webmail too.'; pw.value = pw2.value = ''; } catch (e) { msg.textContent = e.message; }
          } }),
          el('button', { class: 'btn outlined', html: Z.icon('logout', 18) + 'Sign out', onclick: async () => { unsubscribe(); resetState(); await A.signOut(); onShow(); } }),
        ]));
    } else {
      const sw = (key, label, sub) => {
        const on = Z.store.get(key, true);
        return el('label', { class: 'ch-toggle' }, [el('div', {}, [el('b', { text: label }), el('div', { class: 'muted', text: sub })]), el('input', { type: 'checkbox', class: 'zsw', checked: on, onchange: (e) => Z.store.set(key, e.target.checked) })]);
      };
      box.append(sw('chat.notify.dm', 'Direct messages', 'Show a notification for new direct messages'), sw('chat.notify.mention', 'Mentions', 'Show a notification when someone writes @' + myName()));
    }
  }
  const field = (label, input) => el('label', { class: 'ch-field' }, [el('span', { text: label }), input]);

  // ---- right column
  function renderRight() {
    ui.right.innerHTML = '';
    const showMembers = S.view === 'server' && S.right === 'members';
    ui.right.appendChild(el('div', { class: 'ch-right-tabs' }, [
      el('button', { class: !showMembers ? 'on' : '', text: 'Friends', onclick: () => { S.right = 'friends'; Z.store.set('chat.right', 'friends'); renderRight(); } }),
      S.view === 'server' ? el('button', { class: showMembers ? 'on' : '', text: 'Members', onclick: () => { S.right = 'members'; Z.store.set('chat.right', 'members'); if (!S.members[S.serverId]) loadMembers(S.serverId).then(renderRight); renderRight(); } }) : null,
    ]));
    const list = el('div', { class: 'ch-people' });
    let ids;
    if (showMembers) ids = (S.members[S.serverId] || []).map((r) => r.user_id);
    else ids = S.friends.filter((f) => f.status === 'accepted').map(other);
    const on = ids.filter((id) => S.online.has(id) && (S.profiles[id] || {}).status !== 'invisible');
    const off = ids.filter((id) => !on.includes(id));
    const group = (title, arr, dim) => {
      if (!arr.length) return;
      list.appendChild(el('div', { class: 'ch-cat static', text: title + ' — ' + arr.length }));
      arr.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).slice(0, 200).forEach((id) => {
        const p = S.profiles[id];
        const role = showMembers ? ((S.members[S.serverId] || []).find((r) => r.user_id === id) || {}).role : null;
        list.appendChild(el('button', { class: 'ch-person' + (dim ? ' off' : ''), onclick: (e) => profileCard(id, e.currentTarget) }, [
          avatar(p, 34),
          el('div', { class: 'ch-person-t' }, [el('b', { class: 'ch-name', style: { '--uh': p ? p.avatar_hue : 45 }, text: nameOf(id) }), el('small', { text: role && role !== 'member' ? role : (p && p.bio ? p.bio : (dim ? 'Offline' : statusLabel(p && p.status))) })]),
          role === 'owner' ? el('span', { class: 'ch-crown', title: 'Owner', html: Z.icon('star', 14) }) : null,
        ]));
      });
    };
    group('ONLINE', on, false); group('OFFLINE', off, true);
    if (!ids.length) list.appendChild(el('div', { class: 'ch-side-empty muted' }, [showMembers ? 'Loading members…' : 'Add friends to see them here.', showMembers ? null : el('button', { class: 'btn text', text: 'Add friend', onclick: () => { S.view = 'friends'; friendTab = 'add'; render(); } })]));
    ui.right.appendChild(list);
  }

  // ------------------------------------------------------------ popovers & dialogs
  function popover(anchor, content, cls) {
    closePopover();
    const pop = el('div', { class: 'ch-pop ' + (cls || '') }, content);
    panel.appendChild(pop);
    const pr = panel.getBoundingClientRect(), r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let x = r.left - pr.left, y = r.bottom - pr.top + 6;
    if (x + w > pr.width - 8) x = pr.width - w - 8;
    if (y + h > pr.height - 8) y = r.top - pr.top - h - 6;
    pop.style.left = Math.max(8, x) + 'px'; pop.style.top = Math.max(8, y) + 'px';
    requestAnimationFrame(() => pop.classList.add('show'));
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    function outside(e) { if (!pop.contains(e.target)) { closePopover(); } }
    pop._off = () => document.removeEventListener('pointerdown', outside, true);
    return pop;
  }
  function closePopover() { panel && panel.querySelectorAll('.ch-pop').forEach((p) => { if (p._off) p._off(); p.remove(); }); }
  function emojiPicker(anchor, pick) {
    popover(anchor, [el('div', { class: 'ch-emojis' }, EMOJI.map((em) => el('button', { text: em, 'aria-label': em, onclick: () => { closePopover(); pick(em); } })))]);
  }
  function menu(anchor, items) {
    popover(anchor, items.filter(Boolean).map((it) => el('button', { class: 'ch-mi' + (it.danger ? ' danger' : ''), onclick: () => { closePopover(); it.fn(); } }, [el('span', { html: Z.icon(it.icon, 18) }), it.label])), 'menu');
  }
  function bellMenu(anchor) {
    const items = S.bell.slice(0, 12);
    S.bell.forEach((b) => { b.seen = true; });
    popover(anchor, [
      el('div', { class: 'ch-pop-h', text: 'Notifications' }),
      ...(items.length ? items.map((b) => el('button', { class: 'ch-bell', onclick: () => { closePopover(); if (b.friend) { S.view = 'friends'; friendTab = 'pending'; render(); } else { const c = S.channels[b.channel_id]; if (c && c.server_id) { S.serverId = c.server_id; S.view = 'server'; } else S.view = 'dms'; render(); openChannel(b.channel_id); } } }, [
        avatar(S.profiles[b.author_id || b.friend], 32),
        el('div', {}, [el('b', { text: nameOf(b.author_id || b.friend) + ' · ' + b.where }), el('div', { class: 'muted', text: b.content ? b.content.slice(0, 80) : 'wants to be your friend' })]),
      ])) : [el('div', { class: 'muted ch-side-empty', text: 'Nothing new. Mentions and direct messages show up here.' })]),
    ], 'bell');
    renderTop(); updatePip();
  }
  function profileCard(uid, anchor) {
    const p = S.profiles[uid]; if (!p) return;
    const fr = S.friends.find((f) => other(f) === uid);
    popover(anchor, [
      el('div', { class: 'ch-pc-banner', style: { '--uh': p.avatar_hue } }),
      el('div', { class: 'ch-pc' }, [
        avatar(p, 64),
        el('b', { class: 'ch-name', style: { '--uh': p.avatar_hue }, text: p.display_name || p.username }),
        el('div', { class: 'muted', text: p.username + '@' + A.DOMAIN }),
        p.bio ? el('p', { text: p.bio }) : null,
        uid === me() ? null : el('div', { class: 'ch-row' }, [
          fr && fr.status === 'accepted' ? el('button', { class: 'btn filled', html: Z.icon('chat', 18) + 'Message', onclick: () => { closePopover(); openDM(uid); } })
            : el('button', { class: 'btn tonal', html: Z.icon('plus', 18) + (fr ? 'Request pending' : 'Add friend'), disabled: !!fr, onclick: async () => { try { await q(sb().rpc('send_friend_request', { p_username: p.username })); await loadFriends(); closePopover(); Z.notify({ title: 'Friend request sent', body: 'to ' + (p.display_name || p.username), icon: 'people', app: 'Zurbax Chat' }); render(); } catch (e) { errToast(e); } } }),
        ]),
      ]),
    ], 'card');
  }
  function serverMenu(anchor) {
    const s = server(); if (!s) return;
    menu(anchor, [
      { icon: 'people', label: 'Invite people', fn: () => invite(s) },
      isAdmin() ? { icon: 'plus', label: 'Create channel', fn: () => channelDialog(null) } : null,
      isAdmin() ? { icon: 'folder', label: 'Create category', fn: () => categoryDialog() } : null,
      s.role === 'owner' ? { icon: 'edit', label: 'Server settings', fn: () => serverSettings(s) } : null,
      s.role === 'owner' && !s.is_official ? { icon: 'trash', label: 'Delete server', danger: true, fn: () => deleteServer(s) } : null,
      s.role !== 'owner' ? { icon: 'logout', label: 'Leave server', danger: true, fn: () => leaveServer(s) } : null,
    ]);
  }
  function channelMenu(c, ev, anchor) {
    const items = [
      { icon: 'check', label: 'Mark as read', fn: () => { markRead(c.id); render(); } },
      { icon: 'copy', label: 'Copy channel name', fn: () => { try { navigator.clipboard.writeText('#' + c.name); } catch (e) { /* */ } } },
      c.server_id && isAdmin() ? { icon: 'edit', label: 'Edit channel', fn: () => channelDialog(c.category_id, c) } : null,
      c.server_id && isAdmin() ? { icon: 'trash', label: 'Delete channel', danger: true, fn: () => deleteChannel(c) } : null,
    ];
    if (anchor) return menu(anchor, items);
    const fake = el('span', { style: { position: 'fixed', left: ev.clientX + 'px', top: ev.clientY + 'px', width: '1px', height: '1px' } });
    document.body.appendChild(fake); menu(fake, items); fake.remove();
  }

  function dialog(title, fields, okLabel, onOk, extra) {
    closeDialog();
    const err = el('div', { class: 'acct-err' });
    const ok = el('button', { class: 'btn filled', type: 'submit', text: okLabel });
    const form = el('form', { class: 'ch-dlg-card', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; ok.disabled = true;
      try { await onOk(); closeDialog(); } catch (ex) { err.textContent = ex.message; ok.disabled = false; }
    } }, [el('h3', { text: title }), ...fields, extra || null, err, el('div', { class: 'ch-row end' }, [el('button', { class: 'btn text', type: 'button', text: 'Cancel', onclick: closeDialog }), ok])]);
    const wrap = el('div', { class: 'ch-dlg', onpointerdown: (e) => { if (e.target === wrap) closeDialog(); } }, [form]);
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeDialog(); } });
    panel.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('show'));
    setTimeout(() => { const i = form.querySelector('input'); if (i) i.focus(); }, 40);
  }
  function closeDialog() { panel && panel.querySelectorAll('.ch-dlg').forEach((d) => d.remove()); }

  function serverDialog() {
    let mode = 'create';
    const name = el('input', { type: 'text', maxlength: '48', placeholder: 'My chill server' });
    const icon = el('input', { type: 'text', maxlength: '2', placeholder: 'Z', style: { width: '64px', textAlign: 'center' } });
    const hue = el('input', { type: 'range', class: 'zr', min: '0', max: '359', value: String(Math.floor(Math.random() * 360)) });
    const code = el('input', { type: 'text', maxlength: '32', placeholder: 'Invite code, e.g. zurbax', spellcheck: 'false' });
    const swap = el('div', { class: 'ch-seg' });
    const body = el('div', { class: 'ch-col' });
    const paint = () => {
      swap.innerHTML = '';
      swap.append(el('button', { type: 'button', class: mode === 'create' ? 'on' : '', text: 'Create', onclick: () => { mode = 'create'; paint(); } }), el('button', { type: 'button', class: mode === 'join' ? 'on' : '', text: 'Join', onclick: () => { mode = 'join'; paint(); } }));
      body.innerHTML = '';
      hue.style.setProperty('--p', (hue.value / 359 * 100) + '%');
      if (mode === 'create') body.append(field('Server name', name), el('div', { class: 'ch-row' }, [field('Icon', icon), el('div', { style: { flex: 1 } }, [field('Colour', hue)])]));
      else body.append(field('Invite code', code), el('p', { class: 'muted', text: 'Ask a member for the server’s invite code.' }));
      const f = body.querySelector('input'); if (f) setTimeout(() => f.focus(), 20);
    };
    hue.addEventListener('input', () => hue.style.setProperty('--p', (hue.value / 359 * 100) + '%'));
    paint();
    dialog('Add a server', [swap, body], 'Continue', async () => {
      let sid;
      if (mode === 'create') {
        const n = name.value.trim();
        if (!n) throw new Error('Give your server a name.');
        sid = await q(sb().rpc('create_server', { p_name: n, p_icon: icon.value.trim() || null, p_hue: +hue.value }));
      } else {
        if (!code.value.trim()) throw new Error('Enter an invite code.');
        sid = await q(sb().rpc('join_server', { p_code: code.value.trim() }));
      }
      await loadAll(); await loadMembers(sid).catch(() => {});
      S.channelId = null; selectServer(sid);
    });
  }
  async function invite(s) {
    try {
      const code = await q(sb().rpc('invite_code', { p_server: s.id }));
      const box = el('div', { class: 'ch-invite' }, [el('code', { text: code }), el('button', { class: 'btn tonal', type: 'button', html: Z.icon('copy', 18) + 'Copy', onclick: (e) => { try { navigator.clipboard.writeText(code); e.currentTarget.lastChild.textContent = 'Copied'; } catch (ex) { /* */ } } })]);
      dialog('Invite people to ' + s.name, [el('p', { class: 'muted', text: 'Share this code. People join with + → Join in Zurbax Chat.' }), box], 'Done', async () => {});
    } catch (e) { errToast(e); }
  }
  function channelDialog(catId, existing) {
    const s = server();
    const name = el('input', { type: 'text', maxlength: '40', placeholder: 'new-channel', value: existing ? existing.name : '' });
    const topic = el('input', { type: 'text', maxlength: '120', placeholder: 'What’s it about? (optional)', value: existing && existing.topic ? existing.topic : '' });
    const cats = S.categories[s.id] || [];
    const cat = el('select', {}, [el('option', { value: '', text: 'No category' }), ...cats.map((c) => el('option', { value: c.id, text: c.name, selected: c.id === catId }))]);
    name.addEventListener('input', () => { name.value = name.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, ''); });
    dialog(existing ? 'Edit channel' : 'Create channel', [field('Name', name), field('Topic', topic), field('Category', cat)], existing ? 'Save' : 'Create', async () => {
      const n = name.value.replace(/^-+|-+$/g, '');
      if (!n) throw new Error('Give the channel a name.');
      const row = { name: n, topic: topic.value.trim() || null, category_id: cat.value || null };
      if (existing) await q(sb().from('channels').update(row).eq('id', existing.id));
      else {
        row.server_id = s.id; row.position = serverChannels(s.id).length;
        const c = await q(sb().from('channels').insert(row).select().single());
        S.channels[c.id] = c; S.channelId = c.id;
      }
      await loadAll(); selectServer(s.id);
    });
  }
  function categoryDialog() {
    const s = server();
    const name = el('input', { type: 'text', maxlength: '32', placeholder: 'Category name' });
    dialog('Create category', [field('Name', name)], 'Create', async () => {
      if (!name.value.trim()) throw new Error('Give the category a name.');
      await q(sb().from('categories').insert({ server_id: s.id, name: name.value.trim(), position: (S.categories[s.id] || []).length }));
      await loadAll(); render();
    });
  }
  function serverSettings(s) {
    const name = el('input', { type: 'text', maxlength: '48', value: s.name });
    const icon = el('input', { type: 'text', maxlength: '2', value: s.icon, style: { width: '64px', textAlign: 'center' } });
    const hue = el('input', { type: 'range', class: 'zr', min: '0', max: '359', value: String(s.hue) });
    hue.style.setProperty('--p', (s.hue / 359 * 100) + '%');
    hue.addEventListener('input', () => hue.style.setProperty('--p', (hue.value / 359 * 100) + '%'));
    dialog('Server settings', [field('Server name', name), el('div', { class: 'ch-row' }, [field('Icon', icon), el('div', { style: { flex: 1 } }, [field('Colour', hue)])])], 'Save', async () => {
      if (!name.value.trim()) throw new Error('Give your server a name.');
      await q(sb().from('servers').update({ name: name.value.trim(), icon: icon.value.trim() || name.value.trim()[0].toUpperCase(), hue: +hue.value }).eq('id', s.id));
      await loadAll(); render();
    });
  }
  async function deleteChannel(c) {
    if (!await Z.confirmDialog('Delete #' + c.name + '?', 'All of its messages will be deleted for everyone.', 'Delete')) return;
    try { await q(sb().from('channels').delete().eq('id', c.id)); delete S.channels[c.id]; if (S.channelId === c.id) S.channelId = null; selectServer(S.serverId); } catch (e) { errToast(e); }
  }
  async function deleteServer(s) {
    if (!await Z.confirmDialog('Delete ' + s.name + '?', 'Every channel and message in it will be deleted for everyone. This can’t be undone.', 'Delete server')) return;
    try { await q(sb().from('servers').delete().eq('id', s.id)); await loadAll(); selectServer(S.serverId); } catch (e) { errToast(e); }
  }
  async function leaveServer(s) {
    if (!await Z.confirmDialog('Leave ' + s.name + '?', s.is_official ? 'You can come back any time with the invite code “zurbax”.' : 'You’ll need an invite code to come back.', 'Leave')) return;
    try { await q(sb().from('server_members').delete().match({ server_id: s.id, user_id: me() })); await loadAll(); selectServer(S.serverId); } catch (e) { errToast(e); }
  }

  function resetState() {
    Object.assign(S, { servers: [], categories: {}, channels: {}, members: {}, profiles: {}, messages: {}, full: {}, reactions: {}, friends: [], dms: [], bell: [], loaded: false, channelId: null });
    S.online = new Set();
  }

  // ------------------------------------------------------------ wiring
  const onAccount = (st) => {
    if (!st.user) { unsubscribe(); resetState(); if (isOpen()) onShow(); updatePip(); return; }
    if (!S.loaded) {
      // Signed in: connect in the background so DMs and mentions arrive even while the panel is closed.
      loadAll().then(() => { subscribe(); updatePip(); if (isOpen()) render(); }, () => {});
    }
  };
  Z.on('account', onAccount);
  if (A.state.ready && A.state.user) onAccount(A.state); // account loaded before this script
  window.addEventListener('focus', () => { if (isOpen() && S.channelId) { markRead(S.channelId); renderSoon(); } });

  Z.chat = { open: () => open(), toggle: () => open({ toggle: true }), onShow, onHide: () => { closePopover(); closeDialog(); updatePip(); }, isOpen };

  Z.registerApp({ id: 'chat', name: 'Zurbax Chat', icon: 'chat', hue: 48, keywords: 'discord message friends server talk social', panel: () => open() });
})();

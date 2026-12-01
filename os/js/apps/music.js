/* Zurbax OS - Music.
 * Player state lives in Z.music so the control center can show "Now playing".
 * Sources: files in ~/Music (on Zurbax OS), files you add, and an original
 * demo track synthesised on the fly (so it works out of the box). */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const AUDIO_EXT = /\.(mp3|ogg|oga|opus|flac|wav|m4a|aac)$/i;

  // --------------------------------------------------------------- player
  const audio = new Audio();
  audio.preload = 'metadata';
  let ctx = null, analyser = null, srcNode = null;
  const M = Z.music = {
    queue: [], index: -1, shuffle: false, repeat: false, audio,
    get track() { return M.queue[M.index] || null; },
    get playing() { return !audio.paused; },
    ensureGraph() {
      if (ctx) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC(); srcNode = ctx.createMediaElementSource(audio);
        analyser = ctx.createAnalyser(); analyser.fftSize = 128; analyser.smoothingTimeConstant = 0.82;
        srcNode.connect(analyser); analyser.connect(ctx.destination);
      } catch (e) { ctx = null; }
    },
    analyser: () => analyser,
    async play(i) {
      if (i != null) {
        M.index = i;
        const t = M.track; if (!t) return;
        if (t.make && !t.url) t.url = await t.make();
        audio.src = t.url;
      }
      if (!audio.src && M.queue.length) return M.play(0);
      M.ensureGraph(); if (ctx && ctx.state === 'suspended') ctx.resume();
      audio.volume = Z.settings.get('muted') ? 0 : Z.settings.get('volume') / 100;
      try { await audio.play(); } catch (e) { Z.notify({ title: 'Can’t play this file', body: e.message, icon: 'music', appId: 'music' }); }
      Z.emit('music');
    },
    toggle() { if (audio.paused) M.play(); else { audio.pause(); Z.emit('music'); } },
    next() {
      if (!M.queue.length) return;
      const n = M.shuffle ? Math.floor(Math.random() * M.queue.length) : (M.index + 1) % M.queue.length;
      M.play(n);
    },
    prev() { if (audio.currentTime > 3) { audio.currentTime = 0; return; } if (M.queue.length) M.play((M.index - 1 + M.queue.length) % M.queue.length); },
    add(tracks) { tracks.forEach((t) => { if (!M.queue.some((q) => q.key === t.key)) M.queue.push(t); }); Z.emit('music'); },
  };
  audio.addEventListener('ended', () => { if (M.repeat) { audio.currentTime = 0; audio.play(); } else M.next(); });
  ['play', 'pause', 'loadedmetadata'].forEach((e) => audio.addEventListener(e, () => Z.emit('music')));
  Z.on('setting:volume', (v) => { audio.volume = Z.settings.get('muted') ? 0 : v / 100; });
  Z.on('setting:muted', (m) => { audio.volume = m ? 0 : Z.settings.get('volume') / 100; });

  // An original demo loop: soft chords + gentle beat, rendered offline to WAV.
  async function makeDemo() {
    const sr = 44100, secs = 40;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OAC(2, sr * secs, sr);
    const master = oc.createGain(); master.gain.value = 0.55; master.connect(oc.destination);
    const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.connect(master);
    const bpm = 84, beat = 60 / bpm;
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]]; // Am7 Fmaj7 G7 Em7
    const f = (n) => 440 * Math.pow(2, (n - 69) / 12);
    for (let bar = 0; bar * 4 * beat < secs; bar++) {
      const t0 = bar * 4 * beat, ch = chords[bar % 4];
      ch.forEach((n, j) => {
        ['sine', 'triangle'].forEach((type, k) => {
          const o = oc.createOscillator(), g = oc.createGain();
          o.type = type; o.frequency.value = f(n + (k ? 12 : 0)); o.detune.value = (j - 1.5) * 4;
          g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(k ? 0.025 : 0.06, t0 + 0.6);
          g.gain.setTargetAtTime(0.0001, t0 + 4 * beat - 0.3, 0.25);
          o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + 4 * beat + 0.6);
        });
      });
      // bass
      const bo = oc.createOscillator(), bg = oc.createGain();
      bo.type = 'sine'; bo.frequency.value = f(ch[0] - 24);
      bg.gain.setValueAtTime(0.22, t0); bg.gain.exponentialRampToValueAtTime(0.02, t0 + 4 * beat);
      bo.connect(bg); bg.connect(master); bo.start(t0); bo.stop(t0 + 4 * beat);
      // kick on 1 and 3, soft hat on offbeats
      for (let b = 0; b < 4; b++) {
        const tb = t0 + b * beat;
        if (b % 2 === 0) {
          const k = oc.createOscillator(), kg = oc.createGain();
          k.frequency.setValueAtTime(120, tb); k.frequency.exponentialRampToValueAtTime(40, tb + 0.2);
          kg.gain.setValueAtTime(0.5, tb); kg.gain.exponentialRampToValueAtTime(0.001, tb + 0.3);
          k.connect(kg); kg.connect(master); k.start(tb); k.stop(tb + 0.32);
        }
        const len = sr * 0.05, nb = oc.createBuffer(1, len, sr), d = nb.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const ns = oc.createBufferSource(), hp = oc.createBiquadFilter(), hg = oc.createGain();
        ns.buffer = nb; hp.type = 'highpass'; hp.frequency.value = 7000; hg.gain.value = 0.06;
        ns.connect(hp); hp.connect(hg); hg.connect(master); ns.start(tb + beat / 2);
      }
    }
    const buf = await oc.startRendering();
    // encode WAV (16-bit PCM)
    const n = buf.length, ab = new ArrayBuffer(44 + n * 4), v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 0x7fff, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 0x7fff, true); }
    return URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
  }
  M.add([{ key: 'demo', title: 'Golden Hour (demo)', artist: 'Zurbax', make: makeDemo, hue: 45 }]);

  const fmt = (s) => (isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00');
  const hueOf = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

  Z.registerApp({
    id: 'music', name: 'Music', icon: 'music', hue: 15, w: 820, h: 560, single: true, keywords: 'audio songs mp3 player',
    async launch(win) {
      const art = el('div', { class: 'mu-art' }, [el('canvas', { class: 'mu-vis' }), el('div', { class: 'mu-disc', html: Z.icon('music', 54) })]);
      const title = el('div', { class: 'mu-title' }), artist = el('div', { class: 'mu-artist' });
      const seek = el('input', { type: 'range', class: 'zr', min: 0, max: 1000, value: 0, 'aria-label': 'Position' });
      const tCur = el('span', { class: 'mu-time' }), tDur = el('span', { class: 'mu-time' });
      const ib = (icon, label, fn, cls) => el('button', { class: 'mu-btn ' + (cls || ''), 'aria-label': label, title: label, html: Z.icon(icon, cls === 'big' ? 30 : 22), onclick: fn });
      const playBtn = ib('play', 'Play', () => M.toggle(), 'big');
      const shuf = ib('shuffle', 'Shuffle', () => { M.shuffle = !M.shuffle; draw(); });
      const rep = ib('repeat', 'Repeat', () => { M.repeat = !M.repeat; draw(); });
      const list = el('div', { class: 'mu-list' });
      const file = el('input', { type: 'file', accept: 'audio/*', multiple: true, style: { display: 'none' } });
      const addBtn = el('button', { class: 'btn tonal', html: Z.icon('plus', 18) + 'Add music', onclick: () => file.click() });
      win.body.appendChild(el('div', { class: 'mu' }, [
        el('div', { class: 'mu-now' }, [art, title, artist,
          el('div', { class: 'mu-seek' }, [tCur, seek, tDur]),
          el('div', { class: 'mu-ctrls' }, [shuf, ib('skipPrev', 'Previous', () => M.prev()), playBtn, ib('skipNext', 'Next', () => M.next()), rep])]),
        el('div', { class: 'mu-side' }, [el('div', { class: 'row', style: { padding: '0 4px 10px' } }, [el('b', { text: 'Queue', style: { flex: 1 } }), addBtn, file]), list]),
      ]));
      file.addEventListener('change', () => {
        M.add(Array.from(file.files).map((f) => ({ key: 'f:' + f.name + f.size, title: f.name.replace(/\.[^.]+$/, ''), artist: 'Added from your computer', url: URL.createObjectURL(f), hue: hueOf(f.name) })));
        file.value = '';
      });
      // On Zurbax OS: everything in ~/Music
      if (Z.host.real) {
        try {
          const home = await Z.fs.home();
          const walk = async (dir, depth) => {
            for (const e of await Z.fs.list(dir)) {
              if (e.dir && depth < 2 && !e.name.startsWith('.')) await walk(e.path, depth + 1);
              else if (AUDIO_EXT.test(e.name)) M.add([{ key: e.path, title: e.name.replace(/\.[^.]+$/, ''), artist: dir.split('/').pop(), url: Z.host.mediaUrl(e.path), hue: hueOf(e.name) }]);
            }
          };
          await walk(home + '/Music', 0);
        } catch (e) { /* no Music folder yet */ }
      }
      let seeking = false;
      seek.addEventListener('input', () => { seeking = true; seek.style.setProperty('--p', seek.value / 10 + '%'); });
      seek.addEventListener('change', () => { if (isFinite(audio.duration)) audio.currentTime = seek.value / 1000 * audio.duration; seeking = false; });
      function draw() {
        const t = M.track;
        title.textContent = t ? t.title : 'Nothing playing';
        artist.textContent = t ? t.artist : 'Pick a song from the queue';
        art.style.setProperty('--mh', t ? t.hue : 45);
        art.classList.toggle('spin', M.playing);
        playBtn.innerHTML = Z.icon(M.playing ? 'pause' : 'play', 30); playBtn.title = M.playing ? 'Pause' : 'Play';
        shuf.classList.toggle('on', M.shuffle); rep.classList.toggle('on', M.repeat);
        list.innerHTML = '';
        M.queue.forEach((q, i) => list.appendChild(el('button', { class: 'mu-item' + (i === M.index ? ' on' : ''), onclick: () => M.play(i) }, [
          el('span', { class: 'mu-dot', style: { '--mh': q.hue }, html: i === M.index && M.playing ? '<i></i><i></i><i></i>' : Z.icon('music', 16) }),
          el('span', { class: 'grow' }, [el('div', { text: q.title }), el('small', { text: q.artist })]),
        ])));
        win.setTitle(t ? t.title + ' · Music' : 'Music');
      }
      // progress + visualizer
      const cv = art.querySelector('canvas'); const g = cv.getContext('2d');
      let raf = 0, alive = true;
      const loop = () => {
        if (!seeking && isFinite(audio.duration)) {
          const p = audio.currentTime / audio.duration; seek.value = p * 1000; seek.style.setProperty('--p', p * 100 + '%');
        }
        tCur.textContent = fmt(audio.currentTime); tDur.textContent = fmt(audio.duration);
        const w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
        if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
        const an = M.analyser();
        if (an && M.playing) {
          const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
          const n = 48, cx = w / 2, cy = h / 2, r0 = Math.min(w, h) * 0.34;
          g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--primary'); g.lineCap = 'round'; g.lineWidth = Math.max(3, w / 90);
          for (let i = 0; i < n; i++) {
            const v = d[Math.floor(i / n * d.length * 0.8)] / 255, a = (i / n) * Math.PI * 2 - Math.PI / 2;
            const r1 = r0 + 6 + v * r0 * 0.42;
            g.beginPath(); g.moveTo(cx + Math.cos(a) * (r0 + 4), cy + Math.sin(a) * (r0 + 4)); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
          }
        }
        if (alive) raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      const off = Z.on('music', draw);
      win.onClose(() => { alive = false; cancelAnimationFrame(raf); off(); });
      draw();
    },
  });
})();

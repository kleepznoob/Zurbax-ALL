/* Zurbax OS - Photos: gallery with a smooth zoom-in viewer. */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

  // Turn any image URL into the custom wallpaper.
  Z.setWallpaperFromUrl = function (url) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const sc = Math.min(1, 1920 / im.naturalWidth, 1200 / im.naturalHeight);
        const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        const t = document.createElement('canvas'); t.width = 16; t.height = 9; t.getContext('2d').drawImage(c, 0, 0, 16, 9);
        const d = t.getContext('2d').getImageData(0, 0, 16, 9).data; let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0;
        if (mx !== mn) h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn);
        if (!Z.store.set('customWallpaper', { img: c.toDataURL('image/jpeg', 0.85), hue: Math.round((h * 60 + 360) % 360) })) return reject(new Error('Picture too big to save'));
        Z.settings.set('wallpaper', -1); Z.settings.set('wallpaper', 'custom');
        resolve();
      };
      im.onerror = () => reject(new Error('Could not open the picture'));
      im.src = url;
    });
  };

  Z.registerApp({
    id: 'photos', name: 'Photos', icon: 'image', hue: 200, w: 900, h: 600, single: true, keywords: 'pictures images gallery viewer',
    onArgs(win, args) { if (args.path && win.photosShow) win.photosShow(args.path); },
    async launch(win, args) {
      args = args || {};
      const photos = [];
      const grid = el('div', { class: 'ph-grid' });
      const empty = el('div', { class: 'empty', text: 'No photos yet. Add some from your computer.' });
      const file = el('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } });
      win.tools.appendChild(el('button', { class: 'btn tonal', style: { height: '30px', padding: '0 14px' }, html: Z.icon('plus', 16) + 'Add', onclick: () => file.click() }));
      win.tools.appendChild(file);
      win.body.appendChild(el('div', { class: 'ph' }, [grid]));
      const add = (p) => { photos.push(p); render(); };
      file.addEventListener('change', () => { Array.from(file.files).forEach((f) => add({ name: f.name, url: URL.createObjectURL(f) })); file.value = ''; });
      // samples: the built-in photo wallpaper (+ your own wallpaper)
      Z.wallpapers.filter((w) => w.img).forEach((w) => photos.push({ name: w.name, url: w.img }));
      const cw = Z.store.get('customWallpaper', null); if (cw) photos.push({ name: 'Your wallpaper', url: cw.img });
      const listDir = async (dir) => {
        try { (await Z.fs.list(dir)).filter((e) => !e.dir && IMG_EXT.test(e.name)).forEach((e) => { if (!photos.some((p) => p.path === e.path)) photos.push({ name: e.name, path: e.path, url: Z.host.mediaUrl(e.path) }); }); } catch (e) { /* folder missing */ }
      };
      if (Z.host.real) {
        try {
          const home = await Z.fs.home();
          for (const dir of [home + '/Pictures', home + '/Downloads', home + '/Desktop']) await listDir(dir);
        } catch (e) { /* */ }
      }
      // Opened from Files: show the pictures of that folder and open this one.
      win.photosShow = async (path) => {
        const dir = path.replace(/\/[^/]*$/, '') || '/';
        await listDir(dir);
        if (!photos.some((p) => p.path === path)) photos.push({ name: path.split('/').pop(), path, url: Z.host.mediaUrl(path) });
        render();
        const i = photos.findIndex((p) => p.path === path);
        win.body.querySelectorAll('.ph-view').forEach((v) => v.remove());
        open(i, grid.children[i] || grid);
      };
      function render() {
        grid.innerHTML = '';
        if (!photos.length) { grid.appendChild(empty); return; }
        photos.forEach((p, i) => {
          const t = el('button', { class: 'ph-thumb', style: { animationDelay: Math.min(i, 20) * 30 + 'ms' }, 'aria-label': p.name }, [el('img', { src: p.url, alt: '', loading: 'lazy', draggable: 'false' })]);
          t.addEventListener('click', () => open(i, t));
          grid.appendChild(t);
        });
      }
      // Viewer: the thumbnail grows into place (FLIP), arrows/keys to move.
      function open(i, from) {
        let cur = i;
        const img = el('img', { class: 'ph-big', alt: '' });
        const cap = el('div', { class: 'ph-cap' });
        const view = el('div', { class: 'ph-view', tabindex: '-1' }, [
          img, cap,
          el('button', { class: 'ph-nav l', 'aria-label': 'Previous', html: Z.icon('back', 26), onclick: (e) => { e.stopPropagation(); show(cur - 1); } }),
          el('button', { class: 'ph-nav r', 'aria-label': 'Next', html: Z.icon('forward', 26), onclick: (e) => { e.stopPropagation(); show(cur + 1); } }),
          el('div', { class: 'ph-bar' }, [
            el('button', { class: 'btn tonal', html: Z.icon('image', 18) + 'Set as wallpaper', onclick: (e) => { e.stopPropagation(); Z.setWallpaperFromUrl(photos[cur].url).then(() => Z.notify({ title: 'Wallpaper set', icon: 'image', appId: 'photos' }), (er) => Z.notify({ title: 'Couldn’t set wallpaper', body: er.message })); } }),
            el('button', { class: 'btn text', text: 'Close', onclick: (e) => { e.stopPropagation(); close(); } }),
          ]),
        ]);
        win.body.appendChild(view);
        function show(n) {
          cur = (n + photos.length) % photos.length;
          img.src = photos[cur].url; cap.textContent = photos[cur].name + '  ·  ' + (cur + 1) + ' / ' + photos.length;
        }
        show(cur);
        // FLIP from the thumbnail
        const a = from.getBoundingClientRect(), vb = win.body.getBoundingClientRect();
        view.style.setProperty('--fx', (a.left - vb.left) + 'px'); view.style.setProperty('--fy', (a.top - vb.top) + 'px');
        view.style.setProperty('--fw', a.width + 'px'); view.style.setProperty('--fh', a.height + 'px');
        requestAnimationFrame(() => view.classList.add('open'));
        view.focus();
        view.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); else if (e.key === 'ArrowLeft') show(cur - 1); else if (e.key === 'Escape') close(); });
        view.addEventListener('click', (e) => { if (e.target === view) close(); });
        function close() { view.classList.remove('open'); view.classList.add('closing'); setTimeout(() => view.remove(), Z.dur(320) + 30); }
      }
      render();
      if (args.path && Z.host.real) win.photosShow(args.path);
    },
  });
})();

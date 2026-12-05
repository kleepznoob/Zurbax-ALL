/* Zurbax OS - boot animation.
 * 1. Linux boot log scrolls by (the real kernel log on Zurbax OS).
 * 2. The text "melts": every character flips to 0/1, turns yellow and falls,
 *    while yellow matrix rain pours in from the top of the screen.
 * 3. "zurbax" + version sits in the bottom-left corner; the screen fades into
 *    the lock screen.
 * Canvas 2D with pre-rendered digit sprites, so it stays smooth on old PCs.
 */
(function () {
  'use strict';
  const Z = window.Z;

  function sampleLog() {
    const L = [
      'Linux version 6.18.0-zurbax (zurbax@build) (gcc 14) #1 SMP PREEMPT_DYNAMIC',
      'Command line: BOOT_IMAGE=/boot/bzImage zurbax.live loglevel=6',
      'x86/fpu: Supporting XSAVE feature 0x001: \'x87 floating point registers\'',
      'BIOS-provided physical RAM map:', 'BIOS-e820: [mem 0x0000000000000000-0x000000000009fbff] usable',
      'NX (Execute Disable) protection: active', 'SMBIOS 3.4.0 present.', 'tsc: Detected 2995.200 MHz processor',
      'ACPI: Early table checksum verification disabled', 'ACPI: RSDP 0x00000000000F5A40 000024 (v02 ZURBAX)',
      'Zone ranges:', '  DMA      [mem 0x0000000000001000-0x0000000000ffffff]', '  DMA32    [mem 0x0000000001000000-0x00000000ffffffff]',
      'percpu: Embedded 64 pages/cpu s225280 r8192 d28672 u262144', 'Kernel command line: zurbax.live loglevel=6',
      'Dentry cache hash table entries: 1048576 (order: 11, 8388608 bytes, linear)', 'Memory: 16131528K/16776696K available',
      'SLUB: HWalign=64, Order=0-3, MinObjects=0, CPUs=8, Nodes=1', 'rcu: Preemptible hierarchical RCU implementation.',
      'NR_IRQS: 524544, nr_irqs: 1096, preallocated irqs: 16', 'Console: colour dummy device 80x25', 'printk: legacy console [tty0] enabled',
      'APIC: Switch to symmetric I/O mode setup', 'clocksource: tsc-early: mask: 0xffffffffffffffff', 'Calibrating delay loop (skipped), value calculated using timer frequency.. 5990.40 BogoMIPS',
      'smpboot: CPU0: Intel(R) Core(TM) processor (family: 0x6, model: 0x9a)', 'Performance Events: PEBS fmt4+, Alderlake Hybrid events, full-width counters',
      'smp: Bringing up secondary CPUs ...', 'smp: Brought up 1 node, 8 CPUs', 'devtmpfs: initialized', 'clocksource: jiffies: mask: 0xffffffff',
      'NET: Registered PF_NETLINK/PF_ROUTE protocol family', 'PCI: Using configuration type 1 for base access', 'HugeTLB: registered 2.00 MiB page size',
      'ACPI: Added _OSI(Module Device)', 'ACPI: 12 ACPI AML tables successfully acquired and loaded', 'ACPI: EC: EC started',
      'ACPI: PCI Root Bridge [PCI0] (domain 0000 [bus 00-fe])', 'pci 0000:00:02.0: [8086:46a6] type 00 class 0x030000 PCIe Root Complex Integrated Endpoint',
      'pci 0000:00:14.0: [8086:51ed] type 00 class 0x0c0330 conventional PCI endpoint', 'iommu: Default domain type: Translated',
      'SCSI subsystem initialized', 'usbcore: registered new interface driver usbfs', 'NetLabel: Initializing', 'clocksource: Switched to clocksource tsc-early',
      'NET: Registered PF_INET protocol family', 'Trying to unpack rootfs image as initramfs...', 'Freeing initrd memory: 1876K',
      'Initialise system trusted keyrings', 'zbud: loaded', 'squashfs: version 4.0 (2009/01/31) Phillip Lougher',
      'Block layer SCSI generic (bsg) driver version 0.4 loaded (major 247)', 'io scheduler mq-deadline registered',
      'ACPI: AC: AC Adapter [AC] (on-line)', 'ACPI: battery: Slot [BAT0] (battery present)', 'Serial: 8250/16550 driver, 4 ports, IRQ sharing enabled',
      'nvme nvme0: pci function 0000:01:00.0', 'nvme nvme0: 8/0/0 default/read/poll queues', ' nvme0n1: p1 p2 p3',
      'xhci_hcd 0000:00:14.0: xHCI Host Controller', 'usb usb1: New USB device found, idVendor=1d6b, idProduct=0002, bcdDevice= 6.18',
      'usb 1-1: new high-speed USB device number 2 using xhci_hcd', 'usb-storage 1-1:1.0: USB Mass Storage device detected',
      'scsi host0: usb-storage 1-1:1.0', 'i8042: PNP: PS/2 Controller [PNP0303:PS2K] at 0x60,0x64 irq 1',
      'input: AT Translated Set 2 keyboard as /devices/platform/i8042/serio0/input/input3', 'rtc_cmos 00:01: RTC can wake from S4',
      'intel_pstate: Intel P-state driver initializing', 'hid: raw HID events driver (C) Jiri Kosina', 'NET: Registered PF_INET6 protocol family',
      'microcode: Current revision: 0x00000432', 'sched_clock: Marking stable', 'Freeing unused kernel image (initmem) memory: 3536K',
      'Write protecting the kernel read-only data: 26624k', 'Run /init as init process', 'Zurbax: found boot medium /dev/sda',
      'loop0: detected capacity change from 0 to 3801088', 'overlayfs: upper fs does not support tmpfile.', 'Zurbax: switching to the live system',
      'zinit: Zurbax OS is starting', 'udevd[201]: starting eudev-3.2.14', 'i915 0000:00:02.0: [drm] GuC firmware i915/adlp_guc_70.bin version 70.36.0',
      '[drm] Initialized i915 1.6.0 for 0000:00:02.0 on minor 1', 'fbcon: i915drmfb (fb0) is primary device', 'snd_hda_intel 0000:00:1f.3: DSP detected with PCI class/subclass/prog-if info 0x040100',
      'sof-audio-pci-intel-tgl 0000:00:1f.3: Firmware info: version 2:2:0-57864', 'iwlwifi 0000:00:14.3: Detected Intel(R) Wi-Fi 6E AX211 160MHz',
      'Bluetooth: hci0: Firmware loaded in 1534178 usecs', 'input: ELAN Touchpad as /devices/pci0000:00/0000:00:15.1/i2c_designware.1',
      'zinit: started 20-dbus', 'zinit: started 25-seatd', 'zinit: started 30-iwd', 'zinit: started 31-dhcpcd', 'zinit: started 32-bluetooth',
      'zinit: started 50-session', 'wlan0: associated', 'IPv6: ADDRCONF(NETDEV_CHANGE): wlan0: link becomes ready', 'zurbax-hostd: listening on 127.0.0.1:7777',
    ];
    let t = 0;
    return L.map((l) => { t += Math.random() * 0.09 + (l.startsWith('zinit') ? 0.2 : 0.01); return '[' + t.toFixed(6).padStart(12) + '] ' + l; });
  }

  async function getLines() {
    if (Z.host.real) {
      try { const r = await Z.host.dmesg(); if (r.lines && r.lines.length > 10) return r.lines.slice(-260); } catch (e) { /* fall back */ }
    }
    return sampleLog();
  }

  Z.bootAnimation = async function () {
    const boot = document.getElementById('boot');
    const speed = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--speed')) || 0;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const label = boot.querySelector('.boot-label');
    if (speed === 0 || reduce) { label.classList.add('show'); await new Promise((r) => setTimeout(r, 500)); return; }

    const lines = await getLines();
    const cv = boot.querySelector('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d', { alpha: false });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const fs = W < 700 ? 11 : 13, lh = Math.round(fs * 1.35);
    const font = `${fs}px ${getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace'}`;
    g.font = font; g.textBaseline = 'top';
    const cw = g.measureText('M').width;
    const rows = Math.floor((H - 20) / lh), cols = Math.floor((W - 24) / cw);
    const X0 = 12, Y0 = 10;
    // Digit sprites in a few shades of white and grey (drawImage is far cheaper than fillText).
    // Digit sprites in a few shades of yellow (drawImage is far cheaper than fillText).
    const shades = ['#ffffff', '#e6e6e6', '#bdbdbd', '#8a8a8a', '#5a5a5a', '#333333'];
    const sprite = {};
    ['0', '1'].forEach((d) => shades.forEach((c, i) => {
      const s = document.createElement('canvas'); s.width = Math.ceil(cw * dpr); s.height = Math.ceil(lh * dpr);
      const x = s.getContext('2d'); x.scale(dpr, dpr); x.font = font; x.textBaseline = 'top'; x.fillStyle = c; x.fillText(d, 0, 1);
      sprite[d + i] = s;
    }));
    const dig = () => (Math.random() < 0.5 ? '0' : '1');
    const S = (ms) => ms * speed;

    // ---------------------------------------------------------------- phase 1: kernel log
    const PH1 = S(1500);
    let shown = [];
    const wrap = (l) => l.length > cols ? l.slice(0, cols) : l;
    function drawLog(n) {
      shown = lines.slice(Math.max(0, n - rows), n).map(wrap);
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      shown.forEach((l, i) => {
        const m = l.match(/^(\[[^\]]*\])(.*)$/);
        const y = Y0 + i * lh;
        if (m) {
          g.fillStyle = '#6f6a5c'; g.fillText(m[1], X0, y);
          const rest = m[2];
          g.fillStyle = /zinit|Zurbax|zurbax/.test(rest) ? '#ff4136' : /error|fail/i.test(rest) ? '#ff8a80' : '#cfcfcf';
          g.fillText(rest, X0 + m[1].length * cw, y);
        } else { g.fillStyle = '#cfcac0'; g.fillText(l, X0, y); }
      });
    }

    // ---------------------------------------------------------------- phase 2: melt + rain
    let parts = null, drops = null;
    function initMelt() {
      parts = [];
      shown.forEach((l, r) => {
        for (let c = 0; c < l.length; c++) {
          const ch = l[c]; if (ch === ' ') continue;
          const colDelay = (Math.sin(c * 12.9898) * 43758.5453 % 1 + 1) % 1; // stable per column
          parts.push({ x: X0 + c * cw, y: Y0 + r * lh, ch, flip: colDelay * 0.55 + r * 0.004 + Math.random() * 0.12, vy: 0, d: dig(), shade: 1 + (Math.random() * 2 | 0) });
        }
      });
      drops = [];
      for (let c = 0; c < cols; c++) {
        if (Math.random() < 0.85) drops.push({ x: X0 + c * cw, y: -Math.random() * H * 1.2, v: (0.35 + Math.random() * 0.55) * lh, len: 8 + (Math.random() * 18 | 0), t: Math.random() * 0.5, digs: Array.from({ length: 30 }, dig) });
      }
    }
    // "zurbax" made of digits: sample the word on a fine grid of digit cells.
    const lfs = 3.6, lcw = lfs * 0.62, llh = lfs * 1.02;
    const wordH = Math.min(H * 0.075, W * 0.08, 64);
    const LX = 28, LBASE = H - 40;
    let word = null, badge = null, wordMask = null;
    const lsprite = {};
    ['0', '1'].forEach((d) => ['#fffbe0', '#ffe14d', '#ffc61a'].forEach((c, i) => {
      const s = document.createElement('canvas'); s.width = Math.ceil(lcw * dpr) + 1; s.height = Math.ceil(llh * dpr) + 1;
      const x = s.getContext('2d'); x.scale(dpr, dpr); x.font = `700 ${lfs}px ${getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace'}`; x.textBaseline = 'top'; x.fillStyle = c; x.fillText(d, 0, 0);
      lsprite[d + i] = s;
    }));
    function initWord() {
      const m = document.createElement('canvas'); m.width = W; m.height = H;
      const x = m.getContext('2d');
      x.font = `700 ${wordH}px 'Zurbax Sans', system-ui, sans-serif`; x.textBaseline = 'alphabetic'; x.fillStyle = '#ffc61a';
      x.fillText('zurbax', LX, LBASE - wordH * 0.32);
      const tw = x.measureText('zurbax').width;
      const top = Math.max(0, LBASE - wordH * 1.15), bot = LBASE - wordH * 0.2;
      const data = x.getImageData(0, 0, W, H).data;
      word = [];
      for (let y = top; y < bot; y += llh) for (let xx = LX; xx < LX + tw; xx += lcw) {
        const i = ((Math.round(y + llh / 2) * W) + Math.round(xx + lcw / 2)) * 4;
        if (data[i + 3] > 128) word.push({ tx: xx, ty: y, y: -Math.random() * H * 0.9 - 20, delay: Math.random() * 0.5 + (xx - LX) / tw * 0.35, d: dig(), v: 0, done: false });
      }
      badge = { x: LX + wordH * 0.04, y: LBASE - wordH * 0.12, w: tw, top, bot };
      wordMask = m;
    }
    function drawWord(p) {
      if (!word) initWord();
      const ws = p - 0.35;           // word starts forming shortly after the melt
      if (ws < 0) return;
      let settled = 0;
      for (const c of word) {
        if (ws < c.delay) continue;
        if (!c.done) {
          c.v += 1.1 * k; c.y += c.v * k;
          if (c.y >= c.ty) { c.y = c.ty; c.done = true; }
        } else settled++;
        if (Math.random() < 0.03) c.d = dig();
        g.drawImage(lsprite[c.d + (c.done ? (Math.random() < 0.08 ? 0 : 1) : 2)], c.tx, c.y, lcw, llh);
      }
      // version appears (no fade) once the word has formed
      if (settled / word.length > 0.85) {
        g.font = `500 11px 'Zurbax Sans', system-ui, sans-serif`;
        g.fillStyle = '#ffffff'; g.textBaseline = 'top';
        g.fillText('OS 1.0 · Chill', badge.x, badge.y + 4);
        g.font = font;
      }
    }
    let k = 1; // frame-time factor (1 = 60 fps) so motion speed is the same on any refresh rate
    function drawRain(p, respawn) {
      for (const d of drops) {
        if (p < d.t || d.gone) continue;
        d.y += d.v * k;
        if (Math.random() < 0.08) d.digs[(Math.random() * d.digs.length) | 0] = dig();
        for (let j = 0; j < d.len; j++) {
          const y = d.y - j * lh;
          if (y < -lh || y > H) continue;
          const shade = j === 0 ? 0 : Math.min(5, 1 + Math.floor(j / d.len * 5));
          g.drawImage(sprite[d.digs[j % d.digs.length] + shade], d.x, y, cw, lh);
        }
        if (d.y - d.len * lh > H) {
          if (respawn) { d.y = -Math.random() * H * 0.3; d.v = (0.35 + Math.random() * 0.55) * lh; } else d.gone = true;
        }
      }
    }
    function drawMelt(p) { // p: 0..1+ (seconds-ish progress through phase 2)
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      for (const q of parts) {
        if (p < q.flip) {
          g.fillStyle = '#cfcac0'; g.fillText(q.ch, q.x, q.y);
        } else {
          const age = p - q.flip;
          q.vy += (0.18 + age * 0.9) * k; q.y += q.vy * k;
          if (Math.random() < 0.06) q.d = dig();
          if (q.y < H) g.drawImage(sprite[q.d + Math.min(5, q.shade + (age * 3 | 0))], q.x, q.y, cw, lh);
        }
      }
      drawRain(p, true);
      drawWord(p);
    }

    // ---------------------------------------------------------------- phase 3: align into the wallpaper
    // The rain lines up into a grid of digits coloured like the current wallpaper:
    // one falling "head" per column leaves settled digits behind it.
    const MC = 7, MR = 11;                       // mosaic cell size (px)
    const mcols = Math.ceil(W / MC), mrows = Math.ceil(H / MR);
    const mfont = `600 ${Math.round(MR * 0.92)}px ${getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace'}`;
    let mosaic = null, settledCv = null, sg = null, heads = null;
    function initAlign() {
      const small = document.createElement('canvas'); small.width = mcols; small.height = mrows;
      paintWallpaper(small.getContext('2d'), mcols, mrows);
      const px = small.getContext('2d').getImageData(0, 0, mcols, mrows).data;
      mosaic = new Array(mcols * mrows);
      for (let i = 0; i < mcols * mrows; i++) {
        let r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
        const lum = (r * 0.3 + gg * 0.59 + b * 0.11) / 255;
        const lift = 1.55 + (1 - lum) * 0.6;          // keep dark areas readable as digits
        r = Math.min(255, r * lift + 22); gg = Math.min(255, gg * lift + 18); b = Math.min(255, b * lift + 8);
        mosaic[i] = { c: `rgb(${r | 0},${gg | 0},${b | 0})`, d: lum > 0.45 ? '1' : '0' };
      }
      settledCv = document.createElement('canvas'); settledCv.width = W * dpr; settledCv.height = H * dpr;
      sg = settledCv.getContext('2d'); sg.scale(dpr, dpr); sg.fillStyle = '#000'; sg.fillRect(0, 0, W, H);
      sg.font = mfont; sg.textBaseline = 'top';
      heads = [];
      for (let c = 0; c < mcols; c++) heads.push({ y: -Math.random() * H * 0.55, v: (0.75 + Math.random() * 0.6) * MR * 1.6, row: 0 });
    }
    function drawAlign() {
      // settle cells the heads have passed (drawn once into an offscreen canvas)
      for (let c = 0; c < mcols; c++) {
        const h = heads[c];
        h.y += h.v * k;
        while (h.row < mrows && h.row * MR <= h.y) {
          const m = mosaic[h.row * mcols + c];
          sg.fillStyle = m.c; sg.fillText(m.d, c * MC, h.row * MR);
          h.row++;
        }
      }
      g.drawImage(settledCv, 0, 0, W, H);
      g.font = mfont;
      for (let c = 0; c < mcols; c++) {
        const h = heads[c];
        if (h.row >= mrows) continue;
        for (let j = 0; j < 4; j++) {
          const y = h.y - j * MR; if (y < -MR) break;
          g.fillStyle = j === 0 ? '#ffffff' : j === 1 ? '#bdbdbd' : '#4a4a4a';
          g.fillText(Math.random() < 0.5 ? '0' : '1', c * MC, y);
        }
      }
      g.font = font;
      return heads.every((h) => h.row >= mrows);
    }

    // ---------------------------------------------------------------- phase 4: sweep into the real wallpaper
    let wallCv = null;
    function drawWipe(q) {            // q: 0..1
      if (!wallCv) {
        wallCv = document.createElement('canvas'); wallCv.width = W * dpr; wallCv.height = H * dpr;
        const w = wallCv.getContext('2d'); w.scale(dpr, dpr); paintWallpaper(w, W, H);
        w.fillStyle = 'rgba(0,0,0,.18)'; w.fillRect(0, 0, W, H);   // same dimming as the lock screen
      }
      const e = 1 - Math.pow(1 - q, 3);
      const y = e * (H + 60);
      g.drawImage(settledCv, 0, 0, W, H);
      drawWord(9);
      g.save(); g.beginPath(); g.rect(0, 0, W, y); g.clip(); g.drawImage(wallCv, 0, 0, W, H); g.restore();
      // bright scan line of digits at the edge
      g.font = mfont;
      for (let c = 0; c < mcols; c += 1) {
        g.fillStyle = Math.random() < 0.85 ? '#ffffff' : '#ff4136';
        g.fillText(Math.random() < 0.5 ? '0' : '1', c * MC, y - MR);
      }
      g.font = font;
    }

    // Paint the current wallpaper exactly like the desktop does (photo or colour fields).
    let wpImg = null;
    function paintWallpaper(x, w, h) {
      const wp = Z.currentWallpaper();
      if (wp.img && wpImg && wpImg.complete && wpImg.naturalWidth) {
        // matches #wallpaper .photo { inset: -2%; background: center/cover }
        const bw = w * 1.04, bh = h * 1.04;
        const sc = Math.max(bw / wpImg.naturalWidth, bh / wpImg.naturalHeight);
        const dw = wpImg.naturalWidth * sc, dh = wpImg.naturalHeight * sc;
        x.drawImage(wpImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
        return;
      }
      const ang = 160 * Math.PI / 180, len = Math.abs(w * Math.sin(ang)) + Math.abs(h * Math.cos(ang));
      const cx = w / 2, cy = h / 2, dx = Math.sin(ang) * len / 2, dy = -Math.cos(ang) * len / 2;
      const lg = x.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      lg.addColorStop(0, wp.bg[0]); lg.addColorStop(1, wp.bg[1]);
      x.fillStyle = lg; x.fillRect(0, 0, w, h);
      const vm = Math.max(w, h) / 100;
      [[15 * vm, 10 * vm, wp.blobs[0]], [w - 10 * vm, 40 * vm, wp.blobs[1]], [45 * vm, h, wp.blobs[2]]].forEach(([bx, by, col]) => {
        const rg = x.createRadialGradient(bx, by, 0, bx, by, 35 * vm);
        rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
        x.globalAlpha = 0.75; x.fillStyle = rg; x.fillRect(0, 0, w, h); x.globalAlpha = 1;
      });
    }
    await new Promise((res) => {
      const wp = Z.currentWallpaper();
      if (!wp.img) return res();
      wpImg = new Image(); wpImg.onload = res; wpImg.onerror = res; wpImg.src = wp.img;
      setTimeout(res, 2500);
    });

    const PH2 = S(1500), WIPE = S(650);
    const start = performance.now();
    return new Promise((resolve) => {
      let last = start, phase = 1, t2 = 0, t3 = 0;
      function frame(now) {
        const t = now - start;
        k = Math.min(3, Math.max(0.25, (now - last) / 16.67)); last = now;
        if (phase === 1) {
          if (t < PH1) drawLog(Math.max(1, Math.floor(lines.length * Math.pow(t / PH1, 0.85))));
          else { drawLog(lines.length); initMelt(); phase = 2; t2 = now; }
        }
        if (phase === 2) {
          drawMelt((now - t2) / S(1000));
          if (now - t2 > PH2) { initAlign(); phase = 3; }
        } else if (phase === 3) {
          const done = drawAlign();
          drawRain(9, false);
          drawWord(9);
          if (done) { phase = 4; t3 = now; }
        } else if (phase === 4) {
          const q = Math.min(1, (now - t3) / WIPE);
          drawWipe(q);
          if (q >= 1) { boot.classList.add('instant'); resolve(); return; }
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  };
})();

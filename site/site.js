/* Zurbax ALL - small, dependency-free page behaviour */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Reveal on scroll
  var els = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el, i) { el.style.transitionDelay = (i % 6) * 60 + 'ms'; io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add('in'); });
  }

  // Top bar shadow + hero screenshot tilt (rAF-throttled, transform only)
  var bar = document.querySelector('.topbar');
  var frame = document.querySelector('.shot-frame');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY;
    bar.classList.toggle('scrolled', y > 8);
    if (frame && !reduce) {
      var p = Math.min(1, y / 500);
      frame.style.setProperty('--tilt', (8 - 8 * p).toFixed(2) + 'deg');
      frame.style.setProperty('--sc', (0.96 + 0.04 * p).toFixed(3));
    }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // USB instructions tabs (guess the visitor's OS)
  var tabs = document.querySelectorAll('[data-tab]');
  function show(name) {
    tabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === name)); });
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== name; });
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.dataset.tab); }); });
  var ua = navigator.userAgent;
  show(/Mac/.test(ua) && !/iPhone|iPad/.test(ua) ? 'mac' : /Linux|X11/.test(ua) && !/Android/.test(ua) ? 'linux' : 'win');

  // Release info (size + checksum) from downloads/release.json when available
  fetch('downloads/release.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
    if (!rel) return;
    if (rel.url) document.getElementById('dl-btn').href = rel.url;
    if (rel.name) document.getElementById('dl-name').textContent = rel.name;
    var meta = '64-bit (x86_64) · ISO image';
    if (rel.size) meta += ' · ' + (rel.size / 1073741824).toFixed(2) + ' GB';
    document.getElementById('dl-meta').textContent = meta;
    if (rel.sha256) {
      document.getElementById('dl-sha-v').textContent = rel.sha256;
      document.getElementById('dl-sha').hidden = false;
      document.getElementById('dl-copy').addEventListener('click', function (e) {
        try { navigator.clipboard.writeText(rel.sha256); e.target.textContent = 'Copied'; } catch (err) { /* ignore */ }
      });
    }
  }).catch(function () { /* no release info yet */ });
})();

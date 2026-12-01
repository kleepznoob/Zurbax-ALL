/* Zurbax OS - Weather (Open-Meteo: free, no account, no tracking). */
(function () {
  'use strict';
  const Z = window.Z;
  const el = Z.el;
  const CODES = {
    0: ['Clear', 'sun'], 1: ['Mostly clear', 'sun'], 2: ['Partly cloudy', 'weather'], 3: ['Cloudy', 'cloud'],
    45: ['Fog', 'fog'], 48: ['Fog', 'fog'], 51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Drizzle', 'rain'],
    61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
    71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'],
    95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm', 'storm'], 99: ['Thunderstorm', 'storm'],
  };
  const desc = (c) => CODES[c] || ['—', 'cloud'];
  const unit = () => Z.store.get('weatherUnit', 'c');
  const temp = (c) => Math.round(unit() === 'f' ? c * 9 / 5 + 32 : c) + '°';

  async function fetchFor(city) {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + city.lat + '&longitude=' + city.lon +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7';
    const r = await fetch(u); if (!r.ok) throw new Error('Weather service error ' + r.status);
    const d = await r.json();
    const data = { city, at: Date.now(), current: d.current, daily: d.daily };
    Z.store.set('weather', data);
    Z.emit('weather', data);
    return data;
  }
  Z.weather = {
    cached: () => Z.store.get('weather', null),
    async refresh(force) {
      const c = Z.store.get('weatherCity', null); if (!c) return null;
      const w = Z.weather.cached();
      if (!force && w && w.city && w.city.name === c.name && Date.now() - w.at < 30 * 60000) return w;
      try { return await fetchFor(c); } catch (e) { return w; }
    },
    summary(w) { if (!w || !w.current) return null; return { t: temp(w.current.temperature_2m), d: desc(w.current.weather_code)[0], icon: desc(w.current.weather_code)[1], city: w.city.name }; },
    temp, desc,
  };

  Z.registerApp({
    id: 'weather', name: 'Weather', icon: 'weather', hue: 205, w: 760, h: 600, single: true, keywords: 'forecast temperature rain',
    launch(win) {
      const root = el('div', { class: 'wx' });
      win.body.appendChild(root);
      const search = el('input', { class: 'field', placeholder: 'Search a city', 'aria-label': 'City', style: { height: '34px', width: '200px', borderRadius: '18px' } });
      const unitBtn = el('button', { class: 'icon-btn', title: 'Switch °C / °F', text: unit() === 'f' ? '°F' : '°C' });
      unitBtn.onclick = () => { Z.store.set('weatherUnit', unit() === 'f' ? 'c' : 'f'); unitBtn.textContent = unit() === 'f' ? '°F' : '°C'; draw(Z.weather.cached()); Z.emit('weather', Z.weather.cached()); };
      win.tools.append(search, unitBtn);
      const results = el('div', { class: 'wx-results' });
      root.appendChild(results);
      let tm = 0;
      search.addEventListener('input', () => {
        clearTimeout(tm); const q = search.value.trim();
        if (q.length < 2) { results.innerHTML = ''; return; }
        tm = setTimeout(async () => {
          try {
            const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q));
            const d = await r.json();
            results.innerHTML = '';
            (d.results || []).forEach((c) => results.appendChild(el('button', { class: 'su-row', onclick: async () => {
              const city = { name: c.name, region: [c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude };
              Z.store.set('weatherCity', city); results.innerHTML = ''; search.value = '';
              body.innerHTML = '<div class="empty">Loading…</div>';
              try { draw(await fetchFor(city)); } catch (e) { body.innerHTML = ''; body.appendChild(el('div', { class: 'empty', text: e.message })); }
            } }, [el('span', { html: Z.icon('weather', 20) }), el('span', { class: 'grow', text: c.name }), el('small', { text: [c.admin1, c.country].filter(Boolean).join(', ') })])));
          } catch (e) { results.innerHTML = ''; results.appendChild(el('div', { class: 'muted', style: { padding: '10px' }, text: 'Search needs an internet connection.' })); }
        }, 300);
      });
      const body = el('div', { class: 'wx-body' });
      root.appendChild(body);
      function draw(w) {
        body.innerHTML = '';
        if (!w || !w.current) {
          body.appendChild(el('div', { class: 'wx-empty' }, [el('span', { html: Z.icon('weather', 64) }), el('h2', { text: 'Pick a city' }), el('p', { class: 'muted', text: 'Search for your city above. Zurbax keeps it on this computer only.' })]));
          return;
        }
        const [label, icon] = desc(w.current.weather_code);
        const night = w.current.is_day === 0;
        body.appendChild(el('div', { class: 'wx-hero ' + icon + (night ? ' night' : '') }, [
          el('div', { class: 'wx-anim', html: Z.icon(icon, 120) }),
          el('div', {}, [
            el('div', { class: 'wx-city', text: w.city.name }), el('div', { class: 'wx-region', text: w.city.region || '' }),
            el('div', { class: 'wx-temp', text: temp(w.current.temperature_2m) }), el('div', { class: 'wx-desc', text: label }),
            el('div', { class: 'wx-meta', text: 'Feels like ' + temp(w.current.apparent_temperature) + '  ·  Humidity ' + w.current.relative_humidity_2m + '%  ·  Wind ' + Math.round(w.current.wind_speed_10m) + ' km/h' }),
          ]),
        ]));
        const days = el('div', { class: 'wx-days' });
        const lo = Math.min(...w.daily.temperature_2m_min), hi = Math.max(...w.daily.temperature_2m_max);
        w.daily.time.forEach((t, i) => {
          const dd = new Date(t + 'T12:00');
          const a = (w.daily.temperature_2m_min[i] - lo) / (hi - lo || 1) * 100, b = (w.daily.temperature_2m_max[i] - lo) / (hi - lo || 1) * 100;
          days.appendChild(el('div', { class: 'wx-day', style: { animationDelay: i * 50 + 'ms' } }, [
            el('b', { text: i === 0 ? 'Today' : dd.toLocaleDateString(undefined, { weekday: 'short' }) }),
            el('span', { class: 'wx-di', html: Z.icon(desc(w.daily.weather_code[i])[1], 22) }),
            el('small', { class: 'muted', text: (w.daily.precipitation_probability_max[i] || 0) + '%' }),
            el('span', { class: 'muted', text: temp(w.daily.temperature_2m_min[i]) }),
            el('div', { class: 'wx-range' }, [el('i', { style: { left: a + '%', width: Math.max(4, b - a) + '%' } })]),
            el('span', { text: temp(w.daily.temperature_2m_max[i]) }),
          ]));
        });
        body.appendChild(days);
        body.appendChild(el('div', { class: 'muted', style: { fontSize: '.74rem', padding: '8px 4px' }, text: 'Updated ' + new Date(w.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · Weather data by Open-Meteo.com' }));
      }
      draw(Z.weather.cached());
      Z.weather.refresh().then((w) => w && draw(w));
    },
  });
})();

/*
 * Weather — current conditions, the next 12 hours and the week ahead, from
 * the kernel's Open-Meteo proxy (/api/weather). A day of the week, or a card
 * (wind, humidity), opens that day by the hour. The home forecast is cached
 * in kv weather/last for the Home widget and offline first paint.
 *
 * kv weather:
 *   last     last home Forecast (see kernel/weather.go)
 *   places   [{ id, name, label, lat, lon }] extra saved places
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, mid = ui.mid;

  var ICONS = { sun: 1, cloud: 1, 'cloud-sun': 1, rain: 1, drizzle: 1, snow: 1, storm: 1, fog: 1 };
  function iconName(n) { return ICONS[n] ? n : 'cloud'; }

  function injectCss() {
    if (document.getElementById('wx-css')) return;
    var css =
      '.wx-hero{display:table;width:100%;margin:0.2rem 0 1rem}' +
      '.wx-hero>div{display:table-cell;vertical-align:middle}' +
      '.wx-hero .wx-ic{width:6.5rem}' +
      '.wx-hero .wx-ic .ic{width:5.6rem;height:5.6rem;stroke-width:1.6}' +
      '.wx-temp{font-size:4.5rem;font-weight:bold;line-height:1;letter-spacing:-0.03em}' +
      '.wx-cond{font-size:1.15rem;font-weight:bold;margin-top:0.2rem}' +
      'body.f-serif .wx-cond{margin-top:0.7rem}' + // its digits hang under the line
      '.wx-stat{text-align:center;padding:0.6rem 0.2rem}' +
      '.wx-pet .list{margin-bottom:1rem}' + // the pet's line: as far from the boxes under it as the sky is from it
      '.wx-stat .caps{margin-right:-0.08em}' + // (centred: the white after the last letter isn't part of the word)
      '.wx-stat .ic{display:block;margin:0 auto 0.35rem;width:1.4rem;height:1.4rem}' + // the label as far from the icon as from its value
      '.wx-stat b{display:block;font-size:1.15rem;margin-top:0.1rem}' +
      '.wx-hours{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center}' +
      '.wx-hours td{padding:0.25rem 0;font-size:0.8rem;white-space:nowrap;overflow:hidden}' +
      '.wx-head{position:relative}.wx-key{position:absolute;right:0}' +
      '.wx-hours .ic{width:1.35rem;height:1.35rem}' +
      '.wx-hours .wx-t{font-weight:bold;font-size:1rem}.wx-sun{position:relative}' +
      '.wx-hours.wx-tight .wx-t{font-size:0.8rem}' + // twelve times "−20°" ran together
      '.wx-hours tr.wx-time td{color:#444;font-weight:bold}' +
      '.wx-days{width:100%;border-collapse:collapse;table-layout:fixed}' +
      '.wx-days td{padding:0.7rem 0;border-bottom:1px dotted #777;vertical-align:middle;white-space:nowrap}' +
      '.wx-days .wx-d{width:6.3rem;font-weight:bold}' + // room for "Tomorrow" in the serif letters
      '.wx-days .wx-i{width:2.4rem}.wx-days .wx-i .ic{display:block}' + // (on a text line it stood 3 px below the day's middle)
      '.wx-days .wx-r{width:3.4rem;font-size:0.8rem;color:#444}' +
      '.wx-days .wx-n{width:2.8rem;text-align:right;padding-right:0.5rem;color:#444}' +
      '.wx-days .wx-x{width:2.8rem;text-align:right;font-weight:bold}' +
      '.wx-days .wx-c{width:1.7rem}.wx-days .wx-c .ic{display:block;margin:0 -0.35rem 0 auto}' + // its tip to the page's edge, as a row's
      '.wx-days tr:active td,.wx-days tr:active .wx-r,.wx-days tr:active .wx-n{background:#000;color:#fff}' +
      // a day by the hour: what stands over the hours, and their bars
      '.wx-top{display:table;width:100%;margin:0.9rem 0 0.2rem}.wx-top>div{display:table-cell;vertical-align:middle}' +
      '.wx-top .wx-ic{width:4.2rem}.wx-top .wx-ic .ic{display:block;width:3.4rem;height:3.4rem;stroke-width:1.7}' +
      '.wx-top b{display:block;font-size:1.15rem}' +
      '.wx-say{margin:0.7rem 0 0}' +
      '.wx-col{position:relative;width:62%;height:3.4rem;margin:0 auto;border-bottom:2px solid #000}' +
      '.wx-col i{position:absolute;left:0;right:0;bottom:0;background:#000}' +
      '.wx-gone .wx-col{border-bottom-color:#aaa}.wx-gone .wx-col i{background:#aaa}' + // the hours that have passed
      // large text: without the bar there is just room for the arrow (it ran off the page's side)
      'body.big-text .wx-days .wx-d{width:6.1rem}body.big-text .wx-days .wx-i{width:2.2rem}body.big-text .wx-days .wx-r{width:2.5rem}body.big-text .wx-days .wx-n{width:2.6rem}body.big-text .wx-days .wx-x{width:2.5rem}body.big-text .wx-days .wx-c{width:1.3rem}' +
      '.wx-hours tr.wx-time .wx-is{color:#000}' +
      'body.t-ink .wx-col{border-bottom-color:#fff}body.t-ink .wx-col i{background:#fff}body.t-ink .wx-gone .wx-col{border-bottom-color:#666}body.t-ink .wx-gone .wx-col i{background:#666}' +
      'body.t-ink .wx-hours tr.wx-time .wx-is{color:#fff}body.t-ink .wx-days tr:active td{background:#fff;color:#000}' +
      '.wx-bar{position:relative;height:0.6rem;border:2px solid #aaa;border-radius:0.4rem}' +
      '.wx-bar i{position:absolute;top:-2px;bottom:-2px;background:#000;border-radius:0.4rem;min-width:0.5rem}' +
      'body.big-text .wx-bar{display:none}' + // no room for a bar worth reading: the two numbers say it
      'body.t-ink .wx-bar i{background:#fff}' +
      'body.t-ink .wx-days td{border-bottom-color:#777}' +
      'body.t-ink .wx-hours tr.wx-time td,body.t-ink .wx-days .wx-r,body.t-ink .wx-days .wx-n{color:#bbb}';
    var s = document.createElement('style');
    s.id = 'wx-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  var deg = U.deg;

  // "2026-12-15T14:00" → "14" / "2 PM"
  function hourLabel(t) {
    var hh = parseInt((t || '').slice(11, 13), 10);
    if (isNaN(hh)) return '';
    if (KOS.settings.get('clock24h') !== false) return U.pad(hh) + 'h';
    return (hh % 12 || 12) + (hh < 12 ? 'a' : 'p');
  }
  // "2026-12-15T07:42" → "07:42" (or 12-hour)
  function timeOf(t) {
    if (!t || t.length < 16) return '—';
    var d = new Date(2000, 0, 1, parseInt(t.slice(11, 13), 10), parseInt(t.slice(14, 16), 10));
    return KOS.time.clock(d);
  }
  // By the place's own days: its first is its today, unless the forecast is
  // from another day (left open over midnight, or read without Wi-Fi).
  function dayLabel(ymd, i) {
    var d = U.parseYmd(ymd); // (the first is always today: KOS.forecast.at)
    if (i === 0) return 'Today';
    if (i === 1) return 'Tomorrow';
    return KOS.time.DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate();
  }

  // the figures of a row of hours: smaller when one is long, then each between
  // its neighbours by its ink (a ° or a 1 fills less of its room)
  function setHours(tbl) {
    var long = false;
    U.each(tbl.querySelectorAll('.wx-t'), function (td) { if (td.textContent.length > 3) long = true; });
    U.toggleClass(tbl, 'wx-tight', long && !/\b(big-text|f-mono)\b/.test(document.body.className));
    U.each(tbl.querySelectorAll('tr'), function (tr) { ui.midAcross(tr.querySelectorAll('.mid')); });
  }

  // The week's icons, bars and arrows on the middle between their row's two
  // dotted lines: the Kindle halves an odd height upwards or downwards as it
  // likes, and they stood 1 px low (the line itself is each row's last pixel)
  function level(tbl) {
    var R = ui.canvasRatio();
    U.each(tbl.querySelectorAll('.ic, .wx-bar'), function (e) {
      // (by its square, ui.boxOf: the Kindle gives an icon's drawing for its box, and the rain cloud was moved by its ink)
      var td = e.parentNode.getBoundingClientRect(), r = ui.boxOf(e), by = Math.round((td.top + td.bottom - 1 - r.top - r.bottom) / 2 * R) / R;
      if (by && r.height) { e.style.position = 'relative'; e.style.top = by + 'px'; } // (at a large text there are no bars)
    });
  }

  // ------------------------------------------------------------ a day by the hour

  function known(v) { return typeof v === 'number'; }
  var FROM = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  function windFrom(d) { return FROM[Math.round(((d % 360) + 360) % 360 / 45) % 8]; }
  // 0.4 mm; from 10 on whole ones, and inches with their hundredths
  function wet(v, F) { return !v ? '0' : F ? (v < 0.01 ? '<.01' : v.toFixed(2).replace(/^0/, '')) : v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10); }
  function most(l) { return l.length ? Math.max.apply(null, l) : 0; }
  function least(l) { return l.length ? Math.min.apply(null, l) : 0; }

  // Each: what it says over the hours, the figure an hour has, its bar (0 to 1)
  // and the small figures under it. pick: the figures there are, of the day.
  var KINDS = [
    { id: 'temp', label: 'Temperature', key: 'temp', sky: true,
      say: function (F, l) { return 'In °' + (F ? 'F' : 'C') + (l('feels').length ? '. Small: how it feels.' : '.'); },
      sum: function (F, l, d) { return ['High ' + deg(d ? d.max : most(l('temp'))), 'Low ' + deg(d ? d.min : least(l('temp')))]; },
      value: function (x) { return deg(x.temp); },
      bar: function (x, l) { var a = least(l('temp')), b = most(l('temp')); return 0.12 + 0.88 * (x.temp - a) / Math.max(1, b - a); },
      small: [function (x) { return known(x.feels) ? deg(x.feels) : ''; }] },
    { id: 'rain', label: 'Rain', key: 'rain', sky: true,
      say: function (F, l) { return 'The chance, in %' + (l('wet').length ? '. Small: how much falls, in ' + (F ? 'inches.' : 'mm.') : '.'); },
      sum: function (F, l) {
        var all = 0; U.each(l('wet'), function (v) { all += v; });
        if (!most(l('rain')) && !all) return ['No rain expected'];
        return ['Up to ' + most(l('rain')) + '%'].concat(l('wet').length ? [wet(all, F) + (F ? ' in' : ' mm') + ' in all'] : []);
      },
      value: function (x) { return String(x.rain || 0); }, bar: function (x) { return (x.rain || 0) / 100; },
      small: [function (x, F) { return known(x.wet) ? wet(x.wet, F) : ''; }] },
    { id: 'wind', label: 'Wind', key: 'wind',
      say: function (F) { return 'In ' + (F ? 'mph' : 'km/h') + '. Small: the gusts, and where it blows from.'; },
      sum: function (F, l) { return ['Up to ' + Math.round(most(l('wind'))) + (F ? ' mph' : ' km/h')].concat(l('gust').length ? ['gusts to ' + Math.round(most(l('gust')))] : []); },
      value: function (x) { return String(Math.round(x.wind)); }, bar: function (x, l, F) { return x.wind / Math.max(F ? 20 : 30, most(l('wind'))); },
      small: [function (x) { return known(x.gust) ? String(Math.round(x.gust)) : ''; }, function (x) { return known(x.from) ? windFrom(x.from) : ''; }] },
    { id: 'hum', label: 'Humidity', key: 'hum',
      say: function () { return 'How damp the air is, in %.'; },
      sum: function (F, l) { return ['From ' + Math.round(least(l('hum'))) + '% to ' + Math.round(most(l('hum'))) + '%']; },
      value: function (x) { return String(Math.round(x.hum)); }, bar: function (x) { return x.hum / 100; }, small: [] }
  ];
  function kindOf(id) { return KINDS.filter(function (k) { return k.id === id; })[0] || KINDS[0]; }

  function column(part) {
    var i = h('i');
    i.style.height = Math.round(100 * Math.max(0, Math.min(1, part))) + '%';
    return h('div', { cls: 'wx-col' }, i);
  }

  // The hours of a day in cards: twelve in a row, six at a larger text. A part of
  // today that is over is left out.
  function hourCards(el, f, d, k) {
    var F = d.units === 'imperial', wide = !/\b(big-text|f-mono)\b/.test(document.body.className);
    var by = {}, parts = wide ? [[0, 12, 'Before noon'], [12, 24, 'After noon']] : [[0, 6, 'Night'], [6, 12, 'Morning'], [12, 18, 'Afternoon'], [18, 24, 'Evening']];
    U.each(d.hours, function (x) { var n = parseInt(x.time.slice(11, 13), 10); if (!by[n] && known(x[k.key])) by[n] = x; });
    function l(key) { var out = []; U.each(d.hours, function (x) { if (known(x[key])) out.push(x[key]); }); return out; }
    U.each(parts, function (p) {
      var any = false, n, rows = { time: h('tr', { cls: 'wx-time' }), sky: h('tr'), level: h('tr'), value: h('tr') }, small = k.small.map(function () { return h('tr'); }), filled = small.map(function () { return false; });
      for (n = p[0]; n < p[1]; n++) if (by[n] && by[n].time.slice(0, 13) >= d.now) any = true;
      if (!any) return;
      function cell(row, x, inner, cls) { row.appendChild(h('td', { cls: cls || '' }, x ? inner : null)); }
      for (n = p[0]; n < p[1]; n++) (function (x, n) {
        var here = x && x.time.slice(0, 13), now = here === d.now;
        cell(rows.time, true, mid(now ? 'Now' : hourLabel('0000-00-00T' + U.pad(n)), true), now ? 'wx-is' : '');
        cell(rows.sky, x, x ? h('span', { html: KOS.icon(KOS.sky(KOS.forecast.sky(x.code).icon, KOS.forecast.night(f, x.time))) }) : null);
        cell(rows.level, x, x ? column(k.bar(x, l, F)) : null, x && here < d.now ? 'wx-gone' : '');
        cell(rows.value, x, x ? mid(k.value(x), true) : null, 'wx-t');
        U.each(k.small, function (fn, i) { var s = x ? fn(x, F) : ''; if (s !== '') filled[i] = true; cell(small[i], x, x ? mid(s) : null, 'faint'); });
      })(by[n], n);
      el.appendChild(h('div', { cls: 'caps section-title', text: p[2] }));
      var lines = [rows.time];
      if (k.sky) lines.push(rows.sky);
      lines.push(rows.level, rows.value);
      U.each(small, function (r, i) { if (filled[i]) lines.push(r); });
      var tbl = h('table', { cls: 'wx-hours' }, h('tbody', null, lines));
      el.appendChild(h('div', { cls: 'card', style: 'padding:0.6rem 0.4rem' }, tbl));
      setHours(tbl);
    });
  }

  KOS.apps.register({
    id: 'weather', name: 'Weather', icon: 'cloud-sun', category: 'essentials',
    description: 'Forecast for your city and saved places',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var places = db.peek('places', []), placesTouched = false, listAgain = null;

      function hasHome() { return !!KOS.city(); }

      // ------------------------------------------------------------ forecast page

      // place: null for home, or {name, lat, lon}
      function forecastPage(place) {
        var isHome = !place;
        var p = ui.page({
          title: isHome ? KOS.city() || 'Weather' : place.name,
          actions: isHome ? [
            { icon: 'pin', label: 'Places', onclick: placesPage },
            { icon: 'refresh', label: 'Refresh', onclick: function () { load(true); } },
            { icon: 'more', label: 'More', onclick: homeMenu }
          ] : [
            { icon: 'refresh', label: 'Refresh', onclick: function () { load(true); } },
            { icon: 'more', label: 'More', onclick: placeMenu }
          ]
        });
        var status = h('div', { cls: 'small muted center', style: 'margin-bottom:0.6rem' });
        var content = h('div');
        var shown = null, busy = false, hour = '', inUnits; // inUnits: those on the page
        // The hour the page was drawn for, with its day. By the hour's number alone a Kindle that slept
        // a whole day with this page open woke at the same hour and saw no reason to draw again:
        // "Tomorrow" stood over what was today, and yesterday's temperature for this hour (found by
        // the test of midnight when it first ran between 00:00 and 01:00, 28 Dec 2026).
        function hourNow() { var n = KOS.time.now(); return U.ymd(n) + 'T' + n.getHours(); }
        var dayAgain = null; // the page of a day, open over this one, goes on with it

        // turned: the hour did, with the page open (quietly, one redraw)
        // One question at a time, and the newer one is not lost: a home city
        // chosen while a forecast was on its way was passed over, and the old
        // city's forecast came, was shown and kept, until the next hour (the
        // class of the Companion's late look, 27 Dec 2026). What comes while
        // another question waits answers an older one: it is asked anew.
        var again = null;
        function load(manual, turned) {
          if (busy) { again = { manual: !!manual || !!(again && again.manual) }; return; }
          if (isHome && !hasHome() && !shown) return showSearch();
          if (turned) hour = hourNow();
          else if (shown) status.textContent = 'Updating…';
          else ui.soon(content, 'cloud', 'Getting the forecast…');
          var url = isHome ? '/api/weather' : '/api/weather?lat=' + encodeURIComponent(place.lat) +
            '&lon=' + encodeURIComponent(place.lon) + '&name=' + encodeURIComponent(place.name);
          busy = true;
          KOS.get(url, function (err, f) {
            busy = false;
            if (again) { var a = again; again = null; return load(a.manual); }
            if (err || !f || typeof f !== 'object') {
              if (isHome && !hasHome()) return showSearch();
              status.textContent = '';
              // (°F chosen while the service answers 503: the figures change all the same)
              if (shown && (turned || KOS.settings.get('units') !== inUnits)) show(shown);
              if (shown) {
                ui.line(status, 'Not updated. This forecast is from ' + updatedLabel(shown));
                if (manual) ui.toast(err ? err.message : 'No forecast');
              } else {
                showError(err ? err.message : 'No forecast available', err && !err.refused);
              }
              return;
            }
            if (isHome) db.put('last', f);
            show(f);
            if (manual) KOS.screen.clean();
          });
        }

        function updatedLabel(f) {
          if (!f.updated) return 'earlier';
          var d = KOS.time.of(f.updated * 1000);
          return (U.ymd(d) === U.ymd(KOS.time.now()) ? '' : KOS.time.dateShort(d) + ' ') + KOS.time.clock(d);
        }

        function frame() {
          var b = ui.clear(p.body);
          b.appendChild(status);
          b.appendChild(content);
          return ui.clear(content);
        }

        function showError(msg, noWifi) {
          var c = frame();
          c.appendChild(ui.empty(noWifi ? 'wifiOff' : 'cloud', 'Weather unavailable', ui.said(msg) + (/[.?!]$/.test(msg) ? '' : /Settings/.test(msg) ? '.' : '. Check Wi-Fi and try again.'),
            { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
          p.refreshPager();
        }

        function showSearch() {
          var c = frame();
          status.textContent = '';
          p.setTitle('Weather', 'Choose your city');
          c.refresh = p.refreshPager;
          searchInto(c, 'Where are you?', 'Search for your city to see its forecast. You can change it any time.', function (r) {
            KOS.setCity(r, function () { load(true); });
            ui.toast('Home set to ' + r.name);
          });
          p.refreshPager();
        }

        function show(f) {
          shown = f;
          inUnits = KOS.settings.get('units');
          f = KOS.forecast.at(f); // for this hour, however long ago it came
          if (!f) { shown = null; return showError('The last forecast is too old', true); }
          var was = p.scroller.scrollTop, c = frame();
          hour = hourNow();
          var imperial = f.units === 'imperial';
          var today = f.daily && f.daily[0];
          p.setTitle(f.place || (isHome ? KOS.city() || 'Weather' : place.name), 'Updated ' + updatedLabel(f));
          status.textContent = '';

          // hero
          var temp, cond;
          c.appendChild(h('div', { cls: 'wx-hero' }, [
            h('div', { cls: 'wx-ic', html: KOS.icon(KOS.sky(f)) }),
            h('div', null, [
              temp = h('div', { cls: 'wx-temp', text: deg(f.temp) }),
              cond = h('div', { cls: 'wx-cond', text: f.text || '' }),
              today ? h('div', { cls: 'muted', text: ui.facts(['High ' + deg(today.max), 'Low ' + deg(today.min)]) }) : null
            ])
          ]));
          ui.leftInk(temp, cond);

          // what the pet makes of it, for your own city (KOS.pet): one line
          if (isHome) {
            var petEl = h('div', { cls: 'wx-pet' });
            c.appendChild(petEl);
            KOS.pet.watch(petEl, function () {
              var g = KOS.pet.here('weather'), w = g ? KOS.pet.words.weather(g, f) : null, key = w ? w.icon + w.text : '';
              if (petEl.getAttribute('data-says') === key) return;
              petEl.setAttribute('data-says', key);
              ui.clear(petEl);
              if (w) petEl.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: w.icon, title: w.text, cls: 'quiet', titleWrap: true, chevron: true, onclick: function () { KOS.shell.launch('pet', null, { stack: true }); } })]));
              p.refreshPager();
            });
          }

          // details
          function stat(icon, label, value, kind) {
            return h('div', null, [h('div', { cls: 'card tap wx-stat', role: 'button', 'aria-label': label + ', ' + value + ', by the hour', onclick: function () { dayPage(0, kind); } }, [ // .cols gutter sits on the wrapper
              h('div', { html: KOS.icon(icon) }), h('div', { cls: 'caps', text: label }), h('b', { text: value })
            ])]);
          }
          // (a forecast kept by an older KindleOS knows them only for the hour it came)
          if (!f.old) c.appendChild(h('div', { cls: 'cols' }, [
            stat('sun', U.hasClass(document.body, 'big-text') ? 'Feels' : 'Feels like', // one line in every box
               deg(f.feels), 'temp'),
            stat('wind', 'Wind', Math.round(f.wind) + (imperial ? ' mph' : ' km/h'), 'wind'),
            stat('drop', 'Humidity', Math.round(f.humidity) + '%', 'hum')
          ]));

          // next 12 hours
          var hours = (f.hourly || []).slice(0, 12);
          // large text: every other hour, instead of twelve run together
          if (/\b(big-text|f-mono)\b/.test(document.body.className)) hours = hours.filter(function (x, i) { return i % 2 === 0; });
          if (hours.length) {
            var wet = hours.some(function (x) { return x.rain; });
            // the bottom line is the chance of rain: the sign once, here, not
            // twelve times ("100%100%100%" ran together)
            c.appendChild(h('div', { cls: 'caps section-title wx-head' }, [h('span', { text: 'Next 12 hours' }), wet ? h('span', { cls: 'wx-key', text: 'Rain, %' }) : null]));
            var tbl = h('table', { cls: 'wx-hours' });
            var rTime = h('tr', { cls: 'wx-time' }), rIc = h('tr'), rT = h('tr'), rRain = h('tr');
            U.each(hours, function (hr, i) {
              // "Now" is what stands large above it, not the hour's own (14° and 13°)
              rTime.appendChild(h('td', null, mid(i === 0 ? 'Now' : hourLabel(hr.time), true)));
              rIc.appendChild(h('td', { html: KOS.icon(i === 0 ? KOS.sky(f) : KOS.sky(KOS.forecast.sky(hr.code).icon, KOS.forecast.night(f, hr.time))) }));
              rT.appendChild(h('td', { cls: 'wx-t' }, mid(deg(i === 0 ? f.temp : hr.temp), true)));
              rRain.appendChild(h('td', { cls: 'faint' }, mid(String(hr.rain || 0))));
            });
            var tb = h('tbody', null, [rTime, rIc, rT, wet ? rRain : null]);
            tbl.appendChild(tb);
            c.appendChild(h('div', { cls: 'card', style: 'padding:0.6rem 0.4rem' }, tbl));
            setHours(tbl);
          }

          // 7 days, with a min/max range bar on a shared scale
          var days = f.daily || [];
          if (days.length) {
            c.appendChild(h('div', { cls: 'caps section-title', text: days.length + '-day forecast' }));
            var lo = Infinity, hi = -Infinity;
            U.each(days, function (d) { lo = Math.min(lo, d.min); hi = Math.max(hi, d.max); });
            var span = Math.max(1, hi - lo);
            var dt = h('table', { cls: 'wx-days' });
            var body = h('tbody');
            U.each(days, function (d, i) {
              var left = Math.round((d.min - lo) / span * 100);
              var width = Math.max(4, Math.round((d.max - d.min) / span * 100));
              body.appendChild(h('tr', { cls: 'tap', role: 'button', 'aria-label': dayLabel(d.date, i) + ', by the hour', onclick: function () { dayPage(i); } }, [
                h('td', { cls: 'wx-d' }, mid(dayLabel(d.date, i), true)),
                h('td', { cls: 'wx-i', html: KOS.icon(iconName(d.icon)) }),
                h('td', { cls: 'wx-r' }, mid(d.rain ? d.rain + '% ' : '')),
                h('td', { cls: 'wx-n' }, mid(deg(d.min))),
                h('td', null, h('div', { cls: 'wx-bar' }, h('i', { style: 'left:' + left + '%;width:' + Math.min(100 - left, width) + '%' }))),
                h('td', { cls: 'wx-x' }, mid(deg(d.max), true)),
                h('td', { cls: 'wx-c', html: KOS.icon('chevron') })
              ]));
            });
            dt.appendChild(body);
            c.appendChild(dt);
            level(dt);
          }

          if (today && (today.sunrise || today.sunset)) {
            var sun = c.appendChild(h('div', { cls: 'cols', style: 'margin-top:1rem' }, [['Sunrise', today.sunrise], ['Sunset', today.sunset]].map(function (s) {
              return h('div', null, [h('div', { cls: 'card soft center' }, [h('div', { cls: 'caps', text: s[0] }), h('div', { cls: 'big bold' }, h('span', { cls: 'wx-sun', text: timeOf(s[1]) }))])]);
            })));
            ui.midAcross(sun.querySelectorAll('.wx-sun'));
          }
          c.appendChild(h('div', { cls: 'small muted center', style: 'margin-top:0.8rem', text: 'Forecast data: Open-Meteo' }));
          p.refreshPager();
          if (was) p.scroller.scrollTop = was; // still where you were reading
          if (dayAgain) dayAgain();
        }

        // ---------- one day by the hour: i-th of the week, 0 is today
        function dayPage(i, kind) {
          var date = null, dp = ui.page({ title: ' ' }), k = kindOf(kind);
          function days() { var g = KOS.forecast.at(shown); return g ? g.daily : []; }
          function go(by) {
            var l = days(), at = where(l) + by;
            if (!l.length) return ctx.back(); // (too old by now: the forecast's page says so)
            if (l[at]) { date = l[at].date; draw(); dp.scroller.scrollTop = 0; }
          }
          function where(l) { for (var n = 0; n < l.length; n++) if (l[n].date === date) return n; return 0; } // (gone at midnight: today)
          function draw() {
            var l = days(), at = date === null ? Math.min(i, l.length - 1) : where(l);
            if (!l.length) return;
            date = l[at].date;
            var d = KOS.forecast.day(shown, date), F = d.units === 'imperial', was = dp.scroller.scrollTop, b = ui.clear(dp.body), when = U.parseYmd(date), hours = h('div');
            dp.setTitle(at < 2 ? dayLabel(date, at) : KOS.time.DAYS[when.getDay()], at < 2 ? KOS.time.dateShort(when) : when.getDate() + ' ' + KOS.time.MONTHS[when.getMonth()]);
            dp.setActions([
              { icon: 'back', label: 'The day before', off: at === 0, onclick: function () { go(-1); } },
              { icon: 'forward', label: 'The day after', off: at === l.length - 1, onclick: function () { go(1); } }
            ]);
            b.appendChild(ui.seg(KINDS.map(function (x) { return { value: x.id, label: x.label }; }), k.id, function (v) { k = kindOf(v); fill(); }));
            b.appendChild(hours);
            // (of today: of the hours to come)
            function pick(key) { var out = []; U.each(d.hours, function (x) { if (known(x[key]) && x.time.slice(0, 13) >= d.now) out.push(x[key]); }); return out; }
            function fill() {
              var c = ui.clear(hours), has = pick(k.key).length, sun = d.day && d.day.sunrise && d.day.sunset;
              c.appendChild(h('div', { cls: 'wx-top' }, [
                h('div', { cls: 'wx-ic', html: KOS.icon(iconName(d.day && d.day.icon)) }),
                h('div', null, [
                  h('b', { text: d.day && d.day.text || '' }),
                  has || k.id === 'temp' ? h('div', { cls: 'muted', text: ui.facts(k.sum(F, pick, d.day)) }) : null,
                  sun ? h('div', { cls: 'small muted', text: ui.facts(['Sunrise ' + timeOf(d.day.sunrise), 'Sunset ' + timeOf(d.day.sunset)]) }) : null
                ])
              ]));
              if (has) {
                c.appendChild(h('div', { cls: 'small muted wx-say', text: k.say(F, pick) }));
                hourCards(c, shown, d, k);
                c.appendChild(h('div', { cls: 'small muted center', style: 'margin-top:1.4rem', text: 'Forecast from ' + updatedLabel(shown) }));
              } else c.appendChild(ui.empty('cloud', 'Not known by the hour', 'The next forecast brings it, with Wi-Fi on.', { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
              dp.refreshPager();
            }
            fill();
            if (was) dp.scroller.scrollTop = was;
          }
          dp.onShow = dayAgain = draw;
          var closed = dp.onClose;
          dp.onClose = function () { dayAgain = null; if (closed) closed(); };
          ctx.show(dp); // (first: the figures are put on their middle by their ink, which only a page on the screen has)
          draw();
        }

        function homeMenu() {
          var imperial = KOS.settings.get('units') === 'imperial';
          ui.menu('Weather', [
            { icon: 'search', label: 'Change home city', onclick: function () {
              searchPage('Home city', function (r) {
                KOS.settings.set('location', { name: r.name, lat: r.lat, lon: r.lon }, function () { shown = null; load(true); });
                ctx.back();
              });
            } },
            { icon: 'sliders', label: imperial ? 'Use °C and km/h' : 'Use °F and mph', onclick: function () {
              KOS.settings.set('units', imperial ? 'metric' : 'imperial', function () { load(true); });
              ui.toast(imperial ? 'Metric units' : 'Imperial units');
            } },
            { icon: 'pin', label: 'Saved places', onclick: placesPage }
          ]);
        }

        // a place page opens only from the saved places
        function placeMenu() {
          var saved = savedIndex(place) > -1;
          ui.menu(place.name, [
            { icon: 'home', label: 'Make this my home city', onclick: function () {
              KOS.setCity(place);
              ui.toast(place.name + ' is now your home city');
            } },
            saved && { icon: 'trash', label: 'Remove from places', onclick: function () { removePlace(place, function () { ctx.back(); }); } }
          ]);
        }

        p.load = load;
        if (isHome) {
          var cached = db.peek('last');
          if (KOS.forecast.now()) show(cached);
          else frame();
        } else {
          frame();
        }
        setTimeout(function () { load(false); }, 0);
        p.onClose = KOS.time.everyMinute(function () { if (shown && hour && hour !== hourNow()) load(false, true); });
        return p;
      }

      // ------------------------------------------------------------ city search

      function searchInto(el, heading, text, onChoose) {
        if (heading) el.appendChild(h('div', { cls: 'center', style: 'padding:1rem 0 1.2rem' }, [
          ui.icon('cloud-sun', 'big'), h('h2', { text: heading, style: 'margin-top:0.4rem' }),
          h('div', { cls: 'muted', text: text })
        ]));
        el.appendChild(ui.citySearch(onChoose, { focus: true, changed: function () { if (el.refresh) el.refresh(); } }));
      }

      function searchPage(title, onChoose) {
        var sp = ui.page({ title: title, subtitle: 'Search for a city' });
        sp.body.refresh = sp.refreshPager;
        searchInto(sp.body, null, null, onChoose);
        ctx.show(sp);
      }

      // ------------------------------------------------------------ saved places

      function savedIndex(pl) {
        for (var i = 0; i < places.length; i++) {
          if (Math.abs(places[i].lat - pl.lat) < 0.001 && Math.abs(places[i].lon - pl.lon) < 0.001) return i;
        }
        return -1;
      }
      function addPlace(r) {
        if (savedIndex(r) > -1) return ui.toast(r.name + ' is already saved');
        places.push({ id: U.uid(), name: r.name, label: r.label || r.name, lat: r.lat, lon: r.lon, timezone: r.timezone || '' });
        db.put('places', places);
        placesTouched = true;
        ui.toast('Saved ' + r.name);
      }
      function removePlace(pl, done) {
        ui.confirm('Remove place?', pl.name + ' will be removed from your saved places.', 'Remove', function () {
          var i = savedIndex(pl);
          if (i > -1) places.splice(i, 1);
          db.put('places', places);
          placesTouched = true;
          if (done) done();
        }, true);
      }

      function placesPage() {
        var pp = ui.page({ title: 'Places', actions: [{ icon: 'plus', label: 'Add place', onclick: function () {
          searchPage('Add a place', function (r) { addPlace(r); ctx.back(); render(); });
        } }] });
        function render() {
          var b = ui.clear(pp.body);
          pp.setTitle('Places', places.length ? places.length + ' saved' : '');
          var ul = h('div', { cls: 'list' });
          var homeName = KOS.settings.get('location.name');
          if (hasHome()) {
            ul.appendChild(ui.row({ icon: 'home', title: homeName || 'Home', sub: 'Home city', chevron: true, onclick: function () { ctx.back(); } }));
          }
          U.each(places, function (pl) {
            ul.appendChild(ui.row({
              icon: 'pin', title: pl.name, sub: pl.label,
              end: h('button', { cls: 'btn-ic', html: KOS.icon('trash'), 'aria-label': 'Remove', onclick: function (e) {
                e.stopPropagation();
                removePlace(pl, render);
              } }),
              endCls: 'narrow',
              onclick: function () { ctx.show(forecastPage(pl)); }
            }));
          });
          b.appendChild(ul);
          if (!places.length) {
            b.appendChild(ui.empty('pin', 'No saved places', 'Add cities you travel to or where friends live.',
              { icon: 'plus', label: 'Add place', onclick: function () { searchPage('Add a place', function (r) { addPlace(r); ctx.back(); render(); }); } }));
          }
          pp.refreshPager();
        }
        pp.onShow = render;
        listAgain = function () { if (pp.el.offsetWidth) render(); };
        render();
        ctx.show(pp);
      }

      ctx.show(forecastPage(null));
      // (the page of places may be open by then: on a busy Kindle it went on
      // showing the list it had, found on 25 Dec 2026)
      db.get('places', function (err, v) {
        if (placesTouched || !v || v.length === undefined) return;
        places = v;
        if (listAgain) listAgain();
      }, []);
    }
  });
})(window.KOS);

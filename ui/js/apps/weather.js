/*
 * Weather — current conditions, the next 12 hours and the week ahead, from
 * the kernel's Open-Meteo proxy (/api/weather). The home forecast is cached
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
      '.wx-stat .caps{margin-right:-0.08em}' + // (centred: the white after the last letter isn't part of the word)
      '.wx-stat .ic{display:block;margin:0 auto 0.35rem;width:1.4rem;height:1.4rem}' + // the label as far from the icon as from its value
      '.wx-stat b{display:block;font-size:1.15rem;margin-top:0.1rem}' +
      '.wx-hours{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center}' +
      '.wx-hours td{padding:0.25rem 0;font-size:0.8rem;white-space:nowrap;overflow:hidden}' +
      '.wx-head{position:relative}.wx-key{position:absolute;right:0}' +
      '.wx-hours .ic{width:1.35rem;height:1.35rem}' +
      '.wx-hours .wx-t{font-weight:bold;font-size:1rem}.wx-sun{position:relative}' +
      '.wx-hours tr.wx-time td{color:#444;font-weight:bold}' +
      '.wx-days{width:100%;border-collapse:collapse;table-layout:fixed}' +
      '.wx-days td{padding:0.7rem 0;border-bottom:1px dotted #777;vertical-align:middle;white-space:nowrap}' +
      '.wx-days .wx-d{width:6.3rem;font-weight:bold}' + // room for "Tomorrow" in the serif letters
      '.wx-days .wx-i{width:2.4rem}.wx-days .wx-i .ic{display:block}' + // (on a text line it stood 3 px below the day's middle)
      '.wx-days .wx-r{width:3.4rem;font-size:0.8rem;color:#444}' +
      '.wx-days .wx-n{width:2.8rem;text-align:right;padding-right:0.5rem;color:#444}' +
      '.wx-days .wx-x{width:2.8rem;text-align:right;font-weight:bold}' + // to the page's edge, as the lines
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
        var shown = null, busy = false, hour = -1, inUnits; // inUnits: those on the page

        // turned: the hour did, with the page open (quietly, one redraw)
        function load(manual, turned) {
          if (busy) return; // one question at a time
          if (isHome && !hasHome() && !shown) return showSearch();
          if (turned) hour = KOS.time.now().getHours();
          else if (shown) status.textContent = 'Updating…';
          else ui.soon(content, 'cloud', 'Getting the forecast…');
          var url = isHome ? '/api/weather' : '/api/weather?lat=' + encodeURIComponent(place.lat) +
            '&lon=' + encodeURIComponent(place.lon) + '&name=' + encodeURIComponent(place.name);
          busy = true;
          KOS.get(url, function (err, f) {
            busy = false;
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
          var was = p.body.scrollTop, c = frame();
          hour = KOS.time.now().getHours();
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

          // details
          function stat(icon, label, value) {
            return h('div', null, [h('div', { cls: 'card wx-stat' }, [ // .cols gutter sits on the wrapper
              h('div', { html: KOS.icon(icon) }), h('div', { cls: 'caps', text: label }), h('b', { text: value })
            ])]);
          }
          // (how it feels, the wind and the humidity are only known from the hour it came)
          if (!f.old) c.appendChild(h('div', { cls: 'cols' }, [
            stat('sun', U.hasClass(document.body, 'big-text') ? 'Feels' : 'Feels like', // one line in every box
               deg(f.feels)),
            stat('wind', 'Wind', Math.round(f.wind) + (imperial ? ' mph' : ' km/h')),
            stat('drop', 'Humidity', Math.round(f.humidity) + '%')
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
            // a ° or a 1 fills less of its room than another figure
            U.each(['.wx-time .mid', '.wx-t .mid', '.faint .mid'], function (row) { ui.midAcross(tbl.querySelectorAll(row)); });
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
              body.appendChild(h('tr', null, [
                h('td', { cls: 'wx-d' }, mid(dayLabel(d.date, i), true)),
                h('td', { cls: 'wx-i', html: KOS.icon(iconName(d.icon)) }),
                h('td', { cls: 'wx-r' }, mid(d.rain ? d.rain + '% ' : '')),
                h('td', { cls: 'wx-n' }, mid(deg(d.min))),
                h('td', null, h('div', { cls: 'wx-bar' }, h('i', { style: 'left:' + left + '%;width:' + Math.min(100 - left, width) + '%' }))),
                h('td', { cls: 'wx-x' }, mid(deg(d.max), true))
              ]));
            });
            dt.appendChild(body);
            c.appendChild(dt);
          }

          if (today && (today.sunrise || today.sunset)) {
            var sun = c.appendChild(h('div', { cls: 'cols', style: 'margin-top:1rem' }, [['Sunrise', today.sunrise], ['Sunset', today.sunset]].map(function (s) {
              return h('div', null, [h('div', { cls: 'card soft center' }, [h('div', { cls: 'caps', text: s[0] }), h('div', { cls: 'big bold' }, h('span', { cls: 'wx-sun', text: timeOf(s[1]) }))])]);
            })));
            ui.midAcross(sun.querySelectorAll('.wx-sun'));
          }
          c.appendChild(h('div', { cls: 'small muted center', style: 'margin-top:0.8rem', text: 'Forecast data: Open-Meteo' }));
          p.refreshPager();
          if (was) p.body.scrollTop = was; // still where you were reading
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
        p.onClose = KOS.time.everyMinute(function () { if (shown && hour >= 0 && hour !== KOS.time.now().getHours()) load(false, true); });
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

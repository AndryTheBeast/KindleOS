/* Weather (ui/js/apps/weather.js): asking for a city, the forecast (now,
 * 12 hours, 7 days, sunrise and sunset), a day by the hour (temperature, rain,
 * wind, humidity), 12/24-hour times, refresh, units,
 * changing the home city, saved places, and the errors: a search that
 * fails or finds nothing, a place the service can't answer for, offline. */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit;
  var T = function (name, fn, o) { ST.test('Weather', name, fn, o); };
  var LISBON = { name: 'Lisbon', lat: 38.7167, lon: -9.1333 };
  var NOLOC = { name: '', lat: 0, lon: 0 };
  var FIELD = 'City name';
  // a place's row (search result, saved place, home): one control
  ST.alike('weather', /^(Today|Tomorrow|[A-Z][a-z]{2} \d+), by the hour$/, 'a day of the week');
  ST.alike('weather', /^(Feels like|Feels|Wind|Humidity), .*by the hour$/, 'a card that opens its hours');
  ST.alike('weather', /^(Lisbon|Tokyo|Kathmandu|Null Island)$/, 'a place row');

  var real = null; // the zone's offset, while a test moves the clock
  function hero() { return K.text('.wx-temp'); }
  function placeRow(name, sub) {
    var rows = K.all('.row');
    for (var i = 0; i < rows.length; i++) {
      var t = rows[i].querySelector('.r-title');
      if (t && ST.norm(t.textContent) === name && (!sub || K.sub(rows[i]) === sub)) return rows[i];
    }
    return null;
  }
  function title() { var el = K.one('.bar-t'); return el ? ST.norm(el.firstChild ? el.firstChild.nodeValue : '') : ''; }
  function subtitle() { var el = K.one('.bar-t small'); return el ? ST.norm(el.textContent) : ''; }
  function begin(t, places) {
    K.save(t, ['weather/last', 'weather/places'], ['location', 'units', 'clock24h', 'textScale']);
    K.set(t, { location: LISBON, units: 'metric', clock24h: true });
    // a few steps from the last test's: the kernel keeps a forecast for half an
    // hour, and one of before the full hour has other figures for this one
    // (a run over 21:00, 25 Dec 2026)
    t.step('a forecast of this hour', function (done) { KOS.settings.set({ location: U.extend(U.clone(LISBON), { lat: Math.round(LISBON.lat * 1000 + Date.now() / 1000 % 400) / 1000 }) }, function (e) { done(e ? e.message : null); }); });
    return K.put(t, 'weather', 'places', places || []);
  }
  // at the text size that shows all of it: twelve hours, the week's bars (a
  // larger one shows every second hour)
  function whole(t) { return K.set(t, { textScale: 1 }); }
  // Mono's letters are wide: every other hour, so it doesn't run together
  function step() { return KOS.settings.get('font') === 'mono' ? 2 : 1; }
  function cells(sel) {
    var out = [];
    U.each(K.all(sel), function (el) { out.push(ST.norm(el.textContent)); });
    return out;
  }
  function chooseCity(t, q, name, sub) {
    t.type(FIELD, q, { enter: true });
    return K.pick(t, name + (sub ? ' (' + sub + ')' : ''), function () { return placeRow(name, sub); });
  }

  // Weather's “10°” stood 13 px in from the “Clear” under it: a 1 of that size
  // has white of its own before it (seen on the Kindle, 25 Dec 2026)
  T('A big number begins where the words under it begin, by its ink: Weather, the Wall and Receive', function (t) {
    begin(t);
    K.save(t, [], ['font', 'bigTargets']);
    // where the first sign of an element's text really draws, on the page
    function inkLeft(el) {
      var n = el, r = document.createRange(), cs, k;
      while (n && n.nodeType !== 3) n = n.firstChild;
      r.setStart(n, 0); r.setEnd(n, 1);
      cs = window.getComputedStyle(el);
      k = ST.signInk(cs, n.nodeValue.charAt(0));
      return k ? r.getBoundingClientRect().left + k.left * parseFloat(cs.fontSize) : NaN;
    }
    // A turn for each number: a sign's ink takes the Kindle a second the first time, all seven
    // in one turn took it twelve, and its browser ends a script after ten (the night's run of
    // 28 Dec 2026). Each turn puts the page's own number back before it ends.
    function same(what, big, words) {
      var out = [];
      U.each(['', '1°', '7:41', '-4°', '0', '38', '580 350'], function (s, i) {
        t['do'](what + ': ' + (s || 'as it is'), function () {
          var b = ST.layer().querySelector(big), w = ST.layer().querySelectorAll(words), said = b.innerHTML, o;
          w = w[w.length - 1];
          if (!i) out = [];
          if (window.getComputedStyle(b).textAlign === 'center') return;
          if (s) { b.textContent = s; KOS.ui.leftInk(b, w); }
          o = inkLeft(b) - inkLeft(w);
          if (Math.abs(o) > 1.5) out.push((s || 'as it is') + ': ' + o.toFixed(1));
          if (s) { b.innerHTML = said; KOS.ui.leftInk(b, w); }
        });
      });
      t.ok(function () { return !out.length || out.join(', ') + ' px'; }, what);
    }
    U.each([['sans', 1], ['serif', 1], ['mono', 1], ['sans', 1.4], ['serif', 1.4]], function (l) {
      var look = l[0] + ', ' + l[1] * 100 + '%';
      K.set(t, { font: l[0], textScale: l[1] });
      t.launch('weather').until(function () { return !!hero(); }, 'the forecast').wait(100); same('Weather, ' + look, '.wx-temp', '.wx-cond');
      t.launch('wall').until(function () { return !!K.one('.wall-time'); }, 'the Wall').wait(100); same('the Wall, ' + look, '.wall-time', '.wall-date');
      t.launch('receive').see('On your phone').wait(100); same('Receive, ' + look, '.rc-pin', '.rc-card .small.muted');
    });
    K.restore(t);
  }, { timeout: 420000 });

  // The Kindle's browser fits a font to whole pixels at each size: in the book
  // font at 140% the week's words stood 2 px below their icons (25 Dec 2026)
  T('The week: words and figures on the middle of their row, beside the icon, by their ink', function (t) {
    begin(t);
    K.save(t, [], ['font', 'bigTargets']);
    U.each([['sans', 1, false], ['serif', 1, false], ['mono', 1, false], ['sans', 1.2, false], ['serif', 1.4, true], ['mono', 1.4, true]], function (l) {
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t.launch('weather').until(function () { return !!K.one('.wx-days .mid'); }, 'the week').wait(100).ok(function () {
        var out = [];
        U.each(ST.layer().querySelectorAll('.wx-days tr'), function (tr) {
          var ic = ST.icBox(tr.querySelector('.ic')), mid = (ic.top + ic.bottom) / 2;
          U.each(tr.querySelectorAll('.mid'), function (m) {
            var s = m.textContent, cs, p, base, k, sign = /[A-Za-z]/.test(s) ? 'H' : '8';
            if (!s) return;
            cs = window.getComputedStyle(m); p = document.createElement('i'); p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
            m.appendChild(p); base = p.getBoundingClientRect().top; m.removeChild(p);
            k = ST.signInk(cs, sign);
            var off = base + (k.top + k.low) / 2 * parseFloat(cs.fontSize) - mid;
            if (Math.abs(off) > ST.near(1)) out.push(s + ' ' + off.toFixed(1));
          });
        });
        return !out.length || out.slice(0, 6).join(', ') + ' px';
      }, l[0] + ', ' + l[1] * 100 + '%');
    });
    K.restore(t);
  }, { timeout: 240000 });

  // The Kindle's whole run of 28 Dec 2026: the words of the two rainy days 1.9 px off their
  // picture's middle, and “day 3 should show rain”. Its browser gives an svg's drawing where it
  // is asked for the svg's box (the runner knows: ST.icBox); the week's pictures were put on
  // their row's middle by that box, so the rain cloud, whose drawing is not on the middle of its
  // square, was moved. Here a browser that answers so is made up where the real one doesn't.
  T('The week’s pictures stand on their row’s middle by their square, also in a browser that gives an svg’s drawing for its box', function (t) {
    var own = null, real = null, P = window.SVGSVGElement && window.SVGSVGElement.prototype;
    begin(t);
    whole(t);
    t['do']('a browser that gives the drawing, as the Kindle’s does', function () {
      if (KOS.ui.boxOf) KOS.ui.boxOf.lies = null;
      if (ST.near(0) > 0) { real = ST.icBox; return; } // (the Kindle itself: nothing to make up)
      own = Element.prototype.getBoundingClientRect;
      real = function (svg) { return own.call(svg); };
      P.getBoundingClientRect = function () {
        var r = own.call(this), b, k;
        try { b = this.getBBox(); } catch (e) { return r; }
        if (!r.width || !b || !b.width) return r;
        k = r.width / 24;
        return { left: r.left + b.x * k, top: r.top + b.y * k, width: b.width * k, height: b.height * k, right: r.left + (b.x + b.width) * k, bottom: r.top + (b.y + b.height) * k };
      };
    });
    t.launch('weather').until(function () { return K.all('.wx-days .wx-i').length === 7; }, 'the week').wait(150)
      .ok(function () {
        var bad = [], offs = [], lo, hi;
        U.each(K.all('.wx-days .wx-i'), function (td, n) {
          var svg = td.querySelector('svg'), r = td.getBoundingClientRect(), i = real(svg), off = (i.top + i.bottom - (r.top + r.bottom - 1)) / 2;
          offs.push(off);
          if (Math.abs(off) > ST.near(0.75)) bad.push('day ' + n + ' ' + off.toFixed(2) + ' px off its row’s middle');
        });
        // (and none moved apart from the others: the rain cloud and the storm stood a pixel higher)
        lo = Math.min.apply(null, offs); hi = Math.max.apply(null, offs);
        if (hi - lo > ST.near(0.6)) bad.push('the days’ pictures stand ' + (hi - lo).toFixed(2) + ' px apart: ' + offs.map(function (o) { return o.toFixed(2); }).join(', '));
        return !bad.length || bad.join('; ');
      }, 'each day’s picture, the rain cloud’s too')
      .ok(function () {
        var w = ['cloud-sun', 'cloud', 'fog', 'rain', 'snow', 'rain', 'storm'], ics = K.all('.wx-days .wx-i'), i;
        for (i = 0; i < 7; i++) if (!K.iconIs(ics[i], w[i])) return 'day ' + i + ' should show ' + w[i];
        return true;
      }, 'and each is still its day’s picture');
    K.restore(t);
  }, { after: function () {
    var P = window.SVGSVGElement && window.SVGSVGElement.prototype;
    if (P && P.hasOwnProperty('getBoundingClientRect')) delete P.getBoundingClientRect;
    if (KOS.ui.boxOf) KOS.ui.boxOf.lies = null;
  } });

  T('No home city: Weather asks for one; searches that find nothing or fail', function (t) {
    begin(t);
    K.set(t, { location: NOLOC });
    K.put(t, 'weather', 'last', null);
    t.launch('weather')
      .see('Where are you?')
      .ok(function () { return title() === 'Weather' && (subtitle() === 'Choose your city' || subtitle() === '' && KOS.settings.get('textScale') > 1) || title() + ' ' + subtitle(); }, 'the title asks to choose')
      .type(FIELD, 'L').tap('Search')
      .toast('Type at least 2 letters')
      .type(FIELD, 'Nowhere', { enter: true })
      .see('No places found').see('Try another spelling or a nearby larger town.');
    K.fake(t, '/api/geocode', 'No connection (self-test)');
    t.type(FIELD, 'Lisbon').tap('Search')
      .see('Couldn’t search').see('No connection (self-test)');
    K.unfake(t);
    t.type(FIELD, 'Lisbon').tap('Search')
      .until(function () { return !!placeRow('Lisbon', 'Lisbon, Portugal') && !!placeRow('Lisbon', 'Lisbon, Maine, United States'); }, 'both Lisbons')
      .ok(function () { return !ST.layer().querySelector('.empty'); }, 'the earlier message is gone');
    K.pick(t, 'Lisbon, Portugal', function () { return placeRow('Lisbon', 'Lisbon, Portugal'); });
    t.toast('Home set to Lisbon')
      .setting('location', function (v) { return v.name === 'Lisbon' && Math.abs(v.lat - 38.7167) < 0.001 && Math.abs(v.lon + 9.1333) < 0.001; })
      .until(function () { return hero() === '16°'; }, 'the forecast for Lisbon')
      .kv('weather', 'last', function (v) { return !!v && v.place === 'Lisbon' && v.temp === 16.4; });
    K.restore(t);
  });

  T('The forecast: now, details, the next 12 hours, the week, sunrise and sunset', function (t) {
    var f = null;
    begin(t);
    whole(t);
    // (a few seconds before the hour the page would begin one hour later)
    t.until(function () { return new Date().getMinutes() !== 59 || new Date().getSeconds() < 45; }, 'not on the stroke of the hour', 20000);
    var got = 0;
    t.step('the forecast from the kernel', function (done) { KOS.get('/api/weather', function (e, v) { f = KOS.forecast.at(v); got = v && v.updated; done(e ? e.message : null); }); });
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the temperature now')
      // (a forecast fetched before midnight and read after it says its day too:
      // the whole run of 27 Dec 2026 came by here at 00:05 and failed on that)
      .ok(function () {
        var d = KOS.time.of(got * 1000), other = !!got && U.ymd(d) !== U.ymd(KOS.time.now()), sub = subtitle();
        if (title() !== 'Lisbon') return 'the title is “' + title() + '”';
        if (!other) return /^Updated \d\d:\d\d$/.test(sub) || 'it says “' + sub + '”';
        return /^Updated \S.* \d\d:\d\d$/.test(sub) && sub.indexOf(ST.norm(KOS.time.dateShort(d))) === 8 || 'a forecast of another day says “' + sub + '”';
      }, 'the place, and when it was updated')
      .ok(function () { return K.text('.wx-cond') === 'Partly cloudy'; }, 'the conditions')
      .ok(function () { return ST.textIn().indexOf('High 18° · Low 8°') >= 0; }, 'today’s high and low')
      .ok(function () { return K.iconIs(K.one('.wx-ic'), 'cloud-sun'); }, 'the conditions’ icon')
      .ok(function () { return cells('.wx-stat').join('|') === 'Feels like15°|Wind12 km/h|Humidity72%'; }, 'feels like, wind and humidity')
      .see(/Next 12 hours/i)
      .ok(function () {
        var times = cells('.wx-hours tr.wx-time td'), temps = cells('.wx-hours .wx-t'), rain = cells('.wx-hours tr:last-child td');
        var by = step();
        if (times.length !== 12 / by) throw new Error(times.length + ' hours');
        if (times[0] !== 'Now') throw new Error('the first hour is ' + times[0]);
        for (var i = 1; i < 12 / by; i++) if (times[i] !== U.pad(parseInt(f.hourly[i * by].time.slice(11, 13), 10)) + 'h') throw new Error('hour ' + i + ' is ' + times[i]);
        // (“Now” is what was measured, as large above it; the hour's own is 14°)
        if (temps.join(' ') !== '16° 15° 16° 17° 18° 19° 14° 15° 16° 17° 18° 19°'.split(' ').filter(function (x, i) { return i % by === 0; }).join(' ')) throw new Error('temperatures ' + temps.join(' '));
        if (rain[0] !== '0' || rain[1] !== String(7 * by) || rain[12 / by - 1] !== String(7 * (12 - by)) || !/Rain, %/i.test(ST.textIn())) throw new Error('rain ' + rain.join(' '));
        return true;
      }, 'twelve hours: time, temperature, rain')
      .ok(function () {
        var ics = K.all('.wx-hours tr')[1].querySelectorAll('td');
        var want = ['sun', 'cloud-sun', 'cloud', 'rain', 'snow', 'storm'];
        for (var i = 0, n = 0; i < 12; i += step(), n++) {
          // dark before 07:12 and from 17:48 (the made-up service's sun): the moon
          var hm = f.hourly[i].time.slice(11), w = KOS.sky(want[i % 6], hm < '07:12' || hm >= '17:48');
          if (!i) w = 'cloud-sun'; // now: as above it
          if (!K.iconIs(ics[n], w)) throw new Error('the hour ' + hm + ' should show ' + w);
        }
        return KOS.sky('sun', true) === 'moon' && KOS.sky({ icon: 'cloud-sun', isDay: false }) === 'cloud-moon' && KOS.sky({ icon: 'rain', isDay: false }) === 'rain' && KOS.sky('sun', false) === 'sun';
      }, 'each hour’s icon from its weather code, the moon at night')
      .see(/7-day forecast/i)
      .ok(function () {
        var days = cells('.wx-days .wx-d'), D = KOS.time.DAYS;
        if (days[0] !== 'Today' || days[1] !== 'Tomorrow') throw new Error(days.join(', '));
        for (var i = 2; i < 7; i++) {
          var d = U.parseYmd(f.daily[i].date);
          if (days[i] !== D[d.getDay()].slice(0, 3) + ' ' + d.getDate()) throw new Error('day ' + i + ' is ' + days[i]);
        }
        if (cells('.wx-days .wx-n').join(' ') !== '8° 9° 10° 11° 12° 13° 14°') throw new Error('lows ' + cells('.wx-days .wx-n').join(' '));
        if (cells('.wx-days .wx-x').join(' ') !== '18° 19° 20° 21° 22° 23° 24°') throw new Error('highs');
        if (cells('.wx-days .wx-r').join(' ') !== ' 12% 24% 36% 48% 60% 72%') throw new Error('rain ' + cells('.wx-days .wx-r').join(' '));
        var bars = K.all('.wx-bar i');
        if (bars.length !== 7 || bars[0].style.left !== '0%' || bars[6].style.width !== Math.min(100 - parseInt(bars[6].style.left, 10), 63) + '%') throw new Error('range bars');
        return true;
      }, 'seven days: name, rain, low, range bar, high')
      .ok(function () {
        var w = ['cloud-sun', 'cloud', 'fog', 'rain', 'snow', 'rain', 'storm'], ics = K.all('.wx-days .wx-i');
        U.each(ics, function (td, n) { // each picture on its day's middle (3 px low, 24 Dec 2026)
          var r = td.getBoundingClientRect(), i = ST.icBox(td.querySelector('svg') || td.querySelector('.ic')), off = (i.top + i.bottom - r.top - r.bottom) / 2;
          if (Math.abs(off) > 1.2) throw new Error('the picture of day ' + n + ' is ' + Math.round(off * 10) / 10 + ' px off the middle');
        });
        for (var i = 0; i < 7; i++) if (!K.iconIs(ics[i], w[i])) throw new Error('day ' + i + ' should show ' + w[i]);
        return true;
      }, 'each day’s icon')
      .ok(function () { return cells('.card.soft').join('|') === 'Sunrise' + KOS.time.clock(new Date(2000, 0, 1, 7, 12)) + '|Sunset' + KOS.time.clock(new Date(2000, 0, 1, 17, 48)); }, 'sunrise and sunset')
      .see('Forecast data: Open-Meteo');
    // 12-hour times
    K.set(t, { clock24h: false });
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the forecast')
      .ok(function () {
        var times = cells('.wx-hours tr.wx-time td');
        for (var i = 1; i < 12 / step(); i++) {
          var hh = parseInt(f.hourly[i * step()].time.slice(11, 13), 10);
          if (times[i] !== (hh % 12 || 12) + (hh < 12 ? 'a' : 'p')) throw new Error('hour ' + i + ' is ' + times[i]);
        }
        return true;
      }, 'hours as 1a … 12p')
      .ok(function () { return cells('.card.soft')[0] === 'Sunrise' + KOS.time.clock(new Date(2000, 0, 1, 7, 12)) && /AM|am/.test(cells('.card.soft')[0]); }, 'sunrise in 12-hour time');
    // Refresh: fetched again, the screen cleaned (no black flash)
    var flashes = 0, realFlash = null, c0 = 0;
    t['do']('count flashes', function () { c0 = KOS.screen.cleans || 0; realFlash = KOS.screen.flash; KOS.screen.flash = function () { flashes++; return realFlash.apply(this, arguments); }; })
      .tap('Refresh')
      .until(function () { return (KOS.screen.cleans || 0) === c0 + 1 && flashes === 0; }, 'Refresh fetched it and cleaned the screen, without a flash')
      .ok(function () { return hero() === '16°' && K.text('.small.muted.center') === ''; }, 'no “Updating…” left')
      ['do']('stop counting', function () { KOS.screen.flash = realFlash; })
      .tap('Back').until(function () { return KOS.shell.current === null; }, 'Back leaves Weather');
    K.restore(t);
  });

  // what the made-up service says of an hour, i hours from this one
  function made(i) {
    if (i < 0) return { temp: 9, feels: 7, rain: 5, wet: 0, wind: 4, gust: 9, from: 'S', hum: 90 };
    return { temp: 14 + i % 6, feels: 12 + i % 6, rain: i * 7 % 100, wet: Math.round(i % 8 * 4) / 10, wind: i * 5 % 60, gust: Math.round(i * 5 % 60 + 12.4),
      from: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i % 8], hum: 40 + i * 3 % 60 };
  }
  // the n-th line of the hours, through all the cards of the day
  function line(n) { var out = []; U.each(K.all('.wx-hours'), function (tb) { U.each(tb.querySelectorAll('tr')[n].querySelectorAll('td'), function (td) { out.push(ST.norm(td.textContent)); }); }); return out.join(' '); }
  // every figure's ink on the middle of its cell, within a pixel and a half of the screen's
  // (the first drawing left them as the letters lie: 2.5 px to the left in Mono, 25 Dec 2026)
  function onMiddle() {
    var out = [], n = 0;
    U.each(K.all('.wx-hours .mid'), function (m) {
      var cs = window.getComputedStyle(m), g = document.createRange(), td = m.parentNode.getBoundingClientRect(), t, off;
      g.selectNodeContents(m);
      t = g.getBoundingClientRect();
      off = ((t.left + t.right) / 2 - KOS.ui.inkShift(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, m.textContent) - (td.left + td.right) / 2) * KOS.ui.canvasRatio();
      n++;
      if (Math.abs(off) > 1.5) out.push(m.textContent + ' ' + off.toFixed(1));
    });
    return n > 0 && !out.length || n + ' figures, off: ' + out.slice(0, 8).join(', ');
  }
  // the week's icons, bars and arrows between their row's lines, to half a pixel
  function weekLevel() {
    var out = [], n = 0, R = KOS.ui.canvasRatio();
    U.each(ST.layer().querySelectorAll('.wx-days .ic, .wx-days .wx-bar'), function (e) {
      var td = e.parentNode.getBoundingClientRect(), r = e.getBoundingClientRect(), off = ((r.top + r.bottom) - (td.top + td.bottom - 1)) / 2 * R;
      if (!r.height) return;
      n++;
      // (half a pixel is the best a page of whole pixels can do, and a drawing's box is not a whole number:
      // three of the Kindle's 21 were 0.53 off with the mend of 28 Dec 2026 in place, after 1.9 without it)
      if (Math.abs(off) > 0.56) out.push(ST.norm(e.parentNode.parentNode.textContent).slice(0, 8) + ' ' + off.toFixed(2));
    });
    return n > 13 && !out.length || n + ' of them, off: ' + out.slice(0, 8).join(', ');
  }
  function on() { var b = K.one('.seg .on'); return b ? ST.norm(b.textContent) : ''; }
  // all of a day's lines as they should be: first is its first hour's distance from now, from its first hour shown
  function dayIs(first, from) {
    var want = { Temperature: [['temp', '°'], ['feels', '°']], Rain: [['rain', ''], ['wet', '']], Wind: [['wind', ''], ['gust', ''], ['from', '']], Humidity: [['hum', '']] }[on()], at = on() === 'Temperature' || on() === 'Rain' ? 3 : 2, n, i;
    for (i = 0; i < want.length; i++) {
      var w = [];
      for (n = from; n < 24; n++) w.push(made(first + n)[want[i][0]] + want[i][1]);
      if (line(at + i) !== w.join(' ')) throw new Error(on() + ', ' + want[i][0] + ': ' + line(at + i) + ' instead of ' + w.join(' '));
    }
    return true;
  }

  T('A day by the hour: temperature, rain, wind and humidity, the day before and after, today from now on', function (t) {
    var H = 0, perCard = 12, at = 0;
    begin(t);
    t.until(function () { var n = KOS.time.now(); return n.getMinutes() < 58; }, 'not near the end of the hour', 130000)
      ['do']('this hour', function () { H = KOS.time.now().getHours(); perCard = /\b(big-text|f-mono)\b/.test(document.body.className) ? 6 : 12; });
    t.launch('weather').until(function () { return hero() === '16°' && !/Updating/.test(ST.textIn()); }, 'the forecast, and nothing on its way')
      .ok(weekLevel, 'the week’s icons, bars and arrows on the middle of their rows')
      ['do']('down to the week', function () { var s = ST.layer().querySelector('.body'); K.one('.wx-days').scrollIntoView(); at = s.scrollTop; })
      .tap('Tomorrow, by the hour')
      .until(function () { return title() === 'Tomorrow' && on() === 'Temperature'; }, 'tomorrow, its temperature')
      .ok(function () { var d = KOS.time.now(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return !subtitle() && KOS.settings.get('textScale') > 1 || subtitle() === KOS.time.dateShort(d) || subtitle(); }, 'and its date')
      .ok(function () { var h = cells('.wx-hours tr.wx-time td'); return h.length === 24 && h[0] === '00h' && h[23] === '23h' && h.indexOf('Now') < 0 && K.all('.wx-hours').length === 24 / perCard || h.join(' '); }, 'all 24 hours')
      .ok(function () { return dayIs(24 - H, 0); }, 'the temperatures, and how they feel')
      .ok(onMiddle, 'each figure on the middle of its column, at the first look already')
      .see(/Forecast from \d\d:\d\d/).see('Overcast').see('High 19° · Low 9°').see('In °C. Small: how it feels.')
      .ok(function () { // the highest hour's bar is full, the lowest one's still to be seen, none has passed
        var h = [], b = K.all('.wx-col i'); U.each(b, function (x) { h.push(parseInt(x.style.height, 10)); });
        return Math.max.apply(null, h) === 100 && Math.min.apply(null, h) === 12 && !K.all('.wx-gone').length || h.join(' ');
      }, 'their bars')
      .tap('Rain').ok(function () { return dayIs(24 - H, 0); }, 'the chance of rain, and how much')
      .ok(function () { var b = K.all('.wx-col i'), n; for (n = 0; n < 24; n++) if (b[n].style.height !== made(24 - H + n).rain + '%') return n + 'h: ' + b[n].style.height; return true; }, 'its bars')
      .ok(function () { return /Up to \d+% · [\d.]+ mm in all/.test(ST.textIn()) || ST.textIn().slice(0, 160); }, 'the most, and all of it')
      .tap('Wind').ok(function () { return dayIs(24 - H, 0); }, 'the wind, its gusts and where from')
      .ok(function () { return /Up to 5\d km\/h · gusts to \d+/.test(ST.textIn()) || ST.textIn().slice(0, 160); }, 'the strongest').see('In km/h. Small: the gusts, and where it blows from.')
      .tap('Humidity').ok(function () { return dayIs(24 - H, 0); }, 'the humidity')
      .ok(function () { return /From 4\d% to 9\d%/.test(ST.textIn()) || ST.textIn().slice(0, 160); }, 'from the least to the most')
      .tap('The day after').until(function () { return title() === KOS.time.DAYS[(KOS.time.now().getDay() + 2) % 7] && on() === 'Humidity'; }, 'the day after: the same figures')
      .ok(function () { return dayIs(48 - H, 0); }, 'of that day')
      .tap('The day after').tap('The day after').tap('The day after').tap('The day after')
      .ok(function () { return title() === KOS.time.DAYS[(KOS.time.now().getDay() + 6) % 7] && dayIs(144 - H, 0); }, 'the last of the week')
      .ok(function () { return ST.find('The day after').disabled === true && !ST.find('The day before').disabled; }, 'nothing after it');
    for (var i = 0; i < 6; i++) t.tap('The day before');
    t.until(function () { return title() === 'Today' && ST.find('The day before').disabled === true; }, 'back to today')
      .ok(function () { // the parts of the day that are over are left out
        var h = cells('.wx-hours tr.wx-time td'), from = H - H % perCard;
        return h.length === 24 - from && h[H - from] === 'Now' && K.all('.wx-gone').length === H - from && dayIs(-H, from) || h.join(' ');
      }, 'today from now on, the hours before in gray')
      .tap('Rain').ok(function () { var m = 0, n; for (n = H; n < 24; n++) m = Math.max(m, made(n - H).rain); return ST.textIn().indexOf(m ? 'Up to ' + m + '%' : 'No rain expected') >= 0 || ST.textIn().slice(0, 200); }, 'the rain still to come')
      .tap('Back').until(function () { return title() === 'Lisbon'; }, 'back on the forecast')
      .ok(function () { var s = ST.layer().querySelector('.body').scrollTop; return at > 40 && Math.abs(s - at) <= 2 || 'it is at ' + s + ', it was at ' + at; }, 'where one was reading')
      .tap(/^Wind, .*by the hour$/).until(function () { return title() === 'Today' && on() === 'Wind'; }, 'the Wind card: its hours').tap('Back')
      .tap(/^Humidity, .*by the hour$/).until(function () { return title() === 'Today' && on() === 'Humidity'; }, 'the Humidity card').tap('Back')
      .tap(/^Feels.*by the hour$/).until(function () { return title() === 'Today' && on() === 'Temperature'; }, 'Feels like: the temperature').tap('Back');
    K.set(t, { clock24h: false });
    t.launch('weather').until(function () { return hero() === '16°'; }, 'the forecast').tap('Tomorrow, by the hour')
      .ok(function () { var h = cells('.wx-hours tr.wx-time td'); return h[0] === '12a' && h[13] === '1p' || h.join(' '); }, 'in 12-hour time');
    K.restore(t);
  }, { timeout: 300000 });

  T('A day by the hour in every look: nothing runs together or past the side, whatever the figures', function (t) {
    begin(t);
    K.save(t, [], ['font', 'bigTargets']);
    function worst(f) { // the longest there can be: deep frost, a hurricane, rain all day
      U.each(f.hourly, function (x, i) { x.temp = -28 - i % 9; x.feels = -38; x.rain = 100; x.wet = 28.4; x.wind = 108; x.gust = 188; x.hum = 100; x.from = 225; });
      U.each(f.daily, function (d) { d.min = -36; d.max = -28; d.rain = 100; });
      return f;
    }
    function apart() {
      var out = [], page = ST.layer().querySelector('.wx-days, .wx-hours').parentNode.getBoundingClientRect(), edge = document.documentElement.clientWidth;
      U.each(ST.layer().querySelectorAll('.wx-hours tr, .wx-days tr'), function (tr) {
        var last = null;
        U.each(tr.querySelectorAll('.mid'), function (m) {
          var r = m.getBoundingClientRect();
          if (!r.width) return;
          if (last && r.left - last.right < 3) out.push(last.t + ' and ' + m.textContent + ' ' + (r.left - last.right).toFixed(1));
          last = { right: r.right, t: m.textContent };
        });
        if (tr.getBoundingClientRect().right > page.right + 1 || tr.getBoundingClientRect().right > edge) out.push('past the side: ' + ST.norm(tr.textContent));
      });
      return !out.length || out.slice(0, 5).join(', ');
    }
    U.each([['sans', 1, false], ['serif', 1, false], ['mono', 1, true], ['sans', 1.2, false], ['serif', 1.4, true], ['mono', 1.4, true], ['sans', 1.6, true]], function (l) {
      var look = l[0] + ', ' + l[1] * 100 + '%';
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t['do']('the worst weather', function () { KOS.kv('weather').put('last', null); });
      K.fake(t, '/api/weather', '', worst(came(0)));
      t.launch('weather').until(function () { return !!K.one('.wx-days .mid') && /28/.test(K.text('.wx-days .wx-x')); }, 'the forecast').wait(100)
        .ok(apart, 'the week, ' + look)
        .tap('Tomorrow, by the hour').until(function () { return title() === 'Tomorrow'; }, 'the day').ok(apart, 'temperature, ' + look);
      U.each(['Rain', 'Wind', 'Humidity'], function (k) { t.tap(k).ok(apart, k + ', ' + look); });
      K.unfake(t);
    });
    K.restore(t);
  }, { timeout: 300000 });

  T('Units: °F and mph, then back to °C and km/h', function (t) {
    begin(t);
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the forecast')
      .tap('More').see('Use °F and mph').tap('Use °F and mph')
      .toast('Imperial units')
      .setting('units', function (v) { return v === 'imperial'; })
      .until(function () { return cells('.wx-stat')[1] === 'Wind12 mph'; }, 'wind in mph')
      .kernel('fixtures-log', {}, function (r) {
        var l = r.data || [], last = null;
        for (var i = 0; i < l.length; i++) if (l[i].kind === 'forecast') last = l[i];
        return last && last.units === 'fahrenheit' ? true : 'the forecast wasn’t asked in °F: ' + JSON.stringify(last);
      })
      .kv('weather', 'last', function (v) { return v.units === 'imperial'; })
      .tap('More').see('Use °C and km/h').tap('Use °C and km/h')
      .toast('Metric units')
      .setting('units', function (v) { return v === 'metric'; })
      .until(function () { return cells('.wx-stat')[1] === 'Wind12 km/h'; }, 'wind in km/h again');
    K.restore(t);
  });

  T('Change the home city from the menu', function (t) {
    begin(t);
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the forecast')
      .tap('More').tap('Change home city')
      .see('Home city').see('Search for a city');
    chooseCity(t, 'Tokyo', 'Tokyo');
    t.until(function () { return title() === 'Tokyo' && hero() === '16°'; }, 'back on the forecast, for Tokyo')
      .setting('location', function (v) { return v.name === 'Tokyo' && Math.abs(v.lat - 35.6895) < 0.001; })
      .kv('weather', 'last', function (v) { return v.place === 'Tokyo'; })
      .kernel('fixtures-log', {}, function (r) {
        var l = r.data || [];
        for (var i = l.length - 1; i >= 0; i--) if (l[i].kind === 'forecast') return /^35\.68/.test(l[i].lat) ? true : 'last forecast asked for ' + l[i].lat;
        return 'no forecast asked';
      })
      .tap('More').tap('Change home city');
    chooseCity(t, 'Lisbon', 'Lisbon', 'Lisbon, Portugal');
    t.until(function () { return title() === 'Lisbon'; }, 'Lisbon again')
      .setting('location.name', function (v) { return v === 'Lisbon'; })
      // the search page's Back changes nothing
      .tap('More').tap('Change home city').see('Home city').tap('Back')
      .until(function () { return title() === 'Lisbon' && hero() === '16°'; }, 'Back: still Lisbon');
    K.restore(t);
  });

  // (one question at a time: the newer one was passed over, and the forecast
  // of the city before came, was shown and kept. apps/weather.js, load)
  T('A home city chosen while a forecast is still on its way: the page asks for the new city, shows and keeps its forecast, and nothing of the old one', function (t) {
    var get = null, held = null, asks = [];
    begin(t);
    t.launch('weather')
      .until(function () { return hero() === '16\u00B0'; }, 'the forecast')
      ['do']('the next forecast is kept back on its way', function () {
        get = KOS.get;
        KOS.get = function (path, cb, o) {
          if (!/^\/api\/weather(\?|$)/.test(path)) return get.apply(this, arguments);
          asks.push(path);
          if (held) return get.apply(this, arguments);
          return get.call(this, path, function (err, f) { held = function () { cb(err, f); }; }, o);
        };
      })
      .tap('Refresh')
      .until(function () { return !!held || 'not asked'; }, 'a forecast for the city of before is on its way', 8000)
      .tap('More').tap('Change home city')
      .see('Home city');
    chooseCity(t, 'Tokyo', 'Tokyo');
    t.wait(500)
      ['do']('the older forecast arrives now', function () { held(); })
      .until(function () { return title() === 'Tokyo' && hero() === '16\u00B0' || title() + ' ' + hero(); }, 'the page is Tokyo\u2019s', 9000)
      .ok(function () { return asks.length >= 2 || 'asked ' + asks.length + ' times'; }, 'the forecast was asked for again, for the new city')
      .kv('weather', 'last', function (v) { return v && v.place === 'Tokyo' || 'kept: ' + (v && v.place); })
      .setting('location.name', function (v) { return v === 'Tokyo'; })
      ['do']('as it was', function () { if (get) KOS.get = get; });
    K.restore(t);
  });

  T('Saved places: add, duplicates, open, make home, remove (and cancel); kept', function (t) {
    var zone0 = '', clock0 = 0;
    begin(t);
    t['do']('note the time zone', function () { zone0 = KOS.settings.get('timezone', 'system'); clock0 = KOS.time.offsetMs; });
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the forecast')
      .tap('Places')
      .see('No saved places')
      .ok(function () { return title() === 'Places' && !subtitle(); }, 'Places, none saved')
      .ok(function () { return K.sub(placeRow('Lisbon')) === 'Home city'; }, 'the home city first');
    K.pick(t, 'Add place (empty screen)', function () { return K.one('.empty .btn'); });
    t.see('Add a place');
    chooseCity(t, 'Kathmandu', 'Kathmandu');
    t.toast('Saved Kathmandu')
      .until(function () { return title() === 'Places' && !!placeRow('Kathmandu', 'Kathmandu, Bagmati, Nepal'); }, 'Kathmandu is saved')
      .see('1 saved').notSee('No saved places')
      .kv('weather', 'places', function (v) { return v.length === 1 && v[0].name === 'Kathmandu' && Math.abs(v[0].lat - 27.7017) < 0.001; })
      .tap('Add place');
    chooseCity(t, 'Tokyo', 'Tokyo');
    t.toast('Saved Tokyo').see('2 saved')
      .tap('Add place');
    chooseCity(t, 'Tokyo', 'Tokyo');
    t.toast('Tokyo is already saved')
      .kv('weather', 'places', function (v) { return v.length === 2; })
      // kept after closing
      .home().launch('weather').tap('Places')
      .until(function () { return !!placeRow('Kathmandu') && !!placeRow('Tokyo'); }, 'both still saved after reopening')
      // a place's forecast; it doesn't replace the home forecast
      .tap('Kathmandu')
      .until(function () { return title() === 'Kathmandu' && hero() === '16°'; }, 'Kathmandu’s forecast')
      .kernel('fixtures-log', {}, function (r) {
        var l = r.data || [];
        for (var i = l.length - 1; i >= 0; i--) if (l[i].kind === 'forecast') return /^27\.70/.test(l[i].lat) ? true : 'asked for ' + l[i].lat;
        return 'no forecast asked';
      })
      .kv('weather', 'last', function (v) { return v.place === 'Lisbon'; })
      .tap('Refresh')
      .until(function () { return title() === 'Kathmandu' && hero() === '16°'; }, 'refreshed')
      .tap('More')
      .see('Make this my home city').see('Remove from places').notSee('Save this place')
      .tap('Make this my home city')
      .toast('Kathmandu is now your home city')
      .setting('location', function (v) { return v.name === 'Kathmandu' && Math.abs(v.lon - 85.3206) < 0.001; });
    // home again, and its clock: "home" takes the time zone along when the
    // clock followed the city before (after the Welcome it does), and with
    // the city alone put back every later test ran in Kathmandu's time
    t.step('home is Lisbon again, with the clock it had', function (done) {
      KOS.settings.set({ location: LISBON, timezone: zone0 }, function (e) { KOS.shell.syncClock(); done(e ? e.message : null); });
    }).until(function () { return KOS.settings.get('timezone') === zone0 && KOS.time.offsetMs === clock0; }, 'the clock is back');
    t.tap('More').tap('Remove from places')
      .see('Remove place?').see('Kathmandu will be removed from your saved places.')
      .tap('Remove')
      .until(function () { return title() === 'Places' && !placeRow('Kathmandu'); }, 'back on Places, Kathmandu gone')
      .kv('weather', 'places', function (v) { return v.length === 1 && v[0].name === 'Tokyo'; });
    K.pick(t, 'Tokyo’s trash button', function () { var r = placeRow('Tokyo'); return r && r.querySelector('[aria-label="Remove"]'); });
    t.see('Remove place?').tap('Cancel').noOverlay()
      .ok(function () { return !!placeRow('Tokyo'); }, 'cancelled: Tokyo stays')
      .tap('Remove').tap('Remove')
      .until(function () { return !placeRow('Tokyo'); }, 'Tokyo removed')
      .see('No saved places')
      .kv('weather', 'places', function (v) { return v.length === 0; })
      // the home row goes back to the forecast
      .tap('Lisbon')
      .until(function () { return title() === 'Lisbon' && hero() === '16°'; }, 'the home forecast')
      // Places from the menu too
      .tap('More').tap('Saved places')
      .until(function () { return title() === 'Places'; }, 'Places from the menu')
      .tap('Back').until(function () { return title() === 'Lisbon'; }, 'Back to the forecast');
    K.restore(t);
  });

  T('Saved places from the kernel (another session) win over the ones cached here', function (t) {
    begin(t);
    K.putKernel(t, 'weather', 'places', [{ id: 'st-k', name: 'Tokyo', label: 'Tokyo, Japan', lat: 35.6895, lon: 139.6917 }]);
    t.launch('weather').wait(600)
      .tap('Places')
      .until(function () { return !!placeRow('Tokyo', 'Tokyo, Japan'); }, 'Tokyo, from the kernel')
      .see('1 saved').home();
    // the answer comes when the page of places is open already
    K.put(t, 'weather', 'places', []);
    K.putKernel(t, 'weather', 'places', [{ id: 'st-l', name: 'Oslo', label: 'Oslo, Norway', lat: 59.9139, lon: 10.7522 }]);
    // (a kernel that answers when the test says so. It used to answer a second and a half late:
    // on the Kindle, two hours into its whole run of 28 Dec 2026, opening the page of places took
    // longer than that, the answer was there first and “No saved places” was never on the screen)
    var held = [], answers = false;
    t.do('a kernel that keeps its answer back', function () {
      var api = KOS.api; // (the runner puts it back)
      KOS.api = function (method, path) {
        var a = arguments, self = this;
        if (answers || method !== 'GET' || path.indexOf('/api/kv/weather/places') !== 0) return api.apply(self, a);
        held.push(function () { api.apply(self, a); });
      };
    });
    t.launch('weather').tap('Places').see('No saved places')
      .do('now the kernel answers', function () { answers = true; U.each(held.splice(0, held.length), function (f) { f(); }); })
      .until(function () { return !!placeRow('Oslo', 'Oslo, Norway'); }, 'Oslo, once the kernel has answered', 6000)
      .see('1 saved');
    K.restore(t);
  });

  T('Errors: a place the service can’t answer for, offline with a saved forecast, offline without one', function (t) {
    begin(t, [{ id: 'st-null', name: 'Null Island', label: 'Null Island', lat: 0, lon: 0 }]);
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the forecast')
      .tap('Places').tap('Null Island')
      .see('Weather unavailable')
      .see('No city chosen yet: choose yours in Settings › Weather & location.')
      .tap('Try again')
      .wait(800).see('Weather unavailable')
      .tap('Back').tap('Back')
      .until(function () { return title() === 'Lisbon'; }, 'the home forecast');
    // offline: the forecast on screen stays, and says how old it is
    K.fake(t, '/api/weather', 'No connection (self-test)');
    t.tap('Refresh')
      .until(function () { return /^Not updated\. This forecast is from \d\d:\d\d$/.test(K.text('.small.muted.center') || ''); }, 'says it isn’t new, and from when it is')
      .toast('No connection (self-test)')
      .ok(function () { return hero() === '16°'; }, 'the forecast stays')
      // °F chosen now: worked out here (it stayed in °C until the service answered again: 25 Dec 2026)
      .tap('More').tap('Use °F and mph')
      .until(function () { return hero() === '62°' && /^Wind\d+ mph$/.test(cells('.wx-stat')[1]) || hero() + ' ' + cells('.wx-stat')[1]; }, '°F and mph without the service')
      .ok(function () { return /^Not updated/.test(K.text('.small.muted.center') || ''); }, 'and it still says from when it is')
      .tap('More').tap('Use °C and km/h')
      .until(function () { return hero() === '16°' && cells('.wx-stat')[1] === 'Wind12 km/h' || hero() + ' ' + cells('.wx-stat')[1]; }, 'and back');
    // opening Weather offline: the saved forecast at once
    t.launch('weather')
      .until(function () { return hero() === '16°' && /^Not updated/.test(K.text('.small.muted.center') || ''); }, 'the saved forecast, marked as not new');
    // offline with nothing saved
    K.put(t, 'weather', 'last', null);
    t.launch('weather')
      .see('Weather unavailable').see('No connection (self-test). Check Wi-Fi and try again.')
      .ok(function () { return title() === 'Lisbon'; }, 'the page still says which city it is');
    // Today and Home know that there is a city ("Set your city" stood there)
    t.launch('today').see('The forecast needs Wi-Fi').notSee('Set your city')
      .home()
      .until(function () { return /Lisbon/.test(K.text('.widgets')) && /No forecast/.test(K.text('.widgets')) && /(comes with|Needs) Wi-Fi/.test(ST.norm(K.text('.widgets'))) && !/Set city/.test(K.text('.widgets')); }, 'Home’s line says it too', 5000);
    // the kernel's own question ends the sentence ("online?." stood there)
    K.unfake(t);
    K.fake(t, '/api/weather', 'Couldn’t reach that server. Is the Kindle online?');
    t.launch('weather').see('Weather unavailable').see('Is the Kindle online?').notSee('online?.');
    K.unfake(t);
    t.tap('Try again')
      .until(function () { return hero() === '16°'; }, 'Try again: the forecast');
    // a forecast saved days ago says its date
    t['do']('a forecast from two days ago', function () {
      var f = KOS.kv('weather').peek('last');
      f.updated = Math.round((Date.now() - 2 * 86400000) / 1000);
      KOS.kv('weather').put('last', f);
    });
    K.fake(t, '/api/weather', 'No connection (self-test)');
    t.launch('weather')
      .until(function () {
        var d = new Date(Date.now() - 2 * 86400000);
        return K.text('.small.muted.center') === 'Not updated. This forecast is from ' + KOS.time.dateShort(d) + ' ' + KOS.time.clock(d);
      }, 'an old forecast says its day');
    K.unfake(t);
    K.restore(t);
  });

  // ------------------------------------------------------ an old forecast
  // (2026-12-24: without Wi-Fi yesterday's temperature, high and low stood on
  // Home, Today, the Wall, the standby clock and here as today's)

  // came(h) is a forecast that came h hours ago: a week of hours (the
  // temperature is the number of the hour, every third one rains) and seven
  // days (highs 30°, 31° …); measured then: 99° and clear
  function came(h, more) {
    var t0 = new Date(KOS.time.now().getTime() - h * 3600000), f = { place: 'Lisbon', units: 'metric', temp: 99, feels: 98, code: 0, text: 'Clear', icon: 'sun', isDay: true, wind: 97, humidity: 96,
      updated: Math.round((Date.now() - h * 3600000) / 1000), hourly: [], daily: [] };
    for (var i = 0; i < 168; i++) {
      var d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate(), t0.getHours() + i);
      f.hourly.push({ time: U.ymd(d) + 'T' + U.pad(d.getHours()) + ':00', temp: i, code: i % 3 ? 3 : 61, rain: i % 100 });
    }
    for (i = 0; i < 7; i++) {
      var day = U.ymd(new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i));
      f.daily.push({ date: day, min: i, max: 30 + i, rain: 0, code: 3, icon: 'cloud', text: 'Overcast', sunrise: day + 'T07:12', sunset: day + 'T17:48' });
    }
    return U.extend(f, more || {});
  }
  function offline(t) { return K.fake(t, '/api/weather', 'No connection (self-test)'); }
  function saved(t, h, more) { return t['do']('a forecast that came ' + h + ' hours ago', function () { KOS.kv('weather').put('last', came(h, more)); }); }
  // the day it is now, counted from the day it came
  function dayOf(h) { var n = KOS.time.now(), a = new Date(n.getTime() - h * 3600000); return Math.round((U.parseYmd(U.ymd(n)) - U.parseYmd(U.ymd(a))) / 86400000); }

  T('A forecast of the day before yesterday, without Wi-Fi: every page shows what it says about now', function (t) {
    begin(t);
    K.save(t, ['wall/config'], ['homeWidgets', 'widgets', 'standby', 'textScale']);
    whole(t);
    offline(t);
    saved(t, 50);
    var hi = (30 + dayOf(50)) + '° / ' + dayOf(50) + '°';
    t.launch('weather')
      .until(function () { var s = hero() + ' ' + K.text('.wx-cond'); return s === '50° Overcast' || s + ' ' + ST.textIn().slice(0, 90); }, 'this hour’s temperature and sky, not the 99° of then')
      .ok(function () { return ST.textIn().indexOf('High ' + (30 + dayOf(50)) + '° · Low ' + dayOf(50) + '°') >= 0; }, 'today’s high and low')
      .ok(function () { return cells('.wx-stat').length === 0; }, 'no wind, humidity or “feels like” of two days ago')
      .ok(function () { var c = cells('.wx-hours .wx-t'), h = cells('.wx-hours tr.wx-time td'); return c.length === 12 / step() && h[0] === 'Now' && c[0] === '50°' && c[c.length - 1] === (62 - step()) + '°' && h[1] === U.pad((KOS.time.now().getHours() + step()) % 24) + 'h'; }, 'the hours start now')
      .ok(function () { var d = cells('.wx-days .wx-d'); return d[0] === 'Today' && d[1] === 'Tomorrow' && d.length === 7 - dayOf(50); }, 'the days start today')
      .until(function () { return /^Not updated\. This forecast is from /.test(K.text('.small.muted.center') || ''); }, 'and it says how old it is');
    t.launch('today')
      .until(function () { return !!K.row(/^50° Overcast$/); }, 'Today: this hour')
      .ok(function () { return K.sub(K.row(/^50° Overcast$/)).indexOf(hi) >= 0; }, 'Today: today’s high and low');
    t.home()
      .until(function () { var w = ST.norm(K.text('.widgets')); return /50°/.test(w) && !/99°/.test(w); }, 'Home’s widget');
    K.put(t, 'wall', 'config', { tiles: [], weather: true, events: false, tasks: false });
    t.launch('wall')
      // (it fell here once in a whole run, 27 Dec 2026, and said nothing: now it says what the Wall showed)
      .until(function () { var w = ST.norm(K.text('.wall-wx')).replace(/\s/g, ''); return w === ('50°Overcast' + hi).replace(/\s/g, '') || 'the Wall\u2019s sky says \u201c' + w + '\u201d, kept: ' + JSON.stringify((KOS.kv('weather').peek('last') || {}).updated) + ', wall ' + JSON.stringify(KOS.kv('wall').peek('config')); }, 'the Wall')
      .home();
    K.set(t, { standby: { show: 'clock' } });
    t['do']('the standby clock', function () { KOS.standby.show(); })
      .until(function () { var b = document.querySelector('.standby'); return b && /50°/.test(b.textContent) && !/99°/.test(b.textContent); }, 'the standby clock')
      ['do']('left', function () { KOS.standby.hide(); });
    K.unfake(t);
    K.restore(t);
  });

  T('A forecast more than a week old says nothing about now: “No forecast” instead of an old one', function (t) {
    begin(t);
    offline(t);
    saved(t, 9 * 24);
    t.launch('weather').see('Weather unavailable').notSee('99°');
    t.launch('today').see('The forecast needs Wi-Fi');
    t.home().until(function () { return /No forecast/.test(K.text('.widgets')) && !/99°/.test(K.text('.widgets')); }, 'Home says so');
    K.unfake(t);
    // the Wi-Fi is back: the next look has the new one
    t.launch('weather').until(function () { return hero() === '16°'; }, 'the new forecast');
    K.restore(t);
  });

  T('The place’s own clock, the units changed offline, a forecast of an older KindleOS, and one that makes no sense', function (t) {
    var F = KOS.forecast;
    begin(t);
    t.ok(function () {
      // a place seven hours ahead: its hours are read by its clock
      var f = came(5), off = -new Date().getTimezoneOffset() * 60 + 7 * 3600 + KOS.time.offsetMs / 1000, n = KOS.time.now();
      f.offset = off;
      var g = F.at(f), there = new Date(n.getTime() + 7 * 3600000);
      if (g.temp !== 12 || g.hourly[0].time.slice(0, 13) !== U.ymd(there) + 'T' + U.pad(there.getHours())) throw new Error('its hour is ' + g.hourly[0].time + ', ' + g.temp);
      return true;
    }, 'a place in another time zone')
      .ok(function () { var g = F.at(came(0)); return g.temp === 99 && g.hourly.length === 168 && !g.old; }, 'fresh: what was measured')
      .ok(function () { var f = came(30); f.hourly = f.hourly.slice(0, 24); return F.at(f) === null; }, 'a day of hours, 30 hours old: nothing about now')
      .ok(function () { return F.at(null) === null && F.at('x') === null && F.at({}) === null && F.at({ temp: 5 }).temp === 5; }, 'nothing, a word, an empty one')
      .ok(function () { var g = F.at(came(-30)); return g && g.temp === 99; }, 'one from tomorrow (the clock was set back)');
    K.set(t, { units: 'imperial' });
    t.ok(function () { var g = F.at(came(10)); return g.units === 'imperial' && g.temp === 50 && Math.round(g.daily[0].max) === Math.round((30 + dayOf(10)) * 9 / 5 + 32) && Math.round(g.wind) === 60; }, '10° is 50° in Fahrenheit, 97 km/h is 60 mph')
      .ok(function () { var g = F.at(came(10, { units: 'imperial' })); return g.temp === 10; }, 'one that came in Fahrenheit stays');
    K.set(t, { units: 'metric' });
    t.ok(function () { return F.at(came(41, { units: 'imperial' })).temp === 5; }, '41 °F is 5 °C');
    K.restore(t);
  });

  T('A day by the hour from an older forecast, over midnight, and in the other units', function (t) {
    var F = KOS.forecast, now = null, was = '';
    begin(t);
    offline(t);
    saved(t, 5);
    t.launch('weather').until(function () { return hero() === '5°'; }, 'a forecast of five hours ago, without the new figures')
      ['do']('down', function () { K.one('.wx-days').scrollIntoView(); })
      .tap('Tomorrow, by the hour').until(function () { return title() === 'Tomorrow'; }, 'its temperatures are there')
      .ok(function () { return cells('.wx-hours .wx-t').length === 24; }, 'all of them')
      .see('In °C.').ok(function () { return new RegExp('Forecast from (yesterday |[A-Z][a-z]{2} )?.*\\d\\d:\\d\\d').test(ST.textIn()); }, 'and when it came')
      .tap('Wind').see('Not known by the hour').see('The next forecast brings it, with Wi-Fi on.')
      .tap('Try again').wait(300).see('Not known by the hour');
    // the Wi-Fi is back: Try again, and the page has them
    var full = came(0);
    U.each(full.hourly, function (x, i) { x.feels = 9; x.wind = i % 40; x.gust = 44; x.from = 90; x.hum = 70; x.wet = 0; });
    K.fake(t, '/api/weather', '', full);
    t.tap('Try again').until(function () { return title() === 'Tomorrow' && on() === 'Wind' && cells('.wx-hours .wx-t').length === 24; }, 'the wind has come, on the same page')
      .tap('Temperature');
    // left open over midnight: tomorrow is today
    offline(t);
    t['do']('past midnight', function () { real = KOS.time.offsetMs; now = KOS.time.now(); KOS.time.set(real + (24 - now.getHours()) * 3600000); })
      .until(function () { return title() === 'Today' && ST.find('The day before').disabled === true; }, 'tomorrow is today now', 75000)
      .ok(function () { return cells('.wx-hours tr.wx-time td').indexOf('Now') >= 0; }, 'and has a Now')
      // and asleep for a whole day: awake at the same hour, which by its number alone is no other
      // (this fell between 00:00 and 01:00, when "past midnight" is 24 hours on: 28 Dec 2026)
      ['do']('a whole day later, to the minute', function () { was = subtitle(); KOS.time.set(KOS.time.offsetMs + 86400000); })
      .until(function () { return title() === 'Today' && subtitle() !== was && subtitle() === KOS.time.dateShort(KOS.time.now()) || title() + ', ' + subtitle() + ' (was ' + was + ')'; }, 'a day asleep: the page is of the new today', 75000)
      ['do']('a week and more later', function () { KOS.time.set(real + 9 * 86400000); })
      .until(function () { return F.now() === null; }, 'the forecast says nothing about now')
      .tap('The day after').until(function () { return title() !== 'Today'; }, 'the page goes back rather than show nothing')
      ['do']('the clock back', function () { KOS.time.set(real); real = null; });
    K.unfake(t);
    t.ok(function () {
      // the figures by the hour in the units of Settings, also offline
      var f = came(0), d;
      U.each(f.hourly, function (x) { x.temp = 10; x.feels = 0; x.wind = 16.09344; x.gust = 32.18688; x.wet = 25.4; x.hum = 50; });
      f.units = 'metric';
      KOS.settings.set('units', 'imperial');
      d = F.day(f, f.daily[0].date).hours[0];
      KOS.settings.set('units', 'metric');
      return [d.temp, d.feels, Math.round(d.wind), Math.round(d.gust), d.wet.toFixed(2), d.hum].join() === '50,32,10,20,1.00,50' || JSON.stringify(d);
    }, '10° feels like 0°, 16 km/h, 25.4 mm: 50°, 32°, 10 mph, 1 inch')
      .ok(function () {
        // five hours old, with the figures by the hour: the cards show this hour's
        var f = came(5), g;
        U.each(f.hourly, function (x, i) { x.feels = 20 + i; x.wind = 30 + i; x.hum = 40 + i; });
        g = F.at(f);
        return !g.old && g.feels === 25 && g.wind === 35 && g.humidity === 45 || JSON.stringify([g.old, g.feels, g.wind, g.humidity]);
      }, 'how it feels, the wind and the humidity of this hour, not of the one it came')
      .ok(function () { var d = F.day(came(0), '1999-01-01'); return d.day === null && d.hours.length === 0; }, 'a day it knows nothing of');
    K.restore(t);
  }, { timeout: 240000, after: function () { if (real !== null) KOS.time.set(real); } });

  T('The hour turns while Weather, Today and Home are open: they go on by themselves', function (t) {
    begin(t);
    offline(t);
    saved(t, 50);
    t.launch('weather').until(function () { return hero() === '50°'; }, 'this hour')
      ['do']('an hour later', function () { real = KOS.time.offsetMs; KOS.time.set(real + 3600000); })
      .until(function () { return hero() === '51°' && cells('.wx-hours .wx-t')[0] === '51°'; }, 'Weather goes on to the next hour')
      .launch('today').until(function () { return !!K.row(/^51° Rain$/); }, 'Today')
      ['do']('another hour', function () { KOS.time.set(real + 2 * 3600000); })
      .until(function () { return !!K.row(/^52° /); }, 'Today goes on')
      .home().until(function () { return /52°/.test(K.text('.widgets')); }, 'Home')
      ['do']('a third hour', function () { KOS.time.set(real + 3 * 3600000); })
      .until(function () { return /53°/.test(K.text('.widgets')); }, 'Home goes on')
      ['do']('the clock back', function () { KOS.time.set(real); });
    K.unfake(t);
    K.restore(t);
  }, { after: function () { if (real !== null) KOS.time.set(real); } });
})();

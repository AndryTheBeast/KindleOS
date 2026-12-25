/* Weather (ui/js/apps/weather.js): asking for a city, the forecast (now,
 * 12 hours, 7 days, sunrise and sunset), 12/24-hour times, refresh, units,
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
  ST.alike('weather', /^(Lisbon|Tokyo|Kathmandu|Null Island)$/, 'a place row');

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
    function same(what, big, words) {
      t.ok(function () {
        var b = ST.layer().querySelector(big), w = ST.layer().querySelectorAll(words), said = b.innerHTML, out = [];
        w = w[w.length - 1];
        if (window.getComputedStyle(b).textAlign === 'center') return true;
        var here = inkLeft(b) - inkLeft(w);
        if (Math.abs(here) > 1.5) out.push('as it is: ' + here.toFixed(1));
        U.each(['1°', '7:41', '-4°', '0', '38', '580 350'], function (s) { b.textContent = s; KOS.ui.leftInk(b, w); var o = inkLeft(b) - inkLeft(w); if (Math.abs(o) > 1.5) out.push(s + ': ' + o.toFixed(1)); });
        b.innerHTML = said; KOS.ui.leftInk(b, w);
        return !out.length || out.join(', ') + ' px';
      }, what);
    }
    U.each([['sans', 1], ['serif', 1], ['mono', 1], ['sans', 1.4], ['serif', 1.4]], function (l) {
      var look = l[0] + ', ' + l[1] * 100 + '%';
      K.set(t, { font: l[0], textScale: l[1] });
      t.launch('weather').until(function () { return !!hero(); }, 'the forecast').wait(100); same('Weather, ' + look, '.wx-temp', '.wx-cond');
      t.launch('wall').until(function () { return !!K.one('.wall-time'); }, 'the Wall').wait(100); same('the Wall, ' + look, '.wall-time', '.wall-date');
      t.launch('receive').see('On your phone').wait(100); same('Receive, ' + look, '.rc-pin', '.rc-card .small.muted');
    });
    K.restore(t);
  }, { timeout: 240000 });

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
      .until(function () { return placeRow('Lisbon', 'Lisbon, Portugal') && placeRow('Lisbon', 'Lisbon, Maine, United States'); }, 'both Lisbons')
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
    t.step('the forecast from the kernel', function (done) { KOS.get('/api/weather', function (e, v) { f = v; done(e ? e.message : null); }); });
    t.launch('weather')
      .until(function () { return hero() === '16°'; }, 'the temperature now')
      .ok(function () { return title() === 'Lisbon' && /^Updated \d\d:\d\d$/.test(subtitle()); }, 'the place, and when it was updated')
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

  T('Saved places: add, duplicates, open, make home, remove (and cancel); kept', function (t) {
    begin(t);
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
      .until(function () { return title() === 'Places' && placeRow('Kathmandu', 'Kathmandu, Bagmati, Nepal'); }, 'Kathmandu is saved')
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
      .until(function () { return placeRow('Kathmandu') && placeRow('Tokyo'); }, 'both still saved after reopening')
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
    K.set(t, { location: LISBON });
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
    t.do('a slow kernel', function () {
      var api = KOS.api; // (the runner puts it back)
      KOS.api = function (method, path) {
        var a = arguments, self = this;
        if (method !== 'GET' || path.indexOf('/api/kv/weather/places') !== 0) return api.apply(self, a);
        setTimeout(function () { api.apply(self, a); }, 1500);
      };
    });
    t.launch('weather').tap('Places').see('No saved places')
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
      .until(function () { return hero() === '50°' && K.text('.wx-cond') === 'Overcast'; }, 'this hour’s temperature and sky, not the 99° of then')
      .ok(function () { return ST.textIn().indexOf('High ' + (30 + dayOf(50)) + '° · Low ' + dayOf(50) + '°') >= 0; }, 'today’s high and low')
      .ok(function () { return cells('.wx-stat').length === 0; }, 'no wind, humidity or “feels like” of two days ago')
      .ok(function () { var c = cells('.wx-hours .wx-t'), h = cells('.wx-hours tr.wx-time td'); return c.length === 12 / step() && h[0] === 'Now' && c[0] === '50°' && c[c.length - 1] === (62 - step()) + '°' && h[1] === U.pad((KOS.time.now().getHours() + step()) % 24) + 'h'; }, 'the hours start now')
      .ok(function () { var d = cells('.wx-days .wx-d'); return d[0] === 'Today' && d[1] === 'Tomorrow' && d.length === 7 - dayOf(50); }, 'the days start today')
      .until(function () { return /^Not updated\. This forecast is from /.test(K.text('.small.muted.center') || ''); }, 'and it says how old it is');
    t.launch('today')
      .until(function () { return K.row(/^50° Overcast$/); }, 'Today: this hour')
      .ok(function () { return K.sub(K.row(/^50° Overcast$/)).indexOf(hi) >= 0; }, 'Today: today’s high and low');
    t.home()
      .until(function () { var w = ST.norm(K.text('.widgets')); return /50°/.test(w) && !/99°/.test(w); }, 'Home’s widget');
    K.put(t, 'wall', 'config', { tiles: [], weather: true, events: false, tasks: false });
    t.launch('wall')
      .until(function () { return ST.norm(K.text('.wall-wx')).replace(/\s/g, '') === ('50°Overcast' + hi).replace(/\s/g, ''); }, 'the Wall')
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

  var real = null; // the zone's offset, while the test moves the clock
  T('The hour turns while Weather, Today and Home are open: they go on by themselves', function (t) {
    begin(t);
    offline(t);
    saved(t, 50);
    t.launch('weather').until(function () { return hero() === '50°'; }, 'this hour')
      ['do']('an hour later', function () { real = KOS.time.offsetMs; KOS.time.set(real + 3600000); })
      .until(function () { return hero() === '51°' && cells('.wx-hours .wx-t')[0] === '51°'; }, 'Weather goes on to the next hour')
      .launch('today').until(function () { return K.row(/^51° Rain$/); }, 'Today')
      ['do']('another hour', function () { KOS.time.set(real + 2 * 3600000); })
      .until(function () { return K.row(/^52° /); }, 'Today goes on')
      .home().until(function () { return /52°/.test(K.text('.widgets')); }, 'Home')
      ['do']('a third hour', function () { KOS.time.set(real + 3 * 3600000); })
      .until(function () { return /53°/.test(K.text('.widgets')); }, 'Home goes on')
      ['do']('the clock back', function () { KOS.time.set(real); });
    K.unfake(t);
    K.restore(t);
  }, { after: function () { if (real !== null) KOS.time.set(real); } });
})();

/* Clock (ui/js/apps/clock.js): the clock face with seconds, alarms with a
 * sunrise (kernel/alarm.go, the shell's alarm screen), the world clock
 * (search, time zones, daylight saving, move, remove), the timer (presets,
 * custom, pause, +1 min, time's up, saved while closed) and the stopwatch. */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit;
  var T = function (name, fn, o) { ST.test('Clock', name, fn, o); };
  var MIN = 60000;

  var ZONE_NAMES = ['UTC', 'London', 'Dublin', 'Lisbon', 'Reykjavik', 'Paris', 'Berlin', 'Madrid', 'Rome', 'Amsterdam', 'Brussels',
    'Zurich', 'Vienna', 'Prague', 'Warsaw', 'Stockholm', 'Oslo', 'Copenhagen', 'Budapest', 'Lagos', 'Athens', 'Helsinki', 'Kyiv',
    'Bucharest', 'Cairo', 'Johannesburg', 'Jerusalem', 'Istanbul', 'Moscow', 'Riyadh', 'Nairobi', 'Tehran', 'Dubai', 'Karachi',
    'Mumbai / Delhi', 'Kathmandu', 'Dhaka', 'Bangkok', 'Jakarta', 'Ho Chi Minh City', 'Beijing / Shanghai', 'Hong Kong', 'Singapore',
    'Kuala Lumpur', 'Taipei', 'Manila', 'Perth', 'Seoul', 'Tokyo', 'Adelaide', 'Brisbane', 'Sydney', 'Melbourne', 'Auckland',
    'Honolulu', 'Anchorage', 'Los Angeles', 'Vancouver', 'Denver', 'Phoenix', 'Chicago', 'Mexico City', 'New York', 'Toronto',
    'Bogotá', 'Lima', 'Halifax', 'Caracas', 'São Paulo', 'Buenos Aires'];
  // a row per city (world list) or per time zone (picker): one control
  ST.alike('clock', new RegExp('^(' + ZONE_NAMES.concat(['Atlantis']).join('|') + ')$'), 'a city or time zone row');
  ST.alike('clock', /^(Lisbon|Tokyo|Kathmandu|Atlantis), /, 'a place found by the search');
  // (the runner writes digits as #: “08:10” is “#:#”)
  ST.alike('clock', /^(switch )?[#\d]+:[#\d]+( [AP]M)?$/, 'an alarm (or its switch)');
  ST.alike('clock', /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, 'a day of the week');
  ST.alike('clock', /^(Off|[#\d]+ min)$/, 'a sunrise length');
  // the alarm screen's one button: Stop the sunrise while the light rises, Stop when it rings
  ST.alike('home', /^Stop( the sunrise)?$/, 'the alarm screen’s Stop');

  // what the clock should show, worked out here independently
  function localOff() { return -new Date().getTimezoneOffset() + Math.round(KOS.time.offsetMs / MIN); }
  function fmtOff(min) {
    var a = Math.abs(min);
    return 'UTC' + (min < 0 ? '\u2212' : '+') + Math.floor(a / 60) + (a % 60 ? ':' + U.pad(a % 60) : '');
  }
  function fmtDiff(min) {
    if (!min) return 'Same time';
    var a = Math.abs(min);
    return (min < 0 ? '\u2212' : '+') + Math.floor(a / 60) + ' h' + (a % 60 ? ' ' + (a % 60) + ' min' : '');
  }
  function dayLabel(off) {
    var w = new Date(Date.now() + off * MIN);
    var d = w.getUTCFullYear() + '-' + U.pad(w.getUTCMonth() + 1) + '-' + U.pad(w.getUTCDate());
    var today = U.ymd(KOS.time.now());
    return d === today ? 'Today' : d > today ? 'Tomorrow' : 'Yesterday';
  }
  function citySub(off) { return dayLabel(off) + ' · ' + fmtDiff(off - localOff()) + ' · ' + fmtOff(off); }
  function cityRow(name, sub) {
    var rows = K.all('.row');
    for (var i = 0; i < rows.length; i++) {
      var t = rows[i].querySelector('.r-title');
      if (t && ST.norm(t.textContent) === name && (!sub || K.sub(rows[i]) === sub)) return rows[i];
    }
    return null;
  }
  function checkCity(name, off) {
    return function () {
      var want = citySub(off), r = cityRow(name, want);
      if (!r) throw new Error('no row ' + name + ' “' + want + '” (rows: ' + ST.textIn().slice(0, 200) + ')');
      var shown = ST.norm(r.querySelector('.clk-wt').textContent);
      var w = new Date(Date.now() + off * MIN);
      var wall = new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), w.getUTCHours(), w.getUTCMinutes());
      var wall2 = new Date(wall.getTime() - MIN);
      if (shown !== KOS.time.clock(wall) && shown !== KOS.time.clock(wall2)) throw new Error(name + ' shows ' + shown + ', expected ' + KOS.time.clock(wall));
      return true;
    };
  }
  function seg(label) { return function () { var b = K.all('.seg button'); for (var i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === label) return b[i]; return null; }; }
  function big() { return K.text('.clk-big'); }
  function names() {
    var out = [];
    U.each(K.all('.list .row .r-title'), function (el) { out.push(ST.norm(el.textContent)); });
    return out.join('|');
  }
  function searchCity(t, q, how) {
    t.tap('Add city').tap('Search for a city').ok(function () { return /Add a city/.test(K.text('.bar-t')); }, 'its page')
      .type('City name', q, how === 'enter' ? { enter: true } : null);
    if (how !== 'enter') t.tap('Search');
    return t;
  }
  // one of the places it found, by its whole name
  function choose(t, label) {
    return K.pick(t, label, function () { var l = K.all('.city-found .row'), i; for (i = 0; i < l.length; i++) if (K.sub(l[i]) === label) return l[i]; return null; });
  }
  function city(name, off, dst, tz) { return { id: 'st-' + name.replace(/\W/g, ''), name: name, label: name, tz: tz || '', off: off, dst: dst || '' }; }
  function timerKv(check) { return function (v) { return !!v && check(v); }; }

  // ---------------------------------------------- the largest text, every font

  // On 25 Dec 2026 a long name pushed Snooze and Stop off the screen, “Stop the
  // sunrise” was wider than its button, the timer's buttons lay under the bar.
  function inPlace(sel, over) {
    var l = [].slice.call(document.querySelectorAll(sel)).filter(K.vis), bar = document.querySelector('#silk'), low = over && bar && K.vis(bar) ? bar.getBoundingClientRect().top : window.innerHeight;
    if (!l.length) return 'none of ' + sel;
    for (var i = 0; i < l.length; i++) {
      var b = l[i].getBoundingClientRect(), r = document.createRange(), w, name = ST.norm(l[i].textContent);
      r.selectNodeContents(l[i]); w = r.getBoundingClientRect();
      if (b.bottom > low - 8) return '“' + name + '” ends at ' + Math.round(b.bottom) + ', there is room to ' + Math.round(low);
      if (w.left < b.left + 4 || w.right > b.right - 4) return '“' + name + '” is wider than its button';
    }
    return true;
  }
  T('The largest text, in every font: the buttons of an alarm, of the timer and of the stopwatch are whole on the screen', function (t) {
    var A = ST.sa, LONG = 'Take the bread out of the oven and call grandmother before nine, then wake the children and pack their bags for school';
    K.save(t, ['clock/timer', 'clock/stopwatch'], ['textScale', 'bigTargets', 'font']);
    A.set(t, 'textScale', 1.4);
    A.set(t, 'bigTargets', true);
    U.each(['sans', 'serif', 'mono'], function (f) {
      function show(state, label) { return function () { KOS.shell.showAlarm(null); KOS.shell.showAlarm({ active: { state: state, label: label, at: Date.now(), level: 5, id: 'st', snooze: true } }); }; }
      A.set(t, 'font', f).do('the text as large as on the whole screen', ST.fullText).home();
      U.each([['ring', LONG], ['ring', new Array(30).join('Wake-up-')], ['ring', ''], ['light', LONG]], function (a, i) {
        t.do(f + ': alarm ' + (i + 1), show(a[0], a[1])).ok(function () { return inPlace('.alarm-screen .btn'); }, 'its buttons')
          .ok(function () { var l = document.querySelector('.alarm-screen .al-label'), s = ST.norm(l.textContent); return l.scrollWidth <= l.clientWidth + 1 && (i > 1 || /\u2026$/.test(s) || s === a[1]) || s; }, 'its name');
      });
      t.do('the alarm goes', function () { KOS.shell.showAlarm(null); });
      K.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
      t.launch('clock', { tab: 'timer' }).tap('Start timer').until(function () { return !!K.one('.clk-meter'); }, 'the timer runs')
        .ok(function () { return window.innerHeight < 1400 || inPlace('.btn-row .btn', true); }, f + ': Pause, + 1 min and Cancel over the bar')
        .tap('Cancel').launch('clock', { tab: 'stopwatch' }).tap('Start').tap('Stop').until(function () { return !!K.one('.btn-row'); }, 'the stopwatch stands')
        .ok(function () { return window.innerHeight < 1400 || inPlace('.btn-row .btn', true); }, f + ': Reset and Resume over the bar')
        .tap('Reset');
    });
    K.restore(t);
  });

  // (4 px to the right, and 13 with AM in Mono, 25 Dec 2026. 4 px apart is 2 off
  // the middle. Since the edges are measured at 400 px, 25 Dec 2026: 2 apart, 1 off)
  function off() { // what is left of the first figure's ink, less what is right of the last sign's
    var el = document.querySelector('.standby .sb-time'), small = el.querySelector('.sb-ampm'), r = document.createRange();
    function side(node, ch, left) {
      var cs = window.getComputedStyle(node), k = ST.signInk(cs, ch);
      return k ? (left ? k.left : k.wide - k.right) * parseFloat(cs.fontSize) : 0;
    }
    r.selectNodeContents(el);
    var b = r.getBoundingClientRect(), s = ST.norm(el.textContent);
    return (b.left + side(el, s.charAt(0), true)) - (window.innerWidth - b.right + side(small || el, s.charAt(s.length - 1), false));
  }

  T('The desk clock: its time stands on the middle of the screen by its ink, with AM and PM too', function (t) {
    var A = ST.sa;
    K.save(t, [], ['clock24h', 'font', 'textScale', 'standby']);
    // on the charger and switched on: else the next word from the kernel closes
    // it, in the middle of the measuring (on the Kindle, 25 Dec 2026)
    K.set(t, { standby: { on: true, after: 60 } });
    t.api('POST', '/api/sim/charging', { on: true }, function (d) { return d.charging === true || JSON.stringify(d); })
      .until(function () { return !!(KOS.shell.status && KOS.shell.status.charging); }, 'the status says charging', 5000);
    U.each(['sans', 'serif', 'mono'], function (f) {
      A.set(t, 'font', f);
      U.each([1, 1.4], function (big) {
        A.set(t, 'textScale', big);
        U.each([true, false], function (h24) {
          A.set(t, 'clock24h', h24);
          t.do('the desk clock', function () { KOS.standby.show(); }).until(function () { var e = document.querySelector('.standby .sb-time'); return e && e.offsetWidth > 0; }, 'it is there').wait(60)
            .ok(function () { var o = off(), e = document.querySelector('.standby .sb-time'); return Math.abs(o) <= ST.near(2) && e.scrollWidth <= e.clientWidth + 1 || f + ' ' + big + (h24 ? '' : ', 12 hours') + ': ' + o.toFixed(1) + ' px apart, ' + e.scrollWidth + ' in ' + e.clientWidth; }, 'as much white on both sides')
            .do('left', function () { KOS.standby.hide(); }).wait(60);
        });
      });
    });
    t.api('POST', '/api/sim/charging', { on: false }, function (d) { return d.charging === false || JSON.stringify(d); });
    K.restore(t);
  });

  // (that test sees the minute it happens to run in: 00:03 and 00:11 stood 3 px out on the Kindle, 29 Dec 2026)
  T('The desk clock’s time stands in the middle in every minute: each last figure from 0 to 9, at the largest text', function (t) {
    var A = ST.sa, was = 0, bad = [];
    K.save(t, [], ['clock24h', 'font', 'textScale', 'standby']);
    K.set(t, { standby: { on: true, after: 60 }, clock24h: true });
    A.set(t, 'textScale', 1.4);
    t.api('POST', '/api/sim/charging', { on: true }, function (d) { return d.charging === true || JSON.stringify(d); })
      .until(function () { return !!(KOS.shell.status && KOS.shell.status.charging); }, 'the status says charging', 5000)
      .do('the time as it is', function () { was = KOS.time.offsetMs; });
    U.each([[0, 11], [4, 2], [7, 13], [10, 4], [11, 45], [13, 6], [17, 57], [20, 8], [21, 39], [23, 50]], function (m) {
      t.do(m.join(':'), function () {
        var d = KOS.time.now();
        d.setHours(m[0], m[1], 20, 0);
        KOS.time.set(KOS.time.offsetMs + d.getTime() - KOS.time.now().getTime());
        KOS.standby.show();
      }).until(function () { var e = document.querySelector('.standby .sb-time'); return !!e && e.offsetWidth > 0; }, 'it is there').wait(60)
        .do('measured and put away', function () {
          var o = off();
          if (Math.abs(o) > ST.near(2)) bad.push(ST.norm(document.querySelector('.standby .sb-time').textContent) + ' ' + o.toFixed(1));
          KOS.standby.hide();
        }).wait(60);
    });
    t.do('the time as it was', function () { KOS.time.set(was); })
      .ok(function () { return !bad.length || 'more white on one side: ' + bad.join(', ') + ' px'; }, 'as much white on both sides, in all ten')
      .api('POST', '/api/sim/charging', { on: false }, function (d) { return d.charging === false || JSON.stringify(d); });
    K.restore(t);
  }, { timeout: 120000 });

  // (256 px high, and 240 a minute later: on the Kindle, 25 Dec 2026)
  T('The desk clock keeps its size from minute to minute, also from 9:59 to 10:00 on a 12-hour clock', function (t) {
    var A = ST.sa, sizes = [], was = 0;
    K.save(t, [], ['clock24h', 'font', 'textScale', 'standby']);
    K.set(t, { standby: { on: true, after: 60 } });
    t.api('POST', '/api/sim/charging', { on: true }, function (d) { return d.charging === true || JSON.stringify(d); })
      .until(function () { return !!(KOS.shell.status && KOS.shell.status.charging); }, 'the status says charging', 5000)
      .do('the time as it is', function () { was = KOS.time.offsetMs; });
    function at(hh, mm) {
      t.do(hh + ':' + mm, function () {
        var d = KOS.time.now();
        d.setHours(hh, mm, 30, 0);
        KOS.time.set(KOS.time.offsetMs + d.getTime() - KOS.time.now().getTime());
      }).wait(150).do('its size', function () { var e = document.querySelector('.standby .sb-time'); sizes.push(ST.norm(e.textContent) + ' ' + window.getComputedStyle(e).fontSize); });
    }
    U.each([['sans', 1.4], ['mono', 1.4], ['serif', 1]], function (l) {
      A.set(t, 'font', l[0]); A.set(t, 'textScale', l[1]);
      U.each([true, false], function (h24) {
        A.set(t, 'clock24h', h24);
        t.do('the desk clock', function () { sizes = []; KOS.standby.show(); }).until(function () { var e = document.querySelector('.standby .sb-time'); return e && e.offsetWidth > 0; }, 'it is there').wait(60);
        U.each([[9, 58], [9, 59], [10, 0], [10, 1], [11, 11], [22, 48]], function (x) { at(x[0], x[1]); });
        t.ok(function () {
          var px = sizes.map(function (s) { return s.split(' ').pop(); }), e = document.querySelector('.standby .sb-time');
          return px.length === 6 && px.every(function (p) { return p === px[0]; }) && e.scrollWidth <= e.clientWidth + 1 || sizes.join(', ');
        }, l[0] + ' ' + l[1] * 100 + ' %' + (h24 ? '' : ', 12 hours') + ': one size, and whole')
          .do('left, and the time put back', function () { KOS.standby.hide(); KOS.time.set(was); }).wait(60);
      });
    });
    t.api('POST', '/api/sim/charging', { on: false }, function (d) { return d.charging === false || JSON.stringify(d); });
    K.restore(t);
  });

  // ------------------------------------------------------------ clock face

  T('The clock face: time, date, week, day of the year, offset; seconds on and off, saved', function (t) {
    K.save(t, ['clock/seconds'], ['clock24h']);
    K.put(t, 'clock', 'seconds', false);
    t.launch('clock')
      .ok(function () { return U.hasClass(seg('Clock')(), 'on'); }, 'the Clock tab is first')
      .ok(function () {
        var n = KOS.time.now(), s = big();
        return s === KOS.time.clock(n) || s === KOS.time.clock(new Date(n.getTime() - MIN));
      }, 'the time, without seconds')
      .ok(function () {
        var e = K.one('.clk-date'), r = document.createRange(), page = e.parentNode.getBoundingClientRect(), k = e.style.textIndent, b, was;
        r.selectNodeContents(e); b = r.getBoundingClientRect(); was = (b.left - page.left) - (page.right - b.right);
        e.style.textIndent = ''; b = r.getBoundingClientRect(); e.style.textIndent = k; // half of the indent is what the line moves
        return /^-?\d+px$/.test(k) && Math.abs(was - (b.left - page.left) + (page.right - b.right) - parseFloat(k)) <= 1 && Math.abs(parseFloat(k)) < 8 || 'indent ' + k + ', ' + was;
      }, 'the date stands on the middle by its ink')
      .ok(function () { var n = KOS.time.now(); return K.text('.clk-date') === ST.dateLong(n) && K.text('.clk-extra').indexOf(n.getFullYear() + ' · Week ') === 0 || K.text('.clk-date') + ' / ' + K.text('.clk-extra'); }, 'the date; the year on the line under it')
      .ok(function () {
        var n = KOS.time.now(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate();
        var doy = Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
        var dt = new Date(Date.UTC(y, m, d)), wd = dt.getUTCDay() || 7;
        dt.setUTCDate(dt.getUTCDate() + 4 - wd);
        var wk = Math.ceil(((dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
        var want = y + ' · Week ' + wk + ' · Day ' + doy + ' · ' + fmtOff(localOff());
        if (K.text('.clk-extra') !== want) throw new Error('“' + K.text('.clk-extra') + '”, expected “' + want + '”');
        return true;
      }, 'the ISO week, the day of the year and the UTC offset')
      .ok(function () { return K.one('.clk-big')._size === '8rem'; }, 'a short time is drawn big')
      .tap('switch Show seconds')
      .kv('clock', 'seconds', function (v) { return v === true; });
    var first = '';
    t.until(function () { return /^\d{1,2}:\d\d:\d\d$/.test(big()); }, 'seconds are shown')
      ['do']('read', function () { first = big(); })
      .until(function () { return big() !== first; }, 'and tick', 2500)
      .ok(function () { return K.one('.clk-big')._size === '4.5rem'; }, 'a longer time is drawn smaller')
      .home().launch('clock')
      .ok(function () { return U.hasClass(K.one('.switch'), 'on') && /:\d\d:\d\d$/.test(big()); }, 'seconds are still on when Clock opens again');
    K.set(t, { clock24h: false });
    t.launch('clock')
      .ok(function () { return /(AM|PM|am|pm)/.test(big()) && K.one('.clk-big')._size === '3rem'; }, '12-hour with seconds: the longest, drawn smallest')
      .tap('switch Show seconds')
      .kv('clock', 'seconds', function (v) { return v === false; })
      .until(function () { return !/:\d\d:\d\d/.test(big()); }, 'seconds are gone');
    K.restore(t);
  });

  T('The clock face at 140% text: the big digits stay inside the page', function (t) {
    K.save(t, ['clock/seconds'], ['textScale', 'clock24h']);
    K.put(t, 'clock', 'seconds', false);
    K.set(t, { textScale: 1.4, clock24h: true });
    t.do('the text as large as on the whole screen', ST.fullText);
    function fits() { var el = K.one('.clk-big'), r = el.getBoundingClientRect(); return el.scrollWidth <= el.clientWidth && r.left >= 0 && r.right <= window.innerWidth; }
    t.launch('clock')
      .until(fits, 'the time is no wider than the page', 2500)
      .tap('switch Show seconds')
      .until(function () { return /:\d\d:\d\d$/.test(big()); }, 'seconds are shown')
      .until(fits, 'nor with its seconds', 2500);
    K.restore(t);
  });

  // ------------------------------------------------------------ world clock

  T('World clock: empty, add by search (one place, several, none, blank, cancelled), duplicates', function (t) {
    K.save(t, ['clock/cities'], []);
    K.put(t, 'clock', 'cities', []);
    t.launch('clock')
      .tap('World')
      .ok(function () { return U.hasClass(seg('World')(), 'on'); }, 'the World tab')
      .see('No cities yet').notSee('0 cities')
      .launch('clock', { tab: 'world' })
      .ok(function () { return U.hasClass(seg('World')(), 'on'); }, 'opened on the World tab')
      .see('No cities yet');
    // the empty screen's own button
    K.pick(t, 'Add city (empty screen)', function () { return K.one('.empty .btn'); });
    t.see('Search for a city').see('Choose a time zone')
      .tap('Search for a city')
      .type('City name', 'Tokyo').tap('Search');
    choose(t, 'Tokyo, Japan')
      .toast('Tokyo added')
      .see('1 city')
      .ok(checkCity('Tokyo', 540), 'Tokyo: its time, the day, the difference and UTC+9')
      .kv('clock', 'cities', function (v) { return v.length === 1 && v[0].tz === 'Asia/Tokyo' && v[0].off === 540 && v[0].dst === ''; });
    // several places: choose one
    searchCity(t, 'Lisbon', 'enter')
      .see('Lisbon, Portugal').see('Lisbon, Maine, United States').notSee('Searching…');
    choose(t, 'Lisbon, Maine, United States')
      .toast('Lisbon added')
      .ok(checkCity('Lisbon', -300), 'Lisbon, Maine: New York time, UTC−5 in winter')
      .see('2 cities');
    choose(searchCity(t, 'Lisbon'), 'Lisbon, Portugal').toast('Lisbon added')
      .ok(checkCity('Lisbon', 0), 'Lisbon, Portugal: UTC+0 in winter');
    choose(searchCity(t, 'Kathmandu'), 'Kathmandu, Bagmati, Nepal').toast('Kathmandu added')
      .ok(checkCity('Kathmandu', 345), 'Kathmandu: UTC+5:45 and a difference with minutes');
    // nothing found, a blank search, a cancelled one, a duplicate
    searchCity(t, 'Nowhere').see('No places found').see('Try another spelling or a nearby larger town.').tap('Back');
    searchCity(t, '   ').toast('Type at least 2 letters')
      .ok(function () { return !K.one('.city-found .row, .city-found .empty'); }, 'a blank search finds nothing');
    t.tap('Back').tap('Add city').tap('Search for a city').type('City name', 'Tokyo').tap('Back').noOverlay()
      .ok(function () { return names() === 'Tokyo|Lisbon|Lisbon|Kathmandu'; }, 'left without a search: the same cities');
    // two searches at once: only the later one's answer counts
    K.fake(t, '/api/geocode?q=Tok', null, [{ name: 'Slow Tokyo', label: 'Slow Tokyo', lat: 1, lon: 1, timezone: 'Asia/Tokyo' }], 900);
    searchCity(t, 'Tok').type('City name', 'Lisbon').tap('Search').see('Lisbon, Portugal').wait(1200)
      .ok(function () { return !/Slow/.test(K.text('.city-found')) && /Lisbon, Portugal/.test(ST.norm(K.text('.city-found'))); }, 'the first answer, late, changes nothing')
      .tap('Back');
    K.unfake(t);
    choose(searchCity(t, 'Tokyo'), 'Tokyo, Japan').toast('Tokyo is already in your list')
      .kv('clock', 'cities', function (v) { return v.length === 4; })
      // the menu closes with a tap outside it
      .tap('Add city').see('Choose a time zone').tap('$.scrim').noOverlay();
    // the list is kept
    t.home().launch('clock', { tab: 'world' })
      .ok(function () { return names() === 'Tokyo|Lisbon|Lisbon|Kathmandu'; }, 'the same cities in the same order after reopening');
    K.restore(t);
  });

  T('World clock: a place outside the built-in time zones, and a failed search', function (t) {
    K.save(t, ['clock/cities'], []);
    K.put(t, 'clock', 'cities', []);
    K.fake(t, '/api/geocode', null, [{ name: 'Atlantis', label: 'Atlantis, Atlantic Ocean', lat: 10, lon: 46, timezone: 'Atlantic/Atlantis' }]);
    t.launch('clock', { tab: 'world' });
    choose(searchCity(t, 'Atlantis'), 'Atlantis, Atlantic Ocean')
      .toast('Atlantis added')
      .toast('Time zone not in the built-in list: time is estimated', 6000)
      .ok(checkCity('Atlantis', 180), 'estimated from the longitude: 46° is UTC+3')
      .kv('clock', 'cities', function (v) { return v[0].off === 180 && v[0].tz === 'Atlantic/Atlantis'; });
    K.unfake(t);
    K.fake(t, '/api/geocode', 'No connection (self-test)');
    searchCity(t, 'Tokyo').see('Couldn’t search').see('No connection (self-test)');
    K.unfake(t);
    t.tap('Try again').see('Tokyo, Japan');
    K.restore(t);
  });

  T('World clock: the time zone list, filtered, and a zone added from it', function (t) {
    K.save(t, ['clock/cities'], []);
    K.put(t, 'clock', 'cities', []);
    t.launch('clock', { tab: 'world' })
      .tap('Add city').tap('Choose a time zone')
      .see('Time zones')
      .ok(function () { return K.all('.row').length === ZONE_NAMES.length && ST.textIn().indexOf(ZONE_NAMES.length + ' zones') >= 0; }, 'every zone is listed, and counted')
      .ok(function () {
        var r = K.row('Sydney');
        return K.sub(r) === 'Australia/Sydney' && ST.norm(r.querySelector('.r-end').textContent) === fmtOff(660);
      }, 'Sydney: its id and today’s offset (summer time in December)')
      .type('Filter', 'buenos')
      .until(function () { return K.all('.row').length === 1 && !!K.row('Buenos Aires'); }, 'only Buenos Aires')
      .ok(function () { return K.sub(K.row('Buenos Aires')) === 'America/Argentina/Buenos Aires'; }, 'underscores shown as spaces')
      .type('Filter', 'america/new')
      .until(function () { return K.all('.row').length === 1 && !!K.row('New York'); }, 'found by its zone id')
      .type('Filter', 'zzzz')
      .see('No match')
      .type('Filter', '')
      .until(function () { return K.all('.row').length === ZONE_NAMES.length; }, 'all again')
      .type('Filter', 'REYK')
      .until(function () { return K.all('.row').length === 1; }, 'the filter ignores case')
      .tap('Reykjavik')
      .toast('Reykjavik added')
      .until(function () { return KOS.shell.current === 'clock' && U.hasClass(seg('World')(), 'on'); }, 'back on the world clock')
      .ok(checkCity('Reykjavik', 0), 'Reykjavik')
      .kv('clock', 'cities', function (v) { return v.length === 1 && v[0].tz === 'Atlantic/Reykjavik'; })
      // from the picker too: a duplicate is refused
      .tap('Add city').tap('Choose a time zone').type('Filter', 'reyk')
      .until(function () { return K.all('.row').length === 1; }, 'filtered')
      .tap('Reykjavik').toast('Reykjavik is already in your list')
      // the picker's Back
      .tap('Add city').tap('Choose a time zone').see('Time zones').tap('Back')
      .until(function () { return U.hasClass(seg('World')(), 'on') && !!cityRow('Reykjavik'); }, 'Back returns to the world clock');
    K.restore(t);
  });

  T('World clock: daylight saving, move to top, remove (and cancel)', function (t) {
    K.save(t, ['clock/cities'], []);
    // the list saved on the kernel (from another session) wins over the one cached here
    K.put(t, 'clock', 'cities', []);
    K.putKernel(t, 'clock', 'cities', [city('Tokyo', 540, '', 'Asia/Tokyo'), city('Sydney', 600, 'au', 'Australia/Sydney'),
      city('Auckland', 720, 'nz', 'Pacific/Auckland'), city('New York', -300, 'us', 'America/New_York'), city('Honolulu', -600, '', 'Pacific/Honolulu')]);
    t.launch('clock', { tab: 'world' })
      .see('5 cities')
      .ok(checkCity('Sydney', 660), 'Sydney in December: summer time, UTC+11')
      .ok(checkCity('Auckland', 780), 'Auckland in December: summer time, UTC+13')
      .ok(checkCity('New York', -300), 'New York in December: standard time, UTC−5')
      .ok(checkCity('Honolulu', -600), 'Honolulu: no daylight saving')
      .tap('Sydney').see('Move to top').tap('Move to top')
      .until(function () { return names().indexOf('Sydney|Tokyo|') === 0; }, 'Sydney moved to the top')
      .kv('clock', 'cities', function (v) { return v[0].name === 'Sydney' && v[1].name === 'Tokyo' && v.length === 5; })
      // the first one can't move up
      .tap('Sydney').see('Remove').notSee('Move to top').tap('$.scrim').noOverlay()
      .tap('Tokyo').tap('Remove').see('Remove Tokyo?').tap('Cancel').noOverlay()
      .ok(function () { return !!cityRow('Tokyo'); }, 'cancelled: Tokyo stays')
      .tap('Tokyo').tap('Remove').see('Remove Tokyo?').tap('Remove')
      .until(function () { return !cityRow('Tokyo'); }, 'Tokyo is gone')
      .see('4 cities')
      .kv('clock', 'cities', function (v) { return v.length === 4 && !v.filter(function (c) { return c.name === 'Tokyo'; }).length; });
    U.each(['Sydney', 'Auckland', 'New York'], function (n) { t.tap(n).tap('Remove').tap('Remove').until(function () { return !cityRow(n); }, n + ' removed'); });
    t.see('1 city').tap('Honolulu').tap('Remove').tap('Remove')
      .see('No cities yet')
      .kv('clock', 'cities', function (v) { return v.length === 0; });
    K.restore(t);
  });

  // ------------------------------------------------------------ timer

  T('Timer: presets, the custom stepper (saved, with limits), pause, +1 min, resume, cancel', function (t) {
    K.save(t, ['clock/timer', 'clock/custom'], []);
    K.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
    K.put(t, 'clock', 'custom', 20);
    t.launch('clock');
    K.pick(t, 'the Timer tab', seg('Timer'));
    t.see(/Quick start/i).see(/Custom/i)
      .ok(function () {
        var got = [];
        U.each(K.all('.clk-presets .btn'), function (b) { got.push(ST.norm(b.textContent)); });
        return got.join('|') === '1 min|3 min|5 min|10 min|15 min|25 min|30 min|1 h';
      }, 'seven presets')
      .ok(function () { return K.text('.st-val') === '20 min'; }, 'the custom time is 20 min')
      .tap('More').ok(function () { return K.text('.st-val') === '21 min'; }, 'More: 21 min')
      .tap('Less').tap('Less').ok(function () { return K.text('.st-val') === '19 min'; }, 'Less twice: 19 min')
      .kv('clock', 'custom', function (v) { return v === 19; })
      .tap('Start timer')
      .until(function () { return big() === '19 min'; }, 'it runs: 19 min left')
      .ok(function () {
        var end = new Date(KOS.time.now().getTime() + 19 * MIN);
        var s = K.text('.clk-date');
        return s === 'Ends at ' + KOS.time.clock(end) + ' · 19 min timer' || s === 'Ends at ' + KOS.time.clock(new Date(end.getTime() - MIN)) + ' · 19 min timer';
      }, 'when it ends, and its length')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'run' && v.total === 19 * MIN && Math.abs(v.end - Date.now() - 19 * MIN) < 5000; }))
      .tap('Pause')
      .until(function () { return K.text('.clk-date') === 'Paused · 19 min timer'; }, 'paused')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'pause' && v.remain > 18 * MIN && v.remain <= 19 * MIN; }))
      .tap('1 min')
      .until(function () { return big() === '20 min' && K.text('.clk-date') === 'Paused · 20 min timer'; }, '+1 min while paused')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'pause' && v.total === 20 * MIN && v.remain > 19 * MIN; }))
      .tap('Resume')
      .until(function () { return /^Ends at/.test(K.text('.clk-date')); }, 'running again')
      .tap('1 min')
      .until(function () { return big() === '21 min'; }, '+1 min while running')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'run' && v.total === 21 * MIN && v.end - Date.now() > 20 * MIN; }));
    // it keeps running on another tab, and with Clock closed
    K.pick(t, 'the Clock tab', seg('Clock'));
    K.pick(t, 'the Timer tab', seg('Timer'));
    t.until(function () { return big() === '21 min'; }, 'still running after changing tabs')
      .home().launch('clock', { tab: 'timer' })
      .until(function () { return big() === '21 min'; }, 'still running after closing Clock')
      .tap('Cancel')
      .see(/Quick start/i)
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'idle' && v.total === 0; }))
      // the presets
      .tap('5 min').until(function () { return big() === '5 min'; }, 'a 5 min timer')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'run' && v.total === 5 * MIN; }))
      .tap('Cancel').tap('1 h').until(function () { return big() === '1 h'; }, 'a one hour timer shows 1 h')
      .tap('Cancel').tap('1 min').until(function () { return /^(60|50) s$/.test(big()); }, 'the last minute counts in 10 s steps')
      .ok(function () { return / · 1 min timer$/.test(K.text('.clk-date')); }, 'a 1 min timer')
      .tap('Cancel').see(/Quick start/i);
    // the stepper's limits
    K.put(t, 'clock', 'custom', 2);
    t.launch('clock', { tab: 'timer' })
      .tap('Less').tap('Less').ok(function () { return K.text('.st-val') === '1 min'; }, 'never below 1 min')
      // the page saves a moment after the last tap: 239 goes in after that
      .kv('clock', 'custom', function (v) { return v === 1; });
    K.put(t, 'clock', 'custom', 239);
    t.launch('clock', { tab: 'timer' })
      .tap('More').tap('More').ok(function () { return K.text('.st-val') === '4 h'; }, 'never above 4 h')
      .kv('clock', 'custom', function (v) { return v === 240; });
    K.restore(t);
  });

  T('Timer: time’s up (restart, dismiss, on another tab), a paused timer, and one that ended while Clock was closed', function (t) {
    K.save(t, ['clock/timer'], []);
    t['do']('a 1 min timer with 2.5 s left', function () { KOS.kv('clock').put('timer', { state: 'run', total: MIN, end: Date.now() + 2500, remain: 0 }); });
    t.launch('clock', { tab: 'timer' })
      .ok(function () { return big() === '10 s'; }, 'the last seconds, in 10 s steps')
      .see('Time’s up', 8000)
      .ok(function () {
        var n = KOS.time.now(), s = K.text('.clk-done .big');
        return s === '1 min timer · ' + KOS.time.clock(n) || s === '1 min timer · ' + KOS.time.clock(new Date(n.getTime() - MIN));
      }, 'which timer, and when it ended')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'idle' && v.total === MIN; }))
      ['do']('tap outside it', function () { ST.layer().querySelector('.scrim').click(); })
      .wait(300)
      .ok(function () { return KOS.ui.hasOverlay() && !!K.one('.clk-done'); }, 'it stays until a button is tapped')
      .tap('Restart 1 min')
      .noOverlay()
      .until(function () { return /^(60|50) s$/.test(big()); }, 'restarted')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'run' && v.total === MIN; }))
      .tap('Cancel');
    t['do']('a timer with 2 s left', function () { KOS.kv('clock').put('timer', { state: 'run', total: 5 * MIN, end: Date.now() + 2000, remain: 0 }); });
    t.launch('clock', { tab: 'world' })
      .see('Time’s up', 8000)
      .see('5 min timer')
      .tap('Dismiss')
      .noOverlay()
      .ok(function () { return U.hasClass(seg('World')(), 'on'); }, 'still on the World tab')
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'idle'; }));
    // paused, as it was left
    K.put(t, 'clock', 'timer', { state: 'pause', total: 10 * MIN, end: 0, remain: 125000 });
    t.launch('clock', { tab: 'timer' })
      .until(function () { return big() === '3 min' && K.text('.clk-date') === 'Paused · 10 min timer'; }, 'the paused timer, as it was')
      .ok(function () { return K.one('.clk-meter i').style.width === '79%'; }, 'its progress bar: 79% done')
      .see('Resume').tap('Cancel');
    // ended while Clock was closed
    t['do']('a timer that ended a while ago', function () { KOS.kv('clock').put('timer', { state: 'run', total: 5 * MIN, end: Date.now() - 5000, remain: 0 }); });
    t.launch('clock', { tab: 'timer' })
      .toast('Your timer finished while Clock was closed')
      .see(/Quick start/i)
      .kv('clock', 'timer', timerKv(function (v) { return v.state === 'idle' && v.total === 0; }));
    K.restore(t);
  });

  // ------------------------------------------------------------ stopwatch

  T('Stopwatch: start, laps (fastest and slowest), stop, resume, reset; kept across tabs, goes on while away', function (t) {
    var frozen = '', under = '', where = 0;
    function pickStop() { return ST['find']('Stop'); }
    function line() { return ST.norm(K.one('.clk-date').textContent); }
    function btnTop() { return Math.round(K.one('.btn').getBoundingClientRect().top); }
    t.step('no stopwatch kept', function (done) { KOS.kv('clock').put('stopwatch', null, function () { done(); }); });
    t.launch('clock', { tab: 'stopwatch' })
      .ok(function () { where = btnTop(); return big() === '00:00' && line() === 'Goes on if you leave' || big() + ', ' + line(); }, 'at zero')
      .ok(function () { return K.all('.btn').length === 1; }, 'only Start')
      .tap('Start')
      .see('Lap').see('Stop')
      .until(function () { return big() === '00:01'; }, 'it counts seconds', 2500)
      .ok(function () { return /^Since \d+:\d\d/.test(line()) && btnTop() === where || line() + ' ' + btnTop() + '/' + where; }, 'since when; the buttons stay where they were')
      .tap('Lap').wait(2000).tap('Lap').wait(400).tap('Lap')
      .see(/Laps/i)
      .ok(function () { return K.titles().join('|') === 'Lap 3|Lap 2|Lap 1'; }, 'newest lap first')
      .ok(function () {
        // how long a tap takes varies on the Kindle, so the marks are judged by the splits shown
        var v = [], f = [], w = [], i, r, sub, m;
        for (i = 1; i <= 3; i++) {
          r = K.row('Lap ' + i); sub = K.sub(r); m = /^(\d\d):(\d\d\.\d)$/.exec(ST.norm(r.querySelector('.r-end').textContent));
          if (!m) return 'Lap ' + i + ' has no split';
          v.push(+m[1] * 60 + +m[2]);
          if (/fastest$/.test(sub)) f.push(i - 1);
          if (/slowest$/.test(sub)) w.push(i - 1);
        }
        return f.length === 1 && w.length === 1 && f[0] !== w[0] && v[f[0]] === Math.min.apply(null, v) && v[w[0]] === Math.max.apply(null, v) || v.join(' ') + ' fastest ' + f + ' slowest ' + w;
      }, 'the fastest and the slowest lap are marked')
      .ok(function () {
        var e = ST.norm(K.row('Lap 3').querySelector('.r-end').textContent);
        // a 0.4 s lap; the runner's taps take longer on the Kindle (up to ~1 s more)
        return /^00:0[01]\.\d$/.test(e) && /^Total 00:0[3-7]\.\d( · (fastest|slowest))?$/.test(K.sub(K.row('Lap 3'))) || e + ' / ' + K.sub(K.row('Lap 3'));
      }, 'each lap: its split and the total')
      .tap('Stop')
      .see('Reset').see('Resume')
      ['do']('read', function () { frozen = big(); under = line(); })
      .ok(function () { return /^00:0\d$/.test(frozen) && /^\d\.\d s$/.test(under) && btnTop() === where || frozen + ' ' + under + ' ' + btnTop() + '/' + where; }, 'stopped: the tenths on the line under it, nothing moved')
      .wait(1200).ok(function () { return big() === frozen && line() === under; }, 'it stays still');
    K.pick(t, 'the Clock tab', seg('Clock'));
    K.pick(t, 'the Stopwatch tab', seg('Stopwatch'));
    t.ok(function () { return big() === frozen && line() === under && K.titles().length === 3; }, 'the time and laps are kept across tabs')
      .tap('Resume')
      .until(function () { return big() !== frozen; }, 'running again', 2500)
      ['do']('read', function () { frozen = big(); })
      .home().wait(1500)
      .launch('clock', { tab: 'stopwatch' })
      .ok(function () { return big() > frozen && K.titles().length === 3 && !!pickStop(); }, 'it went on while the Clock was closed')
      .tap('Stop')
      .tap('Reset')
      .ok(function () { return big() === '00:00' && !K.titles().length && !/Laps/i.test(ST.textIn()); }, 'back to zero, no laps')
      .ok(function () { return K.all('.btn').length === 1 && ST.norm(K.one('.btn').textContent) === 'Start'; }, 'only Start again')
      .tap('Back')
      .until(function () { return KOS.shell.current === null; }, 'Back leaves Clock');
  });
  // ---------------------------------------------------------- alarms

  function stepperBtn(i, label) {
    return function () { var st = ST.layer().querySelectorAll('.stepper')[i]; return st && st.querySelector('[aria-label="' + label + '"]'); };
  }
  function alarmShown() { var a = document.querySelector('#overlay .alarm-screen'); return a && K.vis(a) ? a : null; }
  function hhmm(d) { return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); }
  function noAlarm(t) {
    return t.step('no alarm running or snoozed', function (done) {
      KOS.post('/api/alarm/stop', {}, function () { KOS.post('/api/alarm/stop', {}, function () { done(); }); });
    });
  }

  T('Alarm: none yet; a new alarm (time, days, sunrise, light, label), the list, the next one, the switch, delete', function (t) {
    // 08:10 with a 30-minute sunrise, unless the clock is near it now: then
    // its sunrise would really start and cover the list, so 20:10
    function near(d) { var m = d.getHours() * 60 + d.getMinutes(); return m >= 7 * 60 + 15 && m <= 8 * 60 + 20; }
    var eve = near(KOS.time.now()) || near(new Date());
    var AT = eve ? '20:10' : '08:10', LIGHT = eve ? '19:40' : '07:40';
    K.save(t, ['clock/alarms'], ['clock24h', 'weekStart']);
    K.set(t, { clock24h: true, weekStart: 1 });
    K.put(t, 'clock', 'alarms', []);
    t.launch('clock', { tab: 'alarm' })
      .see('No alarms yet')
      .see('The Kindle has no speaker, so an alarm wakes you with light')
      .tap('Alarm')
      .see('No alarms yet')
      .tap('New alarm')
      .until(function () { return /^New alarm/.test(ST.norm(ST.layer().querySelector('.bar-t').textContent)) && K.text('.clk-at') === '07:00'; }, 'the editor at 07:00')
      .ok(function () {
        var b = ST.layer().querySelectorAll('.clk-days .btn'), names = [], on = [];
        for (var i = 0; i < b.length; i++) { names.push(b[i].getAttribute('aria-label')); if (U.hasClass(b[i], 'on')) on.push(ST.norm(b[i].textContent)); }
        return names.join(',') === 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday' && on.join('') === 'MTWTF';
      }, 'the week from Monday, weekdays on')
      // no <label> around the steppers: the Kindle passes a click inside a
      // label on to its first control, so + also pressed − (simulators don't)
      .ok(function () {
        var st = ST.layer().querySelectorAll('.stepper');
        for (var i = 0; i < st.length; i++) for (var p = st[i]; p && p !== document.body; p = p.parentNode) if (p.tagName === 'LABEL') return 'stepper ' + i + ' is in a label';
        return st.length === 2 || st.length + ' steppers';
      }, 'the steppers are not inside a label');
    for (var hp = 0; hp < (eve ? 13 : 1); hp++) A_tap(t, 'hour +', stepperBtn(0, 'More'));
    A_tap(t, 'minutes +', stepperBtn(1, 'More'));
    A_tap(t, 'minutes +', stepperBtn(1, 'More'));
    t.ok(function () { return K.text('.clk-at') === AT || 'it shows ' + K.text('.clk-at'); }, AT)
      .see('Weekdays')
      .tap('Saturday')
      .see('Mon, Tue, Wed, Thu, Fri, Sat')
      .tap('Saturday')
      .see('Weekdays')
      .tap('30 min');
    t.slide('Light', 0).ok(function () { return ST.norm(ST.layer().querySelector('.sl-h b').textContent) === '4%'; }, 'never off: an alarm needs some light')
      .slide('Light', 16);
    t.tap('Try the sunrise (1 min)')
      .toast('The light rises for a minute, then goes back')
      .api('GET', '/api/alarm', null, function (d) { return d.active && d.active['try'] && d.active.level === 16 || JSON.stringify(d); })
      .api('POST', '/api/alarm/stop', {});
    t.ok(function () { return ST.norm(ST.layer().querySelector('.sl-h b').textContent) === '67%'; }, 'the light: 16 of 24, 67%')
      .type('e.g. Work', 'ST Gym')
      .tap('Save')
      .toast('Alarm set for ' + AT)
      .until(function () { var r = K.row(AT); return r && K.sub(r) === 'ST Gym · Weekdays · Sunrise 30 min'; }, 'the list: ' + AT + ', label, weekdays, sunrise')
      .kv('clock', 'alarms', function (v) { var a = v && v[0]; return a && v.length === 1 && a.time === AT && a.days.join() === '1,2,3,4,5' && a.sunrise === 30 && a.level === 16 && a.label === 'ST Gym' && a.on; })
      .until(function () { return new RegExp('^Next: (Today|Tomorrow|Monday) at ' + AT + ' · the light starts at ' + LIGHT + '$').test(ST.norm(ST.layer().querySelector('.small.muted').textContent)); }, 'the next alarm, with its sunrise')
      .tap('switch ' + AT)
      .toast('Alarm off')
      .kv('clock', 'alarms', function (v) { return v && v[0] && v[0].on === false; })
      .until(function () { return ST.norm(ST.layer().querySelector('.small.muted').textContent) === 'Every alarm is off.'; }, 'every alarm is off')
      .tap(AT)
      .until(function () { return /^Alarm/.test(ST.norm(ST.layer().querySelector('.bar-t').textContent)); }, 'the alarm opens')
      .tap('Delete alarm')
      .see('Delete alarm?')
      .see('The ' + AT + ' alarm will be deleted.')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete alarm')
      .tap({ text: 'Delete', 'in': '#overlay' })
      .toast('Alarm deleted')
      .see('No alarms yet')
      .kv('clock', 'alarms', function (v) { return v && v.length === 0; });
    K.restore(t);
  });

  T('Alarm: try the sunrise; a sunrise under way (Stop the sunrise); one that rings (the screen, Snooze; Stop cancels the snooze)', function (t) {
    var ringAt = null;
    noAlarm(t);
    K.save(t, ['clock/alarms'], ['clock24h']);
    K.set(t, { clock24h: true });
    // try: a minute of light, no alarm screen
    t.api('POST', '/api/alarm/try', { level: 10 })
      .api('GET', '/api/alarm', null, function (d) { return d.active && d.active['try'] && d.active.state === 'sunrise' || JSON.stringify(d); })
      .wait(600)
      .ok(function () { return !alarmShown(); }, 'no alarm screen for a try')
      .api('POST', '/api/alarm/stop', {})
      .api('GET', '/api/alarm', null, function (d) { return !d.active || JSON.stringify(d); });
    // a sunrise already under way: the screen says so, Stop ends it
    t.step('an alarm in 2 minutes with a 10-minute sunrise', function (done) {
      var at = new Date(Date.now() + 2 * MIN);
      KOS.kv('clock').put('alarms', [{ id: 'st-sr', time: hhmm(at), days: [0, 1, 2, 3, 4, 5, 6], on: true, sunrise: 10, level: 8, label: 'ST Sunrise' }], function (e) { done(e ? e.message : null); });
    })
      .until(function () { var a = alarmShown(); return a && ST.norm(a.querySelector('.al-label').textContent) === 'Sunrise'; }, 'the alarm screen: Sunrise', 10000)
      .ok(function () { var a = alarmShown(); return /^The light is rising for the \d\d:\d\d alarm$/.test(ST.norm(a.querySelector('.al-sub').textContent)) && U.hasClass(a.querySelector('button'), 'hidden') && !K.vis(a.querySelector('button')); }, 'when, and no Snooze yet')
      .tap({ text: 'Stop the sunrise', 'in': '#overlay' })
      .until(function () { return !alarmShown(); }, 'Stop closes it')
      .api('GET', '/api/alarm', null, function (d) { return !d.active || JSON.stringify(d); });
    // one that rings at the next minute: no sunrise, once
    t.step('a once-only alarm at the next minute, no sunrise', function (done) {
      var at = new Date(Date.now() + MIN);
      ringAt = hhmm(at);
      KOS.kv('clock').put('alarms', [{ id: 'st-ring', time: ringAt, days: [], on: true, sunrise: 0, level: 12, label: 'ST Wake' }], function (e) { done(e ? e.message : null); });
    })
      .until(function () { var a = alarmShown(); return a && ST.norm(a.querySelector('.al-label').textContent) === 'ST Wake'; }, 'it rings (up to a minute)', 75000)
      .ok(function () { var a = alarmShown(); return ST.norm(a.querySelector('.al-sub').textContent) === 'Alarm at ' + ringAt && ST.norm(a.querySelector('h1').textContent) === KOS.time.clock(); }, 'the time now, and the alarm’s')
      .kv('clock', 'alarms', function (v) { return v && v[0] && v[0].on === false; })
      .tap({ text: 'Snooze 9 min', 'in': '#overlay' })
      .toast('Snoozed for 9 minutes')
      .until(function () { return !alarmShown(); }, 'Snooze closes it')
      .api('GET', '/api/alarm', null, function (d) { return d.next && d.next.snooze && Math.abs(d.next.at - (Date.now() + 9 * MIN)) < 5000 || JSON.stringify(d); })
      .api('POST', '/api/alarm/stop', {})
      .api('GET', '/api/alarm', null, function (d) { return !d.next || JSON.stringify(d); });
    K.restore(t);
    noAlarm(t);
  }, { timeout: 200000 });

  function A_tap(t, what, el) {
    return t.step('tap ' + what, function (done) {
      var b = el();
      if (!b) return done('no ' + what);
      b.click();
      setTimeout(function () { done(); }, 120);
    });
  }
})();

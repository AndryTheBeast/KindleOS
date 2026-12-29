/*
 * Clock — a big clock, world clock, timer and stopwatch.
 *
 * Storage (kv clock/…):
 *   cities  [{ id, name, label, tz, off, dst }]  off = standard UTC offset in minutes,
 *                                                dst = '' | 'eu' | 'us' | 'au' | 'nz'
 *   timer   { state: 'idle'|'run'|'pause', total, end, remain }  (ms; survives closing the app)
 *   stopwatch { run, start, first, acc, laps: [ms, newest first] }  (goes on while the Clock is closed)
 *   seconds bool, custom (minutes for the custom timer)
 *
 * E-Ink: the clock face changes once a minute unless seconds are switched on;
 * the timer redraws once a minute, then every 10 s in its last minute; the
 * stopwatch redraws one text node per second, and only while it runs.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var SEC = 1000, MIN = 60000, HOUR = 3600000;
  var PRESETS = [1, 3, 5, 10, 15, 25, 30, 60]; // two rows of four

  // ------------------------------------------------------------ styles

  function injectCss() {
    if (document.getElementById('clk-css')) return;
    var css =
      '.clk-big { font-size: 4.5rem; font-weight: bold; line-height: 1.05; text-align: center; letter-spacing: -0.02em; text-indent: -0.02em; white-space: nowrap; margin-top: 1.6rem; }' +
      'body.big-text .clk-big { margin-top: 0.4rem; }' +
      'body.big-text .clk-run { margin-top: 0; line-height: 0.9; }' + // the timer’s and the stopwatch’s buttons whole over the bar
      'body.big-text.f-mono .clk-run + .clk-date { font-size: 1rem; }' + // on one line
      '.clk-date { font-size: 1.4rem; text-align: center; margin-top: 0.4rem; }' +
      '.clk-extra { font-size: 0.8rem; text-align: center; margin: 0.3rem 0 2rem; }' +
      '.clk-world .r-sub { white-space: normal; }' + // larger text: on two lines, not cut
      '.clk-world .r-end.wide { width: 7rem; } .clk-world.h24 .r-end.wide { width: 4.7rem; }' + // the room the time takes, the rest is for the words
      '.clk-wt { font-size: 1.4rem; font-weight: bold; color: #000; }' +
      '.clk-presets { font-size: 0; margin-right: -2%; }' +
      '.clk-presets .btn { width: 23%; margin: 0 2% 0.6rem 0; padding-left: 0; padding-right: 0; font-size: 1rem; }' +
      '.clk-presets { margin-bottom: -0.6rem; }' +
      'body.big-text .clk-presets .btn { margin-bottom: 0.4rem; font-size: 0.92rem; }' +
      'body.big-text .clk-presets { margin-bottom: -0.4rem; }' +
      '.clk-meter { margin: 1.2rem 0 1.6rem; }' +
      'body.big-text .clk-meter { margin: 0.7rem 0 0.8rem; }' +
      '.clk-done { position: absolute; left: 0; top: 0; right: 0; bottom: 0; background: #fff; text-align: center; padding: 28% 1.1rem 0; }' +
      'body.big-text .clk-done { padding-top: 14%; }' +
      '.clk-done .ic { width: 5rem; height: 5rem; }' +
      '.clk-done h1 { font-size: 3rem; margin: 1rem 0 0.4rem; }' +
      '.clk-done .btn { margin-top: 0.8rem; }' +
      // the alarm editor: seven day buttons in one row, gaps as the presets'
      '.clk-days { font-size: 0; margin-right: -2%; }' +
      '.clk-days .btn { width: 12.2857%; margin: 0 2% 0 0; padding-left: 0; padding-right: 0; font-size: 1rem; }' +
      '.clk-off .r-title { color: #767676; }' +
      'body.t-ink .clk-off .r-title { color: #aaa; }' +
      '.clk-at { font-size: 3.6rem; font-weight: bold; text-align: center; line-height: 1.05; margin: 0.6rem 0 0.9rem; }' +
      'body.t-ink .clk-done { background: #000; color: #fff; }' +
      'body.t-ink .clk-wt { color: #fff; }';
    var s = document.createElement('style');
    s.id = 'clk-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  // ------------------------------------------------------------ time zones

  // The Kindle's engine has no Intl time-zone data, so standard offsets and
  // DST rules live here: [IANA id, city, standard offset (min), DST rule].
  var ZONES = [
    ['UTC', 'UTC', 0, ''],
    ['Europe/London', 'London', 0, 'eu'], ['Europe/Dublin', 'Dublin', 0, 'eu'],
    ['Europe/Lisbon', 'Lisbon', 0, 'eu'], ['Atlantic/Reykjavik', 'Reykjavik', 0, ''],
    ['Europe/Paris', 'Paris', 60, 'eu'], ['Europe/Berlin', 'Berlin', 60, 'eu'],
    ['Europe/Madrid', 'Madrid', 60, 'eu'], ['Europe/Rome', 'Rome', 60, 'eu'],
    ['Europe/Amsterdam', 'Amsterdam', 60, 'eu'], ['Europe/Brussels', 'Brussels', 60, 'eu'],
    ['Europe/Zurich', 'Zurich', 60, 'eu'], ['Europe/Vienna', 'Vienna', 60, 'eu'],
    ['Europe/Prague', 'Prague', 60, 'eu'], ['Europe/Warsaw', 'Warsaw', 60, 'eu'],
    ['Europe/Stockholm', 'Stockholm', 60, 'eu'], ['Europe/Oslo', 'Oslo', 60, 'eu'],
    ['Europe/Copenhagen', 'Copenhagen', 60, 'eu'], ['Europe/Budapest', 'Budapest', 60, 'eu'],
    ['Africa/Lagos', 'Lagos', 60, ''],
    ['Europe/Athens', 'Athens', 120, 'eu'], ['Europe/Helsinki', 'Helsinki', 120, 'eu'],
    ['Europe/Kyiv', 'Kyiv', 120, 'eu'], ['Europe/Bucharest', 'Bucharest', 120, 'eu'],
    ['Africa/Cairo', 'Cairo', 120, ''], ['Africa/Johannesburg', 'Johannesburg', 120, ''],
    ['Asia/Jerusalem', 'Jerusalem', 120, ''],
    ['Europe/Istanbul', 'Istanbul', 180, ''], ['Europe/Moscow', 'Moscow', 180, ''],
    ['Asia/Riyadh', 'Riyadh', 180, ''], ['Africa/Nairobi', 'Nairobi', 180, ''],
    ['Asia/Tehran', 'Tehran', 210, ''], ['Asia/Dubai', 'Dubai', 240, ''],
    ['Asia/Karachi', 'Karachi', 300, ''], ['Asia/Kolkata', 'Mumbai / Delhi', 330, ''],
    ['Asia/Kathmandu', 'Kathmandu', 345, ''], ['Asia/Dhaka', 'Dhaka', 360, ''],
    ['Asia/Bangkok', 'Bangkok', 420, ''], ['Asia/Jakarta', 'Jakarta', 420, ''],
    ['Asia/Ho_Chi_Minh', 'Ho Chi Minh City', 420, ''],
    ['Asia/Shanghai', 'Beijing / Shanghai', 480, ''], ['Asia/Hong_Kong', 'Hong Kong', 480, ''],
    ['Asia/Singapore', 'Singapore', 480, ''], ['Asia/Kuala_Lumpur', 'Kuala Lumpur', 480, ''],
    ['Asia/Taipei', 'Taipei', 480, ''], ['Asia/Manila', 'Manila', 480, ''],
    ['Australia/Perth', 'Perth', 480, ''],
    ['Asia/Seoul', 'Seoul', 540, ''], ['Asia/Tokyo', 'Tokyo', 540, ''],
    ['Australia/Adelaide', 'Adelaide', 570, 'au'], ['Australia/Brisbane', 'Brisbane', 600, ''],
    ['Australia/Sydney', 'Sydney', 600, 'au'], ['Australia/Melbourne', 'Melbourne', 600, 'au'],
    ['Pacific/Auckland', 'Auckland', 720, 'nz'],
    ['Pacific/Honolulu', 'Honolulu', -600, ''], ['America/Anchorage', 'Anchorage', -540, 'us'],
    ['America/Los_Angeles', 'Los Angeles', -480, 'us'], ['America/Vancouver', 'Vancouver', -480, 'us'],
    ['America/Denver', 'Denver', -420, 'us'], ['America/Phoenix', 'Phoenix', -420, ''],
    ['America/Chicago', 'Chicago', -360, 'us'], ['America/Mexico_City', 'Mexico City', -360, ''],
    ['America/New_York', 'New York', -300, 'us'], ['America/Toronto', 'Toronto', -300, 'us'],
    ['America/Bogota', 'Bogotá', -300, ''], ['America/Lima', 'Lima', -300, ''],
    ['America/Halifax', 'Halifax', -240, 'us'], ['America/Caracas', 'Caracas', -240, ''],
    ['America/Sao_Paulo', 'São Paulo', -180, ''], ['America/Argentina/Buenos_Aires', 'Buenos Aires', -180, '']
  ];
  var ALIASES = {
    'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Saigon': 'Asia/Ho_Chi_Minh',
    'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'Etc/UTC': 'UTC', 'GMT': 'UTC',
    'Asia/Tel_Aviv': 'Asia/Jerusalem', 'Australia/ACT': 'Australia/Sydney', 'US/Eastern': 'America/New_York',
    'US/Central': 'America/Chicago', 'US/Mountain': 'America/Denver', 'US/Pacific': 'America/Los_Angeles'
  };

  function zoneById(id) {
    id = ALIASES[id] || id;
    for (var i = 0; i < ZONES.length; i++) if (ZONES[i][0] === id) return ZONES[i];
    return null;
  }

  // UTC ms of 00:00 on the last / nth Sunday of month m (0-based).
  function lastSunday(y, m) {
    var d = new Date(Date.UTC(y, m + 1, 0));
    return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay());
  }
  function nthSunday(y, m, n) {
    var first = new Date(Date.UTC(y, m, 1)).getUTCDay();
    return Date.UTC(y, m, 1 + (7 - first) % 7 + (n - 1) * 7);
  }

  // Is daylight saving in effect at UTC time t for a zone with this rule?
  function inDst(rule, std, t) {
    if (!rule) return false;
    var y = new Date(t + std * MIN).getUTCFullYear(), s, e;
    if (rule === 'eu') { // last Sun Mar 01:00 UTC → last Sun Oct 01:00 UTC
      s = lastSunday(y, 2) + HOUR; e = lastSunday(y, 9) + HOUR;
      return t >= s && t < e;
    }
    if (rule === 'us') { // 2nd Sun Mar 02:00 local → 1st Sun Nov 02:00 local
      s = nthSunday(y, 2, 2) + 2 * HOUR - std * MIN; e = nthSunday(y, 10, 1) + 2 * HOUR - (std + 60) * MIN;
      return t >= s && t < e;
    }
    if (rule === 'au') { // southern: 1st Sun Oct 02:00 → 1st Sun Apr 03:00
      s = nthSunday(y, 9, 1) + 2 * HOUR - std * MIN; e = nthSunday(y, 3, 1) + 3 * HOUR - (std + 60) * MIN;
      return t >= s || t < e;
    }
    if (rule === 'nz') { // last Sun Sep 02:00 → 1st Sun Apr 03:00
      s = lastSunday(y, 8) + 2 * HOUR - std * MIN; e = nthSunday(y, 3, 1) + 3 * HOUR - (std + 60) * MIN;
      return t >= s || t < e;
    }
    return false;
  }
  function cityOffset(c, t) { return c.off + (inDst(c.dst, c.off, t) ? 60 : 0); }

  // Shared with the World clock widget (widgets.js).
  KOS.clockUtil = {
    wall: function (c) { var t = Date.now(); return wallDate(cityOffset(c, t), t); }
  };

  // A Date whose local fields show the wall time at that offset, so the
  // KOS.time formatters (12/24 h setting) work on it unchanged.
  function wallDate(offMin, t) {
    var d = new Date(t + offMin * MIN);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
  }
  // Offset of the clock KindleOS shows (kernel time zone), in minutes.
  // The time zones to choose from (the World clock's cities, Settings › Date &
  // time). o: { title, onpick(zone), first: [rows above them], on: the id chosen now }
  KOS.zones = {
    byId: zoneById,
    page: function (ctx, o) {
      var zp = ui.page({ title: o.title || 'Time zones', subtitle: ZONES.length + ' zones' });
      var q = ui.input('', 'Filter'), box = h('div', { style: 'margin-top:0.6rem' });
      zp.body.appendChild(ui.searchField(q));
      zp.body.appendChild(box);
      function render() {
        ui.clear(box);
        var term = q.value.toLowerCase(), t = Date.now(), list = h('div', { cls: 'list bare' }), n = 0;
        if (!term) U.each(o.first || [], function (r) { list.appendChild(r); n++; });
        U.each(ZONES, function (z) {
          if (term && (z[1] + ' ' + z[0]).toLowerCase().indexOf(term) < 0) return;
          n++;
          list.appendChild(ui.row({
            title: z[1], sub: z[0].replace(/_/g, ' ') + (o.on === z[0] ? '  ·  chosen' : ''), end: fmtOffset(cityOffset({ off: z[2], dst: z[3] }, t)),
            onclick: function () { ctx.back(); o.onpick(z); }
          }));
        });
        box.appendChild(n ? list : ui.empty('globe', 'No match', 'Try another city or region.'));
        zp.refreshPager();
      }
      q.addEventListener('keyup', U.debounce(render, 350), false);
      render();
      ctx.show(zp);
    }
  };
  function localOffset() { return -new Date().getTimezoneOffset() + Math.round(KOS.time.offsetMs / MIN); }

  function fmtOffset(min) {
    var sign = min < 0 ? '−' : '+', a = Math.abs(min);
    return 'UTC' + sign + Math.floor(a / 60) + (a % 60 ? ':' + U.pad(a % 60) : '');
  }
  function fmtDiff(min) {
    if (!min) return 'Same time';
    var sign = min < 0 ? '−' : '+', a = Math.abs(min);
    return sign + Math.floor(a / 60) + ' h' + (a % 60 ? ' ' + (a % 60) + ' min' : '');
  }

  // ------------------------------------------------------------ small helpers

  function setText(el, s) { if (el.textContent !== s) ui.put(el, s); }
  // Keep the huge clock on one line whatever the format.
  function fitBig(el, s) {
    var size = s.length > 8 ? '3rem' : s.length > 5 ? '4.5rem' : '8rem';
    if (el._size !== size) {
      // the line keeps the height it first had: when the stopwatch passes an
      // hour (or the clock gains its seconds) the type gets smaller, and
      // what is under it must not move up
      if (el._size && !el.style.height && el.offsetHeight) { el.style.height = el.offsetHeight + 'px'; el.style.lineHeight = el.offsetHeight + 'px'; }
      el._size = size;
      el.style.fontSize = size;
      // drawn before it is on the page, or while a new text size is still
      // on its way: look again once things have settled
      setTimeout(function () { fitWidth(el); }, 0);
      setTimeout(function () { fitWidth(el); }, 350);
      setTimeout(function () { fitWidth(el); }, 1500);
    }
    setText(el, s);
    fitWidth(el);
  }
  // At a large text size the digits are wider than the page: bring them
  // down to its width (it only ever shrinks, so the line does not pump).
  function fitWidth(el) {
    shrink(el);
    if (el._mid) ui.midInk(el);
  }
  function shrink(el) {
    var need = el.scrollWidth, have = el.clientWidth;
    var first = !el._seen;
    if (have) el._seen = true;
    if (!have || need <= have) return;
    have *= 0.96; // a little air on both sides, not edge to edge
    var px = parseFloat(window.getComputedStyle(el, null).fontSize) || 0;
    if (!px) return;
    // (the first time there is nothing under it that could move yet)
    if (!first && !el.style.height && el.offsetHeight) { el.style.height = el.offsetHeight + 'px'; el.style.lineHeight = el.offsetHeight + 'px'; }
    el.style.fontSize = Math.floor(px * have / need) + 'px';
  }
  function isoWeek(d) {
    var t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    t.setDate(t.getDate() + 3 - (t.getDay() + 6) % 7);
    var w1 = new Date(t.getFullYear(), 0, 4);
    return 1 + Math.round(((t - w1) / 86400000 - 3 + (w1.getDay() + 6) % 7) / 7);
  }
  function dayOfYear(d) {
    return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 1)) / 86400000) + 1;
  }
  function fmtMin(m) {
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }
  // Timer: whole minutes while more than one is left, then 10 s steps.
  function fmtRemain(ms) {
    if (ms > MIN) return fmtMin(Math.ceil(ms / MIN));
    return Math.max(0, Math.ceil(ms / 10000) * 10) + ' s';
  }
  // '12.4 s', '1 min 12.4 s', '1 h 2 min 12.4 s'
  function swWords(ms) {
    var s = Math.floor(ms / 100) / 10, hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60;
    return (hh ? hh + ' h ' : '') + (hh || mm ? mm + ' min ' : '') + (Math.floor(ms % MIN / 100) / 10).toFixed(1) + ' s';
  }
  // Stopwatch: m:ss (h:mm:ss past an hour), optional tenths.
  function fmtSw(ms, tenths) {
    var s = Math.floor(ms / SEC), hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
    var out = (hh ? hh + ':' + U.pad(mm) : U.pad(mm)) + ':' + U.pad(ss);
    return tenths ? out + '.' + Math.floor(ms % SEC / 100) : out;
  }

  // ------------------------------------------------------------ app

  KOS.apps.register({
    id: 'clock', name: 'Clock', icon: 'clock', category: 'essentials',
    description: 'Alarms with a sunrise, world clock, timer and stopwatch',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var cities = db.peek('cities', []);
      var showSecs = !!db.peek('seconds', false);
      var custom = db.peek('custom', 20);
      var timer = db.peek('timer', null) || { state: 'idle', total: 0, end: 0, remain: 0 };
      // kept (kv clock/stopwatch), so it goes on while you are somewhere else
      var sw = db.peek('stopwatch', null) || { run: false, start: 0, acc: 0, laps: [], first: 0 };
      if (!(sw.laps instanceof Array)) sw.laps = [];
      function saveSw() { db.put('stopwatch', sw); }
      var tab = ctx.params.tab || 'clock';

      var stopTab = null;          // stops the visible tab's refresh timer
      var timerLoop = null;        // timer countdown (runs on every tab)
      var swLoop = null;           // stopwatch redraw (Stopwatch tab only)
      var timerView = null, swView = null; // DOM nodes while their tab is visible

      var p = ui.page({ title: 'Clock' });
      var content = h('div');
      p.body.appendChild(ui.seg([
        { value: 'clock', label: 'Clock' }, { value: 'alarm', label: 'Alarm' }, { value: 'world', label: 'World' },
        { value: 'timer', label: 'Timer' }, { value: 'stopwatch', label: 'Stopwatch' }
      ], tab, function (v) { tab = v; renderTab(); KOS.screen.changed(1); }));
      p.body.appendChild(h('div', { cls: 'sp' }));
      p.body.appendChild(content);

      function renderTab() {
        if (stopTab) { stopTab(); stopTab = null; }
        clearTimeout(swLoop);
        timerView = null; swView = null;
        ui.clear(content);
        p.setActions([]);
        p.setTitle('Clock');
        if (tab === 'world') renderWorld();
        else if (tab === 'alarm') renderAlarms();
        else if (tab === 'timer') renderTimer();
        else if (tab === 'stopwatch') renderStopwatch();
        else renderClock();
        p.refreshPager();
      }

      // ---------------------------------------------------------- clock face

      function renderClock() {
        var tEl = h('div', { cls: 'clk-big' });
        var dEl = h('div', { cls: 'clk-date' });
        var xEl = h('div', { cls: 'clk-extra muted' });
        content.appendChild(tEl);
        content.appendChild(dEl);
        content.appendChild(xEl);

        function paint() {
          var n = KOS.time.now();
          tEl._mid = !showSecs; // each second its own indent would shake the line
          fitBig(tEl, KOS.time.clock(n, showSecs));
          setText(dEl, KOS.time.dateLong(n));
          ui.midInk(dEl, true); // (an F has more white before it than an r after it)
          // the year on the small line: with larger text it stood alone on a second one
          setText(xEl, n.getFullYear() + '  ·  Week ' + isoWeek(n) + '  ·  Day ' + dayOfYear(n) + '  ·  ' + fmtOffset(localOffset()));
        }
        function start() {
          if (stopTab) stopTab();
          if (!showSecs) { stopTab = KOS.time.everyMinute(paint); return; }
          // Seconds on: one small text update per second, aligned to the tick.
          var t = null;
          (function tick() { // (the next second is set first: kos.js, everyMinute)
            t = setTimeout(tick, SEC - KOS.time.now().getMilliseconds() + 20);
            paint();
          })();
          stopTab = function () { clearTimeout(t); };
        }
        start();

        var list = h('div', { cls: 'list boxed' });
        list.appendChild(ui.row({ icon: 'clock', title: 'Show seconds', sub: 'Updates the screen every second', end: ui.switchEl(showSecs, function (on) {
          showSecs = on;
          db.put('seconds', on);
          start();
        }) }));
        content.appendChild(list);
      }

      // ---------------------------------------------------------- world clock

      function renderWorld() {
        p.setActions([{ icon: 'plus', label: 'Add city', onclick: addCity }]);
        p.setTitle('Clock', cities.length ? cities.length + (cities.length === 1 ? ' city' : ' cities') : ''); // (“No cities yet” stands on the page)
        if (!cities.length) {
          content.appendChild(ui.empty('globe', 'No cities yet', 'Add cities to see their local time at a glance.',
            { icon: 'plus', label: 'Add city', onclick: addCity }));
          return;
        }
        var cells = [];
        var list = h('div', { cls: 'list clk-world' + (/M$/.test(KOS.time.clock()) ? '' : ' h24') });
        U.each(cities, function (c) {
          var timeEl = h('span', { cls: 'clk-wt mid mid-b mid-n' });
          var row = ui.row({ title: c.name, sub: ' ', end: timeEl, endCls: 'wide', onclick: function () { cityMenu(c); } });
          cells.push({ city: c, time: timeEl, sub: row.querySelector('.r-sub') });
          list.appendChild(row);
        });
        content.appendChild(list);
        content.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.8rem', text: 'Times use built-in daylight-saving rules; tap a city to move or remove it.' }));

        function paint() {
          var t = Date.now(), here = localOffset();
          var today = U.ymd(KOS.time.now());
          U.each(cells, function (x) {
            var off = cityOffset(x.city, t), wd = wallDate(off, t), day = U.ymd(wd);
            setText(x.time, KOS.time.clock(wd));
            var dayLbl = day === today ? 'Today' : day > today ? 'Tomorrow' : 'Yesterday';
            setText(x.sub, dayLbl + '  ·  ' + fmtDiff(off - here) + '  ·  ' + fmtOffset(off));
          });
        }
        stopTab = KOS.time.everyMinute(paint);
      }

      function saveCities() { db.put('cities', cities); }

      function addCityObj(c) {
        for (var i = 0; i < cities.length; i++) {
          if (cities[i].name === c.name && cities[i].off === c.off) return ui.toast(c.name + ' is already in your list');
        }
        cities.push(c);
        saveCities();
        renderTab();
        ui.toast(c.name + ' added');
      }

      function addCity() {
        ui.menu('Add city', [
          { icon: 'search', label: 'Search for a city', onclick: searchCity },
          { icon: 'globe', label: 'Choose a time zone', onclick: zonePicker }
        ]);
      }

      function searchCity() {
        var sp = ui.page({ title: 'Add a city' });
        sp.body.appendChild(ui.citySearch(function (g) { ctx.back(); addFromGeo(g); }, { focus: true, changed: sp.refreshPager }));
        ctx.show(sp);
      }

      function addFromGeo(g) {
        var z = zoneById(g.timezone || '');
        var c = { id: U.uid(), name: g.name, label: g.label || g.name, tz: g.timezone || '', off: 0, dst: '' };
        if (z) { c.off = z[2]; c.dst = z[3]; }
        else {
          // Zone not in the table: estimate from longitude (15° per hour).
          c.off = Math.round((+g.lon || 0) / 15) * 60;
          setTimeout(function () { ui.toast('Time zone not in the built-in list: time is estimated', 4000); }, 2700);
        }
        addCityObj(c);
      }

      function zonePicker() {
        KOS.zones.page(ctx, { onpick: function (z) { addCityObj({ id: U.uid(), name: z[1], label: z[1], tz: z[0], off: z[2], dst: z[3] }); } });
      }

      function cityMenu(c) {
        var idx = cities.indexOf(c);
        ui.menu(c.label || c.name, [
          idx > 0 && { icon: 'up', label: 'Move to top', onclick: function () {
            cities.splice(idx, 1); cities.unshift(c); saveCities(); renderTab();
          } },
          { icon: 'trash', label: 'Remove', danger: true, onclick: function () {
            ui.confirm('Remove ' + c.name + '?', 'It will no longer show in your world clock.', 'Remove', function () {
              cities = cities.filter(function (x) { return x.id !== c.id; });
              saveCities();
              renderTab();
            }, true);
          } }
        ]);
      }

      // ---------------------------------------------------------- alarms
      // An alarm is light (the Kindle has no speaker): the front light rises
      // before the time (kernel/alarm.go), then the alarm screen (shell.js).

      var alarms = db.peek('alarms', []) || [];
      function saveAlarms() { db.put('alarms', alarms); }
      function fresh(cb) {
        db.get('alarms', function (err, v) { if (v) alarms = v; cb(); }, []);
      }
      function alarmTime(a) {
        var hm = String(a.time || '0:00').split(':'), d = KOS.time.now();
        return KOS.time.clock(new Date(d.getFullYear(), d.getMonth(), d.getDate(), +hm[0], +hm[1]));
      }
      function weekOrder() { var ws = (+KOS.settings.get('weekStart', 1) || 0) % 7, o = []; for (var i = 0; i < 7; i++) o.push((ws + i) % 7); return o; }
      function daysWords(days) {
        if (!days || !days.length) return 'Once';
        var d = days.slice().sort().join(',');
        if (d === '0,1,2,3,4,5,6') return 'Every day';
        if (d === '1,2,3,4,5') return 'Weekdays';
        if (d === '0,6') return 'Weekends';
        var out = [];
        U.each(weekOrder(), function (i) { if (days.indexOf(i) > -1) out.push(KOS.time.DAYS[i].slice(0, 3)); });
        return out.join(', ');
      }
      function alarmSub(a) {
        // its name first: at the end it stood alone on a second line
        var s = a.label ? [a.label] : [];
        s.push(daysWords(a.days), a.sunrise ? 'Sunrise ' + a.sunrise + ' min' : 'No sunrise');
        return s.join('  ·  ');
      }
      // "Tomorrow at 07:00 · the light starts at 06:40"
      function nextWords(n) {
        if (!n) return '';
        var at = new Date(n.at + KOS.time.offsetMs), now = KOS.time.now();
        var tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        var day = U.ymd(at) === U.ymd(now) ? 'Today' : U.ymd(at) === U.ymd(tom) ? 'Tomorrow' : KOS.time.DAYS[at.getDay()];
        var s = day + ' at ' + KOS.time.clock(at);
        if (n.start < n.at) s += '  ·  the light starts at ' + KOS.time.clock(new Date(n.start + KOS.time.offsetMs));
        return s;
      }

      function renderAlarms() {
        // the kernel may have changed them (a once-only alarm turns itself off)
        var shown = JSON.stringify(alarms);
        db.get('alarms', function (err, v) { if (v && JSON.stringify(v) !== shown && tab === 'alarm') { alarms = v; renderTab(); } }, []);
        p.setActions([{ icon: 'plus', label: 'New alarm', onclick: function () { editAlarm(null); } }]);
        var on = alarms.filter(function (a) { return a.on; }).length;
        p.setTitle('Clock', alarms.length ? on + ' on' : '');
        if (!alarms.length) {
          content.appendChild(ui.empty('sun', 'No alarms yet', KOS.can('light') ? 'The Kindle has no speaker, so an alarm wakes you with light: the front light rises slowly before the time, like a sunrise.'
            : 'This Kindle has no speaker and no light, so an alarm can only show itself: at its time it is on the screen until you stop it.',
            { icon: 'plus', label: 'New alarm', onclick: function () { editAlarm(null); } }));
          return;
        }
        var nextEl = h('div', { cls: 'small muted', style: 'margin-bottom:0.6rem' });
        content.appendChild(nextEl);
        var list = h('div', { cls: 'list' });
        U.each(alarms, function (a) {
          list.appendChild(ui.row({ icon: 'sun', title: alarmTime(a), sub: alarmSub(a), wrap: true, endCls: 'narrow', cls: a.on ? '' : 'clk-off',
            end: ui.switchEl(a.on, function (v) {
              a.on = v;
              saveAlarms();
              ui.toast(v ? 'Alarm on: ' + alarmTime(a) : 'Alarm off');
              setTimeout(paintNext, 600);
              p.setTitle('Clock', alarms.filter(function (x) { return x.on; }).length + ' on');
            }),
            onclick: function () { editAlarm(a); } }));
        });
        content.appendChild(list);
        content.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.8rem', text: 'Leave the Kindle locked, not switched off: it wakes itself for the sunrise.' }));
        function paintNext() {
          nextPaint = paintNext;
          KOS.get('/api/alarm', function (err, st) {
            if (!nextEl.parentNode) return;
            ui.put(nextEl, st && st.next ? 'Next: ' + nextWords(st.next) : alarms.some(function (a) { return a.on; }) ? '' : 'Every alarm is off.');
            p.refreshPager();
          });
        }
        paintNext();
      }

      function editAlarm(orig) {
        var max = KOS.can('light');
        var a = orig ? U.clone(orig) : { id: U.uid(), time: '07:00', days: [1, 2, 3, 4, 5], on: true, sunrise: max ? 20 : 0, level: Math.min(max || 24, 18), label: '' };
        var hm = String(a.time || '0:00').split(':'), hh = +hm[0], mm = +hm[1];
        var ep = ui.page({ title: orig ? 'Alarm' : 'New alarm' });
        var b = ep.body;
        var big = h('div', { cls: 'clk-at' });
        function paintTime() {
          a.time = U.pad(hh) + ':' + U.pad(mm);
          ui.put(big, alarmTime(a));
        }
        b.appendChild(big);
        b.appendChild(h('div', { cls: 'cols tight' }, [
          h('div', null, ui.field('Hour', ui.stepper(hh, { min: 0, max: 23, format: function (v) { return U.pad(v); } }, function (v) { hh = v; paintTime(); }))),
          h('div', null, ui.field('Minutes', ui.stepper(mm, { min: 0, max: 55, step: 5, format: function (v) { return U.pad(v); } }, function (v) { mm = v; paintTime(); })))
        ]));
        paintTime();

        b.appendChild(h('div', { cls: 'caps section-title', text: 'Repeat' }));
        var dayRow = h('div', { cls: 'clk-days' });
        var daysNote = h('div', { cls: 'small muted', style: 'margin-top:0.4rem' });
        U.each(weekOrder(), function (d) {
          var name = KOS.time.DAYS[d];
          var btn = h('button', { cls: 'btn' + (a.days.indexOf(d) > -1 ? ' on primary' : ''), text: name.charAt(0), 'aria-label': name, 'aria-pressed': a.days.indexOf(d) > -1 ? 'true' : 'false' });
          ui.tap(btn, function () {
            var i = a.days.indexOf(d);
            if (i > -1) a.days.splice(i, 1); else a.days.push(d);
            a.days.sort();
            U.toggleClass(btn, 'on', i < 0);
            U.toggleClass(btn, 'primary', i < 0);
            btn.setAttribute('aria-pressed', i < 0 ? 'true' : 'false');
            ui.line(daysNote, daysNote2());
          });
          dayRow.appendChild(btn);
        });
        function daysNote2() { return a.days.length ? daysWords(a.days) : 'Once: it turns itself off after it rings.'; }
        ui.line(daysNote, daysNote2());
        b.appendChild(dayRow);
        b.appendChild(daysNote);

        if (max) { // a Kindle with a light
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Sunrise' }));
          b.appendChild(ui.seg([{ value: 0, label: 'Off' }, { value: 10, label: '10 min' }, { value: 20, label: '20 min' }, { value: 30, label: '30 min' }], a.sunrise, function (v) { a.sunrise = v; }));
          b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'The light rises from off' + (KOS.can('warm') ? ', warm first,' : '') + ' until the alarm time.' }));

          b.appendChild(ui.level('Light', a.level, { min: 1, max: max }, function (v) { a.level = v; }));
          b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', html: KOS.icon('sun') + 'Try the sunrise (1 min)', onclick: function () {
            KOS.post('/api/alarm/try', { level: a.level }, function (err) { ui.toast(err ? err.message : 'The light rises for a minute, then goes back'); });
          } }));
        }

        b.appendChild(h('div', { cls: 'caps section-title', text: 'Label' }));
        var label = ui.input(a.label || '', 'e.g. Work');
        b.appendChild(label);
        if (orig) {
          b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.6rem', html: KOS.icon('trash') + 'Delete alarm', onclick: function () {
            ui.confirm('Delete alarm?', 'The ' + alarmTime(orig) + ' alarm will be deleted.', 'Delete', function () {
              fresh(function () {
                alarms = alarms.filter(function (x) { return x.id !== orig.id; });
                saveAlarms();
                ctx.back();
                ui.toast('Alarm deleted');
              });
            }, true);
          } }));
        }
        ep.setActions([{ icon: 'check', label: 'Save', onclick: function () {
          a.label = label.value.replace(/^\s+|\s+$/g, '').slice(0, 40);
          a.on = true;
          // the list as stored now (the kernel turns a once-only alarm off when it rings)
          fresh(function () {
            var found = false;
            for (var i = 0; i < alarms.length; i++) if (alarms[i].id === a.id) { alarms[i] = a; found = true; }
            if (!found) alarms.push(a);
            alarms.sort(function (x, y) { return x.time < y.time ? -1 : x.time > y.time ? 1 : 0; });
            saveAlarms();
            ctx.back();
            ui.toast('Alarm set for ' + alarmTime(a));
          });
        } }]);
        ep.onClose = function () { if (tab === 'alarm') setTimeout(renderTab, 0); };
        ctx.show(ep.form());
      }

      // ---------------------------------------------------------- timer

      function setTimer(t) { timer = t; db.put('timer', t); }
      function remaining() {
        if (timer.state === 'run') return Math.max(0, timer.end - Date.now());
        if (timer.state === 'pause') return timer.remain;
        return 0;
      }

      // One loop drives the countdown whatever tab is visible; it only
      // touches the DOM when the Timer tab is showing.
      function timerTick() {
        clearTimeout(timerLoop);
        timerLoop = null;
        if (timer.state !== 'run') { paintTimer(); return; }
        var rem = timer.end - Date.now();
        if (rem <= 0) { timerDone(); return; }
        paintTimer();
        // Wake exactly when the shown value changes: minute steps, then 10 s steps.
        var delay = rem > MIN ? ((rem - 1) % MIN) + 1 : ((rem - 1) % 10000) + 1;
        timerLoop = setTimeout(timerTick, delay + 30);
      }

      function paintTimer() {
        if (!timerView) return;
        var rem = remaining();
        setText(timerView.val, fmtRemain(rem));
        ui.midInk(timerView.val);
        var sub = timer.state === 'pause' ? 'Paused'
          : 'Ends at ' + KOS.time.clock(new Date(KOS.time.now().getTime() + rem));
        setText(timerView.sub, sub + '  ·  ' + ui.glue(fmtMin(Math.round(timer.total / MIN)) + ' timer'));
        // (no room for both on one line: when it ends says enough)
        if (timerView.sub.offsetHeight > 2.2 * parseFloat(window.getComputedStyle(timerView.sub).fontSize)) setText(timerView.sub, sub);
        ui.midInk(timerView.sub);
        var pct = timer.total ? Math.min(100, Math.round((1 - rem / timer.total) * 100)) : 0;
        if (timerView.bar.style.width !== pct + '%') timerView.bar.style.width = pct + '%';
      }

      function startTimer(ms) {
        setTimer({ state: 'run', total: ms, end: Date.now() + ms, remain: 0 });
        renderTab();
        timerTick();
      }

      function timerDone() {
        var total = timer.total, of = timer.cook && !KOS.appLock.locked('cook') ? timer.cook : null;
        setTimer({ state: 'idle', total: total, end: 0, remain: 0 });
        if (tab === 'timer') renderTab();
        var close;
        var box = h('div', { cls: 'clk-done' }, [
          h('div', { html: KOS.icon('timer') }),
          h('h1', { text: 'Time’s up' }),
          h('div', { cls: 'big muted', text: fmtMin(Math.round(total / MIN)) + ' timer  ·  ' + KOS.time.clock() }),
          of && h('div', { cls: 'big', text: of.title + ', step ' + (of.step + 1) }),
          h('div', { cls: 'sp2' }),
          h('button', { cls: 'btn primary block', text: 'Dismiss', onclick: function () { close(); } }),
          h('button', { cls: 'btn block', text: 'Restart ' + fmtMin(Math.round(total / MIN)), onclick: function () { close(); startTimer(total); } })
        ]);
        close = ui.overlay(box, { dismissable: false, onclose: function () { KOS.screen.clean(); } });
        KOS.screen.clean();
      }

      function renderTimer() {
        if (timer.state === 'idle') {
          content.appendChild(h('div', { cls: 'caps section-title', text: 'Quick start' }));
          var grid = h('div', { cls: 'clk-presets' });
          U.each(PRESETS, function (m) {
            grid.appendChild(h('button', { cls: 'btn', text: fmtMin(m), onclick: function () { startTimer(m * MIN); } }));
          });
          content.appendChild(grid);
          content.appendChild(h('div', { cls: 'caps section-title', text: 'Custom' }));
          var saveCustom = U.debounce(function (v) { db.put('custom', v); }, 800);
          content.appendChild(ui.stepper(custom, { min: 1, max: 240, step: 1, format: fmtMin }, function (v) { custom = v; saveCustom(v); }));
          content.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1rem', html: KOS.icon('play') + 'Start timer', onclick: function () {
            startTimer(custom * MIN);
          } }));
          return;
        }

        var val = h('div', { cls: 'clk-big clk-run' });
        var sub = h('div', { cls: 'clk-date muted' });
        var bar = h('i', { style: 'width:0' });
        timerView = { val: val, sub: sub, bar: bar };
        content.appendChild(val);
        content.appendChild(sub);
        content.appendChild(h('div', { cls: 'meter clk-meter' }, bar));
        var running = timer.state === 'run';
        content.appendChild(h('div', { cls: 'btn-row' }, [
          h('button', { cls: 'btn primary', html: KOS.icon(running ? 'pause' : 'play') + (running ? 'Pause' : 'Resume'), onclick: running ? pauseTimer : resumeTimer }),
          h('button', { cls: 'btn', html: KOS.icon('plus') + '1 min', onclick: addMinute }),
          h('button', { cls: 'btn', html: KOS.icon('stop') + 'Cancel', onclick: cancelTimer })
        ]));
        paintTimer();
      }

      function pauseTimer() {
        clearTimeout(timerLoop);
        setTimer({ state: 'pause', total: timer.total, end: 0, remain: remaining(), cook: timer.cook }); // (cook: the step of a recipe it belongs to)
        renderTab();
      }
      function resumeTimer() {
        setTimer({ state: 'run', total: timer.total, end: Date.now() + timer.remain, remain: 0, cook: timer.cook });
        renderTab();
        timerTick();
      }
      function addMinute() {
        var t = U.clone(timer);
        t.total += MIN;
        if (t.state === 'run') t.end += MIN; else t.remain += MIN;
        setTimer(t);
        timerTick();
      }
      function cancelTimer() {
        clearTimeout(timerLoop);
        setTimer({ state: 'idle', total: 0, end: 0, remain: 0 });
        renderTab();
      }

      // ---------------------------------------------------------- stopwatch

      function elapsed() { return sw.acc + (sw.run ? Date.now() - sw.start : 0); }

      function renderStopwatch() {
        // the seconds large, always as large; what the tenths say, on a line
        // under them (they were part of the number, which then shrank and grew
        // as it stopped and started, and everything under it moved)
        var val = h('div', { cls: 'clk-big clk-run' });
        var sub = h('div', { cls: 'clk-date muted', style: 'margin-bottom:' + (U.hasClass(document.body, 'big-text') ? '0.8rem' : '1.6rem') });
        var btns = h('div');
        var laps = h('div', { style: 'margin-top:1.4rem' });
        swView = { val: val, sub: sub, btns: btns, laps: laps };
        content.appendChild(val);
        content.appendChild(sub);
        content.appendChild(btns);
        content.appendChild(laps);
        paintSw();
        renderSwButtons();
        renderLaps();
        if (sw.run) swTick();
      }

      function paintSw() {
        if (!swView) return;
        var ms = elapsed();
        fitBig(swView.val, fmtSw(ms));
        setText(swView.sub, sw.run ? 'Since ' + KOS.time.clock(new Date(sw.first + KOS.time.offsetMs)) : ms ? swWords(ms) : 'Goes on if you leave');
      }

      // Redraws only the time text, once per second, only while running.
      function swTick() {
        clearTimeout(swLoop);
        if (!sw.run || !swView) return;
        paintSw();
        swLoop = setTimeout(swTick, SEC - elapsed() % SEC + 20);
      }

      function renderSwButtons() {
        if (!swView) return;
        var b = ui.clear(swView.btns), row;
        if (sw.run) {
          row = [
            h('button', { cls: 'btn', html: KOS.icon('flag') + 'Lap', onclick: lap }),
            h('button', { cls: 'btn primary', html: KOS.icon('pause') + 'Stop', onclick: stopSw })
          ];
        } else if (elapsed() > 0) {
          row = [
            h('button', { cls: 'btn', html: KOS.icon('refresh') + 'Reset', onclick: resetSw }),
            h('button', { cls: 'btn primary', html: KOS.icon('play') + 'Resume', onclick: startSw })
          ];
        } else {
          row = [h('button', { cls: 'btn primary', html: KOS.icon('play') + 'Start', onclick: startSw })];
        }
        b.appendChild(h('div', { cls: 'btn-row' }, row));
      }

      function renderLaps() {
        if (!swView) return;
        var box = ui.clear(swView.laps);
        if (!sw.laps.length) { p.refreshPager(); return; }
        // Splits; find fastest / slowest once there are enough laps to compare.
        var splits = [], fast = -1, slow = -1;
        U.each(sw.laps, function (t, i) { splits.push(t - (sw.laps[i + 1] || 0)); });
        if (splits.length > 2) {
          U.each(splits, function (s, i) {
            if (fast < 0 || s < splits[fast]) fast = i;
            if (slow < 0 || s > splits[slow]) slow = i;
          });
        }
        box.appendChild(h('div', { cls: 'caps section-title', text: 'Laps' }));
        var list = h('div', { cls: 'list' });
        U.each(sw.laps, function (t, i) {
          var note = i === fast ? '  ·  fastest' : i === slow ? '  ·  slowest' : '';
          list.appendChild(ui.row({ title: 'Lap ' + (sw.laps.length - i), sub: 'Total ' + fmtSw(t, true) + note, end: fmtSw(splits[i], true) }));
        });
        box.appendChild(list);
        p.refreshPager();
      }

      function startSw() {
        if (!elapsed()) sw.first = Date.now();
        sw.run = true;
        sw.start = Date.now();
        saveSw();
        renderSwButtons();
        swTick();
      }
      function stopSw() {
        sw.acc += Date.now() - sw.start;
        sw.run = false;
        saveSw();
        clearTimeout(swLoop);
        paintSw();
        renderSwButtons();
      }
      function lap() {
        sw.laps.unshift(elapsed());
        saveSw();
        renderLaps();
      }
      function resetSw() {
        sw = { run: false, start: 0, acc: 0, laps: [], first: 0 };
        saveSw();
        paintSw();
        renderSwButtons();
        renderLaps();
      }

      // ---------------------------------------------------------- start

      // Resume a timer that was running when the app was last closed.
      if (timer.state === 'run' && timer.end <= Date.now()) {
        setTimer({ state: 'idle', total: 0, end: 0, remain: 0 });
        setTimeout(function () { ui.toast('Your timer finished while Clock was closed'); }, 300);
      }

      // "Next: …" is the kernel's answer, so it's asked again once the alarms
      // are stored there (a save from here, or the kernel turning a once-only
      // alarm off), not before
      var nextPaint = null;
      function onKv(d) { if (d && d.app === 'clock' && d.key === 'alarms' && tab === 'alarm' && nextPaint) nextPaint(); }
      KOS.events.on('kv', onKv);
      p.onClose = function () {
        KOS.events.off('kv', onKv);
        if (stopTab) stopTab();
        clearTimeout(timerLoop);
        clearTimeout(swLoop);
      };

      renderTab();
      if (timer.state === 'run') timerTick();
      ctx.show(p);
      db.get('cities', function (err, v) {
        if (v && JSON.stringify(v) !== JSON.stringify(cities)) { cities = v; if (tab === 'world') renderTab(); }
      }, []);
    }
  });
})(window.KOS);

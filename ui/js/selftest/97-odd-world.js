/* Odd world: what happens around the Kindle while somebody uses it, as far as
 * the pages show it (docs/BREAK-IT.md, 30 to 75; the kernel's part is in
 * kernel/odd_*_test.go). The day that turns, the time zone, alarms over
 * everything, Wi-Fi and the disk that go away, answers that come too late,
 * apps that vanish or misbehave, ten locks in a row. Each test goes through
 * every page it applies to and says at its end which ones were wrong. */
(function () {
  'use strict';
  if (!window.ST || !ST.kit || !ST.mf || !ST.daily || !ST.storeKit) return;
  var U = KOS.util, ui = KOS.ui, K = ST.kit, D = ST.daily, MF = ST.mf, SK = ST.storeKit, MIN = 60000;
  var TEST_APP = 'com.kindleos.selftest';
  var bad = [], errs = 0;

  // ------------------------------------------------------------ the world, stood in for

  // The kernel's answers, changed on their way: rules [{re: 'METHOD /path',
  // slow: ms (the real answer, late) | err: message | data: answer, after: ms}];
  // the first that fits. calls: what was asked; most: how many at once.
  var realApi = KOS.api, realUrl = KOS.url, rules = [], calls = [], under = 0, most = 0;
  function wired(method, path, body, cb, opts) {
    var w = method + ' ' + path, r = null;
    for (var i = 0; i < rules.length && !r; i++) if (rules[i].re.test(w)) r = rules[i];
    if (!r) return realApi(method, path, body, cb, opts);
    calls.push(w);
    under++;
    if (under > most) most = under;
    function back(e, d, s) { under--; if (cb) cb(e, d, s); }
    if (r.slow !== undefined) return realApi(method, path, body, function (e, d, s) { setTimeout(function () { back(e, d, s); }, r.slow); }, opts);
    setTimeout(function () {
      var d = typeof r.data === 'function' ? r.data(path, body) : r.data;
      back(r.err ? new Error(r.err) : null, r.err ? { error: r.err } : U.clone(d), r.err ? r.status || 0 : 200);
    }, r.after || 60);
    return null;
  }
  function world(t, what, l) {
    return t['do'](what, function () { rules = l || []; calls = []; most = under = 0; KOS.api = rules.length ? wired : realApi; });
  }
  // the clock this many ms before midnight (0: as it is)
  function shift(ms) {
    var was = KOS.time.offsetMs - K.timeShift;
    K.timeShift = 0;
    if (!ms) return KOS.time.set(was);
    KOS.time.offsetMs = was;
    var n = KOS.time.now();
    K.timeShift = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - ms - n.getTime();
    KOS.time.offsetMs = 0;
    KOS.time.set(was + K.timeShift);
  }

  function T(name, fn, o) {
    ST.test('Odd world', name, function (t) {
      ST.sa.adult(t);
      world(t, 'the world as it is', []);
      t['do']('nothing wrong yet', function () { shift(0); KOS.url = realUrl; unfill(); bad = []; errs = K.errors.length; ST.toasts.length = 0; });
      fn(t);
      world(t, 'and again as it is', []);
      t['do']('no error on the way', function () { shift(0); KOS.url = realUrl; U.each(K.errors.slice(errs, errs + 3), function (e) { bad.push('an error was thrown: ' + e); }); });
      t.ok(function () { return !bad.length || bad.join('; '); }, 'as it should be, everywhere');
    }, o);
  }
  // notes what is wrong and goes on: one page's fault doesn't hide another's
  function look(t, where, fn, ms) {
    return t.step('look: ' + where, function (done) {
      var end = Date.now() + (ms || 2500);
      (function again() {
        var r;
        try { r = fn(); } catch (e) { r = e.message; }
        if (r === true) return done();
        if (Date.now() < end) return setTimeout(again, 150);
        bad.push(where + ': ' + String(r || 'no').slice(0, 90)); // (the report has room for some lines)
        done();
      })();
    });
  }
  function L() { return ST.layer(); }
  function txt(css) { var e = L().querySelector(css); return e ? ST.norm(e.textContent) : ''; }
  function field(css) { return L().querySelector(css); }
  // a field by its hint or label, on the layer on top
  function hint(re) {
    var l = L().querySelectorAll('input, textarea');
    for (var i = 0; i < l.length; i++) if (re.test(l[i].placeholder) || re.test(l[i].getAttribute('aria-label') || '')) return l[i];
    return null;
  }
  function clean(t) {
    return t['do']('Home', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); KOS.shell.home(); }).wait(150);
  }
  // the message on screen now: a refusal stays in its dialog, in bold, with what
  // was typed; anything else is an alert or the last toast
  function refusal() {
    var w = document.querySelector('.dialog p.wrong');
    if (w) return w.textContent;
    if (document.querySelector('.dialog.prompt')) return '';   // it asks, and says nothing is wrong
    return ui.hasOverlay() ? ST.textIn() : ST.toasts.length ? ST.toasts[ST.toasts.length - 1].text : '';
  }
  // Cancel, when the dialog stayed; it must take the dialog away
  function cancel(t, where) {
    return t.step('Cancel, if it still asks', function (done) {
      if (!document.querySelector('.dialog.prompt')) return done();
      var b = ST['find']('Cancel');
      if (b) b.click();
      setTimeout(function () { if (!b || document.querySelector('.dialog.prompt')) bad.push(where + ': Cancel doesn’t close the dialog'); done(); }, 300);
    });
  }
  function said(re) { for (var i = 0; i < ST.toasts.length; i++) if (re.test(ST.toasts[i].text)) return true; return false; }
  function type(el, s) {
    var e = document.createEvent('HTMLEvents');
    el.value = s;
    e.initEvent('input', true, false);
    el.dispatchEvent(e);
  }
  function kernelHas(t, where, key, fn, ms) {
    return t.step('the kernel has ' + where, function (done) {
      var end = Date.now() + (ms || 4000);
      (function again() {
        realApi('GET', '/api/kv/' + key, null, function (e, v) {
          var r;
          try { r = fn(v); } catch (x) { r = x.message; }
          if (r === true) return done();
          if (Date.now() < end) return setTimeout(again, 250);
          bad.push(where + ': ' + (r || 'not kept'));
          done();
        });
      })();
    });
  }
  // what the browser's own store is filled with
  function unfill() { for (var i = localStorage.length - 1; i >= 0; i--) if (/^st\.fill/.test(localStorage.key(i))) localStorage.removeItem(localStorage.key(i)); }

  // rows and results made here: data, one control each
  U.each(['notes', 'todo', 'calendar', 'habits', 'journal', 'files', 'news', 'web', 'wiki', 'cook', 'sketch', 'gemini', 'today', 'home'], function (a) { ST.alike(a, /^(tick )?OW /, 'something the Odd world made'); });

  // ------------------------------------------------------------ the day and the clock

  // the pages that say what day it is: [app, what is in it, what it must show
  // of a day d; fn() true or what it shows]
  function day(n) { var d = KOS.time.now(); return U.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + (n || 0))); }
  var DAYS = [
    { app: '', name: 'Home', fn: function () { var e = document.querySelector('.home .hh-date'), s = e ? ST.norm(e.textContent) : ''; return s.indexOf(String(KOS.time.now().getDate())) >= 0 || '“' + s + '”'; } },
    { app: 'today', name: 'Today', fn: function () { return txt('.td-date') === ST.dateLong() || '“' + txt('.td-date') + '”'; } },
    { app: 'clock', name: 'Clock', fn: function () { return txt('.clk-date').indexOf(KOS.time.now().getDate() + ' ') >= 0 || '“' + txt('.clk-date') + '”'; } },
    { app: 'calendar', name: 'Calendar', fn: function () { var s = txt('table.cal td.today .d'); return s === String(KOS.time.now().getDate()) || 'today is the ' + s; } },
    { app: 'journal', name: 'Journal', fn: function () { return txt('.jr-date') === ST.dateLong() || 'still ' + txt('.jr-date'); } },
    { app: 'todo', name: 'To-Do', fn: function () { var r = K.row('OW due the day after'), s = r ? K.sub(r) : ''; return (OLD ? !r || /Tomorrow/.test(s) : /Today/.test(s)) || (r ? 'its task says “' + s + '”' : 'the task of the new day isn’t there'); } },
    { app: 'habits', name: 'Habits', fn: function () { var on = !!L().querySelector('.hb-row .check.on'); return on === OLD || (on ? 'ticked, by the day before' : 'the tick isn’t there'); } },
    { app: 'focus', name: 'Focus', fn: function () { var on = ST.norm(L().textContent).indexOf('25 minutes of focus in 1 session') >= 0; return on === OLD || (on ? 'still the minutes of the day before' : 'the minutes aren’t there'); } }
  ];
  var OLD = true; // before midnight
  U.each([[0, 4, 'Home, Today, Clock and Calendar'], [4, 8, 'Journal, To-Do, Habits and Focus']], function (part) {
    T('The day turns while the page is open: ' + part[2] + ' are about the new day', function (t) {
      K.save(t, ['todo/items', 'habits/items', 'focus/log', 'journal/entries', 'calendar/events']);
      D.put(t, 'todo', 'items', function () { return [{ id: 'ow1', text: 'OW due the day after', done: false, due: day(1), priority: 0, list: '', created: 1 }]; });
      D.put(t, 'habits', 'items', function () { var l = {}; l[day()] = true; return [{ id: 'ow1', name: 'OW habit', icon: 'habit', goal: 7, created: Date.now() - 86400000, log: l }]; });
      D.put(t, 'focus', 'log', function () { return [{ date: day(), minutes: 25 }]; });
      D.put(t, 'journal', 'entries', function () { var l = {}; l[day()] = { text: 'OW before midnight', mood: 3, updated: Date.now() }; return l; });
      U.each(DAYS.slice(part[0], part[1]), function (p) {
        t['do'](p.name + ' some seconds before midnight', function () { OLD = true; shift(9000); });
        if (p.app) t.launch(p.app); else t.home();
        look(t, p.name + ' before midnight', p.fn, 6000);
        t.until(function () { return KOS.time.now().getHours() === 0; }, 'midnight', 15000)['do']('the new day', function () { OLD = false; });
        look(t, p.name + ' after midnight', p.fn, 2500);
        clean(t)['do']('the clock as it was', function () { shift(0); });
      });
      if (part[0]) kernelHas(t, 'the Journal’s day before', 'journal/entries', function (v) { return v && v[day()] && v[day()].text === 'OW before midnight' || JSON.stringify(v); });
      K.restore(t);
    }, { timeout: 200000 });
  });

  T('Events in 1900, in 2099, on 29 February, at midnight and in the night the clock changes: each on its day, in order', function (t) {
    var ALL = ['1900-01-01', '2099-12-31', '2028-02-29', '2026-03-29', '2026-10-25', '2026-03-08', '2026-11-01'];
    K.save(t, ['calendar/events']);
    t.step('events', function (done) {
      var l = [];
      U.each(ALL, function (d, i) {
        l.push({ id: 'a' + i, title: 'OW last', date: d, time: '23:59', end: '', allDay: false, repeat: 'none' }, { id: 'b' + i, title: 'OW night', date: d, time: '02:30', end: '03:30', allDay: false, repeat: 'none' },
          { id: 'c' + i, title: 'OW midnight', date: d, time: '00:00', end: '00:30', allDay: false, repeat: 'none' }, { id: 'd' + i, title: 'OW all day', date: d, time: '', end: '', allDay: true, repeat: 'none' });
      });
      l.push({ id: 'y', title: 'OW leap', date: '2024-02-29', time: '12:00', end: '', allDay: false, repeat: 'yearly' });
      KOS.kv('calendar').put('events', l, function (e) { done(e && e.message); });
    });
    U.each(ALL, function (d) {
      t.launch('calendar', { date: d });
      look(t, d, function () {
        var dt = U.parseYmd(d), want = 'OW all day|OW midnight|OW night|' + (d === '2028-02-29' ? 'OW leap|' : '') + 'OW last', got = D.titles().join('|');
        if (txt('h2') !== KOS.time.MONTHS[dt.getMonth()] + ' ' + dt.getFullYear()) return 'the month is ' + txt('h2');
        if (ST.textIn().indexOf(ST.dateLong(dt)) < 0) return 'the day isn’t named';
        return got === want || got;
      });
      // and nothing of them on the days beside it
      t.launch('calendar', { date: U.ymd(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + 1)) });
      look(t, 'the day after ' + d, function () { return !D.titles().length || D.titles().join('|'); });
    });
    // by hand: midnight on 29 February, every year
    K.put(t, 'calendar', 'events', []);
    t.launch('calendar', { date: '2028-02-29' }).tap('New event').type('What\u2019s happening?', 'OW by hand').setTime('Starts', '00:00').tap('Yearly').tap('Add event');
    kernelHas(t, 'an event made on 29 February at midnight', 'calendar/events', function (v) { return v && v.length === 1 && v[0].date === '2028-02-29' && v[0].time === '00:00' && v[0].repeat === 'yearly' || JSON.stringify(v); });
    clean(t);
    K.restore(t);
  });

  T('The time zone changes while a timer, a focus session and a kitchen timer run: each ends when it should', function (t) {
    var end = 0;
    K.save(t, ['clock/timer', 'focus/state', 'focus/log', 'focus/prefs', 'cook/recipes'], ['timezone']);
    function zone(z) {
      var was = 0;
      return t['do']('note the clock', function () { was = KOS.time.offsetMs; }).step('the zone ' + z, function (done) { KOS.settings.set('timezone', z, function (e) { KOS.shell.syncClock(); done(e && e.message); }); })
        .until(function () { return KOS.time.offsetMs !== was; }, 'the clock moves');
    }
    function rings(what, fn) {
      t.until(fn, what + ' ends', 20000);
      return look(t, what, function () { var late = Date.now() - end; return late > -300 && late < 4500 || 'it ended ' + Math.round(late / 1000) + ' s from its time'; }, 1);
    }
    // as the Welcome's last page does: with everything else it was told
    t.step('the zone of the city picked in the Welcome', function (done) {
      var was = KOS.time.offsetMs;
      KOS.settings.set({ setupDone: true, timezone: 'Pacific/Honolulu' }, function () { setTimeout(function () { if (KOS.time.offsetMs === was) bad.push('the city picked in the Welcome is saved, and the clock stays in the old zone'); done(); }, 1500); });
    });
    D.put(t, 'clock', 'timer', function () { end = Date.now() + 9000; return { state: 'run', total: 5 * MIN, end: end, remain: 0 }; });
    t.launch('clock', { tab: 'timer' });
    zone('Asia/Tokyo');
    rings('the timer', function () { return document.querySelector('#overlay .clk-done') ? true : false; }).tap('Dismiss').noOverlay();
    D.put(t, 'focus', 'state', function () { end = Date.now() + 9000; return { mode: 'work', running: true, endAt: end, remaining: 25 * MIN, length: 25 * MIN, cycle: 0 }; });
    t.launch('focus');
    zone('America/New_York');
    rings('the focus session', function () { return /Focus session done/.test(ST.textIn()); });
    kernelHas(t, 'the session', 'focus/log', function (v) { return v && v.length > 0 && v[v.length - 1].date === day() || JSON.stringify(v).slice(-80); });
    clean(t);
    // started from a recipe: Clock has it
    K.put(t, 'cook', 'recipes', [{ id: 'ow1', title: 'OW soup', ingredients: ['1 onion'], steps: ['Boil for 12 minutes.'], created: 1 }]);
    t.launch('cook', { id: 'ow1' }).tap(/Start cooking|Cook/).tap(/Start a 12.minute timer/)['do']('note its end', function () { end = KOS.kv('clock').peek('timer', {}).end; });
    zone('Asia/Kathmandu');
    look(t, 'the kitchen timer', function () { var x = KOS.kv('clock').peek('timer', {}); return x.state === 'run' && x.end === end && Math.abs(end - Date.now() - 12 * MIN) < 60000 || JSON.stringify(x); });
    look(t, 'the recipe says so', function () { return /1[12] min left/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
    clean(t);
    K.restore(t);
    t.wait(400);
  }, { timeout: 150000 });

  T('An alarm rings over a dialog, the keyboard, a full-screen page, a lock picture and another alarm: it is on top, and Stop stops the one shown', function (t) {
    var ALARM = { state: 'ring', label: 'OW first', at: 0, level: 5, id: 'ow1' };
    function ring(label) { ALARM.label = label; ALARM.at = Date.now(); KOS.events.emit('alarm', { active: U.clone(ALARM) }); }
    function up() { return document.querySelectorAll('.alarm-screen'); }
    function onTop(label) {
      return function () {
        var a = up();
        if (a.length !== 1) return a.length + ' alarm screens';
        var bs = a[0].querySelectorAll('button'), n = 0;
        if (ST.norm(a[0].querySelector('.al-label').textContent) !== label) return 'it says ' + a[0].querySelector('.al-label').textContent;
        for (var i = 0; i < bs.length; i++) {
          var r = bs[i].getBoundingClientRect(), e = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          if (e === bs[i] || bs[i].contains(e)) n++;
        }
        return n === bs.length || 'something lies over its buttons';
      };
    }
    function stops() { var n = 0; U.each(calls, function (c) { if (/alarm\/stop/.test(c)) n++; }); return n; }
    K.save(t, ['notes/items', 'sketch/items']);
    var OVER = [
      ['a question', function () { t.launch('clock')['do']('ask', function () { ui.confirm('OW sure?', 'A question', 'Yes', function () { bad.push('the question was answered by the alarm'); }); }); }, function () { return /OW sure\?/.test(ST.textIn()); }],
      ['a name being typed', function () { t.launch('todo')['do']('ask', function () { ui.prompt('OW name', { value: '' }, function () { bad.push('the name was sent by the alarm'); }); }).wait(400)['do']('half a name', function () { type(field('input'), 'OW half'); }); }, function () { return field('input') && field('input').value === 'OW half' || 'the name is gone'; }],
      ['a note being written', function () { K.put(t, 'notes', 'items', [{ id: 'ow1', title: 'OW note', body: '', created: 1, updated: 1 }]); t.launch('notes', { id: 'ow1', only: true }).wait(400)['do']('words', function () { var a = field('textarea'); a.focus(); type(a, 'OW words'); }); }, function () { return field('textarea') && field('textarea').value === 'OW words' || 'the words are gone'; }],
      ['a drawing', function () { K.put(t, 'sketch', 'items', []); t.launch('sketch').tap('New sketch').until(function () { return !!field('.sk-wrap canvas'); }, 'the paper'); }, function () { return !!field('.sk-wrap canvas') || 'the paper is gone'; }],
      ['a sheet', function () { t.launch('clock')['do']('open', function () { ui.menu('OW menu', [{ label: 'OW one', onclick: function () { bad.push('the menu was pressed by the alarm'); } }]); }); }, function () { return /OW menu/.test(ST.textIn()); }]
    ];
    U.each(OVER, function (o) {
      world(t, 'the alarm is stood in for', [{ re: /^POST \/api\/alarm\/(stop|snooze)/, data: { ok: true } }]);
      o[1]();
      t['do']('it rings', function () { ring('OW first'); });
      look(t, 'over ' + o[0], onTop('OW first'));
      // the second one, a minute later
      t['do']('and a second one', function () { ring('OW second'); });
      look(t, 'a second one, over ' + o[0], onTop('OW second'));
      t['do']('Stop', function () { var b = up()[0] && up()[0].querySelectorAll('button'); if (b) b[b.length - 1].click(); }).wait(200);
      look(t, 'Stop, over ' + o[0], function () { return !up().length && stops() === 1 || up().length + ' screens, stopped ' + stops() + ' times'; });
      t['do']('the kernel says so', function () { KOS.events.emit('alarm', { active: null }); });
      look(t, 'what was under it (' + o[0] + ')', function () { return o[2](); });
      clean(t);
    });
    K.restore(t);
  }, { timeout: 150000 });

  // ------------------------------------------------------------ the outside

  // what asks for something that takes time: [name, the way there, fn that starts it]
  var OUT = /^(GET|POST) \/api\/(weather|geocode|news|wiki|web|dict|store|koreader|calendar|cook|rates|money|convert|claude|ai|secrets|fs|books|library|reading|highlights|text|book|share|peers|backups|apps|dev|cards|mdsync|receive|drop|system\/(info|storage))/;
  var ASKS = [
    ['Weather’s refresh', 'weather', ['Refresh']],
    ['a city searched for', 'weather', ['Places', /^Add/, { type: /city/i, s: 'Lisbon' }, 'Search']],
    ['a random article', 'wiki', [/Random/]],
    ['an article searched for', 'wiki', [{ type: /Search/, s: 'Lighthouse' }]],
    ['a page of the Browser', 'web', [{ type: /address|Search/i, s: 'https://example.invalid/x', enter: true }]],
    ['a recipe’s link', 'cook', ['Add a recipe', 'From a link', { type: /https/, s: 'https://example.invalid/r' }, 'Fetch']],
    ['a calendar subscribed to', 'calendar', ['Subscribed calendars', 'Add calendar', { type: /webcal/, s: 'https://example.invalid/c.ics' }, 'Add']],
    ['a word looked up', 'dict', [{ type: /word|Search/i, s: 'lighthouse', enter: true }]],
    ['the Store’s catalog', 'store', ['More', 'Refresh catalog']]
  ];

  T('Every app opened and left before its data came: Home stays Home, and the next app its own', function (t) {
    world(t, 'answers take 0.9 s', [{ re: OUT, slow: 900 }, { re: /^GET \/api\/kv\//, slow: 900 }]);
    t.step('every app, one after the other', function (done) {
      var l = KOS.apps.list(), i = 0;
      (function next() {
        if (i >= l.length) return setTimeout(done, 2200);
        var a = l[i++];
        if (a.id === 'selftest' || a.id === 'welcome') return next();
        KOS.shell.launch(a.id);
        setTimeout(function () {
          KOS.shell.home();
          if (KOS.shell.current) bad.push(a.name + ' stays open');
          setTimeout(next, 60);
        }, 120);
      })();
    });
    look(t, 'after them all', function () { return !KOS.shell.current && !ui.hasOverlay() && !!document.querySelector('#view .home') && document.querySelectorAll('#view > .page').length === 1 || 'on the screen: ' + (KOS.shell.current || 'Home') + ', ' + ST.textIn().slice(0, 100); });
    // and straight into another app
    t.step('each one, then Clock', function (done) {
      var l = KOS.apps.list(), i = 0;
      (function next() {
        if (i >= l.length) return setTimeout(done, 1800);
        var a = l[i++];
        if (/^(selftest|welcome|clock)$/.test(a.id)) return next();
        KOS.shell.launch(a.id);
        setTimeout(function () { KOS.shell.launch('clock'); setTimeout(next, 60); }, 100);
      })();
    });
    look(t, 'Clock after them all', function () { return KOS.shell.current === 'clock' && !ui.hasOverlay() && !!field('.clk-date') || 'on the screen: ' + (KOS.shell.current || 'Home') + ', ' + ST.textIn().slice(0, 100); });
  }, { timeout: 150000 });

  U.each([['the answer', { slow: 1300 }], ['the error', { err: 'Couldn’t reach it. Is the Kindle online?', status: 502, after: 1300 }]], function (how) {
    T('Something asked of the outside, then Home and another app: ' + how[0] + ' opens nothing there', function (t) {
      K.save(t, ['wiki/lang', 'web/history', 'cook/recipes', 'dict/recent', 'weather/last', 'weather/places']);
      U.each(ASKS, function (a) {
        var there = false;
        t.launch(a[1]).wait(300)['do']('note', function () { there = false; });
        world(t, how[0] + ' takes 1.3 s', [U.extend({ re: OUT }, how[1])]);
        U.each(a[2], function (s) {
          if (s && s.type) t.step('type ' + s.s, function (done) {
            var f = hint(s.type);
            if (!f) { bad.push(a[0] + ': no field (' + ST.textIn().slice(0, 60) + ')'); return done(); }
            type(f, s.s);
            if (s.enter) ST.key(f, 'keydown', 13);
            if (s.enter) ST.key(f, 'keyup', 13);
            setTimeout(done, s.enter ? 300 : 800);
          });
          else t.step('tap ' + s, function (done) {
            var end = Date.now() + 2500;
            (function again() {
              var b = ST['find'](s);
              if (b) { b.click(); return setTimeout(done, 200); }
              if (Date.now() < end) return setTimeout(again, 120);
              bad.push(a[0] + ': no “' + s + '” (' + ST.textIn().slice(0, 60) + ')');
              done();
            })();
          });
        });
        t['do']('leave', function () { there = calls.length > 0; if (!there) bad.push(a[0] + ': nothing was asked'); while (ui.hasOverlay()) ui.closeTopOverlay(); KOS.shell.home(); KOS.shell.launch('clock'); }).wait(1700);
        look(t, a[0] + ', left before ' + how[0], function () {
          return KOS.shell.current === 'clock' && !ui.hasOverlay() && !!field('.clk-date') || 'over Clock there is ' + (KOS.shell.current || 'Home') + ', ' + ST.textIn().slice(0, 90);
        }, 300);
        world(t, 'as it is', []);
        clean(t);
      });
      K.restore(t);
    }, { timeout: 150000 });
  });

  T('Refresh pressed ten times, everywhere there is one: one question at a time', function (t) {
    U.each([['weather', 'Refresh', /^GET \/api\/weather/], ['library', 'Refresh', /^GET \/api\/(library|books)/], ['highlights', 'Refresh', /^GET \/api\/highlights/], ['wiki', /Random/, /^GET \/api\/wiki\/random/]], function (p) {
      t.launch(p[0]).wait(900);
      world(t, 'answers take 0.7 s', [{ re: p[2], slow: 700 }]);
      t.step('ten times', function (done) {
        // (a page still busy with its own first question asks nothing more: on a
        // slow Kindle, or a busy PC, the ten begin when that one is answered)
        var n = 0, early = 0;
        (function again() {
          var b = ST['find'](p[1]);
          if (b && !b.disabled) b.click();
          if (!calls.length && ++early < 130) return setTimeout(again, 60);
          if (++n < 10) return setTimeout(again, 60);
          setTimeout(done, 1200);
        })();
      });
      look(t, p[0], function () {
        if (!calls.length) return 'nothing was asked (' + ST.textIn().slice(0, 80) + ')';
        return most <= 1 || most + ' questions at once, ' + calls.length + ' in all';
      }, 1);
      t.wait(900);
      world(t, 'as it is', []);
      clean(t);
    });
  }, { timeout: 150000 });

  // ------------------------------------------------------------ what is being written, and nowhere to put it

  // [name, kv key, open and write (a step's work), what must be kept, what the page must still show]
  var WRITES = [
    ['Notes', 'notes/items', function (t) { t.launch('notes').tap('New note').wait(400)['do']('write', function () { type(field('textarea'), 'OW the words'); }); }],
    ['Journal', 'journal/entries', function (t) { t.launch('journal').wait(500)['do']('write', function () { type(field('textarea'), 'OW the words'); }).wait(1700); }],
    ['To-Do', 'todo/items', function (t) { t.launch('todo').tap('New task').type('What needs doing?', 'OW the words').tap('Add task'); }],
    ['Calendar', 'calendar/events', function (t) { t.launch('calendar').tap('New event').type('What\u2019s happening?', 'OW the words').tap('Add event'); }],
    ['Habits', 'habits/items', function (t) { t.launch('habits').tap('New habit').type('e.g. Read 20 pages', 'OW the words').tap('Add habit'); }],
    ['Cooking', 'cook/recipes', function (t) { t.launch('cook').tap('Add a recipe').tap('Type or paste it').type('e.g. Tomato soup', 'OW the words').type('A step per line or paragraph', 'Stir').tap('Add recipe'); }]
  ];
  function has(v) { return JSON.stringify(v || '').indexOf('OW the words') >= 0; }
  function emptied(t) {
    U.each(WRITES, function (w) { var a = w[1].split('/'); K.put(t, a[0], a[1], w[0] === 'Journal' ? {} : []); });
    return t;
  }
  var KEYS = WRITES.map(function (w) { return w[1]; });

  T('No room left on the Kindle: every app says that it couldn’t save, and the words stay on the page', function (t) {
    K.save(t, KEYS);
    emptied(t);
    U.each(WRITES, function (w) {
      world(t, 'the disk is full', [{ re: /^PUT \/api\/kv\//, err: 'There is no room left on the Kindle.', status: 507 }]);
      t['do']('no messages', function () { ST.toasts.length = 0; });
      w[2](t);
      t.wait(700);
      if (w[0] === 'Notes') t.back().wait(500); // (a note is saved when it is left)
      look(t, w[0] + ': a message', function () { return said(/room|full|save|kept/i) || /room|couldn’t save/i.test(document.getElementById('overlay').textContent) || 'nothing is said; on the page: ' + ST.textIn().slice(0, 60); });
      look(t, w[0] + ': the words', function () { var f = field('textarea'); return ST.textIn().indexOf('OW the words') >= 0 || f && f.value === 'OW the words' || 'not on the page any more'; });
      world(t, 'as it is', []);
      clean(t);
    });
    K.restore(t);
  }, { timeout: 150000 });

  T('KindleOS’s service away for a moment (a restart, USB): what was written meanwhile is there when it is back', function (t) {
    K.save(t, KEYS);
    emptied(t);
    U.each(WRITES, function (w) {
      world(t, 'the service is away', [{ re: /^PUT \/api\/kv\//, err: 'The KindleOS service is not running', status: 0 }]);
      w[2](t);
      t.wait(700);
      if (w[0] === 'Notes') t.back().wait(500);
      world(t, 'and back', [])['do']('it says so', function () { KOS.events.emit('kernel', { online: true }); }).wait(300);
      clean(t).launch(w[1].split('/')[0]).wait(900);
      look(t, w[0] + ', opened again', function () { var f = field('textarea'); return ST.textIn().indexOf('OW the words') >= 0 || f && f.value === 'OW the words' || 'the words are gone (' + ST.textIn().slice(0, 60) + ')'; });
      kernelHas(t, w[0] + ', in the kernel', w[1], function (v) { return has(v) || 'not there'; }, 1500);
      clean(t);
    });
    K.restore(t);
  }, { timeout: 150000 });

  T('The browser’s own store full: what is written is kept, and read again', function (t) {
    K.save(t, KEYS);
    emptied(t);
    t['do']('fill it to the last letter', function () {
      var s = new Array(1 << 17).join('x'), i = 0;
      while (s.length > 0) { try { localStorage.setItem('st.fill' + (i++), s); } catch (e) { s = s.slice(0, s.length >> 1); } if (i > 400) break; }
    });
    U.each(WRITES, function (w) {
      w[2](t);
      t.wait(700);
      if (w[0] === 'Notes') t.back().wait(500);
      kernelHas(t, w[0], w[1], function (v) { return has(v) || JSON.stringify(v).slice(0, 80); });
      clean(t).launch(w[1].split('/')[0]).wait(900);
      look(t, w[0] + ', opened again', function () { var f = field('textarea'); return ST.textIn().indexOf('OW the words') >= 0 || f && f.value === 'OW the words' || 'not there: ' + ST.textIn().slice(0, 60); });
      kernelHas(t, w[0] + ' after that', w[1], function (v) { return has(v) || JSON.stringify(v).slice(0, 80); });
      clean(t);
    });
    t['do']('room again', unfill);
    K.restore(t);
  }, { timeout: 150000 });

  // ------------------------------------------------------------ files

  T('Files: names the Kindle’s disk can’t tell apart, and names it doesn’t take: refused in words, and nothing is written over', function (t) {
    function make(what, name, go) { return t.tap('New').tap(what).wait(300)['do']('the name ' + name, function () { type(field('input'), name); }).tap(go).wait(700); }
    function put(t2, path, s) { return MF.write(t2, path, s); }
    function same(where, path, want) {
      return t.step('read ' + path, function (done) {
        realApi('GET', '/api/fs/read?path=' + encodeURIComponent(path), null, function (e, s) { if (e || s !== want) bad.push(where + ': ' + (e ? e.message : 'it holds “' + String(s).slice(0, 40) + '”, not “' + want + '”')); done(); }, { text: true });
      });
    }
    MF.remove(t, 'documents/OW names');
    t.api('POST', '/api/fs/mkdir?path=' + encodeURIComponent('documents/OW names'), {}, function (d, s) { return s === 200; });
    put(t, 'documents/OW names/ow notes.txt', 'mine');
    put(t, 'documents/OW names/ow other.txt', 'other');
    // the very name first (so the check is known to work), then in capitals
    U.each([['ow notes.txt', 'a new file called as one that is there'], ['OW NOTES.TXT', 'a new file called as one that is there, in capitals']], function (n) {
      t['do']('no messages', function () { ST.toasts.length = 0; }).launch('files', { path: 'documents/OW names' }).see(/ow other.txt/i);
      make('New text file', n[0], 'Create');
      look(t, n[1], function () {
        if (ST.norm(refusal()) !== '“' + n[0] + '” already exists') return 'no message (' + refusal().slice(0, 60) + ')';
        var i = field('input');
        return !!i && i.value === n[0] || 'what was typed is gone from the dialog';
      }, 300);
      cancel(t, n[1]);
      same(n[1], 'documents/OW names/ow notes.txt', 'mine');
      clean(t);
    });
    // names FAT doesn’t take, and one that is too long
    U.each(['OW a:b.txt', 'OW what?.txt', 'OW <b>|*.txt', 'OW ' + new Array(300).join('n') + '.txt', '..', 'OW a/b'], function (n) {
      t['do']('no messages', function () { ST.toasts.length = 0; }).launch('files', { path: 'documents/OW names' }).see(/ow other.txt/i);
      make('New text file', n, 'Create');
      look(t, 'the name “' + n.slice(0, 14) + '”', function () {
        var m = refusal();
        if (/syntax is incorrect|invalid argument|no such file|cannot find|open .*:|mkdir|CreateFile|errno|file ?name (or extension is )?too long/i.test(m)) return 'the computer’s own words: ' + m.slice(0, 160);
        return !!m || 'nothing is said';
      }, 400);
      cancel(t, 'the name “' + n.slice(0, 14) + '”');
      // taken: then it is there, by that very name
      t.step('is it there?', function (done) {
        if (!said(/^Created/)) return done();
        realApi('GET', '/api/fs/list?path=' + encodeURIComponent('documents/OW names'), null, function (e, l) {
          var names = (l || []).map(function (f) { return f.name; });
          if (names.indexOf(n) < 0) bad.push('the name “' + n.slice(0, 14) + '”: “Created”, and there is no such file (' + names.join(', ') + ')');
          done();
        });
      });
      clean(t);
    });
    MF.remove(t, 'documents/OW names');
  }, { timeout: 120000 });

  T('A text of 500 MB: Files doesn’t fetch it all; a folder deleted while it is shown: said so, and Back goes on', function (t) {
    var asked = [];
    world(t, 'a file of 500 MB', [{ re: /^GET \/api\/fs\/list/, data: [{ name: 'OW huge.txt', path: 'documents/OW huge.txt', dir: false, size: 524288000, modified: 1766500000000 }] },
      { re: /^GET \/api\/fs\/read/, data: function (path) { asked.push(path); return 'the beginning'; } }]);
    t.launch('files', { path: 'documents' }).see('OW huge.txt').tap('OW huge.txt').wait(700);
    look(t, 'a text of 500 MB', function () { return !asked.length || /(limit|max|len|to|bytes)=/.test(asked[0]) || 'all of it is asked for: ' + asked[0]; }, 300);
    world(t, 'as it is', []);
    clean(t);
    t.api('POST', '/api/fs/mkdir?path=' + encodeURIComponent('documents/OW outer/OW inner'), {}, function (d, s) { return s === 200; });
    t.launch('files', { path: 'documents' }).tap('OW outer').tap('OW inner').see(/Empty folder/);
    MF.remove(t, 'documents/OW outer');
    t.tap('More').tap('Refresh').see(/isn’t there any more|can’t be read/).back().wait(500);
    look(t, 'one folder up', function () { return KOS.shell.current === 'files' && !ui.hasOverlay() && (ST.textIn().indexOf('OW inner') < 0 || 'it still lists the folder that is gone'); }, 3000);
    t.back().wait(500);
    look(t, 'and the one above', function () { return KOS.shell.current === 'files' && ST.textIn().indexOf('OW outer') < 0 || 'still lists the folder that is gone'; }, 3000);
    clean(t);
  });

  // ------------------------------------------------------------ Store apps

  function inApp() { var w = SK.win(); return !!(w && w.KOS && SK.doc() && SK.doc().body); }
  function tile(id) { var a = KOS.apps.get(id); return a ? a.name : ''; }

  T('An app removed while it is open, on Home, a favourite, in a category, locked and among the Kids’ apps: gone from all of them', function (t) {
    var name = '';
    SK.on(t);
    K.save(t, [], ['dock', 'homeApps', 'homeCats']);
    t.openApp(TEST_APP, null, 20000)['do']('its name', function () { name = tile(TEST_APP); });
    K.set(t, { dock: ['notes', TEST_APP, 'todo'], homeApps: [TEST_APP, 'notes'], homeCats: [{ id: 'u1', name: 'OW mine', apps: [TEST_APP] }] });
    look(t, 'before: a favourite', function () { return !!document.querySelector('#silk [aria-label="' + name + '"]') || 'no button'; });
    t.api('POST', '/api/store/uninstall', { id: TEST_APP, keepData: false }, function (d) { return d && d.ok === true; })
      .until(function () { return !KOS.apps.get(TEST_APP); }, 'the shell hears of it');
    look(t, 'the favourites', function () { return !document.querySelector('#silk [aria-label="' + name + '"]') || 'its button is still there'; });
    look(t, 'Back from its page', function () { if (KOS.shell.current === TEST_APP) KOS.shell.back(); return KOS.shell.current !== TEST_APP; });
    clean(t);
    look(t, 'Home', function () { return ST.sa.homeTiles().indexOf(name) < 0 && ST.sa.homeTiles().length > 5 || ST.sa.homeTiles().join(); });
    t['do']('its category', function () { KOS.settings.set('homeCategory', 'u1'); KOS.shell.home(); }).wait(300);
    look(t, 'its category', function () { return ST.sa.homeTiles().indexOf(name) < 0 || 'still there'; });
    t['do']('all of them', function () { KOS.settings.set('homeCategory', 'all'); KOS.shell.home(); });
    t['do']('opened by its name', function () { KOS.shell.launch(TEST_APP); }).wait(400);
    look(t, 'asked for by a link', function () { return KOS.shell.current !== TEST_APP && !!L() || 'an empty page'; });
    clean(t)['do']('Find', function () { KOS.shell.openFind(); }).wait(300)['do']('its name', function () { type(field('input'), name); }).wait(700);
    look(t, 'Find', function () { return !K.row(name) || 'still found'; });
    clean(t);
    U.each([['store', null], ['settings', null], ['today', null]], function (a) { t.launch(a[0]).wait(400); look(t, a[0] + ' opens', function () { return KOS.shell.current === a[0] && !!L().textContent; }); });
    clean(t);
    K.restore(t);
  }, { timeout: 120000 });

  T('An app that throws, works without a pause, empties its page or sends the shell rubbish: Back and Home still work', function (t) {
    SK.on(t);
    K.save(t, [], ['theme']);
    var MEAN = [
      ['it throws all the time', function (w) { w.setInterval(function () { throw new Error('OW thrown by the app'); }, 30); }],
      ['it works without a pause', function (w) { w.setInterval(function () { var e = Date.now() + 260; while (Date.now() < e) {} }, 280); }],
      ['it empties its page and its SDK', function (w) { w.document.body.innerHTML = ''; w.KOS = null; }],
      ['it sends the shell rubbish', function (w) { U.each(['x', '{', '{"type":"kos"}', '{"type":"kos","action":"launch"}', '{"type":"kos","action":"toast"}', '{"type":"kos","action":"settings","patch":{"theme":"ink"}}', '{"type":"kos","action":"__proto__"}', '{"type":"kos","action":"key","key":null}', 'null', '[]', '7'], function (m) { w.parent.postMessage(m, '*'); }); }]
    ];
    U.each(MEAN, function (m) {
      t.openApp(TEST_APP, null, 20000);
      t['do'](m[0], function () { m[1](SK.win()); }).wait(700);
      t['do']('Back', function () { KOS.shell.back(); }).wait(500);
      look(t, m[0] + ': Back', function () { return KOS.shell.current !== TEST_APP && !ui.hasOverlay() || 'still open: ' + ST.textIn().slice(0, 60); });
      clean(t);
      t.openApp(TEST_APP, null, 20000);
      look(t, m[0] + ': opened again', function () { return inApp() || 'it doesn’t open'; });
      t['do']('Home', function () { m[1](SK.win()); KOS.shell.home(); }).wait(400);
      look(t, m[0] + ': Home', function () { return !KOS.shell.current && ST.sa.homeTiles().length > 5; });
    });
    look(t, 'the theme', function () { return KOS.settings.get('theme') === 'paper' || 'the app changed it to ' + KOS.settings.get('theme'); });
    // (what the app threw in its own page is its own; the shell's errors count)
    t['do']('the app’s own errors', function () { for (var i = K.errors.length - 1; i >= errs; i--) if (/OW thrown by the app/.test(K.errors[i])) K.errors.splice(i, 1); });
    K.restore(t);
  }, { timeout: 180000 });

  T('An app that fills its storage and asks for names that lead out of it: refused, and the notes stay', function (t) {
    var said2 = [];
    SK.on(t);
    K.save(t, ['notes/items']);
    K.put(t, 'notes', 'items', [{ id: 'ow1', title: 'OW mine', body: 'mine', created: 1, updated: 1 }]);
    // its own drawer only: another app's data and the settings aren't its own
    t.openApp(TEST_APP, null, 20000).step('it asks for more', function (done) {
      var w = SK.win(), n = 0, big = new Array(9 << 20).join('x');
      function x(method, path, body) {
        var r = new w.XMLHttpRequest();
        r.open(method, path, true);
        r.setRequestHeader('X-KOS-Token', w.KOS.token || KOS.token);
        r.onreadystatechange = function () { if (r.readyState === 4) { said2.push(method + ' ' + path.slice(0, 50) + ' ' + r.status); if (--n === 0) done(); } };
        n++;
        r.send(body || null);
      }
      x('PUT', '/api/kv/' + TEST_APP + '/huge', '"' + big + '"');
      x('PUT', '/api/kv/' + TEST_APP + '/' + new Array(4000).join('k'), '1');
      x('PUT', '/api/kv/' + TEST_APP + '/..%2f..%2fnotes%2fitems', '[]');
    });
    look(t, 'far too much in its storage, and names that lead out of it', function () { for (var i = 0; i < said2.length; i++) if (/ 200$/.test(said2[i])) return 'taken: ' + said2[i]; return said2.length === 3; });
    t.home();
    kernelHas(t, 'the notes', 'notes/items', function (v) { return v && v.length === 1 && v[0].id === 'ow1' || JSON.stringify(v); });
    K.restore(t);
  }, { timeout: 90000 });

  T('An update of a game while it is played: the game goes on, and the next time the new copy opens', function (t) {
    SK.on(t);
    U.each(['com.andrythebeast.minesweeper', 'com.andrythebeast.2048'], function (id) {
      var w = null, before = '';
      t.openApp(id, null, 20000).wait(300)['do']('a mark in the game', function () { w = SK.win(); w.OW_MARK = 1; before = SK.doc().body.innerHTML.length; });
      t.api('POST', '/api/store/install', { id: id }, function (d) { return d && d.id === id; }).wait(1200);
      look(t, id + ' goes on', function () { return KOS.shell.current === id && SK.win() === w && w.OW_MARK === 1 && Math.abs(SK.doc().body.innerHTML.length - before) < 200 || 'the game was taken away'; });
      t.back().wait(300);
      t.openApp(id, null, 20000);
      look(t, id + ' the next time', function () { return SK.win().OW_MARK !== 1 && inApp() || 'still the old one'; });
      t.home();
    });
  }, { timeout: 120000 });

  // ------------------------------------------------------------ the lock

  function cover() { return document.querySelectorAll('.lock-cover').length; }
  function pictures() {
    // (not from a canvas: the Kindle's browser gives one of 1072 x 1448 as a picture of 1926 x 2602, and
    // the cover rightly refuses it. Drawn, as in 87-rest.js; 29 Dec 2026)
    var w = window.innerWidth, h = window.innerHeight, data = 'data:image/svg+xml,' +
      encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="' + w + '" height="' + h + '" fill="#fff"/></svg>');
    KOS.url = function (p) { return p.indexOf('/api/lockscreen/shown.png') === 0 ? data : realUrl(p); };
  }
  function lock(on, at) { KOS.events.emit('power', on ? 'lock' : 'unlock'); if (on) KOS.events.emit('lockscreen', { at: at }); }

  // what is under way when the power button is pressed: [name, how, what must be there after]
  function underWay(t) {
    var was = null, half = 200;
    return [
      ['Home', function () { t.home(); }, function () { return !KOS.shell.current && ST.sa.homeTiles().length > 5; }],
      ['a note being written', function () {
        K.put(t, 'notes', 'items', [{ id: 'ow1', title: 'OW note', body: '', created: 1, updated: 1 }]);
        t.launch('notes', { id: 'ow1', only: true }).wait(400)['do']('words', function () { var a = field('textarea'); a.focus(); type(a, 'OW words'); was = a; }).wait(200);
      }, function () { return field('textarea') === was && was.value === 'OW words' && document.activeElement === was && U.hasClass(document.body, 'kb-on') || (field('textarea') ? 'its words are “' + field('textarea').value + '”, the keyboard is ' + (U.hasClass(document.body, 'kb-on') ? 'there' : 'gone') : 'the note is closed'); }],
      ['a dialog with a name half typed', function () {
        t.launch('todo')['do']('ask', function () { ui.prompt('OW name', { value: '' }, function () { bad.push('the lock pressed OK'); }); }).wait(400)['do']('half a name', function () { type(field('input'), 'OW half'); });
      }, function () { return ui.hasOverlay() && field('input') && field('input').value === 'OW half' || 'the dialog is gone'; }],
      ['a timer', function () {
        D.put(t, 'clock', 'timer', function () { was = Date.now() + 7 * MIN; return { state: 'run', total: 10 * MIN, end: was, remain: 0 }; });
        t.launch('clock', { tab: 'timer' }).wait(300);
      }, function () { var x = KOS.kv('clock').peek('timer', {}); return KOS.shell.current === 'clock' && x.state === 'run' && x.end === was && /^[67] min$/.test(txt('.clk-big')) || JSON.stringify(x) + ' ' + txt('.clk-big'); }],
      ['a line half drawn', function () {
        K.put(t, 'sketch', 'items', []);
        t.launch('sketch').tap('New sketch').until(function () { return !!field('.sk-wrap canvas'); }, 'the paper')['do']('half a line', function () {
          var cv = L().querySelectorAll('.sk-wrap canvas')[1], r = cv.getBoundingClientRect();
          half = Math.round(Math.min(200, r.height / 2)); // (the paper is lower at the largest text)
          ST.mouse(cv, 'mousedown', r.left + 40, r.top + half);
          for (var x = 60; x <= 200; x += 20) ST.mouse(cv, 'mousemove', r.left + x, r.top + half);
          was = cv;
        });
      }, function () {
        var cv = L().querySelectorAll('.sk-wrap canvas')[1];
        if (cv !== was) return 'the drawing is closed';
        var rt = ui.canvasRatio(), d = ui.imageData(cv.getContext('2d'), Math.round(100 * rt), Math.round(half * rt) - 3, 1, 7).data, ink = 0;
        for (var i = 3; i < d.length; i += 4) ink += d[i]; // (a line one point thick: its paper can begin between two)
        return ink > 0 || 'the half line is gone';
      }]
    ];
  }

  T('Locked and opened ten times fast, with a note, a dialog, a timer or a drawing under way: the page that was there, as it was', function (t) {
    K.save(t, ['notes/items', 'clock/timer', 'sketch/items']);
    U.each(underWay(t), function (u) {
      u[1]();
      look(t, u[0] + ', before', u[2]);
      t.step('ten times', function (done) {
        var n = 0;
        pictures();
        (function again() {
          lock(true, ++n);
          setTimeout(function () { lock(false); if (n < 10) return setTimeout(again, 35); setTimeout(done, 700); }, n % 3 ? 25 : 140);
        })();
      });
      look(t, u[0] + ': the lock picture', function () { return cover() === 0 || cover() + ' left over the page'; });
      look(t, u[0] + ', after ten locks', u[2]);
      // and one long one, opened again by a finger alone
      t['do']('once more', function () { lock(true, 99); }).until(function () { return cover() === 1; }, 'the lock picture')['do']('open', function () { lock(false); });
      look(t, u[0] + ', after a long one', function () { return cover() === 0 && u[2](); });
      t['do']('as it was', function () { KOS.url = realUrl; });
      clean(t);
    });
    kernelHas(t, 'the note that was being written', 'notes/items', function (v) { return v && v[0] && v[0].body.indexOf('OW words') >= 0 || JSON.stringify(v).slice(0, 100); });
    kernelHas(t, 'the line half drawn', 'sketch/items', function (v) { return v && v.length === 1 && v[0].strokes.length === 1 && v[0].strokes[0].p.length >= 8 || JSON.stringify(v).slice(0, 100); });
    K.restore(t);
  }, { timeout: 150000 });

  // ------------------------------------------------------------ the answer that stops half way

  T('Gemini’s answer stops half way (the Wi-Fi, the service, a stop without a word): a message, and the words so far stay', function (t) {
    var ENDS = [
      ['the service goes away', function (n) { return n > 1 ? null : { text: 'OW the words so far', length: 20 }; }, true],
      ['an error in the middle', function (n) { return n > 1 ? { text: '', length: 20, done: true, error: 'The connection was lost.' } : { text: 'OW the words so far', length: 20 }; }]
    ];
    K.save(t, ['gemini/convos']);
    t.api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (d) { return d && d.set === true; });
    U.each(ENDS, function (e) {
      var n = 0;
      world(t, e[0], [{ re: /^POST \/api\/ai\/chat/, data: { id: 'ow1' } }, { re: /^DELETE \/api\/ai\/jobs/, data: { ok: true } }]);
      t['do']('its answers', function () {
        n = 0;
        var api = KOS.api;
        KOS.api = function (m, p, b, cb, o) {
          if (m !== 'GET' || p.indexOf('/api/ai/jobs/') !== 0) return api(m, p, b, cb, o);
          var d = e[1](++n);
          setTimeout(function () { cb(d ? null : new Error('The KindleOS service is not running'), d, d ? 200 : 0); }, 40);
          return null;
        };
      });
      t.launch('gemini').tap('New chat').type('Message Gemini…', 'OW tell me').tap('Send');
      look(t, e[0] + ': the words come', function () { return ST.textIn().indexOf('OW the words so far') >= 0 || ST.textIn().slice(-100); }, 8000);
      look(t, e[0] + ': a message', function () { return /lost|not running|stopped|error/i.test(ST.textIn()) && !ST['find']('Stop') || ST.textIn().slice(-120); }, 20000);
      look(t, e[0] + ': the words stay', function () { return ST.textIn().indexOf('OW the words so far') >= 0 || 'gone: ' + ST.textIn().slice(-100); });
      t.back().wait(400).tap('OW tell me').wait(500);
      look(t, e[0] + ': opened again', function () { return ST.textIn().indexOf('OW the words so far') >= 0 || 'gone: ' + ST.textIn().slice(-100); });
      world(t, 'as it is', []);
      clean(t);
    });
    t.api('DELETE', '/api/secrets/gemini', null, function () { return true; });
    K.restore(t);
  }, { timeout: 120000 });

  T('Claude’s answer, and the computer goes to sleep: it says so, the words stay, and it goes on when the computer is back', function (t) {
    var asked = 0;
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, s) { return s === 200 || 'pairing answered ' + s; });
    t.launch('claude').until(function () { return !!field('.composer textarea, .composer input'); }, 'the chat', 12000).wait(800)
      ['do']('ask', function () { type(field('.composer textarea, .composer input'), 'OW hello'); ST['find']('Send').click(); });
    look(t, 'the answer', function () { var l = document.querySelectorAll('#view .cl-pane .msg.ai'); return l.length > 0 && ST.norm(l[l.length - 1].textContent).length > 12 && ST.textIn().indexOf('OW hello') >= 0; }, 15000);
    t['do']('the words', function () { asked = ST.textIn(field('.cl-pane')).length; });
    t.api('POST', '/api/settings', { claude: { bridge: 'http://127.0.0.1:1' } }, function (d, s) { return s === 200; });
    look(t, 'the computer is asleep', function () { return /doesn’t answer/.test(txt('.bar-t small')) || txt('.bar-t small'); }, 12000);
    look(t, 'the words so far', function () { return ST.textIn().indexOf('OW hello') >= 0 && ST.textIn(field('.cl-pane')).length >= asked - 20 || 'gone: ' + ST.textIn().slice(0, 100); });
    t['do']('another question meanwhile', function () { ST.toasts.length = 0; type(field('.composer textarea, .composer input'), 'OW are you there?'); ST['find']('Send').click(); });
    look(t, 'a question to a sleeping computer', function () {
      var f = field('.composer textarea, .composer input');
      return (ST.toasts.length > 0 || ui.hasOverlay() || /couldn’t|can’t|not sent|offline/i.test(ST.textIn(field('.cl-pane')))) && (f && f.value === 'OW are you there?' || ST.textIn().indexOf('OW are you there?') >= 0) || 'said: ' + ST.toasts.map(function (x) { return x.text; }).join() + '; the question is ' + (f && f.value ? 'kept' : 'gone');
    }, 9000);
    t['do']('no dialog', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); });
    t.api('POST', '/api/settings', { claude: { bridge: ST.fixtures } }, function (d, s) { return s === 200; });
    look(t, 'the computer is back', function () { return /^selftest-pc/.test(txt('.bar-t small')) && ST.textIn().indexOf('OW hello') >= 0 || txt('.bar-t small'); }, 15000);
    clean(t);
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
  }, { timeout: 120000 });
})();

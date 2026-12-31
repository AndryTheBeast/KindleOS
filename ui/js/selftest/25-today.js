/* Today: the daily page (ui/js/apps/today.js). Every section, empty and
 * with data, every row and link, the ticks, the live updates and Find.
 *
 * Also defines ST.kit, small helpers the suites 25 to 29 share (tap anything
 * by a function, seed and put back kv data, simulate a failing kernel call).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;

  // ------------------------------------------------------------ the kit

  var K = ST.kit = ST.kit || {};
  function vis(el) { return !!el && document.body.contains(el) && (el.offsetWidth > 0 || el.offsetHeight > 0); }
  K.vis = vis;
  K.norm = function (s) { return ST.norm(s); };
  K.all = function (css, root) {
    var l = (root || ST.layer()).querySelectorAll(css), out = [];
    for (var i = 0; i < l.length; i++) if (vis(l[i])) out.push(l[i]);
    return out;
  };
  K.one = function (css, root) { return K.all(css, root)[0] || null; };
  K.text = function (css, root) { var el = K.one(css, root); return el ? ST.norm(el.textContent) : null; };
  // a list row on the top layer, by its title (exact, or a RegExp)
  K.row = function (title, root) {
    var rows = K.all('.row', root);
    for (var i = 0; i < rows.length; i++) {
      var t = rows[i].querySelector('.r-title');
      var s = t ? ST.norm(t.textContent) : '';
      if (title instanceof RegExp ? title.test(s) : s === ST.norm(title)) return rows[i];
    }
    return null;
  };
  K.sub = function (row) { var s = row && row.querySelector('.r-sub'); return s ? ST.norm(s.textContent) : ''; };
  K.titles = function (root) {
    var out = [];
    U.each(K.all('.row .r-title', root), function (el) { out.push(ST.norm(el.textContent)); });
    return out;
  };
  // tap what fn() returns, once it is on screen
  K.pick = function (t, what, fn) {
    return t.step('tap ' + what, function (done) {
      var end = Date.now() + 6000;
      (function poll() {
        var el = null;
        try { el = fn(); } catch (e) { el = null; }
        if (el && vis(el)) {
          if (el.disabled) return done('tap ' + what + ': it is disabled');
          el.click();
          return setTimeout(function () { done(); }, 200);
        }
        if (Date.now() > end) return done('tap ' + what + ': not on screen (screen: ' + ST.textIn().slice(0, 160) + ')');
        setTimeout(poll, 120);
      })();
    });
  };
  K.isApp = function (t, id) {
    return t.until(function () { return KOS.shell.current === id; }, id + ' is open (now: ' + KOS.shell.current + ')');
  };
  // kv: what the app keeps in localStorage and the kernel, together
  K.put = function (t, app, key, value) {
    return t.step('put ' + app + '/' + key, function (done) {
      KOS.kv(app).put(key, value, function (err) { done(err ? 'put ' + app + '/' + key + ': ' + err.message : null); });
    });
  };
  // the kernel only (as if another device had changed it)
  K.putKernel = function (t, app, key, value) {
    return t.step('put on the kernel ' + app + '/' + key, function (done) {
      KOS.api('PUT', '/api/kv/' + app + '/' + key, JSON.stringify(value), function (err) {
        done(err ? 'put ' + app + '/' + key + ': ' + err.message : null);
      }, { raw: true });
    });
  };
  K.set = function (t, patch) {
    return t.step('settings ' + JSON.stringify(patch).slice(0, 80), function (done) {
      KOS.settings.set(U.clone(patch), function (err) { done(err ? 'settings: ' + err.message : null); });
    });
  };
  // Saves kv keys and settings before a test changes them; restore() puts
  // them back. A test that failed half way is put back by the next one.
  var saved = null;
  K.save = function (t, keys, settings) {
    K.restore(t);
    return t.step('save the data this test changes', function (done) {
      var s = { kv: {}, settings: {} }, n = keys.length;
      U.each(settings || [], function (p) { s.settings[p] = U.clone(KOS.settings.get(p, null)); });
      if (!n) { saved = s; return done(); }
      U.each(keys, function (k) {
        KOS.get('/api/kv/' + k, function (err, v) {
          s.kv[k] = err ? null : (v === undefined ? null : v);
          if (--n === 0) { saved = s; done(); }
        });
      });
    });
  };
  // What a test added inside a setting (live.folder) isn't in what was kept of it: settings are merged, so it is
  // said by name that it goes. (Left switched off by the Top bar's test, "Files from your computer"
  // was missing in the bar for the suites after it: seen on the Kindle, 30 Dec 2026.)
  function backTo(was, now) {
    if (!was || !now || typeof was !== 'object' || typeof now !== 'object' || was instanceof Array || now instanceof Array) return was;
    var out = {}, k;
    for (k in now) if (now.hasOwnProperty(k) && !was.hasOwnProperty(k)) out[k] = null;
    for (k in was) if (was.hasOwnProperty(k)) out[k] = backTo(was[k], now[k]);
    return out;
  }
  K.timeShift = 0; // ms a test moved KOS.time forward
  K.restore = function (t) {
    return t.step('put the data back', function (done) {
      if (K.timeShift) { KOS.time.offsetMs -= K.timeShift; K.timeShift = 0; }
      if (!saved) return done();
      var s = saved, n = 0, errs = [];
      saved = null;
      var patch = null;
      for (var p in s.settings) {
        if (!s.settings.hasOwnProperty(p)) continue;
        patch = patch || {};
        var parts = p.split('.'), cur = patch;
        for (var i = 0; i < parts.length - 1; i++) { cur[parts[i]] = cur[parts[i]] || {}; cur = cur[parts[i]]; }
        cur[parts[parts.length - 1]] = backTo(s.settings[p], KOS.settings.get(p, null));
      }
      function one(err) { if (err) errs.push(err.message); if (--n === 0) done(errs.length ? 'putting back: ' + errs.join(', ') : null); }
      var keys = [];
      for (var k in s.kv) if (s.kv.hasOwnProperty(k)) keys.push(k);
      n = keys.length + (patch ? 1 : 0);
      if (!n) return done();
      U.each(keys, function (key) {
        var a = key.split('/');
        KOS.kv(a[0]).put(a[1], s.kv[key], one);
      });
      if (patch) KOS.settings.set(patch, one);
    });
  };
  K.pending = function () { return !!saved; };
  // A kernel call that fails (no network): KOS.get for paths starting with
  // one of these answers with an error, or with a given answer.
  var realGet = KOS.get, fakes = [];
  K.fake = function (t, prefix, err, data, delay) {
    return t['do']('the kernel answers ' + prefix + ' with ' + (err ? 'an error' : 'a given answer') + (delay ? ' after ' + delay + ' ms' : ''), function () {
      fakes.push({ prefix: prefix, err: err, data: data, delay: delay || 60 });
      KOS.get = function (path, cb, opts) {
        for (var i = fakes.length - 1; i >= 0; i--) {
          var f = fakes[i];
          if (path.indexOf(f.prefix) === 0) {
            if (f.data === undefined && !f.err) {
              // the real answer, late
              (function (d) { realGet(path, function (e, v, st) { setTimeout(function () { cb(e, v, st); }, d); }, opts); })(f.delay);
              return null;
            }
            setTimeout(function () { cb(f.err ? new Error(f.err) : null, f.err ? null : U.clone(f.data), f.err ? 0 : 200); }, f.delay);
            return null;
          }
        }
        return realGet(path, cb, opts);
      };
    });
  };
  K.unfake = function (t) {
    return t['do']('the kernel answers again', function () { fakes = []; KOS.get = realGet; });
  };
  // the icon an element shows (compared as the browser draws it)
  // (a picture moved by a pixel to its row's middle is still that picture: the week's get a style
  // of their own for it, and “day 3 should show rain” said nothing about what was wrong, 28 Dec 2026)
  K.iconIs = function (el, name) {
    var d = document.createElement('div'), c;
    d.innerHTML = KOS.icon(name);
    if (!el) return false;
    if (el.innerHTML === d.innerHTML) return true;
    c = el.cloneNode(true);
    U.each(c.querySelectorAll('svg'), function (s) { s.removeAttribute('style'); });
    return c.innerHTML === d.innerHTML;
  };
  K.ymd = function (days) { var d = KOS.time.now(); d.setDate(d.getDate() + (days || 0)); return U.ymd(d); };
  K.hm = function (d) { return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); };
  // uncaught errors (a callback that threw) while a test runs
  K.errors = [];
  window.addEventListener('error', function (e) {
    K.errors.push((e.message || 'error') + ' at ' + (e.filename || '?').replace(/^.*\//, '') + ':' + (e.lineno || '?'));
  }, false);
  K.noErrors = function (t, re) {
    var since = 0;
    t['do']('note the errors so far', function () { since = K.errors.length; });
    return { check: function () {
      return t.ok(function () {
        for (var i = since; i < K.errors.length; i++) if (!re || re.test(K.errors[i])) throw new Error('an error was thrown: ' + K.errors[i]);
        return true;
      }, 'no error was thrown');
    } };
  };

  // ------------------------------------------------------------ Today

  var T = function (name, fn, o) { ST.test('Today', name, fn, o); };
  // the journal row's title carries the mood (“Written · Great”): one control
  ST.alike('today', /^Written( · .+)?$/, 'the journal row, written');
  var KEYS = ['weather/last', 'calendar/events', 'calendar/feedEvents', 'todo/items', 'habits/items', 'journal/entries', 'focus/log', 'highlights/cards'];
  var NOLOC = { name: '', lat: 0, lon: 0 };

  // rows made from the test's own data count as one control each kind
  ST.alike('today', /^(!!? )?ST event /, 'an event row');
  ST.alike('today', /^(!!? )?ST task /, 'a task row');
  ST.alike('today', /^tick (!!? )?ST task /, 'a task’s tick');
  ST.alike('today', /^ST habit /, 'a habit row');
  ST.alike('today', /^tick ST habit /, 'a habit’s tick');
  // the same rows when their text is not one of ours (made by another suite)
  ST.alike('today', /^an item in Schedule$/, 'an event row');
  ST.alike('today', /^an item in Tasks$/, 'a task row');
  ST.alike('today', /^an item’s tick in Tasks$/, 'a task’s tick');
  ST.alike('today', /^an item in Habits$/, 'a habit row');
  ST.alike('today', /^an item’s tick in Habits$/, 'a habit’s tick');

  function sec(name) {
    var l = K.all('.td-sec');
    for (var i = 0; i < l.length; i++) if (ST.norm(l[i].textContent) === name) return l[i];
    return null;
  }
  function empty(t) {
    K.put(t, 'weather', 'last', null);
    K.put(t, 'calendar', 'events', []);
    K.put(t, 'calendar', 'feedEvents', []);
    K.put(t, 'todo', 'items', []);
    K.put(t, 'habits', 'items', []);
    K.put(t, 'journal', 'entries', {});
    return K.put(t, 'focus', 'log', []);
  }
  // What an app holds, emptied (Today's screen stays as it is until it
  // redraws), so the app opened from a row doesn't show the test's data:
  // those would be that app's controls, made from data it never tests.
  var EMPTY = { 'calendar/events': [], 'calendar/feedEvents': [], 'todo/items': [], 'habits/items': [], 'journal/entries': {}, 'focus/log': [] };
  function emptied(t, keys) {
    U.each(keys || [], function (k) { var a = k.split('/'); K.put(t, a[0], a[1], EMPTY[k]); });
    return t;
  }
  // tap, the app opens on top, Back comes back to Today
  function opens(t, what, tapper, app, clear) {
    // (found before the data goes: a new minute between the two draws Today
    // again, and the row the finger is on its way to is gone)
    var row = null;
    if (clear) t.until(function () { row = typeof tapper === 'function' ? tapper() : ST.find(tapper); return !!row; }, what + ' is there');
    emptied(t, clear);
    if (clear) t['do']('tap ' + what, function () { ST.lastAction = Date.now(); row.click(); });
    else if (typeof tapper === 'function') K.pick(t, what, tapper);
    else t.tap(tapper);
    K.isApp(t, app);
    t.back();
    return t.until(function () { return KOS.shell.current === 'today' && !!sec('Weather'); }, 'Back returns to Today');
  }
  function rowSub(title, want) {
    return function () {
      var r = K.row(title);
      if (!r) throw new Error('no row ' + title);
      var s = K.sub(r);
      if (want instanceof RegExp ? !want.test(s) : s !== want) throw new Error('row ' + title + ' says “' + s + '”, expected “' + want + '”');
      return true;
    };
  }

  T('An empty day: every section says so, and each opens its app', function (t) {
    K.save(t, KEYS, ['location']);
    // no city first, and time for a forecast already on its way to land, so
    // emptying the data comes after it
    K.set(t, { location: NOLOC });
    t.wait(1500);
    empty(t);
    t.launch('today')
      .see('Set your city')
      .see('Nothing scheduled today').see('Nothing due today').see('No habits yet')
      .see('Not written yet').see('No focus yet').see(KOS.settings.get('textScale') > 1 ? '25 minutes each' : 'A session is 25 minutes')
      .ok(function () { return ST.norm(K.text('.td-date')) === ST.dateLong(); }, 'the date is today’s')
      .ok(function () { return ST.greets(K.text('.td-greet'), 'Ada'); }, 'the greeting has the owner’s name')
      .ok(rowSub('Not written yet', KOS.journalUtil.promptFor(K.ymd(0))), 'the journal row shows today’s prompt')
      .ok(function () {
        var q = KOS.widgets.quoteOfTheDay();
        return K.text('.td-quote .td-q') === '“' + q[0] + '”' && K.text('.td-quote .td-a') === (q[1] || 'Quote of the day');
      }, 'the quote of the day ends the page')
      // the weather can't be fetched without a city: the row stays
      .wait(1500).see('Set your city');
    opens(t, 'Set your city…', 'Set your city', 'weather');
    opens(t, 'Nothing scheduled today', 'Nothing scheduled today', 'calendar');
    opens(t, 'Nothing due today', 'Nothing due today', 'todo');
    opens(t, 'No habits yet', 'No habits yet', 'habits');
    opens(t, 'Not written yet', 'Not written yet', 'journal');
    opens(t, 'No focus yet', 'No focus yet', 'focus');
    opens(t, 'Start', 'Start', 'focus');
    K.restore(t);
  });

  T('Every section title opens its app', function (t) {
    t.launch('today').until(function () { return !!sec('Reading') && !!sec('Highlights'); }, 'Reading and Highlights are shown (the simulator has books and highlights)');
    U.each([['Weather', 'weather'], ['Schedule', 'calendar'], ['Tasks', 'todo'], ['Habits', 'habits'], ['Journal', 'journal'],
      ['Focus', 'focus'], ['Reading', 'library'], ['Highlights', 'highlights']], function (s) {
      opens(t, 'the ' + s[0] + ' title', function () { return sec(s[0]); }, s[1]);
    });
    t.ok(function () {
      var h = K.all('.td-sec .td-hit');
      return h.length === 8 && h[0].offsetHeight > sec('Weather').offsetHeight;
    }, 'each title has a tap area taller than itself');
  });

  T('Weather: today’s forecast, fetched, and the saved one when offline', function (t) {
    K.save(t, KEYS, ['location']);
    K.put(t, 'weather', 'last', null);
    t.launch('today')
      .until(function () { return !!K.row(/^16° Partly cloudy$/); }, 'Today fetched the forecast (16° Partly cloudy)')
      .ok(rowSub(/^16° Partly cloudy$/, 'Lisbon · 18° / 8°'), 'place, high and low (no rain today)')
      .ok(function () { return K.iconIs(K.row(/^16°/).querySelector('.r-ic'), 'cloud-sun'); }, 'the forecast’s icon')
      .kv('weather', 'last', function (v) { return !!v && v.place === 'Lisbon' && Math.round(v.temp) === 16; });
    opens(t, 'the forecast', /^16° Partly cloudy$/, 'weather');
    // offline: the last forecast saved, with rain and an icon it doesn't know
    K.fake(t, '/api/weather', 'No connection (self-test)');
    K.set(t, { location: { name: 'Oslo', lat: 59.91, lon: 10.75 } });
    K.put(t, 'weather', 'last', { place: 'Oslo', temp: 3.6, text: 'Snow', icon: 'nope', daily: [{ max: 5.4, min: -2.6, rain: 40 }] });
    t.launch('today')
      .until(function () { return !!K.row(/^4° Snow$/); }, 'the saved forecast is shown')
      .ok(rowSub(/^4° Snow$/, 'Oslo · 5° / −3° · 40% rain'), 'place, high, low and rain')
      .ok(function () { return K.iconIs(K.row(/^4° Snow$/).querySelector('.r-ic'), 'cloud'); }, 'an unknown icon shows a cloud')
      .wait(1200).ok(function () { return !!K.row(/^4° Snow$/); }, 'it stays (the fetch failed)');
    opens(t, 'the saved forecast', /^4° Snow$/, 'weather');
    K.put(t, 'weather', 'last', { temp: 21, text: 'Clear', icon: 'sun' });
    t.launch('today')
      .until(function () { return !!K.row(/^21° Clear$/); }, 'a forecast without place or days')
      .ok(function () { return !K.row(/^21° Clear$/).querySelector('.r-sub') && K.iconIs(K.row(/^21° Clear$/).querySelector('.r-ic'), 'sun'); }, 'no subtitle, the sun icon');
    opens(t, 'that forecast', /^21° Clear$/, 'weather');
    // the page has been under another one: a newer forecast still comes to it (31 Dec 2026: never again after the first Back)
    K.put(t, 'weather', 'last', { temp: 9, text: 'Fog', icon: 'fog' })['do']('a look, as each minute has', function () { KOS.events.emit('shown'); })
      .until(function () { return !!K.row(/^9° Fog$/) || 'the row says ' + (K.titles ? K.titles().slice(0, 1) : '?'); }, 'after Back a new forecast is on the page by itself', 6000);
    // another city's is not yours
    K.put(t, 'weather', 'last', { place: 'Lisbon', temp: 16, text: 'Clear', icon: 'sun' });
    t.launch('today').see('The forecast needs Wi-Fi').ok(function () { return !K.row(/^16°/); }, 'not Lisbon’s for Oslo');
    K.set(t, { location: NOLOC });
    t.launch('today').see('Set your city');
    K.unfake(t);
    K.restore(t);
  });

  T('One field: a task, an event, a note; the message says what it became, and Undo takes it back', function (t) {
    var F = null;
    K.save(t, KEYS.concat(['notes/items']), []);
    K.put(t, 'todo', 'items', []);
    K.put(t, 'calendar', 'events', []);
    K.put(t, 'notes', 'items', []);
    t.launch('today')['do']('its field', function () { F = K.one('.td-add input').getAttribute('placeholder'); });
    function add(text) { return t['do']('type ' + text, function () { var i = K.one('.td-add input'); i.value = text; K.one('.td-add button').click(); }); }
    add('   ').wait(300).kv('todo', 'items', function (v) { return v && !v.length; });
    add('st buy milk')
      .toast('Task added')
      .until(function () { return !!K.row('St buy milk'); }, 'it is under Tasks')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && v[0].text === 'St buy milk' && v[0].due === '' && v[0].list === 'Personal' || JSON.stringify(v); })
      .tap({ text: 'Undo', 'in': '#toast' })
      .until(function () { return !K.row('St buy milk'); }, 'gone again')
      .kv('todo', 'items', function (v) { return v && !v.length; });
    add('! st call the bank tomorrow')
      .toast('Task: Tomorrow')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && v[0].text === 'St call the bank' && v[0].priority === 1 && v[0].due === K.ymd(1) || JSON.stringify(v); });
    add('st dentist today 23:30-23:50')
      .toast('Event: Today, ')
      .until(function () { return !!K.row('St dentist'); }, 'it is in the Schedule')
      .kv('calendar', 'events', function (v) { var e = v && v[0]; return e && v.length === 1 && e.title === 'St dentist' && e.date === K.ymd(0) && e.time === '23:30' && e.end === '23:50' && !e.allDay && e.repeat === 'none' || JSON.stringify(v); });
    add('note: st the blue door')
      .toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].title === 'St the blue door' && v[0].body === 'st the blue door' || JSON.stringify(v); })
      // a row opens the thing itself; Back is Today again
      .tap(/^St dentist$/)
      .until(function () { var e = K.one('.cal-vtitle'); return KOS.shell.current === 'calendar' && !!e && e.textContent === 'St dentist'; }, 'the event itself')
      .back()
      .until(function () { return KOS.shell.current === 'today'; }, 'Today again')
      .ok(function () { return K.one('.td-add input').getAttribute('placeholder') === F; }, 'its field too');
    K.restore(t);
  });

  T('Schedule: today’s events, all-day first, past ones dimmed, subscriptions too', function (t) {
    var today = K.ymd(0), now = '';
    K.save(t, KEYS, []);
    t.until(function () { return KOS.time.now().getSeconds() < 55; }, 'not the last seconds of a minute', 9000)
      ['do']('now', function () { now = K.hm(KOS.time.now()); });
    function seed() {
    K.put(t, 'calendar', 'events', [
      { id: 'st-e1', title: 'ST event late dinner', date: today, time: '23:58', end: '23:59', allDay: false, repeat: 'none', location: 'Home' },
      { id: 'st-e2', title: 'ST event early call', date: today, time: '00:00', end: '00:01', allDay: false, repeat: 'none', location: '' },
      { id: 'st-e3', title: 'ST event fair', date: today, time: '', end: '', allDay: true, repeat: 'none', location: 'Lisbon Expo' },
      { id: 'st-e4', title: 'ST event weekly class', date: K.ymd(-7), time: '12:00', end: '', allDay: false, repeat: 'weekly', location: '' },
      { id: 'st-e5', title: 'ST event tomorrow', date: K.ymd(1), time: '09:00', end: '10:00', allDay: false, repeat: 'none', location: '' },
      { id: 'st-e6', title: '', date: today, time: '', end: '', allDay: true, repeat: 'none', location: '' }
    ]);
    K.put(t, 'calendar', 'feedEvents', [{ id: 'st-f1', title: 'ST event feed match', date: today, time: '20:00', end: '21:00', allDay: false, feed: 'f1' }]);
    }
    seed();
    t.launch('today')
      .see('ST event fair')
      .ok(function () {
        var got = [];
        U.each(K.all('.td-ev .r-title'), function (el) { got.push(ST.norm(el.textContent)); });
        var want = ['ST event fair', 'Untitled', 'ST event early call', 'ST event weekly class', 'ST event feed match', 'ST event late dinner'];
        if (got.join('|') !== want.join('|') && got.join('|') !== ['Untitled', 'ST event fair'].concat(want.slice(2)).join('|')) throw new Error('order: ' + got.join(', '));
        return true;
      }, 'today’s events (yours, repeating and subscribed), all-day first then by time; not tomorrow’s')
      .ok(rowSub('ST event fair', 'All day · Lisbon Expo'), 'an all-day event with its place')
      .ok(rowSub('ST event late dinner', KOS.time.clock(new Date(2000, 0, 1, 23, 58)) + ' – ' + KOS.time.clock(new Date(2000, 0, 1, 23, 59)) + ' · Home'), 'a timed event: start – end · place')
      .ok(rowSub('ST event weekly class', KOS.time.clock(new Date(2000, 0, 1, 12, 0))), 'a start time alone')
      .ok(function () {
        return K.iconIs(K.row('ST event fair').querySelector('.r-ic'), 'sun') &&
          K.iconIs(K.row('ST event early call').querySelector('.r-ic'), 'clock');
      }, 'all-day events have a sun, timed ones a clock')
      .ok(function () {
        function past(title) { return U.hasClass(K.row(title), 'past'); }
        if (past('ST event fair')) throw new Error('an all-day event is dimmed');
        if (past('ST event early call') !== ('00:01' < now)) throw new Error('early call: past is ' + past('ST event early call') + ' at ' + now);
        if (past('ST event weekly class') !== ('12:00' < now)) throw new Error('weekly class: past is wrong at ' + now);
        if (past('ST event late dinner') !== ('23:59' < now)) throw new Error('late dinner: past is wrong at ' + now);
        return true;
      }, 'events that ended are dimmed, the others not');
    opens(t, 'an event', 'ST event late dinner', 'calendar', ['calendar/events', 'calendar/feedEvents']);
    U.each([['a subscribed event', 'ST event feed match'], ['an untitled event', 'Untitled']], function (o) {
      seed();
      t.launch('today').see(o[1]);
      opens(t, o[0], o[1], 'calendar', ['calendar/events', 'calendar/feedEvents']);
    });
    K.restore(t);
  });

  T('Tasks: overdue, today and undated, in order; ticked from Today and saved', function (t) {
    var today = K.ymd(0);
    K.save(t, KEYS, []);
    K.put(t, 'todo', 'items', [
      { id: 'st-t4', text: 'ST task read a chapter', done: false, due: '', priority: 0, list: 'Personal', created: 4 },
      { id: 'st-t3', text: 'ST task water plants', done: false, due: today, priority: 1, list: '', created: 3 },
      { id: 'st-t2', text: 'ST task call the bank', done: false, due: today, priority: 2, list: 'Personal', created: 2 },
      { id: 'st-t1', text: 'ST task pay the bill', done: false, due: K.ymd(-1), priority: 0, list: 'Home', created: 1 },
      { id: 'st-t5', text: 'ST task next week', done: false, due: K.ymd(5), priority: 2, list: '', created: 5 },
      { id: 'st-t6', text: 'ST task done yesterday', done: true, doneAt: K.ymd(-1), due: '', priority: 0, list: '', created: 6 },
      { id: 'st-t7', text: 'ST task done today', done: true, doneAt: today, due: '', priority: 0, list: '', created: 0 }
    ]);
    t.launch('today')
      .see('ST task read a chapter')
      .ok(function () {
        var got = [];
        U.each(K.all('.row .r-title'), function (el) { var s = ST.norm(el.textContent); if (/ST task/.test(s)) got.push(s); });
        var want = ['ST task pay the bill', '!! ST task call the bank', '! ST task water plants', 'ST task read a chapter', 'ST task done today'];
        if (got.join('|') !== want.join('|')) throw new Error('got ' + got.join(', '));
        return true;
      }, 'overdue, due today (by priority), undated, then done today; not future or done before')
      .ok(rowSub('ST task pay the bill', 'Overdue since ' + U.parseYmd(K.ymd(-1)).getDate() + ' ' + KOS.time.MONTHS[U.parseYmd(K.ymd(-1)).getMonth()].slice(0, 3) + ' · Home'), 'overdue, with its list')
      .ok(rowSub('!! ST task call the bank', 'Today · Personal'), 'due today')
      .ok(rowSub('! ST task water plants', 'Today'), 'due today, no list')
      .ok(rowSub('ST task read a chapter', 'Personal'), 'undated')
      .ok(function () {
        var r = K.row('ST task done today');
        return U.hasClass(r, 'done') && U.hasClass(r.querySelector('.check'), 'on');
      }, 'a task done today is struck and ticked')
      // tick, untick
      .tap('tick ST task read a chapter')
      .ok(function () { var r = K.row('ST task read a chapter'); return U.hasClass(r, 'done') && U.hasClass(r.querySelector('.check'), 'on'); }, 'the row is struck')
      .kv('todo', 'items', function (v) { var it = v.filter(function (x) { return x.id === 'st-t4'; })[0]; return it.done === true && it.doneAt === today; })
      .tap('tick ST task read a chapter')
      .ok(function () { return !U.hasClass(K.row('ST task read a chapter'), 'done'); }, 'not struck again')
      .kv('todo', 'items', function (v) { var it = v.filter(function (x) { return x.id === 'st-t4'; })[0]; return it.done === false && it.doneAt === ''; })
      // Undo puts the tick back, and Today draws the row again
      .tap('tick ST task read a chapter')
      .toast('Done')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { var it = v.filter(function (x) { return x.id === 'st-t4'; })[0]; return it.done === false && it.doneAt === '' || JSON.stringify(it); })
      .until(function () { var r = K.row('ST task read a chapter'); return !!r && !U.hasClass(r, 'done') && !U.hasClass(r.querySelector('.check'), 'on'); }, 'Undo: not struck, not ticked')
      .tap('tick ST task done today')
      .kv('todo', 'items', function (v) { var it = v.filter(function (x) { return x.id === 'st-t7'; })[0]; return it.done === false; })
      .kv('todo', 'items', function (v) { return v.length === 7; })
      // a task removed elsewhere meanwhile
      ['do']('the bill is removed in To-Do', function () {
        KOS.kv('todo').put('items', KOS.kv('todo').peek('items', []).filter(function (x) { return x.id !== 'st-t1'; }));
      })
      .tap('tick ST task pay the bill')
      .toast('That task was removed')
      .kv('todo', 'items', function (v) { return v.length === 6 && !v.filter(function (x) { return x.id === 'st-t1'; }).length; });
    opens(t, 'a task', '!! ST task call the bank', 'todo', ['todo/items']);
    // more than six: the rest behind one row
    t['do']('nine tasks', function () {
      var l = [];
      for (var i = 1; i <= 9; i++) l.push({ id: 'st-m' + i, text: 'ST task number ' + i, done: false, due: '', priority: 0, list: '', created: i });
      KOS.kv('todo').put('items', l);
    });
    t.launch('today')
      .see('ST task number 6').notSee('ST task number 7')
      .see('3 more')
      .ok(rowSub('3 more', 'Open To-Do to see them all'), 'the “more” row');
    opens(t, '3 more', '3 more', 'todo', ['todo/items']);
    K.restore(t);
  });

  T('A fact stays whole on its line at the largest size: “6-day streak” isn’t broken at its hyphen', function (t) {
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif' });
    t.launch('today')['do']('the text as large as on the whole screen', ST.fullText)
      .step('three facts in a narrow place', function (done) {
        var box = document.createElement('div'), bad = [], w, i, l;
        ST.layer().appendChild(box);
        box.appendChild(KOS.ui.row({ title: 'ST', sub: '55%  ·  about 22 days left  ·  6-day streak' }));
        for (w = 370; w <= 640; w += 10) { // (narrower than the longest one, it has to break)
          box.style.width = w + 'px';
          l = box.querySelectorAll('.nb');
          if (l.length !== 3) bad.push(l.length + ' facts');
          for (i = 0; i < l.length; i++) if (l[i].getClientRects().length !== 1) bad.push(l[i].textContent + ' broken at ' + w);
        }
        var text = ST.norm(box.querySelector('.r-sub').textContent);
        if (text !== ST.norm('55%  ·  about 22 days left  ·  6-day streak')) bad.push(text);
        box.parentNode.removeChild(box);
        done(bad.length ? bad.slice(0, 3).join('; ') : null);
      });
    K.restore(t);
  });

  // Settings' card at 140 % with larger targets: "… · FW 5.17.1.0.3" and under it "· KindleOS
  // 0.3.0-dev" (28 Dec 2026). A line of facts with a hyphen in it was built fact by fact, past
  // what keeps a dot with the fact before it and past what lifts a time's colon.
  T('A line of facts with a hyphen in it: no line begins with its dot, and a time in it keeps its colon', function (t) {
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    U.each(['sans', 'serif', 'mono'], function (font) {
      t['do'](font + ' at the largest text', function () { KOS.settings.set('textScale', 1.4); KOS.settings.set('bigTargets', true); KOS.settings.set('font', font); });
      t.launch('today')['do']('the text as large as on the whole screen', ST.fullText)
        .step(font + ': three facts in a narrow place, at every width', function (done) {
          var box = document.createElement('div'), bad = [], w, i, n, at, r, dot, prev, sub;
          ST.layer().appendChild(box);
          box.appendChild(KOS.ui.row({ title: 'ST', sub: 'Today 20:05  \u00b7  about 22 days left  \u00b7  6-day streak' }));
          sub = box.querySelector('.r-sub');
          if (/ \u00b7/.test(sub.textContent)) bad.push('a space that may end a line stands before a dot');
          if (sub.querySelectorAll('.tc').length !== 1) bad.push(sub.querySelectorAll('.tc').length + ' lifted colons in \u201cToday 20:05\u201d');
          if (sub.querySelectorAll('.nb').length !== 3) bad.push(sub.querySelectorAll('.nb').length + ' facts');
          // (from the width where the longest fact has room with its dot: narrower than that, one of the two goes)
          var most = 0, from, nb = sub.querySelectorAll('.nb');
          box.style.width = '700px';
          for (i = 0; i < nb.length; i++) most = Math.max(most, nb[i].getBoundingClientRect().width);
          // (the space and the dot are each as wide as an m in Mono: 1.2 of the letters' size)
          from = Math.ceil(most + (700 - sub.getBoundingClientRect().width) + 1.4 * parseFloat(window.getComputedStyle(sub).fontSize));
          for (w = from; w <= from + 420 && bad.length < 3; w += 10) {
            box.style.width = w + 'px';
            for (i = 0; i < sub.childNodes.length; i++) {
              n = sub.childNodes[i]; at = n.nodeType === 3 ? n.nodeValue.indexOf('\u00b7') : -1;
              if (at < 0) continue;
              r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + 1);
              dot = r.getBoundingClientRect();
              prev = n.previousSibling; while (prev && prev.nodeType !== 1) prev = prev.previousSibling;
              if (!prev) { bad.push('a dot with no fact before it'); continue; }
              prev = prev.getBoundingClientRect();
              if (dot.top > prev.bottom - 2 || dot.left < prev.right - 1) bad.push(font + ', ' + w + ' px wide: a line begins with the dot (the dot at ' + Math.round(dot.left) + ', ' + Math.round(dot.top) + '; the fact before it ends at ' + Math.round(prev.right) + ', ' + Math.round(prev.bottom) + ')');
            }
          }
          box.parentNode.removeChild(box);
          done(bad.length ? bad.slice(0, 3).join('; ') : null);
        });
    });
    K.restore(t);
  });

  T('Habits: streaks, checked in from Today and saved', function (t) {
    var today = K.ymd(0), log = {};
    log[K.ymd(-1)] = true; log[K.ymd(-2)] = true;
    var done = {};
    done[today] = true;
    K.save(t, KEYS, []);
    K.put(t, 'habits', 'items', [
      { id: 'st-h1', name: 'ST habit run', log: log },
      { id: 'st-h2', name: 'ST habit read', log: {} },
      { id: 'st-h3', name: 'ST habit stretch', log: done }
    ]);
    t.launch('today')
      .see('ST habit run')
      .ok(rowSub('ST habit run', '2-day streak'), 'yesterday and the day before: a 2-day streak, still alive')
      .ok(rowSub('ST habit read', 'No streak yet'), 'never done')
      .ok(function () { return U.hasClass(K.row('ST habit stretch').querySelector('.check'), 'on') && K.sub(K.row('ST habit stretch')) === '1-day streak'; }, 'done today: ticked')
      .tap('tick ST habit run')
      .ok(function () { return U.hasClass(K.row('ST habit run').querySelector('.check'), 'on'); }, 'ticked')
      .ok(rowSub('ST habit run', '3-day streak'), 'the streak grows')
      .kv('habits', 'items', function (v) { return v[0].log[today] === true; })
      .tap('tick ST habit run')
      .ok(rowSub('ST habit run', '2-day streak'), 'back to 2')
      .kv('habits', 'items', function (v) { return !v[0].log[today] && v[0].log[K.ymd(-1)] === true; })
      .tap('tick ST habit read')
      .ok(rowSub('ST habit read', '1-day streak'), 'a first day')
      .tap('tick ST habit read')
      .ok(rowSub('ST habit read', 'No streak yet'), 'and undone')
      .kv('habits', 'items', function (v) { return JSON.stringify(v[1].log) === '{}'; })
      // Undo a check-in, then undo taking one back
      .tap('tick ST habit read')
      .toast('Checked in')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('habits', 'items', function (v) { return JSON.stringify(v[1].log) === '{}' || JSON.stringify(v[1]); })
      .until(function () { var r = K.row('ST habit read'); return !!r && !U.hasClass(r.querySelector('.check'), 'on') && K.sub(r) === 'No streak yet'; }, 'Undo: not checked in')
      .tap('tick ST habit stretch')
      .toast('Check-in removed')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('habits', 'items', function (v) { return v[2].log[today] === true || JSON.stringify(v[2]); })
      .until(function () { var r = K.row('ST habit stretch'); return !!r && U.hasClass(r.querySelector('.check'), 'on'); }, 'Undo: checked in again')
      ['do']('the stretch habit is removed in Habits', function () {
        KOS.kv('habits').put('items', KOS.kv('habits').peek('items', []).filter(function (x) { return x.id !== 'st-h3'; }));
      })
      .tap('tick ST habit stretch')
      .toast('That habit was removed')
      .kv('habits', 'items', function (v) { return v.length === 2; });
    opens(t, 'a habit', 'ST habit run', 'habits', ['habits/items']);
    K.restore(t);
  });

  T('Journal: the prompt, a mood alone, the day’s entry', function (t) {
    var today = K.ymd(0);
    function entries(e) { var o = {}; o[today] = e; return o; }
    K.save(t, KEYS, []);
    K.put(t, 'journal', 'entries', entries({ text: '', mood: 3 }));
    t.launch('today').see('Not written yet · Okay')
      .ok(rowSub('Not written yet · Okay', KOS.journalUtil.promptFor(today)), 'a mood but no words: still the prompt');
    opens(t, 'the journal (mood only)', 'Not written yet · Okay', 'journal', ['journal/entries']);
    K.put(t, 'journal', 'entries', entries({ text: '  Walked by\n\n the river today.\tMore later  ', mood: 5 }));
    t.launch('today').see('Written · Great')
      .ok(rowSub('Written · Great', 'Walked by the river today. More later'), 'the entry’s words on one line');
    opens(t, 'the journal (written)', 'Written · Great', 'journal', ['journal/entries']);
    var long = '';
    for (var i = 0; i < 30; i++) long += 'word' + i + ' ';
    K.put(t, 'journal', 'entries', entries({ text: long, mood: 0 }));
    t.launch('today').see('Written')
      .ok(function () { return K.sub(K.row('Written')) === long.slice(0, 120).replace(/\s+$/, '') || K.sub(K.row('Written')).length === 120; }, 'no mood; the first 120 characters');
    opens(t, 'the journal (no mood)', 'Written', 'journal', ['journal/entries']);
    var other = {};
    other[K.ymd(-1)] = { text: 'Yesterday’s entry', mood: 4 };
    K.put(t, 'journal', 'entries', other);
    t.launch('today').see('Not written yet').notSee('Yesterday’s entry');
    K.restore(t);
  });

  T('Focus: today’s minutes and sessions; Start opens Focus', function (t) {
    var today = K.ymd(0);
    K.save(t, KEYS, []);
    K.put(t, 'focus', 'log', [{ date: today, minutes: 25 }, { date: K.ymd(-1), minutes: 90 }]);
    t.launch('today').see('25 min').ok(rowSub('25 min', '1 session today'), 'one session; yesterday’s not counted');
    opens(t, 'the focus row', '25 min', 'focus', ['focus/log']);
    K.put(t, 'focus', 'log', [{ date: today, minutes: 50 }, { date: today, minutes: 25 }]);
    t.launch('today').see('1 h 15 min').ok(rowSub('1 h 15 min', '2 sessions today'), 'hours and minutes');
    opens(t, 'the focus row (hours)', '1 h 15 min', 'focus', ['focus/log']);
    K.put(t, 'focus', 'log', [{ date: today, minutes: 120 }]);
    t.launch('today').see('2 h').notSee('2 h 0');
    opens(t, 'the focus row (whole hours)', '2 h', 'focus', ['focus/log']);
    opens(t, 'Start', 'Start', 'focus');
    K.restore(t);
  });

  T('Focus in Mono at the largest size: its words are whole beside Start', function (t) {
    K.save(t, KEYS, ['font', 'textScale', 'bigTargets']);
    K.put(t, 'focus', 'log', []);
    U.each([['mono', 1.4, true], ['serif', 1.4, true], ['sans', 1, false]], function (l) {
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t.launch('today').see('No focus yet').ok(function () {
        var bad = '', l = document.querySelectorAll('.row .r-title, .row .r-sub');
        U.each(l, function (e) { if (/^No focus|^25 min|^A session/.test(ST.norm(e.textContent)) && e.scrollWidth > e.clientWidth + 1) bad += e.textContent + ' ' + e.scrollWidth + ' in ' + e.clientWidth + '; '; });
        return !bad || bad;
      }, l[0] + ', ' + l[1] * 100 + '%');
    });
    K.restore(t);
  });

  T('Reading and Highlights: the book in progress, the review, the highlight of the day', function (t) {
    var rep = null, hl = null, list = null;
    K.save(t, KEYS, []);
    t.step('read the reading report and the highlights', function (done) {
      KOS.get('/api/reading', function (e, r) {
        rep = r;
        KOS.get('/api/highlights', function (e2, s) {
          hl = s;
          KOS.get('/api/highlights/list', function (e3, l) { list = l; done(e || e2 || e3 ? 'couldn’t read them' : null); });
        });
      });
    });
    t.launch('today')
      .until(function () { return !!rep && !!rep.books && !!rep.books[0] && !!K.row(rep.books[0].title); }, 'the book in progress is shown')
      .ok(function () {
        var R = KOS.readingUtil, b = rep.books[0];
        var want = R.progressLine(b) + '  ·  ' + R.streakText(rep);
        if (K.sub(K.row(b.title)) !== ST.norm(want)) throw new Error('“' + K.sub(K.row(b.title)) + '”, expected “' + want + '”');
        return true;
      }, 'progress, time left and the streak')
      .ok(function () { return KOS.highlightsUtil.toReview(hl) > 0; }, 'the simulator has highlights to review')
      .until(function () { return !!K.row('Review ' + KOS.highlightsUtil.toReview(hl) + ' highlight' + (KOS.highlightsUtil.toReview(hl) === 1 ? '' : 's')); }, 'the review row')
      .ok(function () { return K.sub(K.row(/^Review/)) === ST.norm(KOS.highlightsUtil.reviewLine(hl)); }, 'due, new and the minutes');
    opens(t, 'the book', function () { return K.row(rep.books[0].title); }, 'library');
    K.pick(t, 'the review', function () { return K.row(/^Review \d+ highlights?$/); });
    K.isApp(t, 'highlights');
    t.back();
    // everything reviewed: the highlight of the day instead
    t.step('every highlight is reviewed, the next review far away', function (done) {
      var cards = {};
      U.each(list, function (c) { cards[c.id] = { due: '2099-01-01', ivl: 30, reps: 1, ease: 2.5, first: '2020-01-01', last: '2020-01-01' }; });
      KOS.kv('highlights').put('cards', cards, function (err) {
        if (err) return done(err.message);
        KOS.get('/api/highlights', function (e, s) { hl = s; done(e ? e.message : s.due || s.fresh ? 'still ' + (s.due + s.fresh) + ' to review' : !s.daily ? 'no highlight of the day' : null); });
      });
    });
    t.launch('today')
      .until(function () { return !!K.row('“' + hl.daily.text + '”'); }, 'the highlight of the day')
      .ok(function () { return K.sub(K.row('“' + hl.daily.text + '”')) === ST.norm(KOS.highlightsUtil.attribution(hl.daily)); }, 'its book and author')
      .notSee(/Review \d+ highlight/);
    K.pick(t, 'the highlight of the day', function () { return K.row('“' + hl.daily.text + '”'); });
    K.isApp(t, 'highlights');
    t.until(function () { return ST.textIn().indexOf(hl.daily.book) >= 0; }, 'Highlights opens on the highlight’s book').back();
    // a reader with a streak but no book open, and no highlights at all
    K.fake(t, '/api/reading', null, { books: [], finished: [], days: [], streak: 3, readToday: false });
    K.fake(t, '/api/highlights', null, { total: 0, hidden: 0, books: [], due: 0, fresh: 0, reviewed: 0 });
    t.launch('today')
      .until(function () { return !!K.row('Nothing in progress'); }, 'a streak without a book')
      .ok(rowSub('Nothing in progress', '3-day streak, read today to keep it'), 'the streak to keep')
      .until(function () { return !sec('Highlights'); }, 'no Highlights section without highlights');
    opens(t, 'Nothing in progress', 'Nothing in progress', 'library');
    K.fake(t, '/api/reading', null, { books: [], finished: [], days: [], streak: 0 });
    t.launch('today')
      .until(function () { return !sec('Reading') && !K.row('Nothing in progress'); }, 'no Reading section with nothing read')
      .ok(function () {
        // the placeholders leave nothing behind (no bare rule)
        var kids = ST.layer().querySelector('.body .pad').childNodes, prev = null;
        for (var i = 0; i < kids.length; i++) {
          if (prev && /td-sec/.test(prev.className) && /td-sec/.test(kids[i].className)) throw new Error('two section titles in a row');
          prev = kids[i];
        }
        return true;
      }, 'no empty section left behind');
    K.unfake(t);
    // the real answers again, for the caches
    t.step('refresh the caches', function (done) { KOS.readingUtil.fetch(function () { KOS.highlightsUtil.fetch(function () { done(); }); }); });
    K.restore(t);
  });

  T('Today keeps up: data changed elsewhere, coming back from an app, every minute', function (t) {
    var errs = null;
    K.save(t, KEYS, []);
    errs = K.noErrors(t, /today\.js/);
    K.put(t, 'todo', 'items', []);
    // changed on the kernel only (another device, Claude): Today re-reads it
    K.putKernel(t, 'todo', 'items', [{ id: 'st-k1', text: 'ST task from elsewhere', done: false, due: K.ymd(0), priority: 0, list: '', created: 1 }]);
    t.launch('today').see('ST task from elsewhere');
    // changed in an app opened from Today: shown on the way back
    emptied(t, ['todo/items']);
    K.pick(t, 'the Tasks title', function () { return sec('Tasks'); });
    K.isApp(t, 'todo');
    t['do']('a task is added in To-Do', function () {
      var l = KOS.kv('todo').peek('items', []);
      l.push({ id: 'st-k2', text: 'ST task added in To-Do', done: false, due: '', priority: 0, list: '', created: 2 });
      KOS.kv('todo').put('items', l);
    });
    t.back().see('ST task added in To-Do');
    // the minute tick: an event ending this minute is dimmed once it's over
    t.until(function () { return KOS.time.now().getSeconds() < 50; }, 'early in a minute', 15000);
    t.step('an event ending this minute', function (done) {
      var hm = K.hm(KOS.time.now());
      KOS.kv('calendar').put('events', [{ id: 'st-k3', title: 'ST event ending now', date: K.ymd(0), time: hm, end: hm, allDay: false, repeat: 'none' }], function () { done(); });
    });
    t.launch('today').see('ST event ending now')
      .ok(function () { return !U.hasClass(K.row('ST event ending now'), 'past'); }, 'not over yet')
      .until(function () { return U.hasClass(K.row('ST event ending now'), 'past'); }, 'dimmed at the next minute', 75000)
      .ok(function () { return K.text('.td-date') === ST.dateLong() && ST.greets(K.text('.td-greet'), 'Ada'); }, 'the date and greeting are current');
    errs.check();
    K.restore(t);
  }, { timeout: 150000 });

  T('At midnight Today turns to the new day by itself', function (t) {
    K.save(t, KEYS, []);
    K.put(t, 'todo', 'items', [{ id: 'st-n1', text: 'ST task due tomorrow', done: false, due: K.ymd(1), priority: 0, list: '', created: 1 }]);
    t.until(function () { return KOS.time.now().getSeconds() < 50; }, 'early in a minute', 15000)
      .launch('today').see('Nothing due today').notSee('ST task due tomorrow')
      ['do']('the clock reaches tomorrow', function () { K.timeShift = 86400000; KOS.time.offsetMs += K.timeShift; })
      .until(function () { return !!K.row('ST task due tomorrow'); }, 'at the next minute Today shows the new day', 75000)
      .ok(function () { return K.text('.td-date') === ST.dateLong() && K.sub(K.row('ST task due tomorrow')) === 'Today'; }, 'the new date; the task is due today now');
    K.restore(t);
    t.ok(function () { return !K.timeShift && U.ymd(KOS.time.now()) === U.ymd(new Date(Date.now() + KOS.time.offsetMs)); }, 'the clock is back');
  }, { timeout: 150000 });

  T('A slow reading or highlights answer after Today redrew doesn’t break it', function (t) {
    var errs = null;
    K.save(t, KEYS, []);
    errs = K.noErrors(t, /today\.js/);
    K.put(t, 'todo', 'items', []);
    // the kernel has news (Today redraws when it reads them) and the reading
    // report and highlights answer after that redraw
    K.putKernel(t, 'todo', 'items', [{ id: 'st-s1', text: 'ST task slow answers', done: false, due: '', priority: 0, list: '', created: 1 }]);
    K.fake(t, '/api/reading', null, undefined, 2500);
    K.fake(t, '/api/highlights', null, undefined, 2500);
    t.launch('today').see('ST task slow answers').wait(3500);
    K.unfake(t);
    t.ok(function () {
      var n = 0;
      U.each(K.all('.td-sec'), function (el) { if (/^(Reading|Highlights)$/.test(ST.norm(el.textContent))) n++; });
      return n === 2;
    }, 'Reading and Highlights are shown once each');
    errs.check();
    K.restore(t);
  });

  T('Find: “agenda” finds the day, and the quote of the day is searchable', function (t) {
    var q = KOS.widgets.quoteOfTheDay(), word = '';
    U.each(q[0].toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/), function (w) { if (w.length > word.length) word = w; });
    t['do']('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'agenda')
      .until(function () { return !!K.row(ST.dateLong()); }, 'the day is found')
      .ok(function () {
        var s = KOS.todayUtil.summary();
        var want = s.events + ' event' + (s.events === 1 ? '' : 's') + '  ·  ' + s.due + ' due' + (s.habits ? '  ·  ' + s.habitsLeft + ' of ' + s.habits + ' habits left' : '');
        return K.sub(K.row(ST.dateLong())) === ST.norm(want);
      }, 'with the day’s counts')
      .ok(function () { var l = K.all('.section-title'); for (var i = 0; i < l.length; i++) if (ST.norm(l[i].textContent) === 'Today') return true; return false; }, 'under Today')
      .tap(ST.dateLong());
    K.isApp(t, 'today');
    t['do']('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', word)
      .until(function () { return !!K.row(q[0]); }, 'the quote is found by “' + word + '”')
      .ok(function () { return K.sub(K.row(q[0])) === (q[1] || 'Quote of the day'); }, 'with its author');
    K.pick(t, 'the quote', function () { return K.row(q[0]); });
    K.isApp(t, 'today');
  });

  T('Back leaves Today for Home', function (t) {
    t.launch('today').tap('Back')
      .until(function () { return KOS.shell.current === null; }, 'Home is shown');
  });

  T('Today’s test data is put back', function (t) {
    K.restore(t);
    t.ok(function () { return !K.pending(); }, 'nothing left to put back');
  });
})();

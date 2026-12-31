/* What is going on, in the top bar (live.js): each kind of thing begun, seen on Home and in three
 * other apps, not in its own, opened by its button and ended; several at once with their Pause and
 * Stop; the last minute of a timer; a bar without room; what is drawn, and what is not; the Kids
 * profile; its page in Settings; its button in Quick settings.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa, MIN = 60000;
  var KEYS = ['clock/timer', 'clock/stopwatch', 'clock/alarms', 'focus/state', 'calendar/events', 'calendar/feedEvents', 'cook/recipes'];
  var ALL = { timer: true, cook: true, stopwatch: true, focus: true, alarm: true, event: true, download: true, battery: true, ai: true, folder: true, companion: false };
  var T = function (name, fn, o) {
    ST.test('Top bar', name, function (t) {
      A.adult(t);
      ST.kit.save(t, KEYS, ['live', 'textScale', 'bigTargets', 'font', 'homeCategory']);
      ST.kit.set(t, { live: ALL, homeCategory: 'all' });
      U.each(KEYS, function (k) { put(t, k, null); });
      fn(t);
      ST.kit.restore(t);
      return t;
    }, o);
  };
  function put(t, key, v) { var a = key.split('/'); return ST.kit.put(t, a[0], a[1], v); }
  function bar() { var p = document.querySelectorAll('#view > .page'); p = p[p.length - 1]; return p && p.querySelector('.bar'); }
  function pill() { return bar() && bar().querySelector('.lv'); }
  function says() { var p = pill(); return p ? ST.norm(p.textContent) : 'nothing'; }
  function mark() { var m = document.querySelector('#silk .sk-live'); return !!m && m.offsetWidth > 0; }
  function iconOf(id) { var i = '', d = document.createElement('div'); U.each(KOS.live.kinds(), function (k) { if (k.id === id) i = k.icon; }); d.innerHTML = KOS.icon(i); return d.innerHTML; }
  // whole, on the bar, clear of the title's tab and of what stands after it
  function stands() {
    var p = pill();
    if (!p) return 'no button';
    var r = p.getBoundingClientRect(), b = bar().getBoundingClientRect(), tab = bar().querySelector('.bar-tab').getBoundingClientRect(), n = p.nextSibling && p.nextSibling.getBoundingClientRect();
    if (r.left < tab.right + 8) return 'it begins at ' + Math.round(r.left) + ', the title ends at ' + Math.round(tab.right);
    if (r.top < b.top || r.bottom > b.bottom) return 'it stands ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ' in a bar of ' + Math.round(b.top) + '..' + Math.round(b.bottom);
    if (Math.abs((r.top + r.bottom) - (b.top + b.bottom - 2)) > 2) return 'not in the middle of the bar: ' + Math.round(r.top - b.top) + ' above, ' + Math.round(b.bottom - r.bottom) + ' under';
    if (!p.nextSibling) {
      var pad = document.querySelector('#view > .page:last-child .pad'), edge = pad && pad.getBoundingClientRect().right - parseFloat(window.getComputedStyle(pad).paddingRight);
      if (pad && Math.abs(r.right - edge) > 2) return 'alone in the bar it ends at ' + Math.round(r.right) + ', the page\u2019s margin is at ' + Math.round(edge);
    }
    if (n && r.right > n.left + 1) return 'it runs into the next button';
    if (r.right > b.right) return 'past the edge';
    return p.scrollWidth <= p.clientWidth + 2 || 'its words are cut';
  }
  function shows(t, re, what) { return t.until(function () { return re.test(says()) || says(); }, what + ': the bar says ' + re, 6000).ok(stands, what + ': whole, in the middle of the bar, clear of its neighbours').ok(function () { return !mark(); }, 'and no mark below'); }
  function none(t, what) { return t.until(function () { return !pill() && !mark() || says(); }, what, 6000); }
  function hm(ms) { var d = new Date(KOS.time.now().getTime() + ms); return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); }
  // (an event or an alarm of today: late in the evening there is no "in 20 minutes" today)
  function late() { var n = KOS.time.now(); return n.getHours() === 23 && n.getMinutes() > 25; }

  // one kind: seen on Home and in three apps, not in its own; its button opens it; ended, it is gone
  function kind(t, name, begin, re, app, there, end) {
    begin();
    t.home();
    shows(t, re, name + ' on Home');
    U.each(['notes', 'weather', 'habits'], function (id) {
      t.launch(id);
      shows(t, re, name + ' in ' + id);
    });
    // (Calculator's bar is full of its own buttons: with the letters of this computer there is no room,
    // with the Kindle's own there is. Either way it is said once, and whole)
    t.launch('calculator').until(function () { return mark() && !pill() || !mark() && re.test(says()) || !pill() && !mark() && name === 'a low battery' || says() + (mark() ? ', and the mark too' : ''); }, name + ' in Calculator: in the bar, or the mark in the bottom bar', 6000)
      .ok(function () { return !pill() || stands(); }, name + ' in Calculator: whole, clear of its neighbours')
      .home();
    shows(t, re, name + ' on Home, after it');
    t.tap('$#view > .page .bar .lv', 'its button').until(function () { return KOS.shell.current === app && there() || KOS.shell.current; }, name + ': its button opens it');
    none(t, name + ': its own app doesn\u2019t say it');
    t.home();
    shows(t, re, name + ' on Home again');
    end();
    none(t, name + ': ended, it is gone');
  }
  function chip(text) { return function () { var on = document.querySelectorAll('#view .page .seg .on'); for (var i = 0; i < on.length; i++) if (ST.norm(on[i].textContent) === text) return true; return false; }; }

  T('A timer: on Home and in three other apps, opened by its button, gone when it is stopped', function (t) {
    kind(t, 'timer', function () { t['do']('a timer of 12 minutes', function () { KOS.kv('clock').put('timer', { state: 'run', total: 12 * MIN, end: Date.now() + 12 * MIN - 2000, remain: 0 }); }); },
      /^12 min$/, 'clock', chip('Timer'), function () { put(t, 'clock/timer', { state: 'idle', total: 0, end: 0, remain: 0 }); });
    // paused, it is not going on; and a long one in hours
    t['do']('a timer of 2 hours and 5 minutes', function () { KOS.kv('clock').put('timer', { state: 'run', total: 125 * MIN, end: Date.now() + 125 * MIN - 2000, remain: 0 }); });
    shows(t, /^2 h 5 min$/, 'a long timer');
    put(t, 'clock/timer', { state: 'pause', total: 12 * MIN, end: 0, remain: 5 * MIN });
    none(t, 'paused, nothing is said');
  });

  // ---- a step of a recipe
  var DISH = { id: 'st-cl', title: 'ST Pancakes', serves: 4, minutes: 30, ingredients: ['200 g flour', '4 eggs'], steps: ['Whisk the flour and eggs.', 'Rest the batter for 10 minutes.', 'Fry each pancake 2 minutes a side.'], source: '', site: '', added: 1 };
  function step() { var s = ST.layer().querySelector('.ck-step'); return s ? ST.norm(s.textContent) : 'no step'; }

  T('A cooking step\u2019s timer: said with the dish and its step, back to that step for as many people; Pause and Stop; the Clock keeps whose it is; a plain timer where Cooking may not say it', function (t) {
    var locked = KOS.appLock.locked, allows = KOS.kids.allows;
    function resting() { return KOS.shell.current === 'cook' && step() === 'Rest the batter for 10 minutes.' || KOS.shell.current + ': ' + step(); }
    put(t, 'cook/recipes', [DISH]);
    kind(t, 'a cooking step', function () {
      t.launch('cook', { id: 'st-cl', only: true }).tap('Less').tap('Less').tap('Start cooking').tap('Next').tap('Start a 10-minute timer').see('10 min left')
        .ok(function () { return !pill() || says(); }, 'on its own step the bar says nothing');
    }, /^(9|10) min$/, 'cook', function () { return resting() === true; }, function () { put(t, 'clock/timer', { state: 'idle', total: 0, end: 0, remain: 0 }); });
    // the list has the dish and the step; paused there, and gone on with in the Clock: still the recipe's
    t.launch('cook', { id: 'st-cl', step: 1, by: 0.5, only: true }).until(resting, 'opened at its step')
      .ok(function () { return KOS.shell.current === 'cook' && !!ST.layer().querySelector('.ck-btns .btn'); }, 'with its timer to start')
      .tap('Start a 10-minute timer').home();
    shows(t, /^(9|10) min$/, 'the step again');
    t.hold('$#view > .page .bar .lv').see('ST Pancakes').see(/Step 2 · ends at \d/)
      .ok(function () { return document.querySelectorAll('#overlay .lv-list .r-title').length === 1; }, 'once, not as a timer too')
      .tap('Pause: ST Pancakes')
      .until(function () { var x = KOS.kv('clock').peek('timer', {}); return x.state === 'pause' && !!x.cook && x.cook.id === 'st-cl' && x.cook.step === 1 && x.cook.by === 0.5 || JSON.stringify(x); }, 'paused, and still the recipe\u2019s').noOverlay();
    none(t, 'paused, nothing is said');
    t.launch('clock', { tab: 'timer' }).tap('Resume').ok(function () { return !pill() || says(); }, 'the Clock has it on its page').tap('Pause').tap('Resume').home();
    shows(t, /^(9|10) min$/, 'gone on with in the Clock');
    t.tap('$#view > .page .bar .lv', 'its button').until(resting, 'and it still leads to its step')
      .ok(function () { return /100 g flour/.test(ST.layer().textContent) || !ST.layer().querySelector('.ck-need') || ST.norm(ST.layer().querySelector('.ck-need').textContent); }, 'for as many people')
      .back().until(function () { return /^ST Pancakes/.test(ST.norm(bar().querySelector('.bar-tab').textContent)); }, 'Back is the recipe')
      .home();
    // where Cooking may not say it, it is a timer like any other, and names nothing
    U.each([['Cooking behind the App lock', function () { KOS.appLock.locked = function (id) { return id === 'cook'; }; }, function () { KOS.appLock.locked = locked; }],
      ['Cooking not picked for a child', function () { KOS.kids.allows = function (id) { return id !== 'cook'; }; }, function () { KOS.kids.allows = allows; }],
      ['its kind switched off', function () { KOS.settings.set('live.cook', false); }, function () { KOS.settings.set('live.cook', true); }]], function (c) {
      t['do'](c[0], function () { c[1](); KOS.live.soon(); });
      shows(t, /^(9|10) min$/, c[0]);
      t.hold('$#view > .page .bar .lv').see('Timer').ok(function () { return !/Pancakes/.test(document.getElementById('overlay').textContent); }, c[0] + ': the dish is not named')
        ['do']('as it was', function () { c[2](); KOS.ui.closeSheets(); KOS.live.soon(); }).noOverlay();
    });
    // a recipe that was deleted meanwhile, and one that has fewer steps now
    put(t, 'cook/recipes', []);
    t.tap('$#view > .page .bar .lv', 'its button').toast('That recipe was deleted').home();
    put(t, 'cook/recipes', [U.extend(U.extend({}, DISH), { steps: ['Whisk the flour and eggs.'] })]);
    t.tap('$#view > .page .bar .lv', 'its button').until(function () { return step() === 'Whisk the flour and eggs.' || step(); }, 'the last step there is').home();
    shows(t, /^(9|10) min$/, 'it goes on');
    t.hold('$#view > .page .bar .lv').tap('Stop: ST Pancakes').until(function () { return KOS.kv('clock').peek('timer', {}).state === 'idle'; }, 'stopped').noOverlay();
    none(t, 'and gone');
    t['do']('put back', function () { KOS.appLock.locked = locked; KOS.kids.allows = allows; });
  }, { timeout: 200000 });

  T('A low battery: from 15 % down, not on the charger; its page; a child is told too', function (t) {
    var real = null, want = null, allows = KOS.kids.allows;
    // (what the Kindle says of itself meanwhile is held back)
    function held(s) {
      if (want && s && (s.battery !== want.battery || !!s.plugged !== want.plugged)) setTimeout(function () { if (want) KOS.events.emit('system', U.extend(U.clone(real), want)); }, 0);
    }
    function is(b, more) {
      t['do'](b + ' %' + (more ? ', ' + JSON.stringify(more) : ''), function () {
        want = U.extend({ battery: b, charging: false, plugged: false }, more || {});
        KOS.events.emit('system', U.extend(U.clone(real), want));
      });
    }
    t['do']('what the Kindle says meanwhile is held back', function () {
      real = U.clone(KOS.shell.status);
      KOS.events.on('system', held);
    });
    is(16);
    none(t, '16 %: not yet');
    kind(t, 'a low battery', function () { is(15); }, /^Low$/, 'settings', function () { return ST.norm(bar().querySelector('.bar-t').textContent) === 'Battery'; }, function () { is(15, { charging: true, plugged: true }); });
    is(15, { plugged: true });
    none(t, 'on the charger, not charging');
    is(6);
    shows(t, /^Low$/, '6 %');
    is(5);
    shows(t, /^Charge it$/, '5 %');
    t.hold('$#view > .page .bar .lv').see('The battery is nearly empty').see('5% left')['do']('closed', function () { KOS.ui.closeSheets(); }).noOverlay();
    t['do']('a timer beside it', function () { KOS.kv('clock').put('timer', { state: 'run', total: 30 * MIN, end: Date.now() + 30 * MIN - 2000, remain: 0 }); });
    shows(t, /^30 min ?\+1$/, 'what has a time comes first');
    // no room in the bar: the battery stands in the bottom bar with its figure, and no second one beside it
    ST.kit.set(t, { textScale: 1.4, bigTargets: true, font: 'mono' });
    t.launch('calendar').until(function () { return !pill() && mark() && ST.norm(document.querySelector('#silk .sk-live').innerHTML) === ST.norm(iconOf('timer')) || says() + (mark() ? ', a mark' : ''); }, 'Calendar at the largest text: the timer\u2019s mark', 6000);
    put(t, 'clock/timer', null);
    t.until(function () { return !pill() && !mark() || says() + ', a mark: ' + mark(); }, 'the battery alone: no second battery beside the real one', 6000).home();
    ST.kit.set(t, { textScale: 1, bigTargets: false, font: 'sans' });
    t['do']('a child, without Settings', function () { KOS.kids.allows = function (id) { return id !== 'settings'; }; KOS.live.soon(); });
    shows(t, /^Charge it$/, 'a child is told');
    t.tap('$#view > .page .bar .lv', 'its button').toast('5% left: time to charge it').ok(function () { return KOS.shell.current === null || KOS.shell.current; }, 'and Settings stays shut');
    is(0);
    shows(t, /^Charge it$/, '0 %');
    t['do']('as the Kindle is', function () { KOS.kids.allows = allows; want = null; KOS.events.off('system', held); KOS.events.emit('system', real); KOS.shell.refreshStatus(); });
    t.until(function () { return KOS.shell.status.battery === real.battery || Math.abs(KOS.shell.status.battery - real.battery) <= 1; }, 'its own battery again', 6000);
  }, { timeout: 120000 });

  T('The stopwatch: whole minutes, never seconds; opened by its button, gone when it stops', function (t) {
    kind(t, 'stopwatch', function () { t['do']('it runs for 4 minutes', function () { KOS.kv('clock').put('stopwatch', { run: true, start: Date.now() - MIN - 5000, acc: 3 * MIN, laps: [], first: Date.now() - 4 * MIN }); }); },
      /^4 min$/, 'clock', chip('Stopwatch'), function () { put(t, 'clock/stopwatch', { run: false, start: 0, acc: 0, laps: [], first: 0 }); });
  });

  T('A round of Focus', function (t) {
    kind(t, 'Focus', function () { t['do']('a round with 18 minutes left', function () { KOS.kv('focus').put('state', { mode: 'work', running: true, endAt: Date.now() + 18 * MIN - 2000, remaining: 18 * MIN, length: 25 * MIN, cycle: 0 }); }); },
      /^18 min$/, 'focus', function () { return true; }, function () { put(t, 'focus/state', null); });
  });

  T('An alarm within the hour, and one that is further away, off, or of another day', function (t) {
    var time;
    if (late()) return;
    kind(t, 'alarm', function () { t['do']('an alarm in 20 minutes', function () { time = hm(20 * MIN); KOS.kv('clock').put('alarms', [{ id: 'st1', time: time, on: true, days: [], label: 'Tea', sunrise: 0 }]); }); },
      /^\d\d?:\d\d( [AP]M)?$/, 'clock', chip('Alarm'), function () { t['do']('off', function () { KOS.kv('clock').put('alarms', [{ id: 'st1', time: time, on: false, days: [], label: 'Tea', sunrise: 0 }]); }); });
    t['do']('of another day, and in two hours', function () {
      KOS.kv('clock').put('alarms', [{ id: 'st1', time: time, on: true, days: [(KOS.time.now().getDay() + 3) % 7], label: '', sunrise: 0 }, { id: 'st2', time: hm(120 * MIN), on: true, days: [], label: '', sunrise: 0 }]);
    }).wait(400);
    none(t, 'neither is said');
  });

  T('An event that begins soon: the nearest one, not an all-day one, nor one that has begun', function (t) {
    if (late()) return;
    kind(t, 'event', function () { t['do']('events today', function () {
      var day = U.ymd(KOS.time.now());
      KOS.kv('calendar').put('events', [{ id: 'st1', title: 'Dentist', date: day, time: hm(20 * MIN), end: '', allDay: false }, { id: 'st2', title: 'A holiday', date: day, time: '', allDay: true },
        { id: 'st3', title: 'Later', date: day, time: hm(25 * MIN), end: '', allDay: false }, { id: 'st4', title: 'Has begun', date: day, time: hm(-10 * MIN), end: '', allDay: false }]);
    }); }, /^(19|20) min$/, 'calendar', function () { return true; }, function () { put(t, 'calendar/events', []); });
  });

  T('A download: how far it is, and gone when it has arrived', function (t) {
    t.home()['do']('KOReader is being fetched', function () { KOS.events.emit('koget', { done: 42, total: 100, state: '' }); });
    shows(t, /^42%$/, 'a download');
    t.launch('notes');
    shows(t, /^42%$/, 'a download in Notes');
    t['do']('it failed', function () { KOS.events.emit('tiny', { id: 'x', state: 'getting', done: 1, total: 4 }); KOS.events.emit('koget', { state: 'installed', done: 100, total: 100 }); }).noOverlay();
    shows(t, /^25%$/, 'another one goes on');
    t['do']('that one too', function () { KOS.events.emit('tiny', { id: 'x', state: 'failed' }); });
    none(t, 'nothing is fetched any more');
  });

  T('Several at once: the most urgent with “+2”, the list with Pause and Stop, and each opened from it', function (t) {
    t.home()['do']('a timer, a round and the stopwatch', function () {
      KOS.kv('clock').put('timer', { state: 'run', total: 9 * MIN, end: Date.now() + 9 * MIN - 2000, remain: 0 });
      KOS.kv('focus').put('state', { mode: 'work', running: true, endAt: Date.now() + 18 * MIN - 2000, remaining: 18 * MIN, length: 25 * MIN, cycle: 0 });
      KOS.kv('clock').put('stopwatch', { run: true, start: Date.now() - 3 * MIN - 5000, acc: 0, laps: [], first: Date.now() - 3 * MIN });
    });
    shows(t, /^9 min ?\+2$/, 'three things');
    t.tap('$#view > .page .bar .lv', 'the button').see('Going on').see('Timer').see('Focus').see('Stopwatch')
      .ok(function () { var l = document.querySelectorAll('#overlay .lv-list .r-title'); return l.length === 3 && l[0].textContent === 'Timer' && l[1].textContent === 'Focus' && l[2].textContent === 'Stopwatch' || l.length + ' rows'; }, 'the most urgent first')
      .tap('Pause: Timer')
      .until(function () { var x = KOS.kv('clock').peek('timer', {}); return x.state === 'pause' && x.remain > 8 * MIN && x.remain <= 9 * MIN || JSON.stringify(x); }, 'the timer is paused, with what was left')
      .ok(function () { return document.querySelectorAll('#overlay .lv-list .r-title').length === 2; }, 'and off the list')
      .tap('Pause: Focus')
      .until(function () { var x = KOS.kv('focus').peek('state', {}); return x.running === false && x.remaining > 17 * MIN || JSON.stringify(x); }, 'the round is paused')
      .tap('Stopwatch').until(function () { return KOS.shell.current === 'clock' && chip('Stopwatch')(); }, 'a row opens what it is')
      .home();
    shows(t, /^3 min$/, 'only the stopwatch goes on');
    // one thing: a tap opens it, holding it lists it
    t.hold('$#view > .page .bar .lv').see('Going on')
      .tap('Pause: Stopwatch')
      .until(function () { var x = KOS.kv('clock').peek('stopwatch', {}); return x.run === false && x.acc > 3 * MIN || JSON.stringify(x); }, 'paused, with its time').noOverlay();
    none(t, 'nothing goes on');
    // Stop, and what is shown here
    t['do']('a timer', function () { KOS.kv('clock').put('timer', { state: 'run', total: 9 * MIN, end: Date.now() + 9 * MIN - 2000, remain: 0 }); });
    shows(t, /^9 min$/, 'a timer');
    t.hold('$#view > .page .bar .lv').tap('Stop: Timer')
      .until(function () { return KOS.kv('clock').peek('timer', {}).state === 'idle'; }, 'stopped').noOverlay();
    none(t, 'and gone');
  });

  T('A timer’s last minute: steps of ten seconds; and when it is over', function (t) {
    t.launch('notes')['do']('23 seconds', function () { KOS.kv('clock').put('timer', { state: 'run', total: MIN, end: Date.now() + 23000, remain: 0 }); });
    shows(t, /^30 s$/, 'under 30 seconds');
    t.until(function () { return says() === '20 s' || says(); }, 'then 20', 9000)
      .until(function () { return says() === '10 s' || says(); }, 'then 10', 13000)
      .until(function () { return !pill() || says(); }, 'and then nothing', 13000);
  }, { timeout: 90000 });

  T('Drawn only when its words change, and looked at once a minute', function (t) {
    var looks = 0, b, page = null, list = KOS.live.list, at = KOS.live.at;
    t.home()['do']('a timer', function () { KOS.kv('clock').put('timer', { state: 'run', total: 30 * MIN, end: Date.now() + 30 * MIN - 2000, remain: 0 }); });
    shows(t, /^30 min$/, 'a timer');
    t.step('nothing is drawn while its words stay', function (done) {
      b = pill();
      looks = 0;
      KOS.live.list = function () { looks++; return list.apply(this, arguments); };
      KOS.live.soon(); KOS.live.soon(); KOS.live.soon();
      setTimeout(function () { var same = pill() === b, n = looks; KOS.live.list = list; done(same && n === 1 ? null : n + ' looks, ' + (same ? 'the same button' : 'another button')); }, 300);
    });
    t['do']('the page that opens is kept', function () { KOS.live.at = function (p) { page = p; return at.apply(this, arguments); }; })
      .launch('notes').wait(500)['do']('put back', function () { KOS.live.at = at; })
      .ok(function () { return !!page && typeof page.refreshPager === 'function'; }, 'the page')
      .step('nor while the page is measured again', function (done) {
      b = pill();
      if (!b) return done('no button');
      var par = b.parentNode, n = 0, own = par.insertBefore;
      par.insertBefore = function () { n++; return own.apply(par, arguments); };
      page.refreshPager();
      page.refreshPager();
      par.insertBefore = own;
      done(pill() !== b ? 'another button' : n ? 'put in ' + n + ' times' : null);
    });
  });

  T('A bar without room: the mark in the bottom corner, and the title keeps its words; at the largest text on Home beside a long category', function (t) {
    t['do']('a timer', function () { KOS.kv('clock').put('timer', { state: 'run', total: 30 * MIN, end: Date.now() + 30 * MIN - 2000, remain: 0 }); });
    U.each([[1, false, 'sans'], [1.4, true, 'sans'], [1.4, true, 'mono']], function (l) {
      var name = l[2] + ' at ' + l[0] * 100 + '%';
      ST.kit.set(t, { textScale: l[0], bigTargets: l[1], font: l[2] });
      U.each([null, 'notes', 'todo', 'weather', 'calendar', 'journal', 'sketch', 'library', 'settings'], function (id) {
        if (id) t.launch(id); else t.home();
        t.wait(400).ok(function () {
          var p = pill(), m = mark();
          if (!p && !m) return 'neither the button nor the mark';
          if (p && m) return 'the button and the mark';
          return p ? stands() : true;
        }, name + ', ' + (id || 'Home') + ': the button whole, or the mark')
          .ok(function () {
            var tab = bar().querySelector('.bar-tab'), r = bar().querySelector('.bar-r').getBoundingClientRect(), bt = document.getElementById('silk');
            return tab.getBoundingClientRect().right <= r.left + 1 && bt.scrollWidth <= bt.clientWidth + 1 || 'the title ends at ' + Math.round(tab.getBoundingClientRect().right) + ', the buttons begin at ' + Math.round(r.left);
          }, name + ', ' + (id || 'Home') + ': nothing runs into anything');
      });
    });
  }, { timeout: 200000 });

  T('Quick settings has it too; its page in Settings turns each kind off and on', function (t) {
    t.home()['do']('a timer', function () { KOS.kv('clock').put('timer', { state: 'run', total: 30 * MIN, end: Date.now() + 30 * MIN - 2000, remain: 0 }); });
    shows(t, /^30 min$/, 'a timer');
    t.tap(A.stat).until(function () { return !!document.querySelector('#overlay .qs-grid'); }, 'Quick settings')
      .ok(function () { var b = document.querySelector('#overlay .lv'); return !!b && ST.norm(b.textContent) === '30 min'; }, 'its button beside the time')
      .tap('$#overlay .lv', 'it').until(function () { return KOS.shell.current === 'clock' && chip('Timer')(); }, 'opens the timer')
      .home();
    t.hold('$#view > .page .bar .lv').tap('What is shown here').until(function () { return KOS.shell.current === 'settings' && ST.norm(bar().querySelector('.bar-t').textContent) === 'Top bar' || KOS.shell.current; }, 'its page')
      .ok(function () { return document.querySelectorAll('#view > .page:last-child .row').length === KOS.live.kinds().length; }, 'every kind has a row');
    U.each(['Timer', 'A cooking step\u2019s timer', 'Stopwatch', 'Focus round', 'Alarm within the hour', 'Event that begins soon', 'Downloads', 'A low battery', 'An AI\u2019s answer', 'Files from your computer', 'Your companion'], function (n, i) {
      var id = ['timer', 'cook', 'stopwatch', 'focus', 'alarm', 'event', 'download', 'battery', 'ai', 'folder', 'companion'][i];
      t.tap('switch ' + n).setting('live.' + id, function (v) { return v === (id === 'companion'); });
    });
    none(t, 'the timer is not said any more');
    t.launch('settings', { section: 'home', only: true }).see('1 of 11 kinds of things shown').tap('What is going on').tap('switch Timer').setting('live.timer', function (v) { return v === true; });
    shows(t, /^30 min$/, 'turned on again, at once');
  });

  T('In the Kids profile only what a child may open; an event stays unsaid behind the App lock', function (t) {
    var allows = KOS.kids.allows, locked = KOS.appLock.locked;
    t.home()['do']('a timer and a round', function () {
      KOS.kv('clock').put('timer', { state: 'run', total: 30 * MIN, end: Date.now() + 30 * MIN - 2000, remain: 0 });
      KOS.kv('focus').put('state', { mode: 'work', running: true, endAt: Date.now() + 18 * MIN - 2000, remaining: 18 * MIN, length: 25 * MIN, cycle: 0 });
    });
    shows(t, /^18 min ?\+1$/, 'both');
    t['do']('Focus is not for the child', function () { KOS.kids.allows = function (id) { return id !== 'focus'; }; KOS.live.soon(); });
    shows(t, /^30 min$/, 'the timer alone');
    t['do']('as it was', function () { KOS.kids.allows = allows; KOS.kv('focus').put('state', null); KOS.kv('clock').put('timer', null); });
    if (!late()) {
      t['do']('an event, and Calendar locked', function () { KOS.appLock.locked = function (id) { return id === 'calendar'; }; KOS.kv('calendar').put('events', [{ id: 'st1', title: 'Dentist', date: U.ymd(KOS.time.now()), time: hm(20 * MIN), end: '', allDay: false }]); }).wait(300);
      none(t, 'behind the lock nothing of it');
      t['do']('unlocked', function () { KOS.appLock.locked = locked; KOS.live.soon(); });
      shows(t, /^(19|20) min$/, 'unlocked');
    }
    t['do']('put back', function () { KOS.kids.allows = allows; KOS.appLock.locked = locked; });
  });
})();

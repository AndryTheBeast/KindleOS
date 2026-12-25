/* Focus: the timer (Start, Pause, Resume, Reset, Skip), its state surviving
 * the app being closed, the last minute in seconds, sessions finishing in the
 * app (Start break, Start focus, Cancel, the long break) and while away, the
 * log and the 7-day chart, Timer lengths (every stepper and its limits,
 * Reset session count), and Do not disturb.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Focus', name, fn, o); };
  var MIN = 60000;
  // the calm view (Do not disturb) is one control whatever it shows
  ST.alike('focus', /Tap anywhere to return$/, 'the calm view');

  function big() { var b = ST.layer().querySelector('.fo-big'); return b ? b.textContent : null; }
  function unit() { var b = ST.layer().querySelector('.fo-unit'); return b ? ST.norm(b.textContent) : null; }
  function mode() { var b = ST.layer().querySelector('.fo-mode .chip'); return b ? b.textContent : null; }
  function startLabel() { var b = ST.layer().querySelector('.fo-ctl .btn.primary'); return b ? ST.norm(b.textContent) : null; }
  function dots() { var d = ST.layer().querySelectorAll('.fo-dots i'), on = 0; for (var i = 0; i < d.length; i++) if (D.on(d[i])) on++; return on + '/' + d.length; }
  function todayLine() { var s = ST.layer().querySelectorAll('.section-title'); return s.length ? ST.norm(s[0].nextSibling.textContent) : ''; }
  function chart() {
    var v = ST.layer().querySelectorAll('.fo-chart .fo-v'), d = ST.layer().querySelectorAll('.fo-chart .fo-d'), out = [];
    for (var i = 0; i < v.length; i++) out.push(ST.norm(d[i].textContent) + '=' + ST.norm(v[i].textContent));
    return out;
  }
  // a running timer, ending in ms (Focus is closed first: closing it saves its own state)
  function running(t, m, ms, cycle) {
    t.home();
    return D.put(t, 'focus', 'state', function () {
      return { mode: m, running: true, endAt: Date.now() + ms, remaining: 25 * MIN, length: (m === 'work' ? 25 : m === 'short' ? 5 : 15) * MIN, cycle: cycle || 0 };
    });
  }
  // a stepper's button in the Timer lengths sheet (0 Focus, 1 Short, 2 Long, 3 Long break after)
  function stepper(t, i, which, times) {
    return t.step('tap ' + which + ' on stepper ' + i + (times > 1 ? ' ×' + times : ''), function (done) {
      var s = ST.layer().querySelectorAll('.stepper')[i];
      if (!s) return done('no stepper ' + i);
      var b = s.querySelectorAll('button')[which === 'Less' ? 0 : 1];
      for (var k = 0; k < (times || 1); k++) b.click();
      setTimeout(function () { done(); }, 150);
    });
  }
  function stepVal(i) { var s = ST.layer().querySelectorAll('.stepper')[i]; return s ? ST.norm(s.querySelector('.st-val').textContent) : null; }
  function clean(t) {
    t.home();
    D.del(t, 'focus', 'state');
    D.del(t, 'focus', 'prefs');
    return D.del(t, 'focus', 'log');
  }

  T('Fresh: a 25-minute focus session ready to start, nothing logged, an empty chart', function (t) {
    clean(t);
    t.launch('focus')
      .ok(function () { return mode() === 'Focus' && big() === '25' && unit() === 'minutes' && startLabel() === 'Start'; }, 'Focus · 25 minutes · Start')
      .ok(function () { return D.barIs('Focus Session 1 of 4 · 0 completed'); }, 'session 1 of 4, 0 completed')
      .ok(function () { return dots() === '0/4'; }, 'four empty dots')
      .see('No focus sessions yet today.')
      .ok(function () { var c = chart(); return c.length === 7 && c[6] === 'Today=' && c.join('').indexOf('=1') < 0; }, 'seven empty days, today last')
      .ok(function () { var c = ST.layer().querySelector('.fo-chart .fo-col').offsetHeight, r = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; return c < r || c + ' px high, a line of text is ' + r; }, 'an empty week’s chart is low, so its days are in sight');
  });

  T('Start, Pause, Resume, Reset; a running timer survives closing the app', function (t) {
    clean(t);
    t.launch('focus')
      .tap('Start')
      .ok(function () { return startLabel() === 'Pause' && unit() === 'minutes left' && big() === '25'; }, 'running: Pause, 25 minutes left')
      .kv('focus', 'state', function (v) { return v && v.running === true && v.mode === 'work' && Math.abs(v.endAt - Date.now() - 25 * MIN) < 10000; })
      .tap('Pause')
      .ok(function () { return startLabel() === 'Resume' && unit() === 'paused · minutes left'; }, 'paused: Resume')
      .kv('focus', 'state', function (v) { return v && v.running === false && v.remaining < v.length && v.remaining > 24 * MIN; })
      .tap('Resume')
      .ok(function () { return startLabel() === 'Pause'; }, 'running again')
      .tap('Back')
      .ok(function () { return KOS.shell.current !== 'focus'; }, 'Back left Focus')
      .kv('focus', 'state', function (v) { return v && v.running === true; })
      .launch('focus')
      .ok(function () { return startLabel() === 'Pause' && unit() === 'minutes left'; }, 'still running after reopening')
      .tap('Pause')
      .ok(function () { return startLabel() === 'Resume'; }, 'paused after reopening')
      .tap('Reset')
      .ok(function () { return startLabel() === 'Start' && big() === '25' && unit() === 'minutes'; }, 'reset to a fresh 25 minutes')
      .kv('focus', 'state', function (v) { return v && v.running === false && v.remaining === 25 * MIN && v.length === 25 * MIN; });
    clean(t);
  });

  T('Skip: focus → short break → focus, saved', function (t) {
    clean(t);
    t.launch('focus')
      .tap('Skip')
      .until(function () { return mode() === 'Short break' && big() === '5' && startLabel() === 'Start'; }, 'a 5-minute short break')
      .ok(function () { var m = document.getElementById('toast'); return !m || !m.offsetWidth || m.textContent; }, 'and no message over Start')
      .kv('focus', 'state', function (v) { return v && v.mode === 'short' && !v.running; })
      .tap('Skip')
      .until(function () { return mode() === 'Focus' && big() === '25'; }, 'focus again')
      .ok(function () { return D.barIs('Focus Session 1 of 4 · 0 completed'); }, 'skipping completes nothing');
    clean(t);
  });

  T('Timer lengths: each stepper and its limits, applied to a timer not yet started, saved; Reset session count', function (t) {
    clean(t);
    D.put(t, 'focus', 'state', { mode: 'work', running: false, endAt: 0, remaining: 25 * MIN, length: 25 * MIN, cycle: 2 });
    t.launch('focus')
      .ok(function () { return D.barIs('Focus Session 3 of 4 · 2 completed') && dots() === '2/4'; }, 'two done of four')
      .tap('Timer lengths')
      .see('Timer lengths')
      .ok(function () { return stepVal(0) === '25 min' && stepVal(1) === '5 min' && stepVal(2) === '15 min' && stepVal(3) === '4 sessions'; }, 'the lengths so far');
    stepper(t, 0, 'More')
      .ok(function () { return stepVal(0) === '30 min'; }, 'focus 30 min');
    stepper(t, 0, 'More', 20)
      .ok(function () { return stepVal(0) === '90 min'; }, 'focus at most 90 min');
    stepper(t, 0, 'Less', 20)
      .ok(function () { return stepVal(0) === '5 min'; }, 'focus at least 5 min');
    stepper(t, 0, 'More', 3);
    stepper(t, 1, 'More', 40)
      .ok(function () { return stepVal(1) === '30 min'; }, 'short break at most 30');
    stepper(t, 1, 'Less', 40)
      .ok(function () { return stepVal(1) === '1 min'; }, 'short break at least 1');
    stepper(t, 1, 'More', 2);
    stepper(t, 2, 'More', 10)
      .ok(function () { return stepVal(2) === '45 min'; }, 'long break at most 45');
    stepper(t, 2, 'Less', 10)
      .ok(function () { return stepVal(2) === '5 min'; }, 'long break at least 5');
    stepper(t, 2, 'More', 3);
    stepper(t, 3, 'More', 10)
      .ok(function () { return stepVal(3) === '8 sessions'; }, 'at most 8 sessions');
    stepper(t, 3, 'Less', 10)
      .ok(function () { return stepVal(3) === '2 sessions'; }, 'at least 2 sessions');
    stepper(t, 3, 'More', 3)
      .kv('focus', 'prefs', function (v) { return v && v.work === 20 && v['short'] === 3 && v['long'] === 20 && v.every === 5 || JSON.stringify(v); })
      .tap('$.scrim', 'tap outside the sheet')
      .noOverlay()
      .ok(function () { return big() === '20' && dots() === '2/5' && D.barIs('Focus Session 3 of 5 · 2 completed'); }, 'the waiting timer is 20 minutes, sets of 5')
      .tap('Timer lengths')
      .tap('Reset session count')
      .toast('Session count reset')
      .tap('$.scrim', 'tap outside the sheet')
      .ok(function () { return D.barIs('Focus Session 1 of 5 · 0 completed') && dots() === '0/5'; }, 'the count is reset')
      .kv('focus', 'state', function (v) { return v && v.cycle === 0; })
      // a started timer keeps its length
      .tap('Start')
      .tap('Timer lengths');
    stepper(t, 0, 'More')
      .tap('$.scrim', 'tap outside the sheet')
      .ok(function () { return big() === '20'; }, 'the running timer still has 20 minutes')
      .tap('Pause')
      .tap('Skip')
      .ok(function () { return big() === '3'; }, 'the short break is 3 minutes')
      .home()
      .launch('focus')
      .ok(function () { return big() === '3' && mode() === 'Short break'; }, 'kept after reopening');
    clean(t);
  });

  T('A focus session finishing in the app: the last seconds, a flash, Start break; logged, counted, charted', function (t) {
    clean(t);
    running(t, 'work', 4000, 0);
    t.launch('focus')
      .ok(function () { return big() === '10' && unit() === 'seconds left'; }, 'the last seconds, in steps of 10')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the session ends', 9000)
      .see('Focus session done')
      .see('25 minutes of focus. Time for a short break (5 min).')
      .kv('focus', 'log', function (v) { return v && v.length === 1 && v[0].date === D.ymd(0) && v[0].minutes === 25; })
      .tap('Start break')
      .noOverlay()
      .ok(function () { return mode() === 'Short break' && startLabel() === 'Pause'; }, 'the break is running')
      .ok(function () { return D.barIs('Focus Session 2 of 4 · 1 completed') && dots() === '1/4'; }, 'one completed')
      .ok(function () { return todayLine() === '25 minutes of focus in 1 session'; }, 'today: 25 minutes in 1 session')
      .ok(function () { return chart()[6] === 'Today=25'; }, 'the chart shows 25 today');
    clean(t);
  });

  T('A break finishing in the app: Cancel waits, Start focus starts', function (t) {
    clean(t);
    running(t, 'short', 4000, 1);
    t.launch('focus')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the break ends', 9000)
      .see('Break is over')
      .see('Ready for the next 25-minute focus session?')
      .tap('Cancel')
      .noOverlay()
      .ok(function () { return mode() === 'Focus' && startLabel() === 'Start' && big() === '25'; }, 'focus, waiting')
      .kv('focus', 'log', function (v) { return !v || v.length === 0; }, 500);
    running(t, 'short', 4000, 1);
    t.launch('focus')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the break ends again', 9000)
      .tap('Start focus')
      .ok(function () { return mode() === 'Focus' && startLabel() === 'Pause'; }, 'focus is running');
    clean(t);
  });

  T('After the set (4 sessions) comes the long break', function (t) {
    clean(t);
    running(t, 'work', 4000, 3);
    t.launch('focus')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the session ends', 8000)
      .see('Time for a long break (15 min).')
      .tap('Start break')
      .ok(function () { return mode() === 'Long break' && big() === '15'; }, 'a 15-minute long break')
      .ok(function () { return D.barIs('Focus Session 1 of 4 · 4 completed') && dots() === '0/4'; }, 'a new set begins');
    clean(t);
  });

  T('Finished while away: a quiet toast, logged on the day it ended; old log entries are dropped', function (t) {
    clean(t);
    D.put(t, 'focus', 'log', [{ date: D.ymd(-1), minutes: 50 }, { date: D.ymd(-3), minutes: 25 }, { date: D.ymd(-200), minutes: 25 }]);
    running(t, 'work', -2 * MIN, 0);
    t.launch('focus')
      .toast('A focus session finished while you were away')
      .ok(function () { return !ST.layer().querySelector('.dialog'); }, 'no dialog')
      .ok(function () { return mode() === 'Short break' && startLabel() === 'Start'; }, 'the break waits')
      .kv('focus', 'log', function (v) {
        return v && v.length === 3 && v[2].date === U.ymd(new Date(Date.now() - 2 * MIN + KOS.time.offsetMs)) && v[2].minutes === 25 && v[0].date === D.ymd(-1) || JSON.stringify(v);
      })
      .ok(function () { var c = chart(); return c[5].split('=')[1] === '50' && c[3].split('=')[1] === '25'; }, 'the chart shows yesterday’s 50 and 25 three days ago')
      .home();
    running(t, 'short', -MIN, 1);
    t.launch('focus')
      .toast('Your break ended while you were away')
      .ok(function () { return mode() === 'Focus' && startLabel() === 'Start'; }, 'focus waits');
    clean(t);
  });

  T('Sessions logged elsewhere show up in today’s total and the chart when Focus opens', function (t) {
    clean(t);
    D.put(t, 'focus', 'log', []);
    D.elsewhere(t, 'focus', 'log', [{ date: D.ymd(0), minutes: 40 }, { date: D.ymd(0), minutes: 25 }]);
    t.launch('focus')
      .until(function () { return todayLine() === '65 minutes of focus in 2 sessions'; }, 'today: 65 minutes in 2 sessions')
      .ok(function () { return chart()[6] === 'Today=65'; }, 'the chart shows 65 today');
    clean(t);
  });

  T('Do not disturb: a calm full-screen view (says when the timer isn’t running), tap to return; it closes when the session ends', function (t) {
    clean(t);
    t.launch('focus')
      .tap('Do not disturb')
      .see('The timer is not running')
      .see('Tap anywhere to return')
      .ok(function () { var c = ST.layer().querySelector('.fo-calm'); return c && ST.norm(c.querySelector('.fo-cbig').textContent) === '25' && ST.norm(c.querySelector('.fo-cunit').textContent) === 'Focus · minutes'; }, 'it shows the time')
      .tap('$.fo-calm', 'tap the calm view')
      .noOverlay()
      .tap('Start')
      .tap('Do not disturb')
      .ok(function () { return ST.norm(ST.layer().querySelector('.fo-cunit').textContent) === 'Focus · minutes left'; }, 'the running time')
      .tap('$.fo-calm', 'tap the calm view')
      .noOverlay();
    running(t, 'work', 3000, 0);
    t.launch('focus')
      .tap('Do not disturb')
      .ok(function () { return ST.norm(ST.layer().querySelector('.fo-cunit').textContent) === 'Focus · seconds left' && ST.norm(ST.layer().querySelector('.fo-cbig').textContent) === '10'; }, 'the last seconds')
      .until(function () { return !ST.layer().querySelector('.fo-calm') && !!ST.layer().querySelector('.dialog'); }, 'the calm view closed for the dialog', 8000)
      .see('Focus session done')
      .tap('Cancel')
      .noOverlay();
    clean(t);
  });
})();

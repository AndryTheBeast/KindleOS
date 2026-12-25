/* Today › Week in review: the week's tasks done, habits against their goal,
 * the moods day by day, focus, notes, next week's events; last week and this
 * week; Save as a note; Find "weekly"; the text it saves.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.kit) return;
  var K = ST.kit, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Today', name, fn, o); };
  ST.alike('today', /^ST .+$/, 'an item');
  ST.alike('today', /^Week of .+$/, 'a week');
  ST.alike('today', /^\d+[–-]\d+ \w+$|^\d+ \w+ – \d+ \w+$/, 'a week’s dates');

  var W = KOS.weekReview;
  function at(start, days, hour) { return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, hour || 12).getTime(); }
  function ymdAt(start, days) { return U.ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + days)); }
  // a section heading of the review (it opens its app)
  function heading(name) {
    var l = ST.layer().querySelectorAll('.td-sec');
    for (var i = 0; i < l.length; i++) if (ST.norm(l[i].textContent) === name) return l[i];
    return null;
  }
  function texts(css) {
    var out = [];
    U.each(ST.layer().querySelectorAll(css), function (el) { out.push(ST.norm(el.textContent)); });
    return out;
  }

  function seed(t, start) {
    var log = {};
    log[ymdAt(start, 0)] = true; log[ymdAt(start, 1)] = true; log[ymdAt(start, 2)] = true;
    var je = {};
    je[ymdAt(start, 0)] = { text: 'ST fine', mood: 4, updated: 1 };
    je[ymdAt(start, 2)] = { text: 'ST good day', mood: 4, updated: 1 };
    je[ymdAt(start, 3)] = { text: 'ST meh', mood: 3, updated: 1 };
    K.put(t, 'todo', 'items', [
      { id: 'st-w1', text: 'ST Buy milk', done: true, doneAt: ymdAt(start, 1), due: '', priority: 0, list: '', created: 1 },
      { id: 'st-w2', text: 'ST Call the bank', done: true, doneAt: ymdAt(start, 3), due: '', priority: 0, list: '', created: 1 },
      { id: 'st-w3', text: 'ST Old one', done: true, doneAt: ymdAt(start, -2), due: '', priority: 0, list: '', created: 1 },
      { id: 'st-w4', text: 'ST Still open', done: false, due: '', priority: 0, list: '', created: 1 }]);
    K.put(t, 'habits', 'items', [{ id: 'st-h1', name: 'ST Walk', icon: 'sun', target: 3, log: log, created: 1 },
      { id: 'st-h2', name: 'ST Stretch', icon: 'habit', target: 5, log: {}, created: 1 }]);
    K.put(t, 'journal', 'entries', je);
    K.put(t, 'focus', 'log', [{ date: ymdAt(start, 1), minutes: 25 }, { date: ymdAt(start, 2), minutes: 50 }, { date: ymdAt(start, -1), minutes: 25 }]);
    K.put(t, 'notes', 'items', [{ id: 'st-n1', title: 'ST note', body: '', pinned: false, tags: [], created: at(start, 1), updated: at(start, 1) }]);
    K.put(t, 'calendar', 'events', [{ id: 'st-e1', title: 'ST Dentist', date: ymdAt(start, 8), time: '09:30', end: '', allDay: false }]);
    return K.put(t, 'calendar', 'feedEvents', []);
  }

  T('Week in review: done, habits, moods, focus, notes, next week; last week; Save as a note', function (t) {
    var start = W.weekOf(KOS.time.now()), title = '';
    K.save(t, ['todo/items', 'habits/items', 'journal/entries', 'focus/log', 'notes/items', 'calendar/events', 'calendar/feedEvents'], ['weekStart']);
    t['do']('weeks start on Monday', function () { KOS.settings.set('weekStart', 1); start = W.weekOf(KOS.time.now()); title = 'Week of ' + start.getDate() + ' ' + KOS.time.MONTHS[start.getMonth()] + ' ' + start.getFullYear(); });
    seed(t, W.weekOf(KOS.time.now()));
    t.ok(function () {
      var w = W.data(start, null);
      return w.done.length === 2 && w.done[0].text === 'ST Buy milk' && w.habits[0].days === 3 && w.entries === 3 &&
        w.moods.join() === '4,0,4,3,0,0,0' && w.focusMin === 75 && w.focusN === 2 && w.notes === 1 && w.next.length === 1 && W.mostMood(w.moods) === 'Good' || JSON.stringify(w).slice(0, 300);
    }, 'the week’s data: 2 done (not last week’s), habit days, moods, 75 min of focus, a note, next week’s event')
      .launch('today')
      // Today's own row, "Your week in review", shows only on the week's first
      // and last day: on those days it is used here (on a Monday the full run
      // saw it and no test had tapped it: Coverage failed, 2026-12-21)
      .step('on the week’s first or last day, Today’s row opens the review too', function (done) {
        var r = ST.find('Your week in review');
        if (!r) return done();
        r.click();
        var end = Date.now() + 6000;
        (function poll() {
          if (/^Week in review /.test(ST.daily.bar())) { KOS.shell.back(); return setTimeout(function () { done(); }, 500); }
          if (Date.now() > end) return done('the review did not open from the row');
          setTimeout(poll, 100);
        })();
      })
      .tap('Week in review')
      .until(function () { return /^Week in review /.test(ST.daily.bar()); }, 'the review, from Today’s button')
      .tap('This week')
      .until(function () { return ST.daily.bar() === 'Week in review ' + W.span(start); }, 'this week, with its dates')
      .see('ST Buy milk').see('ST Call the bank')
      .ok(function () { return !ST.find('ST Old one') && !ST.find('ST Still open'); }, 'last week’s and open tasks left out')
      .see('3 of 7 days · goal met')
      // each habit under its own picture, a tick at the end of what was met
      .ok(function () { var r = K.row(/^ST Walk$/); return K.iconIs(r.querySelector('.r-ic'), 'sun') && K.iconIs(r.querySelector('.r-end span') || r.querySelector('.r-end'), 'check'); }, 'ST Walk: its sun, and the tick')
      .ok(function () { var r = K.row(/^ST Walk$/); return r.querySelector('.r-end').offsetWidth < r.offsetWidth * 0.2; }, 'the tick takes no more room than a chevron: the name has the rest')
      .ok(function () { var r = K.row(/^ST Stretch$/); return K.iconIs(r.querySelector('.r-ic'), 'habit') && !r.querySelector('.r-end svg'); }, 'ST Stretch: no tick')
      .see('0 of 7 days · goal 5 a week')
      .ok(function () { return texts('.td-mood .td-md').join().toUpperCase() === 'MON,TUE,WED,THU,FRI,SAT,SUN' || texts('.td-mood .td-md').join(); }, 'seven days, Monday first')
      .ok(function () { return texts('.td-mood .td-mw').join() === 'Good,–,Good,Okay,–,–,–'; }, 'each day’s mood')
      .see('3 entries · mostly good')
      .see('1 h 15 min of focus').see('2 sessions')
      .see('1 new note')
      .see('ST Dentist')
      .tap('Save as a note')
      .toast(/^Saved to Notes: Week of \d+ \w+ \d{4}$/)
      .kv('notes', 'items', function (v) {
        var n = v && v[0];
        return n && n.title === title && n.tags[0] === 'review' && n.body.indexOf('## Done\n\n- [x] ST Buy milk\n- [x] ST Call the bank') === 0 &&
          n.body.indexOf('- ST Walk: 3 of 7 days (goal met)') > -1 && n.body.indexOf('3 entries. ') > -1 && n.body.indexOf('1 h 15 min in 2 sessions.') > -1 &&
          /## Next week\n\n- \w{3} \d+, 09:30: ST Dentist$/.test(n.body) || (n ? n.title + ' | ' + n.body.slice(0, 200) : 'no note');
      })
      // each heading opens its app; Back comes back to the review
      .step('headings', function (done) { done(); });
    ST.sa.tapEl(t, 'the Done heading', function () { return heading('Done'); })
      .until(function () { return KOS.shell.current === 'todo'; }, 'Done opens To-Do')
      .back()
      .until(function () { return /^Week in review /.test(ST.daily.bar()); }, 'back on the review');
    ST.sa.tapEl(t, 'the Next week heading', function () { return heading('Next week'); })
      .until(function () { return KOS.shell.current === 'calendar'; }, 'Next week opens Calendar')
      .back()
      .until(function () { return /^Week in review /.test(ST.daily.bar()); }, 'back on the review again')
      .tap('Last week')
      .until(function () { var s = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7); return ST.daily.bar() === 'Week in review ' + W.span(s); }, 'last week')
      .see('ST Old one')
      .see('No new notes')
      // an empty section's row opens its app too
      .tapIf('Nothing in the calendar yet')
      .until(function () { return KOS.shell.current === 'calendar' || /^Week in review /.test(ST.daily.bar()); }, 'Calendar, or the review when the row isn’t there')
      .home();
    K.restore(t);
  });

  T('Find “weekly” opens the review; the week’s dates read well', function (t) {
    t.ok(function () { return W.span(new Date(2026, 11, 14)) === '14–20 December' && W.span(new Date(2026, 11, 28)) === '28 December – 3 January'; }, 'one month, two months')
      .home()
      .tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'weekly')
      .tap('Week in review')
      .until(function () { return /^Week in review /.test(ST.daily.bar()); }, 'the review')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'back in Find', 4000)
      .tap('Week in review')
      .until(function () { return /^Week in review /.test(ST.daily.bar()); }, 'the review again')
      .tapIf('Nothing ticked off')
      .until(function () { return KOS.shell.current === 'todo' || /^Week in review /.test(ST.daily.bar()); }, 'To-Do, or the review when the row isn’t there')
      .home();
  });
})();

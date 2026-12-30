/* Find (shell.js openFind and every KOS.find.register): the empty and "no
 * matches" states, the 60-result limit, and every kind of result opening the
 * right place: apps, tasks, notes, sketches, events, subscription events,
 * journal, books and articles (library.js), highlights (highlights.js), Today
 * and the quote of the day (today.js), Settings sections (settings.js).
 *
 * Data is put on the kernel only (not in this Kindle's cache), as after a
 * restore: Find must still see it.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Find', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var FIELD = 'Search apps, notes, tasks, events…';

  // on the kernel only: this Kindle's cached copy is dropped
  function seed(t, app, key, value) {
    return t['do']('forget the cached ' + app + '/' + key, function () { try { localStorage.removeItem('kos.kv.' + app + '.' + key); } catch (e) {} })
      .api('PUT', '/api/kv/' + app + '/' + key, value);
  }
  function openFind(t) {
    return t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find'; }, 'Find is open');
  }
  function group(name) {
    var s = ST.layer().querySelectorAll('.section-title');
    for (var i = 0; i < s.length; i++) if (ST.norm(s[i].textContent).toLowerCase() === name.toLowerCase()) return s[i].nextSibling;
    return null;
  }
  function rows(name) {
    var g = group(name), out = [];
    if (!g) return out;
    var r = g.querySelectorAll('.row');
    for (var i = 0; i < r.length; i++) out.push({ el: r[i], title: ST.norm(r[i].querySelector('.r-title').textContent), sub: r[i].querySelector('.r-sub') ? ST.norm(r[i].querySelector('.r-sub').textContent) : '' });
    return out;
  }
  function row(name, title) {
    var l = rows(name);
    for (var i = 0; i < l.length; i++) if (title instanceof RegExp ? title.test(l[i].title) : l[i].title === title) return l[i];
    return null;
  }
  // search, wait for a result, tap it
  function pick(t, term, name, title, what) {
    openFind(t)
      .type(FIELD, term)
      .until(function () { return !!row(name, title); }, 'Find shows “' + title + '” under ' + name + ' for “' + term + '”');
    return A.tapEl(t, what || 'the ' + name + ' result', function () { var r = row(name, title); return r && r.el; });
  }
  // the page's title, without its subtitle
  function barTitle() { var b = ST.layer().querySelector('.bar-t'); return b && b.firstChild ? ST.norm(b.firstChild.nodeValue || b.firstChild.textContent) : ''; }

  var today = A.ymd(0), later = A.ymd(3);

  T('Find starts empty, needs two letters, and says when nothing matches', function (t) {
    openFind(t)
      .see('Find anything')
      .see('Type at least two letters to search every app at once, or a command such as “timer 10”, “dark” or “task buy milk friday”.')
      .type(FIELD, 'q')
      .wait(500)
      .see('Find anything')
      .type(FIELD, 'qqxxzzy')
      .see('No matches')
      .see('Nothing contains “qqxxzzy”.')
      .ok(function () { return !ST.layer().querySelector('.section-title'); }, 'no result groups')
      .type(FIELD, '  CALC  ')
      .until(function () { return !!row('Apps', 'Calculator'); }, 'case and spaces don’t matter')
      .type(FIELD, '')
      .see('Find anything');
  });

  T('Apps: by name or description; a result opens the app', function (t) {
    openFind(t)
      .type(FIELD, 'lists and due')
      .until(function () { return !!row('Apps', 'To-Do'); }, 'To-Do is found by its description')
      .ok(function () { return row('Apps', 'To-Do').sub === KOS.apps.get('todo').description; }, 'the result shows the description');
    pick(t, 'calcul', 'Apps', 'Calculator')
      .until(function () { return KOS.shell.current === 'calculator'; }, 'Calculator opens');
  });

  T('Tasks, notes, sketches, events and the journal open where they are', function (t) {
    seed(t, 'todo', 'items', [
      { id: 'stf-t1', text: 'Buy zebra paint', done: false, due: today, priority: 0, list: 'Personal', notes: '', created: Date.now() },
      { id: 'stf-t2', text: 'Old chore', done: true, due: '', priority: 0, list: 'Personal', notes: 'about the zebra crossing', created: Date.now() }
    ]);
    seed(t, 'notes', 'items', [{ id: 'stf-n1', title: 'Zebra facts', body: 'Every coat is different. A group of zebras is a dazzle.', pinned: false, tags: [], created: Date.now(), updated: Date.now() }]);
    seed(t, 'sketch', 'items', [{ id: 'stf-s1', title: 'Zebra drawing', created: Date.now(), updated: Date.now(), paper: 'blank', w: 0, h: 0, strokes: [] }]);
    seed(t, 'calendar', 'events', [{ id: 'stf-e1', title: 'Zebra parade', date: later, time: '10:00', end: '11:00', allDay: false, repeat: 'weekly', location: 'Zoo', notes: '' }]);
    var entries = {};
    entries[today] = { text: 'Drew a zebra today.\nIt was fun.', mood: 4, updated: Date.now() };
    seed(t, 'journal', 'entries', entries);
    openFind(t)
      .type(FIELD, 'zebra')
      .until(function () { return !!group('Tasks') && !!group('Notes') && !!group('Sketches') && !!group('Events') && !!group('Journal'); }, 'every kind is found')
      .ok(function () { var r = row('Tasks', 'Buy zebra paint'); return r && r.sub === 'Today'; }, 'an open task shows its due date')
      .ok(function () { var r = row('Tasks', 'Old chore'); return r && r.sub === 'Done' && !!r.el.querySelector('.r-ic svg'); }, 'a done task (matched in its notes) says Done')
      .ok(function () { var r = row('Notes', 'Zebra facts'); return r && r.sub === '…A group of zebras is a dazzle.' || r && r.sub; }, 'a note shows the text around the match, from a whole word on')
      .ok(function () { var r = row('Sketches', 'Zebra drawing'); return r && r.sub === '0 strokes'; }, 'a sketch shows its strokes')
      .ok(function () { var r = row('Events', 'Zebra parade'); return r && r.sub === KOS.time.dateShort(U.parseYmd(later)) + (later.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + later.slice(0, 4)) + ' · 10:00 – 11:00 · Every week' || r && r.sub; }, 'an event shows its date, time and repeat')
      .ok(function () { var r = row('Journal', ST.dateLong(U.parseYmd(today))); return r && r.sub === 'Drew a zebra today. It was fun.'; }, 'a journal entry shows its day and text');
    A.tapEl(t, 'the task result', function () { return row('Tasks', 'Buy zebra paint').el; })
      .until(function () { return KOS.shell.current === 'todo'; }, 'To-Do opens')
      // on that task: its editor, with the text in the field
      .until(function () {
        var f = ST.layer().querySelectorAll('input, textarea');
        for (var i = 0; i < f.length; i++) if (f[i].value === 'Buy zebra paint') return true;
        return false;
      }, 'on that task');
    pick(t, 'zebra', 'Notes', 'Zebra facts')
      .until(function () { return KOS.shell.current === 'notes'; }, 'Notes opens')
      .until(function () { var i = ST.layer().querySelector('.pad h1'); return i && i.textContent === 'Zebra facts'; }, 'on that note');
    pick(t, 'zebra', 'Sketches', 'Zebra drawing')
      .until(function () { return KOS.shell.current === 'sketch'; }, 'Sketch opens')
      .until(function () { return barTitle() === 'Zebra drawing'; }, 'on that sketch');
    pick(t, 'zebra', 'Events', 'Zebra parade')
      .until(function () { return KOS.shell.current === 'calendar'; }, 'Calendar opens')
      .see(ST.dateLong(U.parseYmd(later)))
      .see('Zebra parade');
    pick(t, 'zebra', 'Journal', ST.dateLong(U.parseYmd(today)))
      .until(function () { return KOS.shell.current === 'journal'; }, 'Journal opens')
      .until(function () { var a = ST.layer().querySelector('textarea'); return a && a.value === 'Drew a zebra today.\nIt was fun.'; }, 'on that day’s entry');
    // leave no data behind
    A.del(t, 'todo', 'items');
    A.del(t, 'notes', 'items');
    A.del(t, 'sketch', 'items');
    A.del(t, 'calendar', 'events');
    A.del(t, 'journal', 'entries');
  }, { timeout: 150000 });

  T('Subscription events: the next time each happens, with its calendar’s name', function (t) {
    var feedId = null, next = null;
    t.api('POST', '/api/calendar/feeds', { url: ST.fixtures + '/feed.ics', name: 'Self-test Feed' }, function (d) { feedId = d && d.id; return !!feedId || JSON.stringify(d); })
      .step('the subscription’s events arrive', function (done) {
        var end = Date.now() + 8000;
        (function poll() {
          KOS.get('/api/kv/calendar/feedEvents', function (err, l) {
            var runs = (l || []).filter(function (e) { return e.title === 'Feed weekly run' && e.date >= today; }).map(function (e) { return e.date; }).sort();
            if (runs.length > 1) { next = runs[0]; return done(); }
            if (Date.now() > end) return done('feedEvents: ' + JSON.stringify(l).slice(0, 200));
            setTimeout(poll, 300);
          });
        })();
      })
      ['do']('forget the cached subscription', function () {
        try { localStorage.removeItem('kos.kv.calendar.feedEvents'); localStorage.removeItem('kos.kv.calendar.feeds'); } catch (e) {}
      });
    openFind(t)
      .type(FIELD, 'feed weekly')
      .until(function () { return rows('Events').length === 1; }, 'a repeating subscribed event is found once')
      .ok(function () { var r = row('Events', 'Feed weekly run'); return r && /^(Today|Tomorrow|[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}( \d{4})?) · 07:00 – 07:30 · Self-test Feed$/.test(r.sub) || r && r.sub; }, 'at its next date, with the calendar’s name');
    A.tapEl(t, 'the subscription result', function () { return row('Events', 'Feed weekly run').el; })
      .until(function () { return KOS.shell.current === 'calendar'; }, 'Calendar opens')
      .see('Feed weekly run')
      .ok(function () { return ST.textIn().indexOf(ST.dateLong(U.parseYmd(next))) >= 0; }, 'on the event’s day')
      .step('unsubscribe', function (done) { KOS.api('DELETE', '/api/calendar/feeds/' + feedId, null, function (err) { done(err ? err.message : null); }); });
  });

  T('Books and articles open in the Library', function (t) {
    var article = 'kindleos/user/Articles/Zebra Article.txt';
    t.api('POST', '/api/fs/write?path=' + encodeURIComponent(article), 'Zebra Article\n\nStripes all the way down.', null, { raw: true })
      // the Library refreshes the list Find searches
      .launch('library')
      .wait(1500);
    openFind(t)
      .type(FIELD, 'self-test')
      .until(function () { return !!row('Books', 'Self-test Book') && !!row('Books', 'Self-test Story'); }, 'the books are found')
      .ok(function () { return !row('Books', 'Self-test Guide') || 'the locked PDF is found'; }, 'but not the locked one: KindleOS doesn’t read it, so it isn’t offered')
      .ok(function () { return !!row('Books', 'Self-test Book').el.querySelector('.r-ic svg'); }, 'with a book icon');
    A.tapEl(t, 'the book result', function () { return row('Books', 'Self-test Book').el; })
      .until(function () { return KOS.shell.current === 'library'; }, 'the Library opens')
      .until(function () { return KOS.reader.page && KOS.reader.page.el.parentNode && KOS.reader.page.reader.ready(0); }, 'an EPUB opens in our own reader', 8000)
      .ok(function () { return barTitle() === 'Self-test Book'; }, 'the right one')
      .home(); // a book has the whole screen, no Find button
    pick(t, 'self-test story', 'Books', 'Self-test Story')
      .until(function () { return KOS.shell.current === 'library' && barTitle() === 'Self-test Story'; }, 'a text opens in the reader');
    pick(t, 'zebra', 'Books', 'Zebra Article')
      .until(function () { return KOS.shell.current === 'library' && barTitle() === 'Zebra Article'; }, 'an article opens in the reader');
    openFind(t)
      .type(FIELD, 'zebra')
      .until(function () { var r = row('Books', 'Zebra Article'); return r && r.sub === 'Article'; }, 'an article says Article')
      .step('delete the article', function (done) { KOS.post('/api/fs/delete', { path: article }, function (err) { done(err ? err.message : null); }); })
      .launch('library')
      .wait(1000)
      .home();
    A.del(t, 'library', 'places'); // the book opened here isn't being read
  });

  T('Highlights: a passage opens its book’s highlights', function (t) {
    // the Highlights app refreshes the list Find searches
    t.launch('highlights').wait(1500);
    openFind(t)
      .type(FIELD, 'little is needed')
      .until(function () { var r = row('Highlights', 'Meditations'); return r && /^Very little is needed/.test(r.sub); }, 'the passage is found under its book');
    A.tapEl(t, 'the highlight result', function () { return row('Highlights', 'Meditations').el; })
      .until(function () { return KOS.shell.current === 'highlights' && barTitle() === 'Meditations'; }, 'the book’s highlights open');
  });

  T('Today: the day’s summary and the quote of the day', function (t) {
    var q = KOS.widgets.quoteOfTheDay();
    pick(t, 'agenda', 'Today', ST.dateLong())
      .until(function () { return KOS.shell.current === 'today'; }, 'Today opens');
    openFind(t)
      .type(FIELD, 'plan')
      .until(function () { var r = row('Today', ST.dateLong()); return r && /event.*due/.test(r.sub); }, 'other words find it too, with the day’s summary');
    pick(t, q[0].slice(0, 14), 'Today', q[0], 'the quote result')
      .until(function () { return KOS.shell.current === 'today'; }, 'the quote opens Today');
  });

  T('Settings: a section by what it holds', function (t) {
    pick(t, 'ghosting', 'Settings', 'Display & refresh')
      .until(function () { return KOS.shell.current === 'settings' && barTitle() === 'Display & refresh'; }, 'Settings opens on that section');
  });

  T('At most 60 results', function (t) {
    var many = [];
    for (var i = 0; i < 70; i++) many.push({ id: 'stf-b' + i, text: 'Bulk errand ' + i, done: false, due: '', priority: 0, list: 'Personal', notes: '', created: Date.now() });
    seed(t, 'todo', 'items', many);
    openFind(t)
      .type(FIELD, 'bulk errand')
      .until(function () { return rows('Tasks').length === 60; }, 'sixty results, not seventy');
    A.del(t, 'todo', 'items');
  });
  T('Commands: a timer, a task, a theme, a note and a sum are done from Find; the parsers', function (t) {
    var C = KOS.commands, theme = null, noteId = null;
    t.ok(function () {
      var D = C.parseDuration;
      return D('10') === 600000 && D('10m') === 600000 && D('90 s') === 90000 && D('1h') === 3600000 && D('1h30') === 5400000 &&
        D('1 h 30 min') === 5400000 && D('1:30') === 5400000 && D('ten') === 0 && D('10 apples') === 0;
    }, 'durations: 10, 10m, 90 s, 1h, 1h30, 1 h 30 min, 1:30; not “ten” or “10 apples”')
      .ok(function () {
        var wed = new Date(2026, 11, 16, 9, 0), P = function (s) { var r = C.parseDue(s, wed); return r.rest + '|' + r.due; };
        return P('buy milk friday') === 'buy milk|2026-12-18' && P('call bank tomorrow') === 'call bank|2026-12-17' &&
          P('pay rent wednesday') === 'pay rent|2026-12-23' && P('plan trip in 3 days') === 'plan trip|2026-12-19' &&
          P('read on sat') === 'read|2026-12-19' && P('water plants today') === 'water plants|2026-12-16' &&
          P('fix the monday report') === 'fix the monday report|' && P('call mum next week') === 'call mum|2026-12-23';
      }, 'due dates: a day’s name is the next one (1 to 7 days on), tomorrow, in N days, next week; a word in the middle stays')
      .ok(function () {
        // Wednesday 16 December 2026, 09:00; the week begins on Monday
        var wed = new Date(2026, 11, 16, 9, 0), bad = [];
        function is(s, want) { var r = C.parseWhen(s, wed), got = [r.rest, r.due, r.time, r.end].join('|'); if (got !== want) bad.push(s + ' → ' + got); }
        is('dentist friday 10:00', 'dentist|2026-12-18|10:00|');
        is('dentist at 10 on friday', 'dentist|2026-12-18|10:00|');
        is('dentist friday at 5pm', 'dentist|2026-12-18|17:00|');
        is('meeting tomorrow 10-11:30', 'meeting|2026-12-17|10:00|11:30');
        is('lunch 1-2pm', 'lunch||13:00|14:00');
        is('party 24 dec 20:00', 'party|2026-12-24|20:00|');
        is('dinner on the 3rd of january at noon', 'dinner|2027-01-03|12:00|');
        is('taxes 15 march', 'taxes|2027-03-15||');
        is('taxes march 15', 'taxes|2027-03-15||');
        is('trip 2027-02-01', 'trip|2027-02-01||');
        is('gym next friday', 'gym|2026-12-25||');
        is('gym next monday', 'gym|2026-12-21||');
        is('call mum in 2 weeks', 'call mum|2026-12-30||');
        is('rent next month', 'rent|2027-01-16||');
        is('10:00 dentist', 'dentist||10:00|');
        is('tomorrow dentist 10:00', 'dentist|2026-12-17|10:00|');
        is('friday dentist 10:00', 'dentist|2026-12-18|10:00|');
        // what is no day and no time stays as it was said
        is('pay 12.50', 'pay 12.50|||');
        is('buy 2-3 apples', 'buy 2-3 apples|||');
        is('buy 2-3', 'buy 2-3|||');
        is('read chapter 25:00', 'read chapter 25:00|||');
        is('sunday roast', 'sunday roast|||');
        is('thank you at 31 june', 'thank you at 31 june|||');
        is('friday', 'friday|||');
        return bad.length ? bad.join('; ') : true;
      }, 'days and times in words')
      .ok(function () {
        return C.calc('12*7') === 84 && C.calc('(3+4)/2') === 3.5 && C.calc('2^10') === 1024 && C.calc('15% * 80') === 12 &&
          C.calc('3 × 4 ÷ 2') === 6 && C.calc('10/0') === null && C.calc('2024') === null && C.calc('alert(1)') === null && C.calc('1+') === null;
      }, 'sums: never eval; nothing for a plain number, a division by zero or a broken sum');
    openFind(t)
      .see('or a command such as “timer 10”, “dark” or “task buy milk friday”.')
      // a timer
      .type(FIELD, 'timer 10')
      .until(function () { var r = row('Do', 'Start a 10-minute timer'); return r && /^Clock · ends at \d\d?:\d\d/.test(r.sub); }, 'Do: Start a 10-minute timer');
    A.tapEl(t, 'the timer', function () { return row('Do', 'Start a 10-minute timer').el; });
    t.until(function () { return KOS.shell.current === 'clock'; }, 'Clock opens on the timer')
      .kv('clock', 'timer', function (v) { return v && v.state === 'run' && v.total === 600000; })
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back returns to Find')
      .do(function () { KOS.kv('clock').put('timer', { state: 'idle', total: 600000, end: 0, remain: 0 }); });
    // a task, with a date and a priority
    t.type(FIELD, 'task buy oat milk tomorrow !')
      .until(function () { var r = row('Do', 'Add the task “Buy oat milk”'); return r && r.sub === 'To-Do · due tomorrow · high priority'; }, 'Do: Add the task “Buy oat milk”, due tomorrow');
    A.tapEl(t, 'add it', function () { return row('Do', 'Add the task “Buy oat milk”').el; });
    t.toast('Added to To-Do, due tomorrow')
      .until(function () { return ST.layer().querySelector('input').value === '' && !group('Do'); }, 'the box is cleared, so it isn’t added twice')
      .kv('todo', 'items', function (v) { var it = v && v[0]; return it && it.text === 'Buy oat milk' && it.due === A.ymd(1) && it.priority === 1; })
      .do(function () { KOS.kv('todo').put('items', (KOS.kv('todo').peek('items', []) || []).filter(function (x) { return x.text !== 'Buy oat milk'; })); });
    // the theme, and back
    t.do(function () { theme = KOS.settings.get('theme', 'paper'); KOS.settings.set({ theme: 'paper' }); })
      .type(FIELD, 'dark')
      .until(function () { return !!row('Do', 'Switch to Ink (dark)'); }, 'Do: Switch to Ink (dark)');
    A.tapEl(t, 'switch', function () { return row('Do', 'Switch to Ink (dark)').el; });
    t.toast('Theme: Ink (dark)')
      .until(function () { return U.hasClass(document.body, 't-ink'); }, 'the theme is Ink')
      .type(FIELD, 'dark')
      .until(function () { var r = row('Do', 'The theme is Ink (dark)'); return r && /^Already on/.test(r.sub); }, 'already on says so')
      .type(FIELD, 'light')
      .until(function () { return !!row('Do', 'Switch to Paper (light)'); }, 'Do: Switch to Paper (light)');
    A.tapEl(t, 'switch back', function () { return row('Do', 'Switch to Paper (light)').el; });
    t.until(function () { return U.hasClass(document.body, 't-paper'); }, 'Paper again')
      .do(function () { KOS.settings.set({ theme: theme }); });
    // a note, opened to go on writing
    t.type(FIELD, 'note Call mum about Sunday')
      .until(function () { return !!row('Do', 'New note “Call mum about Sunday”'); }, 'Do: New note');
    A.tapEl(t, 'the note', function () { return row('Do', 'New note “Call mum about Sunday”').el; });
    t.until(function () { var ta = ST.layer().querySelector('textarea'); return KOS.shell.current === 'notes' && ta && ta.value === 'Call mum about Sunday'; }, 'the note opens with the text')
      .kv('notes', 'items', function (v) { noteId = v && v[0] && v[0].id; return v && v[0].body === 'Call mum about Sunday'; })
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back returns to Find')
      .do(function () { KOS.kv('notes').put('items', (KOS.kv('notes').peek('items', []) || []).filter(function (x) { return x.id !== noteId; })); KOS.kv('notes').del('hist-' + noteId); });
    // sums, and what isn't a command
    t.type(FIELD, '(3+4)/2')
      .until(function () { var r = row('Do', '= 3.5'); return r && r.sub === '(3+4)/2 · tap to open the Calculator'; }, 'Do: = 3.5')
      .type(FIELD, '1250*12')
      .until(function () { return !!row('Do', '= 15 000'); }, 'thousands are spaced')
      .type(FIELD, '10 km in miles')
      .until(function () { var r = row('Do', '= 6.2137119 mi'); return r && r.sub === '10 km · tap for the converter'; }, 'units')
      .type(FIELD, 'lock')
      .until(function () { return !!row('Do', 'Lock the Kindle'); }, 'lock')
      .type(FIELD, 'light 8')
      .until(function () { return !!row('Do', 'Front light to 33%'); }, 'the front light')
      .type(FIELD, 'wifi off')
      .until(function () { return !!row('Do', 'Turn Wi-Fi off'); }, 'Wi-Fi')
      .type(FIELD, 'timer tomorrow')
      .wait(400)
      .ok(function () { return !group('Do'); }, 'no Do for what isn’t a command');
  });

  T('Commands: an equation, a graph, a derivative, an integral and a function’s value, solved from Find', function (t) {
    ST.kit.save(t, ['calculator/history', 'calculator/face', 'calculator/graph', 'calculator/solve', 'calculator/angle'], []);
    openFind(t);
    [['x^2 - 3x + 2 = 0', 'x = 1 or x = 2'], ['solve 2x + 3 = 11', 'x = 4'], ['plot sin(x)/x', 'Plot y = sin(x)/x'], ['derivative of x^3 at 2', '12'], ['integral of x^2 from 0 to 3', '= 9'], ['sqrt(16)', '= 4'], ['sin 30', '= 0.5']].forEach(function (x) {
      t.type(FIELD, x[0]).until(function () { return !!row('Do', x[1]); }, x[0] + ' → ' + x[1]);
    });
    t.type(FIELD, 'plot sin(x)/x').until(function () { return !!row('Do', 'Plot y = sin(x)/x'); }, 'the graph is offered');
    A.tapEl(t, 'the result', function () { return row('Do', 'Plot y = sin(x)/x').el; })
      .until(function () { return KOS.shell.current === 'calculator' && !!document.querySelector('#view .clg-fig .gr-line'); }, 'the Calculator draws it');
    openFind(t).type(FIELD, 'x^2 = 9').until(function () { return !!row('Do', 'x = −3 or x = 3'); }, 'the equation is solved');
    A.tapEl(t, 'the result', function () { return row('Do', 'x = −3 or x = 3').el; }).see('How').see('Answers');
    ST.kit.restore(t);
  });
})();

/* Habits: the empty list, a new habit (name, every icon, the weekly goal
 * stepper and its limits), checking off today, the week strip, streaks,
 * the detail page (stats, the month map: filling in past days, months back
 * and forth), edit, delete (from the detail page and from the editor), and
 * the week starting on the day set in Settings.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Habits', name, fn, o); };
  var ICONS = ['Habit', 'Book', 'Heart', 'Water', 'Sun', 'Moon', 'Focus', 'Journal', 'Star', 'Flag', 'Timer', 'Person', 'Brain', 'Sparkle', 'Notes', 'Check', 'Globe', 'Game'];
  // a habit's row (its name, streak and week) is data; so is a day in the month map
  ST.alike('habits', /^ST /, 'a habit');
  // a habit's row and its circle, whatever its name (made by another suite)
  ST.alike('habits', /^an item in .+$/, 'a habit');
  ST.alike('habits', /^an item’s tick in .+$/, 'a habit’s circle');

  function habit(id, name, extra) {
    var hb = { id: id, name: name, icon: 'habit', target: 7, log: {}, created: Date.now() };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) hb[k] = extra[k];
    return hb;
  }
  function sub(name) {
    var rows = ST.layer().querySelectorAll('.hb-row');
    for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].querySelector('.hb-name').textContent) === name) return ST.norm(rows[i].querySelector('.hb-sub').textContent);
    return null;
  }
  function rowOf(name) {
    var rows = ST.layer().querySelectorAll('.hb-row');
    for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].querySelector('.hb-name').textContent) === name) return rows[i];
    return null;
  }
  function stats() {
    var out = {}, c = ST.layer().querySelectorAll('.card.stat');
    for (var i = 0; i < c.length; i++) out[ST.norm(c[i].querySelector('.caps').textContent)] = ST.norm(c[i].querySelector('b').textContent);
    return out;
  }
  // an icon in the editor, by its name
  function icon(name) { return '$.hb-icons span[aria-label="' + name + '"]'; }
  function stepVal() { var v = ST.layer().querySelector('.st-val'); return v ? ST.norm(v.textContent) : ''; }
  function mapCell(ymd) {
    var d = U.parseYmd(ymd), tds = ST.layer().querySelectorAll('.hb-map td');
    for (var i = 0; i < tds.length; i++) if (!/out/.test(tds[i].className) && ST.norm(tds[i].textContent) === String(d.getDate())) return tds[i];
    return null;
  }
  function monthHead() { var m = ST.layer().querySelector('.hb-month .big'); return m ? ST.norm(m.textContent) : ''; }
  function monthName(off) { var n = KOS.time.now(), d = new Date(n.getFullYear(), n.getMonth() + off, 1); return KOS.time.MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  // days since the start of this week (Settings › Week starts on)
  function weekCol(ymd) {
    var ws = (+KOS.settings.get('weekStart', 1) || 0) % 7;
    return (U.parseYmd(ymd).getDay() - ws + 7) % 7;
  }

  T('No habits: the empty page and its New habit button; a name is needed', function (t) {
    D.del(t, 'habits', 'items');
    t.launch('habits')
      .see('No habits yet')
      .ok(function () { return D.bar() === 'Habits ' + KOS.time.dateShort(); }, 'the title has today’s date only')
      .tap('$.empty .btn', 'tap the empty page’s New habit')
      .ok(function () { return /^New habit/.test(D.bar()) && !pick('Delete'); }, 'a new habit, nothing to delete')
      .ok(function () { return stepVal() === 'Every day'; }, 'every day by default')
      .tap('Add habit')
      .toast('Give the habit a name')
      .type('e.g. Read 20 pages', '   ')
      .tap('Add habit')
      .kv('habits', 'items', function (v) { return !v || v.length === 0; }, 1000)
      .tap('Back')
      .see('No habits yet');
  });

  T('New habit: name, every icon, the weekly goal (1 to 7 days); listed and saved', function (t) {
    D.put(t, 'habits', 'items', []);
    t.launch('habits')
      .tap('New habit')
      .type('e.g. Read 20 pages', 'ST Read')
      .ok(function () { return D.on(pick(icon('Habit'))); }, 'the habit icon is picked first');
    U.each(ICONS, function (name) {
      t.tap(icon(name), 'tap the icon ' + name).ok(function () { return D.on(pick(icon(name))) && ST.layer().querySelectorAll('.hb-icons span.on').length === 1; }, name + ' is the only one picked');
    });
    t.tap(icon('Book'), 'tap the icon Book')
      .tap('More')
      .ok(function () { return stepVal() === 'Every day'; }, 'no more than every day');
    for (var i = 6; i >= 1; i--) {
      (function (n) {
        t.tap('Less').ok(function () { return stepVal() === n + (n === 1 ? ' day' : ' days') + ' a week'; }, n + ' a week');
      })(i);
    }
    t.tap('Less')
      .ok(function () { return stepVal() === '1 day a week'; }, 'no fewer than 1')
      .tap('More').tap('More').tap('More').tap('More')
      .ok(function () { return stepVal() === '5 days a week'; }, '5 a week')
      .tap('Add habit')
      .ok(function () { return D.barIs('Habits ' + KOS.time.dateShort() + ' · 0 of 1 done'); }, 'the title says 0 of 1 done')
      .see('Today')
      .ok(function () { return sub('ST Read') === 'No streak yet · 0/5 this week'; }, 'no streak, 0/5 this week')
      .kv('habits', 'items', function (v) { var h = v && v[0]; return v.length === 1 && h.name === 'ST Read' && h.icon === 'book' && h.target === 5 && h.created > 0 || JSON.stringify(v); })
      .home()
      .launch('habits')
      .until(function () { return sub('ST Read') !== null; }, 'kept after reopening');
    D.put(t, 'habits', 'items', []);
  });

  T('Check off today: the circle, the week strip, the streak and the title follow; undo; saved', function (t) {
    var y = D.ymd(-1), log = {};
    log[y] = true;
    D.put(t, 'habits', 'items', [habit('h1', 'ST Walk', { log: log, created: Date.now() - 5 * 86400000 }), habit('h2', 'ST Water')]);
    t.launch('habits')
      .until(function () { return sub('ST Walk') !== null; }, 'two habits')
      // yesterday's check keeps the streak alive today
      .ok(function () { return /^1-day streak/.test(sub('ST Walk')); }, 'yesterday counts as a 1-day streak')
      .tap({ text: 'tick', 'in': '.hb-row' }, 'tap ST Walk’s circle')
      .ok(function () { return D.on(rowOf('ST Walk').querySelector('.check')); }, 'the circle is filled')
      .ok(function () { var c = rowOf('ST Walk').querySelectorAll('.hb-week i')[weekCol(D.ymd(0))]; return D.on(c) && /today/.test(c.className); }, 'today’s square in the week is filled')
      .ok(function () { return /^2-day streak/.test(sub('ST Walk')); }, 'a 2-day streak')
      .ok(function () { return D.barIs('Habits ' + KOS.time.dateShort() + ' · 1 of 2 done'); }, 'the title says 1 of 2 done')
      .kv('habits', 'items', function (v) { return v && v[0].log[D.ymd(0)] === true && v[0].log[y] === true; })
      .tap({ text: 'tick', 'in': '.hb-row' }, 'tap it again')
      .ok(function () { return !D.on(rowOf('ST Walk').querySelector('.check')) && /^1-day streak/.test(sub('ST Walk')) && D.barIs('Habits ' + KOS.time.dateShort() + ' · 0 of 2 done'); }, 'undone')
      .kv('habits', 'items', function (v) { return v && !v[0].log[D.ymd(0)] && v[0].log[y] === true; })
      // Undo after a check-in: the row and the title as before
      .tap({ text: 'tick', 'in': '.hb-row' }, 'check it off')
      .toast('Checked in')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('habits', 'items', function (v) { return v && !v[0].log[D.ymd(0)] && v[0].log[y] === true || JSON.stringify(v && v[0]); })
      .until(function () { return !D.on(rowOf('ST Walk').querySelector('.check')) && /^1-day streak/.test(sub('ST Walk')) && D.barIs('Habits ' + KOS.time.dateShort() + ' · 0 of 2 done'); }, 'Undo: not checked in, drawn again')
      .tap({ text: 'tick', 'in': '.hb-row' }, 'check it off again')
      .launch('habits')
      .until(function () { return rowOf('ST Walk') && D.on(rowOf('ST Walk').querySelector('.check')) && D.barIs('Habits ' + KOS.time.dateShort() + ' · 1 of 2 done'); }, 'still checked after reopening');
    D.put(t, 'habits', 'items', []);
  });

  T('Detail: streak, best streak, completion; fill in and undo a past day; future days don’t change; months back and forth', function (t) {
    var log = {}, i;
    // a run of 5 ending 10 days ago, and 3 days up to yesterday
    for (i = 10; i < 15; i++) log[D.ymd(-i)] = true;
    for (i = 1; i <= 3; i++) log[D.ymd(-i)] = true;
    D.put(t, 'habits', 'items', [habit('h1', 'ST Stretch', { log: log, target: 7, created: Date.now() - 19 * 86400000 })]);
    t.launch('habits')
      .tap(/^ST Stretch/)
      .ok(function () { return D.bar() === 'ST Stretch Goal: 7 days a week'; }, 'the habit and its goal')
      .ok(function () { var s = stats(); return s.Streak === '3' && s['Best streak'] === '5' && s.Completion === '40%'; }, 'streak 3, best 5, 8 of 20 days = 40%')
      .see('8 days done in total')
      .ok(function () { return monthHead() === monthName(0); }, 'this month')
      // midnight with the page open: it is drawn again, for the new day
      ['do']('midnight', function () { t.old = mapCell(D.ymd(0)); KOS.events.emit('day'); })
      .ok(function () { var c = mapCell(D.ymd(0)); return c && c !== t.old && stats().Streak === '3'; }, 'drawn again')
      .step('fill in today in the map', function (done) {
        var c = mapCell(D.ymd(0));
        if (!c) return done('no cell for today');
        c.click();
        setTimeout(function () { done(); }, 200);
      })
      .ok(function () { var s = stats(); return s.Streak === '4' && D.on(mapCell(D.ymd(0))); }, 'a 4-day streak, today filled')
      .kv('habits', 'items', function (v) { return v && v[0].log[D.ymd(0)] === true; })
      .step('undo it', function (done) { mapCell(D.ymd(0)).click(); setTimeout(function () { done(); }, 200); })
      .ok(function () { return stats().Streak === '3' && !D.on(mapCell(D.ymd(0))); }, 'back to 3')
      .kv('habits', 'items', function (v) { return v && !v[0].log[D.ymd(0)]; })
      .ok(function () {
        // a future day of this month (if any) has no tap: it stays empty
        var n = KOS.time.now(), last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
        if (n.getDate() === last) return true;
        var c = mapCell(D.ymd(1).slice(0, 7) === D.ymd(0).slice(0, 7) ? D.ymd(1) : D.ymd(0));
        c.click();
        return /fut/.test(c.className) && !D.on(c);
      }, 'a future day stays empty')
      .tap('Previous month')
      .ok(function () { return monthHead() === monthName(-1); }, 'last month')
      .step('fill in a day last month', function (done) {
        var n = KOS.time.now(), ymd = U.ymd(new Date(n.getFullYear(), n.getMonth() - 1, 15)), c = mapCell(ymd);
        if (!c) return done('no 15th');
        c.click();
        setTimeout(function () {
          KOS.kv('habits').get('items', function (e, v) { done(v && v[0].log[ymd] ? null : 'the 15th wasn’t saved'); });
        }, 300);
      })
      .toast(new RegExp('^Checked in for 15 ' + monthName(-1).slice(0, 3)))
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('habits', 'items', function (v) { var n = KOS.time.now(); return !!v && !v[0].log[U.ymd(new Date(n.getFullYear(), n.getMonth() - 1, 15))] || JSON.stringify(v); })
      .until(function () { var n = KOS.time.now(), c = mapCell(U.ymd(new Date(n.getFullYear(), n.getMonth() - 1, 15))); return !!c && !D.on(c); }, 'Undo: the 15th is empty in the map again')
      .tap('Next month')
      .tap('Next month')
      .ok(function () { return monthHead() === monthName(1); }, 'next month')
      .tap('Previous month')
      .back()
      // the list shows the change
      .until(function () { return /^3-day streak/.test(sub('ST Stretch')); }, 'the list is redrawn');
    D.put(t, 'habits', 'items', []);
  });

  T('Edit from the detail page; delete from the detail page and from the editor (Cancel, Delete)', function (t) {
    D.put(t, 'habits', 'items', [habit('h1', 'ST Old name', { target: 3 }), habit('h2', 'ST Second')]);
    t.launch('habits')
      .tap(/^ST Old name/)
      .tap('Edit')
      .ok(function () { return /^Edit habit/.test(D.bar()) && pick('$input[placeholder="e.g. Read 20 pages"]').value === 'ST Old name' && stepVal() === '3 days a week' && D.on(pick(icon('Habit'))); }, 'the habit is filled in')
      .type('e.g. Read 20 pages', 'ST New name')
      .tap(icon('Moon'), 'tap the icon Moon')
      .tap('More')
      .tap('Save')
      .ok(function () { return D.bar() === 'ST New name Goal: 4 days a week'; }, 'the detail page shows the change')
      .kv('habits', 'items', function (v) { var h = v && v[0]; return h && h.name === 'ST New name' && h.icon === 'moon' && h.target === 4; })
      .tap('Delete')
      .see('Delete habit?')
      .see('“ST New name” and its history will be deleted. You can put it back from Recently deleted for 30 days.')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete')
      .tap('Delete')
      .until(function () { return !rowOf('ST New name') && !!rowOf('ST Second'); }, 'only the second habit is left')
      .kv('habits', 'items', function (v) { return v && v.length === 1 && v[0].name === 'ST Second'; })
      .tap(/^ST Second/)
      .tap('Edit')
      .tap('Delete')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete')
      .tap('Delete')
      .see('No habits yet')
      .kv('habits', 'items', function (v) { return v && v.length === 0; });
  });

  T('Ticks itself: from the journal, focus or Flashcards; untick a day and it stays unticked; the editor', function (t) {
    var y = D.ymd(-1), t0 = D.ymd(0), je = {};
    je[t0] = { text: 'ST today', mood: 4, updated: 1 };
    je[y] = { text: 'ST yesterday', mood: 3, updated: 1 };
    D.put(t, 'journal', 'entries', je);
    D.put(t, 'focus', 'log', []);
    D.put(t, 'habits', 'items', [habit('h1', 'ST Write', { auto: 'journal' }), habit('h2', 'ST Focus', { auto: 'focus' }), habit('h3', 'ST Walk')]);
    t.launch('habits')
      .until(function () { var r = rowOf('ST Write'); return r && D.on(r.querySelector('.check')); }, 'the journal habit ticked itself, on screen')
      .kv('habits', 'items', function (v) { return v && v[0].log[t0] === true && v[0].log[y] === true && !v[1].log[t0] && !v[2].log[t0]; })
      .ok(function () { return / · ticks itself$/.test(sub('ST Write')) && !/ticks itself/.test(sub('ST Walk')); }, 'it says it ticks itself')
      // a focus session ticks the focus habit
      .api('PUT', '/api/kv/focus/log', [{ date: t0, minutes: 25 }], function (d, st) { return st === 200 || 'focus: ' + st; })
      .until(function () { var r = rowOf('ST Focus'); return r && D.on(r.querySelector('.check')); }, 'the focus habit ticked itself while Habits is open')
      // unticked by hand: it stays so
      .tap({ text: 'tick', 'in': '.hb-row' }, 'untick ST Write today')
      .kv('habits', 'items', function (v) { return v && !v[0].log[t0] && v[0].off && v[0].off[t0] === true; })
      .api('POST', '/api/habits/auto', {}, function (d) { return d.changed === false || JSON.stringify(d); })
      .kv('habits', 'items', function (v) { return v && !v[0].log[t0]; })
      .tap({ text: 'tick', 'in': '.hb-row' }, 'tick it again by hand')
      .kv('habits', 'items', function (v) { return v && v[0].log[t0] === true && !v[0].off[t0]; })
      // the editor: what ticks it
      .tap(/^ST Walk/)
      .tap('Edit')
      .see('Ticks itself')
      .tap('No, I tick it')
      .ok(function () {
        var got = [];
        U.each(ST.layer().querySelectorAll('.menu-item'), function (b) { got.push((b.querySelector('svg') ? '✓' : '') + ST.norm(b.textContent)); });
        return got.join('|') === '✓No, I tick it|Reading|Journal|Focus|Flashcards' || got.join('|');
      }, 'five choices, the current one ticked')
      .tap('Reading')
      .see('From your reading')
      .tap('Save')
      .kv('habits', 'items', function (v) { var w = v && v[2]; return w && w.name === 'ST Walk' && w.auto === 'reading'; })
      .tap('Edit')
      .tap('From your reading')
      .tap('Flashcards')
      .tap('From a Flashcards review')
      .tap('No, I tick it')
      .tap('Save')
      .kv('habits', 'items', function (v) { var w = v && v[2]; return w && !w.auto && !w.off; });
    D.put(t, 'habits', 'items', []);
    D.put(t, 'journal', 'entries', {});
    D.put(t, 'focus', 'log', []);
  });

  T('A change made elsewhere shows up when Habits opens', function (t) {
    var log = {};
    log[D.ymd(0)] = true;
    D.put(t, 'habits', 'items', [habit('h1', 'ST Cached')]);
    D.elsewhere(t, 'habits', 'items', [habit('h1', 'ST Cached', { log: log }), habit('h2', 'ST From elsewhere')]);
    t.launch('habits')
      .until(function () { return !!rowOf('ST From elsewhere'); }, 'the other habit appears')
      .ok(function () { return D.barIs('Habits ' + KOS.time.dateShort() + ' · 1 of 2 done') && D.on(rowOf('ST Cached').querySelector('.check')); }, 'today’s check-in too');
    D.put(t, 'habits', 'items', []);
  });

  T('The week starts on the day set in Settings (Sunday or Monday): the week strip, this week’s count and the map', function (t) {
    var keep;
    D.put(t, 'habits', 'items', [habit('h1', 'ST Weekly', { target: 7, created: Date.now() - 30 * 86400000 })]);
    t['do']('remember the setting', function () { keep = KOS.settings.get('weekStart', 1); })
      .step('weeks start on Sunday', function (done) { KOS.settings.set({ weekStart: 0 }); setTimeout(function () { done(); }, 300); })
      .launch('habits')
      .tap({ text: 'tick', 'in': '.hb-row' }, 'check off today')
      .ok(function () { var c = rowOf('ST Weekly').querySelectorAll('.hb-week i'); return c[0].getAttribute('title') === 'S' && c[1].getAttribute('title') === 'M' && D.on(c[weekCol(D.ymd(0))]); }, 'Sunday first, today in its place')
      .tap(/^ST Weekly/)
      .ok(function () { var th = ST.layer().querySelectorAll('.hb-map th'); return ST.norm(th[0].textContent) === 'S' && ST.norm(th[6].textContent) === 'S' && ST.norm(th[1].textContent) === 'M'; }, 'the map starts on Sunday')
      .ok(function () {
        var n = KOS.time.now(), first = new Date(n.getFullYear(), n.getMonth(), 1), row = ST.layer().querySelectorAll('.hb-map tr')[1];
        return row.querySelectorAll('td.out').length === first.getDay();
      }, 'the 1st falls under its weekday')
      .back()
      .step('weeks start on Monday', function (done) { KOS.settings.set({ weekStart: 1 }); setTimeout(function () { done(); }, 300); })
      .launch('habits')
      .ok(function () { var c = rowOf('ST Weekly').querySelectorAll('.hb-week i'); return c[0].getAttribute('title') === 'M' && c[6].getAttribute('title') === 'S' && D.on(c[weekCol(D.ymd(0))]); }, 'Monday first, today in its place')
      .tap(/^ST Weekly/)
      .ok(function () { var th = ST.layer().querySelectorAll('.hb-map th'); return ST.norm(th[0].textContent) === 'M'; }, 'the map starts on Monday')
      .ok(function () {
        var n = KOS.time.now(), first = new Date(n.getFullYear(), n.getMonth(), 1), row = ST.layer().querySelectorAll('.hb-map tr')[1];
        return row.querySelectorAll('td.out').length === (first.getDay() + 6) % 7;
      }, 'the 1st falls under its weekday')
      .step('put the setting back', function (done) { KOS.settings.set({ weekStart: keep }); setTimeout(function () { done(); }, 300); })
      .setting('weekStart', function (v) { return v === keep || (v == null && keep == null); }); // not set: null or missing
    D.put(t, 'habits', 'items', []);
  });
})();

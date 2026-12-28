/* Journal: today's page (date, the day's prompt, every mood, writing that
 * saves itself and on leaving), History (months, rows, an earlier entry:
 * edit, delete, delete when already empty), On this day, an emptied entry
 * going away, Find, and the saved time in KindleOS's time zone.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Journal', name, fn, o); };
  var MOODS = ['Awful', 'Bad', 'Okay', 'Good', 'Great'];
  // History's rows ("Monday 15") and On this day's cards are data
  ST.alike('journal', /^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day #$/, 'an entry');
  ST.alike('journal', /^# years? ago/, 'an entry from an earlier year');

  function ago(years, days) {
    var n = KOS.time.now();
    return U.ymd(new Date(n.getFullYear() - (years || 0), n.getMonth(), n.getDate() - (days || 0)));
  }
  function status() { var s = ST.layer().querySelector('.jr-status'); return s ? s.textContent : null; }
  function text() { var ta = pick('$textarea'); return ta ? ta.value : null; }
  function moodOn() {
    var b = ST.layer().querySelectorAll('.jr-moods .seg button');
    for (var i = 0; i < b.length; i++) if (D.on(b[i])) return ST.norm(b[i].textContent);
    return '';
  }
  // how Find names a day: its long date, and the year when it isn't this one
  function longDate(ymd) { var d = U.parseYmd(ymd); return ST.dateLong(d) + (d.getFullYear() !== KOS.time.now().getFullYear() ? ' ' + d.getFullYear() : ''); }
  function rowTitle(ymd) { var d = U.parseYmd(ymd); return KOS.time.DAYS[d.getDay()] + ' ' + d.getDate(); }

  T('Today, empty: the date, the day’s prompt, no mood, nothing saved; History says No entries yet', function (t) {
    D.del(t, 'journal', 'entries');
    t.launch('journal')
      .ok(function () { return D.bar() === 'Journal'; }, 'no count in the title')
      .see('Today')
      .see(ST.dateLong(KOS.time.now()))
      .see('How was the day?')
      .ok(function () { return ST.norm(ST.layer().querySelector('.jr-pt').textContent) === KOS.journalUtil.promptFor(D.ymd(0)); }, 'today’s prompt')
      .ok(function () { return moodOn() === '' && text() === '' && status() === ''; }, 'no mood, no text, nothing saved')
      .tap('History')
      .see('No entries yet')
      .ok(function () { return D.bar() === 'History'; }, 'nor in History’s')
      .tap('Back')
      .ok(function () { return /^Journal/.test(D.bar()); }, 'back on today');
  });

  T('Write today: Editing…, then saved by itself; every mood is saved; leaving saves at once; kept after reopening', function (t) {
    D.put(t, 'journal', 'entries', {});
    t.launch('journal')
      .type('$textarea', 'ST Today was calm.\nSecond line')
      .ok(function () { return status() === 'Editing…'; }, 'it says Editing…')
      .until(function () { return status() === 'Saved at ' + KOS.time.clock(); }, 'it says Saved at the time', 5000)
      .kv('journal', 'entries', function (v) { var e = v && v[D.ymd(0)]; return e && e.text === 'ST Today was calm.\nSecond line' && e.mood === 0 && e.updated > 0; })
      .ok(function () { return D.bar() === 'Journal 1 entry'; }, 'the title says 1 entry');
    U.each(MOODS, function (m, i) {
      t.tap(m)
        .ok(function () { return moodOn() === m; }, m + ' is picked')
        .kv('journal', 'entries', function (v) { var e = v && v[D.ymd(0)]; return e && e.mood === i + 1 || 'mood ' + (e && e.mood); });
    });
    t.tap('Good')
      // leaving right after typing still saves
      .type('$textarea', ' More.', { append: true, wait: 50 })
      .home()
      .kv('journal', 'entries', function (v) { var e = v && v[D.ymd(0)]; return e && e.text === 'ST Today was calm.\nSecond line More.' && e.mood === 4; }, 3000)
      .launch('journal')
      .until(function () { return text() === 'ST Today was calm.\nSecond line More.' && moodOn() === 'Good'; }, 'the text and the mood came back')
      .ok(function () { return /^Saved at /.test(status()); }, 'it says when it was saved')
      .tap('History')
      .see(rowTitle(D.ymd(0)))
      .see('ST Today was calm.')
      .ok(function () { var e = ST.layer().querySelector('.r-end'); return e && ST.norm(e.textContent) === 'Good'; }, 'the row shows the mood');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('An emptied entry goes away; a mood alone is kept', function (t) {
    var today = D.ymd(0), e = {};
    e[today] = { text: 'ST to be cleared', mood: 0, updated: Date.now() };
    D.put(t, 'journal', 'entries', e);
    t.launch('journal')
      .until(function () { return text() === 'ST to be cleared'; }, 'the entry is there')
      .type('$textarea', '')
      .until(function () { return status() === ''; }, 'nothing is saved', 5000)
      .kv('journal', 'entries', function (v) { return v && !v[today] || JSON.stringify(v); })
      .ok(function () { return D.bar() === 'Journal'; }, 'no count in the title')
      .tap('Bad')
      .kv('journal', 'entries', function (v) { return v && v[today] && v[today].mood === 2 && v[today].text === ''; });
    t.tap('History')
      .see('No text')
      .ok(function () { var e2 = ST.layer().querySelector('.r-end'); return e2 && ST.norm(e2.textContent) === 'Bad'; }, 'the mood shows');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('History: months newest first, an earlier entry opens to edit and delete (Cancel, Delete), Delete on an emptied one just goes back', function (t) {
    var e = {}, d1 = ago(0, 1), d2 = ago(0, 40), d3 = ago(0, 2);
    e[d1] = { text: 'ST Yesterday\nmore', mood: 5, updated: Date.now() - 86400000 };
    e[d2] = { text: 'ST Long ago', mood: 0, updated: Date.now() - 40 * 86400000 };
    e[d3] = { text: 'ST Empty soon', mood: 0, updated: Date.now() - 2 * 86400000 };
    D.put(t, 'journal', 'entries', e);
    t.launch('journal')
      .ok(function () { return D.bar() === 'Journal 3 entries'; }, '3 entries')
      .tap('History')
      .ok(function () { return D.bar() === 'History 3 entries'; }, 'History says 3 entries')
      .ok(function () {
        var l = D.titles();
        return l.join('|') === [rowTitle(d1), rowTitle(d3), rowTitle(d2)].join('|');
      }, 'newest first')
      .ok(function () {
        var s = ST.layer().querySelectorAll('.section-title'), m1 = U.parseYmd(d1), m2 = U.parseYmd(d2);
        return ST.norm(s[0].textContent) === KOS.time.MONTHS[m1.getMonth()] + ' ' + m1.getFullYear() && ST.norm(s[s.length - 1].textContent) === KOS.time.MONTHS[m2.getMonth()] + ' ' + m2.getFullYear();
      }, 'grouped by month')
      .see('Great')
      .see('ST Yesterday')
      .notSee('more')
      .tap(rowTitle(d1))
      .ok(function () { return D.bar() === KOS.time.dateShort(U.parseYmd(d1)) + ' ' + d1.slice(0, 4); }, 'the entry’s date and year')
      .see('Entry')
      .ok(function () { return ST.norm(ST.layer().querySelector('.jr-pt').textContent) === KOS.journalUtil.promptFor(d1); }, 'that day’s prompt')
      .ok(function () { return text() === 'ST Yesterday\nmore' && moodOn() === 'Great'; }, 'its text and mood')
      .type('$textarea', 'ST Yesterday, edited')
      .tap('Okay')
      .kv('journal', 'entries', function (v) { return v && v[d1] && v[d1].text === 'ST Yesterday, edited' && v[d1].mood === 3 && !v[D.ymd(0)]; })
      .tap('Back')
      .see('ST Yesterday, edited')
      .see('Okay')
      .tap(rowTitle(d1))
      .tap('Delete entry')
      .see('Delete entry?')
      .see('Your entry for ' + ST.dateLong(U.parseYmd(d1)) + '. You can put it back from Recently deleted for 30 days.')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete entry')
      .tap('Delete')
      .ok(function () { return /^History/.test(D.bar()); }, 'back on History')
      .until(function () { return D.titles().join('|') === [rowTitle(d3), rowTitle(d2)].join('|'); }, 'it left History')
      .kv('journal', 'entries', function (v) { return !!(v && !v[d1] && v[d2] && v[d3]); })
      // and back again from Recently deleted, with its mood
      .tap(/^Recently deleted/)
      .until(function () { return D.barIs('Recently deleted Journal entries'); }, 'the journal’s deleted entries')
      .see(KOS.time.dateShort(U.parseYmd(d1)) + ' · ST Yesterday, edited')
      .tap('Options').tap('Put back')
      .toast('Put back in Journal')
      .kv('journal', 'entries', function (v) { return !!(v && v[d1] && v[d1].text === 'ST Yesterday, edited' && v[d1].mood === 3 && v[d2]); })
      .back()
      .until(function () { return D.titles().join('|') === [rowTitle(d1), rowTitle(d3), rowTitle(d2)].join('|'); }, 'History has it again')
      .tap(rowTitle(d1)).tap('Delete entry').tap('Delete')
      .until(function () { return D.titles().join('|') === [rowTitle(d3), rowTitle(d2)].join('|'); }, 'deleted again')
      // a day written on again meanwhile keeps both
      .step('the day is written on again', function (done) {
        KOS.kv('journal').get('entries', function (e, v) { v[d1] = { text: 'ST Second thoughts', mood: 2, updated: 1 }; KOS.kv('journal').put('entries', v, function () {
          KOS.bin.restore(KOS.bin.list('journal')[0], function (e2) { done(e2 ? e2.message : null); });
        }); });
      })
      .kv('journal', 'entries', function (v) { return !!(v && v[d1] && v[d1].text === 'ST Second thoughts\n\nST Yesterday, edited' && v[d1].mood === 2); })
      .step('and it goes again', function (done) { KOS.kv('journal').get('entries', function (e, v) { delete v[d1]; KOS.kv('journal').put('entries', v, function () { KOS.bin.empty('journal', function () { done(null); }); }); }); })
      .tap('Back').tap('History')
      // emptied, then Delete entry: nothing to ask, it just goes back
      .tap(rowTitle(d3))
      .type('$textarea', '')
      .kv('journal', 'entries', function (v) { return v && !v[d3]; }, 5000)
      .tap('Delete entry')
      .ok(function () { return !ST.layer().querySelector('.dialog'); }, 'no question')
      .until(function () { return /^History/.test(D.bar()) && D.titles().join('|') === rowTitle(d2); }, 'back on History, without it')
      .tap('Back')
      .ok(function () { return D.bar() === 'Journal 1 entry'; }, 'today’s page counts 1 entry');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('On this day: entries from this date in earlier years, newest first, open them', function (t) {
    var e = {}, y1 = ago(1), y2 = ago(2), y4 = ago(4);
    e[y1] = { text: 'ST One year back\nsecond', mood: 4, updated: 1 };
    e[y2] = { text: '', mood: 1, updated: 1 };
    e[y4] = { text: 'ST Four years back', mood: 0, updated: 1 };
    D.put(t, 'journal', 'entries', e);
    t.launch('journal')
      .see('On this day')
      .ok(function () {
        var c = ST.layer().querySelectorAll('.jr-otd');
        return c.length === 3 && ST.norm(c[0].textContent) === '1 year ago · GoodST One year back' &&
          ST.norm(c[1].textContent) === '2 years ago · Awful(mood only)' && ST.norm(c[2].textContent) === '4 years ago' + 'ST Four years back';
      }, 'three cards: 1, 2 and 4 years ago')
      .tap(/^1 year ago/)
      .ok(function () { return text() === 'ST One year back\nsecond' && D.bar() === KOS.time.dateShort(U.parseYmd(y1)) + ' ' + y1.slice(0, 4); }, 'that entry opened')
      .tap('Back')
      .tap(/^2 years ago/)
      .ok(function () { return text() === '' && moodOn() === 'Awful'; }, 'the mood-only entry opened')
      .back()
      .tap(/^4 years ago/)
      .ok(function () { return text() === 'ST Four years back'; }, 'the oldest opened')
      .back();
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('Today changed from History: today’s page shows the change', function (t) {
    var e = {};
    e[D.ymd(0)] = { text: 'ST before', mood: 0, updated: Date.now() };
    D.put(t, 'journal', 'entries', e);
    t.launch('journal')
      .until(function () { return text() === 'ST before'; }, 'today’s text')
      .tap('History')
      .tap(rowTitle(D.ymd(0)))
      .type('$textarea', 'ST after')
      .tap('Great')
      .back()
      .back()
      .until(function () { return text() === 'ST after' && moodOn() === 'Great'; }, 'today’s page has the new text and mood')
      .tap('History')
      .tap(rowTitle(D.ymd(0)))
      .tap('Delete entry')
      .tap('Delete')
      .back()
      .until(function () { return text() === '' && moodOn() === '' && D.bar() === 'Journal'; }, 'today’s page is empty again');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('An entry written elsewhere shows up when Journal opens', function (t) {
    var e = {};
    e[D.ymd(0)] = { text: 'ST from elsewhere', mood: 4, updated: Date.now() };
    D.put(t, 'journal', 'entries', {});
    D.elsewhere(t, 'journal', 'entries', e);
    t.launch('journal')
      .until(function () { return text() === 'ST from elsewhere' && moodOn() === 'Good'; }, 'today’s page shows it')
      .ok(function () { return D.bar() === 'Journal 1 entry'; }, '1 entry');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('Find finds an entry’s text and opens Journal', function (t) {
    var e = {};
    e[ago(0, 3)] = { text: 'ST a pangolin crossed the road', mood: 3, updated: 1 };
    D.put(t, 'journal', 'entries', e);
    t.step('open Find', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .type('Search apps, notes, tasks, events…', 'pangolin')
      .see('Journal')
      .see('ST a pangolin crossed the road')
      .tap(longDate(ago(0, 3)))
      .until(function () { return KOS.shell.current === 'journal'; }, 'Journal opened')
      .ok(function () { return D.bar() === KOS.time.dateShort(U.parseYmd(ago(0, 3))) + ' ' + ago(0, 3).slice(0, 4) && text() === 'ST a pangolin crossed the road'; }, 'on that day’s entry')
      .tap('Back')
      .until(function () { return KOS.shell.current === '__find' && D.bar() === 'Find' || KOS.shell.current + ': ' + D.bar(); }, 'Back is the results again, as from a task or an event (not today’s page of the Journal)')
      .launch('journal', { date: ago(0, 3) })
      .ok(function () { return text() === 'ST a pangolin crossed the road'; }, 'opened on a day from elsewhere: that day’s entry')
      .tap('Back')
      .ok(function () { return D.bar() === 'Journal 1 entry' || D.bar(); }, 'and there Back goes to today’s page')
      // a bad or future date just opens today
      .launch('journal', { date: '2026-02-30' })
      .ok(function () { return /^Journal/.test(D.bar()); }, 'a bad date opens today')
      .launch('journal', { date: ago(0, -3) })
      .ok(function () { return /^Journal/.test(D.bar()); }, 'a future date opens today');
    t.home();
    D.del(t, 'journal', 'entries');
  });

  T('The saved time is in KindleOS’s time zone, not the browser’s', function (t) {
    var keep = 0;
    D.put(t, 'journal', 'entries', {});
    t['do']('move KindleOS’s clock 37 minutes from the browser’s', function () {
      keep = KOS.time.offsetMs;
      var n = KOS.time.now(), mins = n.getHours() * 60 + n.getMinutes();
      // stay on the same day
      KOS.time.offsetMs = keep + (mins < 720 ? 37 : -37) * 60000;
      // put it back even if this test fails
      setTimeout(function () { KOS.time.offsetMs = keep; }, 12000);
    })
      .launch('journal')
      .type('$textarea', 'ST in my time zone')
      .until(function () { return /^Saved at /.test(status()); }, 'saved', 5000)
      .until(function () { return status() === 'Saved at ' + KOS.time.clock(); }, 'the time shown is KindleOS’s', 2000)
      ['do']('put the clock back', function () { KOS.time.offsetMs = keep; })
      .home();
    t.home();
    D.del(t, 'journal', 'entries');
  });
})();

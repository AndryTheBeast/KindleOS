/* Calendar: the month grid (navigation, Today, picking days, days of other
 * months), the day's events, the 30-day agenda, the event editor (every
 * field, validation, all day, every repeat), edit and delete, subscriptions
 * (add, a bad address, refresh, hide, rename, unsubscribe, read-only events,
 * copy to my calendar), Find, the Home widget, and opening on a day.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Calendar', name, fn, o); };
  var FEED = 'Self-test Feed';
  // the subscription's switch, its row, and events (yours "ST …", the feed's "Feed …")
  ST.alike('calendar', /^switch (Self-test Feed|ST Renamed feed)$/, 'a subscription’s switch');
  ST.alike('calendar', /^(Self-test Feed|ST Renamed feed)$/, 'a subscription');
  ST.alike('calendar', /^(ST |Feed )/, 'an event');

  function ev(id, title, date, extra) {
    var e = { id: id, title: title, date: date, time: '09:00', end: '10:00', allDay: false, repeat: 'none', location: '', notes: '' };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) e[k] = extra[k];
    return e;
  }
  function byTitle(list, title) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].title === title) return list[i];
    return null;
  }
  function subOf(title) {
    var rows = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title'), s = rows[i].querySelector('.r-sub');
      if (tt && ST.norm(tt.textContent) === title) return s ? ST.norm(s.textContent) : '';
    }
    return null;
  }
  function monthName(offset) {
    var n = KOS.time.now(), d = new Date(n.getFullYear(), n.getMonth() + (offset || 0), 1);
    return KOS.time.MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function heading() { var h2 = ST.layer().querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  function dayTitle() { var s = ST.layer().querySelectorAll('.section-title'); return s.length ? ST.norm(s[s.length - 1].textContent) : ''; }
  function longDate(n) { return ST.dateLong(U.parseYmd(D.ymd(n))); }
  function cell(ymd) {
    // the grid's cell for a day of the shown month (not a lead-in day of another month)
    var d = U.parseYmd(ymd), tds = ST.layer().querySelectorAll('table.cal td');
    for (var i = 0; i < tds.length; i++) if (!/other/.test(tds[i].className) && ST.norm(tds[i].querySelector('.d').textContent) === String(d.getDate())) return tds[i];
    return null;
  }
  function tapCell(t, ymdFn, what) {
    return t.step(what, function (done) {
      var c = cell(ymdFn());
      if (!c) return done(what + ': no such day on screen');
      c.click();
      setTimeout(function () { done(); }, 200);
    });
  }
  // a page action, wherever it is (the bar, or its ⋯ menu when it doesn't fit)
  function action(t, label) {
    return t.step('tap ' + label, function (done) {
      var el = pick(label);
      if (el) { el.click(); return setTimeout(function () { done(); }, 200); }
      var more = pick('More');
      if (!more) return done(label + ': not on screen');
      more.click();
      setTimeout(function () {
        var it = pick(label);
        if (!it) return done(label + ': not in the ⋯ menu either');
        it.click();
        setTimeout(function () { done(); }, 200);
      }, 250);
    });
  }
  // a finger moving dx across the month grid (touch events, as on the Kindle)
  function swipe(t, dx, what) {
    return t.step(what, function (done) {
      var g = ST.layer().querySelector('table.cal');
      if (!g) return done('no month grid');
      var r = g.getBoundingClientRect(), x = r.left + r.width / 2 - dx / 2, y = r.top + r.height / 2;
      function touch(type, px) {
        var e = document.createEvent('Events'), p = [{ clientX: px, clientY: y }];
        e.initEvent(type, true, true);
        e.touches = type === 'touchend' ? [] : p;
        e.changedTouches = p;
        g.dispatchEvent(e);
      }
      touch('touchstart', x);
      touch('touchmove', x + dx / 2);
      touch('touchend', x + dx);
      setTimeout(function () { done(); }, 300);
    });
  }
  function cleanup(t) {
    D.put(t, 'calendar', 'events', []);
    return t;
  }
  function fillEvent(t, o) {
    t.type('What\u2019s happening?', o.title).setDate('Date', o.date);
    if (o.time !== undefined) t.setTime('Starts', o.time);
    if (o.end !== undefined) t.setTime('Ends', o.end);
    if (o.location !== undefined) t.type('Where? (optional)', o.location);
    if (o.notes !== undefined) t.type('Notes', o.notes);
    return t;
  }

  T('Empty: nothing this month, No events with Add event, the agenda’s Nothing planned with Add event', function (t) {
    D.del(t, 'calendar', 'events');
    t.launch('calendar')
      .see('No events')
      .ok(function () { return heading() === monthName(0); }, 'this month is shown')
      .ok(function () { return dayTitle() === 'Today  ·  '.replace(/\s+/g, ' ') + longDate(0); }, 'today is picked')
      .ok(function () { return !pick('Today'); }, 'no Today button on today')
      .see('No events')
      .tap('Add event')
      .ok(function () { return /^New event/.test(D.bar()) && ST.pickField('Date').get() === D.ymd(0); }, 'a new event on the picked day')
      .ok(function () { return !pick('Delete'); }, 'a new event has no Delete')
      .tap('Back')
      .tap('Agenda')
      .see('Nothing planned')
      .ok(function () { return /Next 30 days/.test(D.bar()); }, 'the agenda says Next 30 days')
      .tap('Add event')
      .ok(function () { return ST.pickField('Date').get() === D.ymd(0); }, 'a new event today')
      .back()
      .tap('Month')
      .see('No events')
      .kv('calendar', 'events', function (v) { return !v || v.length === 0; });
  });

  T('Add an event: every field, the day and the times tapped, checks (title, order); shown, saved, kept after reopening', function (t) {
    D.put(t, 'calendar', 'events', []);
    t.launch('calendar');
    action(t, 'New event')
      .ok(function () { return ST.pickField('Starts').get() !== '' && ST.pickField('Ends').get() !== ''; }, 'the next hour is suggested')
      .tap('Add event')
      .toast('Give the event a title');
    fillEvent(t, { title: 'ST Dentist', date: D.ymd(2), time: '15:00', location: 'Rua Augusta 1', notes: 'bring the card' })
      .ok(function () { return ST.pickField('Ends').get() === '16:00' || ST.pickField('Ends').get(); }, 'the end moved with the start')
      .setTime('Starts', '09:30')
      .setTime('Ends', '09:00')
      .tap('Add event')
      .toast('The event ends before it starts')
      .setTime('Ends', '10:33')
      .tap('Once')
      .tap('Add event')
      .kv('calendar', 'events', function (v) {
        var e = v && v[0];
        return v && v.length === 1 && e.title === 'ST Dentist' && e.date === D.ymd(2) && e.time === '09:30' && e.end === '10:33' && !e.allDay && e.repeat === 'none' && e.location === 'Rua Augusta 1' && e.notes === 'bring the card' || JSON.stringify(v);
      })
      // back on the month, on the event's day
      .ok(function () { return dayTitle().indexOf(longDate(2)) >= 0; }, 'the event’s day is picked')
      .see('ST Dentist')
      .ok(function () { return subOf('ST Dentist') === KOS.calendarUtil.timeRange({ time: '09:30', end: '10:33' }) + ' · Rua Augusta 1'; }, 'its time and place')
      .ok(function () { var c = cell(D.ymd(2)); return !c || c.querySelectorAll('.dots i').length === 1; }, 'its day has a dot');
    // an end time is optional
    action(t, 'New event');
    fillEvent(t, { title: 'ST Open ended', date: D.ymd(2), time: '08:00', end: '' })
      .tap('Add event')
      .kv('calendar', 'events', function (v) { var e = byTitle(v, 'ST Open ended'); return e && e.time === '08:00' && e.end === ''; })
      .until(function () { return D.titles().join('|') === 'ST Open ended|ST Dentist'; }, 'listed by start time')
      .home()
      .launch('calendar', { date: D.ymd(2) })
      .see('ST Dentist')
      .see('ST Open ended');
    cleanup(t);
  });

  T('All day: the switch hides the times; all-day events come first and say All day', function (t) {
    D.put(t, 'calendar', 'events', [ev('e1', 'ST Morning', D.ymd(0), { time: '08:00', end: '' })]);
    t.launch('calendar');
    action(t, 'New event')
      .type('What\u2019s happening?', 'ST Holiday')
      .tap('switch All day')
      .ok(function () { return !ST.pickField('Starts'); }, 'the times are hidden')
      .tap('switch All day')
      .ok(function () { return !!ST.pickField('Starts'); }, 'the times are back')
      .tap('switch All day')
      .tap('Add event')
      .kv('calendar', 'events', function (v) { var e = byTitle(v, 'ST Holiday'); return e && e.allDay === true && e.time === '' && e.end === ''; })
      .until(function () { return D.titles().join('|') === 'ST Holiday|ST Morning'; }, 'the all-day event is first')
      .ok(function () { return subOf('ST Holiday') === 'All day'; }, 'it says All day')
      // its editor keeps the times hidden
      .tap(/^ST Holiday$/)
      .tap('Edit')
      .ok(function () { return !ST.pickField('Starts') && /switch.* on|on.*switch/.test(pick('switch All day').className); }, 'All day is on, the times hidden')
      .back().back();
    cleanup(t);
  });

  T('Repeats: Daily, Weekly, Monthly, Yearly show on the right days (never before the first); Once stays one day', function (t) {
    var start = D.ymd(1);
    D.put(t, 'calendar', 'events', []);
    t.launch('calendar');
    U.each([['Daily', 'daily'], ['Weekly', 'weekly'], ['Monthly', 'monthly'], ['Yearly', 'yearly']], function (r) {
      action(t, 'New event');
      fillEvent(t, { title: 'ST ' + r[0], date: start, time: '07:00', end: '' })
        .tap(r[0])
        .tap('Add event');
    });
    t.kv('calendar', 'events', function (v) {
      if (!v || v.length !== 4) return JSON.stringify(v);
      return byTitle(v, 'ST Daily').repeat === 'daily' && byTitle(v, 'ST Weekly').repeat === 'weekly' && byTitle(v, 'ST Monthly').repeat === 'monthly' && byTitle(v, 'ST Yearly').repeat === 'yearly' || JSON.stringify(v);
    })
      .ok(function () { return subOf('ST Weekly') === KOS.calendarUtil.timeRange({ time: '07:00' }) + ' · Every week'; }, 'Every week')
      .ok(function () { return subOf('ST Daily').indexOf('Every day') > 0 && subOf('ST Monthly').indexOf('Every month') > 0 && subOf('ST Yearly').indexOf('Every year') > 0; }, 'Every day, month, year')
      .ok(function () {
        var CU = KOS.calendarUtil, evs = KOS.kv('calendar').peek('events', []), s = U.parseYmd(start);
        function on(title, d) { return CU.occursOn(byTitle(evs, title), d); }
        function add(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
        var before = add(s, -1), wk = add(s, 7), mo = new Date(s.getFullYear(), s.getMonth() + 1, s.getDate()), yr = new Date(s.getFullYear() + 1, s.getMonth(), s.getDate());
        return !on('ST Daily', before) && on('ST Daily', add(s, 3)) &&
          on('ST Weekly', wk) && !on('ST Weekly', add(s, 3)) &&
          (s.getDate() > 28 || on('ST Monthly', mo)) && !on('ST Monthly', wk) &&
          on('ST Yearly', yr) && !on('ST Yearly', mo);
      }, 'each repeat falls on its days, none before the first')
      .tap('Agenda')
      .until(function () {
        // 30 days: daily on 29 of them, weekly on 5
        var n = { d: 0, w: 0 }, l = D.titles();
        U.each(l, function (x) { if (x === 'ST Daily') n.d++; if (x === 'ST Weekly') n.w++; });
        return n.d === 29 && (n.w === 5 || n.w === 4);
      }, 'the agenda repeats them')
      .ok(function () { var s = ST.layer().querySelectorAll('.section-title'); return /^Tomorrow · /.test(ST.norm(s[0].textContent)); }, 'the first day is Tomorrow')
      .tap(/^ST Weekly$/)
      // its page is about the day it was tapped on, not the month's picked one
      .ok(function () { return /^Event/.test(D.bar()) && !!subOf(longDate(1)) && / · Tomorrow$/.test(subOf(longDate(1))); }, 'the event on the agenda’s day')
      .tap('Delete')
      .see('This removes every occurrence of “ST Weekly”.')
      .tap('Delete')
      .kv('calendar', 'events', function (v) { return v && v.length === 3 && !byTitle(v, 'ST Weekly'); })
      .tap('Month');
    cleanup(t);
  });

  T('Edit and delete an event: changes are saved; Delete asks (Cancel, Delete)', function (t) {
    D.put(t, 'calendar', 'events', [ev('e1', 'ST Meeting', D.ymd(0), { location: 'Office', notes: 'agenda' })]);
    t.launch('calendar')
      .tap(/^ST Meeting$/)
      // to read first: when, how far off, where, the notes
      .ok(function () { return /^Event/.test(D.bar()) && pick('$.cal-vtitle').textContent === 'ST Meeting'; }, 'the event, to read')
      .ok(function () { return subOf(longDate(0)) === KOS.calendarUtil.timeRange({ time: '09:00', end: '10:00' }) + ' · Today' || subOf(longDate(0)); }, 'the day, the time, and that it is today')
      .see('Office').see('agenda')
      .tap('Edit')
      .ok(function () { return /^Edit event/.test(D.bar()); }, 'Edit event opened')
      .ok(function () {
        return pick('$input[placeholder="What\u2019s happening?"]').value === 'ST Meeting' && ST.pickField('Starts').get() === '09:00' &&
          pick('$input[placeholder="Where? (optional)"]').value === 'Office' && pick('$textarea').value === 'agenda' && D.on(pick('Once'));
      }, 'every field is filled in')
      .type('What\u2019s happening?', 'ST Meeting moved')
      .setTime('Starts', '14:00')
      .setTime('Ends', '15:15')
      .type('Where? (optional)', 'Cafe')
      .tap('Monthly')
      .tap('Save')
      .kv('calendar', 'events', function (v) { var e = v && v[0]; return v.length === 1 && e.id === 'e1' && e.title === 'ST Meeting moved' && e.time === '14:00' && e.end === '15:15' && e.location === 'Cafe' && e.repeat === 'monthly' || JSON.stringify(v); })
      // back on its page, as it is now
      .ok(function () { return /^Event/.test(D.bar()) && pick('$.cal-vtitle').textContent === 'ST Meeting moved'; }, 'its page shows the change')
      .see('Every month').see('Cafe')
      .tap('Delete')
      .see('Delete event?')
      .see('This removes every occurrence')
      .tap('Cancel')
      .noOverlay()
      .tap('Edit')
      .tap('Once')
      .tap('Save')
      .notSee('Every month')
      .back()
      .tap(/^ST Meeting moved$/)
      .tap('Delete')
      .see('“ST Meeting moved”.')
      .tap('Delete')
      .see('No events')
      .kv('calendar', 'events', function (v) { return v && v.length === 0; });
    cleanup(t);
  });

  T('Month navigation: previous and next month, Today, picking a day, a day of another month, the day’s title', function (t) {
    var nextMonthDay, otherNext;
    D.put(t, 'calendar', 'events', [ev('e1', 'ST Tomorrow thing', D.ymd(1)), ev('e2', 'ST Yesterday thing', D.ymd(-1))]);
    t.launch('calendar')
      .ok(function () { return heading() === monthName(0); }, 'this month');
    action(t, 'Next month')
      .ok(function () { return heading() === monthName(1); }, 'next month')
      .ok(function () { return dayTitle().indexOf(ST.dateLong(new Date(KOS.time.now().getFullYear(), KOS.time.now().getMonth() + 1, 1))) >= 0; }, 'its first day is picked')
      .tap('Today')
      .ok(function () { return heading() === monthName(0) && !pick('Today'); }, 'back on today');
    action(t, 'Previous month')
      .ok(function () { return heading() === monthName(-1); }, 'last month');
    action(t, 'Previous month')
      .ok(function () { return heading() === monthName(-2); }, 'two months back');
    action(t, 'Next month');
    action(t, 'Next month')
      .ok(function () { return heading() === monthName(0); }, 'this month again')
      .ok(function () { return / sel/.test(cell(D.ymd(0)).className) && /today/.test(cell(D.ymd(0)).className); }, 'today is marked and picked');
    // a day in this month: only the day list changes
    tapCell(t, function () { return D.ymd(1).slice(0, 7) === D.ymd(0).slice(0, 7) ? D.ymd(1) : D.ymd(0); }, 'tap tomorrow (or today at a month’s end)')
      .ok(function () { return D.ymd(1).slice(0, 7) !== D.ymd(0).slice(0, 7) || (dayTitle() === 'Tomorrow · ' + longDate(1) && /sel/.test(cell(D.ymd(1)).className) && !/sel/.test(cell(D.ymd(0)).className)); }, 'Tomorrow is picked')
      .ok(function () { return D.ymd(1).slice(0, 7) !== D.ymd(0).slice(0, 7) || D.titles().join('|') === 'ST Tomorrow thing'; }, 'its event is listed')
      .ok(function () { return !!pick('Today') === (D.ymd(1).slice(0, 7) === D.ymd(0).slice(0, 7)); }, 'the Today button shows off today, and only there (a month\u2019s last day has today itself tapped)');
    tapCell(t, function () { return D.ymd(-1).slice(0, 7) === D.ymd(0).slice(0, 7) ? D.ymd(-1) : D.ymd(0); }, 'tap yesterday (or today at a month’s start)')
      .ok(function () { return D.ymd(-1).slice(0, 7) !== D.ymd(0).slice(0, 7) || (dayTitle() === 'Yesterday · ' + longDate(-1) && D.titles().join('|') === 'ST Yesterday thing'); }, 'Yesterday is picked with its event')
      // a lead-in or trailing day of another month switches to that month
      .step('tap a day of another month', function (done) {
        var tds = ST.layer().querySelectorAll('table.cal td'), c = null, seenIn = false;
        for (var i = 0; i < tds.length; i++) {
          if (!/other/.test(tds[i].className)) seenIn = true;
          else { c = tds[i]; otherNext = seenIn; }
        }
        if (!c) return done('no days of other months in the grid');
        nextMonthDay = ST.norm(c.querySelector('.d').textContent);
        c.click();
        setTimeout(function () { done(); }, 250);
      })
      .ok(function () { return heading() === monthName(otherNext ? 1 : -1); }, 'that month opened')
      .ok(function () { var s = ST.layer().querySelector('td.sel'); return s && ST.norm(s.querySelector('.d').textContent) === nextMonthDay && !/other/.test(s.className); }, 'that day is picked')
      .tap('Today');
    // a horizontal swipe on the grid flips months
    swipe(t, -150, 'swipe left on the grid')
      .ok(function () { return heading() === monthName(1); }, 'next month');
    swipe(t, 150, 'swipe right on the grid')
      .ok(function () { return heading() === monthName(0); }, 'this month again');
    swipe(t, 40, 'a short swipe')
      .ok(function () { return heading() === monthName(0); }, 'a short swipe changes nothing')
      // Find opens the calendar on an event's day
      .launch('calendar', { date: D.ymd(1) })
      .ok(function () { return dayTitle() === 'Tomorrow · ' + longDate(1); }, 'opened on the day asked for')
      .launch('calendar', { date: 'not a date' })
      .ok(function () { return dayTitle().indexOf(longDate(0)) >= 0; }, 'a bad date opens today');
    cleanup(t);
  });

  T('A change made elsewhere (Claude, another device) shows up when Calendar opens', function (t) {
    D.put(t, 'calendar', 'events', []);
    D.elsewhere(t, 'calendar', 'events', [ev('e9', 'ST From elsewhere', D.ymd(0))]);
    t.launch('calendar')
      .until(function () { return D.titles().indexOf('ST From elsewhere') >= 0; }, 'the event appears')
      .ok(function () { return /1 event$/.test(D.bar()); }, 'the month counts it');
    cleanup(t);
  });

  T('Find finds your events (title, place, notes) and opens them; the Home widget shows the next one', function (t) {
    D.put(t, 'calendar', 'events', [ev('e1', 'ST Opera night', D.ymd(3), { time: '23:00', end: '23:30', location: 'Teatro Sao Carlos', notes: 'dress up' })]);
    t.step('open Find', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .type('Search apps, notes, tasks, events…', 'teatro')
      .see('Events')
      .see('ST Opera night')
      .type('Search apps, notes, tasks, events…', 'dress up')
      .ok(function () { var r = ST.norm(ST.layer().textContent); return r.indexOf(ST.norm(KOS.time.dateShort(new Date(Date.now() + 3 * 864e5)))) >= 0 && r.indexOf('23:00 – 23:30') >= 0 || r.slice(0, 200); }, 'its day in words, and its hours')
      .step('a 12-hour clock', function (done) { KOS.settings.set({ clock24h: false }, function () { done(); }); })
      .type('Search apps, notes, tasks, events…', 'opera').type('Search apps, notes, tasks, events…', 'dress up')
      .see(/11:00\s?PM – 11:30\s?PM/i)
      .step('and back', function (done) { KOS.settings.set({ clock24h: true }, function () { done(); }); })
      .tap(/^ST Opera night$/)
      .until(function () { return KOS.shell.current === 'calendar'; }, 'Calendar opened')
      .ok(function () { return pick('$.cal-vtitle').textContent === 'ST Opera night'; }, 'the event itself')
      .ok(function () { return / · In 3 days$/.test(subOf(longDate(3))) || subOf(longDate(3)); }, 'its day, three days off')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back goes to Find')
      .home()
      .until(function () { var w = document.querySelector('[data-widget=agenda]'); return w && /ST Opera night/.test(w.textContent); }, 'the Next event widget shows it');
    cleanup(t);
  });

  T('Subscriptions: none yet, a bad address, add the feed, its events show read-only, copy one, refresh, hide, rename, unsubscribe', function (t) {
    var url = ST.fixtures + '/feed.ics', keepOffset = 0;
    D.put(t, 'calendar', 'events', []);
    t.api('GET', '/api/calendar/feeds', null, function (d) {
      return d instanceof Array && d.length === 0 || 'a subscription is left over: ' + JSON.stringify(d);
    })
      .launch('calendar');
    action(t, 'Subscribed calendars')
      .see('No subscriptions')
      .ok(function () { return !pick('Refresh all'); }, 'nothing to refresh')
      .tap('$.empty .btn', 'tap the empty page’s Add calendar')
      .see('Paste the calendar’s iCal address.')
      .tap('Cancel')
      .noOverlay()
      .tap('Add calendar')
      .type('https:// or webcal://', 'not an address')
      .tap('Add')
      .see('Couldn’t add the calendar')
      .tap('OK')
      .noOverlay()
      .tap('Add calendar')
      .type('https:// or webcal://', url)
      .tap('Add')
      .toast(/^Added “Self-test Feed”: \d+ upcoming$/, 15000)
      .see(FEED, 10000)
      .see(/\d+ upcoming · updated/)
      .api('GET', '/api/calendar/feeds', null, function (d) { return d && d.length === 1 && d[0].name === FEED && d[0].on === true || JSON.stringify(d); })
      // the same address twice is refused
      .tap('Add calendar')
      .type('https:// or webcal://', url, { enter: true })
      .see('You already subscribe to that calendar')
      .tap('OK')
      // "updated" is in KindleOS's time zone: move its clock 37 minutes off the browser's
      ['do']('move KindleOS’s clock', function () {
        keepOffset = KOS.time.offsetMs;
        var n = KOS.time.now(), mins = n.getHours() * 60 + n.getMinutes();
        KOS.time.offsetMs = keepOffset + (mins < 720 ? 37 : -37) * 60000;
        setTimeout(function () { KOS.time.offsetMs = keepOffset; }, 10000);
      })
      .back();
    action(t, 'Subscribed calendars')
      .ok(function () {
        var f = (KOS.kv('calendar').peek('feeds', []) || [])[0];
        return f && (subOf(FEED) || '').indexOf('updated ' + KOS.time.clock(new Date(f.updated + KOS.time.offsetMs))) > 0;
      }, 'updated at KindleOS’s time')
      ['do']('put the clock back', function () { KOS.time.offsetMs = keepOffset; })
      .back()
      // its events, read-only
      .until(function () { return D.titles().indexOf('Feed lunch') >= 0; }, 'today shows the feed’s lunch', 10000)
      .ok(function () { return subOf('Feed lunch') === KOS.calendarUtil.timeRange({ time: '12:00', end: '13:00' }) + ' · Cafe · ' + FEED; }, 'with its place and the feed’s name')
      .tap(/^Feed lunch$/)
      .ok(function () { return /^Event/.test(D.bar()) && D.bar().indexOf(FEED) > 0; }, 'a read-only event page')
      .see('Subscribed calendar · read-only')
      .see('Cafe')
      .ok(function () { return !pick('Delete') && !pick('$input'); }, 'nothing to change')
      .tap('Copy to my calendar')
      .toast('Copied: change it as you like')
      .ok(function () { return /^Edit event/.test(D.bar()) && pick('$input[placeholder="What\u2019s happening?"]').value === 'Feed lunch'; }, 'the copy opens to edit')
      .kv('calendar', 'events', function (v) { var e = v && v[0]; return v.length === 1 && e.title === 'Feed lunch' && e.time === '12:00' && e.end === '13:00' && e.location === 'Cafe' && !e.readOnly && !e.feed || JSON.stringify(v); })
      .back()
      // the copy replaces the subscribed one (no double)
      .until(function () { var n = 0; U.each(D.titles(), function (x) { if (x === 'Feed lunch') n++; }); return n === 1; }, 'Feed lunch is listed once')
      .ok(function () { return subOf('Feed lunch').indexOf(FEED) < 0; }, 'it is your own now')
      .tap('Agenda')
      .see('Feed meeting')
      .see('Feed weekly run')
      .tap('Month');
    // without the copy (a fresh start, so the open calendar doesn't keep it)
    D.put(t, 'calendar', 'events', []);
    t.launch('calendar');
    action(t, 'Subscribed calendars')
      .see(FEED)
      .tap('Refresh all')
      .toast('Refreshing…')
      .toast('Up to date', 15000)
      // hide it: its events leave the calendar
      .tap('switch ' + FEED)
      .see(/Hidden · updated/, 10000)
      .api('GET', '/api/calendar/feeds', null, function (d) { return d && d[0].on === false || JSON.stringify(d); })
      .kv('calendar', 'feedEvents', function (v) { return v && v.length === 0 || 'still ' + (v && v.length) + ' events'; })
      .back()
      .until(function () { return D.titles().indexOf('Feed lunch') < 0; }, 'its events are gone');
    action(t, 'Subscribed calendars')
      .tap('switch ' + FEED)
      .see(/\d+ upcoming · updated/, 10000)
      .kv('calendar', 'feedEvents', function (v) { return v && v.length > 0; })
      // rename
      .tap(FEED)
      .see('Rename')
      .see('Unsubscribe')
      .tap('$.scrim', 'tap outside the menu')
      .noOverlay()
      .tap(FEED)
      .tap('Rename')
      .see('Rename calendar')
      .ok(function () { return pick('$.dialog input').value === FEED; }, 'the name is filled in')
      .type('$.dialog input', 'ST Renamed feed')
      .tap('Save')
      .see('ST Renamed feed', 10000)
      .api('GET', '/api/calendar/feeds', null, function (d) { return d && d[0].name === 'ST Renamed feed' || JSON.stringify(d); })
      .back()
      .until(function () { return (subOf('Feed lunch') || '').indexOf('ST Renamed feed') > 0; }, 'events name the new name')
      // Find finds a subscribed event, with its calendar's name
      .step('open Find', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .type('Search apps, notes, tasks, events…', 'feed meeting')
      .see('ST Renamed feed')
      .tap(/^Feed meeting$/)
      .until(function () { var e = pick('$.cal-vtitle'); return KOS.shell.current === 'calendar' && !!e && e.textContent === 'Feed meeting' && !!subOf(longDate(1)); }, 'the event itself, on its day')
      .ok(function () { return !pick('Edit') && !pick('Delete') && !!pick('Copy to my calendar'); }, 'to read and to copy, not to change')
      .launch('calendar');
    // unsubscribe
    action(t, 'Subscribed calendars')
      .tap('ST Renamed feed')
      .tap('Unsubscribe')
      .see('Unsubscribe?')
      .tap('Cancel')
      .noOverlay()
      .see('ST Renamed feed')
      .tap('ST Renamed feed')
      .tap('Unsubscribe')
      .tap('Unsubscribe')
      .see('No subscriptions', 10000)
      .api('GET', '/api/calendar/feeds', null, function (d) { return d instanceof Array && d.length === 0 || JSON.stringify(d); })
      .kv('calendar', 'feedEvents', function (v) { return v && v.length === 0; })
      .back()
      .until(function () { return D.titles().indexOf('Feed lunch') < 0; }, 'its events left the calendar');
    cleanup(t);
  }, { timeout: 180000 });
})();

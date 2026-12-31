/*
 * Today — the daily page. One scrolling screen with the weather, today's
 * schedule, the tasks that matter today, habit check-ins, the journal prompt,
 * focus time and the quote of the day. It only reads and writes the other
 * apps' data (no storage of its own), so everything stays in sync. One field
 * adds a task, an event or a note.
 *
 * Reads: weather/last, calendar/events, todo/items, habits/items,
 *        journal/entries, focus/log. Writes: todo/items, habits/items.
 *
 * The week in review (on the week's last and first days, from the bar's
 * button, or Find "week"): what got done, habits, moods, focus, reading,
 * new notes and next week's events; Save as a note. ctx.params.week opens it
 * (with only: true, alone).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var MAX_TASKS = 6;
  var MOODS = ['Awful', 'Bad', 'Okay', 'Good', 'Great'];
  var SOURCES = [['weather', 'last', null], ['calendar', 'events', []], ['calendar', 'feedEvents', []], ['todo', 'items', []],
    ['habits', 'items', []], ['journal', 'entries', {}], ['focus', 'log', []]];

  function injectCss() {
    if (document.getElementById('td-css')) return;
    var css =
      '.td-add{margin:0.8rem 0 0}' +
      '.td-head{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-top:0.2rem}' +
      '.td-head .td-date{font-size:1.15rem;font-weight:bold}' +
      '.td-head .td-greet{font-size:0.85rem;color:#444;margin-left:0.6rem}' +
      // A section title that opens its app: the same look as every section
      // title, plus a chevron, and an invisible hit area that makes the tap
      // target 2.6rem tall without moving anything.
      '.td-sec{position:relative}' +
      '.td-sec .ic{width:0.9rem;height:0.9rem}' +
      '.td-sec .td-hit{position:absolute;left:0;right:0;top:-0.9rem;bottom:-0.55rem}' +
      // dimmed past events use #767676 in both themes, like done tasks
      '.td-ev.past .r-ic,.td-ev.past .r-title,.td-ev.past .r-sub{color:#767676}' +
      '.td-quote{text-align:center;margin:1.6rem 0 0.6rem}' +
      '.td-quote .td-q{font-size:1.15rem;font-weight:bold;line-height:1.35}' +
      '.td-quote .td-a{font-size:0.8rem;color:#444;margin-top:0.3rem}' +
      'body.t-ink .td-head .td-greet,body.t-ink .td-quote .td-a{color:#bbb}' +
      // the week's moods: seven equal cells, centred
      '.td-moods{display:table;table-layout:fixed;width:100%;margin-top:0.2rem}' +
      '.td-mood{display:table-cell;text-align:center;padding:0.5rem 0;border-left:1px dotted #777}' +
      '.td-mood:first-child{border-left:0}' +
      '.td-mood .td-md{font-size:0.72rem;color:#444;text-transform:uppercase}' +
      '.td-mood .td-mw{font-size:0.85rem;font-weight:bold;margin-top:0.2rem}' +
      'body.big-text .td-mood .td-mw{font-size:0.75rem;margin-top:0.25rem}' + // "Good" clear of the dots beside it
      '.td-mood.none .td-mw{font-weight:normal;color:#767676}' +
      '.td-wnote{margin-top:0.4rem}' +
      'body.t-ink .td-mood .td-md{color:#bbb}' +
      // pressed rows invert like every .row.tap
      '.row.tap:active.td-ev.past .r-ic,.row.tap:active.td-ev.past .r-title,.row.tap:active.td-ev.past .r-sub{color:#fff}' +
      'body.t-ink .row.tap:active.td-ev.past .r-ic,body.t-ink .row.tap:active.td-ev.past .r-title,body.t-ink .row.tap:active.td-ev.past .r-sub{color:#000}';
    var s = document.createElement('style');
    s.id = 'td-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  // ------------------------------------------------------------ data helpers

  function today() { return U.ymd(KOS.time.now()); }
  function nowHm() { var n = KOS.time.now(); return U.pad(n.getHours()) + ':' + U.pad(n.getMinutes()); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function fmtTime(hm) {
    var p = (hm || '').split(':');
    return KOS.time.clock(new Date(2000, 0, 1, +p[0] || 0, +p[1] || 0));
  }
  function minutesLabel(min) {
    return min >= 60 ? Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '') : min + ' min';
  }

  // Today's events, all-day first (calendarUtil sorts them that way).
  function eventsToday() {
    return KOS.calendarUtil ? KOS.calendarUtil.eventsOn(KOS.calendarUtil.all(), KOS.time.now()) : [];
  }
  function isPast(ev) { return !ev.allDay && !!ev.time && (ev.end || ev.time) < nowHm(); }

  // Open tasks that matter today: overdue, due today, then undated.
  // Within a group the higher priority comes first.
  function tasksToday() {
    var t = today(), out = [];
    U.each(KOS.kv('todo').peek('items', []), function (it) {
      if (it.done && it.doneAt !== t) return; // done today stays (struck) until tomorrow
      if (it.due && it.due > t) return;
      out.push(it);
    });
    function rank(it) { return !it.due ? 2 : it.due < t ? 0 : 1; }
    out.sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
      if (a.due !== b.due) return a.due < b.due ? -1 : 1;
      return (a.created || 0) - (b.created || 0);
    });
    return out;
  }

  function focusToday() {
    var t = today(), min = 0, n = 0;
    U.each(KOS.kv('focus').peek('log', []) || [], function (e) { if (e && e.date === t) { min += e.minutes || 0; n++; } });
    return { minutes: min, sessions: n };
  }

  function streak(hb) {
    return KOS.habitsUtil ? KOS.habitsUtil.currentStreak(hb) : 0;
  }

  // Counts for the Home widget and Find.
  function summary() {
    var t = today(), due = 0, left = 0, habits = KOS.kv('habits').peek('items', []) || [];
    U.each(KOS.kv('todo').peek('items', []), function (it) { if (!it.done && it.due && it.due <= t) due++; });
    U.each(habits, function (hb) { if (!(hb.log && hb.log[t])) left++; });
    return { events: eventsToday().length, due: due, habits: habits.length, habitsLeft: left };
  }

  // Re-read every source from the kernel; cb(changed) once all have answered.
  function refreshAll(cb) {
    var pending = SOURCES.length, changed = false;
    U.each(SOURCES, function (s) {
      var db = KOS.kv(s[0]), before = JSON.stringify(db.peek(s[1], s[2]));
      db.get(s[1], function (err, v) {
        if (JSON.stringify(v === undefined ? s[2] : v) !== before) changed = true;
        if (--pending === 0 && cb) cb(changed);
      }, s[2]);
    });
  }

  // Opening another app keeps Today underneath, so Back returns here.
  function openApp(id, params) { KOS.shell.launch(id, params, { stack: true }); }

  // ------------------------------------------------------------ the week

  function weekStartDay() { return (+KOS.settings.get('weekStart', 1) || 0) % 7; }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function weekOf(d) { return addDays(d, -((d.getDay() - weekStartDay() + 7) % 7)); }
  function isLastDay(d) { return (d.getDay() + 1) % 7 === weekStartDay(); }
  function isFirstDay(d) { return d.getDay() === weekStartDay(); }
  function shortDay(d) { return KOS.time.DAYS[d.getDay()].slice(0, 3); }
  // "14–20 December", "28 December – 3 January"
  function weekSpan(start) {
    var end = addDays(start, 6), M = KOS.time.MONTHS;
    return start.getMonth() === end.getMonth() ? start.getDate() + '–' + end.getDate() + ' ' + M[end.getMonth()] :
      start.getDate() + ' ' + M[start.getMonth()] + ' – ' + end.getDate() + ' ' + M[end.getMonth()];
  }
  function hoursLabel(min) {
    var hh = Math.floor(min / 60), mm = min % 60;
    return (hh ? hh + ' h' : '') + (hh && mm ? ' ' : '') + (mm || !hh ? mm + ' min' : '');
  }
  function entriesWord(n) { return n === 1 ? '1 entry' : n + ' entries'; }
  function locked(app) { return KOS.appLock && KOS.appLock.locked(app); }

  // What a week holds, from the apps' own data. start: its first day;
  // reading: the Reading report (or null). Locked apps are left out.
  function weekData(start, reading) {
    var days = [], i;
    for (i = 0; i < 7; i++) days.push(U.ymd(addDays(start, i)));
    var from = days[0], to = days[6], t0 = start.getTime(), t1 = addDays(start, 7).getTime();
    function inWeek(ymd) { return ymd >= from && ymd <= to; }
    var w = { start: start, days: days, done: [], habits: [], moods: [], entries: 0, focusMin: 0, focusN: 0,
      notes: 0, readDays: 0, readPts: 0, finished: [], next: [] };
    if (!locked('todo')) {
      U.each(KOS.kv('todo').peek('items', []) || [], function (it) { if (it.done && inWeek(it.doneAt || '')) w.done.push(it); }); // (a day: '2026-12-23')
      w.done.sort(function (a, b) { return a.doneAt < b.doneAt ? -1 : a.doneAt > b.doneAt ? 1 : 0; });
    }
    if (!locked('habits')) {
      U.each(KOS.kv('habits').peek('items', []) || [], function (hb) {
        var n = 0;
        U.each(days, function (d) { if (hb.log && hb.log[d]) n++; });
        w.habits.push({ name: hb.name, icon: hb.icon, days: n, target: hb.target || 7 });
      });
    }
    if (!locked('journal')) {
      var je = KOS.kv('journal').peek('entries', {}) || {};
      U.each(days, function (d) { var e = je[d]; if (e && (e.text || e.mood)) w.entries++; w.moods.push(e && e.mood ? e.mood : 0); });
    }
    if (!locked('focus')) U.each(KOS.kv('focus').peek('log', []) || [], function (e) { if (e && inWeek(e.date)) { w.focusMin += e.minutes || 0; w.focusN++; } });
    if (!locked('notes')) U.each(KOS.kv('notes').peek('items', []) || [], function (n) { if (n.created >= t0 && n.created < t1) w.notes++; });
    if (reading && !locked('library')) {
      U.each(reading.days || [], function (d) { if (inWeek(d.date) && d.gain > 0) { w.readDays++; w.readPts += d.gain; } });
      U.each(reading.finished || [], function (b) { if (b.lastRead >= t0 && b.lastRead < t1) w.finished.push(b.title); });
    }
    if (KOS.calendarUtil && !locked('calendar')) {
      var all = KOS.calendarUtil.all();
      for (i = 7; i < 14; i++) {
        var d = addDays(start, i);
        U.each(KOS.calendarUtil.eventsOn(all, d), function (ev) { w.next.push({ day: d, ev: ev }); });
      }
    }
    return w;
  }
  // the mood most days had ('' when none was set)
  function mostMood(moods) {
    var n = [0, 0, 0, 0, 0, 0], best = 0;
    U.each(moods, function (m) { if (m) n[m]++; });
    for (var i = 1; i <= 5; i++) if (n[i] && n[i] >= n[best]) best = i;
    return best ? MOODS[best - 1] : '';
  }
  function eventLine(x) {
    return shortDay(x.day) + ' ' + x.day.getDate() + (x.ev.allDay || !x.ev.time ? '' : ', ' + fmtTime(x.ev.time)) + ': ' + x.ev.title;
  }
  // The week as text, for a note
  function weekText(w) {
    var L = [];
    if (!locked('todo')) {
      L.push('## Done', '');
      if (w.done.length) U.each(w.done, function (it) { L.push('- [x] ' + it.text); });
      else L.push('Nothing ticked off.');
      L.push('');
    }
    if (w.habits.length) {
      L.push('## Habits', '');
      U.each(w.habits, function (hb) { L.push('- ' + hb.name + ': ' + hb.days + ' of 7 days' + (hb.days >= hb.target ? ' (goal met)' : ', goal ' + hb.target)); });
      L.push('');
    }
    if (!locked('journal')) {
      var moods = [];
      U.each(w.moods, function (m, i) { if (m) moods.push(shortDay(addDays(w.start, i)) + ' ' + MOODS[m - 1]); });
      L.push('## Journal', '', entriesWord(w.entries) + (moods.length ? '. ' + moods.join(', ') + '.' : '.'), '');
    }
    if (!locked('focus')) L.push('## Focus', '', w.focusN ? hoursLabel(w.focusMin) + ' in ' + plural(w.focusN, 'session') + '.' : 'No focus sessions.', '');
    if (!locked('library')) {
      L.push('## Reading', '', w.readDays ? 'Read on ' + plural(w.readDays, 'day') + ', ' + Math.round(w.readPts) + '% of a book in all.' : 'No reading logged.');
      if (w.finished.length) L.push('Finished: ' + w.finished.join(', ') + '.');
      L.push('');
    }
    if (!locked('calendar')) {
      L.push('## Next week', '');
      if (w.next.length) U.each(w.next, function (x) { L.push('- ' + eventLine(x)); });
      else L.push('Nothing in the calendar yet.');
    }
    return L.join('\n').replace(/\n+$/, '');
  }
  KOS.weekReview = { weekOf: weekOf, data: weekData, text: weekText, span: weekSpan, mostMood: mostMood };


  // ------------------------------------------------------------ app

  KOS.apps.register({
    id: 'today', name: 'Today', icon: 'sun', category: 'productivity',
    description: 'Your day on one page',
    open: function (ctx) {
      injectCss();
      var p = ui.page({ title: 'Today', actions: [{ icon: 'list', label: 'Week in review', onclick: function () { weekPage(); } }] });
      U.addClass(p.body, 'ticks');
      var dateEl, greetEl;

      function section(label, app, params) {
        var el = h('div', { cls: 'caps section-title td-sec' }, [label, ui.icon('chevron'), h('span', { cls: 'td-hit' })]);
        // ui.icon wraps the svg in a span; the chevron floats on the right.
        var chev = el.childNodes[1];
        chev.style.cssFloat = 'right';
        chev.style.lineHeight = '0';
        ui.tap(el, function () { openApp(app, params); });
        return el;
      }

      function guard(b, label, app, fill) {
        if (!KOS.appLock.locked(app)) return fill(b);
        b.appendChild(section(label, app));
        b.appendChild(h('div', { cls: 'list' }, [quiet('lock', 'Locked: open ' + KOS.apps.get(app).name + ' to see', app)]));
      }

      function quiet(icon, text, app) {
        return ui.row({ icon: icon, title: text, cls: 'quiet', chevron: true, onclick: function () { openApp(app); } });
      }

      function updateHead() {
        var owner = KOS.settings.get('owner');
        p.setTitle('Today');
        if (dateEl) dateEl.textContent = KOS.time.dateLong();
        if (greetEl) ui.greet(greetEl, KOS.time.greeting() + (owner ? ', ' + owner : ''));
      }

      // ---------------------------------------------------------- sections

      var weatherList = null;
      function weatherSection(b) {
        b.appendChild(section('Weather', 'weather'));
        if (weatherList) b.appendChild(weatherList); // the row goes on by itself
        else {
          weatherList = h('div', { cls: 'list' });
          KOS.forecast.watch(weatherList, function () { fillWeather(); if (document.body.contains(weatherList)) p.refreshPager(); });
          b.appendChild(weatherList);
        }
      }

      function fillWeather() {
        var l = ui.clear(weatherList);
        var f = KOS.forecast.now(); // what the last one says about this hour
        if (!f) {
          l.appendChild(quiet('cloud', KOS.city() ? 'The forecast needs Wi-Fi' : 'Set your city', 'weather'));
        } else {
          var d = f.daily && f.daily[0], sub = [];
          if (f.place) sub.push(f.place);
          if (d) sub.push(U.deg(d.max) + ' / ' + U.deg(d.min));
          if (d && d.rain) sub.push(d.rain + '% rain');
          l.appendChild(ui.row({
            icon: KOS.sky(f),
            title: U.deg(f.temp) + '  ' + (f.text || ''),
            sub: sub.join('  ·  '), chevron: true, onclick: function () { openApp('weather'); }
          }));
        }
      }

      function scheduleSection(b) {
        var list = eventsToday();
        b.appendChild(section('Schedule', 'calendar'));
        var l = h('div', { cls: 'list' });
        if (!list.length) l.appendChild(quiet('calendar', 'Nothing scheduled today', 'calendar'));
        U.each(list, function (ev) {
          // The same row as Calendar's: all-day events get a sun, timed
          // ones a clock, and the time range leads the subtitle.
          var timed = !ev.allDay && !!ev.time;
          var sub = [timed ? fmtTime(ev.time) + (ev.end ? ' – ' + fmtTime(ev.end) : '') : 'All day'];
          if (ev.location) sub.push(ev.location);
          l.appendChild(ui.row({
            icon: timed ? 'clock' : 'sun', title: ev.title || 'Untitled', sub: sub.join('  ·  '),
            cls: 'td-ev' + (isPast(ev) ? ' past' : ''), chevron: true,
            onclick: function () { openApp('calendar', { event: ev.id || '', date: today(), only: true }); }
          }));
        });
        b.appendChild(l);
      }

      function tasksSection(b) {
        var all = tasksToday(), t = today();
        b.appendChild(section('Tasks', 'todo'));
        var l = h('div', { cls: 'list' });
        if (!all.length) l.appendChild(quiet('todo', 'Nothing due today', 'todo'));
        U.each(all.slice(0, MAX_TASKS), function (it) { l.appendChild(taskRow(it, t)); });
        if (all.length > MAX_TASKS) {
          l.appendChild(ui.row({ icon: 'more', title: (all.length - MAX_TASKS) + ' more', sub: 'Open To-Do to see them all', cls: 'quiet', chevron: true, onclick: function () { openApp('todo'); } }));
        }
        b.appendChild(l);
      }

      function taskRow(it, t) {
        var check = h('span', { cls: 'check round' + (it.done ? ' on' : ''), html: KOS.icon('check'), role: 'checkbox' });
        var sub = [];
        if (it.due) sub.push(KOS.todoUtil.dueLine(it.due));
        if (it.repeat && !it.done) sub.push(KOS.todoUtil.repeatName(it.repeat));
        if (it.list) sub.push(it.list);
        var row = ui.row({
          left: check, title: (it.priority === 2 ? '!! ' : it.priority === 1 ? '! ' : '') + it.text,
          sub: sub.join('  ·  '), cls: it.done ? 'done' : '', chevron: true,
          onclick: function () { openApp('todo', { id: it.id, only: true }); }
        });
        ui.tap(check, function (e) {
          e.stopPropagation();
          // Re-read the list so edits made elsewhere are never overwritten.
          // A repeating task adds its next one (KOS.todoUtil.tick).
          var before = KOS.kv('todo').peek('items', []) || [];
          var r = KOS.todoUtil.tick(before, it.id, !it.done, today());
          if (!r) return ui.toast('That task was removed');
          var cur = r.task;
          it.done = cur.done;
          KOS.kv('todo').put('items', r.items);
          KOS.todoUtil.ticked(before, r, redraw);
          // Only this row changes: the cheapest E-Ink redraw.
          U.toggleClass(check, 'on', cur.done);
          U.toggleClass(row, 'done', cur.done);
        });
        return row;
      }

      function habitsSection(b) {
        var items = KOS.kv('habits').peek('items', []) || [];
        b.appendChild(section('Habits', 'habits'));
        var l = h('div', { cls: 'list' });
        if (!items.length) l.appendChild(quiet('habit', 'No habits yet', 'habits'));
        U.each(items, function (hb) { l.appendChild(habitRow(hb)); });
        b.appendChild(l);
      }

      function habitSub(hb) {
        var s = streak(hb);
        return s ? s + '-day streak' : 'No streak yet';
      }

      function habitRow(hb) {
        var t = today();
        var check = h('span', { cls: 'check round' + (hb.log && hb.log[t] ? ' on' : ''), html: KOS.icon('check'), role: 'checkbox' });
        var row = ui.row({ left: check, title: hb.name, sub: habitSub(hb), chevron: true, onclick: function () { openApp('habits'); } });
        var subEl = row.querySelector('.r-sub');
        ui.tap(check, function (e) {
          e.stopPropagation();
          var items = KOS.kv('habits').peek('items', []), cur = null, k = today();
          for (var i = 0; i < items.length; i++) if (items[i].id === hb.id) cur = items[i];
          if (!cur) return ui.toast('That habit was removed');
          var before = U.clone(items), on = !(cur.log && cur.log[k]);
          if (KOS.habitsUtil) KOS.habitsUtil.setDay(cur, k, on);
          else { cur.log = cur.log || {}; if (on) cur.log[k] = true; else delete cur.log[k]; }
          hb.log = cur.log;
          KOS.kv('habits').put('items', items);
          if (KOS.habitsUtil) KOS.habitsUtil.ticked(before, items, cur, on, redraw);
          U.toggleClass(check, 'on', on);
          if (subEl) ui.line(subEl, habitSub(cur));
        });
        return row;
      }

      function journalSection(b) {
        var entries = KOS.kv('journal').peek('entries', {}) || {}, t = today();
        var e = entries[t];
        b.appendChild(section('Journal', 'journal'));
        var l = h('div', { cls: 'list' });
        var mood = e && e.mood ? '  ·  ' + MOODS[e.mood - 1] : '';
        var first = String(e && e.text || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (first) {
          l.appendChild(ui.row({
            icon: 'journal', title: 'Written' + mood, sub: first.slice(0, 120),
            chevron: true, onclick: function () { openApp('journal'); }
          }));
        } else {
          // Not written yet (maybe a mood is picked): show the day's prompt.
          var prompt = KOS.journalUtil ? KOS.journalUtil.promptFor(t) : 'How was your day?';
          l.appendChild(ui.row({
            icon: 'journal', title: 'Not written yet' + mood, sub: prompt, wrap: true, chevron: true,
            onclick: function () { openApp('journal'); }
          }));
        }
        b.appendChild(l);
      }

      // The pet, where it may show itself here (KOS.pet): how it is in its
      // own words, and the way to its room. No pet, Quiet or a locked
      // Companion: nothing at all, not even a heading.
      var petBox = null;
      function petSection(b) {
        if (petBox) fillPet();
        else {
          petBox = h('div', { cls: 'level' }); // (its heading is not a page's first)
          KOS.pet.watch(petBox, function () { fillPet(); if (document.body.contains(petBox)) p.refreshPager(); });
        }
        b.appendChild(petBox);
      }
      function fillPet() {
        var g = KOS.pet.around('today') ? KOS.pet.peek() : null, box = ui.clear(petBox);
        if (!g) return;
        box.appendChild(section('Companion', 'pet'));
        // what is new comes first, and how it is under it; its question of the day has a row of its own
        var rows = [ui.row({ icon: 'pet', title: g.news || g.line || g.word, sub: g.news ? g.line || g.word : g.together, titleWrap: true, wrap: true, chevron: true, onclick: function () { openApp('pet'); } })];
        if (g.asks) {
          var ask = ui.row({ icon: 'chat', title: g.asks, sub: g.name + ' would like to know', titleWrap: true, wrap: true, chevron: true, onclick: function () { KOS.pettalk.go(); } });
          ask.setAttribute('data-kind', 'its question');
          rows.push(ask);
        }
        box.appendChild(h('div', { cls: 'list' }, rows));
      }

      function focusSection(b) {
        var f = focusToday();
        b.appendChild(section('Focus', 'focus'));
        var l = h('div', { cls: 'list' });
        var start = h('button', { cls: 'btn small', text: 'Start' });
        ui.tap(start, function (e) { e.stopPropagation(); openApp('focus'); });
        l.appendChild(ui.row({
          icon: 'focus', title: f.minutes ? minutesLabel(f.minutes) : 'No focus yet',
          sub: f.sessions ? plural(f.sessions, 'session') + ' today' : (KOS.settings.get('textScale', 1) || 1) >= 1.2 ? '25 minutes each' : 'A session is 25 minutes',
          end: start, onclick: function () { openApp('focus'); }
        }));
        b.appendChild(l);
      }

      // Reading: the book you're in, with progress and time to finish. Only
      // shown once there's something to show; refreshed in place.
      function readingSection(b) {
        var R = KOS.readingUtil;
        if (!R) return;
        var title = h('div'), l = h('div', { cls: 'list' });
        b.appendChild(title);
        b.appendChild(l);
        function paint(rep) {
          var cur = rep && rep.books && rep.books[0];
          var show = cur || (rep && rep.streak);
          // swap in a real section title (a direct child of the page) or an
          // empty placeholder, so a repaint never leaves a bare rule behind
          var sec = show ? section('Reading', 'library') : h('div');
          title.parentNode.replaceChild(sec, title);
          title = sec;
          ui.clear(l);
          if (!show) return;
          var row = ui.row({
            icon: 'book', title: cur ? cur.title : 'Nothing in progress',
            sub: (cur ? R.progressLine(cur) + '  ·  ' : '') + R.streakText(rep), wrap: true, chevron: true,
            onclick: function () { openApp('library', cur && cur.path ? { open: { path: cur.path, title: cur.title }, only: true } : null); }
          });
          row.setAttribute('data-kind', 'the book being read');
          l.appendChild(row);
        }
        paint(R.cached());
        // Today may have redrawn meanwhile (new data, back from an app):
        // then this section is gone and the new one paints itself
        R.fetch(function (err, rep) { if (!title.parentNode) return; paint(rep); p.refreshPager(); });
      }

      // Highlights: today's review, or the highlight of the day when it's
      // done. Shown once there are highlights; refreshed in place.
      function highlightsSection(b) {
        var HU = KOS.highlightsUtil;
        if (!HU) return;
        var title = h('div'), l = h('div', { cls: 'list' });
        b.appendChild(title);
        b.appendChild(l);
        function paint(s) {
          var show = s && s.total > 0;
          var sec = show ? section('Highlights', 'highlights') : h('div');
          title.parentNode.replaceChild(sec, title);
          title = sec;
          ui.clear(l);
          if (!show) return;
          var n = HU.toReview(s);
          if (n) {
            l.appendChild(ui.row({ icon: 'highlight', title: 'Review ' + plural(n, 'highlight'), sub: HU.reviewLine(s), chevron: true,
              onclick: function () { openApp('highlights', { review: true }); } }));
          } else if (s.daily) {
            l.appendChild(ui.row({ icon: 'quote', title: KOS.util.quote(s.daily.text), sub: HU.attribution(s.daily), wrap: true, chevron: true,
              onclick: function () { openApp('highlights', { book: s.daily.book }); } }));
          }
        }
        paint(HU.cached());
        HU.fetch(function (err, s) { if (!title.parentNode) return; paint(s); p.refreshPager(); }); // unless Today redrew
      }

      function quoteSection(b) {
        if (!KOS.widgets.quoteOfTheDay) return;
        var q = KOS.widgets.quoteOfTheDay();
        b.appendChild(h('div', { cls: 'td-quote' }, [
          h('div', { cls: 'td-q', text: '“' + q[0] + '”' }),
          h('div', { cls: 'td-a', text: q[1] || 'Quote of the day' })
        ]));
      }

      // ---------------------------------------------------------- the week in review

      // which: 'last' or 'this'. On the week's first day the one just over
      // is the one to look back on.
      function weekPage(which) {
        if (!which) which = isFirstDay(KOS.time.now()) ? 'last' : 'this';
        var reading = KOS.readingUtil ? KOS.readingUtil.cached() : null;
        var wp = ui.page({ title: 'Week in review' });
        function start() { var s = weekOf(KOS.time.now()); return which === 'last' ? addDays(s, -7) : s; }
        function sec(b, label, app) { b.appendChild(app ? section(label, app) : h('div', { cls: 'caps section-title', text: label })); }
        function paint() {
          var w = weekData(start(), reading);
          wp.setTitle('Week in review', weekSpan(w.start));
          var b = ui.clear(wp.body);
          b.appendChild(ui.seg([{ value: 'last', label: 'Last week' }, { value: 'this', label: 'This week' }], which, function (v) { which = v; paint(); }));
          if (!locked('todo')) {
            sec(b, 'Done', 'todo');
            var l = h('div', { cls: 'list' });
            if (!w.done.length) l.appendChild(quiet('check', 'Nothing ticked off', 'todo'));
            U.each(w.done.slice(0, 8), function (it) { l.appendChild(ui.row({ icon: 'check', title: it.text, sub: shortDay(U.parseYmd(it.doneAt)) + ' ' + U.parseYmd(it.doneAt).getDate() })); });
            if (w.done.length > 8) l.appendChild(ui.row({ icon: 'more', title: (w.done.length - 8) + ' more', cls: 'quiet' }));
            b.appendChild(l);
          }
          if (w.habits.length) {
            sec(b, 'Habits', 'habits');
            var hl = h('div', { cls: 'list' });
            U.each(w.habits, function (hb) {
              var met = hb.days >= hb.target;
              hl.appendChild(ui.row({ icon: hb.icon || 'habit', title: hb.name, sub: hb.days + ' of 7 days  ·  ' + (met ? 'goal met' : 'goal ' + hb.target + ' a week'), end: met ? ui.icon('check') : null }));
            });
            b.appendChild(hl);
          }
          if (!locked('journal')) {
            sec(b, 'Journal', 'journal');
            var strip = h('div', { cls: 'td-moods' });
            U.each(w.moods, function (m, i) {
              strip.appendChild(h('div', { cls: 'td-mood' + (m ? '' : ' none') }, [
                h('div', { cls: 'td-md', text: shortDay(addDays(w.start, i)) }),
                h('div', { cls: 'td-mw', text: m ? MOODS[m - 1] : '–' })
              ]));
            });
            b.appendChild(strip);
            var mm = mostMood(w.moods);
            b.appendChild(h('div', { cls: 'small muted td-wnote', text: w.entries ? entriesWord(w.entries) + (mm ? '  ·  mostly ' + mm.toLowerCase() : '') : 'No entries this week' }));
          }
          if (!locked('focus') || !locked('library') || !locked('notes')) {
            sec(b, 'Time', null);
            var tl = h('div', { cls: 'list' });
            if (!locked('focus')) tl.appendChild(ui.row({ icon: 'focus', title: w.focusN ? hoursLabel(w.focusMin) + ' of focus' : 'No focus sessions', sub: w.focusN ? plural(w.focusN, 'session') : 'A session is 25 minutes' }));
            if (!locked('library')) tl.appendChild(ui.row({ icon: 'book', title: w.readDays ? 'Read on ' + plural(w.readDays, 'day') : 'No reading logged', sub: w.finished.length ? 'Finished ' + w.finished.join(', ') : w.readDays ? Math.round(w.readPts) + '% of a book in all' : 'Books read on the Kindle count by themselves', wrap: !!w.finished.length }));
            if (!locked('notes')) tl.appendChild(ui.row({ icon: 'notes', title: w.notes ? plural(w.notes, 'new note') : 'No new notes' }));
            b.appendChild(tl);
          }
          if (!locked('calendar')) {
            sec(b, 'Next week', 'calendar');
            var nl = h('div', { cls: 'list' });
            if (!w.next.length) nl.appendChild(quiet('calendar', 'Nothing in the calendar yet', 'calendar'));
            U.each(w.next.slice(0, 10), function (x) {
              nl.appendChild(ui.row({ icon: 'calendar', title: x.ev.title, sub: shortDay(x.day) + ' ' + x.day.getDate() + (x.ev.allDay || !x.ev.time ? '' : '  ·  ' + fmtTime(x.ev.time)) }));
            });
            if (w.next.length > 10) nl.appendChild(ui.row({ icon: 'more', title: (w.next.length - 10) + ' more', cls: 'quiet', chevron: true, onclick: function () { openApp('calendar'); } }));
            b.appendChild(nl);
          }
          if (!locked('notes')) {
            b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.6rem', html: KOS.icon('notes') + 'Save as a note', onclick: function () {
              var title = 'Week of ' + w.start.getDate() + ' ' + KOS.time.MONTHS[w.start.getMonth()] + ' ' + w.start.getFullYear();
              var db = KOS.kv('notes');
              db.get('items', function (err, items) {
                items = items || [];
                items.unshift({ id: U.uid(), title: title, body: weekText(w), pinned: false, tags: ['review'], created: Date.now(), updated: Date.now() });
                db.put('items', items);
                ui.toast('Saved to Notes: ' + title);
              }, []);
            } }));
          }
          wp.refreshPager();
        }
        ctx.show(wp);
        paint();
        // the reading log comes from the kernel
        if (KOS.readingUtil) KOS.readingUtil.fetch(function (err, rep) { if (!err && rep && wp.body.parentNode) { reading = rep; paint(); } });
      }

      // On the week's last day (and its first, for the week just over),
      // Today offers the review.
      function weekSection(b) {
        var now = KOS.time.now();
        if (!isLastDay(now) && !isFirstDay(now)) return;
        var w = weekData(isFirstDay(now) ? addDays(weekOf(now), -7) : weekOf(now), null), parts = [];
        if (!locked('todo')) parts.push(plural(w.done.length, 'task') + ' done');
        if (w.focusN) parts.push(hoursLabel(w.focusMin) + ' of focus');
        if (w.entries) parts.push(entriesWord(w.entries));
        b.appendChild(h('div', { cls: 'caps section-title', text: isFirstDay(now) ? 'Last week' : 'This week' }));
        b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'list', title: 'Your week in review', sub: parts.join('  ·  ') || weekSpan(w.start), chevron: true, onclick: function () { weekPage(); } })]));
      }

      // ---------------------------------------------------------- render

      // One field for the day: "buy milk" is a task, "dentist friday 10:00" an
      // event, "note: ..." a note (KOS.commands.quickAdd). The toast says what
      // it became, and takes it back.
      function addLine() {
        var line = ui.adder(/\b(big-text|f-mono)\b/.test(document.body.className) ? 'Dentist friday 10:00' : 'Add: buy milk, or dentist friday 10:00', function (text) {
          var a = KOS.commands.quickAdd(text);
          if (!a) return ui.toast('Say what to add');
          a.add(function (undo) {
            redraw();
            ui.toast(a.words, { action: 'Undo', onaction: function () { undo(redraw); } });
          });
        });
        U.addClass(line, 'td-add');
        return line;
      }

      // after an Undo: drawn again where it was (when Today is still in front)
      function redraw() {
        if (KOS.shell.current !== 'today') return;
        var at = p.scroller.scrollTop;
        render();
        p.scroller.scrollTop = at;
      }

      function render() {
        var b = ui.clear(p.body);
        dateEl = h('span', { cls: 'td-date' });
        greetEl = h('span', { cls: 'td-greet' });
        b.appendChild(h('div', { cls: 'td-head' }, [dateEl, greetEl]));
        updateHead();
        b.appendChild(addLine());
        weekSection(b);
        weatherSection(b);
        petSection(b);
        // a locked app's section shows only that it's locked (App lock)
        guard(b, 'Schedule', 'calendar', scheduleSection);
        guard(b, 'Tasks', 'todo', tasksSection);
        guard(b, 'Habits', 'habits', habitsSection);
        guard(b, 'Journal', 'journal', journalSection);
        guard(b, 'Focus', 'focus', focusSection);
        if (!KOS.appLock.locked('library')) readingSection(b);
        if (!KOS.appLock.locked('highlights')) highlightsSection(b);
        quoteSection(b);
        p.refreshPager();
      }

      var stopClock = null;
      function startClock() {
        var day = today();
        if (stopClock) stopClock();
        // Each minute: greeting and date in place; past events dim; a new day re-renders.
        stopClock = KOS.time.everyMinute(function () {
          if (today() !== day) { day = today(); render(); return; }
          updateHead();
          var rows = p.body.querySelectorAll('.td-ev'), list = eventsToday();
          for (var i = 0; i < rows.length && i < list.length; i++) U.toggleClass(rows[i], 'past', isPast(list[i]));
        });
      }

      function sync() {
        refreshAll(function (changed) { if (changed && KOS.shell.current === 'today') render(); });
      }

      p.onShow = function () { render(); startClock(); sync(); if (KOS.habitsUtil) KOS.habitsUtil.autoTick(); };
      // a habit that ticked itself (the kernel wrote it)
      function onChanged(d) { if (d && d.app === 'habits' && KOS.shell.current === 'today') render(); }
      KOS.events.on('kvChanged', onChanged);
      ctx.onEnd(function () { if (stopClock) { stopClock(); stopClock = null; } KOS.events.off('kvChanged', onChanged); });
      render();
      if (KOS.habitsUtil) KOS.habitsUtil.autoTick();
      var only = ctx.params && ctx.params.week && ctx.params.only;
      if (!only) ctx.show(p);
      startClock();
      sync();
      if (ctx.params && ctx.params.week) weekPage(ctx.params.week === true ? null : ctx.params.week);
    }
  });

  // ------------------------------------------------------------ Home widget

  KOS.widgets.register({
    id: 'today', apps: ['calendar', 'todo', 'habits'], name: 'Today', icon: 'sun', description: 'Events, due tasks and habits left',
    open: function () { KOS.shell.launch('today'); },
    render: function (box) {
      function paint() {
        var s = summary();
        var value = s.events ? plural(s.events, 'event') : 'No events';
        var due = s.due ? s.due + ' due' : 'Nothing due';
        KOS.widgets.fill(box, 'sun', 'Today', value, [due + (s.habits ? ' · ' + (s.habitsLeft ? s.habitsLeft + ' habit' + (s.habitsLeft === 1 ? '' : 's') + ' left' : 'habits done') : ''), due, s.due ? due : 'None due']);
      }
      paint();
      refreshAll(function (changed) { if (changed) paint(); });
    }
  });

  // ------------------------------------------------------------ Find

  // Searching "today", "agenda", "plan"… finds the daily page with a summary;
  // the quote of the day is searchable too.
  KOS.find.register(function (term, add) {
    var words = ['today', 'daily', 'agenda', 'plan', 'morning', 'schedule', 'due', 'overview'];
    var wk = false;
    U.each(['week', 'weekly', 'review', 'recap'], function (w) { if (w.indexOf(term) === 0 || term.indexOf(w) === 0) wk = true; });
    if (wk) add({ group: 'Today', icon: 'list', title: 'Week in review', sub: weekSpan(weekOf(KOS.time.now())), app: 'today', params: { week: true, only: true } });
    var hit = false;
    U.each(words, function (w) { if (w.indexOf(term) === 0 || term.indexOf(w) === 0) hit = true; });
    if (hit) {
      var s = summary();
      add({ group: 'Today', icon: 'sun', title: KOS.time.dateLong(),
        sub: plural(s.events, 'event') + '  ·  ' + s.due + ' due' + (s.habits ? '  ·  ' + s.habitsLeft + ' of ' + s.habits + ' habits left' : ''), app: 'today' });
    }
    var q = KOS.widgets.quoteOfTheDay ? KOS.widgets.quoteOfTheDay() : null;
    if (q && (q[0] + ' ' + q[1]).toLowerCase().indexOf(term) > -1) {
      add({ group: 'Today', icon: 'quote', title: q[0], sub: q[1] || 'Quote of the day', app: 'today' });
    }
  });

  KOS.todayUtil = { summary: summary, tasksToday: tasksToday };
})(window.KOS);

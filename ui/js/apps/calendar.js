/*
 * Calendar — month grid, day agenda, 30-day agenda and repeating events.
 * The lockscreen renderer (Go) and the Home widget read the same storage,
 * so its format is fixed (kv calendar/events):
 *
 * event: { id, title, date: 'YYYY-MM-DD', time: 'HH:MM'|'', end: 'HH:MM'|'', allDay,
 *          repeat: 'none'|'daily'|'weekly'|'monthly'|'yearly', location, notes }
 *
 * Subscriptions (kernel/calfeeds.go) live beside them, written by the kernel:
 *   feeds       [{ id, name, on, host, count, updated, error, added }]
 *   feedEvents  one entry per day in the event format above, plus
 *               { feed: <feed id>, readOnly: true } and repeat 'none'
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // ------------------------------------------------------------ date helpers

  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  // Calendar arithmetic (not ms) so DST changes never skip or repeat a day.
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function shortDate(d) {
    return KOS.time.DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
  }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }

  function byTime(a, b) {
    var ta = a.allDay || !a.time ? '' : a.time, tb = b.allDay || !b.time ? '' : b.time;
    if (ta !== tb) return ta < tb ? -1 : 1;
    var na = (a.title || '').toLowerCase(), nb = (b.title || '').toLowerCase();
    return na < nb ? -1 : na > nb ? 1 : 0;
  }

  // ------------------------------------------------------------ shared helpers (widgets use these)

  var CU = KOS.calendarUtil = {
    // “09:30 – 10:00” or “All day”, and “Every week” (or nothing)
    hours: function (ev) { return timeRange(ev); },
    often: function (ev) { return repeatLabel(ev.repeat); },
    // Your events and your subscriptions' events, from the local cache.
    all: function () {
      var db = KOS.kv('calendar');
      return CU.merge(db.peek('events', []), db.peek('feedEvents', []));
    },
    // own + subscribed, minus subscribed ones you copied (same title, day, time)
    merge: function (own, feed) {
      own = own || [];
      var mine = {}, out = own.slice(0);
      for (var i = 0; i < own.length; i++) mine[own[i].title + '|' + own[i].date + '|' + (own[i].time || '')] = true;
      for (var j = 0; j < (feed || []).length; j++) {
        var f = feed[j];
        if (!mine[f.title + '|' + f.date + '|' + (f.time || '')]) out.push(f);
      }
      return out;
    },
    // The name of the subscription an event comes from ('' for your own).
    feedName: function (ev) {
      if (!ev || !ev.feed) return '';
      var l = KOS.kv('calendar').peek('feeds', []) || [];
      for (var i = 0; i < l.length; i++) if (l[i].id === ev.feed) return l[i].name;
      return '';
    },
    // Does the event happen on that day? Repeats never start before ev.date.
    occursOn: function (ev, d) {
      if (!ev || !ev.date) return false;
      var start = U.parseYmd(ev.date), day = midnight(d);
      if (day < start) return false;
      switch (ev.repeat || 'none') {
        case 'daily': return true;
        case 'weekly': return day.getDay() === start.getDay();
        case 'monthly': return day.getDate() === start.getDate();
        case 'yearly': return day.getDate() === start.getDate() && day.getMonth() === start.getMonth();
        default: return U.ymd(day) === ev.date;
      }
    },
    // Events on that day: all-day first, then by start time.
    eventsOn: function (events, d) {
      var out = [];
      U.each(events || [], function (ev) { if (CU.occursOn(ev, d)) out.push(ev); });
      out.sort(byTime);
      return out;
    },
    // Next n occurrences within 60 days: [{event, date (Date), when}].
    // Timed events that already ended today are skipped.
    upcoming: function (events, n) {
      var out = [], now = KOS.time.now(), today = midnight(now);
      var nowHm = U.pad(now.getHours()) + ':' + U.pad(now.getMinutes());
      for (var i = 0; i < 60 && out.length < n; i++) {
        var d = addDays(today, i), list = CU.eventsOn(events, d);
        for (var j = 0; j < list.length && out.length < n; j++) {
          var ev = list[j];
          if (i === 0 && !ev.allDay && ev.time && (ev.end || ev.time) < nowHm) continue;
          out.push({ event: ev, date: d, when: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : shortDate(d) });
        }
      }
      return out;
    }
  };

  // 'HH:MM' → the user's clock format (12/24 h).
  function fmtTime(hm) {
    var p = (hm || '').split(':');
    return KOS.time.clock(new Date(2000, 0, 1, +p[0] || 0, +p[1] || 0));
  }
  function timeRange(ev) {
    if (ev.allDay || !ev.time) return 'All day';
    return fmtTime(ev.time) + (ev.end ? ' – ' + fmtTime(ev.end) : '');
  }
  CU.timeRange = timeRange;
  function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && U.ymd(U.parseYmd(s)) === s; }

  var REPEATS = [
    { value: 'none', label: 'Once' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }
  ];
  function repeatLabel(r) {
    for (var i = 1; i < REPEATS.length; i++) if (REPEATS[i].value === r) return 'Every ' + ['day', 'week', 'month', 'year'][i - 1];
    return '';
  }

  // ------------------------------------------------------------ app

  KOS.apps.register({
    id: 'calendar', name: 'Calendar', icon: 'calendar', category: 'essentials',
    description: 'Events, agenda and reminders on your lock screen',
    open: function (ctx) {
      var db = ctx.kv;
      var events = db.peek('events', []);
      var feedEvents = db.peek('feedEvents', []) || [];   // read-only, from subscriptions
      function all() { return CU.merge(events, feedEvents); }
      var view = 'month'; // month | agenda
      var now = KOS.time.now();
      var sel = midnight(now);
      // Find opens the day an event is on
      if (ctx.params && ctx.params.date && validDate(ctx.params.date)) sel = U.parseYmd(ctx.params.date);
      var month = new Date(sel.getFullYear(), sel.getMonth(), 1);
      var cells = {};      // 'YYYY-MM-DD' → td of the visible month
      var todayBtn = null; // the month header's Today button (hidden on today)
      var dayBox = null;   // selected day's agenda (month view)
      var dayTitle = null; // its heading: a sibling, so it keeps the section gap

      var p = ui.page({ title: 'Calendar' });
      var main = h('div');
      p.body.appendChild(ui.seg([{ value: 'month', label: 'Month' }, { value: 'agenda', label: 'Agenda' }], view, function (v) {
        view = v; render(); KOS.screen.changed(1);
      }));
      p.body.appendChild(h('div', { cls: 'sp' }));
      p.body.appendChild(main);

      function save() { db.put('events', events); }
      function today() { return midnight(KOS.time.now()); }
      function weekStart() { return (+KOS.settings.get('weekStart', 1) || 0) % 7; }

      function render() {
        ui.clear(main);
        cells = {}; dayBox = null; dayTitle = null; todayBtn = null;
        if (view === 'agenda') renderAgenda(); else renderMonth();
        KOS.bin.foot('calendar', main);
        p.refreshPager();
      }

      // ---------------------------------------------------------- month view

      function shiftMonth(n) {
        month = new Date(month.getFullYear(), month.getMonth() + n, 1);
        // keep the selected day inside the visible month
        var t = today();
        sel = t.getFullYear() === month.getFullYear() && t.getMonth() === month.getMonth() ? t : month;
        render();
        KOS.screen.changed(1);
      }

      // any day of any year in a few taps, not a month at a time
      function goTo() {
        ui.pickDate('Go to a date', { value: U.ymd(sel) }, function (v) {
          sel = U.parseYmd(v); month = new Date(sel.getFullYear(), sel.getMonth(), 1); render(); KOS.screen.changed(1);
        });
      }

      function renderMonth() {
        p.setActions([
          { icon: 'back', label: 'Previous month', onclick: function () { shiftMonth(-1); } },
          { icon: 'forward', label: 'Next month', onclick: function () { shiftMonth(1); } },
          { icon: 'rss', label: 'Subscribed calendars', onclick: feedsPage },
          { icon: 'plus', label: 'New event', onclick: function () { editEvent(null, sel); } }
        ]);
        // the subtitle counts what the visible month holds, subscriptions too
        var n = 0, dim = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(), list = all();
        for (var i = 1; i <= dim; i++) n += CU.eventsOn(list, new Date(month.getFullYear(), month.getMonth(), i)).length;
        p.setTitle('Calendar', n === 0 ? 'No events' : n + (n === 1 ? ' event' : ' events'));

        // Header: month name and a Today shortcut (shown when today isn't picked)
        var t = today();
        todayBtn = h('button', { cls: 'btn small', text: 'Today', onclick: function () {
          sel = t; month = new Date(t.getFullYear(), t.getMonth(), 1); render(); KOS.screen.changed(1);
        } });
        main.appendChild(h('div', { style: 'display:table;width:100%;margin-bottom:0.5rem' }, [
          h('div', { style: 'display:table-cell;vertical-align:middle' },
            h('h2', { cls: 'cal-month mid mid-b', text: KOS.time.MONTHS[month.getMonth()] + ' ' + month.getFullYear(), role: 'button', 'aria-label': 'Go to a date', onclick: goTo })),
          h('div', { style: 'display:table-cell;vertical-align:middle;text-align:right;width:6rem' }, todayBtn)
        ]));
        showTodayBtn();

        main.appendChild(buildGrid());
        dayTitle = h('div', { cls: 'caps section-title' });
        main.appendChild(dayTitle);
        dayBox = h('div');
        main.appendChild(dayBox);
        renderDay();
      }

      function buildGrid() {
        var ws = weekStart(), y = month.getFullYear(), m = month.getMonth();
        var lead = (month.getDay() - ws + 7) % 7;
        var dim = new Date(y, m + 1, 0).getDate();
        var weeks = Math.ceil((lead + dim) / 7);
        var tYmd = U.ymd(today()), sYmd = U.ymd(sel);

        var table = h('table', { cls: 'cal' });
        var hr = h('tr');
        for (var i = 0; i < 7; i++) hr.appendChild(h('th', null, ui.mid(KOS.time.DAYS[(ws + i) % 7].slice(0, 3), true)));
        table.appendChild(h('thead', null, hr));
        var tb = h('tbody');
        for (var w = 0; w < weeks; w++) {
          var tr = h('tr');
          for (var c = 0; c < 7; c++) tr.appendChild(dayCell(new Date(y, m, 1 - lead + w * 7 + c), tYmd, sYmd));
          tb.appendChild(tr);
        }
        table.appendChild(tb);

        // Horizontal swipe on the grid flips months.
        var sx = null, sy = null;
        table.addEventListener('touchstart', function (e) {
          if (e.touches.length !== 1) return;
          sx = e.touches[0].clientX; sy = e.touches[0].clientY;
        }, false);
        table.addEventListener('touchend', function (e) {
          if (sx === null || !e.changedTouches.length) return;
          var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
          sx = null;
          if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1);
        }, false);
        return table;
      }

      function dayCell(d, tYmd, sYmd) {
        var key = U.ymd(d), cls = [];
        if (d.getMonth() !== month.getMonth()) cls.push('other');
        if (key === tYmd) cls.push('today');
        if (key === sYmd) cls.push('sel');
        var td = h('td', { cls: cls.join(' ') }, h('span', { cls: 'd' }, ui.mid(String(d.getDate()), true)));
        var n = Math.min(3, CU.eventsOn(all(), d).length);
        if (n) {
          var dots = h('span', { cls: 'dots' });
          for (var i = 0; i < n; i++) dots.appendChild(h('i'));
          td.appendChild(dots);
        }
        cells[key] = td;
        ui.tap(td, function () { pick(d); });
        return td;
      }

      function showTodayBtn() {
        if (todayBtn) U.toggleClass(todayBtn, 'hidden', U.ymd(sel) === U.ymd(today()));
      }

      // Selecting a day only touches two cells, the Today button and the agenda below.
      function pick(d) {
        if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) {
          sel = d; month = new Date(d.getFullYear(), d.getMonth(), 1);
          render(); KOS.screen.changed(1);
          return;
        }
        var old = cells[U.ymd(sel)];
        if (old) U.removeClass(old, 'sel');
        sel = d;
        U.addClass(cells[U.ymd(d)], 'sel');
        showTodayBtn();
        renderDay();
        p.refreshPager();
      }

      function renderDay() {
        if (!dayBox) return;
        ui.clear(dayBox);
        var list = CU.eventsOn(all(), sel);
        var t = today(), diff = Math.round((sel - t) / 86400000);
        var label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : '';
        dayTitle.textContent = (label ? label + '  ·  ' : '') + KOS.time.dateLong(sel);
        if (!list.length) {
          dayBox.appendChild(h('div', { style: 'display:table;width:100%' }, [
            h('div', { cls: 'muted', style: 'display:table-cell;vertical-align:middle' }, ui.mid('No events')),
            h('div', { style: 'display:table-cell;vertical-align:middle;text-align:right' },
              h('button', { cls: 'btn small', html: KOS.icon('plus') + 'Add event', onclick: function () { editEvent(null, sel); } }))
          ]));
          return;
        }
        var ul = h('div', { cls: 'list' });
        U.each(list, function (ev) { ul.appendChild(eventRow(ev)); });
        dayBox.appendChild(ul);
      }

      function eventRow(ev, on) {
        var sub = [timeRange(ev)];
        if (ev.location) sub.push(ev.location);
        if (ev.repeat && ev.repeat !== 'none') sub.push(repeatLabel(ev.repeat));
        if (ev.readOnly) sub.push(CU.feedName(ev) || 'Subscribed');
        return ui.row({
          icon: ev.allDay || !ev.time ? 'sun' : 'clock', title: ev.title || 'Untitled', sub: sub.join('  ·  '),
          chevron: true, onclick: function () { viewEvent(ev, on || sel); } // on: its day in the agenda (sel is the month's)
        });
      }

      // ---------------------------------------------------------- an event, to read
      // day: the one it was tapped on (a repeating event has many). Yours has
      // the pencil and the bin; a subscribed one can be copied.

      function inDays(d) {
        var n = Math.round((midnight(d) - today()) / 86400000);
        return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? 'In ' + n + ' days' : -n + ' days ago';
      }
      function viewEvent(ev, day) {
        var vp = ui.page({ title: 'Event', subtitle: CU.feedName(ev), name: true, actions: ev.readOnly ? [] : [
          { icon: 'trash', label: 'Delete', onclick: function () { remove(ev, function () { ctx.back(); }); } },
          { icon: 'edit', label: 'Edit', onclick: function () { editEvent(ev, null, function (now2) { ev = now2; day = U.parseYmd(ev.date); draw(); }); } }
        ] });
        function draw() {
          ui.clear(vp.body);
          var d = midnight(day || U.parseYmd(ev.date));
          vp.body.appendChild(h('h2', { cls: 'cal-vtitle', text: ev.title || 'Untitled' }));
          var box = h('div', { cls: 'list boxed' });
          box.appendChild(ui.row({ icon: ev.allDay || !ev.time ? 'sun' : 'clock', title: KOS.time.dateLong(d), sub: timeRange(ev) + '  ·  ' + inDays(d) }));
          if (ev.repeat && ev.repeat !== 'none') box.appendChild(ui.row({ icon: 'repeat', title: repeatLabel(ev.repeat), sub: 'Since ' + shortDate(U.parseYmd(ev.date)) }));
          if (ev.location) box.appendChild(ui.row({ icon: 'place', title: ev.location, titleWrap: true, sub: 'Place' }));
          if (ev.readOnly) box.appendChild(ui.row({ icon: 'rss', title: CU.feedName(ev) || 'Subscribed calendar', sub: 'Subscribed calendar  ·  read-only' }));
          vp.body.appendChild(box);
          if (ev.notes) {
            vp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Notes' }));
            vp.body.appendChild(ui.words(h('p', { cls: 'cal-notes', text: ev.notes }), { page: vp, from: ev.title || '' }));
          }
          if (ev.readOnly) copyButton();
          vp.refreshPager();
        }
        function copyButton() {
          vp.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1rem', html: KOS.icon('copy') + 'Copy to my calendar', onclick: function () {
            var c = { id: U.uid(), title: ev.title, date: ev.date, time: ev.time || '', end: ev.end || '', allDay: !!ev.allDay,
              repeat: 'none', location: ev.location || '', notes: ev.notes || '' };
            events.push(c);
            save();
            ctx.back();
            render();
            editEvent(c);
            ui.toast('Copied: change it as you like');
          } }));
        }
        draw();
        ctx.show(vp);
        return vp;
      }
      // asked first; then() once it is gone
      function remove(ev, then) {
        var msg = (ev.repeat && ev.repeat !== 'none' ? 'This removes every occurrence of “' + ev.title + '”.' : '“' + ev.title + '”.') + ' You can put it back from Recently deleted for 30 days.';
        ui.confirm('Delete event?', msg, 'Delete', function () {
          var kept = events.filter(function (x) { return x.id === ev.id; })[0];
          if (kept) KOS.bin.put('calendar', kept, kept.title);
          events = events.filter(function (x) { return x.id !== ev.id; });
          save();
          then();
          render();
        }, true);
      }

      // ---------------------------------------------------------- subscriptions

      function feedsPage() {
        var fp = ui.page({ title: 'Subscribed calendars', short: 'Calendars' });
        var busy = false;

        function ago(ms) {
          if (!ms) return 'not fetched yet';
          var d = new Date(ms + KOS.time.offsetMs), n = KOS.time.now();   // in KindleOS's time zone
          if (U.ymd(d) === U.ymd(n)) return 'updated ' + KOS.time.clock(d);
          return 'updated ' + shortDate(d);
        }
        function paint() {
          var feeds = db.peek('feeds', []) || [];
          ui.clear(fp.body);
          fp.setActions([
            feeds.length && { icon: 'refresh', label: 'Refresh all', onclick: refreshAll },
            { icon: 'plus', label: 'Add calendar', onclick: addFeed }
          ]);
          if (!feeds.length) {
            fp.body.appendChild(ui.empty('rss', 'No subscriptions',
              'Add a calendar’s iCal address (from Google, iCloud or Outlook) to see its events here, on Today and on your lock screen.',
              { icon: 'plus', label: 'Add calendar', onclick: addFeed }));
          } else {
            var l = h('div', { cls: 'list' });
            U.each(feeds, function (f) {
              // after an error the last good copy stays: say how old it is
              var sub = (f.error ? f.error : f.on ? f.count + ' upcoming' : 'Hidden') + '  ·  ' + ago(f.updated);
              l.appendChild(ui.row({ icon: f.error ? 'info' : 'rss', title: f.name, sub: sub, wrap: !!f.error,
                end: ui.switchEl(!!f.on, function (on) { update(f, { on: on }); }), endCls: 'narrow',
                onclick: function () { feedMenu(f); } }));
            });
            fp.body.appendChild(l);
          }
          fp.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem',
            text: 'Subscriptions are read-only and refresh every 3 hours while on Wi‑Fi. Their addresses stay private: on this Kindle only, never in a backup. A long address is easier to send from your phone with Receive.' }));
          fp.refreshPager();
        }
        function update(f, change) {
          KOS.api('POST', '/api/calendar/feeds/' + f.id, change, function (err) {
            if (err) ui.toast(err.message);
          });
        }
        function feedMenu(f) {
          ui.menu(f.name, [
            { icon: 'edit', label: 'Rename', onclick: function () {
              ui.prompt('Rename calendar', { value: f.name }, function (v) { if (trim(v)) update(f, { name: trim(v) }); });
            } },
            { icon: 'trash', label: 'Unsubscribe', danger: true, onclick: function () {
              ui.confirm('Unsubscribe?', '“' + f.name + '” and its events leave this Kindle. Your own events stay.', 'Unsubscribe', function () {
                KOS.api('DELETE', '/api/calendar/feeds/' + f.id, null, function (err) { if (err) ui.toast(err.message); });
              }, true);
            } }
          ]);
        }
        function refreshAll() {
          if (busy) return;
          busy = true;
          ui.toast('Refreshing…');
          KOS.post('/api/calendar/feeds/refresh', {}, function (err, l) {
            busy = false;
            if (err) return ui.toast(err.message);
            var bad = 0;
            U.each(l || [], function (f) { if (f.error) bad++; });
            ui.toast(bad ? (bad === 1 ? 'One calendar couldn’t refresh' : bad + ' calendars couldn’t refresh') : 'Up to date');
          });
        }
        function addFeed() {
          ui.prompt('Add calendar', {
            placeholder: 'https:// or webcal://', ok: 'Add', type: 'url',
            message: 'Paste the calendar’s iCal address. Google: “Secret address in iCal format”. iCloud, Outlook: the public link.'
          }, function (v) {
            if (!trim(v)) return;
            ui.toast('Checking the calendar…');
            KOS.post('/api/calendar/feeds', { url: trim(v) }, function (err, f) {
              if (err) return !ctx.front(fp) ? ui.toast('Couldn’t add the calendar') : ui.alert('Couldn’t add the calendar', err.message);
              ui.toast('Added “' + f.name + '”: ' + f.count + ' upcoming');
            });
          });
        }

        function onKv(d) { if (d.app === 'calendar' && d.key === 'feeds') paint(); }
        KOS.events.on('kvChanged', onKv);
        fp.onClose = function () { KOS.events.off('kvChanged', onKv); };
        paint();
        ctx.show(fp);
        // the latest state, in case the cache is old
        db.get('feeds', function () { paint(); }, []);
      }

      // ---------------------------------------------------------- agenda view

      function renderAgenda() {
        p.setActions([
          { icon: 'rss', label: 'Subscribed calendars', onclick: feedsPage },
          { icon: 'plus', label: 'New event', onclick: function () { editEvent(null, today()); } }
        ]);
        p.setTitle('Calendar', 'Next 30 days');
        var t = today(), any = false;
        for (var i = 0; i < 30; i++) {
          var d = addDays(t, i), list = CU.eventsOn(all(), d);
          if (!list.length) continue;
          any = true;
          var label = i === 0 ? 'Today  ·  ' : i === 1 ? 'Tomorrow  ·  ' : '';
          main.appendChild(h('div', { cls: 'caps section-title', text: label + KOS.time.dateLong(d) }));
          var ul = h('div', { cls: 'list' });
          for (var j = 0; j < list.length; j++) ul.appendChild(eventRow(list[j], d));
          main.appendChild(ul);
        }
        if (!any) {
          main.appendChild(ui.empty('calendar', 'Nothing planned', 'Events for the next 30 days show up here and on your lock screen.',
            { icon: 'plus', label: 'Add event', onclick: function () { editEvent(null, today()); } }));
        }
      }

      // ---------------------------------------------------------- editor

      // then(event): once it is saved (its page shows it anew)
      function editEvent(ev, day, then) {
        var isNew = !ev;
        if (isNew) {
          var nextHour = Math.min(22, KOS.time.now().getHours() + 1);
          ev = { id: U.uid(), title: '', date: U.ymd(day || sel), time: U.pad(nextHour) + ':00', end: U.pad(nextHour + 1) + ':00',
            allDay: false, repeat: 'none', location: '', notes: '' };
        } else {
          ev = U.clone(ev);
        }

        var ep = ui.page({ title: isNew ? 'New event' : 'Edit event' });

        var title = ui.input(ev.title, 'What\u2019s happening?');
        var date = ui.pickField({ kind: 'date', label: 'Date', value: ev.date });
        var start = ui.pickField({ kind: 'time', label: 'Starts', value: ev.time }, function (v) {
          // the end moves with the start: a meeting keeps its length
          if (end.get() && was) end.set(shift(end.get(), mins(v) - mins(was)));
          was = v;
        });
        var end = ui.pickField({ kind: 'time', label: 'Ends', value: ev.end, none: 'No end', from: function () { return shift(start.get(), 60); } });
        var was = ev.time;
        function mins(hm) { return +hm.slice(0, 2) * 60 + +hm.slice(3); }
        // to the end of the day at most: an event is on one day
        function shift(hm, by) { if (!hm) return ''; var t = Math.max(0, Math.min(1439, mins(hm) + by)); return U.pad(Math.floor(t / 60)) + ':' + U.pad(t % 60); }
        var location = ui.input(ev.location, 'Where? (optional)');
        var notes = h('textarea', { cls: 'input', rows: 4, placeholder: 'Notes' });
        notes.value = ev.notes || '';

        ep.body.appendChild(ui.field('Title', title));
        ep.body.appendChild(ui.field('Date', date));

        var times = h('div', { cls: 'cols' + (ev.allDay ? ' hidden' : '') }, [
          h('div', null, ui.field('Starts', start)), h('div', null, ui.field('Ends', end))
        ]);
        var allDay = h('div', { cls: 'list boxed', style: 'margin-bottom:1rem' }, ui.row({
          icon: 'sun', title: 'All day', end: ui.switchEl(!!ev.allDay, function (on) {
            ev.allDay = on;
            U.toggleClass(times, 'hidden', on);
          })
        }));
        ep.body.appendChild(allDay);
        ep.body.appendChild(times);

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Repeat' }));
        ep.body.appendChild(ui.seg(REPEATS, ev.repeat || 'none', function (v) { ev.repeat = v; }));
        ep.body.appendChild(h('div', { cls: 'sp' }));
        ep.body.appendChild(ui.field('Location', location));
        ep.body.appendChild(ui.field('Notes', notes));

        ep.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1rem', text: isNew ? 'Add event' : 'Save', onclick: function () {
          ev.title = trim(title.value);
          ev.date = date.get();
          ev.location = trim(location.value);
          ev.notes = notes.value;
          if (!ev.title) return ui.need(title, 'Give the event a title');
          if (ev.allDay) { ev.time = ''; ev.end = ''; }
          else {
            var s = start.get(), e = end.get();
            if (!s) return ui.toast('Pick a start time, or turn on All day');
            if (e && e < s) return ui.toast('The event ends before it starts');
            ev.time = s; ev.end = e;
          }
          if (isNew) events.push(ev);
          else for (var i = 0; i < events.length; i++) if (events[i].id === ev.id) events[i] = ev;
          save();
          // Show the day the event is on.
          sel = U.parseYmd(ev.date);
          month = new Date(sel.getFullYear(), sel.getMonth(), 1);
          ctx.back();
          render();
          if (then) then(ev);
        } }));
        ctx.show(ep.form());
        if (isNew) setTimeout(function () { try { title.focus(); } catch (e) {} }, 100);
      }

      // subscriptions change under us: redraw when the kernel rebuilds them
      function onKv(d) {
        if (d.app !== 'calendar' || d.key !== 'feedEvents') return;
        feedEvents = db.peek('feedEvents', []) || [];
        render();
      }
      KOS.events.on('kvChanged', onKv);

      render();
      // back from Recently deleted: an event put back shows (all() reads storage)
      p.onShow = function () { if (KOS.bin.merge(events, db.peek('events', [])) || KOS.bin.stale('calendar', main)) render(); };
      // { event: its id, date } opens that event over its day; with only: true
      // (Today, Find) the event alone, so Back returns to where it came from
      var want = ctx.params && ctx.params.event && all().filter(function (x) { return x.id === ctx.params.event && (!x.readOnly && !x.feed || x.date === ctx.params.date); })[0];
      if (!(want && ctx.params.only)) ctx.show(p);
      var first = want ? viewEvent(want, sel) : p;
      if (!want && ctx.params && ctx.params.event) ui.toast('That event was deleted');
      // midnight: today's box moves on, and with it the day shown when that was today
      var was = U.ymd(today());
      function onDay(day) {
        if (U.ymd(sel) === was) { sel = today(); month = new Date(sel.getFullYear(), sel.getMonth(), 1); }
        was = day;
        render();
      }
      KOS.events.on('day', onDay);
      (want && ctx.params.only ? first : p).onClose = function () { KOS.events.off('kvChanged', onKv); KOS.events.off('day', onDay); };
      // Refresh from the kernel in case another device or app changed it.
      db.get('events', function (err, v) {
        if (v && JSON.stringify(v) !== JSON.stringify(events)) { events = v; render(); }
      }, []);
      db.get('feedEvents', function (err, v) {
        v = v || [];
        if (JSON.stringify(v) !== JSON.stringify(feedEvents)) { feedEvents = v; render(); }
      }, []);
    }
  });
})(window.KOS);

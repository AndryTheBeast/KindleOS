/* Notifications (kernel/notify.go, notify.js, Settings › Notifications):
 * the dot by the bar's clock, quick settings' button, the page (New and
 * Earlier, a row opening its app and Back returning to the list, ⋯ → Open and
 * Dismiss, Clear all, All caught up), events "in N min" with their alert,
 * a finished timer opening the Clock, the alert card on the lock screen
 * (its pixels), each source's switch, the lead time, the lock-screen
 * switches, quiet hours (no event alert while they last, the page and
 * Settings say so, a time checked), and Find opening the settings page.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Notifications', name, function (t) { A.adult(t); start(t); return fn(t); }, o); };

  // notification rows are made from data: one of each is enough
  ST.alike('__notify', /^(an item in (New|Earlier)|Time’s up|Backup not copied|Claude.*)$/, 'a notification');
  ST.alike('__notify', /^(a button on an item \(Options\) in (New|Earlier)|Options)$/, 'a notification’s ⋯');
  ST.alike('quick', /^# notifications?(, # new)?$/, 'the Notifications button');

  // nothing listed, nothing read or dismissed (every source on: A.adult)
  function start(t) {
    return t.api('PUT', '/api/kv/todo/items', [])
      .api('PUT', '/api/kv/calendar/events', [])
      .api('PUT', '/api/kv/clock/timer', { state: 'idle', total: 0, end: 0, remain: 0 })
      .api('PUT', '/api/kv/notify/read', {})
      .api('PUT', '/api/kv/notify/dismissed', {})
      .api('PUT', '/api/kv/notify/log', [])
      .until(function () { KOS.notify.fetch(); return KOS.notify.items().length === 0; }, 'the list is empty');
  }
  function hhmm(d) { return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); }
  function rowTitles() {
    var out = [], r = ST.layer().querySelectorAll('.list .row .r-title');
    for (var i = 0; i < r.length; i++) out.push(ST.norm(r[i].textContent));
    return out;
  }
  function rowEl(title) {
    var r = ST.layer().querySelectorAll('.list .row');
    for (var i = 0; i < r.length; i++) if (ST.norm(r[i].querySelector('.r-title').textContent) === title) return r[i];
    return null;
  }
  function pickLabel(l) { return ST.layer().querySelector('[aria-label="' + l + '"]'); }
  function subOf(title) { var r = rowEl(title); return r && r.querySelector('.r-sub') ? ST.norm(r.querySelector('.r-sub').textContent) : ''; }
  function sections() {
    var out = [], s = ST.layer().querySelectorAll('.section-title');
    for (var i = 0; i < s.length; i++) out.push(ST.norm(s[i].textContent));
    return out;
  }
  function tasks(t) {
    return A.put(t, 'todo', 'items', [
      { id: 'nt-a', text: 'ST task due today', done: false, due: A.ymd(0), priority: 0, list: 'Personal' },
      { id: 'nt-b', text: 'ST task overdue', done: false, due: A.ymd(-3), priority: 0, list: 'Personal' },
      { id: 'nt-c', text: 'ST task tomorrow', done: false, due: A.ymd(1), priority: 0, list: 'Personal' },
      { id: 'nt-d', text: 'ST task done', done: true, due: A.ymd(-1), priority: 0, list: 'Personal' }
    ]);
  }
  function openQuick(t) {
    return t.tap(A.stat).until(function () { return !!document.querySelector('.sheet .qs-grid'); }, 'quick settings open');
  }

  T('Nothing due: no dot, no button in quick settings, All caught up', function (t) {
    A.is(t, 'no dot by the clock', function () { return !KOS.shell.dotShown() || 'the dot shows'; });
    openQuick(t)
      .ok(function () { return !document.querySelector('.sheet .qs-nb'); }, 'quick settings has no Notifications button')
      .back()
      .launch('settings', { section: 'notify' })
      .see('Nothing right now')
      .tap('See notifications')
      .until(function () { return KOS.shell.current === '__notify'; }, 'the page opens')
      .see('All caught up')
      .see('Due tasks, events starting soon, timers and finished work show here.')
      .ok(function () { return !ST.find('Clear all'); }, 'no Clear all with nothing to clear')
      .tap('Back')
      .until(function () { return KOS.shell.current !== '__notify'; }, 'Back leaves it');
  });

  T('Due tasks: the dot, the button, New, a row opens To-Do and Back returns', function (t) {
    tasks(t);
    A.is(t, 'the dot shows', function () { return KOS.shell.dotShown() || 'no dot'; });
    // a circle centred on the bar's row (on the Kindle it once drew as a tall oval)
    A.is(t, 'the dot is round and centred', function () {
      var i = document.querySelector('#silk .sk-dot i'), c = document.querySelector('#silk .sk-clock');
      if (!i || !c) return 'no dot or clock';
      var a = i.getBoundingClientRect(), k = c.getBoundingClientRect();
      if (Math.abs(a.width - a.height) > 0.5) return 'not round: ' + a.width + ' × ' + a.height;
      // (the clock's box is moved so that its digits stand on the line's middle: without that)
      var off = (a.top + a.bottom) / 2 - (k.top + k.bottom) / 2 + (parseFloat(c.style.top) || 0);
      return Math.abs(off) <= 1 || 'off the clock\'s middle by ' + off;
    });
    A.is(t, 'the dot keeps every favourite', function () { return document.querySelectorAll('#silk .sk-favs .sk-btn').length === 4 || document.querySelectorAll('#silk .sk-favs .sk-btn').length; });
    t.api('GET', '/api/notify', null, function (d) {
      if (!d || d.unread !== 2) return 'unread ' + (d && d.unread);
      var ids = d.items.map(function (i) { return i.id; }).join(',');
      return ids === 'task:nt-a:' + A.ymd(0) + ',task:nt-b:' + A.ymd(-3) ? true : ids;
    });
    openQuick(t)
      .until(function () { var b = document.querySelector('.sheet .qs-nb .btn'); return b && b.getAttribute('aria-label') === '2 notifications, 2 new' && /primary/.test(b.className); }, 'the button says 2, filled while unread')
      .tap('2 notifications, 2 new')
      .until(function () { return KOS.shell.current === '__notify'; }, 'the page opens');
    A.is(t, 'two tasks under New', function () { return A.same(sections(), ['New']) && A.same(rowTitles(), ['ST task due today', 'ST task overdue']) || [sections(), rowTitles()]; });
    t.ok(function () { return subOf('ST task due today') === 'Due today' && subOf('ST task overdue') === 'Overdue · 3 days'; }, 'the lines say when');
    A.is(t, 'opening the page read them: no dot', function () { return !KOS.shell.dotShown() || 'the dot still shows'; });
    t.api('GET', '/api/notify', null, function (d) { return d.unread === 0 || 'unread ' + d.unread; });
    A.tapEl(t, 'the overdue task', function () { return rowEl('ST task overdue'); })
      .until(function () { return KOS.shell.current === 'todo'; }, 'To-Do opens')
      .back()
      .until(function () { return KOS.shell.current === '__notify'; }, 'Back returns to the list');
    // a new due task is New again, the read ones Earlier
    A.put(t, 'todo', 'items', function () {
      var l = KOS.kv('todo').peek('items', []).slice();
      l.push({ id: 'nt-e', text: 'ST task new', done: false, due: A.ymd(0), priority: 0, list: 'Personal' });
      return l;
    });
    A.is(t, 'the dot is back', function () { return KOS.shell.dotShown() || 'no dot'; });
    t.home();
    openQuick(t).tap('3 notifications, 1 new');
    A.is(t, 'New and Earlier', function () { return A.same(sections(), ['New', 'Earlier']) || sections(); });
  });

  T('⋯ → Dismiss and Open, then Clear all', function (t) {
    tasks(t);
    A.is(t, 'listed', function () { return KOS.notify.items().length === 2 || KOS.notify.items().length; });
    t.do('open the page', function () { KOS.shell.openNotify(); });
    A.tapEl(t, '⋯ on the task due today', function () { return rowEl('ST task due today').querySelector('.btn-ic'); });
    A.is(t, 'the menu says Open and Dismiss', function () { return A.same(A.menuItems(), ['Open', 'Dismiss']) || A.menuItems(); });
    t.tap('Dismiss');
    A.is(t, 'it went', function () { return A.same(rowTitles(), ['ST task overdue']) || rowTitles(); });
    t.kv('notify', 'dismissed', function (v) { return !!(v && v['task:nt-a:' + A.ymd(0)]); });
    A.tapEl(t, '⋯ on the overdue task', function () { return rowEl('ST task overdue').querySelector('.btn-ic'); });
    t.tap('Open')
      .until(function () { return KOS.shell.current === 'todo'; }, 'Open opens To-Do')
      .back()
      .until(function () { return KOS.shell.current === '__notify'; }, 'back on the list')
      .tap('Clear all')
      .see('Clear all notifications?')
      .tap('Cancel')
      .ok(function () { return !ST.find('All caught up'); }, 'Cancel clears nothing')
      .tap('Clear all')
      .see('Clear all notifications?')
      .tap('Clear all')
      .see('All caught up');
    t.api('GET', '/api/notify', null, function (d) { return d.items.length === 0 || d.items.length + ' still in the list'; });
    // due again on another day: it comes back
    A.put(t, 'todo', 'items', [{ id: 'nt-b', text: 'ST task overdue', done: false, due: A.ymd(-4), priority: 0, list: 'Personal' }]);
    A.is(t, 'a new due date is a new notification', function () { return A.same(rowTitles(), ['ST task overdue']) || rowTitles(); });
  });

  T('An event soon says how soon, alerts, and draws on the lock screen', function (t) {
    // HH:MM drops the seconds: it starts in 6 to 7 minutes
    var at = new Date(KOS.time.now().getTime() + 7 * 60000);
    var day = U.ymd(at), time = hhmm(at);
    A.put(t, 'calendar', 'events', [{ id: 'nt-ev', title: 'ST event soon', date: day, time: time, end: '', allDay: false, repeat: 'none' },
      { id: 'nt-ev2', title: 'ST event later', date: day, time: hhmm(new Date(at.getTime() + 3 * 3600000)), end: '', allDay: false, repeat: 'none' }]);
    t.api('GET', '/api/notify', null, function (d) {
      var e = d.items[0];
      if (!e || e.title !== 'ST event soon') return JSON.stringify(d.items);
      return (e.alert && e.kind === 'event' && d.items.length === 1) || JSON.stringify(e);
    });
    t.do('open the page', function () { KOS.shell.openNotify(); });
    A.is(t, '“in 6 min” or “in 7 min”', function () { return /^\d\d:\d\d · in [67] min$/.test(subOf('ST event soon')) || subOf('ST event soon'); });
    t.tap('Notification settings')
      .until(function () { return KOS.shell.current === 'settings'; }, 'the gear opens Settings')
      .see('Notify me about')
      .back()
      .until(function () { return KOS.shell.current === '__notify'; }, 'Back returns to the list');
    A.tapEl(t, 'the event', function () { return rowEl('ST event soon'); })
      .until(function () { return KOS.shell.current === 'calendar'; }, 'Calendar opens');
    // the lock screen's bottom card is the alert: filled black at its left end (Tab style)
    t.step('the lock screen shows the alert card', function (done) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        // one pixel is wanted: a canvas of 8×8 with the picture moved under
        // it, not one the picture's size (20 MB of backing on the Kindle)
        c.width = c.height = 8;
        var g = c.getContext('2d');
        g.drawImage(img, -(64 + 30) + 4, -(img.height - 200 + 48) + 4);
        var p = KOS.ui.imageData(g, 4, 4, 1, 1).data;
        c.width = c.height = 0; // its 1.8× backing goes now (the Kindle's memory)
        done(p[0] < 60 ? null : 'no filled card where the alert goes (gray ' + p[0] + ')');
      };
      img.onerror = function () { done('the preview didn’t load'); };
      ST.keep(img).src = KOS.url('/api/lockscreen/preview.png?w=1072&t=' + Date.now());
    });
    A.set(t, 'notify.lead', 5);
    t.api('GET', '/api/notify', null, function (d) { return (d.items[0] && !d.items[0].alert) || 'with 5 minutes, no alert yet'; });
    A.set(t, 'notify.lead', 15);
  });

  T('A finished timer: Time’s up, opening the Clock says so and clears it', function (t) {
    var end = Date.now() - 60000;
    A.put(t, 'clock', 'timer', { state: 'run', total: 300000, end: end, remain: 0 });
    t.api('GET', '/api/notify', null, function (d) { return (d.items.length === 1 && d.items[0].kind === 'timer' && d.items[0].alert) || JSON.stringify(d.items); });
    t.do('open the page', function () { KOS.shell.openNotify(); });
    A.is(t, 'the timer row', function () { return /^5 min timer · Ended at /.test(subOf('Time’s up')) || subOf('Time’s up'); });
    A.tapEl(t, 'the timer', function () { return rowEl('Time’s up'); })
      .until(function () { return KOS.shell.current === 'clock'; }, 'Clock opens')
      .toast('Your timer finished while Clock was closed')
      .kv('clock', 'timer', function (v) { return v && v.state === 'idle'; });
    A.is(t, 'gone once seen', function () { KOS.notify.fetch(); return KOS.notify.items().length === 0 || KOS.notify.items().length; }, 8000);
  });

  T('Settings › Notifications: each source, the lead time, the lock screen', function (t) {
    tasks(t);
    t.launch('settings')
      .tap('Notifications')
      .see('2 notifications, 2 new')
      .tap('switch Tasks')
      .setting('notify.tasks', function (v) { return v === false; });
    A.is(t, 'tasks left the list', function () { return /^Nothing right now$/.test(ST.norm((ST.layer().querySelector('.r-sub') || {}).textContent || '')) || ST.layer().querySelector('.r-sub').textContent; });
    U.each(['Events', 'Timers', 'Backups', 'Claude'], function (n) {
      t.tap('switch ' + n).setting('notify.' + n.toLowerCase(), function (v) { return v === false; });
    });
    t.tap('switch Files from your computer').setting('notify.folder', function (v) { return v === false; });
    t.tap('30 min').setting('notify.lead', function (v) { return v === 30; })
      .tap('5 min').setting('notify.lead', function (v) { return v === 5; })
      .tap('10 min').setting('notify.lead', function (v) { return v === 10; })
      .tap('15 min').setting('notify.lead', function (v) { return v === 15; })
      .tap('switch Show alerts').setting('notify.lock', function (v) { return v === false; })
      .tap('switch Wake for alerts').setting('notify.wake', function (v) { return v === false; })
      .back()
      .until(function () { var r = rowEl('Notifications'); return r && /Off/.test(r.textContent); }, 'Settings says Off');
  });

  T('Quiet hours: an event gives no alert while they last; the page, Settings and Find say so', function (t) {
    var now = KOS.time.now(), at = new Date(now.getTime() + 7 * 60000);
    var from = hhmm(new Date(now.getTime() - 3600000)), to = hhmm(new Date(now.getTime() + 3600000));
    A.put(t, 'calendar', 'events', [{ id: 'nt-q', title: 'ST event in the quiet', date: U.ymd(at), time: hhmm(at), end: '', allDay: false, repeat: 'none' }]);
    t.api('GET', '/api/notify', null, function (d) { return (d.items[0] && d.items[0].alert && d.quiet === '') || JSON.stringify(d); })
      .launch('settings')
      .tap('Notifications')
      .ok(function () { return !ST.pickField('From'); }, 'no times while quiet hours are off')
      .tap('switch Quiet hours')
      .setting('notify.quiet', function (v) { return v === true; })
      .see('Alarms and the Clock’s timer still ring: you set those yourself.')
      .setting('notify.quietFrom', function (v) { return v === undefined || v === '22:00' || JSON.stringify(v); })
      .setTime('From', from)
      .setting('notify.quietFrom', function (v) { return v === from || JSON.stringify(v); })
      .setTime('To', to)
      .setting('notify.quietTo', function (v) { return v === to || JSON.stringify(v); })
      .api('GET', '/api/notify', null, function (d) { return (d.quiet === to && d.items[0] && d.items[0].title === 'ST event in the quiet' && !d.items[0].alert) || JSON.stringify(d); })
      .until(function () { var r = rowEl('See notifications'); return !!r && /quiet until /.test(ST.norm(r.textContent)) || (r && r.textContent); }, 'See notifications says until when')
      .back()
      .until(function () { var r = rowEl('Notifications'); return !!r && ST.norm(r.textContent).indexOf('Quiet ' + from + '–' + to) > -1 || (r && r.textContent); }, 'Settings says Quiet and the times');
    t.do('open the page', function () { KOS.shell.openNotify(); });
    t.until(function () { return rowTitles()[0] === 'Quiet hours until ' + to || rowTitles().join(' | '); }, 'the page says Quiet hours, first')
      .ok(function () { return / quiet/.test(' ' + rowEl('Quiet hours until ' + to).className); }, 'a quiet row')
      .tap('Quiet hours until ' + to)
      .until(function () { return KOS.shell.current === 'settings'; }, 'it opens Settings › Notifications')
      .see('Quiet hours')
      .tap('switch Quiet hours')
      .setting('notify.quiet', function (v) { return v === false; })
      .ok(function () { return !ST.pickField('From'); }, 'the times go')
      .api('GET', '/api/notify', null, function (d) { return (d.quiet === '' && d.items[0] && d.items[0].alert) || JSON.stringify(d); })
      .back()
      .until(function () { return KOS.shell.current === '__notify' && rowTitles()[0] !== 'Quiet hours until ' + to; }, 'the page no longer says Quiet hours');
    t.tap({ text: 'Find', 'in': '#silk' })
      .type('Search apps, notes, tasks, events…', 'do not disturb')
      .until(function () { return !!rowEl('Notifications'); }, 'Find: “do not disturb” is Settings › Notifications');
  });

  T('Find: “reminders” opens Settings › Notifications', function (t) {
    t.tap({ text: 'Find', 'in': '#silk' })
      .type('Search apps, notes, tasks, events…', 'reminders')
      .until(function () { return !!rowEl('Notifications'); }, 'a Settings result');
    A.tapEl(t, 'the result', function () { return rowEl('Notifications'); })
      .until(function () { return KOS.shell.current === 'settings'; }, 'Settings opens')
      .see('Notify me about')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back returns to the results');
  });
})();

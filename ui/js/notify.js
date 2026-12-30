/*
 * Notifications — notify.js
 *
 * The kernel works out the list (kernel/notify.go): due and overdue tasks,
 * events starting soon, a finished timer, a backup that didn't copy, Claude's
 * tasks finishing. The shell shows it in three places:
 *
 *   - a dot by the bottom bar's clock while something is unread;
 *   - quick settings: a button with the bell and the count;
 *   - the Notifications page (a system page, like Find): every notice, each
 *     opening its app, with ⋯ → Open / Dismiss, and Clear all. Opening the
 *     page marks everything read.
 *
 * In quiet hours (Settings › Notifications) the kernel gives no event alerts
 * and says until when (quiet: "07:00"); the page says so at the top.
 *
 * KOS.notify: .fetch(cb), items(), unread(), quiet() → "07:00" or "", onChange(fn) → remover,
 * icon(item), line(item), open(item), dismiss(id, cb), clear(cb), readAll(cb).
 * The list is fetched again on every "notify" event, which the kernel sends
 * whenever what it would show changed (data, the clock, read or dismissed).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, shell = KOS.shell;

  var state = { items: [], unread: 0, next: 0, quiet: '' };
  var listeners = [];
  var ICON = { task: 'todo', event: 'calendar', timer: 'timer', backup: 'upload', claude: 'sparkle', share: 'share', winddown: 'moon', system: 'cpu', update: 'download', folder: 'folder' };

  function changed() {
    shell.setDot(state.unread > 0);
    U.each(listeners.slice(), function (fn) { try { fn(state); } catch (e) {} });
  }

  var N = KOS.notify = {
    items: function () { return state.items; },
    unread: function () { return state.unread; },
    quiet: function () { return state.quiet || ''; },
    fetch: function (cb) {
      KOS.get('/api/notify', function (err, d) {
        if (!err && d && d.items) { state = d; changed(); }
        if (cb) cb(err, state);
      });
    },
    onChange: function (fn) {
      listeners.push(fn);
      return function () { var i = listeners.indexOf(fn); if (i > -1) listeners.splice(i, 1); };
    },
    icon: function (it) { return ICON[it.kind] || 'bell'; },
    // The second line: the kernel's text, and for an event how soon it is
    // ("14:30 – 15:00  ·  in 12 min"), worked out now, so it stays true.
    line: function (it) {
      var s = it.body || '';
      if (it.kind === 'event' && it.when) {
        var mins = Math.ceil((it.when - Date.now()) / 60000);
        var when = mins > 1 ? 'in ' + mins + ' min' : mins === 1 ? 'in 1 min' : mins < -1 ? 'started ' + (-mins) + ' min ago' : 'now';
        s += '  ·  ' + when;
      }
      return s;
    },
    open: function (it) {
      KOS.post('/api/notify/read', { ids: [it.id] });
      shell.launch(it.app, it.params || {}, { stack: true }); // Back returns to the list
    },
    dismiss: function (id, cb) {
      KOS.post('/api/notify/dismiss', { id: id }, function (err) { if (err) ui.toast(err.message); N.fetch(cb); });
    },
    clear: function (cb) {
      KOS.post('/api/notify/dismiss', { all: true }, function (err) { if (err) ui.toast(err.message); N.fetch(cb); });
    },
    readAll: function (cb) {
      KOS.post('/api/notify/read', {}, function () { N.fetch(cb); });
    }
  };

  // ⋯ on a row: what it is, in words
  function rowMenu(it, after) {
    ui.menu(it.title, [
      { icon: 'forward', label: 'Open', onclick: function () { N.open(it); } },
      { icon: 'check', label: 'Dismiss', onclick: function () { N.dismiss(it.id, after); } }
    ]);
  }

  function row(it, opts) {
    var r = ui.row({
      icon: N.icon(it), title: it.title, sub: N.line(it),
      end: opts.menu ? h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (ev) {
        ev.stopPropagation();
        rowMenu(it, opts.after);
      } }) : undefined,
      endCls: opts.menu ? 'narrow' : undefined,
      chevron: !opts.menu,
      onclick: function () { if (opts.before) opts.before(); N.open(it); }
    });
    r.kosSub = r.querySelector('.r-sub'); // the minute tick updates it in place
    r.kosItem = it;
    return r;
  }

  // ------------------------------------------------------------ quick settings

  // A button on the right of quick settings' header: the bell and how many,
  // filled while some are unread. It opens the page. (A section here would
  // push the front light off the sheet.)
  shell.quickNotices = function (close) {
    var n = state.items.length;
    if (!n) return null;
    return h('button', { cls: 'btn' + (state.unread ? ' primary' : ''), html: KOS.icon('bell') + U.esc(String(n)),
      'aria-label': n + (n === 1 ? ' notification' : ' notifications') + (state.unread ? ', ' + state.unread + ' new' : ''),
      onclick: function () { close(); shell.openNotify(); } });
  };

  // ------------------------------------------------------------ the page

  shell.openNotify = function () {
    var ctx = shell.systemCtx('__notify', 'Notifications');
    var unreadAtOpen = {}; // shown as New during this visit
    U.each(state.items, function (it) { if (!it.read) unreadAtOpen[it.id] = true; });
    var p = ui.page({ wide: true, title: 'Notifications' });
    var rows = [];
    var shown = null;
    function draw() {
      var sig = JSON.stringify(state.items) + (state.quiet || '');
      if (sig === shown) return;
      shown = sig;
      var b = ui.clear(p.body);
      rows = [];
      var items = state.items;
      p.setActions(items.length ? [
        { icon: 'settings', label: 'Notification settings', onclick: function () { shell.launch('settings', { section: 'notify', only: true }, { stack: true }); } },
        { icon: 'trash', text: U.hasClass(document.body, 'big-text') ? 'Clear' : 'Clear all', label: 'Clear all', // (“Notificati…” beside it at 140%)
          onclick: function () {
          ui.confirm('Clear all notifications?', 'They go from this list. Anything that becomes due again comes back.', 'Clear all', function () { N.clear(); });
        } }
      ] : [{ icon: 'settings', label: 'Notification settings', onclick: function () { shell.launch('settings', { section: 'notify', only: true }, { stack: true }); } }]);
      // quiet hours now: one quiet row, to the settings
      if (state.quiet) {
        var ql = h('div', { cls: 'list boxed' });
        ql.appendChild(ui.row({ icon: 'moon', title: 'Quiet hours until ' + state.quiet, cls: 'quiet', chevron: true,
          onclick: function () { shell.launch('settings', { section: 'notify', only: true }, { stack: true }); } }));
        b.appendChild(ql);
      }
      if (!items.length) {
        b.appendChild(ui.empty('bell', 'All caught up', 'Due tasks, events starting soon, timers and finished work show here.'));
        return p.refreshPager();
      }
      var fresh = [], older = [];
      U.each(items, function (it) { (unreadAtOpen[it.id] ? fresh : older).push(it); });
      U.each([['New', fresh], ['Earlier', older]], function (g) {
        if (!g[1].length) return;
        b.appendChild(h('div', { cls: 'caps section-title', text: g[0] }));
        var list = h('div', { cls: 'list' });
        U.each(g[1], function (it) {
          var r = row(it, { menu: true });
          rows.push(r);
          list.appendChild(r);
        });
        b.appendChild(list);
      });
      p.refreshPager();
    }
    // events say how soon they are: update those lines once a minute, in place
    var stopTick = KOS.time.everyMinute(function () {
      U.each(rows, function (r) {
        ui.line(r.kosSub, N.line(r.kosItem));
      });
    });
    var off = N.onChange(draw);
    p.onClose = function () { off(); stopTick(); };
    draw();
    ctx.show(p);
    if (state.unread) N.readAll();
    N.fetch();
  };

  // ------------------------------------------------------------ start

  KOS.events.on('notify', function () { N.fetch(); });
  KOS.events.on('kernel', function (st) { if (st.online) N.fetch(); });
  // the first fetch, once the shell has booted (the bar exists)
  setTimeout(function () { N.fetch(); }, 0);
})(window.KOS);

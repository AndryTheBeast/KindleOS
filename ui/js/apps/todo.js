/*
 * To-Do — lists, due dates, priorities. Tasks due today show on the
 * lockscreen and the Home widget (storage: kv todo/items).
 *
 * ctx.params: { id, only } opens that task's editor (only: without the list
 * under it, for Find and Notifications); { list } opens that list.
 *
 * item: { id, text, done, due: 'YYYY-MM-DD'|'', priority: 0..2, list, notes, created, doneAt,
 *         repeat: ''|'daily'|'weekdays'|'weekly'|'biweekly'|'monthly'|'yearly'|'after:N', rday, next }
 *
 * KOS.todoUtil: repeatName(r), nextDue(item, today), tick(items, id, done,
 * today) → {items, task, next} (Today and Claude tick tasks through it too),
 * ticked(before, r, redraw): the toast after a tick by hand, with Undo, which
 * takes back exactly that tick (a repeating task's next copy too) and calls
 * redraw(items).
 *
 * Shared lists (kernel/share.go): a list's ⋯ shares it with another Kindle
 * through the Beam page (kind 'list'); a shared list shows who with and when
 * it last synced at its top, and ⋯ has Sync now and Stop sharing. The kernel
 * writes what comes from the other Kindle into kv todo/items, which comes
 * back here as kvChanged.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // ------------------------------------------------------------ repeating
  // Ticking off a repeating task keeps it as done (that day's record) and adds
  // the next one: a copy with a new id, due on the first repeat date after
  // today ('after:N': N days after today). `next` on the done one points to the
  // copy, so unticking it takes the copy back while it's still open, and ticking
  // again doesn't add a second. Only one open copy exists at a time, so Today,
  // the widget, the lock screen and Notifications show just the current one.
  // `rday` keeps a monthly or yearly task's day: the 31st falls back to the
  // 30th or the 28th and goes back to the 31st when the month has one.
  var REPEATS = [['', 'Doesn’t repeat'], ['daily', 'Every day'], ['weekdays', 'Every weekday'],
    ['weekly', 'Every week'], ['biweekly', 'Every two weeks'], ['monthly', 'Every month'], ['yearly', 'Every year']];
  function repeatName(r) {
    var m = /^after:(\d+)$/.exec(r || '');
    if (m) return m[1] === '1' ? '1 day after done' : m[1] + ' days after done';
    for (var i = 0; i < REPEATS.length; i++) if (REPEATS[i][0] === (r || '')) return REPEATS[i][1];
    return REPEATS[0][1];
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function addMonths(d, n, day) {
    var y = d.getFullYear(), m = d.getMonth() + n;
    return new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  }
  function isWeekend(d) { return d.getDay() === 0 || d.getDay() === 6; }
  function nextDue(it, t) {
    var r = it.repeat || '', m = /^after:(\d+)$/.exec(r);
    if (m) return U.ymd(addDays(U.parseYmd(t), Math.max(1, +m[1])));
    var d = U.parseYmd(it.due || t), day = it.rday || d.getDate(), guard = 0;
    do {
      if (r === 'daily') d = addDays(d, 1);
      else if (r === 'weekdays') { d = addDays(d, 1); while (isWeekend(d)) d = addDays(d, 1); }
      else if (r === 'weekly') d = addDays(d, 7);
      else if (r === 'biweekly') d = addDays(d, 14);
      else if (r === 'monthly') d = addMonths(d, 1, day);
      else if (r === 'yearly') d = addMonths(d, 12, day);
      else return '';
    } while (U.ymd(d) <= t && ++guard < 20000);
    return U.ymd(d);
  }
  function indexOf(items, id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return i;
    return -1;
  }
  function tick(items, id, done, t) {
    var out = items.slice(), i = indexOf(out, id), next = null;
    if (i < 0) return null;
    var cur = out[i] = U.clone(out[i]);
    cur.done = !!done;
    cur.doneAt = done ? t : '';
    var j = cur.next ? indexOf(out, cur.next) : -1;
    if (cur.next && j < 0) delete cur.next; // the copy was deleted
    if (done && cur.repeat && !cur.next) {
      var due = nextDue(cur, t);
      if (due) {
        next = U.clone(cur);
        next.id = U.uid();
        next.done = false;
        next.doneAt = '';
        next.due = due;
        next.created = Date.now();
        delete next.next;
        cur.next = next.id;
        out.push(next);
      }
    } else if (!done && j > -1 && !out[j].done) {
      out.splice(j, 1);
      delete cur.next;
    }
    return { items: out, task: cur, next: next };
  }
  // 'Today', 'Overdue', 'Tomorrow', 'Fri', '3 Jan'
  function dueWords(d) {
    if (!d) return '';
    var now = KOS.time.now(), t = U.ymd(now);
    if (d === t) return 'Today';
    if (d < t) return 'Overdue';
    var dt = U.parseYmd(d);
    var diff = Math.round((dt - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    if (diff === 1) return 'Tomorrow';
    if (diff < 7) return KOS.time.DAYS[dt.getDay()].slice(0, 3);
    return dt.getDate() + ' ' + KOS.time.MONTHS[dt.getMonth()].slice(0, 3);
  }
  // in a list: 'Overdue since 20 Dec', else the same words
  function dueLine(d) {
    var w = dueWords(d), dt = d ? U.parseYmd(d) : null;
    return w === 'Overdue' ? 'Overdue since ' + dt.getDate() + ' ' + KOS.time.MONTHS[dt.getMonth()].slice(0, 3) : w;
  }
  // the toast after ticking or unticking a task by hand, with Undo
  function ticked(before, r, redraw) {
    var undo = U.undoList(before, r.items), t = r.task;
    var msg = t.done ? (r.next ? 'Done. Next: ' + dueWords(r.next.due) : 'Done') : 'Not done';
    ui.toast(msg, { action: 'Undo', onaction: function () {
      var db = KOS.kv('todo'), items = undo(db.peek('items', []) || []);
      db.put('items', items);
      if (redraw) redraw(items);
    } });
  }
  KOS.todoUtil = { REPEATS: REPEATS, repeatName: repeatName, nextDue: nextDue, tick: tick, dueWords: dueWords, dueLine: dueLine, ticked: ticked };

  KOS.apps.register({
    id: 'todo', name: 'To-Do', icon: 'todo', category: 'essentials',
    description: 'Tasks, lists and due dates',
    open: function (ctx) {
      var db = ctx.kv;
      var items = db.peek('items', []);
      var lists = db.peek('lists', ['Personal', 'Work']);
      var filter = 'today'; // today | all | list:<name> | done
      var shares = []; // GET /api/share: the lists shared with another Kindle
      if (ctx.params && ctx.params.list) filter = 'list:' + ctx.params.list; // Receive opens a shared list

      var p = ui.page({ title: 'To-Do', swap: true });
      U.addClass(p.body, 'ticks');
      var shownActions = null; // none yet
      // ⋯ only on a list's own view, and only when it has something to offer
      function updateActions() {
        var list = filter.indexOf('list:') === 0 ? filter.slice(5) : '';
        var more = list && KOS.beam.can();
        if (shownActions === (more ? 'more' : '')) return;
        shownActions = more ? 'more' : '';
        p.setActions([
          { icon: 'filter', label: 'Filter', onclick: chooseFilter },
          more && { icon: 'more', label: 'More', onclick: function () { listMenu(filter.slice(5)); } },
          { icon: 'plus', label: 'New task', onclick: function () { editTask(null); } }
        ]);
      }

      function shareOf(list) {
        for (var i = 0; i < shares.length; i++) if (shares[i].list === list) return shares[i];
        return null;
      }
      function loadShares(then) {
        KOS.get('/api/share', function (err, r) {
          if (!err && r && r.shares) shares = r.shares;
          if (then) then();
        });
      }
      function syncedWords(s) {
        if (s.error) return s.error;
        if (!s.synced) return 'Not synced yet';
        var mins = Math.floor((Date.now() - s.synced) / 60000);
        if (mins < 1) return 'Synced just now';
        if (mins < 60) return 'Synced ' + mins + ' min ago';
        var d = KOS.time.of(s.synced);
        return 'Synced ' + (U.ymd(d) === today() ? 'at ' : KOS.time.dateShort(d) + ', ') + KOS.time.clock(d);
      }
      function syncNow(s) {
        ui.toast('Syncing with ' + s.device + '…');
        KOS.post('/api/share/sync', { id: s.id }, function (err, r) {
          if (err) return ui.alert('Not synced', err.message);
          shares = r.shares || shares;
          var now = shareOf(s.list);
          if (now && now.error) ui.alert('Not synced', now.error);
          else if (now) ui.toast('Synced with ' + now.device);
          render();
        }, { timeout: 60000 });
      }
      function listMenu(list) {
        var s = shareOf(list);
        if (!s) {
          return ui.menu(list, [{ icon: 'share', label: 'Share with another Kindle', onclick: function () { KOS.beam(ctx, 'list', list, list); } }]);
        }
        ui.menu(list, [
          { icon: 'refresh', label: 'Sync now', onclick: function () { syncNow(s); } },
          { icon: 'close', label: 'Stop sharing', onclick: function () {
            ui.confirm('Stop sharing?', '“' + list + '” stays on this Kindle and on ' + s.device + ', but changes no longer go across.', 'Stop sharing', function () {
              KOS.post('/api/share/stop', { id: s.id }, function (err, r) {
                if (err) return ui.alert('Not stopped', err.message);
                shares = r.shares || [];
                ui.toast('“' + list + '” isn’t shared any more');
                render();
              });
            }, true);
          } }
        ]);
      }

      function save() { db.put('items', items); }
      function today() { return U.ymd(KOS.time.now()); }

      function visible() {
        var t = today();
        var out = items.filter(function (it) {
          if (filter === 'done') return it.done;
          if (it.done && it.doneAt && it.doneAt < t && filter !== 'all') return false; // hide old completed
          if (filter === 'today') return !it.due || it.due <= t;
          if (filter === 'upcoming') return it.due && it.due > t;
          if (filter.indexOf('list:') === 0) return (it.list || 'Personal') === filter.slice(5);
          return true;
        });
        out.sort(function (a, b) {
          if (a.done !== b.done) return a.done ? 1 : -1;
          if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
          return (a.due || '9999') < (b.due || '9999') ? -1 : 1;
        });
        return out;
      }

      function filterName() {
        if (filter === 'today') return 'Today';
        if (filter === 'upcoming') return 'Upcoming';
        if (filter === 'done') return 'Completed';
        if (filter === 'all') return 'All tasks';
        return filter.slice(5);
      }

      var clearBtn = null;
      // the open count in the title, and Clear completed when something is done
      function updateHead() {
        // the tasks of this view ("Today · 5 open" sat over three of them)
        var l = visible(), n = filter === 'done' ? l.length : l.filter(function (i) { return !i.done; }).length;
        p.setTitle('To-Do', filterName() + (n ? ' · ' + n + (filter === 'done' ? '' : ' open') : ''));
        if (clearBtn) U.toggleClass(clearBtn, 'hidden', !l.some(function (i) { return i.done; }));
      }

      // The line to add with stays through every drawing: what the kernel sends
      // while somebody types (another device's change) must not take it away
      var adder = ui.adder('Add a task…', addTask);
      p.body.appendChild(adder);

      function render() {
        var b = p.body, el = b.firstChild, next, top = p.scroller.scrollTop;
        for (; el; el = next) { next = el.nextSibling; if (el !== adder) b.removeChild(el); }
        var list = visible();
        clearBtn = null;
        updateHead();
        updateActions();

        // a shared list: who with, and how the last sync went
        var sh = filter.indexOf('list:') === 0 && shareOf(filter.slice(5));
        if (sh) {
          b.insertBefore(h('div', { cls: 'list', style: 'margin-bottom:1rem' }, ui.row({
            icon: 'share', title: 'Shared with ' + sh.device, sub: syncedWords(sh), chevron: !!KOS.beam.can(),
            onclick: function () { if (KOS.beam.can()) listMenu(sh.list); }
          })), adder);
        }

        if (!list.length) {
          b.appendChild(ui.empty('check', filter === 'done' ? 'Nothing completed yet' : 'All clear',
            filter === 'done' ? 'Tasks you tick off are kept here.' : filter === 'upcoming' ? 'Tasks due after today show up here.' : 'Tasks you add show up here and on your lock screen.'));
          KOS.bin.foot('todo', b);
          p.refreshPager();
          return;
        }
        // (a task as it is now: ticked, its row alone is drawn anew)
        ui.longList(p, b, list.length, function (i) { return taskRow(items.filter(function (x) { return x.id === list[i].id; })[0] || list[i]); }, { top: top });
        // it clears what is seen here: from one list, the done tasks of all the
        // others went too (24 Dec 2026)
        clearBtn = h('button', { cls: 'btn small', text: 'Clear completed', onclick: function () {
          var go = visible().filter(function (i) { return i.done; }), one = go.length === 1;
          ui.confirm('Clear completed?', (one ? '1 completed task goes. You can put it' : go.length + ' completed tasks go. You can put them') + ' back from Recently deleted for 30 days.', 'Clear', function () {
            KOS.bin.putAll('todo', go, function (i) { return i.text; });
            items = items.filter(function (i) { return go.indexOf(i) < 0; }); save(); render();
          });
        } });
        updateHead();
        KOS.bin.foot('todo', b, [clearBtn]);
        p.refreshPager();
      }

      function taskRow(it) {
        var check = h('span', { cls: 'check round' + (it.done ? ' on' : ''), html: KOS.icon('check') });
        var sub = [];
        if (it.due) sub.push(dueLine(it.due));
        if (it.repeat && !it.done) sub.push(repeatName(it.repeat));
        if (it.list && filter.indexOf('list:') !== 0) sub.push(it.list);
        if (it.notes) sub.push(it.notes.replace(/\s+/g, ' ').slice(0, 40));
        var row = ui.row({
          left: check, title: (it.priority === 2 ? '!! ' : it.priority === 1 ? '! ' : '') + it.text,
          sub: sub.join('  ·  '), cls: it.done ? 'done' : '',
          end: '', chevron: true, onclick: function () { editTask(it); }
        });
        ui.tap(check, function (e) {
          e.stopPropagation();
          var before = items, r = tick(items, it.id, !it.done, today());
          if (!r) return;
          items = r.items;
          it = r.task;
          save();
          ticked(before, r, function (back) { items = back; render(); });
          // a repeating task adds the next one: the list redraws to show it
          if (r.next || it.repeat) return render();
          // Update just this row: the cheapest possible E-Ink redraw.
          U.toggleClass(check, 'on', it.done);
          U.toggleClass(row, 'done', it.done);
          updateHead();
        });
        return row;
      }

      function addTask(text) {
        var it = { id: U.uid(), text: text.replace(/^\s+|\s+$/g, ''), done: false, due: '', priority: 0, list: 'Personal', created: Date.now() };
        // "!" prefix = priority
        var m = /^(!{1,2})\s*/.exec(it.text);
        if (m) { it.priority = m[1].length; it.text = it.text.slice(m[0].length); }
        // a day at its end is when it is due: "today", "friday", "24 dec"
        var when = KOS.commands.parseDue(it.text);
        if (when.due && when.rest) { it.due = when.due; it.text = when.rest; }
        if (filter.indexOf('list:') === 0) it.list = filter.slice(5);
        if (filter === 'today' && !it.due) it.due = '';
        items.push(it);
        save();
        render();
        away(it);
      }
      // another day's task (or another list's) isn't in this view: say where it went
      function away(it) {
        if (visible().indexOf(it) < 0) ui.toast(it.due > today() ? 'Added for ' + dueWords(it.due).replace(/^Tom/, 'tom') : 'Added to ' + it.list);
      }

      function editTask(it) {
        var isNew = !it;
        it = it ? U.clone(it) : { id: U.uid(), text: '', done: false, due: '', priority: 0, list: 'Personal', created: Date.now() };
        var ep = ui.page({ title: isNew ? 'New task' : 'Edit task', actions: [
          !isNew && { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete task?', '“' + it.text + '”. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
              var kept = items.filter(function (x) { return x.id === it.id; })[0];
              if (kept) KOS.bin.put('todo', kept, kept.text);
              items = items.filter(function (x) { return x.id !== it.id; }); save(); ctx.back(); render();
            }, true);
          } }
        ] });
        var text = ui.input(it.text, 'What needs doing?');
        var notes = h('textarea', { cls: 'input', rows: 4, placeholder: 'Notes' });
        notes.value = it.notes || '';
        ep.body.appendChild(ui.field('Task', text));
        ep.body.appendChild(ui.field('Notes', notes));

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Due' }));
        var now = KOS.time.now(), seg = null;
        // the four usual days, and under them any other: a tap on a month
        var due = ui.pickField({ kind: 'date', label: 'Due', title: 'Due date', value: it.due, none: 'No date' }, function (v) { it.due = v; paintSeg(); });
        function paintSeg() {
          var el = ui.seg([
            { value: '', label: 'None' }, { value: U.ymd(now), label: 'Today' },
            { value: U.ymd(addDays(now, 1)), label: 'Tomorrow' },
            { value: U.ymd(addDays(now, 7)), label: 'Next week' }
          ], it.due, function (v) { it.due = v; due.set(v); });
          if (seg) seg.parentNode.replaceChild(el, seg); else ep.body.appendChild(el);
          seg = el;
        }
        paintSeg();
        due.style.marginTop = '0.6rem';
        ep.body.appendChild(due);

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Repeat' }));
        var rep = h('div', { cls: 'list boxed' });
        function renderRepeat() {
          ui.clear(rep);
          rep.appendChild(ui.row({ icon: 'repeat', title: repeatName(it.repeat), sub: it.repeat ? 'The next one is added when this is done' : '',
            chevron: true, onclick: chooseRepeat }));
        }
        function chooseRepeat() {
          var opts = [];
          U.each(REPEATS, function (o) {
            opts.push({ icon: (it.repeat || '') === o[0] ? 'check' : null, label: o[1], onclick: function () { it.repeat = o[0]; renderRepeat(); } });
          });
          var after = /^after:/.test(it.repeat || '');
          opts.push({ icon: after ? 'check' : null, label: 'Days after it’s done…', onclick: function () {
            ui.prompt('Repeat after it’s done', { value: after ? it.repeat.slice(6) : '7', placeholder: 'Days (1 to 365)', type: 'number', check: function (v) { var n = parseInt(v, 10); return n >= 1 && n <= 365 ? '' : 'A number of days from 1 to 365'; } }, function (v) {
              var n = parseInt(v, 10);
              it.repeat = 'after:' + n;
              renderRepeat();
            });
          } });
          ui.menu('Repeat', opts);
        }
        renderRepeat();
        ep.body.appendChild(rep);

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Priority' }));
        ep.body.appendChild(ui.seg([{ value: 0, label: 'Normal' }, { value: 1, label: 'High' }, { value: 2, label: 'Urgent' }],
          it.priority || 0, function (v) { it.priority = v; }));

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'List' }));
        var chips = h('div', { cls: 'chips-cut' });
        function renderChips() {
          ui.clear(chips);
          U.each(lists, function (l) {
            chips.appendChild(h('span', { cls: 'chip' + (it.list === l ? ' on' : ''), text: l, onclick: function () { it.list = l; renderChips(); } }));
          });
          chips.appendChild(h('span', { cls: 'chip ghost', text: '+ New list', onclick: function () {
            ui.prompt('New list', { placeholder: 'Name' }, function (v) {
              v = String(v || '').replace(/^\s+|\s+$/g, '');
              if (!v) return;
              // a name that exists already just picks that list
              if (lists.indexOf(v) < 0) { lists.push(v); db.put('lists', lists); }
              it.list = v;
              renderChips();
            });
          } }));
        }
        renderChips();
        ep.body.appendChild(chips);

        ep.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: isNew ? 'Add task' : 'Save', onclick: function () {
          it.text = text.value.replace(/^\s+|\s+$/g, '');
          it.notes = notes.value;
          if (!it.text) return ui.need(text, 'Give the task a name');
          // a repeating task needs a date to count from: today
          if (it.repeat && !it.due) it.due = today();
          if (/^(monthly|yearly)$/.test(it.repeat || '')) it.rday = U.parseYmd(it.due).getDate();
          else delete it.rday;
          if (!it.repeat) delete it.repeat;
          if (isNew) items.push(it);
          else for (var i = 0; i < items.length; i++) if (items[i].id === it.id) items[i] = it;
          save();
          ctx.back();
          render();
          if (isNew) away(it);
        } }));
        ctx.show(ep.form());
      }

      function chooseFilter() {
        var opts = [
          { icon: 'sun', label: 'Today', onclick: function () { filter = 'today'; render(); } },
          { icon: 'calendar', label: 'Upcoming', onclick: function () { filter = 'upcoming'; render(); } },
          { icon: 'list', label: 'All tasks', onclick: function () { filter = 'all'; render(); } },
          { icon: 'check', label: 'Completed', onclick: function () { filter = 'done'; render(); } }
        ];
        U.each(lists, function (l) { opts.push({ icon: shareOf(l) ? 'share' : 'tag', label: l, onclick: function () { filter = 'list:' + l; render(); } }); });
        ui.menu('Show', opts);
      }

      // back from Recently deleted (or an editor): what was put back meanwhile
      p.onShow = function () { if (KOS.bin.merge(items, db.peek('items', [])) || KOS.bin.stale('todo', p.body)) render(); };
      render();
      // { id } opens that task's editor over the list; with only: true (Find,
      // Notifications) the editor alone, so Back returns to where it came from
      var want = ctx.params && ctx.params.id;
      var found = want ? items.filter(function (x) { return x.id === want; })[0] : null;
      if (!(found && ctx.params.only)) ctx.show(p);
      if (found) editTask(found);
      else if (want) ui.toast('That task was deleted');
      // Refresh from the kernel in case another device/app changed it.
      db.get('items', function (err, v) { if (v && JSON.stringify(v) !== JSON.stringify(items)) { items = v; render(); } }, []);
      db.get('lists', function (err, v) { if (v instanceof Array && v.length) lists = v; }, null);

      // what the kernel writes (a shared list's sync, the Markdown folder):
      // take it before the next save, so a stale copy never undoes it
      function onKv(d) {
        if (!d || d.app !== 'todo') return;
        if (d.key === 'items') items = db.peek('items', []);
        else if (d.key === 'lists') { var v = db.peek('lists', null); if (v instanceof Array && v.length) lists = v; }
        else return;
        render();
      }
      function onShare() { loadShares(render); }
      KOS.events.on('kvChanged', onKv);
      KOS.events.on('share', onShare);
      KOS.events.on('day', render); // midnight: what is due today is another list
      p.onClose = function () { KOS.events.off('day', render); KOS.events.off('kvChanged', onKv); KOS.events.off('share', onShare); };
      // a shared list is brought up to date when To-Do opens
      loadShares(function () {
        if (!shares.length) return;
        render();
        KOS.post('/api/share/sync', {}, function (err, r) { if (!err && r && r.shares) { shares = r.shares; render(); } }, { timeout: 60000 });
      });
    }
  });
})(window.KOS);

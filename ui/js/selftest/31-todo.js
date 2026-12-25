/* To-Do: quick add (Enter, the + button, "!" priorities, "today"/"tomorrow"),
 * ticking off, Clear completed, the task editor (due dates, Pick date,
 * priorities, lists, a new list, notes), edit and delete, every filter, the
 * order tasks are listed in, Find, the Home widget, and repeating tasks (every
 * choice in the Repeat menu, the next one added on ticking off and taken back on
 * unticking, the next dates at month ends, weekends and leap days), and a
 * list shared with a second Kindle (the kernel's peer tool) both ways.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('To-Do', name, fn, o); };
  // tasks made here start with "ST " (after a priority mark): data rows
  ST.alike('todo', /^(!!? )?ST /, 'a task');
  ST.alike('todo', /^tick (!!? )?ST /, 'a task’s tick');
  ST.alike('todo', /^an item in .+$/, 'a task');
  ST.alike('todo', /^an item’s tick in .+$/, 'a task’s tick');
  ST.alike('todo', /^# days? after done$/, 'the repeat row');

  function task(id, text, extra) {
    var t = { id: id, text: text, done: false, due: '', priority: 0, list: 'Personal', created: Date.now() };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) t[k] = extra[k];
    return t;
  }
  function byText(list, text) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].text === text) return list[i];
    return null;
  }
  // a row's sub line, by its title
  function subOf(title) {
    var rows = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title'), s = rows[i].querySelector('.r-sub');
      if (tt && ST.norm(tt.textContent) === title) return s ? ST.norm(s.textContent) : '';
    }
    return null;
  }
  function rowOf(title) {
    var rows = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === title) return rows[i];
    }
    return null;
  }
  function weekday(n) {
    var d = U.parseYmd(D.ymd(n));
    return KOS.time.DAYS[d.getDay()].slice(0, 3);
  }
  function shortDay(n) {
    var d = U.parseYmd(D.ymd(n));
    return d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
  }
  function filter(t, name) {
    return t.tap('Filter').see('Show').tap(name).noOverlay();
  }
  function cleanup(t) {
    D.put(t, 'todo', 'items', []);
    return D.del(t, 'todo', 'lists');
  }

  T('No tasks: All clear, the title names the list alone, Completed is empty', function (t) {
    D.del(t, 'todo', 'items');
    D.del(t, 'todo', 'lists');
    t.launch('todo')
      .see('All clear')
      .ok(function () { return D.barIs('To-Do Today'); }, 'the title says Today, and no 0')
      .ok(function () { return !pick('Clear completed'); }, 'no Clear completed');
    filter(t, 'Completed')
      .see('Nothing completed yet')
      .ok(function () { return D.barIs('To-Do Completed'); }, 'the title says Completed');
  });

  T('Quick add: Enter and the + button, blanks are ignored, ! and !! set the priority, today/tomorrow set the date', function (t) {
    D.put(t, 'todo', 'items', []);
    t.launch('todo')
      // + with nothing written brings the keyboard
      .ok(function () { return !KOS.keyboard.shown(); }, 'no keyboard yet')
      .tap({ text: 'Add', 'in': '.adder' })
      .until(function () { return KOS.keyboard.shown() && document.activeElement === pick('$input[placeholder="Add a task…"]'); }, '+ brings the keyboard and its field')
      .type('Add a task…', '   ', { enter: true })
      .tap('Add')
      .kv('todo', 'items', function (v) { return v && v.length === 0 || 'a blank task was added'; }, 1500)
      .see('All clear')
      .type('Add a task…', 'ST Plain', { enter: true })
      .ok(function () { return pick('$input[placeholder="Add a task…"]').value === ''; }, 'the field is emptied')
      .type('Add a task…', '! ST High today')
      .tap('Add')
      .type('Add a task…', '!! ST Urgent tomorrow', { enter: true })
      .toast('Added for tomorrow')
      .kv('todo', 'items', function (v) {
        if (!v || v.length !== 3) return 'tasks: ' + JSON.stringify(v);
        var a = byText(v, 'ST Plain'), b = byText(v, 'ST High'), c = byText(v, 'ST Urgent');
        if (!a || a.priority !== 0 || a.due !== '' || a.list !== 'Personal' || a.done) return 'plain: ' + JSON.stringify(a);
        if (!b || b.priority !== 1 || b.due !== D.ymd(0)) return 'high: ' + JSON.stringify(b);
        if (!c || c.priority !== 2 || c.due !== D.ymd(1)) return 'urgent: ' + JSON.stringify(c);
        return true;
      })
      // the tomorrow task is not on Today
      .until(function () { return D.titles().join('|') === '! ST High|ST Plain'; }, 'Today lists High, then Plain')
      .ok(function () { return subOf('! ST High') === 'Today · Personal'; }, 'High says Today · Personal')
      .ok(function () { return D.barIs('To-Do Today · 2 open'); }, 'the title counts what stands under it')
      // the Home widget counts them
      .home()
      .until(function () { var w = document.querySelector('[data-widget=tasks]'); var s = w ? ST.norm(w.textContent) : ''; return /3 open/.test(s) && /1 due · ST /.test(s); }, 'the Tasks widget says 3 open, 1 due')
      .launch('todo')
      .until(function () { return D.titles().join('|') === '! ST High|ST Plain'; }, 'the tasks are still there after reopening');
    cleanup(t);
  });

  T('Tick off and untick: saved at once, done tasks go last, Clear completed (Cancel, Clear)', function (t) {
    D.put(t, 'todo', 'items', [task('a', 'ST First'), task('b', 'ST Second')]);
    t.launch('todo')
      .until(function () { return D.titles().length === 2; }, 'two tasks')
      .ok(function () { return !pick('Clear completed'); }, 'no Clear completed')
      .tap('tick ST First')
      .ok(function () { return / done/.test(rowOf('ST First').className); }, 'the row looks done')
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST First'); return a && a.done === true && a.doneAt === D.ymd(0); })
      .ok(function () { return D.barIs('To-Do Today · 1 open'); }, 'the title says 1 open')
      .until(function () { return !!pick('Clear completed'); }, 'Clear completed shows')
      .tap('tick ST First')
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST First'); return a && a.done === false && a.doneAt === ''; })
      .ok(function () { return D.barIs('To-Do Today · 2 open'); }, 'the title says 2 open again')
      .ok(function () { return !pick('Clear completed'); }, 'no Clear completed')
      .tap('tick ST Second');
    // reopen: done tasks are listed last, and Clear completed shows
    t.launch('todo')
      .until(function () { return D.titles().join('|') === 'ST First|ST Second'; }, 'the done task is last')
      .tap('Clear completed')
      .see('1 completed task goes. You can put it back')
      .tap('Cancel')
      .noOverlay()
      .kv('todo', 'items', function (v) { return v && v.length === 2; })
      .tap('Clear completed')
      .tap('Clear')
      .until(function () { return D.titles().join('|') === 'ST First'; }, 'only the open task is left')
      .ok(function () { return !pick('Clear completed'); }, 'no Clear completed')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && v[0].text === 'ST First'; });
    cleanup(t);
  });

  function due(n) { return function () { var f = ST.pickField('Due'); return f.get() === D.ymd(n) && ST.norm(f.textContent) === KOS.time.day(D.ymd(n)) || f.textContent; }; }
  T('New task: a name is needed; due (None, Today, Tomorrow, Next week, any day), priority, list, a new list, notes are saved', function (t) {
    D.put(t, 'todo', 'items', []);
    D.del(t, 'todo', 'lists');
    t.launch('todo')
      .tap('New task')
      .ok(function () { return /^New task/.test(D.bar()); }, 'New task opened')
      .ok(function () { return !pick('Delete'); }, 'a new task has no Delete')
      .see('No date')
      .tap('Add task')
      .toast('Give the task a name')
      .type('What needs doing?', 'ST Full')
      .type('Notes', 'remember the forms')
      .tap('Today').ok(due(0), 'today')
      .tap('Tomorrow').ok(due(1), 'tomorrow')
      .tap('Next week').ok(due(7), 'in a week')
      .tap('None')
      .see('No date')
      .step('open Due', function (done) { ST.press(ST.pickField('Due')); setTimeout(done, 200); })
      .see('Due date')
      .ok(function () { return !!ST.layer().querySelector('.pk td.now'); }, 'today is marked in the month')
      .tap({ text: 'No date', 'in': '.pk-foot' })
      .noOverlay()
      .setDate('Due', D.ymd(3))
      .ok(due(3), 'the day tapped')
      .setDate('Due', D.ymd(1))
      .ok(function () { return D.on(pick('Tomorrow')); }, 'a day tapped that has a button picks the button')
      .setDate('Due', D.ymd(3))
      .tap('High')
      .tap('Urgent')
      .tap('Normal')
      .tap('High')
      .tap('Work')
      .ok(function () { return D.on(pick('Work')) && !D.on(pick('Personal')); }, 'Work is picked')
      .tap('Personal')
      .ok(function () { return D.on(pick('Personal')); }, 'Personal is picked')
      .tap('+ New list')
      .see('New list')
      .type('Name', 'Errands')
      .tap('Cancel')
      .notSee('Errands')
      .tap('+ New list')
      .type('Name', '   ', { enter: true })
      .notSee('Errands')
      .tap('+ New list')
      .type('Name', 'Errands', { enter: true })
      .ok(function () { return D.on(pick('Errands')); }, 'the new list is picked')
      .kv('todo', 'lists', function (v) { return v && v.join(',') === 'Personal,Work,Errands'; })
      // the name of an existing list picks it, without a copy
      .tap('+ New list')
      .type('Name', 'Work', { enter: true })
      .ok(function () { return D.on(pick('Work')); }, 'Work is picked')
      .kv('todo', 'lists', function (v) { return v && v.join(',') === 'Personal,Work,Errands'; })
      .tap('Errands')
      .tap('Add task')
      .kv('todo', 'items', function (v) {
        var a = v && v[0];
        return v && v.length === 1 && a.text === 'ST Full' && a.notes === 'remember the forms' && a.due === D.ymd(3) && a.priority === 1 && a.list === 'Errands' && !a.done || JSON.stringify(v);
      })
      .toast('Added for ' + weekday(3))
      .ok(function () { return D.barIs('To-Do Today'); }, 'back on Today, which has none of its own');
    filter(t, 'Upcoming')
      .until(function () { return subOf('! ST Full') === weekday(3) + ' · Errands · remember the forms'; }, 'the row shows the day, list and notes');
    cleanup(t);
  });

  T('Edit a task: change and Save; Delete asks (Cancel, Delete)', function (t) {
    D.put(t, 'todo', 'items', [task('a', 'ST Edit me', { notes: 'old', due: D.ymd(0) }), task('b', 'ST Other')]);
    t.launch('todo')
      .tap(/^ST Edit me$/)
      .ok(function () { return /^Edit task/.test(D.bar()); }, 'Edit task opened')
      .ok(function () { return pick('$input[placeholder="What needs doing?"]').value === 'ST Edit me' && pick('$textarea').value === 'old'; }, 'the task is filled in')
      .ok(due(0), 'due today')
      .ok(function () { return D.on(pick('Today')) && D.on(pick('Normal')) && D.on(pick('Personal')); }, 'its date, priority and list are picked')
      .type('What needs doing?', 'ST Edited')
      .type('Notes', 'new notes')
      .tap('Urgent')
      .tap('Tomorrow')
      .tap('Save')
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Edited'); return v.length === 2 && a && a.notes === 'new notes' && a.priority === 2 && a.due === D.ymd(1) || JSON.stringify(v); })
      .notSee('ST Edited');
    filter(t, 'Upcoming')
      .tap(/^!! ST Edited$/)
      .type('What needs doing?', '')
      .step('forget earlier toasts', function (done) { ST.toasts.length = 0; done(); })
      .tap('Save')
      .toast('Give the task a name')
      .tap('Back').see('Leave without saving?').tap('Leave').noOverlay() // (the emptied name)
      // the same question for Home and for an app in the bottom bar
      .tap(/^!! ST Edited$/).type('Notes', 'half a thought')
      .tap({ text: 'Home', 'in': '#silk' }).see('Leave without saving?').tap('Cancel').noOverlay()
      .ok(function () { return KOS.shell.current === 'todo' && ST.textIn().indexOf('Edit task') >= 0 || KOS.shell.current + ': ' + ST.textIn().slice(0, 60); }, 'it stays on the task')
      .tap({ text: 'Home', 'in': '#silk' }).see('Leave without saving?').tap('Leave').noOverlay()
      .ok(function () { return KOS.shell.current === null || KOS.shell.current; }, 'Home')
      .launch('todo');
    filter(t, 'Upcoming')
      .tap(/^!! ST Edited$/).type('Notes', 'half a thought')
      // (at the largest text the bar has no room for it: opened as the bar does)
      ['do']('Notes in the bottom bar', function () { var b = document.querySelector('#silk [aria-label="Notes"]'); if (b) b.click(); else KOS.shell.launch('notes'); }).see('Leave without saving?').tap('Leave').noOverlay()
      .ok(function () { return KOS.shell.current === 'notes' || KOS.shell.current; }, 'Notes, from the bottom bar')
      .kv('todo', 'items', function (v) { return byText(v, 'ST Edited').notes === 'new notes'; })
      .launch('todo');
    filter(t, 'Upcoming')
      .kv('todo', 'items', function (v) { return !!byText(v, 'ST Edited'); })
      .tap(/^!! ST Edited$/)
      .tap('Delete')
      .see('Delete task?')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete')
      .tap('Delete')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && v[0].text === 'ST Other'; })
      .notSee('ST Edited');
    cleanup(t);
  });

  T('Filters (Today, Upcoming, All tasks, Completed, each list) and the order: open first, by priority, then by date', function (t) {
    var y = D.ymd(-1);
    D.put(t, 'todo', 'lists', ['Personal', 'Work', 'Errands']);
    D.put(t, 'todo', 'items', [
      task('1', 'ST No date'),
      task('2', 'ST Overdue', { due: D.ymd(-2) }),
      task('3', 'ST Due today', { due: D.ymd(0), priority: 1 }),
      task('4', 'ST Tomorrow', { due: D.ymd(1), list: 'Work' }),
      task('5', 'ST In three', { due: D.ymd(3) }),
      task('6', 'ST In ten', { due: D.ymd(10), priority: 2 }),
      task('7', 'ST Done today', { done: true, doneAt: D.ymd(0), list: 'Work' }),
      task('8', 'ST Done before', { done: true, doneAt: y, list: 'Errands' })
    ]);
    t.launch('todo')
      .until(function () { return D.titles().join('|') === '! ST Due today|ST Overdue|ST No date|ST Done today'; }, 'Today: due and undated, the old done task hidden')
      .ok(function () { return subOf('ST Overdue') === 'Overdue since ' + shortDay(-2) + ' · Personal'; }, 'Overdue, and since when')
      .ok(function () { return D.barIs('To-Do Today · 3 open'); }, 'the title counts the three open under it');
    filter(t, 'Upcoming')
      .until(function () { return D.titles().join('|') === '!! ST In ten|ST Tomorrow|ST In three'; }, 'Upcoming: future tasks, urgent first')
      .ok(function () { return subOf('ST Tomorrow') === 'Tomorrow · Work' && subOf('ST In three') === weekday(3) + ' · Personal' && subOf('!! ST In ten') === shortDay(10) + ' · Personal'; }, 'Tomorrow, a weekday, a date')
      .ok(function () { return D.barIs('To-Do Upcoming · 3 open') || D.bar(); }, 'the title says Upcoming');
    filter(t, 'All tasks')
      .until(function () { return D.titles().length === 8 && D.titles()[0] === '!! ST In ten' && D.titles()[6].indexOf('ST Done') === 0; }, 'All tasks: every task, done last')
      .ok(function () { return D.barIs('To-Do All tasks · 6 open') || D.bar(); }, 'the title says All tasks');
    filter(t, 'Completed')
      .until(function () { var l = D.titles(); return l.length === 2 && l.indexOf('ST Done today') >= 0 && l.indexOf('ST Done before') >= 0; }, 'Completed: both done tasks')
      .ok(function () { return D.barIs('To-Do Completed · 2'); }, 'and counts them')
      .ok(function () { return !!pick('Clear completed'); }, 'and offers to clear them');
    filter(t, 'Upcoming')
      .until(function () { return D.titles().length === 3; }, 'nothing done here')
      .ok(function () { return !pick('Clear completed'); }, 'so nothing to clear');
    filter(t, 'Work')
      .until(function () { return D.titles().join('|') === 'ST Tomorrow|ST Done today'; }, 'Work: its tasks')
      .ok(function () { return subOf('ST Tomorrow') === 'Tomorrow'; }, 'the list name is not repeated')
      .ok(function () { return D.barIs('To-Do Work · 1 open'); }, 'the title says Work, and counts its own open task (1 of the 6)')
      // adding while a list is shown puts the task in that list
      .type('Add a task…', 'ST Work task', { enter: true })
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Work task'); return a && a.list === 'Work'; })
      .until(function () { return D.barIs('To-Do Work · 2 open'); }, 'the new task counts: 2 open')
      // from here only this list's done task goes; the one in Errands stays
      .tap('Clear completed').see('1 completed task goes.').tap('Clear')
      .until(function () { return D.titles().indexOf('ST Done today') < 0; }, 'its done task is gone')
      .kv('todo', 'items', function (v) { return !byText(v, 'ST Done today') && !!byText(v, 'ST Done before'); });
    filter(t, 'Errands')
      .until(function () { return D.titles().length === 0; }, 'Errands: its done task from yesterday is hidden')
      .see('All clear')
      .ok(function () { return D.barIs('To-Do Errands'); }, 'an empty list says its name alone');
    filter(t, 'Personal')
      .until(function () { return D.titles().join('|') === '!! ST In ten|! ST Due today|ST Overdue|ST In three|ST No date'; }, 'Personal: by priority, then date, undated last')
      .ok(function () { return D.barIs('To-Do Personal · 5 open'); }, 'Personal counts its 5');
    filter(t, 'Today')
      .ok(function () { return D.barIs('To-Do Today · 4 open') || D.bar(); }, 'back to Today');
    cleanup(t);
  });

  T('A change made elsewhere (Claude, another device) shows up when To-Do opens; so does a new list', function (t) {
    D.put(t, 'todo', 'items', [task('a', 'ST Cached')]);
    D.del(t, 'todo', 'lists');
    D.elsewhere(t, 'todo', 'items', [task('a', 'ST Cached'), task('b', 'ST From elsewhere', { list: 'Garden' })]);
    D.elsewhere(t, 'todo', 'lists', ['Personal', 'Work', 'Garden']);
    t.launch('todo')
      .until(function () { return D.titles().indexOf('ST From elsewhere') >= 0; }, 'the other task appears')
      .ok(function () { return D.barIs('To-Do Today · 2 open'); }, '2 open')
      .wait(300);
    filter(t, 'Garden')
      .until(function () { return D.titles().join('|') === 'ST From elsewhere'; }, 'the new list is offered');
    cleanup(t);
  });

  T('Find finds a task by its name and its notes and opens its editor; opening by id', function (t) {
    D.put(t, 'todo', 'items', [task('f', 'ST Call the plumber', { notes: 'about the wombat sink' })]);
    t.step('open Find', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .type('Search apps, notes, tasks, events…', 'wombat')
      .see('Tasks')
      .see('ST Call the plumber')
      .type('Search apps, notes, tasks, events…', 'plumber')
      .see('ST Call the plumber')
      .tap(/^ST Call the plumber$/)
      .until(function () { return KOS.shell.current === 'todo'; }, 'To-Do opened')
      .ok(function () { return /^Edit task/.test(D.bar()) && pick('$input[placeholder="What needs doing?"]').value === 'ST Call the plumber'; }, 'on that task’s editor')
      .tap('Back')
      .see('ST Call the plumber')
      // opened by id (Find's way) and with an unknown id (just the list)
      .launch('todo', { id: 'f' })
      .ok(function () { return /^Edit task/.test(D.bar()) && pick('$textarea').value === 'about the wombat sink'; }, 'the task opened by id')
      .launch('todo', { id: 'no-such-task' })
      .ok(function () { return /^To-Do/.test(D.bar()); }, 'an unknown id opens the list');
    cleanup(t);
  });
  T('Repeating tasks: every choice, the next one on ticking off, taken back on unticking, and the next dates', function (t) {
    var TU = KOS.todoUtil;
    // the dates, worked out (fixed days, so every case is the same each run)
    t.ok(function () {
      function nx(repeat, due, today, rday) { return TU.nextDue({ repeat: repeat, due: due, rday: rday }, today); }
      var cases = [
        [nx('daily', '2026-03-10', '2026-03-10'), '2026-03-11'],
        [nx('daily', '2026-03-01', '2026-03-10'), '2026-03-11'], // done late: the next is after today
        [nx('weekdays', '2026-03-13', '2026-03-13'), '2026-03-16'], // Friday → Monday
        [nx('weekly', '2026-03-10', '2026-03-10'), '2026-03-17'],
        [nx('weekly', '2026-02-24', '2026-03-10'), '2026-03-17'],
        [nx('biweekly', '2026-03-10', '2026-03-10'), '2026-03-24'],
        [nx('biweekly', '2026-02-24', '2026-03-12'), '2026-03-24'], // done late: still every other week
        [nx('monthly', '2026-01-31', '2026-01-31', 31), '2026-02-28'],
        [nx('monthly', '2026-02-28', '2026-02-28', 31), '2026-03-31'], // back to the 31st
        [nx('monthly', '2026-04-30', '2026-04-30', 30), '2026-05-30'],
        [nx('yearly', '2028-02-29', '2028-02-29', 29), '2029-02-28'],
        [nx('yearly', '2029-02-28', '2029-02-28', 29), '2030-02-28'],
        [nx('after:3', '2026-03-01', '2026-03-10'), '2026-03-13'], // counts from the day it's done
        [nx('', '2026-03-10', '2026-03-10'), '']
      ];
      for (var i = 0; i < cases.length; i++) if (cases[i][0] !== cases[i][1]) throw new Error('case ' + (i + 1) + ': ' + cases[i][0] + ', not ' + cases[i][1]);
      return TU.repeatName('after:1') === '1 day after done' && TU.repeatName('after:12') === '12 days after done' && TU.repeatName('') === 'Doesn’t repeat' && TU.repeatName('biweekly') === 'Every two weeks';
    }, 'next dates and names');
    // ticking off adds the next one; unticking takes it back
    D.put(t, 'todo', 'items', [task('rp', 'ST Water the plants', { due: D.ymd(0), repeat: 'weekly' })]);
    t.launch('todo')
      .until(function () { return subOf('ST Water the plants') === 'Today · Every week · Personal'; }, 'the row says it repeats')
      .tap('tick ST Water the plants')
      .toast('Next: ' + shortDay(7))
      .kv('todo', 'items', function (v) {
        if (!v || v.length !== 2) return false;
        var a = v[0], b = v[1];
        return a.done && a.doneAt === D.ymd(0) && a.next === b.id && !b.done && b.due === D.ymd(7) && b.repeat === 'weekly' && b.text === a.text;
      })
      .until(function () { return D.titles().join('|') === 'ST Water the plants' && / done/.test(rowOf('ST Water the plants').className); }, 'today shows the done one only')
      .ok(function () { return subOf('ST Water the plants') === 'Today · Personal'; }, 'a done one doesn’t say it repeats');
    filter(t, 'Upcoming')
      .until(function () { return subOf('ST Water the plants') === shortDay(7) + ' · Every week · Personal'; }, 'the next one is upcoming');
    filter(t, 'Today')
      .tap('tick ST Water the plants')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && !v[0].done && !v[0].next; })
      .until(function () { return subOf('ST Water the plants') === 'Today · Every week · Personal'; }, 'unticked: one again');
    // the editor: every choice in the menu
    t.tap('New task')
      .type('What needs doing?', 'ST Pay rent')
      .tap('Doesn’t repeat')
      .see('Repeat');
    t.ok(function () {
      var m = [], els = ST.layer().querySelectorAll('.menu-item');
      for (var i = 0; i < els.length; i++) m.push(ST.norm(els[i].textContent));
      return m.join('|') === 'Doesn’t repeat|Every day|Every weekday|Every week|Every two weeks|Every month|Every year|Days after it’s done…';
    }, 'the menu lists every choice');
    t.ok(function () {
      var els = ST.layer().querySelectorAll('.menu-item'), x0 = null;
      for (var i = 0; i < els.length; i++) {
        var rr = document.createRange();
        rr.selectNode(els[i].lastChild); // the label's text
        var x = Math.round(rr.getBoundingClientRect().left);
        if (x0 === null) x0 = x; else if (x !== x0) return false;
      }
      return true;
    }, 'every label lines up, with or without the check');
    U.each(['Every day', 'Every weekday', 'Every week', 'Every year', 'Every month'], function (n) {
      t.tap(n).noOverlay().see(n).see('The next one is added when this is done').tap(n).see('Repeat');
    });
    t.tap('Days after it’s done…')
      .type('Days (1 to 365)', '0')
      .tap('Save')
      .see('A number of days from 1 to 365') // still open, to be put right
      .type('Days (1 to 365)', '3')
      .tap('Save')
      .see('3 days after done')
      .tap('3 days after done')
      .tap('Every month')
      .tap('Add task')
      .kv('todo', 'items', function (v) {
        var r = byText(v, 'ST Pay rent');
        return r && r.repeat === 'monthly' && r.due === D.ymd(0) && r.rday === U.parseYmd(D.ymd(0)).getDate();
      });
    t.tap('ST Pay rent')
      .tap('Every month')
      .tap('Days after it’s done…')
      .type('Days (1 to 365)', '3')
      .tap('Save')
      .tap('Save')
      .kv('todo', 'items', function (v) { var r = byText(v, 'ST Pay rent'); return r && r.repeat === 'after:3' && r.rday === undefined; })
      .until(function () { return subOf('ST Pay rent') === 'Today · 3 days after done · Personal'; }, 'the row says 3 days after done')
      .tap('ST Pay rent')
      .tap('3 days after done')
      .tap('Doesn’t repeat')
      .tap('Save')
      .kv('todo', 'items', function (v) { var r = byText(v, 'ST Pay rent'); return r && r.repeat === undefined; });
    cleanup(t);
  });

  T('Undo after a tick: the task goes back as it was (a repeating one’s next copy too), so does unticking; the helper keeps other changes', function (t) {
    t.ok(function () {
      var J = JSON.stringify;
      // a tick that changed fields and added a copy; meanwhile the text changed and a task was added
      var und = U.undoList([{ id: 'a', text: 'A', done: false }], [{ id: 'a', text: 'A', done: true, doneAt: 'd', next: 'n' }, { id: 'n', text: 'A' }]);
      var got = und([{ id: 'a', text: 'A2', done: true, doneAt: 'd', next: 'n' }, { id: 'n', text: 'A' }, { id: 'c', text: 'C' }]);
      if (J(got) !== J([{ id: 'a', text: 'A2', done: false }, { id: 'c', text: 'C' }])) return 'tick: ' + J(got);
      // an untick that removed the copy: it comes back where it was
      und = U.undoList([{ id: 'a', done: true, next: 'n' }, { id: 'n' }, { id: 'z' }], [{ id: 'a', done: false }, { id: 'z' }]);
      got = und([{ id: 'a', done: false }, { id: 'z' }]);
      if (J(got) !== J([{ id: 'a', done: true, next: 'n' }, { id: 'n' }, { id: 'z' }])) return 'untick: ' + J(got);
      // inside objects: only the day that changed (another day ticked meanwhile stays)
      und = U.undoList([{ id: 'h', log: { d1: true } }], [{ id: 'h', log: { d1: true, d2: true } }]);
      got = und([{ id: 'h', log: { d0: true, d1: true, d2: true } }]);
      return J(got) === J([{ id: 'h', log: { d0: true, d1: true } }]) || 'a day: ' + J(got);
    }, 'U.undoList takes back only that change');
    D.put(t, 'todo', 'items', [task('w', 'ST Water the plants', { due: D.ymd(0), repeat: 'weekly' }), task('p', 'ST Post the letter')]);
    t.launch('todo')
      .until(function () { return D.titles().length === 2; }, 'two tasks')
      .tap('tick ST Post the letter')
      .toast('Done')
      .ok(function () { var b = document.querySelector('#toast .toast-act'); return !!b && ST.norm(b.textContent) === 'Undo' && document.getElementById('toast').style.display === 'block'; }, 'the toast offers Undo')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Post the letter'); return !!a && a.done === false && a.doneAt === undefined || JSON.stringify(a); })
      .until(function () { return !/ done/.test(rowOf('ST Post the letter').className) && D.barIs('To-Do Today · 2 open'); }, 'the row and the title as before')
      .ok(function () { return document.getElementById('toast').style.display === 'none'; }, 'Undo hides the toast')
      .tap('tick ST Water the plants')
      .toast('Done. Next: ' + shortDay(7))
      // Undo straight away: the toast goes after 5 s, and on the Kindle reading
      // the saved list first took that long (the toast names the next copy)
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Water the plants'); return !!v && v.length === 2 && !a.done && a.next === undefined && a.due === D.ymd(0) || JSON.stringify(v); })
      .until(function () { return subOf('ST Water the plants') === 'Today · Every week · Personal'; }, 'the repeating task is open again, and its next one gone')
      .tap('tick ST Post the letter')
      .toast('Done')
      .tap('tick ST Post the letter')
      .toast('Not done')
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Post the letter'); return !!a && !a.done || JSON.stringify(a); })
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { var a = byText(v, 'ST Post the letter'); return !!a && a.done === true && a.doneAt === D.ymd(0) || JSON.stringify(a); })
      .until(function () { return / done/.test(rowOf('ST Post the letter').className); }, 'unticking undone: done again');
    cleanup(t);
  });

  // an SVG's shapes: each element's tag and its attributes, sorted
  function svgSig(svg) {
    if (!svg) return '';
    var n = svg.querySelectorAll('*'), out = [];
    for (var i = 0; i < n.length; i++) {
      var kv = [];
      for (var j = 0; j < n[i].attributes.length; j++) kv.push(n[i].attributes[j].name + '=' + n[i].attributes[j].value);
      kv.sort();
      out.push(n[i].tagName.toLowerCase() + '[' + kv.join(',') + ']');
    }
    return out.join(';');
  }

  // a second Kindle ("Kitchen Kindle", the kernel's peer tool) with Receive open
  function peerTodo(t, check, what) {
    return t.step(what, function (done) {
      var end = Date.now() + 15000;
      (function poll() {
        ST.ask('kernel', { id: 'peer', args: { 'do': 'todo' } }, function (res) {
          var r = res && res.state === 'pass' ? check(res.data || []) : 'peer: ' + (res && res.detail);
          if (r === true) return done();
          if (Date.now() > end) return done(what + ': ' + r);
          setTimeout(poll, 300);
        });
      })();
    });
  }

  T('Shared lists: share a list through Receive; tasks go both ways; Sync now; the other Kindle stops; it shares one back, stopped here', function (t) {
    var peer = {}, mine = {}, name = '';
    t.api('GET', '/api/settings', null, function (d) { name = d.deviceName; return true; });
    D.put(t, 'todo', 'items', [task('g1', 'ST Milk', { list: 'Groceries' }), task('w1', 'ST Report', { list: 'Work' })]);
    D.put(t, 'todo', 'lists', ['Personal', 'Work', 'Groceries']);
    t.api('POST', '/api/settings', { deviceName: 'Bedroom Kindle' })
      .kernel('peer', { 'do': 'start' }, function (r) { peer = r.data || {}; return !!(peer.addr && peer.pin) || JSON.stringify(r); })
      .launch('todo');
    filter(t, 'Groceries');
    t.ok(function () { return !rowOf('Shared with Kitchen Kindle'); }, 'not shared yet: no share row')
      .tap('More')
      .see('Share with another Kindle')
      .ok(function () { return !pick('Sync now') && !pick('Stop sharing'); }, 'not shared: no Sync now, no Stop sharing')
      .tap('Share with another Kindle')
      .until(function () { return D.bar() === 'Share Groceries'; }, 'the Share page, for the list')
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === false || 'kept: ' + v; })
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === true || 'kept: ' + v; })
      .see('a task added, ticked or deleted on one shows on both', 6000)
      .type('192.168.1.20:8017', function () { return peer.addr; })
      .type('6-digit PIN', function () { return peer.pin; })
      .tap('Share it')
      .toast('Shared with Kitchen Kindle', 20000)
      .until(function () { return D.barIs('To-Do Groceries · 2 open'); }, 'back on the list (2 open: Milk and the other Kindle’s Eggs; Work’s Report isn’t counted)')
      .until(function () { return subOf('Shared with Kitchen Kindle') === 'Synced just now'; }, 'the share row: who with, synced just now')
      .until(function () { return !!rowOf('Eggs') && !!rowOf('ST Milk') && !rowOf('ST Report'); }, 'the other Kindle’s Eggs came; Work stays here');
    peerTodo(t, function (l) { var m = byText(l, 'ST Milk'); return !!m && m.list === 'Groceries' && !byText(l, 'ST Report') || JSON.stringify(l); }, 'Milk is on the other Kindle, Report isn’t');
    t.api('GET', '/api/share', null, function (d) { mine = d.shares[0] || {}; return d.shares.length === 1 && mine.list === 'Groceries' && mine.device === 'Kitchen Kindle' && !mine.error || JSON.stringify(d); });
    // the Filter menu marks a shared list
    t.tap('Filter')
      // compared shape by shape: the Kindle's WebKit writes an SVG's innerHTML its own way
      .ok(function () { var g = pick('Groceries'), w = pick('Work'), s = document.createElement('div'); s.innerHTML = KOS.icon('share'); return !!g && !!w && svgSig(g.querySelector('svg')) === svgSig(s.firstChild) && svgSig(w.querySelector('svg')) !== svgSig(s.firstChild); }, 'Groceries has the share icon, Work the list one')
      .tap('Groceries').noOverlay()
      // added there: it comes here, and shows without reopening
      .kernel('peer', { 'do': 'add', text: 'Butter', list: 'Groceries' }, function (r) { return !r.data[0].error || JSON.stringify(r.data); })
      .until(function () { return !!rowOf('Butter'); }, 'Butter, added on the other Kindle, shows here', 10000)
      // ticked here: it's ticked there (synced a few seconds after the save)
      .tap('tick ST Milk')
      .toast('Done');
    peerTodo(t, function (l) { var m = byText(l, 'ST Milk'); return !!m && m.done === true || JSON.stringify(m); }, 'the tick reached the other Kindle');
    // ticked there: ticked here
    t.kernel('peer', { 'do': 'tick', text: 'Eggs' })
      .until(function () { var r = rowOf('Eggs'); return !!r && / done/.test(r.className); }, 'Eggs, ticked on the other Kindle, is ticked here', 10000)
      // Sync now, from the share row
      .tap('Shared with Kitchen Kindle')
      .see('Sync now').see('Stop sharing')
      .tap('Sync now')
      .toast('Synced with Kitchen Kindle', 20000)
      .kv('todo', 'items', function (v) { return !!byText(v, 'ST Report') && byText(v, 'ST Report').list === 'Work' || JSON.stringify(v); })
      // the other Kindle stops sharing: told here, the tasks stay
      .kernel('peer', { 'do': 'stop' }, function (r) { return r.data.length === 0 || JSON.stringify(r.data); })
      .until(function () { return !rowOf('Shared with Kitchen Kindle') && !!rowOf('Butter'); }, 'the share row goes, the tasks stay', 10000)
      .api('GET', '/api/share', null, function (d) { return d.shares.length === 0 || JSON.stringify(d); })
      .api('GET', '/api/notify', null, function (d) {
        var n = (d.items || []).filter(function (x) { return x.kind === 'share'; })[0];
        return !!n && n.title === '“Groceries” isn’t shared any more' && n.body === 'Kitchen Kindle stopped sharing it. Its tasks stay here.' && n.app === 'todo' || JSON.stringify(d.items);
      });
    // the other Kindle shares its Chores list with this one, through Receive
    var drop = {};
    t.api('POST', '/api/drop/start', {}, function (d) { drop = d; return !!(d.on && d.pin) || JSON.stringify(d); })
      .kernel('peer', { 'do': 'share', list: 'Chores', addr: function () { return drop.url.replace(/^https?:\/\//, '').replace(/\/drop$/, ''); }, pin: function () { return drop.pin; } }, function (r) { return r.data === 'Bedroom Kindle' || JSON.stringify(r); })
      .api('GET', '/api/drop', null, function (d) { var it = d.items[0]; return !!it && it.kind === 'list' && it.name === 'Chores' && it.info === 'Shared with Kitchen Kindle' || JSON.stringify(d.items); })
      .api('GET', '/api/share', null, function (d) { return d.shares.length === 1 && d.shares[0].list === 'Chores' || JSON.stringify(d); })
      .kv('todo', 'lists', function (v) { return !!v && v.indexOf('Chores') >= 0 || JSON.stringify(v); })
      .api('POST', '/api/drop/stop', {});
    // stopped here: the other Kindle is told
    t.launch('todo', { list: 'Chores' })
      .until(function () { return /^To-Do Chores( · \d+ open)?$/.test(D.bar()) && !!rowOf('Shared with Kitchen Kindle'); }, 'Chores opens, shared with Kitchen Kindle')
      .tap('More')
      .tap('Stop sharing')
      .see('Stop sharing?')
      .tap('Stop sharing')
      .toast('“Chores” isn’t shared any more')
      .until(function () { return !rowOf('Shared with Kitchen Kindle'); }, 'the share row goes')
      .kernel('peer', { 'do': 'shares' }, function (r) { return r.data.length === 0 || JSON.stringify(r.data); })
      .api('POST', '/api/share/sync', {}, function (d) { return d.shares.length === 0 || JSON.stringify(d); })
      .kernel('peer', { 'do': 'close' });
    t.api('POST', '/api/settings', function () { return { deviceName: name }; }, function () { return true; });
    D.del(t, 'notify', 'shared');
    cleanup(t);
  });
})();

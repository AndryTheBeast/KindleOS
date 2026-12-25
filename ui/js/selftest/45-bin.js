/* Recently deleted (bin.js, Settings › Recently deleted): a note, a task,
 * completed tasks, an event, a sketch (with its thumbnail) and a habit (with
 * its history) go to the bin when deleted; each app's "Recently deleted"
 * button opens the page for that app alone and Back returns to the app, which
 * shows what was put back; ⋯ → Put back and Delete now; Empty (Cancel, Empty);
 * 30 days and "last day"; a thing already there isn't doubled; Settings' row and
 * Find.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Recently deleted', name, function (t) { empty(t); return fn(t); }, o); };
  var DAY = 86400000;
  // bin rows are made from data
  ST.alike('settings', /^ST /, 'a deleted item');
  // (a row from saved data is named by its list, before this file's names)
  ST.alike('settings', /^an item in (Notes|Tasks|Events|Sketches|Habits|Passes|Recipes|Decks|the list)$/, 'a deleted item');
  ST.alike('settings', /^a button on an item \(Options\)( in (Notes|Tasks|Events|Sketches|Habits))?$/, 'a deleted item’s ⋯');

  function empty(t) { return D.put(t, 'bin', 'items', []); }
  function binOf(app) { return (KOS.kv('bin').peek('items', []) || []).filter(function (e) { return !app || e.app === app; }); }
  function rowOf(title) {
    var rows = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === title) return rows[i];
    }
    return null;
  }
  function subOf(title) { var r = rowOf(title), s = r && r.querySelector('.r-sub'); return s ? ST.norm(s.textContent) : null; }
  function foot() { var b = pick({ text: 'Recently deleted' }); return b ? ST.norm(b.textContent) : ''; }
  function options(t, title) {
    return A.tapEl(t, '⋯ on ' + title, function () { return rowOf(title).querySelector('.btn-ic'); });
  }

  T('A deleted note waits in the bin; Notes’ button opens it, Put back returns it, Back shows it in Notes', function (t) {
    D.put(t, 'notes', 'items', [{ id: 'bn1', title: 'ST Shopping', body: 'Milk', tags: [], created: 1, updated: 2 }]);
    t.launch('notes')
      .ok(function () { return !pick({ text: 'Recently deleted' }); }, 'no button while nothing is deleted')
      .tap(/^ST Shopping/)
      .tap('More')
      .tap('Delete note')
      .see('ST Shopping. You can put it back from Recently deleted for 30 days.')
      .tap('Delete')
      .until(function () { return foot() === 'Recently deleted · 1'; }, 'the list ends with Recently deleted · 1')
      .ok(function () { var e = binOf('notes')[0]; return e && e.item.id === 'bn1' && e.title === 'ST Shopping' && e.item.body === 'Milk'; }, 'the note is in the bin, whole')
      .kv('notes', 'items', function (v) { return v && v.length === 0; })
      .tap('Recently deleted')
      .until(function () { return KOS.shell.current === 'settings' && D.barIs('Recently deleted Notes'); }, 'the page for Notes alone')
      .ok(function () { return /^Deleted today · 30 days left$/.test(subOf('ST Shopping') || ''); }, 'deleted today, 30 days left')
      .ok(function () { return !ST.layer().querySelector('.section-title'); }, 'no app headings when it’s for one app');
    options(t, 'ST Shopping');
    t.ok(function () { return A.same(A.menuItems(), ['Put back', 'Delete now']); }, 'Put back and Delete now')
      .tap('Put back')
      .toast('Put back in Notes')
      .see('Nothing deleted')
      .see('Deleted notes stay here for 30 days.')
      .kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].id === 'bn1' && v[0].body === 'Milk'; })
      .kv('bin', 'items', function (v) { return v && v.length === 0; })
      .back()
      .until(function () { return KOS.shell.current === 'notes' && D.titles().join('|') === 'ST Shopping'; }, 'Back: Notes shows it again')
      .ok(function () { return !pick({ text: 'Recently deleted' }); }, 'and the button is gone');
    D.put(t, 'notes', 'items', []);
  });

  T('To-Do: a deleted task and Clear completed go to the bin; Empty asks (Cancel, Empty)', function (t) {
    D.put(t, 'todo', 'items', [
      { id: 'bt1', text: 'ST Delete me', done: false, due: '', priority: 0, list: 'Personal', created: 1 },
      { id: 'bt2', text: 'ST Done one', done: true, doneAt: D.ymd(0), due: '', priority: 0, list: 'Personal', created: 2 },
      { id: 'bt3', text: 'ST Done two', done: true, doneAt: D.ymd(0), due: '', priority: 0, list: 'Personal', created: 3 }
    ]);
    t.launch('todo')
      .tap('ST Delete me')
      .tap('Delete')
      .see('“ST Delete me”. You can put it back from Recently deleted for 30 days.')
      .tap('Delete')
      .tap('Clear completed')
      .see('2 completed tasks go. You can put them back from Recently deleted for 30 days.')
      .tap('Clear')
      .until(function () { return foot() === 'Recently deleted · 3'; }, 'Recently deleted · 3')
      .ok(function () { var b = pick({ text: 'Recently deleted' }); return b.getBoundingClientRect().left - b.parentNode.getBoundingClientRect().left < 1; }, 'alone, the button starts at the list’s edge')
      .tap('Recently deleted')
      .until(function () { return D.titles().length === 3; }, 'three tasks')
      .tap('Empty')
      .see('Empty deleted tasks?')
      .see('These 3 items go for good. This can’t be undone.')
      .tap('Cancel')
      .noOverlay()
      .ok(function () { return binOf('todo').length === 3; }, 'Cancel keeps them')
      .tap('Empty')
      .tap({ text: 'Empty', 'in': '#overlay' })
      .see('Nothing deleted')
      .kv('bin', 'items', function (v) { return v && v.length === 0; })
      .back()
      .until(function () { return KOS.shell.current === 'todo' && !pick({ text: 'Recently deleted' }); }, 'back in To-Do, no button');
    D.put(t, 'todo', 'items', []);
  });

  T('Calendar, a sketch with its thumbnail, a habit with its history; Settings lists them by app; Delete now', function (t) {
    D.put(t, 'calendar', 'events', [{ id: 'be1', title: 'ST Dentist', date: D.ymd(1), time: '10:00', end: '11:00', allDay: false, repeat: 'none' }]);
    D.put(t, 'sketch', 'items', [{ id: 'bs1', title: 'ST Doodle', strokes: [], created: 1, updated: 2 }]);
    D.put(t, 'sketch', 'thumb-bs1', 'data:image/png;base64,iVBORw0KGgo=');
    D.put(t, 'habits', 'items', [{ id: 'bh1', name: 'ST Walk', icon: 'habit', target: 7, log: { '2026-12-01': 1 }, created: 1 }]);
    // the event
    t.launch('calendar', { date: D.ymd(1) })
      .tap(/^ST Dentist/)
      .tap('Delete')
      .see('“ST Dentist”. You can put it back from Recently deleted for 30 days.')
      .tap('Delete')
      .until(function () { return foot() === 'Recently deleted · 1'; }, 'Calendar’s button')
      .tap(/^Recently deleted/)
      .until(function () { return D.barIs('Recently deleted Events'); }, 'Calendar’s button opens its own')
      .back();
    // the sketch
    t.launch('sketch');
    A.tapEl(t, '⋯ on ST Doodle', function () { return rowOf('ST Doodle').querySelector('.btn-ic'); });
    t.tap('Delete')
      .see('You can put it back from Recently deleted for 30 days.')
      .tap('Delete')
      .until(function () { return foot() === 'Recently deleted · 1'; }, 'Sketch’s button')
      .ok(function () { var e = binOf('sketch')[0]; return e && e.extra && e.extra['thumb-bs1'] === 'data:image/png;base64,iVBORw0KGgo='; }, 'the thumbnail went with it');
    // the habit
    t.launch('habits')
      .tap(/^ST Walk/)
      .tap('Delete')
      .tap('Delete')
      .until(function () { return foot() === 'Recently deleted · 1'; }, 'Habits’ button')
      .tap(/^Recently deleted/)
      .until(function () { return D.barIs('Recently deleted Habits'); }, 'Habits’ button opens its own')
      .back();
    // Settings: the row, then the page with every app
    t.launch('settings')
      .until(function () { var r = rowOf('Recently deleted'); return r && /3 items/.test(r.textContent); }, 'Settings says 3 items')
      .tap('Recently deleted')
      .until(function () { return D.barIs('Recently deleted 3 items'); }, 'the page counts 3')
      .ok(function () {
        var s = [], el = ST.layer().querySelectorAll('.section-title');
        for (var i = 0; i < el.length; i++) s.push(ST.norm(el[i].textContent));
        return s.join('|') === 'Events|Sketches|Habits';
      }, 'by app: Events, Sketches, Habits')
      .see('Each one stays for 30 days, then goes for good.');
    // a row's own tap opens the same menu
    A.tapEl(t, 'the sketch', function () { return rowOf('ST Doodle'); });
    t.tap('Put back')
      .toast('Put back in Sketch')
      .kv('sketch', 'items', function (v) { return v && v.length === 1 && v[0].id === 'bs1'; })
      .kv('sketch', 'thumb-bs1', function (v) { return v === 'data:image/png;base64,iVBORw0KGgo='; });
    options(t, 'ST Walk');
    t.tap('Put back')
      .kv('habits', 'items', function (v) { return v && v[0] && v[0].name === 'ST Walk' && v[0].log['2026-12-01'] === 1; });
    options(t, 'ST Dentist');
    t.tap('Delete now')
      .see('Delete for good?')
      .see('“ST Dentist” can’t be put back after this.')
      .tap('Cancel')
      .noOverlay();
    options(t, 'ST Dentist');
    t.tap('Delete now')
      .tap({ text: 'Delete', 'in': '#overlay' })
      .see('Nothing deleted')
      .see('Deleted notes, tasks, events, journal entries, sketches, habits, passes, recipes and decks stay here for 30 days.')
      .ok(function () { return !pick('Empty'); }, 'no Empty with nothing in it')
      .kv('calendar', 'events', function (v) { return v && v.length === 0; })
      .back()
      .until(function () { var r = rowOf('Recently deleted'); return r && /Empty/.test(r.textContent); }, 'Settings says Empty');
    D.put(t, 'sketch', 'items', []);
    D.del(t, 'sketch', 'thumb-bs1');
    D.put(t, 'habits', 'items', []);
  });

  T('30 days: older ones are gone, the last day says so; a thing already back isn’t doubled; Find opens the page alone', function (t) {
    var now = Date.now();
    D.put(t, 'bin', 'items', function () {
      return [
        { id: 'x1', app: 'notes', item: { id: 'bn2', title: 'ST Last day', body: '' }, title: 'ST Last day', at: now - 29.5 * DAY },
        { id: 'x2', app: 'notes', item: { id: 'bn3', title: 'ST Too old', body: '' }, title: 'ST Too old', at: now - 31 * DAY },
        { id: 'x3', app: 'notes', item: { id: 'bn4', title: 'ST Already back', body: '' }, title: 'ST Already back', at: now - DAY }
      ];
    });
    D.put(t, 'notes', 'items', [{ id: 'bn4', title: 'ST Already back', body: 'kept', tags: [], created: 1, updated: 2 }]);
    t.launch('settings', { section: 'bin' })
      .until(function () { return D.titles().join('|') === 'ST Last day|ST Already back'; }, 'what is older than 30 days is gone')
      .ok(function () { return /^Deleted (29|30) days ago · last day$/.test(subOf('ST Last day') || ''); }, 'the last day says so')
      .ok(function () { return subOf('ST Already back') === 'Deleted yesterday · 29 days left'; }, 'yesterday, 29 days left');
    options(t, 'ST Already back');
    t.tap('Put back')
      .kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].body === 'kept'; })
      .until(function () { return D.titles().join('|') === 'ST Last day'; }, 'it left the bin');
    t.home()
      .tap({ text: 'Find', 'in': '#silk' })
      .type('Search apps, notes, tasks, events…', 'undelete')
      .until(function () { return !!rowOf('Recently deleted'); }, 'a Settings result');
    A.tapEl(t, 'the result', function () { return rowOf('Recently deleted'); });
    t.until(function () { return KOS.shell.current === 'settings' && D.barIs('Recently deleted 1 item'); }, 'the page alone')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back returns to Find');
    D.put(t, 'notes', 'items', []);
    empty(t);
  });
})();

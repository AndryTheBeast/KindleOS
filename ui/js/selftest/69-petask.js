/* Companion asks (ui/js/petask.js, shell.js openFind): the pet as a search
 * companion. With a pet around, Find's page is its page, "Ask <name>". It
 * reads a question's kind, day and people by rules ("notes from last week",
 * "what's tomorrow", "anything with Maria"), looks through the owner's own
 * things with what it read, says in one line what it found, and each row
 * opens the thing where it lives. A word's meaning comes from the
 * dictionaries of this Kindle and who somebody was from its Wikipedia pack;
 * the web and an assistant are rows to tap, never something it does by
 * itself. Spoken to, it answers. Commands stay commands. Kept to its room,
 * an egg, behind the App lock: Find as ever.
 *
 * The data is the test's own (events, tasks, notes, a journal), put back at
 * the end; the dictionary, the encyclopedia, the highlights and the books
 * read are given answers. The pet's clock is the kernel's test clock.
 * Not checked here: the portrait's pixels beside its line (the scenes and the
 * Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.pet) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, MF = ST.mf, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Companion asks', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var well = P.well, shape = P.shape, given = P.given, tidy = P.tidy;
  var FIELD = 'Ask Pip, or search everything', PLAIN = 'Search apps, notes, tasks, events\u2026';
  var KEYS = ['todo/items', 'notes/items', 'calendar/events', 'calendar/feedEvents', 'journal/entries', 'sketch/items', 'dict/recent', 'dict/saved'];
  var SET = ['pet', 'scrollMode', 'textScale', 'bigTargets', 'font'];
  var PIN = '1357';
  var ON = { quiet: false, today: true, focus: true, habits: true, journal: false, weather: true, find: true, reader: true, foot: false };
  var DAY = 86400000;

  // ------------------------------------------------------------ helpers

  function ymd(n) { return A.ymd(n); }
  function said() { var l = ST.layer().querySelector('.ask-says'); return l && l.offsetHeight ? ST.norm(l.textContent) : ''; }
  function face() { var f = ST.layer().querySelector('.ask-face'); return f && f.offsetHeight && f.querySelector('svg') ? f : null; }
  function group(name) {
    var s = ST.layer().querySelectorAll('.find-res .section-title');
    for (var i = 0; i < s.length; i++) if (ST.norm(s[i].textContent).toLowerCase() === name.toLowerCase()) return s[i].nextSibling;
    return null;
  }
  function rows(name) {
    var g = group(name), out = [];
    if (!g) return out;
    var r = g.querySelectorAll('.row');
    for (var i = 0; i < r.length; i++) out.push({ el: r[i], title: ST.norm(r[i].querySelector('.r-title').textContent), sub: r[i].querySelector('.r-sub') ? ST.norm(r[i].querySelector('.r-sub').textContent.replace(/\u00a0/g, ' ')) : '' });
    return out;
  }
  function row(name, title) {
    var l = rows(name);
    for (var i = 0; i < l.length; i++) if (title instanceof RegExp ? title.test(l[i].title) : l[i].title === title) return l[i];
    return null;
  }
  function titles(name) { return rows(name).map(function (r) { return r.title; }).join(' | '); }
  // the groups on the page, each with how many rows: "Events 2, Tasks 1"
  function found() {
    var s = ST.layer().querySelectorAll('.find-res .section-title'), out = [];
    for (var i = 0; i < s.length; i++) out.push(ST.norm(s[i].textContent) + ' ' + s[i].nextSibling.querySelectorAll('.row').length);
    return out.join(', ');
  }
  function fresh(t) { return t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.changed(); KOS.pet.ask(function () { done(); }); }); }
  function openAsk(t) {
    return t.home().tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask Pip' || KOS.shell.current + ': ' + D.bar(); }, 'the page is \u201cAsk Pip\u201d', 8000);
  }
  // typed, and its line read: want is the whole line, or what it must match
  // (its answer to THIS question: the page says which one its rows answer, .find-res[data-q].
  // On the Kindle "small words find nothing" looked at the rows of the question before, 27 Dec 2026)
  function answers(text) { var r = ST.layer().querySelector('.find-res'); return !!r && r.getAttribute('data-q') === text; }
  function ask(t, text, want, groups, field) {
    t.type(field || FIELD, text)
      .until(function () {
        var s = said();
        if (!answers(text)) return 'the page still answers \u201c' + ((ST.layer().querySelector('.find-res') || document.body).getAttribute('data-q') || '') + '\u201d';
        return (want instanceof RegExp ? want.test(s) : s === want) || '\u201c' + s + '\u201d';
      }, '\u201c' + text + '\u201d: ' + want, 9000);
    if (groups !== undefined) t.ok(function () { return found() === groups || found(); }, 'under it: ' + (groups || 'nothing'));
    return t;
  }
  function tapRow(t, name, title, what) {
    return A.tapEl(t, what || 'the row \u201c' + title + '\u201d under ' + name, function () { var r = row(name, title); return r && r.el; });
  }
  function online(t, on) {
    return t['do']('Wi-Fi is ' + (on ? 'there' : 'not there'), function () { KOS.shell.status = KOS.shell.status || {}; KOS.shell.status.online = on; });
  }
  function body() { return ST.layer().querySelector('.body'); }
  // a field of the page on top holds these words (a task's editor, a day of the journal)
  function written(re) {
    var f = ST.layer().querySelectorAll('input, textarea');
    for (var i = 0; i < f.length; i++) if (re.test(f[i].value)) return true;
    return f.length + ' fields, none with ' + re;
  }
  // a PIN and locked apps, straight through the kernel; and none again
  function lock(t, apps) {
    return t.step('lock ' + apps.join(', '), function (d) {
      KOS.post('/api/applock/pin', { pin: PIN }, function (err) {
        if (err) return d('pin: ' + err.message);
        KOS.post('/api/applock/apps', { pin: PIN, apps: apps }, function (e2, out) {
          if (e2) return d('apps: ' + e2.message);
          // (the PIN is known first: the settings tell who watches, as Settings \u203a App lock does)
          KOS.appLock.refresh(function () { KOS.settings.apply({ appLock: { apps: out.apps } }); d(); });
        });
      });
    });
  }
  function unlock(t) {
    return t.step('the App lock is off', function (d) {
      KOS.post('/api/applock/off', { pin: PIN }, function () {
        KOS.appLock.refresh(function () { KOS.settings.apply({ appLock: { apps: [] } }); d(); });
      });
    });
  }
  // who can be asked: none, or Claude
  function ways(t, l) {
    K.fake(t, '/api/ask', null, { ways: l, langs: [] });
    return t.step('who can be asked is read again', function (done) { KOS.ask.look(function () {}); setTimeout(done, 400); });
  }

  var now = Date.now();
  var EVENTS = [
    { id: 'pa-e1', title: 'Lunch with Maria', date: ymd(1), time: '13:00', end: '14:00', repeat: 'none', location: 'The quay', notes: '' },
    { id: 'pa-e2', title: 'Choir', date: ymd(-13), time: '19:00', end: '20:00', repeat: 'weekly', location: '', notes: '' },
    { id: 'pa-e3', title: 'Paint the fence', date: ymd(-1), time: '', allDay: true, repeat: 'none', location: '', notes: '' },
    { id: 'pa-e4', title: 'Maria\u2019s birthday', date: ymd(40), time: '', allDay: true, repeat: 'yearly', location: '', notes: '' }];
  var TASKS = [
    { id: 'pa-t1', text: 'Buy paint', done: false, due: ymd(1), priority: 0, list: 'Personal', created: now },
    { id: 'pa-t2', text: 'Pay the rent', done: false, due: ymd(-2), priority: 0, list: 'Personal', created: now },
    { id: 'pa-t3', text: 'Post the letter', done: true, doneAt: ymd(-1), due: ymd(-1), priority: 0, list: 'Personal', created: now },
    { id: 'pa-t4', text: 'Water the plants', done: false, due: ymd(0), priority: 0, list: 'Personal', created: now },
    { id: 'pa-t5', text: 'Sort the paint tins', done: false, due: '', priority: 0, list: 'Personal', created: now }];
  var NOTES = [
    { id: 'pa-n1', title: 'Paint colours', body: 'Ochre for the hall, and a tin of white for the fence.', pinned: false, tags: [], created: now - DAY, updated: now - DAY },
    { id: 'pa-n2', title: 'Books to read', body: 'The one Maria lent me about lighthouses.', pinned: false, tags: [], created: now - 40 * DAY, updated: now - 40 * DAY }];
  var JOURNAL = {};
  JOURNAL[ymd(-1)] = { text: 'Painted the fence with Maria. Tired and glad.', mood: 4 };
  JOURNAL[ymd(-9)] = { text: 'Rain all day. Read by the window.', mood: 3 };

  function seed(t) {
    unlock(t); // (a test that failed half way may have left it)
    K.save(t, KEYS, SET);
    K.put(t, 'calendar', 'events', EVENTS);
    K.put(t, 'calendar', 'feedEvents', []);
    K.put(t, 'todo', 'items', TASKS);
    K.put(t, 'notes', 'items', NOTES);
    K.put(t, 'journal', 'entries', JOURNAL);
    K.put(t, 'sketch', 'items', []);
    K.put(t, 'dict', 'recent', []);
    K.put(t, 'dict', 'saved', []);
    K.set(t, { pet: ON, scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' });
    t['do']('nothing kept of an earlier question', function () { KOS.petask.forget(); KOS.highlightsUtil.forgetFound(); });
    // (no Wi-Fi and nobody to ask, unless a test says so: the rows "Elsewhere" are one test's own)
    online(t, false);
    return ways(t, []);
  }
  function done(t) {
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    unlock(t);
    K.unfake(t);
    online(t, false);
    t.home();
    K.restore(t);
    t.step('who can be asked, as it is', function (d) { KOS.ask.look(function () {}); setTimeout(d, 300); });
    return tidy(t);
  }

  // ------------------------------------------------------------ the rules

  T('The rules read a question without a screen: its kind, its day or stretch of days, somebody, what is due and what is done; a job is no question, and plain words are Find\u2019s', function (t) {
    // Wednesday, 16 December 2026; the week begins on Monday
    var at = new Date(2026, 11, 16, 10, 30), R = function (s) { return KOS.petask.parse(s, at, 1); };
    function is(text, want) {
      t.ok(function () {
        var q = R(text), got = q ? [(q.kinds || []).join('+') || '-', (q.from || '-') + (q.to !== q.from ? '..' + q.to : ''), q.words || '-'].join(' | ') + (q.agenda ? ' | agenda' : '') + (q.due ? ' | due' : '') + (q.done ? ' | done' : '') + (q.who ? ' | with ' + q.who : '') : 'null';
        return got === want || '\u201c' + text + '\u201d read as: ' + got;
      }, '\u201c' + text + '\u201d is ' + want);
    }
    is('what\u2019s tomorrow', 'Events+Tasks | 2026-12-17 | - | agenda');
    is('What is on today?', 'Events+Tasks | 2026-12-16 | - | agenda');
    is('yesterday', 'Events+Tasks+Journal+Notes | 2026-12-15 | - | agenda');
    is('this week', 'Events+Tasks | 2026-12-14..2026-12-20 | - | agenda');
    is('next week', 'Events+Tasks | 2026-12-21..2026-12-27 | - | agenda');
    is('last week', 'Events+Tasks+Journal+Notes | 2026-12-07..2026-12-13 | - | agenda');
    is('notes from last week', 'Notes | 2026-12-07..2026-12-13 | -');
    is('my notes about paint', 'Notes | - | paint');
    is('tasks due', 'Tasks | - | - | due');
    is('what is due this week', 'Tasks | 2026-12-14..2026-12-20 | - | due');
    is('what did I finish yesterday', 'Tasks | 2026-12-15 | - | done');
    is('what did I write last month', 'Journal+Notes | 2026-11-01..2026-11-30 | -');
    is('events on friday', 'Events | 2026-12-18 | -');
    is('what did I do on friday', 'Events+Tasks+Journal+Notes | 2026-12-11 | - | agenda');
    is('next friday', 'Events+Tasks | 2026-12-18 | - | agenda');
    is('last wednesday', 'Events+Tasks+Journal+Notes | 2026-12-09 | - | agenda');
    is('highlights in november', 'Highlights | 2026-11-01..2026-11-30 | -');
    is('events in january', 'Events | 2027-01-01..2027-01-31 | -');
    is('journal 3 march', 'Journal | 2026-03-03 | -');
    is('notes on friday', 'Notes | 2026-12-11 | -');
    is('tasks in february', 'Tasks | 2027-02-01..2027-02-28 | -');
    is('what did I write on 3 march', 'Journal+Notes | 2026-03-03 | -');
    is('events on march 3, 2025', 'Events | 2025-03-03 | -');
    is('notes from 2019', 'Notes | 2019-01-01..2019-12-31 | -');
    is('events 2026-12-24', 'Events | 2026-12-24 | -');
    is('the day after tomorrow', 'Events+Tasks | 2026-12-18 | - | agenda');
    is('the last 3 days', 'Events+Tasks+Journal+Notes | 2026-12-13..2026-12-16 | - | agenda');
    is('this weekend', 'Events+Tasks | 2026-12-19..2026-12-20 | - | agenda');
    is('this month', 'Events+Tasks | 2026-12-01..2026-12-31 | - | agenda');
    is('next year', 'Events+Tasks | 2027-01-01..2027-12-31 | - | agenda');
    is('anything with maria', '- | - | maria | with maria');
    is('events with Maria next week', 'Events | 2026-12-21..2026-12-27 | maria | with maria');
    is('dentist tomorrow', '- | 2026-12-17 | dentist');
    is('books I read last week', 'Books | 2026-12-07..2026-12-13 | -');
    is('recipes', 'Recipes | - | -');
    // (a day that is none is no day; a month's name that is a word is a word)
    is('events on 31 june', 'Events | - | 31 june');
    is('notes about the long march', 'Notes | - | long march');
    is('what may I plant', 'null');
    // a job is the commands' and the model's; plain words are Find's
    is('remind me to call mum friday', 'null');
    is('add milk', 'null');
    is('task buy milk friday', 'null');
    is('timer 10', 'null');
    is('paint', 'null');
    is('the old harbour', 'null');
    // called by its name, whatever it is, at the start or the end; a name that is itself a kind stays in the question
    function named(text, name, want) {
      t.ok(function () {
        var q = KOS.petask.parse(text, at, 1, name), got = q ? [(q.kinds || []).join('+') || '-', (q.from || '-'), q.words || '-'].join(' | ') : 'null';
        return got === want || '\u201c' + text + '\u201d to ' + name + ' read as: ' + got;
      }, '\u201c' + text + '\u201d, to a pet called ' + name + ', is ' + want);
    }
    named('Mo, what\u2019s tomorrow?', 'Mo', 'Events+Tasks | 2026-12-17 | -');
    named('notes about paint mo', 'Mo', 'Notes | - | paint');
    named('hey mo mo notes about paint', 'Mo Mo', 'Notes | - | paint');
    named('companion, tasks due', 'Mo', 'Tasks | - | -');
    named('pip notes about paint', 'Mo', 'Notes | - | pip paint');
    named('notes about paint', 'Notes', 'Notes | - | paint');
    named('may, events in january', 'May', 'Events | 2027-01-01 | -');
    t.ok(function () { var s = KOS.petask.subject('Mo, what does quay mean?', 'Mo'); return !!s && s.kind === 'define' && s.what === 'quay' || JSON.stringify(s); }, 'a meaning asked of Mo is the word\u2019s, without its name')
      .ok(function () { var x = KOS.petask.talk('mo', { name: 'Mo', kindName: 'Fox' }); return !!x && /^Hello/.test(x.text) || JSON.stringify(x); }, 'its name and nothing more is a hello');
    return t;
  });

  // ------------------------------------------------------------ the page

  T('Find\u2019s page is \u201cAsk Pip\u201d when a pet is around: its title, its field, what can be asked; Find as ever for nobody, an egg, Quiet, its switch off and behind the App lock; switched on again it is back', function (t) {
    seed(t);
    given(t, null);
    fresh(t);
    t.home().tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find' && D.bar() === 'Find' || D.bar(); }, 'nobody: the page is Find', 8000)
      .see('Find anything')
      .type(PLAIN, 'paint')
      .until(function () { return !!row('Notes', 'Paint colours') || found(); }, 'and finds as ever', 8000)
      .ok(function () { return said() === '' || 'a line: ' + said(); }, 'with no line of anybody');
    // an egg does not answer yet
    given(t, { kind: 'fox', name: 'Pip' });
    fresh(t);
    t.home().tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find' && D.bar() === 'Find' || D.bar(); }, 'an egg: the page is Find', 8000);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    openAsk(t)
      .see('Ask Pip')
      .ok(function () { var e = ST.layer().querySelector('.empty'); return !!e && /Your notes, tasks, events, journal, highlights and books, by a word, a kind or a day/.test(e.textContent.replace(/\u00a0/g, ' ')) || (e ? e.textContent : 'no empty state'); }, 'it says what can be asked')
      .ok(function () { var q = ST.layer().querySelector('.search input'); return q && q.getAttribute('placeholder') === FIELD && q.getAttribute('aria-label') === FIELD || (q && q.getAttribute('placeholder')); }, 'the field says \u201c' + FIELD + '\u201d')
      .ok(function () { return said() === '' || said(); }, 'it says nothing before it is asked')
      .until(function () { var e = ST.layer().querySelector('.empty .e-pet svg'); return !!e && ST.icBox(e).width > 40 || 'no picture'; }, 'the pet itself stands where an empty page has its icon', 6000)
      .ok(function () {
        // (a picture's box by ST.icBox: the Kindle's browser answers with what is drawn in it, 82 x 105 of a fox in its 115 x 126)
        var e = ST.layer().querySelector('.empty .e-pet').getBoundingClientRect(), s = ST.icBox(ST.layer().querySelector('.empty .e-pet svg')), b = ST.layer().querySelector('.empty').getBoundingClientRect();
        return Math.abs((s.left + s.right) / 2 - (b.left + b.right) / 2) <= 1 && Math.abs(s.width - e.width) <= 1.5 && Math.abs(s.height - e.height) <= 1.5 || 'picture ' + [s.left, s.right, s.width, s.height].join(' ') + ' in a place of ' + [e.width, e.height].join(' ') + ', page ' + [b.left, b.right].join(' ');
      }, 'in the middle of the page, and filling the place kept for it')
      .ok(function () { var b = body(); return b.scrollHeight <= b.clientHeight + 1 || 'the page is ' + b.scrollHeight + ' high in a place of ' + b.clientHeight; }, 'and the page with nothing typed fits above the keyboard: nothing to scroll');
    ask(t, 'p', '', '');
    t.see('Ask Pip');
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1')
      .until(function () { return !!face() || 'no portrait'; }, 'its portrait stands beside its line', 6000)
      .ok(function () { var f = face().getBoundingClientRect(), l = ST.layer().querySelector('.ask-line').getBoundingClientRect(); return f.right <= l.left && Math.abs((f.top + f.bottom) / 2 - (l.top + l.bottom) / 2) <= 1.5 || 'face ' + f.top + '\u2013' + f.bottom + ', line ' + l.top + '\u2013' + l.bottom; }, 'the line stands in the middle of the portrait\u2019s height');
    // its switch, while the page is open: the page follows
    K.set(t, { pet: { find: false } });
    t.until(function () { return D.bar() === 'Find' && said() === '' || D.bar() + ': ' + said(); }, 'its switch off: the page is Find again, without its line', 8000)
      .ok(function () { return !!row('Notes', 'Paint colours') || found(); }, 'and the same words are looked for as Find does');
    K.set(t, { pet: { find: true } });
    t.until(function () { return D.bar() === 'Ask Pip' || D.bar(); }, 'on again: Ask Pip', 8000);
    K.set(t, { pet: { quiet: true } });
    t.until(function () { return D.bar() === 'Find' || D.bar(); }, 'Quiet: Find', 8000);
    K.set(t, { pet: { quiet: false } });
    t.until(function () { return D.bar() === 'Ask Pip' || D.bar(); }, 'no longer Quiet: Ask Pip', 8000);
    // behind the App lock the Companion is nobody's business
    lock(t, ['pet']);
    t.until(function () { return D.bar() === 'Find' || D.bar(); }, 'a Companion that asks for the PIN: Find', 8000);
    unlock(t);
    t.until(function () { return D.bar() === 'Ask Pip' || D.bar(); }, 'the lock off: Ask Pip', 8000);
    return done(t);
  });

  // ------------------------------------------------------------ what is on

  T('What is on: tomorrow, today, yesterday, a week; what is due and what was done; each row says its day and opens the thing where it lives, and Back is the answer again', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    openAsk(t);
    ask(t, 'what\u2019s tomorrow', 'Tomorrow: 2 events and 1 task due.', 'Events 2, Tasks 1')
      .ok(function () { return titles('Events') === 'Lunch with Maria | Choir' || titles('Events'); }, 'tomorrow\u2019s events by their hour: the one that repeats every week is among them')
      .ok(function () { var r = row('Events', 'Choir'); return /^Tomorrow \u00b7 19:00 \u2013 20:00 \u00b7 Every week$/.test(r.sub) || r.sub; }, 'the repeating one says tomorrow, not the day it began')
      .ok(function () { return titles('Tasks') === 'Buy paint' || titles('Tasks'); }, 'and the task due then (not the overdue one: that is today\u2019s)');
    tapRow(t, 'Events', 'Choir');
    K.isApp(t, 'calendar')
      .see('Choir')
      .back()
      .until(function () { return KOS.shell.current === '__find' && said() === 'Tomorrow: 2 events and 1 task due.' || KOS.shell.current + ': ' + said(); }, 'Back: its answer is there again', 8000);
    ask(t, 'today', 'Today: 2 tasks due.', 'Tasks 2')
      .ok(function () { return titles('Tasks') === 'Pay the rent | Water the plants' || titles('Tasks'); }, 'today has what is overdue too, the oldest first');
    ask(t, 'yesterday', 'Yesterday: 1 event, 1 task, 1 note and 1 journal entry.', 'Events 1, Tasks 1, Notes 1, Journal 1')
      .ok(function () { return titles('Events') === 'Paint the fence' && titles('Tasks') === 'Post the letter' && titles('Notes') === 'Paint colours' || found(); }, 'a day that is over: what was on, what was to do, what was written');
    tapRow(t, 'Journal', /./);
    K.isApp(t, 'journal')
      .until(function () { return written(/^Painted the fence with Maria/); }, 'the Journal, on yesterday\u2019s entry', 8000)
      .back()
      .until(function () { return KOS.shell.current === '__find' && said() === 'Yesterday: 1 event, 1 task, 1 note and 1 journal entry.' || KOS.shell.current + ': ' + said(); }, 'one Back from that day is the answer again', 8000);
    ask(t, 'what is due?', 'I found 2 tasks due.', 'Tasks 2');
    ask(t, 'what did I finish yesterday', 'Yesterday: 1 task done.', 'Tasks 1')
      .ok(function () { var r = row('Tasks', 'Post the letter'); return !!r && r.sub === 'Done' || found(); }, 'the one ticked yesterday');
    tapRow(t, 'Tasks', 'Post the letter');
    K.isApp(t, 'todo')
      .until(function () { return written(/^Post the letter$/); }, 'To-Do, on that task', 8000)
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back from the task', 8000);
    ask(t, 'next year', /^Next year: (\d+ events\. Here are the first 20|\d+ events and \d tasks? due\. Here are the first 20 events)\.$/)
      .ok(function () { return rows('Events').length === 20 || rows('Events').length + ' rows'; }, 'a year of a weekly evening: twenty rows, the rest counted');
    ask(t, 'the day after tomorrow', 'The day after tomorrow: nothing planned, and nothing due.', '');
    ask(t, 'what did I do on 1 january 2020', 'On 1 January 2020: nothing in your calendar, tasks, journal or notes.', '');
    return done(t);
  });

  // ------------------------------------------------------------ by kind, word and person

  T('By a kind, a word, a day and somebody: notes, tasks, events, the journal, highlights and the books read; none says so; more than twenty are counted and the first twenty shown, to the last row by finger and page by page', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    K.fake(t, '/api/highlights/list', null, [
      { id: 'h1', book: 'Walden', text: 'The lamp of the mind burns longest in a quiet house.', note: '', kind: 'highlight', added: now - DAY },
      { id: 'h2', book: 'Walden', text: 'A pond is the eye of the earth.', note: 'for Maria', kind: 'highlight', added: now - 30 * DAY }]);
    K.fake(t, '/api/reading', null, { books: [{ path: 'documents/Walden.epub', title: 'Walden', author: 'Henry David Thoreau', percent: 40, lastRead: now - DAY, source: 'kindleos' }],
      finished: [{ path: 'documents/Old.epub', title: 'An Old Book', author: 'A. Writer', percent: 100, lastRead: now - 60 * DAY, source: 'kindleos' }], days: [], sources: [] });
    openAsk(t);
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1')
      .ok(function () { var r = row('Notes', 'Paint colours'); return /Ochre for the hall/.test(r.sub) || r.sub; }, 'the note says how it begins');
    tapRow(t, 'Notes', 'Paint colours');
    K.isApp(t, 'notes')
      .see(/Ochre for the hall/)
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back from the note', 8000);
    ask(t, 'tasks about paint', 'I found 2 tasks about \u201cpaint\u201d.', 'Tasks 2')
      .ok(function () { return titles('Tasks') === 'Buy paint | Sort the paint tins' || titles('Tasks'); }, 'the one with a day first, the one without after it');
    ask(t, 'anything with maria', 'I found 2 events, 1 note, 1 journal entry and 1 highlight with Maria.', 'Events 2, Notes 1, Journal 1, Highlights 1')
      .ok(function () { return titles('Events') === 'Lunch with Maria | Maria\u2019s birthday' || titles('Events'); }, 'what is to come, the nearest first');
    ask(t, 'what did I write yesterday', 'Yesterday: 1 note and 1 journal entry.', 'Notes 1, Journal 1')
      .ok(function () { var r = row('Notes', 'Paint colours'); return /^Yesterday \u00b7 /.test(r.sub) || r.sub; }, 'a note asked for by its day says the day first');
    ask(t, 'notes from 2019', 'In 2019: no notes.', '');
    ask(t, 'journal about rain', 'I found 1 journal entry about \u201crain\u201d.', 'Journal 1');
    ask(t, 'highlights about lamp', 'I found 1 highlight about \u201clamp\u201d.', 'Highlights 1');
    ask(t, 'highlights from yesterday', 'Yesterday: 1 highlight.', 'Highlights 1')
      .ok(function () { var r = row('Highlights', 'Walden'); return /^Yesterday \u00b7 The lamp of the mind/.test(r.sub) || r.sub; }, 'the one marked yesterday, with its day');
    ask(t, 'books I read yesterday', 'Yesterday: 1 book.', 'Books 1')
      .ok(function () { var r = row('Books', 'Walden'); return /^Yesterday \u00b7 40% \u00b7 Henry David Thoreau$/.test(r.sub) || r.sub; }, 'the book last read then: its day, how far, by whom');
    ask(t, 'events about paints', 'I found 1 event about \u201cpaints\u201d.', 'Events 1');
    ask(t, 'tasks about zebra', 'No tasks about \u201czebra\u201d.', '');
    // more than fits: 25 notes
    var many = NOTES.slice(0);
    for (var i = 1; i <= 25; i++) many.push({ id: 'pa-m' + i, title: 'Meter reading ' + i, body: 'The meter reads ' + (4500 + i) + '.', pinned: false, tags: [], created: now - i * 3600000, updated: now - i * 3600000 });
    K.put(t, 'notes', 'items', many);
    ask(t, 'notes about meter', 'I found 25 notes about \u201cmeter\u201d. Here are the first 20.', 'Notes 20')
      .ok(function () { var l = rows('Notes'); return l[0].title === 'Meter reading 1' && l[19].title === 'Meter reading 20' || l[0].title + ' \u2026 ' + l[19].title; }, 'the newest first');
    function lastSeen() {
      var l = rows('Notes'), r = l[l.length - 1].el.getBoundingClientRect(), sb = body().getBoundingClientRect(), low = sb.bottom, chip = ST.layer().querySelector('.pager');
      if (chip && chip.offsetHeight) low = Math.min(low, chip.getBoundingClientRect().top);
      return r.bottom <= low + 1 && r.top >= sb.top - 1 || 'its last row at ' + Math.round(r.top) + '\u2013' + Math.round(r.bottom) + ', the page shows ' + Math.round(sb.top) + '\u2013' + Math.round(low);
    }
    // page by page, as a finger does it: the button, until it is grey
    t.step('page by page to the last', function (d) {
      var n = 0;
      (function turn() {
        var b = ST.layer().querySelector('.pager button[aria-label="Next page"]');
        if (!b || b.disabled || n++ > 40) return d(b ? null : 'twenty rows and no page buttons');
        b.click();
        setTimeout(turn, 160);
      })();
    })
      .ok(lastSeen, 'page by page: the twentieth row is whole on the last page');
    MF.scrolling(t, 'finger');
    t.wait(600)
      .step('by finger to the end', function (d) { var b = body(); b.scrollTop = b.scrollHeight; setTimeout(d, 400); })
      .ok(lastSeen, 'by finger: the twentieth row is whole at the end');
    return done(t);
  });

  // ------------------------------------------------------------ a word's meaning, who somebody was

  T('A word\u2019s meaning comes from the dictionaries of this Kindle and who somebody was from its Wikipedia pack, each said and each opening there; a word no dictionary has says so and offers the Dictionary; a word that is in your things is not looked up', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    var QUAY = { q: 'quay', packs: 1, results: [{ from: 'en', name: 'English', lang: 'en', entries: [{ w: 'quay', p: '/ki\u02d0/', s: [{ g: 'a wall by the water where boats are tied up' }] }] }] };
    K.fake(t, '/api/dict/lookup?q=quay', null, QUAY);
    K.fake(t, '/api/dict/lookup?q=zzyzx', null, { q: 'zzyzx', packs: 1, results: [] });
    K.fake(t, '/api/dict/lookup?q=lovelace', null, { q: 'lovelace', packs: 1, results: [] });
    K.fake(t, '/api/wiki/search?lang=en&q=ada%20lovelace&offline=1', null, { lang: 'en', offline: true, results: [
      { title: 'Ada Lovelace', description: 'English mathematician and writer', excerpt: '' }, { title: 'Lovelace (crater)', description: 'Crater on the Moon', excerpt: '' }] });
    K.fake(t, '/api/wiki/search?lang=en&q=nobody%20at%20all&offline=1', null, { lang: 'en', offline: true, results: [] });
    openAsk(t);
    ask(t, 'what does quay mean?', '\u201cquay\u201d, from the dictionary on this Kindle.')
      .ok(function () { var r = row('Dictionary', /^quay/); return !!r && r.sub === 'a wall by the water where boats are tied up' || found(); }, 'its meaning stands under Dictionary')
      .ok(function () { return !!row('Events', 'Lunch with Maria') || found(); }, 'and your own things that have the word come first (the lunch is at the quay)');
    tapRow(t, 'Dictionary', /^quay/);
    K.isApp(t, 'dict')
      .see(/a wall by the water where boats are tied up/)
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back from the Dictionary', 8000);
    ask(t, 'what does zzyzx mean', 'No dictionary on this Kindle has \u201czzyzx\u201d.', 'Elsewhere 1')
      .ok(function () { var r = row('Elsewhere', 'Look it up in the Dictionary'); return !!r && /Wiktionary/.test(r.sub) || found(); }, 'the Dictionary is offered, which asks Wiktionary');
    // in a command's words: the command's own row, and the meaning under it
    ask(t, 'define zzyzx', 'No dictionary on this Kindle has \u201czzyzx\u201d.', 'Do 1')
      .ok(function () { return !!row('Do', 'Look up \u201czzyzx\u201d in the Dictionary') || titles('Do'); }, '\u201cdefine \u2026\u201d keeps its row');
    ask(t, 'define quay', '\u201cquay\u201d, from the dictionary on this Kindle.')
      .ok(function () { return !!row('Do', 'Look up \u201cquay\u201d in the Dictionary') && !!row('Dictionary', /^quay/) || found(); }, 'and with a meaning on this Kindle, both');
    ask(t, 'who was ada lovelace', 'From the Wikipedia pack on this Kindle.', 'Wikipedia 2')
      .ok(function () { var r = row('Wikipedia', 'Ada Lovelace'); return !!r && r.sub === 'English mathematician and writer' || found(); }, 'who she was, as the pack says it');
    tapRow(t, 'Wikipedia', 'Ada Lovelace');
    K.isApp(t, 'wiki')
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back from Wikipedia', 8000);
    ask(t, 'who is nobody at all', 'Nothing about \u201cnobody at all\u201d in your things.', '');
    // a word alone: in your things, it is not looked up; nowhere, the dictionary is asked quietly
    MF.mark(t, 'look', 'GET', /^\/api\/dict\/lookup/);
    ask(t, 'fence', '\u201cfence\u201d: 1 note, 1 event and 1 journal entry.', 'Notes 1, Events 1, Journal 1');
    MF.noMore(t, 'look', 'GET', /^\/api\/dict\/lookup/, 'a word that is in your things');
    ask(t, 'quay', '\u201cquay\u201d: 1 event and 1 word you looked up.')
      .ok(function () { return found() === 'Events 1, Dictionary 1' || found(); }, 'the word looked up a moment ago is one of your things now');
    K.put(t, 'calendar', 'events', []);
    K.put(t, 'dict', 'recent', []);
    ask(t, 'zzyzx', 'Nothing about \u201czzyzx\u201d in your things.', '');
    ask(t, 'quay', '\u201cquay\u201d, from the dictionary on this Kindle.', 'Dictionary 1');
    return done(t);
  });

  // ------------------------------------------------------------ the web, and an assistant

  T('The web and an assistant are rows to tap, after everything of this Kindle: none without Wi-Fi and with nobody to ask; \u201cSearch the web\u201d opens the Browser; \u201cShall I ask Claude?\u201d writes the words into its field and sends nothing; none in the Kids profile', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    online(t, false);
    ways(t, []);
    openAsk(t);
    ask(t, 'the tide tables', 'Nothing about \u201cthe tide tables\u201d in your things.', '');
    online(t, true);
    ask(t, 'tide tables for port erin', 'Nothing about \u201ctide tables for port erin\u201d in your things.', KOS.apps.get('web') ? 'Elsewhere 1' : '')
      .ok(function () { var r = row('Elsewhere', 'Search the web'); return !KOS.apps.get('web') || !!r && /your words go to the search engine/.test(r.sub) || found(); }, 'with Wi-Fi: the web, and it says that the words go out');
    online(t, false);
    // (paired with the stand-in, so that Claude's page has its field)
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    ways(t, [{ id: 'claude', name: 'Claude', to: 'your computer' }]);
    MF.mark(t, 'sent', 'POST', /^\/api\/(claude\/b\/chat|ask|ai\/)/);
    ask(t, 'why is the sea salty', 'Nothing about \u201cwhy is the sea salty\u201d in your things.', 'Elsewhere 1')
      .ok(function () { var r = row('Elsewhere', 'Shall I ask Claude?'); return !!r && /written there, sent when you say so/.test(r.sub) || found(); }, 'with an assistant: \u201cShall I ask Claude?\u201d');
    tapRow(t, 'Elsewhere', 'Shall I ask Claude?');
    K.isApp(t, 'claude')
      .until(function () { var ta = ST.layer().querySelector('.composer textarea'); return ta && ta.offsetWidth > 0 && ta.value === 'why is the sea salty' || (ta ? ta.value : 'no field'); }, 'Claude\u2019s page, with the words written in its field', 12000)
      .wait(1200);
    MF.noMore(t, 'sent', 'POST', /^\/api\/(claude\/b\/chat|ask|ai\/)/, 'nothing is sent before Send is tapped');
    t.back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back: the answer page', 8000)
      .api('POST', '/api/claude/unpair', {}, function () { return true; });
    // a job has neither row, nor has a question about your own things: those words are nothing for a search engine
    online(t, true);
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1');
    ask(t, 'what\u2019s tomorrow', 'Tomorrow: 2 events and 1 task due.', 'Events 2, Tasks 1');
    ask(t, 'timer 10', 'Shall I? One tap on it, and it is done.', 'Do 1');
    return done(t);
  });

  // ------------------------------------------------------------ spoken to, and things to do

  T('Spoken to, it answers: hello, how it is (well, hungry), thanks, who it is, how old, what it can do, the time; by its name too; asleep it says so and looking still works; \u201cgood morning\u201d is today with a greeting; commands and sums stay what they are', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    fresh(t);
    openAsk(t);
    ask(t, 'hello', 'Hello! I am well.', '');
    ask(t, 'How are you?', 'I am well. Day 4 together.', '');
    ask(t, 'pip, how are you', 'I am well. Day 4 together.', '');
    ask(t, 'Pip, notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1');
    ask(t, 'what is due, pip?', 'I found 2 tasks due.', 'Tasks 2');
    ask(t, 'pip', 'Hello! I am well.', '');
    ask(t, 'thank you', 'Any time.', '');
    ask(t, 'who are you', 'I am Pip, your fox. I live on this Kindle and look through your things with you.', '');
    ask(t, 'how old are you', 'I hatched 3 days ago. Day 4 together.', '');
    ask(t, 'what can you do', /^Ask for your notes, tasks, events, journal, highlights and books by a word, a kind or a day/, '');
    ask(t, 'what time is it', /^It is \w+day, \d+ \w+, \d\d?:\d\d/, '');
    ask(t, 'I love you', 'And I like being here with you.', '');
    ask(t, 'good morning', 'Good morning! Today: 2 tasks due.', 'Tasks 2');
    // commands and sums
    ask(t, '12*7', 'That makes 84.', 'Do 1');
    ask(t, 'task buy milk friday', 'Shall I? One tap on it, and it is done.', 'Do 1')
      .ok(function () { return !!row('Do', /^Add the task \u201cBuy milk\u201d$/) || titles('Do'); }, '\u201ctask \u2026 friday\u201d is the command, not a question about tasks on Friday');
    // hungry: it says so when asked (and asks for nothing by itself)
    shape(t, 'it is hungry', function (v, n) { well(v, n); v.food = 8; });
    fresh(t);
    ask(t, 'how are you', 'I am hungry. Day 4 together.', '');
    ask(t, 'do you want anything', 'A bite would be nice, when you are in my room.', '');
    // asleep at night
    shape(t, 'it is night, and it sleeps', function (v, n) { well(v, n); v.seen = v.touched = n - 3 * 3600000; }, '23:40');
    fresh(t);
    ask(t, 'hello', 'Zzz\u2026 Pip is asleep, and answers in the morning. Looking for things works all the same.', '');
    ask(t, 'what can you do', /^Ask for your notes/, '');
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1');
    return done(t);
  });

  // ------------------------------------------------------------ odd ones

  T('Odd ones: what a locked app holds is neither shown nor counted; a child\u2019s Kindle has no web and nobody to ask; thirty questions leave nothing behind; a long question, signs and nothing but spaces do no harm; at the largest text in Mono the line is whole', function (t) {
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    online(t, true);
    ways(t, [{ id: 'claude', name: 'Claude', to: 'your computer' }]);
    openAsk(t);
    // thirty questions: nothing grows
    var nodes = 0, eyes = 0;
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.');
    t['do']('counted', function () { nodes = document.getElementsByTagName('*').length; eyes = KOS.pet.kept(); });
    for (var i = 0; i < 30; i++) ask(t, i % 2 ? 'notes about paint' : 'what does word' + i + ' mean', i % 2 ? 'I found 1 note about \u201cpaint\u201d.' : /word\d+/);
    t.ok(function () { var n = document.getElementsByTagName('*').length; return n <= nodes + 4 || nodes + ' elements before, ' + n + ' after thirty questions'; }, 'thirty questions later the page holds no more than after the first')
      .ok(function () { return KOS.pet.kept() <= eyes + 1 || eyes + ' watched before, ' + KOS.pet.kept() + ' after'; }, 'and nobody more watches the pet')
      .ok(function () { return KOS.petask.kept() <= 24 || KOS.petask.kept() + ' answers kept'; }, 'of the answers looked up, the last two dozen are kept and no more');
    // long, odd and empty
    ask(t, new Array(40).join('lorem ') + 'ipsum', /^Nothing about \u201c/);
    ask(t, '(.*)+[', /^Nothing about \u201c\(\.\*\)\+\[\u201d in your things\.$/);
    ask(t, '     ', '', '');
    ask(t, '\ud83d\ude00\ud83d\ude00', /^Nothing about/);
    K.noErrors(t);
    // the largest text, Mono: the line wraps, and is whole
    K.set(t, { textScale: 1.4, font: 'mono' });
    t.wait(900);
    openAsk(t);
    ask(t, 'anything with maria', 'I found 2 events, 1 note and 1 journal entry with Maria.')
      .ok(function () { var l = ST.layer().querySelector('.ask-line'), b = ST.layer().querySelector('.body').getBoundingClientRect(), r = l.getBoundingClientRect(); return l.scrollWidth <= l.clientWidth + 1 && r.right <= b.right + 1 && r.height > 60 || 'line ' + Math.round(r.left) + '\u2013' + Math.round(r.right) + ' of ' + Math.round(b.right) + ', ' + Math.round(r.height) + ' high'; }, 'its line is on several lines, none of it outside the page');
    K.set(t, { textScale: 1, font: 'sans' });
    t.wait(900);
    // a locked app: what it holds is nobody's business
    lock(t, ['notes']);
    openAsk(t);
    ask(t, 'notes about paint', 'No notes about \u201cpaint\u201d.', '');
    ask(t, 'anything with maria', 'I found 2 events and 1 journal entry with Maria.', 'Events 2, Journal 1');
    ask(t, 'paint', '\u201cpaint\u201d: 2 tasks, 1 event and 1 journal entry.')
      .ok(function () { return !group('Notes') || found(); }, 'nor by a plain word');
    unlock(t);
    // a child's Kindle: its own apps and no more; no web, nobody to ask
    t.home()['do']('a Kids profile with the pet, Notes and To-Do', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet', 'notes', 'todo'] } }); });
    fresh(t);
    t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask Pip' || D.bar(); }, 'a child with a pet asks it too', 8000);
    ask(t, 'anything with maria', 'I found 1 note with Maria.', 'Notes 1');
    ask(t, 'why is the sea salty', 'Nothing about \u201cwhy is the sea salty\u201d in your things.', '');
    t.home()['do']('a Kids profile without the pet', function () { KOS.settings.apply({ kids: { on: true, apps: ['notes', 'todo'] } }); });
    t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Find' || D.bar(); }, 'a child without one has Find', 8000);
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    return done(t);
  }, { timeout: 360000 });

  // What its owner told it (kernel/petknows.go, the page "What I know about you")
  T('What it was told: \u201cremember that \u2026\u201d is a row to tap and nothing is kept before; kept word for word; a question with a word of it gets the sentence; \u201cwhat do you know about me\u201d leads to its page; struck out there, it answers no more; a child\u2019s Kindle keeps and tells nothing', function (t) {
    var errs = K.noErrors(t);
    function box() { return ST.layer().querySelector('.find-box input, input'); }
    function kept(n, what) { return t.api('GET', '/api/pet/knows', null, function (d) { return d.told.length === n || 'it keeps ' + JSON.stringify(d.told.map(function (x) { return x.text; })); }, what); }
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    fresh(t);
    openAsk(t);
    // nothing told: a question is what it was before
    ask(t, 'who is ana', /./)
      .ok(function () { return !group('You told me') || found(); }, 'nothing told: no such rows');
    // told by a tap, not by typing
    ask(t, 'remember that my sister is called Ana', 'Shall I keep that? One tap on it, and it is on my page.', 'Do 1')
      .ok(function () { var r = row('Do', 'Remember: \u201CMy sister is called Ana\u201D'); return !!r && r.sub === 'On the page \u201CWhat I know about you\u201D' || titles('Do'); }, 'the row says what would be kept, and where');
    kept(0, 'nothing is kept while it is typed');
    tapRow(t, 'Do', /^Remember: /).toast('Pip will remember.')
      .until(function () { return box().value === '' || 'the box still says \u201c' + box().value + '\u201d'; }, 'the box is cleared: not kept twice', 5000);
    kept(1, 'kept: one sentence');
    // the same again: it says so, and the box stays
    ask(t, 'Pip, remember: my sister is called ana', 'Shall I keep that? One tap on it, and it is on my page.', 'Do 1');
    tapRow(t, 'Do', /^Remember: /).toast('Pip knows that already.')
      .ok(function () { return box().value !== '' || 'the box was cleared'; }, 'not kept twice, and what was typed stays');
    kept(1, 'still one');
    ask(t, 'don\u2019t forget that I like tea more than coffee', 'Shall I keep that? One tap on it, and it is on my page.', 'Do 1');
    tapRow(t, 'Do', 'Remember: \u201CI like tea more than coffee\u201D').toast('Pip will remember.');
    kept(2, 'two sentences');
    // \u201cremember to \u2026\u201d is no telling
    ask(t, 'remember the milk', /./).ok(function () { return !row('Do', /^Remember: /) || titles('Do'); }, '\u201cremember the milk\u201d is not kept as a sentence');
    // a question with a word of it
    ask(t, 'Who is Ana?', 'You told me: \u201CMy sister is called Ana\u201D')
      .ok(function () { var r = rows('You told me'); return r.length === 1 && r[0].title === '\u201CMy sister is called Ana\u201D' && r[0].sub === 'What I know about you' || found() + ': ' + titles('You told me'); }, 'and the sentence stands under it, with where it is kept');
    ask(t, 'do I like tea', 'You told me: \u201CI like tea more than coffee\u201D');
    ask(t, 'my sister and coffee', 'You told me: \u201CMy sister is called Ana\u201D And one thing more.')
      .ok(function () { return rows('You told me').length === 2 || found(); }, 'two sentences fit: both are rows');
    ask(t, 'what is the weather like', /./).ok(function () { return !group('You told me') || found(); }, 'small words find nothing');
    // a question about your own things stays one
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1');
    // its page, from here
    ask(t, 'what do you know about me', 'Only what is on one page. Every line of it can be struck out.', 'About you 1');
    tapRow(t, 'About you', 'What I know about you')
      .until(function () { return D.bar() === 'What I know about you' || D.bar(); }, 'the page of what it knows', 9000)
      .tap(/^\u201CMy sister is called Ana\u201D/)
      .until(function () { return /^Strike it out\?/.test(ST.norm((document.querySelector('#overlay .dialog') || {}).textContent || '')) || 'no question'; }, 'a tap on the sentence asks', 5000)
      .tap('Strike out').toast('Struck out.')
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back returns to the question', 6000);
    ask(t, 'Who is Ana?', /^(?!You told me)/).ok(function () { return !group('You told me') || found(); }, 'struck out: it answers with it no more');
    ask(t, 'do I like tea', 'You told me: \u201CI like tea more than coffee\u201D');
    // asleep, it still knows (looking for things works all the same)
    shape(t, 'it is night, and it sleeps', function (v, n) { well(v, n); v.seen = v.touched = n - 3 * 3600000; }, '23:40');
    fresh(t);
    openAsk(t);
    ask(t, 'hello', /^Zzz\u2026 Pip is asleep/);
    ask(t, 'do I like tea', 'You told me: \u201CI like tea more than coffee\u201D');
    shape(t, 'it is up again', function (v, n) { well(v, n); }, '12:00');
    // a child's Kindle: nothing is kept for a child, and nothing of its owner's is told
    t.home()['do']('a Kids profile with the pet', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet', 'notes', 'todo'] } }); });
    fresh(t);
    t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask Pip' || D.bar(); }, 'a child asks', 8000);
    ask(t, 'remember that I am seven', 'I keep such things for the Kindle\u2019s owner.', '');
    ask(t, 'what do you know about me', 'That page is for the Kindle\u2019s owner.', '');
    ask(t, 'do I like tea', /^(?!You told me)/).ok(function () { return !group('You told me') || found(); }, 'what its owner told it is not a child\u2019s to read');
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    kept(1, 'one sentence is left, and none was added by the child');
    errs.check();
    return done(t);
  }, { timeout: 150000 });

  // the computer's own AI, as the stand-in kosbridge plays it (kernel/selftest_ai.go)
  function pcAI(t, how) { return t.kernel('pc-ai', { how: how }, function (r) { return r.state === 'pass' || r.detail; }); }
  function pcPair(t, how) {
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    return pcAI(t, how || 'on');
  }
  function pcAsked(t, check, what) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === 'aiAsk'; });
      return check(l[l.length - 1] || {}, l.length);
    }, what);
  }

  T('Its own voice: no row unless its owner chose a model and it is there; a tap, \u201cHm. Let me think.\u201d, its answer and who wrote it; the computer is told who the pet is and nothing of its owner; what it was told, your own things, a job and a word alone come first; asleep, switched off, a child: its rules; an answer that does not come; Settings \u203a Companion \u203a Its voice', function (t) {
    var errs = K.noErrors(t), RAIN = 'Rain is the sky watering my garden. I like to listen to it with you.', asked = 0;
    function own() { return row('In its own words', 'What do you think, Pip?'); }
    function by() { var b = ST.layer().querySelector('.ask-by'); return b && b.offsetHeight ? ST.norm(b.textContent) : ''; }
    function none(t, why) { return t.wait(900).ok(function () { return !own() || found(); }, why + ': no row \u201cWhat do you think, Pip?\u201d'); }
    function count(t) { return pcAsked(t, function (a, n) { asked = n; return true; }, 'how often the computer was asked so far'); }
    seed(t);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    K.set(t, { pet: { voice: 'rules' } });
    t.api('POST', '/api/pet/knows', { tell: 'I like rain on the roof' }, function (d) { return !!d || 'not kept'; }, 'something it was told');
    fresh(t);
    // its rules, unless its owner says otherwise
    openAsk(t);
    none(ask(t, 'what do you think of snow', /./), 'no voice chosen');
    // the computer's model chosen, and no computer
    K.set(t, { pet: { voice: 'computer' } });
    openAsk(t);
    none(ask(t, 'what do you think of snow', /./), 'no computer is connected');
    // with the computer, and its AI ready
    pcPair(t, 'on');
    count(t);
    openAsk(t);
    ask(t, 'what do you think of snow', /./)
      .until(function () { var r = own(); return !!r && r.sub === 'Local AI writes it, on your computer' || found() + ': ' + titles('In its own words'); }, 'a row to tap: \u201cWhat do you think, Pip?\u201d, and who would write it', 8000)
      .ok(function () { return by() === '' || by(); }, 'nobody wrote its line so far: nothing is said under it');
    pcAsked(t, function (a, n) { return n === asked || 'asked ' + (n - asked) + ' times before any tap'; }, 'nothing went to the computer while it was typed');
    tapRow(t, 'In its own words', 'What do you think, Pip?')
      .until(function () { return said().indexOf(RAIN) === 0 || '\u201c' + said() + '\u201d'; }, 'its answer stands in its line', 20000)
      .ok(function () { return by() === 'Written by your computer\u2019s own model' || by(); }, 'and under it, who wrote it')
      .ok(function () { return !own() || 'the row is still there'; }, 'the row has gone: asked once');
    pcAsked(t, function (a, n) {
      return n === asked + 1 && /^You are Pip, a fox, /.test(a.system || '') && /companion pet: a small friend, not an assistant/.test(a.system) && /Right now you are /.test(a.system) &&
        a.text === 'what do you think of snow' && !/roof|rain|Lisbon|paint|dentist/i.test(a.system) && a.max === 60 || n - asked + ' asks, the last: ' + JSON.stringify(a);
    }, 'the computer was told who Pip is, how it is and the question: nothing it was told, nothing of your things');
    // another question: what it said is over
    ask(t, 'what do you think of rain', 'You told me: \u201CI like rain on the roof\u201D')
      .ok(function () { return by() === '' && !own() || by() + ' / ' + found(); }, 'what you told it comes first: its own sentence, no model, no row');
    none(ask(t, 'snow', /./), 'a word alone');
    none(ask(t, 'timer 10', /./), 'a job');
    none(ask(t, 'how are you', /./), 'spoken to: its rules know the answer');
    ask(t, 'notes about paint', 'I found 1 note about \u201cpaint\u201d.', 'Notes 1');
    // the same question again is asked again (nothing is kept from before)
    ask(t, 'what do you think of snow', /./).until(function () { return !!own() || found(); }, 'the row again', 8000);
    // an answer that does not come
    pcAI(t, 'silent');
    tapRow(t, 'In its own words', 'What do you think, Pip?').toast(/./)
      .until(function () { return !!own() && by() === '' || found() + ' / ' + by(); }, 'no answer came: it says so, its rules\u2019 line is back, and the row to try again', 9000);
    pcAI(t, 'full');
    tapRow(t, 'In its own words', 'What do you think, Pip?').toast(/./)
      .until(function () { return !!own() && by() === '' || found() + ' / ' + by(); }, 'the computer is busy: the same', 9000);
    // its AI switched off on the computer
    pcAI(t, 'off');
    openAsk(t);
    none(ask(t, 'what do you think of snow', /./), 'the computer\u2019s AI is switched off');
    pcAI(t, 'on');
    // asleep: it is not woken for a question
    shape(t, 'it is night, and it sleeps', function (v, n) { well(v, n); v.seen = v.touched = n - 3 * 3600000; }, '23:40');
    fresh(t);
    openAsk(t);
    ask(t, 'hello', /^Zzz\u2026 Pip is asleep/);
    none(ask(t, 'what do you think of snow', /./), 'asleep');
    t.api('POST', '/api/pet/say', { text: 'what do you think of snow' }, function (d) { return d.by === 'rules' && d.why === 'Pip is asleep.' || JSON.stringify(d); }, 'asked all the same, the kernel says its rules, and why');
    shape(t, 'it is up again', function (v, n) { well(v, n); }, '12:00');
    // a child's pet keeps to its rules
    t.home()['do']('a Kids profile with the pet', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet', 'notes', 'todo'] } }); });
    fresh(t);
    t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask Pip' || D.bar(); }, 'a child asks', 8000);
    none(ask(t, 'what do you think of snow', /./), 'a child'); // (that the kernel refuses a child too: kernel/petsay_test.go)
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    fresh(t);
    // this Kindle's own model chosen: the row says how long it takes (the kernel's answer is given)
    K.set(t, { pet: { voice: 'kindle' } });
    K.fake(t, '/api/pet/voice', null, { voice: 'kindle', can: { kindle: true, computer: true } });
    openAsk(t);
    ask(t, 'what do you think of snow', /./)
      .until(function () { var r = own(); return !!r && r.sub === 'This Kindle\u2019s own model writes it: about a minute' || found() + ': ' + titles('In its own words'); }, 'the row says who writes, and how long that takes', 8000);
    K.unfake(t);
    // Settings \u203a Companion \u203a Its voice
    // (a switch's name is no button: the switch is tapped)
    function thought() { var r = ST.layer().querySelectorAll('.row'), i; for (i = 0; i < r.length; i++) if (r[i].querySelector('.switch') && r[i].textContent.indexOf('A thought of its own') === 0) return r[i].querySelector('.switch'); return null; }
    function segOn() { var b = ST.layer().querySelectorAll('.seg button.on'), out = []; for (var i = 0; i < b.length; i++) out.push(ST.norm(b[i].textContent)); return out.join('|'); }
    function note() { var n = ST.layer().querySelectorAll('.seg.col'); n = n.length ? n[n.length - 1].nextSibling : null; return n ? ST.norm(n.textContent) : ''; }
    t.home().launch('settings', { section: 'companion', only: true })
      .until(function () { return D.bar() === 'Companion' || D.bar(); }, 'Settings \u203a Companion', 8000)
      .see('Its voice')
      .ok(function () { return KOS.settings.get('pet.talkModel') === true || 'pet.talkModel: ' + KOS.settings.get('pet.talkModel'); }, 'in the talk this Kindle\u2019s model may end a sentence, as it comes');
    K.pick(t, 'the switch of A thought of its own', thought).until(function () { return KOS.settings.get('pet.talkModel') === false; }, 'not any more', 5000);
    K.pick(t, 'the switch of A thought of its own', thought).until(function () { return KOS.settings.get('pet.talkModel') === true; }, 'and again', 5000)
      .ok(function () { return /This Kindle\u2019s model/.test(segOn()) || segOn(); }, 'the choice made is the one marked')
      .tap('Its own rules')
      .until(function () { return KOS.settings.get('pet.voice') === 'rules' && /^There it answers by its own rules: at once, with the computer and Wi-Fi off/.test(note()) || KOS.settings.get('pet.voice') + ': ' + note(); }, 'its own rules: kept, and said in a line', 5000)
      .tap('Local AI')
      .until(function () { return KOS.settings.get('pet.voice') === 'computer' && /your computer\u2019s own model writes when you tap .What do you think\?. where you ask it\. It is given the question and how your companion is: nothing of your notes, books or calendar, and nothing you told it\.$/.test(note()) || KOS.settings.get('pet.voice') + ': ' + note(); }, 'the computer\u2019s model: what it is given, and what not', 5000)
      .tap('This Kindle\u2019s model')
      .until(function () { return KOS.settings.get('pet.voice') === 'kindle' && /nothing leaves the Kindle\./.test(note()) || KOS.settings.get('pet.voice') + ': ' + note(); }, 'this Kindle\u2019s model: a minute a sentence, and nothing leaves', 5000);
    // without the computer, its line says what is missing
    t.back();
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    K.set(t, { pet: { voice: 'computer' } });
    t.launch('settings', { section: 'companion', only: true })
      .until(function () { return / No computer is connected: Settings \u203a Your computer\.$/.test(note()) || note(); }, 'no computer: the line says so, and where to connect one', 8000)
      .back();
    errs.check();
    pcAI(t, 'none');
    return done(t);
  }, { timeout: 240000 });
  // (Mono at 140 % cut the system's own question, "What do you think, Pi…", and left "model"
  // alone on a line under its answer: seen in the scenes' pictures, 27 Dec 2026)
  T('Odd: its own voice at the biggest text in Mono, with the longest name: the question \u201cWhat do you think, \u2026?\u201d is whole on its lines, and \u201cWritten by \u2026\u201d never ends in a word alone', function (t) {
    var errs = K.noErrors(t), NAME = 'Bartholomew Longwhiskers', Q = 'What do you think, ' + NAME + '?';
    function own() { return row('In its own words', Q); }
    function by() { return ST.layer().querySelector('.ask-by'); }
    function looked(set, what) {
      K.set(t, U.extend({ pet: { voice: 'computer' } }, set));
      fresh(t);
      t.home().tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && /^Ask /.test(D.bar()) || KOS.shell.current + ': ' + D.bar(); }, what + ': its page', 8000);
      ask(t, 'what do you think of snow', /./, undefined, '$.search input')
        .until(function () { return !!own() || found() + ': ' + titles('In its own words'); }, what + ': the row with its whole name', 8000)
        .ok(function () {
          var e = own().el.querySelector('.r-title'), cs = window.getComputedStyle(e);
          if (e.scrollWidth > e.clientWidth + 1) return 'the question is ' + e.scrollWidth + ' px wide in a place of ' + e.clientWidth;
          if (cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap') return 'the question is kept on one line, to be cut';
          return !P.cut(e) || 'the question is cut: ' + e.scrollWidth + ' x ' + e.scrollHeight + ' in ' + e.clientWidth + ' x ' + e.clientHeight;
        }, what + ': the question is whole, on as many lines as it needs');
      tapRow(t, 'In its own words', Q)
        .until(function () { var b = by(); return !!b && b.offsetHeight > 0 && /^Written by /.test(ST.norm(b.textContent)) || '\u201c' + said() + '\u201d'; }, what + ': its answer, and who wrote it', 20000)
        .ok(function () {
          var b = by(), n = b.firstChild, r = document.createRange(), s = n && n.nodeValue || '', m = /(\S+)(\s+)(\S+)$/.exec(s), a, z;
          if (!n || n.nodeType !== 3 || !m) return 'its line is \u201c' + b.textContent + '\u201d';
          r.setStart(n, m.index); r.setEnd(n, m.index + m[1].length); a = r.getBoundingClientRect();
          r.setStart(n, s.length - m[3].length); r.setEnd(n, s.length); z = r.getBoundingClientRect();
          if (!a.height || !z.height) return 'its last words have no place on the page';
          return Math.abs(a.top - z.top) < 3 || '\u201c' + m[3] + '\u201d stands alone on the last line of \u201c' + s + '\u201d';
        }, what + ': the last two words of \u201cWritten by \u2026\u201d stand on one line');
      return t;
    }
    seed(t);
    given(t, { kind: 'fox', name: NAME, out: true, days: 3 });
    pcPair(t, 'on');
    looked({ textScale: 1.4, bigTargets: true, font: 'mono' }, 'Mono at 140 %, larger targets');
    looked({ textScale: 1.4, bigTargets: true, font: 'serif' }, 'a serif at 140 %, larger targets');
    looked({ textScale: 1, bigTargets: false, font: 'sans' }, 'the usual text');
    errs.check();
    pcAI(t, 'none');
    return done(t);
  }, { timeout: 240000 });
  // (the sweep's look "long names" found the hint 2 px wider than its field at the usual text,
  // where nothing was measured at all: 27 Dec 2026. No test had a long name on this page)
  T('Odd: the longest and the widest name, and the hint of its field: \u201cAsk NAME, or search everything\u201d where that fits, \u201cAsk NAME\u201d where only that does, \u201cAsk, or search\u201d where neither: never one cut short, at the usual text and the biggest, in sans, a serif and Mono', function (t) {
    var errs = K.noErrors(t), pen = null;
    function field() { return ST.layer().querySelector('.search input'); }
    function wide(h) {
      var q = field(), c = window.getComputedStyle(q);
      pen = pen || document.createElement('canvas').getContext('2d');
      pen.font = c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily;
      return { w: pen.measureText(h).width, has: q.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) };
    }
    function looked(set, what, name) {
      var all = ['Ask ' + name + ', or search everything', 'Ask ' + name, 'Ask, or search'];
      K.set(t, set);
      given(t, { kind: 'fox', name: name, out: true, days: 3 });
      fresh(t);
      t.home().tap({ text: 'Find', 'in': '#silk' })
        .until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask ' + name || KOS.shell.current + ': ' + D.bar(); }, what + ': its page', 8000)
        .until(function () { var q = field(); return !!q && all.indexOf(q.getAttribute('placeholder')) >= 0 || (q ? '\u201c' + q.getAttribute('placeholder') + '\u201d' : 'no field'); }, what + ': a hint with its name, or the one without', 6000)
        .ok(function () {
          var q = field(), h = q.getAttribute('placeholder'), at = all.indexOf(h), m = wide(h), i;
          if (m.w > m.has + 1) return '\u201c' + h + '\u201d is ' + Math.round(m.w) + ' px wide, its field has ' + Math.round(m.has);
          for (i = 0; i < at; i++) { m = wide(all[i]); if (m.w <= m.has - 8) return '\u201c' + all[i] + '\u201d would fit (' + Math.round(m.w) + ' of ' + Math.round(m.has) + ' px), and the hint is \u201c' + h + '\u201d'; }
          return true;
        }, what + ': the hint fits its field, and is the longest one that does')
        .ok(function () { var q = field(); return q.getAttribute('aria-label') === all[0] || q.getAttribute('aria-label'); }, what + ': read aloud, the field has its whole name');
      return t;
    }
    seed(t);
    U.each(['Bartholomew Longwhiskers', 'MWMWMWMWMWMWMWMWMWMWMWMW', 'Pip'], function (name) {
      var n = name.length > 3 ? (name.charAt(0) === 'M' ? 'the widest name' : 'the longest name') : 'a short name';
      looked({ textScale: 1, bigTargets: false, font: 'sans' }, n + ', the usual text', name);
      looked({ textScale: 1, bigTargets: false, font: 'mono' }, n + ', Mono', name);
      looked({ textScale: 1.4, bigTargets: true, font: 'serif' }, n + ', a serif at 140 %', name);
      looked({ textScale: 1.4, bigTargets: true, font: 'mono' }, n + ', Mono at 140 %', name);
    });
    errs.check();
    return done(t);
  }, { timeout: 300000 });
})();

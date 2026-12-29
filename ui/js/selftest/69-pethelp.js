/* Companion helps (ui/js/pethelp.js, commands.js): the pet as a helper.
 * Small jobs said in a sentence: "focus 25" and "start 25 minutes" begin a
 * Focus session, "add milk" puts a task on the list for it, and "good night"
 * opens a sheet that shows what would be changed (an alarm that waits
 * switched off, quiet hours, its own bed, the front light, the lock), each
 * with a switch, and what stands as it is. Nothing is changed before the
 * yes, only what is still switched on then, and what was switched off stays
 * off the next evening.
 *
 * The data is the test's own (tasks, lists, events, alarms, Focus), put back
 * at the end, and so is the front light. The pet's clock is the kernel's
 * test clock. Not checked here: the sheet's pixels (the scenes), and the
 * real lock (the simulator shows the lock screen's picture instead).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.pet) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Companion helps', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var shape = P.shape, given = P.given, tidy = P.tidy, well = P.well;
  var FIELD = '$#view .page:last-child .search input';
  var KEYS = ['todo/items', 'todo/lists', 'calendar/events', 'calendar/feedEvents', 'clock/alarms', 'focus/state', 'focus/prefs', 'focus/log', 'pet/night'];
  var SET = ['pet', 'notify', 'scrollMode', 'textScale', 'bigTargets', 'font', 'clock24h'];
  var ON = { quiet: false, today: true, focus: true, habits: true, journal: false, weather: true, find: true, reader: true, foot: false };
  var light = 0;

  // ------------------------------------------------------------ helpers

  function ymd(n) { return A.ymd(n); }
  function said() { var l = ST.layer().querySelector('.ask-says'); return l && l.offsetHeight ? ST.norm(l.textContent) : ''; }
  function doRows() {
    var s = ST.layer().querySelectorAll('.find-res .section-title'), out = [];
    for (var i = 0; i < s.length; i++) {
      if (ST.norm(s[i].textContent).toLowerCase() !== 'do') continue;
      var r = s[i].nextSibling.querySelectorAll('.row');
      for (var j = 0; j < r.length; j++) out.push({ el: r[j], title: ST.norm(r[j].querySelector('.r-title').textContent), sub: r[j].querySelector('.r-sub') ? ST.norm(r[j].querySelector('.r-sub').textContent.replace(/\u00a0/g, ' ')) : '' });
    }
    return out;
  }
  function job() { var r = doRows()[0]; return r ? r.title + ' / ' + r.sub : '(no job)'; }
  function fresh(t) { return t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.changed(); KOS.pet.ask(function () { done(); }); }); }
  function openFind(t, title) {
    return t.home().tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === (title || 'Ask Pip') || KOS.shell.current + ': ' + D.bar(); }, 'the page is \u201c' + (title || 'Ask Pip') + '\u201d', 8000);
  }
  // typed, and the job offered for it read: "title / sub", or what it must match
  function offer(t, text, want, line) {
    t.type(FIELD, text)
      .until(function () { var j = job(); return (want instanceof RegExp ? want.test(j) : j === want) || j; }, '\u201c' + text + '\u201d offers: ' + want, 9000);
    if (line !== undefined) t.ok(function () { return said() === line || '\u201c' + said() + '\u201d'; }, 'and it says: ' + (line || 'nothing'));
    return t;
  }
  function tapJob(t) { return A.tapEl(t, 'the job', function () { var r = doRows()[0]; return r && r.el; }); }
  function sheet() { return P.sheet(); }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  // the sheet's rows with how their switch stands: "Pip to bed [on], Lock the Kindle [off]"
  function rows() {
    var s = sheet(), out = [];
    U.each(s ? s.querySelectorAll('.row') : [], function (r) {
      var w = r.querySelector('.switch');
      out.push(ST.norm(r.querySelector('.r-title').textContent) + ' [' + (w ? (/\bon\b/.test(w.className) ? 'on' : 'off') : '-') + ']');
    });
    return out.join(', ');
  }
  function rowEl(name) {
    var s = sheet(), found = null;
    U.each(s ? s.querySelectorAll('.row') : [], function (r) { if (ST.norm(r.querySelector('.r-title').textContent) === name) found = r; });
    return found;
  }
  function sub(name) { var r = rowEl(name), e = r && r.querySelector('.r-sub'); return e ? ST.norm(e.textContent.replace(/\u00a0/g, ' ')) : ''; }
  function facts() { var s = sheet(), f = s && s.querySelector('.night-facts'); return f ? ST.norm(f.textContent.replace(/\u00a0/g, ' ')) : ''; }
  function button(name) {
    var s = sheet(), found = null;
    U.each(s ? s.querySelectorAll('.btn-row .btn') : [], function (b) { if (ST.norm(b.textContent) === name) found = b; });
    return found;
  }
  function flip(t, name) { return A.tapEl(t, 'the switch of \u201c' + name + '\u201d', function () { var r = rowEl(name); return r && r.querySelector('.switch'); }); }
  function press(t, name) { return A.tapEl(t, 'the button \u201c' + name + '\u201d', function () { return button(name); }); }
  // "good night" typed, its job tapped, and the sheet read
  function night(t, want, about) {
    t.type(FIELD, '').type(FIELD, 'good night')
      .until(function () { return /^Good night \/ /.test(job()) || job(); }, 'the job \u201cGood night\u201d is offered', 9000);
    tapJob(t);
    t.until(function () { return title() === 'Good night' || 'sheet: ' + title(); }, 'the sheet \u201cGood night\u201d opens', 6000);
    if (want !== undefined) t.until(function () { return rows() === want || rows(); }, (about || 'it shows') + ': ' + want, 4000);
    return t;
  }
  function inSight(t, what) {
    return t.ok(function () {
      var b = button('Good night'), r = b && b.getBoundingClientRect();
      return !!r && r.height > 0 && r.bottom <= window.innerHeight + 1 && r.top >= 0 || 'its buttons end at ' + (r ? Math.round(r.bottom) : '?') + ' of ' + window.innerHeight;
    }, what || 'both buttons are in sight, without scrolling');
  }
  function lightIs(t, n) {
    return t.until(function () { return (KOS.shell.status.frontlight || 0) === n || 'the light is at ' + KOS.shell.status.frontlight; }, 'the front light is ' + (n ? 'at ' + n : 'off'), 6000);
  }
  function setLight(t, n) {
    return t.step('the front light at ' + n, function (done) {
      KOS.post('/api/system/frontlight', { level: n }, function (err) { if (err) return done('the light: ' + err.message); KOS.shell.refreshStatus(); setTimeout(done, 500); });
    });
  }
  // what the kernel holds, read once: check(value) is true, or says what it found
  // (asked again while a save lands, as the runner's own kv: a tap's save and this question go to the
  // kernel side by side, and on a busy computer the question came first; 29 Dec 2026)
  function got(t, path, check, what) {
    return t.step(what, function (done) {
      var end = Date.now() + 7000;
      (function ask() {
        KOS.get(path, function (err, v) {
          var r;
          try { r = check(err ? null : v); } catch (e) { r = e.message; }
          if (r === true) return done();
          if (Date.now() > end) return done(what + ': ' + (r || JSON.stringify(v)));
          setTimeout(ask, 250);
        });
      })();
    });
  }
  function pet(t, check, what) {
    return got(t, '/api/kv/pet/state', function (v) { return !!v && check(v) || JSON.stringify({ bed: v && v.bed, tucked: v && v.tucked }); }, what);
  }
  function lockShown() { var o = document.querySelector('#overlay'); return !!o && !!o.querySelector('img[src*="lockscreen/preview"]'); }

  var now = Date.now();
  var EVENTS = [
    { id: 'ph-e1', title: 'Dentist', date: ymd(1), time: '10:00', end: '10:30', repeat: 'none', location: '', notes: '' },
    { id: 'ph-e2', title: 'Market', date: ymd(1), time: '', allDay: true, repeat: 'none', location: '', notes: '' },
    { id: 'ph-e3', title: 'Choir', date: ymd(2), time: '19:00', end: '20:00', repeat: 'none', location: '', notes: '' }];
  var TASKS = [
    { id: 'ph-t1', text: 'Buy paint', done: false, due: ymd(1), priority: 0, list: 'Personal', created: now },
    { id: 'ph-t2', text: 'Pay the rent', done: false, due: ymd(-2), priority: 0, list: 'Personal', created: now },
    { id: 'ph-t3', text: 'Post the letter', done: true, doneAt: ymd(-1), due: ymd(-1), priority: 0, list: 'Personal', created: now },
    { id: 'ph-t4', text: 'Sort the tins', done: false, due: ymd(5), priority: 0, list: 'Personal', created: now }];

  function seed(t, o) {
    K.save(t, KEYS, SET);
    t['do']('the light as it was is kept in mind', function () { light = KOS.shell.status.frontlight || 0; });
    K.put(t, 'calendar', 'events', EVENTS);
    K.put(t, 'calendar', 'feedEvents', []);
    K.put(t, 'todo', 'items', TASKS);
    K.put(t, 'todo', 'lists', ['Personal', 'Work']);
    K.put(t, 'clock', 'alarms', []);
    K.put(t, 'focus', 'state', null);
    K.put(t, 'focus', 'prefs', { work: 25, 'short': 5, 'long': 15, every: 4 });
    K.put(t, 'focus', 'log', []);
    K.put(t, 'pet', 'night', null);
    K.set(t, { pet: ON, notify: { quiet: false, quietFrom: '22:00', quietTo: '07:00' }, scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans', clock24h: true });
    given(t, o === undefined ? { kind: 'fox', name: 'Pip', out: true, days: 4, at: '21:30' } : o);
    return fresh(t);
  }
  function done(t) {
    t['do']('any sheet is closed', function () { KOS.ui.closeSheets(); });
    t.home();
    t.step('the front light as it was', function (d) { KOS.post('/api/system/frontlight', { level: light }, function () { KOS.shell.refreshStatus(); setTimeout(d, 400); }); });
    K.restore(t);
    return tidy(t);
  }

  // ------------------------------------------------------------ the rules

  T('The jobs are read without a screen: minutes of Focus by many words, a task for the list it belongs on, good night; a sum, a timer and the things with a word of their own stay what they were', function (t) {
    var M = function (s) { var l = KOS.commands.match(s), c = l[0]; return !c ? 'null' : /^Add the task/.test(c.title) ? c.title + ' | ' + c.sub : c.title + (c.app ? ' @' + c.app : ''); };
    function is(text, want) {
      t.ok(function () { var got = M(text); return (want instanceof RegExp ? want.test(got) : got === want) || '\u201c' + text + '\u201d is: ' + got; }, '\u201c' + text + '\u201d is ' + want);
    }
    function not(text, re, what) {
      t.ok(function () { var got = M(text); return !re.test(got) || '\u201c' + text + '\u201d is: ' + got; }, '\u201c' + text + '\u201d is ' + what);
    }
    K.save(t, ['todo/lists', 'focus/prefs', 'focus/state'], []);
    K.put(t, 'todo', 'lists', ['Personal', 'Work', 'Shopping']);
    K.put(t, 'focus', 'prefs', { work: 50, 'short': 5, 'long': 15, every: 4 });
    K.put(t, 'focus', 'state', null);
    is('focus 25', 'Start 25 minutes of Focus @focus');
    is('Focus 25', 'Start 25 minutes of Focus @focus');
    is('start 25 minutes', 'Start 25 minutes of Focus @focus');
    is('start 25 min of focus', 'Start 25 minutes of Focus @focus');
    is('focus for 45 min', 'Start 45 minutes of Focus @focus');
    is('focus 1h30', 'Start 90 minutes of Focus @focus');
    is('focus 1', 'Start 1 minute of Focus @focus');
    is('pomodoro', 'Start 50 minutes of Focus @focus');
    is('start a focus session', 'Start 50 minutes of Focus @focus');
    is('start my pomodoro', 'Start 50 minutes of Focus @focus');
    is('start a focus session of 20 minutes', 'Start 20 minutes of Focus @focus');
    not('focus 0', /of Focus/, 'no session of no minutes');
    not('focus 200', /of Focus/, 'no session longer than three hours');
    not('start 90 seconds', /of Focus/, 'no session of half minutes');
    not('focus on the report', /of Focus/, 'no session');
    not('start timer 10', /of Focus/, 'not a Focus session');
    not('timer 10', /of Focus/, 'the timer\u2019s');
    not('start', /of Focus/, 'nothing');
    is('add milk', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date \u00B7 in Shopping');
    is('Add Milk', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date \u00B7 in Shopping');
    is('put eggs on the shopping list', 'Add the task \u201cEggs\u201d | To-Do \u00B7 no date \u00B7 in Shopping');
    is('add stamps to work', 'Add the task \u201cStamps\u201d | To-Do \u00B7 no date \u00B7 in Work');
    is('add stamps to work tomorrow', 'Add the task \u201cStamps\u201d | To-Do \u00B7 due tomorrow \u00B7 in Work');
    is('add stamps tomorrow to work', 'Add the task \u201cStamps\u201d | To-Do \u00B7 due tomorrow \u00B7 in Work');
    is('add milk to personal', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date \u00B7 in Personal');
    is('add a spoon to the box', 'Add the task \u201cA spoon to the box\u201d | To-Do \u00B7 no date \u00B7 in Shopping');
    not('add a card to the box', /^Add the task/, 'the cards\u2019 own word');
    is('add 5 eggs', 'Add the task \u201c5 eggs\u201d | To-Do \u00B7 no date \u00B7 in Shopping');
    not('add 2 and 3', /^Add /, 'a sum, not a task');
    not('add 2+3', /^Add the task/, 'a sum, not a task');
    not('add', /^Add /, 'nothing');
    is('add task buy milk', 'Add the task \u201cBuy milk\u201d | To-Do \u00B7 no date');
    not('add event dentist friday 10:00', /^Add the task/, 'the event\u2019s own job');
    not('add a note call mum', /^Add the task/, 'the note\u2019s own job');
    K.put(t, 'todo', 'lists', ['Personal', 'Work']);
    is('add milk', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date');
    is('add milk to work', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date \u00B7 in Work');
    is('add milk to the Work list', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date \u00B7 in Work');
    // a list that is named and isn't there: its name is no part of the task, and the row says where it goes instead
    // (the Understanding suite found it: the task read \u201cToothpaste to the shopping list\u201d)
    is('add toothpaste to the shopping list', 'Add the task \u201cToothpaste\u201d | To-Do \u00B7 no date \u00B7 in Personal');
    is('put eggs on my groceries list tomorrow', 'Add the task \u201cEggs\u201d | To-Do \u00B7 due tomorrow \u00B7 in Personal');
    is('add a spoon to the box', 'Add the task \u201cA spoon to the box\u201d | To-Do \u00B7 no date');
    K.put(t, 'todo', 'lists', null);
    is('add milk', 'Add the task \u201cMilk\u201d | To-Do \u00B7 no date');
    is('good night', 'Good night');
    is('Good night!', 'Good night');
    is('goodnight', 'Good night');
    is('bedtime', 'Good night');
    is('I\u2019m going to bed', 'Good night');
    is('going to sleep', 'Good night');
    not('good night moon', /^Good night$/, 'words to look for');
    not('night', /^Good night$/, 'a word to look for');
    return K.restore(t);
  });

  // ------------------------------------------------------------ Focus

  T('\u201cfocus 25\u201d and \u201cstart 25 minutes\u201d begin a Focus session with one tap: the row says when it ends, Focus opens with the minutes running, Back is the question again; a session that runs is said to be replaced; without a pet the job is Find\u2019s all the same', function (t) {
    seed(t);
    openFind(t);
    offer(t, 'start 25 minutes', /^Start 25 minutes of Focus \/ Focus \u00B7 ends at \d\d:\d\d$/, 'Shall I? One tap, and I work beside you.');
    t.ok(function () {
      var m = /(\d\d):(\d\d)$/.exec(job()), n = KOS.time.now(), end = new Date(n.getTime() + 25 * 60000), want = end.getHours() * 60 + end.getMinutes(), got = +m[1] * 60 + +m[2];
      return Math.abs(got - want) <= 1 || Math.abs(got - want) === 1439 || 'it says ' + m[0] + ' at ' + KOS.time.clock(n);
    }, 'the end it names is 25 minutes from now');
    got(t, '/api/kv/focus/state', function (v) { return !v || !v.running || JSON.stringify(v); }, 'nothing runs before the tap');
    tapJob(t);
    K.isApp(t, 'focus');
    t.until(function () { return /2[45]:\d\d|25 min/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()).slice(0, 120); }, 'Focus shows the 25 minutes', 6000);
    got(t, '/api/kv/focus/state', function (v) { return !!v && v.running === true && v.mode === 'work' && v.length === 25 * 60000 && v.endAt > Date.now() + 24 * 60000 && v.endAt <= Date.now() + 25 * 60000 || JSON.stringify(v); }, 'a work session of 25 minutes runs')
      .tap('Pause');
    got(t, '/api/kv/focus/state', function (v) { return !!v && v.running === false && v.remaining > 24 * 60000 || JSON.stringify(v); }, 'its own Pause stops it: it is Focus\u2019s session in every way')
      .tap(/^(Resume|Start)$/)
      .back()
      .until(function () { return KOS.shell.current === '__find' || KOS.shell.current; }, 'Back is the question again', 6000);
    offer(t, 'focus 45', /^Start 45 minutes of Focus \/ Focus \u00B7 replaces the session running \((2[45]) min left\)$/);
    tapJob(t);
    K.isApp(t, 'focus');
    got(t, '/api/kv/focus/state', function (v) { return !!v && v.running === true && v.length === 45 * 60000 || JSON.stringify(v); }, 'now 45 minutes run, and the 25 are gone');
    got(t, '/api/kv/focus/log', function (v) { return !v || !v.length || JSON.stringify(v); }, 'no session was counted as done that wasn\u2019t');
    // without a pet around: the same job, in Find
    K.set(t, { pet: { quiet: true } });
    t.home();
    K.put(t, 'focus', 'state', null);
    openFind(t, 'Find');
    offer(t, 'pomodoro', /^Start 25 minutes of Focus \/ Focus \u00B7 ends at \d\d:\d\d$/, '');
    // a child's Kindle without Focus has no such job, and the pet doesn't speak of one
    K.set(t, { pet: { quiet: false } });
    t.home()['do']('a Kids profile with the pet and To-Do', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet', 'todo'] } }); });
    fresh(t);
    t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && D.bar() === 'Ask Pip' || D.bar(); }, 'a child asks Pip', 8000)
      .type(FIELD, 'focus 25')
      .until(function () { return /focus 25/.test(said()) || said(); }, 'no Focus for a child without it: the words are looked for', 6000)
      .ok(function () { return !doRows().length || job(); }, 'and no job stands under its line');
    offer(t, 'add milk', 'Add the task \u201cMilk\u201d / To-Do \u00B7 no date', 'Shall I? One tap on it, and it is done.');
    t.type(FIELD, 'good night')
      .until(function () { return said() === 'Good night! Sleep well.' || said(); }, 'to \u201cgood night\u201d it wishes a good night', 6000)
      .ok(function () { return !doRows().length || job(); }, 'and offers to change nothing on a child\u2019s Kindle')
      .type(FIELD, 'dark')
      .until(function () { return /dark/.test(said()) && !/Shall I/.test(said()) || said(); }, 'a job that isn\u2019t a child\u2019s is not promised', 6000);
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    return done(t);
  });

  // ------------------------------------------------------------ add milk

  T('\u201cadd milk\u201d puts a task on the list: the first list where none is for shopping, the Shopping list where there is one, a list that is named, a day at the end; one tap adds it, says where, and empties the field', function (t) {
    seed(t);
    openFind(t);
    offer(t, 'add milk', 'Add the task \u201cMilk\u201d / To-Do \u00B7 no date', 'Shall I? One tap on it, and it is done.');
    tapJob(t);
    t.toast('Added to To-Do')
      .kv('todo', 'items', function (l) { return !!l && l.length === 5 && l[0].text === 'Milk' && l[0].list === 'Personal' && l[0].done === false && !l[0].due || JSON.stringify(l && l[0]); }, 6000)
      .until(function () { var f = document.querySelector(FIELD.slice(1)); return !!f && f.value === '' || 'the field holds \u201c' + (f && f.value) + '\u201d'; }, 'the field is empty again: a second tap adds nothing twice', 4000);
    K.put(t, 'todo', 'lists', ['Personal', 'Work', 'Shopping']);
    offer(t, 'add milk', 'Add the task \u201cMilk\u201d / To-Do \u00B7 no date \u00B7 in Shopping');
    tapJob(t);
    t.toast('Added to To-Do, in Shopping')
      .kv('todo', 'items', function (l) { return !!l && l.length === 6 && l[0].text === 'Milk' && l[0].list === 'Shopping' || JSON.stringify(l && l[0]); }, 6000);
    offer(t, 'add stamps to work tomorrow', 'Add the task \u201cStamps\u201d / To-Do \u00B7 due tomorrow \u00B7 in Work');
    tapJob(t);
    t.toast('Added to To-Do, in Work, due tomorrow')
      .kv('todo', 'items', function (l) { return !!l && l.length === 7 && l[0].text === 'Stamps' && l[0].list === 'Work' && l[0].due === ymd(1) || JSON.stringify(l && l[0]); }, 6000);
    offer(t, 'put eggs on the shopping list', 'Add the task \u201cEggs\u201d / To-Do \u00B7 no date \u00B7 in Shopping');
    offer(t, 'add bread today', 'Add the task \u201cBread\u201d / To-Do \u00B7 due today \u00B7 in Shopping');
    // the task is where it says: To-Do shows it on that list
    t.home().launch('todo')
      .until(function () { return /Milk Shopping/.test(ST.textIn(ST.layer())) && /Milk Personal/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()).slice(0, 200); }, 'To-Do shows both, each on its list', 8000);
    K.noErrors(t);
    return done(t);
  });

  // ------------------------------------------------------------ good night

  T('\u201cgood night\u201d shows first: what it would change, each with a switch, and what stands as it is; \u201cNot now\u201d changes nothing; the yes sends the pet to bed and puts the light out, and says so; what was switched off stays off the next evening', function (t) {
    seed(t);
    setLight(t, 12);
    lightIs(t, 12);
    openFind(t);
    t.type(FIELD, 'good night')
      .until(function () { return job() === 'Good night / Shown first, done on your yes' || job(); }, 'the job \u201cGood night\u201d: shown first, done on your yes', 9000)
      .ok(function () { return said() === 'Good night! First I show you what I would do.' || said(); }, 'and it says that it shows first');
    night(t, 'Quiet hours on [off], Pip to bed [on], Front light off [on], Lock the Kindle [on]');
    t.ok(function () { return sub('Quiet hours on') === '22:00 to 07:00, every night from now on' || sub('Quiet hours on'); }, 'quiet hours are a setting that stays: said so, and never switched on by itself')
      .ok(function () { return sub('Front light off') === 'Now 12 of 24 \u00B7 off until you turn it up' || sub('Front light off'); }, 'the light: where it stands now')
      .ok(function () { return sub('Pip to bed') === 'Tucked in, its lamp off' || sub('Pip to bed'); }, 'its bed')
      .ok(function () { return facts() === 'No alarm is set. Tomorrow: Dentist at 10:00 (1 more that day), and 2 tasks due.' || facts(); }, 'what stands as it is: no alarm, tomorrow\u2019s first event and what is due by then');
    inSight(t);
    // Not now: nothing at all
    press(t, 'Not now');
    t.noOverlay()
      .ok(function () { return (KOS.shell.status.frontlight || 0) === 12 || 'light ' + KOS.shell.status.frontlight; }, 'Not now: the light is as it was')
      .ok(function () { return KOS.settings.get('notify.quiet', false) === false; }, 'quiet hours as they were');
    pet(t, function (v) { return !v.bed; }, 'and Pip is up');
    got(t, '/api/kv/pet/night', function (v) { return !v || JSON.stringify(v); }, 'nothing is kept of a sheet that was put away');
    // the yes, without the lock
    night(t);
    flip(t, 'Lock the Kindle');
    t.until(function () { return rows() === 'Quiet hours on [off], Pip to bed [on], Front light off [on], Lock the Kindle [off]' || rows(); }, 'the lock switched off', 3000);
    press(t, 'Good night');
    t.toast('Good night. Pip is in bed.').noOverlay();
    lightIs(t, 0);
    pet(t, function (v) { return v.bed > 0 && v.tucked === true; }, 'Pip is in bed, tucked in');
    t.ok(function () { return KOS.settings.get('notify.quiet', false) === false; }, 'quiet hours, switched off on the sheet, are not on')
      .ok(function () { return !lockShown(); }, 'and the Kindle is not locked');
    got(t, '/api/kv/pet/night', function (v) { return !!v && v.quiet === false && v.bed === true && v.light === true && v.lock === false || JSON.stringify(v); }, 'how the switches stood is kept');
    fresh(t);
    // the next evening: asleep already, the light out, and the lock stays off as it was left
    night(t, 'Quiet hours on [off], Lock the Kindle [off]', 'the next time');
    t.ok(function () { return facts() === 'No alarm is set. Pip is asleep already. Tomorrow: Dentist at 10:00 (1 more that day), and 2 tasks due.' || facts(); }, 'and it says that Pip is asleep already');
    // quiet hours on, and the lock
    flip(t, 'Quiet hours on');
    flip(t, 'Lock the Kindle');
    press(t, 'Good night');
    t.until(function () { return lockShown(); }, 'the Kindle locks (here: the lock screen\u2019s picture)', 8000)
      .ok(function () { return KOS.settings.get('notify.quiet', false) === true; }, 'quiet hours are on');
    A.tapEl(t, 'the lock screen', function () { return document.querySelector('#overlay img[src*="lockscreen/preview"]'); });
    t.noOverlay();
    night(t, 'Lock the Kindle [on]', 'with everything as it should be');
    t.ok(function () { return facts() === 'No alarm is set. Quiet hours are on, 22:00 to 07:00. Pip is asleep already. Tomorrow: Dentist at 10:00 (1 more that day), and 2 tasks due.' || facts(); }, 'quiet hours are among what stands as it is');
    press(t, 'Not now');
    t.noOverlay();
    K.noErrors(t);
    return done(t);
  });

  T('The alarm in \u201cgood night\u201d: one that rings is said with its day and hour; one that waits switched off is offered, never switched on by itself, and rings after the yes; twelve-hour clocks read 7:00 AM', function (t) {
    seed(t);
    setLight(t, 0);
    K.put(t, 'clock', 'alarms', [{ id: 'ph-a1', time: '07:00', days: [0, 1, 2, 3, 4, 5, 6], on: true, label: '', sunrise: 0 }]);
    openFind(t);
    night(t, 'Quiet hours on [off], Pip to bed [on], Lock the Kindle [on]', 'with the light out already and an alarm set');
    t.ok(function () { return /^Your alarm rings (today|tomorrow) at 07:00\. Tomorrow: /.test(facts()) || facts(); }, 'the alarm that rings is said with its day and hour');
    press(t, 'Not now');
    t.noOverlay();
    // two that wait: the morning's is the one offered
    K.put(t, 'clock', 'alarms', [
      { id: 'ph-a2', time: '18:30', days: [], on: false, label: 'Tea', sunrise: 0 },
      { id: 'ph-a1', time: '07:00', days: [1, 2, 3, 4, 5], on: false, label: 'Work', sunrise: 0 }]);
    night(t, 'Alarm at 07:00 on [off], Quiet hours on [off], Pip to bed [on], Lock the Kindle [on]', 'with alarms that wait switched off');
    t.ok(function () { return sub('Alarm at 07:00 on') === 'Clock \u00B7 Work \u00B7 Weekdays' || sub('Alarm at 07:00 on'); }, 'the morning\u2019s alarm, with its name and days')
      .ok(function () { return !/alarm/i.test(facts()) || facts(); }, 'and nothing is said of an alarm that rings: none does');
    inSight(t, 'five things to change, and both buttons still in sight');
    flip(t, 'Alarm at 07:00 on');
    flip(t, 'Pip to bed');
    flip(t, 'Lock the Kindle');
    press(t, 'Good night');
    t.toast('Good night.').noOverlay()
      .kv('clock', 'alarms', function (l) { return !!l && l.length === 2 && l[1].id === 'ph-a1' && l[1].on === true && l[0].on === false && l[1].label === 'Work' || JSON.stringify(l); }, 6000);
    got(t, '/api/alarm', function (st) { return !!st && !!st.next && st.next.id === 'ph-a1' || JSON.stringify(st); }, 'the kernel will ring it');
    pet(t, function (v) { return !v.bed; }, 'Pip, switched off on the sheet, is still up');
    // the next time: the alarm rings, so it is said; what was switched on is remembered
    K.set(t, { clock24h: false });
    night(t);
    t.until(function () { return /^Your alarm rings (today|tomorrow|on \w+day) at 7:00 AM\. /.test(facts()) || facts(); }, 'now it rings, said by a twelve-hour clock', 4000)
      .ok(function () { return rows() === 'Quiet hours on [off], Pip to bed [off], Lock the Kindle [off]' || rows(); }, 'and the switches stand as they were left')
      .ok(function () { return sub('Quiet hours on') === '10:00 PM to 7:00 AM, every night from now on' || sub('Quiet hours on'); }, 'the quiet hours too');
    press(t, 'Not now');
    t.noOverlay();
    K.noErrors(t);
    return done(t);
  });

  // ------------------------------------------------------------ its card

  T('Its card on the lock screen at the two ends of the day: a morning word over the day ahead, an evening look back by the day\u2019s name over the day to come; each has its switch in Settings \u203a Companion, shown only where the card is; no card, no words', function (t) {
    var day = null;
    function card(t, check, what) { return got(t, '/api/pet/card', function (c) { return check(c || {}) || JSON.stringify(c); }, what); }
    function wd(n) { return KOS.time.DAYS[new Date(day.getFullYear(), day.getMonth(), day.getDate() + n).getDay()]; }
    seed(t, { kind: 'fox', name: 'Pip', out: true, days: 4, at: '09:00' });
    K.save(t, KEYS.concat(['journal/entries']), SET.concat(['lockscreen']));
    K.set(t, { lockscreen: { widget: 'pet', enabled: true, style: 'tab', brief: false } });
    // the day is the pet's clock's: what is planned and done is put on that day
    t.step('a day of its own: an event, tasks due and done, a Focus session', function (d) {
      P.post('/api/pet/clock', {}, function (err, c) {
        if (err || !c) return d('the test clock: ' + (err ? err.message : 'no answer'));
        day = KOS.time.of(c.now);
        var on = function (n) { return U.ymd(new Date(day.getFullYear(), day.getMonth(), day.getDate() + n)); }, left = 4;
        var one = function (e) { if (e) return d(e.message); if (!--left) d(); };
        KOS.kv('calendar').put('events', [
          { id: 'ph-c1', title: 'Dentist', date: on(0), time: '10:00', end: '10:30', repeat: 'none' },
          { id: 'ph-c2', title: 'Choir', date: on(1), time: '19:00', end: '20:00', repeat: 'none' }], one);
        KOS.kv('todo').put('items', [
          { id: 'ph-d1', text: 'Buy paint', done: false, due: on(0), priority: 0, list: 'Personal', created: now },
          { id: 'ph-d2', text: 'Pay the rent', done: false, due: on(-2), priority: 0, list: 'Personal', created: now },
          { id: 'ph-d3', text: 'Post the letter', done: true, doneAt: on(0), due: on(0), priority: 0, list: 'Personal', created: now },
          { id: 'ph-d4', text: 'Sort the tins', done: false, due: on(1), priority: 0, list: 'Personal', created: now }], one);
        KOS.kv('focus').put('log', [{ date: on(0), minutes: 25 }], one);
        KOS.kv('journal').put('entries', {}, one);
      });
    });
    card(t, function (c) { return /^Good morning!( [\u2212\d]+\u00B0(, [a-z][a-z ]*)?\.)?$/.test(c.line || '') && c.sub === '10:00 Dentist \u00B7 2 due'; }, 'at nine: good morning, and under it the first event and what is due');
    // its switches, where the card is
    t.launch('settings', { section: 'companion', only: true })
      .until(function () { return !!K.row('Morning word') && !!K.row('Evening look back') || K.titles().join(', '); }, 'Settings \u203a Companion has a switch for each', 8000)
      .ok(function () { return K.sub(K.row('Morning word')) === 'Until noon: the weather, the first event, what is due' || K.sub(K.row('Morning word')); }, 'the morning word: until noon')
      .ok(function () { return K.sub(K.row('Evening look back')) === 'From eight in the evening: the day that was, and tomorrow' || K.sub(K.row('Evening look back')); }, 'the look back: from eight')
      .tap('switch Morning word')
      .setting('pet.morning', function (v) { return v === false; });
    card(t, function (c) { return !!c.line && !/Good morning/.test(c.line) && /^Day \d+ together$/.test(c.sub); }, 'switched off: its card as ever');
    t.tap('switch Morning word').setting('pet.morning', function (v) { return v === true; });
    card(t, function (c) { return /^Good morning!/.test(c.line || ''); }, 'and on again');
    // the morning brief has the morning when it is on
    K.set(t, { lockscreen: { brief: true } });
    t.back().launch('settings', { section: 'companion', only: true })
      .until(function () { return K.sub(K.row('Morning word')) === 'The morning brief has its place while that is on' || K.sub(K.row('Morning word')); }, 'with the morning brief on, the switch says who has the morning', 8000);
    card(t, function (c) { return !/Good morning/.test(c.line || ''); }, 'and its card does not say it too');
    K.set(t, { lockscreen: { brief: false } });
    // eight in the evening
    P.clock(t, { at: '20:00' });
    P.shape(t, 'awake, and just seen', function (v, n) { well(v, n); });
    card(t, function (c) {
      return new RegExp('^' + wd(0) + ': 1 task done(, | and )25 min of focus').test(c.line || '') && /\.$/.test(c.line) && c.sub === wd(1) + ': 19:00 Choir \u00B7 3 due';
    }, 'at eight: the day by its name with what was done, and the day to come under it');
    t.tap('switch Evening look back').setting('pet.evening', function (v) { return v === false; });
    card(t, function (c) { return !!c.line && c.line.indexOf(':') < 0 && /^Day \d+ together$/.test(c.sub); }, 'switched off: its card as ever');
    t.tap('switch Evening look back').setting('pet.evening', function (v) { return v === true; });
    // asleep: it says nothing itself, tomorrow stands
    P.shape(t, 'tucked in', function (v, n) { well(v, n); v.bed = n; v.tucked = true; });
    card(t, function (c) { return c.line === 'Pip is asleep.' && c.sub === wd(1) + ': 19:00 Choir \u00B7 3 due'; }, 'asleep it says nothing itself, and tomorrow stands under it');
    // no card, no words; and the switches go with it
    K.set(t, { lockscreen: { widget: 'quote' } });
    card(t, function (c) { return !c.line && !c.sub; }, 'with another card chosen there is none of it');
    t.back().launch('settings', { section: 'companion', only: true })
      .until(function () { return !!K.row('Lock screen') && !K.row('Morning word') && !K.row('Evening look back') || K.titles().join(', '); }, 'and Settings shows no switch for a card that is not there', 8000);
    K.set(t, { lockscreen: { widget: 'pet' }, pet: { quiet: true } });
    card(t, function (c) { return !c.line && !c.sub; }, 'kept to its room, its card is empty');
    K.noErrors(t);
    return done(t);
  });

  // ------------------------------------------------------------ its suggestions

  // the rows under "A suggestion": [{el, title, sub}]
  function tipRows() {
    var s = ST.layer().querySelectorAll('.find-res .section-title'), out = [];
    for (var i = 0; i < s.length; i++) {
      if (ST.norm(s[i].textContent).toLowerCase() !== 'a suggestion') continue;
      var r = s[i].nextSibling.querySelectorAll('.row');
      for (var j = 0; j < r.length; j++) out.push({ el: r[j], title: ST.norm(r[j].querySelector('.r-title').textContent), sub: r[j].querySelector('.r-sub') ? ST.norm(r[j].querySelector('.r-sub').textContent.replace(/\u00a0/g, ' ')) : '' });
    }
    return out;
  }
  function tipShown() { var r = tipRows(); return r.length ? said() + ' | ' + r.map(function (x) { return x.title + ' / ' + x.sub; }).join(' | ') : '(no suggestion: ' + (ST.layer().querySelector('.find-res .empty') ? 'the empty page' : ST.norm(ST.layer().querySelector('.find-res').textContent).slice(0, 60)) + ')'; }
  function emptyAsk() { var e = ST.layer().querySelector('.find-res .empty'); return !!e && !tipRows().length && said() === '' && /Ask Pip/.test(e.textContent); }
  function tapTip(t, n, what) { return A.tapEl(t, what, function () { var r = tipRows()[n]; return r && r.el; }); }

  T('Its quiet suggestion on the empty \u201cAsk\u201d page: one a day and each only once; its row opens the place and changes nothing; \u201cNot this kind again\u201d switches the kind off, and Settings \u203a Companion \u203a Suggestions brings it back; none while something is typed, none for a child whose apps they are not', function (t) {
    var day = null, errs = K.noErrors(t);
    function on(n) { return U.ymd(new Date(day.getFullYear(), day.getMonth(), day.getDate() + n)); }
    function date(n) { var d = new Date(day.getFullYear(), day.getMonth(), day.getDate() + n); return d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()]; }
    function things(t, what) {
      return t.step(what || 'its owner\u2019s things: two tasks that have waited, a journal a week without a page', function (d) {
        P.post('/api/pet/clock', {}, function (err, c) {
          if (err || !c) return d('the test clock: ' + (err ? err.message : 'no answer'));
          day = KOS.time.of(c.now);
          var left = 2, one = function (e) { if (e) return d(e.message); if (!--left) d(); }, j = {};
          j[on(-8)] = { text: 'A page from last week.', mood: 3 };
          KOS.kv('todo').put('items', [
            { id: 'ph-s1', text: 'Pay the rent', done: false, due: on(-9), priority: 0, list: 'Personal', created: now },
            { id: 'ph-s2', text: 'Call the plumber', done: false, due: on(-5), priority: 0, list: 'Personal', created: now },
            { id: 'ph-s3', text: 'Buy paint', done: false, due: on(1), priority: 0, list: 'Personal', created: now }], one);
          KOS.kv('journal').put('entries', j, one);
        });
      });
    }
    function nextDay(t) {
      P.clock(t, { add: P.DAY });
      shape(t, 'the next day, and it is well and awake', function (v, n) { well(v, n); });
      return things(t, 'the same things, a day on');
    }
    function tipIs(t, want, what) { return got(t, '/api/pet/tip', function (r) { return want(r && r.tip) || JSON.stringify(r && r.tip); }, what); }
    seed(t, { kind: 'fox', name: 'Pip', out: true, days: 4, at: '10:00' });
    K.save(t, ['journal/entries', 'habits/items', 'pet/tips'], ['autoBackup', 'kids', 'appLock']);
    K.set(t, { autoBackup: true, pet: { suggest: true, suggestKinds: { alarm: true, overdue: true, habit: true, book: true, journal: true, backup: true } } });
    K.put(t, 'calendar', 'events', []);
    K.put(t, 'habits', 'items', []);
    K.put(t, 'pet', 'tips', null);
    things(t);
    // a test of something else never meets one: the test clock holds them back until they are asked for
    tipIs(t, function (x) { return x === null; }, 'as the other tests find it, it has no suggestion to make');
    openFind(t).until(function () { return emptyAsk() || tipShown(); }, 'and its Ask page is the empty one', 8000);
    t.back();
    P.clock(t, { tips: true });
    // the day's one: the task that has waited longest
    openFind(t)
      .until(function () {
        return tipShown() === '\u201cPay the rent\u201d has waited since ' + date(-9) + '. Shall we look at it? | Pay the rent / To-Do \u00B7 due ' + date(-9) + ' | Not this kind again / Settings \u203a Companion brings it back' || tipShown();
      }, 'it names the task that has waited longest, with the way there and the way to hear no more of the kind', 8000)
      .ok(function () { return !ST.layer().querySelector('.find-res .empty') || 'the empty page stands under it'; }, 'in place of the empty page, not above it')
      .ok(function () {
        var r = tipRows(), i, e;
        for (i = 0; i < r.length; i++) {
          e = r[i].el.querySelectorAll('.r-title, .r-sub');
          for (var j = 0; j < e.length; j++) if (e[j].scrollWidth > e[j].clientWidth + 1) return '\u201c' + ST.norm(e[j].textContent) + '\u201d is cut';
        }
        return true;
      }, 'no word of its rows is cut');
    // typing takes it away, an empty field brings the same one back
    t.type(FIELD, 'paint')
      .until(function () { return !tipRows().length && /Buy paint/.test(ST.layer().querySelector('.find-res').textContent) || tipShown(); }, 'something typed: the results, and no suggestion', 8000)
      .type(FIELD, '')
      .until(function () { return /^\u201cPay the rent\u201d has waited/.test(tipShown()) || tipShown(); }, 'the field emptied: the day\u2019s one again', 8000);
    t.back();
    openFind(t).until(function () { return /^\u201cPay the rent\u201d has waited/.test(tipShown()) || tipShown(); }, 'opened again the same day: the same one', 8000);
    // its row opens the place; nothing was changed
    tapTip(t, 0, 'its row');
    K.isApp(t, 'todo');
    t.until(function () { return D.bar() === 'Edit task' || D.bar(); }, 'the task opens in To-Do', 8000)
      .kv('todo', 'items', function (l) { return l && l.length === 3 && !l[0].done && l[0].text === 'Pay the rent' || JSON.stringify(l); })
      .back().back()
      .until(function () { return KOS.shell.current === '__find' && emptyAsk() || KOS.shell.current + ': ' + tipShown(); }, 'Back: its Ask page again, the empty one now', 8000);
    tipIs(t, function (x) { return x === null; }, 'taken: none more today');
    t.back();
    // the next day another kind (not a list of late tasks read out day by day), and that one put away for good
    nextDay(t);
    openFind(t)
      .until(function () { return tipShown() === 'Your journal\u2019s last page is from ' + date(-8) + '. A line about today? | Write today\u2019s page / Journal \u00B7 the last one is from ' + date(-8) + ' | Not this kind again / Settings \u203a Companion brings it back' || tipShown(); },
        'the next day: the journal, a week without a page', 8000);
    tapTip(t, 1, '\u201cNot this kind again\u201d');
    t.toast('No more of that kind.')
      .setting('pet.suggestKinds.journal', function (v) { return v === false; })
      .until(function () { return emptyAsk() || tipShown(); }, 'and the page is the empty one', 8000);
    tipIs(t, function (x) { return x === null; }, 'none more today');
    t.back();
    // Settings: the kind is off there, and comes back there
    t.launch('settings', { section: 'companion', only: true })
      .until(function () { var r = K.row('Suggestions'); return !!r && ST.norm(r.querySelector('.r-end').textContent) === '5 of 6' || (r ? ST.norm(r.textContent) : K.titles().join(', ')); }, 'Settings \u203a Companion: Suggestions, 5 of 6', 8000)
      .ok(function () { return K.sub(K.row('Suggestions')) === 'One a day at most, where you ask it; each only once' || K.sub(K.row('Suggestions')); }, 'said in a line')
      .tap('Suggestions')
      .until(function () { return D.bar() === 'Suggestions' && K.titles().join(',') === 'Suggestions,An early day,A task that has waited,A habit near its week,A book left lying,The journal,Backups' || K.titles().join(','); }, 'its page: the switch for all of them, and one for each kind', 8000)
      .ok(function () { var w = K.row('The journal').querySelector('.switch'); return !!w && !/\bon\b/.test(w.className) || 'its switch is on'; }, '\u201cThe journal\u201d is switched off')
      .ok(function () {
        var rows = ST.layer().querySelectorAll('.row'), i, e, j;
        for (i = 0; i < rows.length; i++) { e = rows[i].querySelectorAll('.r-title, .r-sub'); for (j = 0; j < e.length; j++) if (e[j].scrollWidth > e[j].clientWidth + 1) return '\u201c' + ST.norm(e[j].textContent) + '\u201d is cut'; }
        return true;
      }, 'no word of its rows is cut')
      .tap('switch The journal')
      .setting('pet.suggestKinds.journal', function (v) { return v === true; })
      .tap('switch Suggestions')
      .setting('pet.suggest', function (v) { return v === false; })
      .until(function () { return K.titles().join(',') === 'Suggestions' || K.titles().join(','); }, 'all of them off: the kinds are not asked for', 6000)
      .back()
      .until(function () { var r = K.row('Suggestions'); return !!r && ST.norm(r.querySelector('.r-end').textContent) === 'Off' || 'the row says ' + (r ? ST.norm(r.textContent) : 'nothing'); }, 'and Companion says Off', 8000);
    nextDay(t);
    tipIs(t, function (x) { return x === null; }, 'switched off, it makes none the next day');
    K.set(t, { pet: { suggest: true } });
    // each only once: the first task is never named again, the other one is
    openFind(t)
      .until(function () { return /^\u201cCall the plumber\u201d has waited since /.test(tipShown()) || tipShown(); }, 'switched on again: the other task (the first is never named twice, nor is the journal\u2019s)', 8000);
    t.back();
    // a child's Kindle: only what opens one of the child's own apps (the kernel leaves the others out,
    // kernel/petsuggest_test.go; here the page's own guard, for a profile the kernel has not heard of yet)
    nextDay(t);
    t.home()['do']('a Kids profile with the pet and Notes', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet', 'notes'] } }); });
    fresh(t);
    openFind(t).until(function () { return emptyAsk() || tipShown(); }, 'for a child without To-Do or the Journal, the Ask page is the empty one', 8000);
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    fresh(t);
    nextDay(t);
    t.step('a task more that has waited', function (d) {
      KOS.kv('todo').put('items', [{ id: 'ph-s4', text: 'Water the fern', done: false, due: on(-4), priority: 0, list: 'Personal', created: now }], function (e) { d(e ? e.message : null); });
    });
    // the biggest letters in the widest font, larger targets: whole, and both rows can be reached
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'mono' });
    openFind(t)
      .until(function () { return /^\u201cWater the fern\u201d has waited since /.test(tipShown()) || tipShown(); }, 'at 140 % in Mono with larger targets: the same one', 8000)
      .ok(function () {
        var r = tipRows(), i, e, j, l = ST.layer().querySelector('.ask-line');
        if (l && l.scrollWidth > l.clientWidth + 1) return 'its line is cut';
        for (i = 0; i < r.length; i++) { e = r[i].el.querySelectorAll('.r-title, .r-sub'); for (j = 0; j < e.length; j++) if (e[j].scrollWidth > e[j].clientWidth + 1) return '\u201c' + ST.norm(e[j].textContent) + '\u201d is cut'; }
        return true;
      }, 'nothing of it is cut');
    tapTip(t, 1, '\u201cNot this kind again\u201d, reached there too');
    t.toast('No more of that kind.')
      .setting('pet.suggestKinds.overdue', function (v) { return v === false; });
    errs.check();
    return done(t);
  });

  // (written after the backup's row was found to point at a part of Settings that isn't there: "backups" for "backup")
  // The class of "something an action brings lies under the fold": the row a
  // sentence makes, and a suggestion's two rows, with the keyboard up and the
  // text at 140 % (in Mono the suggestion's own line is five lines long).
  T('The first row stays above the keyboard: at 140 % in Mono the Companion\u2019s word goes under the rows it speaks of, at 100 % it stands over them; an answer of its own stays on top', function (t) {
    var errs = K.noErrors(t);
    function lay() {
      var L = ST.layer(), says = L.querySelector('.ask-says'), res = L.querySelector('.find-res'), row = res && res.querySelector('.row'), sc = L.querySelector('.body');
      if (!says || !row || !sc) return null;
      var r = row.getBoundingClientRect(), b = sc.getBoundingClientRect(), s = says.getBoundingClientRect();
      return { rowTop: Math.round(r.top), rowBottom: Math.round(r.bottom), edge: Math.round(b.bottom), saysTop: Math.round(s.top), saysBottom: Math.round(s.bottom), hidden: U.hasClass(says, 'hidden'),
        kb: !!(KOS.keyboard && KOS.keyboard.shown()), title: ST.norm(row.querySelector('.r-title').textContent) };
    }
    function told(l) { return l ? l.title + ': row ' + l.rowTop + '\u2013' + l.rowBottom + ', its word ' + l.saysTop + '\u2013' + l.saysBottom + (l.hidden ? ' (hidden)' : '') + ', the keyboard\u2019s edge ' + l.edge + (l.kb ? '' : ' (no keyboard)') : 'no row yet'; }
    function inSight(t, what, over) {
      return t.until(function () {
        var l = lay();
        return !!l && l.kb && !l.hidden && l.rowBottom <= l.edge + 1 && (over ? l.saysBottom <= l.rowTop : l.saysTop >= l.rowBottom) || told(l);
      }, what, 6000);
    }
    seed(t, { kind: 'fox', name: 'Pip', out: true, days: 40, at: '14:00' });
    K.put(t, 'todo', 'items', []);
    openFind(t).type(FIELD, 'add milk', { keep: true });
    inSight(t, 'at 100 % its word stands over the row it speaks of, both above the keyboard', true);
    t.back();
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'mono' });
    openFind(t).type(FIELD, 'add milk', { keep: true });
    inSight(t, 'at 140 % in Mono the row is above the keyboard, and its word under it', false);
    // what a tap would do is read whole, in the widest letters at the biggest size
    U.each(['focus 45', 'good night', 'add stamps to work tomorrow'], function (typed) {
      t.type(FIELD, typed, { keep: true })
        .until(function () { return doRows().length === 1 && !/Milk/.test(job()) || job(); }, '“' + typed + '” offers its job', 9000)
        .ok(function () {
          var e = doRows()[0].el.querySelectorAll('.r-title, .r-sub');
          for (var j = 0; j < e.length; j++) if (e[j].scrollWidth > e[j].clientWidth + 1) return '“' + ST.norm(e[j].textContent) + '” is cut';
          return true;
        }, 'no word of the job “' + typed + '” is cut in Mono at 140 %');
    });
    // its word that is the answer itself stays on top, whatever lies under it
    t.type(FIELD, 'how are you', { keep: true });
    t.until(function () {
      var L = ST.layer(), says = L.querySelector('.ask-says'), res = L.querySelector('.find-res');
      return !!says && !U.hasClass(says, 'hidden') && says.nextSibling === res && /\S/.test(says.textContent) && !doRows().length;
    }, 'spoken to, its answer stands on top', 8000);
    t.back();
    // a suggestion: a task that has waited, its line long in Mono
    K.put(t, 'todo', 'items', [{ id: 'st-late', text: 'Bring the borrowed ladder back', done: false, due: A.ymd(-9), priority: 0, list: 'Personal', created: Date.now() - 12 * 864e5 }]);
    K.set(t, { pet: { suggest: true, suggestKinds: { overdue: true } } });
    t.step('suggestions on, for this page', function (d) { P.post('/api/pet/clock', { tips: true }, function () { d(); }); });
    openFind(t).until(function () { return tipRows().length === 2 || tipShown(); }, 'the suggestion is there', 9000);
    inSight(t, 'a suggestion at 140 % in Mono: its first row is above the keyboard, its line under the rows', false);
    // the keyboard put away: there is room, and its line stands over its rows again
    t.do(function () { KOS.keyboard.hide(); })
      .until(function () { var l = lay(); return !!l && !l.kb && l.saysBottom <= l.rowTop || told(lay()); }, 'the keyboard put away: its line is over its rows again', 6000);
    t.back();
    K.set(t, { textScale: 1, bigTargets: false, font: 'sans' });
    t.step('suggestions off again', function (d) { P.post('/api/pet/clock', { tips: false }, function () { d(); }); });
    done(t);
    errs.check();
  });

  T('Every kind of suggestion leads somewhere: the place each row opens is there, its icon is one of the OS\u2019s, and Settings has a switch for every kind the kernel knows', function (t) {
    var places = null, kinds = null, errs = K.noErrors(t);
    function open(t, kind) {
      return t.home().step('the place of \u201c' + kind + '\u201d is opened', function (d) {
        var pl = places && places[kind];
        if (!pl) return d('the kernel names no place for it');
        KOS.shell.launch(pl.app, pl.params || {}, { stack: true });
        setTimeout(d, 300);
      });
    }
    seed(t, { kind: 'fox', name: 'Pip', out: true, days: 4, at: '10:00' });
    t.step('where each kind leads, as the kernel has it', function (d) {
      KOS.get('/api/pet/tip?places=1', function (err, r) {
        if (err || !r || !r.places || !r.kinds) return d('no answer: ' + (err ? err.message : JSON.stringify(r)));
        places = r.places; kinds = r.kinds;
        d();
      });
    });
    t.ok(function () {
      var known = {}, i, pl;
      U.each(KOS.apps.list(), function (a) { known[a.id] = 1; });
      if (kinds.join(',') !== 'alarm,overdue,habit,book,journal,backup') return 'the kinds are ' + kinds.join(',');
      for (i = 0; i < kinds.length; i++) {
        pl = places[kinds[i]];
        if (!pl) return kinds[i] + ' has no place';
        if (!KOS.icons[pl.icon]) return kinds[i] + ': there is no icon \u201c' + pl.icon + '\u201d';
        if (!known[pl.app]) return kinds[i] + ': there is no app \u201c' + pl.app + '\u201d';
      }
      return true;
    }, 'six kinds, each with an app that is installed and an icon that exists');
    open(t, 'alarm');
    K.isApp(t, 'clock');
    t.until(function () { var b = ST.layer().querySelector('.seg button.on'); return !!b && ST.norm(b.textContent) === 'Alarm' || 'the tab is ' + (b ? ST.norm(b.textContent) : 'none'); }, 'an early day: Clock, on its Alarm tab', 8000);
    open(t, 'habit');
    K.isApp(t, 'habits');
    open(t, 'journal');
    K.isApp(t, 'journal');
    t.until(function () { return !!ST.layer().querySelector('textarea') || D.bar(); }, 'the journal: today\u2019s page, ready to write', 8000);
    open(t, 'backup');
    K.isApp(t, 'settings');
    t.until(function () { return D.bar() === 'Backup & restore' && !!K.row('Back up every day') || D.bar() + ': ' + K.titles().join(','); }, 'backups: Settings \u203a Backup & restore, with the daily one\u2019s switch', 8000);
    open(t, 'overdue');
    K.isApp(t, 'todo');
    open(t, 'book');
    K.isApp(t, 'library');
    // Settings names every kind the kernel knows, and no other
    t.home().launch('settings', { section: 'suggestions', only: true })
      .until(function () { return D.bar() === 'Suggestions' && K.titles().length === kinds.length + 1 || D.bar() + ': ' + K.titles().join(','); }, 'Settings \u203a Companion \u203a Suggestions: one switch for all, and one for each of the six', 8000);
    t.step('each switch is that kind\u2019s own', function (d) {
      var rows = ST.layer().querySelectorAll('.row'), i = 0;
      // (the first row is the switch for all of them)
      (function next() {
        if (i >= kinds.length) return d();
        var kind = kinds[i], sw = rows[i + 1] && rows[i + 1].querySelector('.switch');
        if (!sw) return d('no switch for ' + kind);
        var was = KOS.settings.get('pet.suggestKinds.' + kind, true) !== false;
        ST.press(sw);
        setTimeout(function () {
          var is = KOS.settings.get('pet.suggestKinds.' + kind, true) !== false;
          if (is === was) return d('the switch in row ' + (i + 2) + ' (' + ST.norm(rows[i + 1].querySelector('.r-title').textContent) + ') does not change \u201c' + kind + '\u201d');
          ST.press(sw);
          setTimeout(function () { i++; next(); }, 250);
        }, 250);
      })();
    });
    errs.check();
    return done(t);
  });

  T('Odd ones: by day a rested pet isn\u2019t tired and nobody is told it sleeps; without a pet the sheet has no bed; kept to its room neither; twenty sheets leave nothing behind; at the largest text in Mono the last button is reached page by page and by finger', function (t) {
    // midday, well rested: it says so itself
    seed(t, { kind: 'fox', name: 'Pip', out: true, days: 4, at: '12:00' });
    setLight(t, 0);
    openFind(t);
    night(t, 'Quiet hours on [off], Pip to bed [on], Lock the Kindle [on]', 'at midday');
    flip(t, 'Lock the Kindle');
    press(t, 'Good night');
    t.toast(/^Good night\. Pip isn\u2019t tired\.$/).noOverlay();
    pet(t, function (v) { return !v.bed; }, 'and it is up');
    // twenty sheets, opened and put away: nothing grows
    var nodes = 0, eyes = 0;
    night(t);
    press(t, 'Not now');
    t.noOverlay()['do']('counted', function () { nodes = document.getElementsByTagName('*').length; eyes = KOS.pet.kept(); });
    for (var i = 0; i < 20; i++) { night(t); press(t, 'Not now'); t.noOverlay(); }
    t.ok(function () { var n = document.getElementsByTagName('*').length; return n <= nodes + 4 || nodes + ' elements before, ' + n + ' after twenty sheets'; }, 'twenty sheets later the page holds no more than after the first')
      .ok(function () { return KOS.pet.kept() <= eyes + 1 || eyes + ' watched before, ' + KOS.pet.kept() + ' after'; }, 'and nobody more watches the pet');
    // kept to its room (Quiet): Find, and a sheet without its bed
    K.set(t, { pet: { quiet: true } });
    openFind(t, 'Find');
    night(t, 'Quiet hours on [off], Lock the Kindle [off]', 'with the pet kept to its room');
    t.ok(function () { return !/Pip/.test(ST.textIn(sheet())) || ST.textIn(sheet()); }, 'it is not spoken of');
    press(t, 'Not now');
    t.noOverlay();
    K.set(t, { pet: { quiet: false } });
    // no pet at all
    given(t, null);
    fresh(t);
    openFind(t, 'Find');
    // (a pet that left took everything of its own along, also how the switches stood: the sheet begins afresh)
    night(t, 'Quiet hours on [off], Lock the Kindle [on]', 'with no pet');
    press(t, 'Not now');
    t.noOverlay();
    // the largest text, Mono, large targets: more than the screen holds, and its last button is reached
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 4, at: '21:30' });
    fresh(t);
    setLight(t, 12);
    K.put(t, 'clock', 'alarms', [{ id: 'ph-a1', time: '07:00', days: [1, 2, 3, 4, 5], on: false, label: 'Work', sunrise: 0 }]);
    K.put(t, 'pet', 'night', null);
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'mono', scrollMode: 'pages' });
    t.wait(900);
    openFind(t);
    night(t, 'Alarm at 07:00 on [off], Quiet hours on [off], Pip to bed [on], Front light off [on], Lock the Kindle [on]', 'at the largest text');
    t.ok(function () {
      var s = sheet(), l = s.querySelectorAll('.r-title, .r-sub, .night-facts, p'), i;
      for (i = 0; i < l.length; i++) if (l[i].scrollWidth > l[i].clientWidth + 1) return '\u201c' + ST.norm(l[i].textContent) + '\u201d is cut';
      return true;
    }, 'none of its words is cut');
    t.step('page by page to its end', function (d) {
      var n = 0;
      (function turn() {
        var b = button('Good night'), r = b.getBoundingClientRect(), s = sheet().getBoundingClientRect();
        if (r.bottom <= s.bottom + 1 && r.top >= s.top) return d();
        var next = sheet().querySelector('.pg-next, [aria-label="Next page"]');
        if (!next || ++n > 8) return d('the button \u201cGood night\u201d is not reached after ' + n + ' pages (it ends at ' + Math.round(r.bottom) + ' of ' + Math.round(s.bottom) + ')');
        next.click();
        setTimeout(turn, 500);
      })();
    });
    press(t, 'Not now');
    t.noOverlay();
    K.set(t, { scrollMode: 'finger' });
    t.wait(600);
    night(t);
    t.step('by finger to its end', function (d) {
      var body = sheet().querySelector('.sheet-body');
      if (!body) { var r0 = button('Good night').getBoundingClientRect(); return d(r0.bottom <= window.innerHeight + 1 ? null : 'no part of the sheet scrolls, and its button ends at ' + Math.round(r0.bottom)); }
      body.scrollTop = body.scrollHeight;
      setTimeout(function () {
        var r = button('Good night').getBoundingClientRect(), s = sheet().getBoundingClientRect();
        d(r.bottom <= s.bottom + 1 && r.top >= s.top ? null : 'scrolled to its end, the button ends at ' + Math.round(r.bottom) + ' of ' + Math.round(s.bottom));
      }, 400);
    });
    press(t, 'Not now');
    t.noOverlay();
    K.noErrors(t);
    return done(t);
  }, { timeout: 360000 });
})();

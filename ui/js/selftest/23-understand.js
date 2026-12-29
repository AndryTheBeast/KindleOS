/* Understanding (ui/js/understand.js, kernel/tinyai.go, kernel/tiny): a
 * sentence typed into Find that is no command. The Kindle's own model says
 * what kind of request it is; Find shows a "Do" row; the tap is the yes.
 * Every kind of request is asked for as a person would write it, in English
 * and in Portuguese; then the sentences it must NOT act on (not sure,
 * nonsense, talk), and finding by meaning with a made-up model of meanings
 * (the kernel tool "tiny-ai").
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  // (ST.kit comes with a later file: looked up when a test runs)
  var K = { save: function (t, keys, settings) { return ST.kit.save(t, keys, settings); }, restore: function (t) { return ST.kit.restore(t); } };
  var T = function (name, fn, o) { ST.test('Understanding', name, function (t) { A.adult(t); return fn(t); }, o); };
  var FIELD = 'Search apps, notes, tasks, events…';

  function seed(t, app, key, value) {
    return t['do']('forget the cached ' + app + '/' + key, function () { try { localStorage.removeItem('kos.kv.' + app + '.' + key); } catch (e) {} })
      .api('PUT', '/api/kv/' + app + '/' + key, value);
  }
  function openFind(t) {
    return t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find'; }, 'Find is open');
  }
  function group(name) {
    var s = ST.layer().querySelectorAll('.section-title');
    for (var i = 0; i < s.length; i++) if (ST.norm(s[i].textContent).toLowerCase() === name.toLowerCase()) return s[i].nextSibling;
    return null;
  }
  function rows(name) {
    var g = group(name), out = [];
    if (!g) return out;
    var r = g.querySelectorAll('.row');
    for (var i = 0; i < r.length; i++) out.push({ el: r[i], title: ST.norm(r[i].querySelector('.r-title').textContent), sub: r[i].querySelector('.r-sub') ? ST.norm(r[i].querySelector('.r-sub').textContent) : '' });
    return out;
  }
  function row(name, title) {
    var l = rows(name);
    for (var i = 0; i < l.length; i++) if (title instanceof RegExp ? title.test(l[i].title) : l[i].title === title) return l[i];
    return null;
  }
  function doRow() { return rows('Do')[0] || null; }
  // a sentence, and the Do row it must give: its title, and its second line
  function says(t, sentence, title, sub) {
    return t.type(FIELD, sentence).until(function () {
      var r = row('Do', title), d = r || doRow(), q = ST.layer().querySelector('input');
      if (r && (sub === undefined || (sub instanceof RegExp ? sub.test(r.sub) : r.sub === sub))) return true;
      return 'in the box: \u201c' + (q ? q.value : '') + '\u201d, ' + (d ? 'the row: ' + d.title + ' (' + d.sub + ')' : 'no Do row');
    }, '“' + sentence + '” → Do: ' + title + (sub === undefined ? '' : ' (' + sub + ')'));
  }
  function tapDo(t, title) { return A.tapEl(t, 'the Do row', function () { var r = row('Do', title); return r && r.el; }); }
  function cleared(t) { return t.until(function () { return ST.layer().querySelector('input').value === '' && !group('Do'); }, 'the box is cleared, so it isn’t done twice'); }
  function backToFind(t) { return t.back().until(function () { return KOS.shell.current === '__find'; }, 'Back returns to Find'); }
  function clock(hm) { var p = hm.split(':'); return KOS.time.clock(new Date(2000, 0, 1, +p[0], +p[1])); }
  // settled: the model has answered for what stands in the field, and Find has drawn
  // (a command's own words, "switch to dark mode", are not put to the model at all)
  function settled(t, sentence) {
    return t.type(FIELD, sentence).until(function () {
      var c = KOS.commands.match(sentence);
      return KOS.understand.peek(sentence) !== undefined || c.length > 0 && !c[0].soft;
    }, 'the model has answered for “' + sentence + '”').wait(700);
  }

  T('A sentence becomes a Do row by the Kindle’s own model, and nothing is done before the tap: tasks with their day, hour and list', function (t) {
    K.save(t, ['todo/items', 'todo/lists'], []);
    seed(t, 'todo', 'items', []);
    seed(t, 'todo', 'lists', ['Personal', 'Work', 'Shopping']);
    t['do'](function () { KOS.understand.forget(); });
    openFind(t);
    says(t, 'remind me to call the dentist tomorrow at 9', 'Add the task “Call the dentist (' + clock('09:00') + ')”', 'To-Do · due tomorrow')
      .api('GET', '/api/kv/todo/items', null, function (v) { return (v || []).length === 0 || 'something was added before the tap: ' + JSON.stringify(v); });
    tapDo(t, /^Add the task “Call the dentist/);
    t.toast('Added to To-Do, due tomorrow');
    cleared(t)
      .kv('todo', 'items', function (v) { var it = v && v[0]; return v.length === 1 && it.text === 'Call the dentist (' + clock('09:00') + ')' && it.due === A.ymd(1) && it.list === 'Personal' && it.done === false; });
    // the list it names, where there is one of that name
    says(t, 'add toothpaste to the shopping list', 'Add the task “Toothpaste”', 'To-Do · no date · in Shopping');
    tapDo(t, 'Add the task “Toothpaste”');
    t.toast('Added to To-Do')
      .kv('todo', 'items', function (v) { return v.length === 2 && v[0].text === 'Toothpaste' && v[0].list === 'Shopping' && !v[0].due; });
    // a list that is not there: it says where the task goes instead
    seed(t, 'todo', 'lists', ['Personal', 'Work']);
    says(t, 'add toothpaste to the shopping list', 'Add the task “Toothpaste”', 'To-Do · no date · in Personal');
    // a day by its name, and the word that only led on to it is left out
    says(t, 'I need to send the tax form by Monday', 'Add the task “Send the tax form”', /^To-Do · due /);
    says(t, 'don’t let me forget the parcel on friday', 'Add the task “The parcel”', /^To-Do · due /);
    // in Portuguese
    says(t, 'lembra-me de comprar pão amanhã', 'Add the task “Comprar pão”', 'To-Do · due tomorrow');
    K.restore(t);
  });

  T('An event with its day and hour, one for the whole day, and a note', function (t) {
    var id = null;
    K.save(t, ['calendar/events', 'notes/items'], []);
    seed(t, 'calendar', 'events', []);
    seed(t, 'notes', 'items', []);
    openFind(t);
    says(t, 'lunch with Carla tomorrow at 1', 'Add the event “Lunch with Carla”', new RegExp('^Calendar · \\S+ \\d{1,2} \\S+, ' + clock('13:00').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
    tapDo(t, 'Add the event “Lunch with Carla”');
    t.toast(/^Added to Calendar: /);
    cleared(t)
      .kv('calendar', 'events', function (v) { var e = v && v[0]; return v.length === 1 && e.title === 'Lunch with Carla' && e.date === A.ymd(1) && e.time === '13:00' && e.end === '14:00' && e.allDay === false && e.repeat === 'none'; });
    // no hour: the whole day
    says(t, 'add a meeting with the accountant on monday', 'Add the event “Meeting with the accountant”', /^Calendar · Mon \d{1,2} \S+, all day$/);
    tapDo(t, 'Add the event “Meeting with the accountant”');
    t.toast(/^Added to Calendar: Mon .*all day$/)
      .kv('calendar', 'events', function (v) { var e = v && v[1]; return v.length === 2 && e.title === 'Meeting with the accountant' && e.allDay === true && U.parseYmd(e.date).getDay() === 1 && e.date > A.ymd(0); });
    // a note: the words after "make a note"
    says(t, 'make a note, the blue folder is in the top drawer', 'New note “The blue folder is in the top drawer”', 'Notes · opens it to go on writing');
    tapDo(t, /^New note/);
    t.until(function () { var ta = ST.layer().querySelector('textarea'); return KOS.shell.current === 'notes' && ta && ta.value === 'The blue folder is in the top drawer'; }, 'the note opens with the words')
      .kv('notes', 'items', function (v) { id = v && v[0] && v[0].id; return v.length === 1 && v[0].body === 'The blue folder is in the top drawer'; });
    backToFind(t);
    // "note that …" and "write down: …" are commands too, and sentences: the
    // model's reading leaves the words that only led on to the note out
    says(t, 'note that the gas meter reading was 4521', 'New note “The gas meter reading was 4521”');
    says(t, 'write down: the neighbours are away until the 20th', 'New note “The neighbours are away until the 20th”');
    // and the command stays the command
    says(t, 'note Call mum about Sunday', 'New note “Call mum about Sunday”');
    t['do'](function () { if (id) KOS.kv('notes').del('hist-' + id); });
    K.restore(t);
  });

  T('A timer in words, an alarm for the next morning, and an alarm for a day further off that says it repeats', function (t) {
    K.save(t, ['clock/timer', 'clock/alarms'], []);
    seed(t, 'clock', 'alarms', []);
    openFind(t);
    says(t, 'could you set a timer for ten minutes', 'Start a 10-minute timer', /^Clock · ends at /);
    tapDo(t, 'Start a 10-minute timer');
    t.until(function () { return KOS.shell.current === 'clock'; }, 'Clock opens on the timer')
      .kv('clock', 'timer', function (v) { return v && v.state === 'run' && v.total === 600000; });
    backToFind(t)['do'](function () { KOS.kv('clock').put('timer', { state: 'idle', total: 600000, end: 0, remain: 0 }); });
    says(t, 'põe um temporizador de 5 minutos', 'Start a 5-minute timer');
    // an alarm: once, at the next time the clock shows that hour
    var now = KOS.time.now(), hm = U.pad(now.getHours()) + ':' + U.pad(now.getMinutes());
    var nextIs = function (time) { return time > hm ? A.ymd(0) : A.ymd(1); };
    var once = nextIs('06:45') === A.ymd(1); // (false only in a run between midnight and 06:45)
    var title = 'Set an alarm for ' + clock('06:45') + (once ? ' tomorrow' : ''), wakes = KOS.can('light') ? ' · the front light wakes you' : '';
    says(t, 'wake me up at 6:45 tomorrow', title, once ? 'Clock · once' + wakes : /^Clock · every \S+, until you switch it off/)
      .api('GET', '/api/kv/clock/alarms', null, function (v) { return (v || []).length === 0 || 'an alarm was set before the tap'; });
    tapDo(t, title);
    t.toast('Alarm set for ' + clock('06:45') + (once ? ' tomorrow' : ''));
    cleared(t)
      .kv('clock', 'alarms', function (v) { var a = v && v[0]; return v.length === 1 && a.time === '06:45' && a.on === true && (once ? a.days.length === 0 : a.days.length === 1) && a.label === ''; });
    // no day said: the next 07:00 there is
    says(t, 'set an alarm for 7am', 'Set an alarm for ' + clock('07:00') + (nextIs('07:00') === A.ymd(0) ? ' today' : ' tomorrow'), 'Clock · once' + wakes);
    says(t, 'acorda-me às 7 da manhã', 'Set an alarm for ' + clock('07:00') + (nextIs('07:00') === A.ymd(0) ? ' today' : ' tomorrow'));
    // a day further off: the Clock repeats by the day of the week, and the row says so before the tap
    var far = (now.getDay() + 3) % 7, name = KOS.time.DAYS[far];
    says(t, 'set an alarm for 7am on ' + name.toLowerCase(), 'Set an alarm for ' + clock('07:00'), 'Clock · every ' + name + ', until you switch it off' + wakes);
    tapDo(t, 'Set an alarm for ' + clock('07:00'));
    t.toast('Alarm set for ' + clock('07:00'))
      .kv('clock', 'alarms', function (v) { return v.length === 2 && v[1].time === '07:00' && v[1].days.length === 1 && v[1].days[0] === far && v[0].time === '06:45'; });
    K.restore(t);
  });

  T('Looking something up: a day in the Calendar, a list, the weather, a word, a person, a sum', function (t) {
    K.save(t, ['todo/lists'], []);
    seed(t, 'todo', 'lists', ['Personal', 'Work', 'Shopping']);
    openFind(t);
    says(t, 'what’s on my calendar tomorrow?', /^Show \S+ \d{1,2} \S+ in the Calendar$/, 'Calendar · what is on that day');
    tapDo(t, /in the Calendar$/);
    t.until(function () { return KOS.shell.current === 'calendar'; }, 'the Calendar opens');
    backToFind(t);
    says(t, 'what’s on the shopping list?', 'Show the list “Shopping”', 'To-Do · that list alone');
    tapDo(t, 'Show the list “Shopping”');
    t.until(function () { return KOS.shell.current === 'todo'; }, 'To-Do opens');
    backToFind(t);
    says(t, 'show me my to-do list', 'Show what is to do', 'To-Do · every list');
    says(t, 'mostra-me as tarefas', 'Show what is to do');
    says(t, 'will it rain tomorrow?', 'Show the weather', /^Weather · /);
    tapDo(t, 'Show the weather');
    t.until(function () { return KOS.shell.current === 'weather'; }, 'Weather opens');
    backToFind(t);
    says(t, 'what’s the weather like in Porto this weekend', 'Show the weather', 'Weather · look for Porto under Places');
    says(t, 'what does ubiquitous mean?', 'Look up “ubiquitous” in the Dictionary', 'Dictionary');
    says(t, 'who was Florbela Espanca?', 'Look up “Florbela Espanca” on Wikipedia', /^Wikipedia · /);
    says(t, 'how much is 17 times 23', '= 391', /tap to open the Calculator$/);
    says(t, 'what’s 20% of 85?', '= 17');
    tapDo(t, '= 17');
    t.until(function () { return KOS.shell.current === 'calculator'; }, 'the Calculator opens with the sum');
    K.restore(t);
  });

  T('The Kindle itself: the light up, down, in per cent, off; the theme; Wi-Fi; the lock', function (t) {
    var theme = null, max = KOS.can('light'), was = 0;
    t['do'](function () { theme = KOS.settings.get('theme', 'paper'); KOS.settings.set({ theme: 'paper' }); was = KOS.shell.status.frontlight || 0; })
      .api('POST', '/api/system/frontlight', { level: 8 })
      ['do']('refresh the status', function () { KOS.shell.refreshStatus(); })
      .until(function () { return KOS.shell.status.frontlight === 8; }, 'the light stands at 8');
    openFind(t);
    if (max) {
      var pct = function (l) { return Math.round(l / max * 100) + '%'; }, step = Math.max(1, Math.round(max / 6));
      says(t, 'set brightness to 40%', 'Front light to ' + pct(Math.round(0.4 * max)));
      says(t, 'make the screen a bit brighter', 'Front light to ' + pct(8 + step));
      says(t, 'turn the brightness down', 'Front light to ' + pct(8 - step));
      says(t, 'luz no máximo', 'Front light to 100%');
      says(t, 'apaga a luz', 'Front light off');
      says(t, 'make the screen a bit brighter', 'Front light to ' + pct(8 + step));
      tapDo(t, 'Front light to ' + pct(8 + step));
      t.toast('Front light: ' + pct(8 + step))
        .until(function () { return KOS.shell.status.frontlight === 8 + step; }, 'the light went up one step, and the shell knows it')
        // said again, it goes on from there (and not from what the shell knew before)
        .type(FIELD, 'make the screen a bit brighter')
        .until(function () { return !!row('Do', 'Front light to ' + pct(8 + 2 * step)); }, 'a second “brighter” goes one step further');
    }
    says(t, 'switch to dark mode', 'Switch to Ink (dark)', 'Theme · from Paper (light)');
    tapDo(t, 'Switch to Ink (dark)');
    t.toast('Theme: Ink (dark)').until(function () { return U.hasClass(document.body, 't-ink'); }, 'the theme is Ink');
    says(t, 'muda para o modo escuro', 'The theme is Ink (dark)', /^Already on/);
    says(t, 'can you turn on high contrast', 'Switch to high contrast');
    says(t, 'go back to the light theme', 'Switch to Paper (light)');
    tapDo(t, 'Switch to Paper (light)');
    t.until(function () { return U.hasClass(document.body, 't-paper'); }, 'Paper again')
      ['do'](function () { KOS.settings.set({ theme: theme }); });
    // what was asked for is done late: it clears its own words from the box, and not the next ones
    t['do']('the next time a theme is set, the Kindle says so only after a second and a half', function () {
      var set = KOS.settings.set;
      KOS.settings.set = function (o, cb) { // (for once: it takes itself away)
        KOS.settings.set = set;
        return set.call(KOS.settings, o, cb && function () { var a = arguments; setTimeout(function () { cb.apply(null, a); }, 1500); });
      };
    });
    says(t, 'switch to dark mode', 'Switch to Ink (dark)');
    tapDo(t, 'Switch to Ink (dark)');
    t.type(FIELD, 'turn off the wifi').toast('Theme: Ink (dark)')
      .ok(function () { var v = ST.layer().querySelector('input').value; return v === 'turn off the wifi' || 'the box: \u201c' + v + '\u201d'; }, 'what was typed since stays in the box');
    says(t, 'turn off the wifi', 'Turn Wi-Fi off', /^Wi-Fi · saves battery/);
    says(t, 'switch to light mode', 'Switch to Paper (light)');
    tapDo(t, 'Switch to Paper (light)');
    cleared(t)['do'](function () { KOS.settings.set({ theme: theme }); });
    says(t, 'turn off the wifi', 'Turn Wi-Fi off', /^Wi-Fi · saves battery/);
    says(t, 'desliga o wifi', 'Turn Wi-Fi off');
    says(t, 'switch wi-fi on please', 'Turn Wi-Fi on', 'Wi-Fi · connects to a known network');
    says(t, 'lock the kindle', 'Lock the Kindle', 'The lock screen, as with the power button')
      .api('POST', '/api/system/frontlight', function () { return { level: was }; })
      ['do']('refresh the status', function () { KOS.shell.refreshStatus(); });
  });

  T('An app by its name in two languages; the book; Focus; a habit ticked; a translation written and not sent', function (t) {
    K.save(t, ['habits/items', 'library/lastBook'], []);
    seed(t, 'habits', 'items', [{ id: 'stu-h1', name: 'Meditate', icon: 'heart', target: 7, log: {}, created: Date.now() }]);
    t['do']('no book was begun', function () { KOS.kv('library').put('lastBook', null); })
      // somebody to ask (a key of the stand-in's), so that the page that asks has its field
      .kernel('pc-ai', { how: 'none' }, function (r) { return r.state === 'pass' || r.detail; })
      .api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (d) { return d && d.set === true; })
      .api('POST', '/api/settings', { ai: { only: false } }, function () { return true; })
      ['do']('the shell knows it', function () { KOS.settings.apply({ ai: { only: false } }); KOS.ask.look(); })
      .until(function () { return KOS.ask.ways().length > 0; }, 'somebody can be asked');
    var sent = 0;
    t.kernel('fixtures-log', {}, function (r) { sent = (r.data || []).filter(function (e) { return e.kind === 'geminiChat'; }).length; return true; });
    openFind(t);
    says(t, 'open the calculator', 'Open Calculator', 'An app of this Kindle');
    tapDo(t, 'Open Calculator');
    t.until(function () { return KOS.shell.current === 'calculator'; }, 'the Calculator opens');
    backToFind(t);
    says(t, 'abre a calculadora', 'Open Calculator');
    says(t, 'abre as notas', 'Open Notes');
    says(t, 'open my notes', 'Open Notes');
    says(t, 'go to settings', 'Open Settings');
    // no book begun: the books; one begun: where it stopped
    says(t, 'continue reading my book', 'Open your books', 'Library');
    tapDo(t, 'Open your books');
    t.until(function () { return KOS.shell.current === 'library'; }, 'the Library opens');
    backToFind(t)
      ['do']('a book was begun', function () { KOS.kv('library').put('lastBook', { title: 'A Room with a View', path: '/no/such/book.txt', at: Date.now() }); });
    says(t, 'i want to read', 'Go on reading “A Room with a View”', 'Library · where you stopped');
    says(t, 'start a 25 minute focus session', 'Open Focus', 'Focus · start a session there');
    tapDo(t, 'Open Focus');
    t.until(function () { return KOS.shell.current === 'focus'; }, 'Focus opens');
    backToFind(t);
    says(t, 'pomodoro please', 'Open Focus');
    // a habit of that name: ticked for today, once
    says(t, 'I meditated this morning', 'Tick “Meditate” for today', 'Habits · today')
      .api('GET', '/api/kv/habits/items', null, function (v) { return !v[0].log[A.ymd(0)] || 'ticked before the tap'; });
    tapDo(t, 'Tick “Meditate” for today');
    t.toast('Ticked “Meditate” for today');
    cleared(t).kv('habits', 'items', function (v) { return v.length === 1 && v[0].log[A.ymd(0)] === true; });
    says(t, 'I meditated this morning', '“Meditate” is ticked for today', 'Habits · already done');
    tapDo(t, '“Meditate” is ticked for today');
    t.toast('“Meditate” is already ticked for today');
    // no habit of that name: the app, where it can be ticked or made
    says(t, 'mark reading as done for today', 'Open Habits', 'Habits · tick it there');
    // a translation: the page that asks, with the question written and nothing sent
    says(t, 'translate obrigado into English', 'Translate “obrigado” into English', 'Ask · shows who is asked before anything is sent');
    tapDo(t, 'Translate “obrigado” into English');
    t.until(function () { return KOS.shell.current === 'ask'; }, 'Ask opens')
      .see('“obrigado”')
      .until(function () { var q = ST.layer().querySelector('input[aria-label="Your question"]'); return q && q.value === 'Translate this into English' && !ST.layer().querySelector('.aq-q'); }, 'the question is written in the field')
      .wait(800)
      .kernel('fixtures-log', {}, function (r) { return (r.data || []).filter(function (e) { return e.kind === 'geminiChat'; }).length === sent || 'something was sent before the tap on Ask'; });
    backToFind(t);
    says(t, 'how do you say good afternoon in Portuguese?', 'Translate “good afternoon” into Portuguese');
    t.api('DELETE', '/api/secrets/gemini', null, function () { return true; })
      ['do'](function () { KOS.ask.look(); });
    K.restore(t);
  });

  T('Not sure, nonsense, talk, one word, a kernel that doesn’t answer: no Do row, and Find says so', function (t) {
    K.save(t, ['notes/items', 'todo/items'], []);
    seed(t, 'notes', 'items', [{ id: 'stu-n9', title: 'Dentist tomorrow', body: 'call the dentist tomorrow at nine', pinned: false, tags: [], created: Date.now(), updated: Date.now() }]);
    seed(t, 'todo', 'items', []);
    t['do'](function () { KOS.understand.forget(); });
    openFind(t);
    settled(t, 'purple monkey dishwasher')
      .ok(function () { var u = KOS.understand.peek('purple monkey dishwasher'); return u && u.ask === true && u.sure < 0.6; }, 'the model is not sure, and says how little')
      .ok(function () { return !group('Do'); }, 'no Do row')
      .see('No matches')
      .see('Nothing contains “purple monkey dishwasher”, and I’m not sure what you would like done. Say it in fewer words, such as “timer 10” or “task buy milk friday”.');
    settled(t, 'xq zzvk wpl').ok(function () { return !group('Do'); }, 'nonsense: no Do row').see('I’m not sure what you would like done');
    // talk has no deed in it: sure, and still no row
    settled(t, 'tell me something funny')
      .ok(function () { var u = KOS.understand.peek('tell me something funny'); return u && u.intent === 'chat' && !u.ask && !group('Do'); }, 'talk: understood, and nothing to do')
      .see('Nothing contains “tell me something funny”.');
    // one word is a search: the model is not asked at all
    t.type(FIELD, 'dishwasher').see('Nothing contains “dishwasher”.')
      .ok(function () { return KOS.understand.peek('dishwasher') === undefined && !KOS.understand.worth('dishwasher') && !KOS.understand.worth('a b') && KOS.understand.worth('call mum now'); }, 'one word, or two letters, are not worth asking about');
    // a sum and a command stay the commands' own
    t.type(FIELD, '(3+4)/2').until(function () { return !!row('Do', '= 3.5'); }, 'a sum is a command')
      .ok(function () { return KOS.understand.peek('(3+4)/2') === undefined; }, 'and the model is not asked for it');
    // the kernel doesn't answer: Find goes on finding
    var post = KOS.post;
    t['do'](function () {
      KOS.understand.forget();
      KOS.post = function (path, body, cb, o) { if (path === '/api/tiny/understand') return setTimeout(function () { cb(new Error('The KindleOS service did not answer'), null, 0); }, 30); return post.apply(KOS, arguments); };
    });
    t.type(FIELD, 'call the dentist tomorrow')
      .until(function () { return !!row('Notes', 'Dentist tomorrow'); }, 'the note is still found')
      .ok(function () { return !group('Do') && KOS.understand.peek('call the dentist tomorrow') === null; }, 'and there is no Do row')
      ['do'](function () { KOS.post = post; KOS.understand.forget(); });
    // what the kernel itself refuses: nothing, and a page of text
    t.api('POST', '/api/tiny/understand', { text: '   ' }, function (d, status) { return status === 400; })
      .api('POST', '/api/tiny/understand', { text: new Array(120).join('word ') }, function (d, status) { return status === 400; })
      .api('POST', '/api/tiny/understand', { text: 'set a timer for 12 minutes' }, function (d) { return d.intent === 'timer' && d.secs === 720 && d.ask === false && d.sure > 0.9 && d['in'] === 'en' || JSON.stringify(d); })
      .api('POST', '/api/tiny/understand', { text: 'põe um temporizador de 5 minutos' }, function (d) { return d.intent === 'timer' && d.secs === 300 && d['in'] === 'pt' || JSON.stringify(d); });
    t['do'](function () { KOS.post = post; });
    K.restore(t);
  });

  T('A sentence that asks to find something looks for the thing, not for the sentence', function (t) {
    K.save(t, ['notes/items'], []);
    seed(t, 'notes', 'items', [{ id: 'stu-n1', title: 'Hall colours', body: 'The paint for the hall is sage green, two tins.', pinned: false, tags: [], created: Date.now(), updated: Date.now() }]);
    openFind(t)
      .type(FIELD, 'find the note where I wrote about the paint')
      .until(function () { return !!row('Notes', 'Hall colours'); }, 'the note about the paint is found')
      .ok(function () { return !group('Do'); }, 'finding is Find’s own: no Do row');
    A.tapEl(t, 'the note', function () { return row('Notes', 'Hall colours').el; });
    t.until(function () { var ta = ST.layer().querySelector('textarea'); return KOS.shell.current === 'notes' && ta && /sage green/.test(ta.value); }, 'the note opens');
    openFind(t)
      .type(FIELD, 'where’s my note about the dishwasher warranty')
      .see('No matches')
      .see('Nothing contains “dishwasher warranty”.');
    K.restore(t);
  });

  T('By meaning: nothing without a model of meanings; with one, words that share no letter find the note, the task and the event', function (t) {
    K.save(t, ['notes/items', 'todo/items', 'calendar/events'], []);
    seed(t, 'notes', 'items', [
      { id: 'stu-n1', title: 'Dentist', body: 'Thursday at nine', pinned: false, tags: [], created: Date.now(), updated: Date.now() },
      { id: 'stu-n2', title: '', body: 'Bakery list: bread and cake', pinned: false, tags: [], created: Date.now(), updated: Date.now() }]);
    seed(t, 'todo', 'items', [{ id: 'stu-t1', text: 'Buy the train ticket', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: Date.now() }]);
    seed(t, 'calendar', 'events', [{ id: 'stu-e1', title: 'Lisbon trip', date: A.ymd(5), time: '08:00', end: '09:00', allDay: false, repeat: 'none', location: '', notes: '' }]);
    // no model: asked once, answered "none here", and not asked again
    var asked = 0, post = KOS.post;
    t.kernel('tiny-ai', { how: 'none' })
      ['do'](function () {
        KOS.shell.meaningChanged();
        KOS.post = function (path) { if (path === '/api/tiny/find') asked++; return post.apply(KOS, arguments); };
      });
    openFind(t);
    settled(t, 'something for my teeth')
      .ok(function () { return !group('By meaning') && asked === 1; }, 'without a model nothing is found by meaning (asked ' + 'once)')
      .api('POST', '/api/tiny/find', { text: 'teeth' }, function (d, status) { return status === 404; });
    settled(t, 'a place to buy bread')
      .ok(function () { return asked === 1; }, 'and Find does not ask again');
    // with one
    t.kernel('tiny-ai', { how: 'words' }, function (r) { var w = r.data && r.data.words; return r.state === 'pass' && w && w.length === 1 && w[0].file === 'made-up-words.kte' || JSON.stringify(r); })
      ['do'](function () { KOS.shell.meaningChanged(); asked = 0; });
    t.type(FIELD, 'something for my teeth')
      .until(function () { return !!row('By meaning', 'Dentist'); }, '“something for my teeth” finds the note “Dentist”, which shares no word with it', 20000)
      .ok(function () { var r = row('By meaning', 'Dentist'); return r.sub === 'Notes · Thursday at nine' && rows('By meaning').length === 1 || r.sub + ' (' + rows('By meaning').length + ')'; }, 'it says where it is from and how it goes on, and only what is near is shown');
    A.tapEl(t, 'the find', function () { return row('By meaning', 'Dentist').el; });
    t.until(function () { var ta = ST.layer().querySelector('textarea'); return KOS.shell.current === 'notes' && ta && /Thursday at nine/.test(ta.value); }, 'the note opens');
    openFind(t);
    // a task and an event, by one word they do not hold
    t.type(FIELD, 'station')
      .until(function () { return !!row('By meaning', 'Buy the train ticket') && !!row('By meaning', 'Lisbon trip'); }, '“station” finds the ticket to buy and the trip', 20000)
      .ok(function () { return row('By meaning', 'Buy the train ticket').sub === 'To-Do' && row('By meaning', 'Lisbon trip').sub === 'Calendar · ' + KOS.time.dateShort(U.parseYmd(A.ymd(5))) || row('By meaning', 'Lisbon trip').sub; }, 'each says its app, and the event its day');
    A.tapEl(t, 'the event', function () { return row('By meaning', 'Lisbon trip').el; });
    t.until(function () { return KOS.shell.current === 'calendar'; }, 'the Calendar opens on it')
      .see('Lisbon trip');
    openFind(t);
    // what the words find already is not listed twice
    t.type(FIELD, 'dentist')
      .until(function () { return !!row('Notes', 'Dentist'); }, 'by its word, under Notes')
      .wait(1500)
      .ok(function () { return !row('By meaning', 'Dentist'); }, 'and not again under By meaning');
    // a note without a title shows its first words
    t.type(FIELD, 'baking')
      .until(function () { return !!row('By meaning', 'Bakery list: bread and cake'); }, 'a note without a title is shown by its words', 20000);
    // the kernel's own answer, and what it refuses
    t.api('POST', '/api/tiny/find', { text: 'my teeth', top: 3, kinds: ['note'] }, function (d) {
      var f = d.found || [];
      return f.length === 1 && f[0].kind === 'note' && f[0].id === 'stu-n1' && f[0].alike > 0.8 && d.made === 0 || JSON.stringify(d);
    })
      .api('POST', '/api/tiny/find', { text: 'qqq zzvk' }, function (d) { return d.found.length === 0 || JSON.stringify(d); })
      .api('POST', '/api/tiny/find', { text: '' }, function (d, status) { return status === 400; })
      .api('GET', '/api/tiny/find', null, function (d, status) { return status === 405; });
    // the model taken away again: what was found with it is gone
    t.api('POST', '/api/tiny/remove', { file: 'made-up-words.kte' }, function (d) { return d && d.words && d.words.length === 0 || JSON.stringify(d); })
      .api('POST', '/api/tiny/remove', { file: 'made-up-words.kte' }, function (d, status, err) { return status === 400 && /isn’t there any more/.test(err.message); })
      .api('POST', '/api/tiny/remove', { file: '../config/settings.json' }, function (d, status, err) { return status === 400 && /no model of this Kindle/.test(err.message); })
      .api('POST', '/api/tiny/find', { text: 'teeth' }, function (d, status) { return status === 404; })
      ['do'](function () { KOS.post = post; KOS.shell.meaningChanged(); });
    K.restore(t);
  }, { timeout: 180000 });

  T('In the Kids profile a sentence does only what the child’s own apps do, and nothing is looked for by meaning', function (t) {
    var asked = 0, post = KOS.post, APPS = ['clock', 'calculator'];
    t.kernel('tiny-ai', { how: 'words' })
      .step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: A.KIDS_PIN }, function (er) { done(er ? er.message : null); }); }); })
      .api('POST', '/api/kids/start', { apps: APPS }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () {
        KOS.settings.apply({ kids: { on: true, apps: APPS } });
        KOS.shell.meaningChanged();
        KOS.understand.forget();
        KOS.post = function (path) { if (path === '/api/tiny/find') asked++; return post.apply(KOS, arguments); };
      })
      ['do']('open Find', function () { KOS.shell.openFind(); })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open');
    // the child's own apps: yes
    says(t, 'could you set a timer for ten minutes', 'Start a 10-minute timer');
    says(t, 'open the calculator', 'Open Calculator');
    says(t, 'how much is 17 times 23', '= 391');
    // the Kindle's own switches, and the apps that are not the child's: no row
    U.each(['switch to dark mode', 'turn off the wifi', 'lock the kindle', 'make the screen a bit brighter', 'remind me to call the dentist tomorrow at 9',
      'go to settings', 'abre as notas', 'translate obrigado into English', 'lunch with Carla tomorrow at 1'], function (said) {
      settled(t, said).ok(function () { return !group('Do') || 'a row: ' + (doRow() || {}).title; }, '“' + said + '”: no Do row in the Kids profile');
    });
    settled(t, 'something for my teeth')
      .ok(function () { return asked === 0 && !group('By meaning'); }, 'nothing is looked for by meaning')
      .api('POST', '/api/tiny/find', { text: 'teeth' }, function (d, status) { return status === 403 || 'find: ' + status; })
      .api('POST', '/api/tiny/remove', { file: 'made-up-words.kte' }, function (d, status) { return status === 403 || 'remove: ' + status; })
      .api('GET', '/api/tiny', null, function (d) { return d.words.length === 1 || 'the model was removed from the Kids profile'; })
      ['do'](function () { KOS.post = post; })
      .step('leave the profile', function (done) {
        KOS.post('/api/kids/leave', { pin: A.KIDS_PIN }, function (err) {
          if (err) return done('leaving: ' + err.message);
          KOS.settings.apply({ kids: { on: false } });
          done();
        });
      })
      .kernel('tiny-ai', { how: 'none' })
      ['do'](function () { KOS.shell.meaningChanged(); KOS.understand.forget(); });
  });

  T('What this Kindle has: the understanding is built in; a speaking model answers through the one door, and only when asked for by name', function (t) {
    t.kernel('tiny-ai', { how: 'none' })
      .api('GET', '/api/tiny', null, function (d) {
        return d.understand.ready === true && d.understand.kinds === 22 && d.understand.sure === 0.6 && /^[0-9a-f]{16}$/.test(d.understand.mark) &&
          d.talk.length === 0 && d.words.length === 0 && d.partial.length === 0 && d.helper.running === false && d.room.talk > d.room.words || JSON.stringify(d);
      })
      // no speaking model: said in words
      .api('POST', '/api/ai/ask', { kind: 'chat', brain: 'kindle', 'for': 'chat', text: 'Hello' }, function (d, status, err) { return !!err && /no speaking model/i.test(err.message) || JSON.stringify(d); });
    var job = null;
    t.kernel('tiny-ai', { how: 'both' }, function (r) { var d = r.data || {}; return r.state === 'pass' && d.talk.length === 1 && d.words.length === 1 && d.talk[0].mb > 0.5 || JSON.stringify(r); })
      .api('POST', '/api/ai/ask', { kind: 'sentence', brain: 'kindle', 'for': 'chat', text: 'Say good morning', max: 6 }, function (d) { job = d && d.id; return !!job && d.brain === 'kindle' || JSON.stringify(d); });
    t.step('the Kindle’s own answer comes', function (done) {
      var end = Date.now() + 30000;
      (function poll() {
        KOS.get('/api/ai/jobs/' + job, function (err, d) {
          // (a model of chance may say nothing at all: that is told in words, and is no fault here)
          if (d && d.done) return done(d.brain === 'kindle' && (d.model === 'made-up-talk' && !d.error || d.error === 'It gave no answer.') ? null : 'the job: ' + JSON.stringify(d).slice(0, 300));
          if (Date.now() > end) return done('no answer in 30 s: ' + JSON.stringify(d || err).slice(0, 200));
          setTimeout(poll, 300);
        });
      })();
    })
      .api('GET', '/api/tiny', null, function (d) { return d.helper.running === true && d.helper.starts >= 1 || JSON.stringify(d.helper); })
      // what a model this small is not asked for
      .api('POST', '/api/ai/ask', { kind: 'json', brain: 'kindle', 'for': 'chat', text: 'Hello' }, function (d, status, err) { return !!err && /short answers only/.test(err.message); })
      // half a fetch is told of, and can be taken away; a file that is no model too
      .kernel('tiny-ai', { how: 'half' }, function (r) { var d = r.data || {}; return d.partial.length === 1 && d.partial[0].file === 'smollm2-135m.ktm.part' && d.talk.length === 0 || JSON.stringify(r); })
      .api('POST', '/api/tiny/remove', { file: 'smollm2-135m.ktm.part' }, function (d) { return d && d.partial && d.partial.length === 0 || JSON.stringify(d); })
      .api('GET', '/api/tiny', null, function (d) { return d.partial.length === 0 && d.helper.running === false || JSON.stringify(d); })
      .kernel('tiny-ai', { how: 'broken' })
      .api('POST', '/api/ai/ask', { kind: 'chat', brain: 'kindle', 'for': 'chat', text: 'Hello' }, function (d) { job = d && d.id; return !!job || JSON.stringify(d); });
    t.step('a file that is no model: the answer is an error in words, and the kernel goes on', function (done) {
      var end = Date.now() + 30000;
      (function poll() {
        KOS.get('/api/ai/jobs/' + job, function (err, d) {
          if (d && d.done) return done(d.error && /not a speaking model/i.test(d.error) ? null : 'the job: ' + JSON.stringify(d).slice(0, 300));
          if (Date.now() > end) return done('no answer in 30 s');
          setTimeout(poll, 300);
        });
      })();
    })
      .kernel('tiny-ai', { how: 'none' })
      ['do'](function () { KOS.shell.meaningChanged(); });
  }, { timeout: 180000 });
})();

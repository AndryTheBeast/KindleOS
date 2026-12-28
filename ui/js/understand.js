/*
 * KindleOS understands a request (item 77): what Find does with a sentence
 * that is no command. "timer 10" is a command (commands.js); "could you set
 * a timer for ten minutes" is a sentence. The Kindle's own small model
 * (kernel/tiny, a part of kosd: no computer, no Wi-Fi, a few millionths of a
 * second) says which of 22 kinds of request a sentence is and which of its
 * words are the thing, the day, the time; this file makes the "Do" row.
 *
 * The rules it keeps:
 *   - nothing is done before the row is tapped: the row says what would
 *     happen, the tap is the yes;
 *   - a sentence the model is not sure of gets no row (kernel: below 0.6);
 *   - what it does is what a command does: where a command exists, the row
 *     is that command's own (KOS.commands.match), so both stay one thing.
 *
 * KOS.understand:
 *   worth(text)     is this worth asking about? (two words or more, no sum)
 *   ask(text, cb)   cb(u or null): the kernel's reading; the last ones are kept
 *   peek(text)      the reading that is kept: undefined when not asked yet
 *   command(u, text) { icon, title, sub, app, run(done) } or null
 *
 * u (POST /api/tiny/understand): { intent, sure, ask, what, when, at: {date,
 * time, daySaid}, day, dur, secs, place, lang, list, arg, in }.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util;

  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function cap(s) { s = trim(s); return s.charAt(0).toUpperCase() + s.slice(1); }
  function low(s) { return trim(s).toLowerCase(); }
  function cut(s, n) { s = trim(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  // letters without their marks: "máximo" is "maximo"
  function plain(s) {
    var from = 'áàâãäéèêëíìîïóòôõöúùûüçñ', to = 'aaaaaeeeeiiiiooooouuuucn', out = '';
    s = low(s);
    for (var i = 0; i < s.length; i++) { var at = from.indexOf(s.charAt(i)); out += at < 0 ? s.charAt(i) : to.charAt(at); }
    return out;
  }
  // "the calculator", "o dicionário", "my notes" → the name alone
  function bare(s) { return plain(s).replace(/^(the|my|a|an|o|a|os|as|um|uma|meu|minha|meus|minhas)\s+/, '').replace(/\s+(app|list|lista)$/, ''); }

  var kept = {}, order = [], waiting = {};

  function worth(text) {
    var t = trim(text);
    if (t.length < 6 || t.length > 200) return false;
    return /\S\s+\S/.test(t); // two words at least: one word is a search
  }

  function peek(text) { return kept['$' + low(text)]; }

  function ask(text, cb) {
    var key = '$' + low(text);
    if (kept.hasOwnProperty(key)) return cb(kept[key]);
    if (waiting[key]) { waiting[key].push(cb); return; }
    waiting[key] = [cb];
    KOS.post('/api/tiny/understand', { text: trim(text) }, function (err, u) {
      var l = waiting[key] || [];
      delete waiting[key];
      u = err || !u || !u.intent ? null : u;
      kept[key] = u;
      order.push(key);
      if (order.length > 24) delete kept[order.shift()];
      U.each(l, function (fn) { fn(u); });
    });
  }

  // a command's own row, when the words make one
  function cmd(words) {
    var l = KOS.commands ? KOS.commands.match(words) : [];
    return l.length ? l[0] : null;
  }

  function add(app, key, item, first, then) {
    KOS.kv(app).get(key, function (err, l) {
      l = (l || []).slice();
      if (first) l.unshift(item); else l.push(item);
      KOS.kv(app).put(key, l, function (e2) { then(e2); });
    }, []);
  }

  // "Sun 27 Dec, 08:00" as the kernel wrote it, or the day alone
  function dayOf(u) { return u.day ? u.day.replace(/,\s*\d{1,2}:\d{2}$/, '') : ''; }
  function clockOf(hm) { var p = String(hm).split(':'); return KOS.time.clock(new Date(2000, 0, 1, +p[0], +p[1])); }
  function plus(hm, min) {
    var p = String(hm).split(':'), t = Math.min(23 * 60 + 59, +p[0] * 60 + +p[1] + min);
    return U.pad(Math.floor(t / 60)) + ':' + U.pad(t % 60);
  }
  function today() { return U.ymd(KOS.time.now()); }

  // the To-Do list a request names ("the shopping list"), if there is one
  function listFor(name) {
    if (!name) return '';
    var want = bare(name), lists = KOS.kv('todo').peek('lists', ['Personal', 'Work']) || [], found = '';
    U.each(lists, function (l) { if (!found && (plain(l) === want || plain(l).indexOf(want) === 0 || want.indexOf(plain(l)) === 0)) found = l; });
    return found;
  }

  // what the apps are called in Portuguese (their names here are English)
  var PT_APPS = { calculadora: 'calculator', definicoes: 'settings', configuracoes: 'settings', notas: 'notes', tarefas: 'todo', calendario: 'calendar', agenda: 'calendar',
    relogio: 'clock', tempo: 'weather', meteorologia: 'weather', biblioteca: 'library', livros: 'library', dicionario: 'dict', navegador: 'web', diario: 'journal',
    habitos: 'habits', carteira: 'wallet', ficheiros: 'files', loja: 'store', desenho: 'sketch', receitas: 'cook', noticias: 'news', hoje: 'today', destaques: 'highlights' };

  // an app by the name a person gives it
  function appBy(name) {
    var want = bare(name), exact = null, begins = null, holds = null;
    if (!want) return null;
    if (PT_APPS.hasOwnProperty(want) && KOS.apps.get(PT_APPS[want]) && KOS.kids.allows(PT_APPS[want])) return KOS.apps.get(PT_APPS[want]);
    U.each(KOS.apps.list(), function (a) {
      var n = plain(a.name);
      if (n === want || a.id === want) exact = exact || a;
      else if (n.indexOf(want) === 0 || want.indexOf(n) === 0) begins = begins || a;
      else if (want.length > 3 && n.indexOf(want) > -1) holds = holds || a;
    });
    return exact || begins || holds;
  }

  // the habit a sentence means: by the words that are the thing, or by a
  // habit's name standing in the sentence ("I meditated" for "Meditate")
  function habitIn(u, text) {
    var items = KOS.kv('habits').peek('items', []) || [], t = ' ' + plain(text) + ' ', what = bare(u.what || ''), found = [];
    U.each(items, function (hb) {
      var n = plain(hb.name), stem = n.length > 5 ? n.slice(0, n.length - 2) : n;
      if (what && (n === what || n.indexOf(what) === 0 || what.indexOf(n) === 0)) found.push(hb);
      else if (!what && stem.length > 2 && t.indexOf(' ' + stem) > -1) found.push(hb);
    });
    return found.length === 1 ? found[0] : null;
  }

  var MAKERS = {
    task: function (u) {
      if (!u.what) return null;
      var text = cap(u.what), due = u.at && u.at.date ? u.at.date : null, list = listFor(u.list) || 'Personal';
      var at = u.at && u.at.time ? ' at ' + clockOf(u.at.time) : '';
      // a task has a day, not an hour: the hour stays in its words
      if (at) text += ' (' + clockOf(u.at.time) + ')';
      var when = due ? (KOS.todoUtil ? KOS.todoUtil.dueWords(due) : due) : 'no date';
      if (/^(Today|Tomorrow)$/.test(when)) when = when.toLowerCase();
      return { icon: 'todo', app: 'todo', title: 'Add the task “' + cut(text, 48) + '”',
        sub: 'To-Do · ' + (due ? 'due ' + when : when) + (list !== 'Personal' || u.list ? ' · in ' + list : ''),
        run: function (done) {
          add('todo', 'items', { id: U.uid(), text: text, done: false, due: due, priority: 0, list: list, created: Date.now() }, true,
            function (e) { done(e ? e.message : 'Added to To-Do' + (due ? ', due ' + when : '')); });
        } };
    },
    event: function (u) {
      if (!u.what || !u.at || !u.at.date) return null;
      // ("add a meeting with the accountant": the meeting, without its "a")
      var title = cap(trim(u.what).replace(/^(a|an|um|uma)\s+/i, '')), time = u.at.time || '';
      var e = { id: U.uid(), title: title, date: u.at.date, time: time || '09:00', end: plus(time || '09:00', 60), allDay: !time, repeat: 'none', location: u.place ? cap(u.place) : '', notes: '' };
      var words = dayOf(u) + (time ? ', ' + clockOf(time) : ', all day');
      return { icon: 'calendar', app: 'calendar', title: 'Add the event “' + cut(title, 48) + '”', sub: 'Calendar · ' + words + (e.location ? ' · ' + e.location : ''),
        run: function (done) { add('calendar', 'events', e, false, function (er) { done(er ? er.message : 'Added to Calendar: ' + words); }); } };
    },
    note: function (u) { return u.what ? cmd('note ' + cap(u.what)) : null; },
    timer: function (u) { return u.secs ? cmd('timer ' + u.secs + ' s') : null; },
    alarm: function (u) {
      if (!u.at || !u.at.time) return null;
      var max = KOS.can('light') || 0, now = KOS.time.now(), hm = U.pad(now.getHours()) + ':' + U.pad(now.getMinutes());
      // the next time the clock shows that hour: today, or tomorrow
      var next = U.ymd(u.at.time > hm ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      var once = !u.at.date || u.at.date === next, day = u.at.date ? U.parseYmd(u.at.date).getDay() : 0;
      var a = { id: U.uid(), time: u.at.time, days: once ? [] : [day], on: true, sunrise: max ? 20 : 0, level: Math.min(max || 24, 18), label: u.what ? cap(u.what).slice(0, 40) : '' };
      var words = clockOf(u.at.time) + (once ? (next === today() ? ' today' : ' tomorrow') : '');
      return { icon: 'alarm', app: 'clock', title: 'Set an alarm for ' + words,
        // a day further off than the next one: the Clock repeats by the day of the week, and says so
        sub: 'Clock · ' + (once ? 'once' : 'every ' + KOS.time.DAYS[day] + ', until you switch it off') + (max ? ' · the front light wakes you' : ''),
        run: function (done) {
          KOS.kv('clock').get('alarms', function (err, l) {
            l = (l || []).slice();
            l.push(a);
            l.sort(function (x, y) { return x.time < y.time ? -1 : x.time > y.time ? 1 : 0; });
            KOS.kv('clock').put('alarms', l, function (e) { done(e ? e.message : 'Alarm set for ' + words); });
          }, []);
        } };
    },
    agenda: function (u) {
      var date = u.at && u.at.date ? u.at.date : today();
      return { icon: 'calendar', app: 'calendar', title: 'Show ' + (date === today() ? 'today' : dayOf(u)) + ' in the Calendar', sub: 'Calendar · what is on that day',
        run: function (done) { KOS.shell.launch('calendar', { date: date }, { stack: true }); done(); } };
    },
    tasks: function (u) {
      var list = listFor(u.list);
      return { icon: 'todo', app: 'todo', title: list ? 'Show the list “' + list + '”' : 'Show what is to do', sub: 'To-Do' + (list ? ' · that list alone' : ' · every list'),
        run: function (done) { KOS.shell.launch('todo', list ? { list: list } : {}, { stack: true }); done(); } };
    },
    weather: function (u) {
      if (!KOS.apps.get('weather')) return null;
      var home = KOS.city && KOS.city();
      return { icon: 'weather', app: 'weather', title: 'Show the weather', sub: 'Weather · ' + (u.place ? 'look for ' + cap(u.place) + ' under Places' : home && home.name ? home.name : 'your home city'),
        run: function (done) { KOS.shell.launch('weather', {}, { stack: true }); done(); } };
    },
    define: function (u) { return u.what ? cmd('define ' + u.what) : null; },
    wiki: function (u) { return u.what ? cmd('wiki ' + u.what) : null; },
    calc: function (u) {
      if (!u.what) return null;
      // "17 times 23", "20% of 85": the words a sum is said in
      var s = low(u.what).replace(/\btimes\b|\bvezes\b|\bmultiplied by\b/g, '*').replace(/\bplus\b|\bmais\b/g, '+').replace(/\bminus\b|\bmenos\b/g, '-')
        .replace(/\bdivided by\b|\bover\b|\ba dividir por\b|\bdividido por\b/g, '/').replace(/%\s*(of|de)\b/g, '% *');
      return cmd(s) || cmd(u.what);
    },
    find: function (u) { return null; }, // (Find itself: see shell.js, which searches for u.what)
    open: function (u) {
      var a = appBy(u.what);
      if (!a) return null;
      return { icon: a.icon || 'apps', app: a.id, title: 'Open ' + a.name, sub: 'An app of this Kindle',
        run: function (done) { KOS.shell.launch(a.id, {}, { stack: true }); done(); } };
    },
    light: function (u) {
      var max = KOS.can('light');
      if (!max || !u.arg) return null;
      var cur = (KOS.shell.status && KOS.shell.status.frontlight) || 0, step = Math.max(1, Math.round(max / 6)), level;
      if (u.arg === 'up') level = Math.min(max, cur + step);
      else if (u.arg === 'down') level = Math.max(1, cur - step);
      else if (u.arg === 'off') level = 0;
      else if (u.arg === 'max') level = max;
      else if (u.arg === 'min') level = 1;
      else if (u.arg === 'on') level = cur || Math.round(max / 2);
      else return cmd('light ' + u.arg);
      return cmd('light ' + (level ? level : 'off'));
    },
    theme: function (u) { return u.arg ? cmd(u.arg === 'contrast' ? 'high contrast' : u.arg) : null; },
    wifi: function (u) { return u.arg ? cmd('wifi ' + u.arg) : null; },
    read: function (u) {
      var last = KOS.kv('library').peek('lastBook');
      if (u.what || !last || !last.path) return u.what ? null : { icon: 'book', app: 'library', title: 'Open your books', sub: 'Library',
        run: function (done) { KOS.shell.launch('library', {}, { stack: true }); done(); } };
      return { icon: 'book', app: 'library', title: 'Go on reading “' + cut(last.title, 44) + '”', sub: 'Library · where you stopped',
        run: function (done) { KOS.shell.launch('library', { open: { path: last.path, title: last.title }, only: true }, { stack: true }); done(); } };
    },
    focus: function (u) {
      if (!KOS.apps.get('focus')) return null;
      return { icon: 'focus', app: 'focus', title: 'Open Focus', sub: 'Focus · start a session there',
        run: function (done) { KOS.shell.launch('focus', {}, { stack: true }); done(); } };
    },
    translate: function (u) {
      if (!u.what || !KOS.ask) return null;
      var lang = u.lang ? cap(u.lang) : '';
      return { icon: 'ask', title: 'Translate “' + cut(u.what, 40) + '”' + (lang ? ' into ' + lang : ''), sub: 'Ask · shows who is asked before anything is sent',
        run: function (done) { KOS.shell.launch('ask', { text: trim(u.what), from: '', question: 'Translate this' + (lang ? ' into ' + lang : '') }, { stack: true }); done(); } };
    },
    lock: function () { return cmd('lock'); },
    habit: function (u, text) {
      if (!KOS.apps.get('habits')) return null;
      var hb = habitIn(u, text), t = today();
      if (!hb) return { icon: 'habit', app: 'habits', title: 'Open Habits', sub: 'Habits · tick it there',
        run: function (done) { KOS.shell.launch('habits', {}, { stack: true }); done(); } };
      var is = hb.log && hb.log[t];
      return { icon: 'habit', app: 'habits', title: is ? '“' + hb.name + '” is ticked for today' : 'Tick “' + hb.name + '” for today', sub: is ? 'Habits · already done' : 'Habits · today',
        run: function (done) {
          if (is) return done('“' + hb.name + '” is already ticked for today');
          KOS.kv('habits').get('items', function (err, l) {
            l = U.clone(l || []);
            U.each(l, function (x) {
              if (x.id !== hb.id) return;
              x.log = x.log || {};
              x.log[t] = true;
              if (x.off) delete x.off[t];
            });
            KOS.kv('habits').put('items', l, function (e) { done(e ? e.message : 'Ticked “' + hb.name + '” for today'); });
          }, []);
        } };
    },
    chat: function () { return null; } // (talk is the pet's, and the chat's: no deed in it)
  };

  function command(u, text) {
    if (!u || u.ask || !MAKERS.hasOwnProperty(u.intent)) return null;
    var c = null;
    try { c = MAKERS[u.intent](u, text || ''); } catch (e) { c = null; }
    return c || null;
  }

  KOS.understand = { worth: worth, ask: ask, peek: peek, command: command, kinds: function () { var l = []; for (var k in MAKERS) if (MAKERS.hasOwnProperty(k)) l.push(k); return l; },
    forget: function () { kept = {}; order = []; } };
})(window.KOS);

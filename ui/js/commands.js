/*
 * KindleOS commands: what Find does, not only finds. Typing "timer 10",
 * "dark", "task buy milk friday", "note call mum", "wiki lisbon", "example.org", "light 8",
 * "12*7" or "lock"
 * puts a "Do" row at the top of the results; tapping it does it.
 *
 * KOS.commands.match(text) → [{ icon, title, sub, app, run(done), soft? }]
 *   text is what was typed (any case). Each command is one regular expression
 *   and a builder; the first that matches wins, so the list stays short.
 * KOS.commands.parseDuration("1h 30") → ms, parseDue("friday") → {due, rest},
 * parseWhen("dentist friday 10:00") → {due, time, end, rest}, quickAdd(text)
 * → what it says: an event, a task or a note (Today's one field)
 * and calc("12*7") are exported for the self-test.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, MIN = 60000, DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function minutes(n) { return n + (n === 1 ? ' minute' : ' minutes'); }

  // "10" (minutes), "10m", "90 s", "1h", "1h30", "1 h 30 min", "1:30" (h:mm)
  function parseDuration(s) {
    s = trim(String(s).toLowerCase()).replace(/\s+/g, ' ');
    var m;
    if ((m = /^(\d{1,2}):(\d{2})$/.exec(s))) return (+m[1] * 60 + +m[2]) * MIN;
    if (/^\d{1,3}$/.test(s)) return +s * MIN;
    var re = /(\d{1,3}) ?(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b ?/g, total = 0, used = '';
    while ((m = re.exec(s))) {
      var u = m[2].charAt(0);
      total += +m[1] * (u === 'h' ? 60 * MIN : u === 'm' ? MIN : 1000);
      used += m[0];
    }
    // "1h30": the number after the hours is minutes
    if ((m = /^(\d{1,2}) ?h(?:ours?|rs?)? ?(\d{1,2})$/.exec(s))) return (+m[1] * 60 + +m[2]) * MIN;
    return trim(used) === s && total > 0 ? total : 0;
  }
  // "a 10-minute", "an 80-minute", "a 90-second", "a 2-hour 30-minute"
  function durationWords(ms) {
    var s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60), out = [];
    if (s < 60 || s % 60 && s < 180) out.push(s + '-second');
    else {
      if (h && !(m % 60 && m < 180)) { out.push(h + '-hour'); m %= 60; }
      if (m) out.push(m + '-minute');
      if (s % 60) out.push(s % 60 + '-second');
    }
    return (/^(8|11-|18-)/.test(out[0]) ? 'an ' : 'a ') + out.join(' ');
  }

  // A due date at the end of a task: "today", "tonight", "tomorrow", a day's
  // name (the next one, 1 to 7 days on), "next week", "in 3 days".
  function parseDue(text, now) {
    now = now || KOS.time.now();
    var day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    function on(n) { var d = new Date(day.getTime()); d.setDate(d.getDate() + n); return U.ymd(d); }
    var m, t = trim(text);
    var rules = [
      [/\s+(today|tonight)$/i, function () { return on(0); }],
      [/\s+(tomorrow|tmr|tmrw)$/i, function () { return on(1); }],
      [/\s+next week$/i, function () { return on(7); }],
      [/\s+next month$/i, function () { var d = new Date(day.getFullYear(), day.getMonth() + 1, 1), l = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day.getDate(), l)); return U.ymd(d); }],
      [/\s+in (\d{1,3}|an?|one|two|three|four) (day|week)s?$/i, function (mm) { return on(count(mm[1]) * (/w/i.test(mm[2]) ? 7 : 1)); }],
      [/\s+(?:on )?(\d{4})-(\d{2})-(\d{2})$/, function (mm) { return date(+mm[1], +mm[2] - 1, +mm[3]); }],
      [/\s+(?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?: (\d{4}))?$/i, function (mm) { return date(+mm[3] || 0, month(mm[2]), +mm[1]); }],
      [/\s+(?:on )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?$/i, function (mm) { return date(0, month(mm[1]), +mm[2]); }],
      // "next friday": the one of the week after this
      [/\s+(?:on )?next (sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?$/i, function (mm) {
        var first = (+KOS.settings.get('weekStart', 1) || 0) % 7, want = weekday(mm[1]);
        return on(7 - (day.getDay() - first + 7) % 7 + (want - first + 7) % 7);
      }],
      [/\s+(?:on )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|sday|nesday|rsday|urday)?$/i, function (mm) {
        var n = (weekday(mm[1]) - day.getDay() + 7) % 7;
        return on(n || 7);
      }]
    ];
    function weekday(w) { for (var i = 0; i < 7; i++) if (DAY_NAMES[i].slice(0, 3) === w.toLowerCase().slice(0, 3)) return i; return -1; }
    function month(w) { return 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(w.toLowerCase()) / 3; }
    function count(w) { return +w || { two: 2, three: 3, four: 4 }[w.toLowerCase()] || 1; }
    // with no year: the next time that day comes ('' for the 31st of June)
    function date(y, mo, dd) {
      var d = new Date(y || day.getFullYear(), mo, dd);
      if (d.getMonth() !== mo) return '';
      if (!y && d < day) d = new Date(day.getFullYear() + 1, mo, dd);
      return U.ymd(d);
    }
    for (var i = 0; i < rules.length; i++) {
      if ((m = rules[i][0].exec(t))) {
        var due = rules[i][1](m);
        if (due) return { due: due, rest: trim(t.slice(0, m.index)) };
      }
    }
    return { due: '', rest: t };
  }

  // A time at the end (or at the start) of what is said: "10:00", "at 10",
  // "10-11:30", "5pm", "at noon". { time, end, rest }, all as HH:MM.
  function parseTime(text) {
    var T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?', t = trim(text), m;
    function hm(hh, mm, ap, ap2) {
      var x = +hh, a = (ap || ap2 || '').toLowerCase();
      if (a) { if (x < 1 || x > 12) return ''; x = x % 12 + (a === 'pm' ? 12 : 0); }
      return x < 24 && (+mm || 0) < 60 ? U.pad(x) + ':' + U.pad(+mm || 0) : '';
    }
    function got(time, end, rest) { return time && rest ? { time: time, end: end && end > time ? end : '', rest: rest } : null; }
    var out = null;
    if ((m = new RegExp('\\s+(from |at )?' + T + '\\s*(?:-|\u2013|to|until|till)\\s*' + T + '$', 'i').exec(t)) && (m[1] || m[3] || m[4] || m[6] || m[7])) {
      out = got(hm(m[2], m[3], m[4], m[4] || (+m[2] <= +m[5] ? m[7] : '')), hm(m[5], m[6], m[7], m[4]), trim(t.slice(0, m.index)));
    }
    if (!out && (m = new RegExp('\\s+at ' + T + '$', 'i').exec(t))) out = got(hm(m[1], m[2], m[3]), '', trim(t.slice(0, m.index)));
    // without "at", only what can be nothing but a time ("pay 12.50" is none)
    if (!out && (m = /\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(t))) out = got(hm(m[1], m[2], m[3]), '', trim(t.slice(0, m.index)));
    if (!out && (m = /\s+(\d{1,2})\s*(am|pm)$/i.exec(t))) out = got(hm(m[1], 0, m[2]), '', trim(t.slice(0, m.index)));
    if (!out && (m = /\s+(?:at )?(noon|midday)$/i.exec(t))) out = got('12:00', '', trim(t.slice(0, m.index)));
    if (!out && (m = /^(\d{1,2}):(\d{2})\s+/.exec(t))) out = got(hm(m[1], m[2]), '', trim(t.slice(m[0].length)));
    return out || { time: '', end: '', rest: t };
  }
  // The day and the time in either order: "dentist friday 10:00", "dentist at
  // 10 on friday", "tomorrow dentist 10:00"
  function parseWhen(text, now) {
    var t = parseTime(text), d = parseDue(t.rest, now), m;
    if (!t.time && d.due) { t = parseTime(d.rest); d.rest = t.rest; }
    if (!d.due && (m = /^(today|tomorrow|tonight)\s+(.+)$/i.exec(d.rest))) d = { due: parseDue('x ' + m[1], now).due, rest: trim(m[2]) };
    if (!d.due && t.time && (m = /^(?:on )?((?:sun|mon|tues|wednes|thurs|fri|satur)day)\s+(.+)$/i.exec(d.rest))) d = { due: parseDue('x ' + m[1], now).due, rest: trim(m[2]) };
    return { due: d.due, time: t.time, end: t.end, rest: d.rest };
  }
  function shift(hm, by) { var x = Math.min(1439, +hm.slice(0, 2) * 60 + +hm.slice(3) + by); return U.pad(Math.floor(x / 60)) + ':' + U.pad(x % 60); }
  function dayWords(ymd) {
    var w = KOS.todoUtil ? KOS.todoUtil.dueWords(ymd) : ymd, d = U.parseYmd(ymd);
    return /^(Today|Tomorrow)$/.test(w) ? w : KOS.time.DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
  }
  // One field for the three: with a time it is an event, after "note" a note,
  // anything else a task. null when there is nothing to add; else
  // { kind, icon, app, words ("Event: Fri 25 Dec, 10:00"), item, add(done) },
  // done(undo) once it is kept.
  function quickAdd(text) {
    var t = trim(text), m = /^note\b\s*:?\s*([\s\S]*)$/i.exec(t), now = KOS.time.now();
    function keep(app, key, item, first) {
      return function (done) {
        KOS.kv(app).get(key, function (err, l) {
          l = (l || []).slice();
          if (first) l.unshift(item); else l.push(item);
          KOS.kv(app).put(key, l, function () { if (done) done(undo); });
        }, []);
      };
      function undo(then) {
        var l = (KOS.kv(app).peek(key, []) || []).filter(function (x) { return x.id !== item.id; });
        KOS.kv(app).put(key, l, then);
      }
    }
    if (m) {
      if (!m[1]) return null;
      var n = { id: U.uid(), title: cap(trim(m[1].split('\n')[0])).slice(0, 60), body: m[1], pinned: false, tags: [], created: Date.now(), updated: Date.now() };
      return { kind: 'note', icon: 'notes', app: 'notes', words: 'Kept in Notes', item: n, add: keep('notes', 'items', n, true) };
    }
    var pr = 0;
    if ((m = /^(!{1,2})\s*/.exec(t))) { pr = m[1].length; t = t.slice(m[0].length); }
    else if ((m = /\s*(!{1,2})$/.exec(t))) { pr = m[1].length; t = trim(t.slice(0, m.index)); }
    var w = parseWhen(t, now);
    if (!w.rest) return null;
    if (w.time) {
      // today, or tomorrow when that time is over
      var day = w.due || U.ymd(w.time > U.pad(now.getHours()) + ':' + U.pad(now.getMinutes()) ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      var e = { id: U.uid(), title: cap(w.rest), date: day, time: w.time, end: w.end || shift(w.time, 60), allDay: false, repeat: 'none', location: '', notes: '' };
      return { kind: 'event', icon: 'calendar', app: 'calendar', words: 'Event: ' + dayWords(day) + ', ' + KOS.time.clock(new Date(2000, 0, 1, +w.time.slice(0, 2), +w.time.slice(3))), item: e, add: keep('calendar', 'events', e) };
    }
    var it = { id: U.uid(), text: cap(w.rest), done: false, due: w.due, priority: pr, list: 'Personal', created: Date.now() };
    return { kind: 'task', icon: 'todo', app: 'todo', words: 'Task' + (w.due ? ': ' + dayWords(w.due) : ' added'), item: it, add: keep('todo', 'items', it) };
  }

  // Arithmetic only: numbers, + - * / × ÷ x, %, ^, brackets. A small parser,
  // never eval. Returns null when it isn't a sum or doesn't work out.
  function calc(s) {
    s = trim(s).replace(/,/g, '.').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/^=\s*/, '');
    // only digits and operators, with at least one operator between two numbers
    if (!/^[\d\s.+\-*\/%^()]+$/.test(s) || !/[\d)%]\s*[+\-*\/^]\s*[\d(.]/.test(s)) return null;
    if (/\d\s+[\d.]/.test(s)) return null; // "5 3 + 2" is no sum
    // the Calculator's own engine, so that Find and the Calculator agree
    try { return parseFloat(KOS.maths.value(s).toPrecision(12)); } catch (e) { return null; }
  }
  function show(n) {
    var s = String(n);
    if (/e/.test(s)) return s;
    var p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return p.join('.');
  }

  var THEMES = { paper: 'Paper (light)', ink: 'Ink (dark)' };
  var THEME_WORDS = { dark: 'ink', 'dark mode': 'ink', night: 'ink', 'night mode': 'ink', ink: 'ink',
    light: 'paper', 'light mode': 'paper', paper: 'paper', day: 'paper', 'day mode': 'paper' };
  // contrast, in words: a step, or one more or less than now
  var CONTRAST = { low: 1, lower: '-', lowest: 1, less: '-', soft: 1, normal: 2, usual: 2, medium: 3, middle: 3, strong: 4, stronger: '+', more: '+', higher: '+', high: 5, highest: 5, full: 5, maximum: 5, max: 5 };

  var COMMANDS = [
    // timer 10 · timer 1h 30 · 25 min timer
    function (t) {
      var m = /^(?:timer|countdown|set (?:a )?timer(?: for)?)\s+(.+)$/i.exec(t) || /^(.+?)\s+timer$/i.exec(t);
      if (!m) return null;
      var ms = parseDuration(m[1]);
      if (!ms || ms > 24 * 60 * MIN) return null;
      var cur = KOS.kv('clock').peek('timer', null), running = cur && cur.state === 'run' && cur.end > Date.now();
      var ends = KOS.time.clock(new Date(KOS.time.now().getTime() + ms));
      return { icon: 'timer', app: 'clock', title: 'Start ' + durationWords(ms) + ' timer',
        sub: running ? 'Clock · replaces the one running (' + minutes(Math.ceil((cur.end - Date.now()) / MIN)) + ' left)' : 'Clock · ends at ' + ends,
        run: function (done) {
          KOS.kv('clock').put('timer', { state: 'run', total: ms, end: Date.now() + ms, remain: 0 }, function () {
            KOS.shell.launch('clock', { tab: 'timer' }, { stack: true });
            done();
          });
        } };
    },
    // focus 25 · start 25 minutes · focus for 45 min · start a focus session · pomodoro
    function (t) {
      if (!KOS.apps.get('focus')) return null;
      var m = /^(?:focus|pomodoro)\s+(?:for\s+)?(.+)$/i.exec(t) ||
        /^start\s+(?:an?\s+|my\s+)?(?:focus|pomodoro)(?:\s+session)?(?:\s+(?:of|for)\s+(.+))?$/i.exec(t) ||
        /^start\s+(.+?)(?:\s+(?:of\s+)?(?:focus|work))?$/i.exec(t) || (/^pomodoro$/i.test(t) ? [t, ''] : null);
      if (!m) return null;
      var prefs = KOS.kv('focus').peek('prefs', null) || {}, ms = m[1] ? parseDuration(m[1]) : (+prefs.work || 25) * MIN;
      if (!ms || ms < MIN || ms > 180 * MIN || ms % MIN) return null;
      var cur = KOS.kv('focus').peek('state', null), running = cur && cur.running && cur.endAt > Date.now();
      var left = running ? Math.ceil((cur.endAt - Date.now()) / MIN) : 0, what = running ? (cur.mode === 'work' ? 'session' : 'break') : '';
      return { icon: 'focus', app: 'focus', title: 'Start ' + minutes(ms / MIN) + ' of Focus',
        sub: running ? 'Focus \u00B7 replaces the ' + what + ' running (' + left + ' min left)' : 'Focus \u00B7 ends at ' + KOS.time.clock(new Date(KOS.time.now().getTime() + ms)),
        says: 'Shall I? One tap, and I work beside you.',
        run: function (done) {
          // the kernel's copy first, so that its count of sessions is kept
          KOS.kv('focus').get('state', function (err, st) {
            KOS.kv('focus').put('state', { mode: 'work', running: true, endAt: Date.now() + ms, remaining: ms, length: ms, cycle: st && +st.cycle || 0 }, function () {
              KOS.shell.launch('focus', {}, { stack: true });
              done();
            });
          }, null);
        } };
    },
    // good night · bedtime · going to bed: what it would change is shown first (pethelp.js)
    function (t) {
      if (!KOS.pethelp || !/^(good ?night|night night|nighty night|bed ?time|time for bed|(i am|i'm|im)? ?(going|off) to (bed|sleep))$/i.test(t.replace(/[\u2018\u2019]/g, '\'').replace(/[.!]+$/, ''))) return null;
      return { icon: 'moon', title: 'Good night', sub: 'Shown first, done on your yes', says: 'Good night! First I show you what I would do.',
        run: function (done) { done(); KOS.pethelp.goodNight(); } };
    },
    // high contrast · more contrast · contrast 3 · contrast
    function (t) {
      var m = /^(?:switch to |use |set )?(?:(\w+) contrast|contrast(?: to)?(?: (\w+))?)$/i.exec(t);
      if (!m) return null;
      var now = KOS.tone.step(), word = (m[1] || m[2] || 'high').toLowerCase(), want = /^[1-5]$/.test(word) ? +word : CONTRAST.hasOwnProperty(word) ? CONTRAST[word] : 0;
      if (want === '+') want = Math.min(5, now + 1);
      if (want === '-') want = Math.max(1, now - 1);
      if (!want) return null;
      var name = KOS.tone.steps[want - 1].toLowerCase() + ' contrast';
      return { icon: 'contrast', title: now === want ? 'It has ' + name : 'Switch to ' + name,
        sub: now === want ? 'Already on · Settings › Appearance' : 'Contrast · from ' + KOS.tone.steps[now - 1].toLowerCase(),
        run: function (done) {
          if (now === want) { done('It already has ' + name); return; }
          KOS.settings.set({ contrast: want }, function () { done('Contrast: ' + KOS.tone.steps[want - 1].toLowerCase()); });
        } };
    },
    // dark · light · paper
    function (t) {
      var want = THEME_WORDS[t.toLowerCase().replace(/^(switch to|theme|use)\s+/, '')];
      if (!want) return null;
      var now = KOS.settings.get('theme', 'paper');
      return { icon: want === 'ink' ? 'moon' : 'sun', title: now === want ? 'The theme is ' + THEMES[want] : 'Switch to ' + THEMES[want],
        sub: now === want ? 'Already on · Settings › Appearance' : 'Theme · from ' + THEMES[now],
        run: function (done) {
          if (now === want) { done('The theme is already ' + THEMES[want]); return; }
          KOS.settings.set({ theme: want }, function () { done('Theme: ' + THEMES[want]); });
        } };
    },
    // task buy milk friday · todo call the bank tomorrow · remind me to …
    function (t) {
      var m = /^(?:task|todo|to-do|to do|remind me to|add task)\s+(.+)$/i.exec(t);
      if (!m) return null;
      var pr = 0, text = trim(m[1]);
      if (/\s*!!$/.test(text)) { pr = 2; text = trim(text.replace(/\s*!!$/, '')); }
      else if (/\s*!$/.test(text)) { pr = 1; text = trim(text.replace(/\s*!$/, '')); }
      var d = parseDue(text);
      if (!d.rest) return null;
      text = cap(d.rest);
      var when = d.due ? (KOS.todoUtil ? KOS.todoUtil.dueWords(d.due) : d.due) : 'no date';
      if (/^(Today|Tomorrow)$/.test(when)) when = when.toLowerCase();
      // soft: a sentence more than a command ("remind me to call the dentist
      // tomorrow at 9"): where the Kindle's own model is sure of its day and
      // hour, Find takes its reading (understand.js); else this one
      return { icon: 'todo', app: 'todo', soft: /^remind me to\b/i.test(t), title: 'Add the task “' + text + '”',
        sub: 'To-Do · ' + (d.due ? 'due ' + when : when) + (pr ? ' · ' + (pr === 2 ? 'urgent' : 'high priority') : ''),
        run: function (done) {
          var it = { id: U.uid(), text: text, done: false, due: d.due, priority: pr, list: 'Personal', created: Date.now() };
          // the kernel's list, so nothing another screen added is lost
          KOS.kv('todo').get('items', function (err, l) {
            l = (l || []).slice();
            l.unshift(it);
            KOS.kv('todo').put('items', l, function (e2) { done(e2 ? e2.message : 'Added to To-Do' + (d.due ? ', due ' + when : '')); });
          }, []);
        } };
    },
    // define serendipity: in the Dictionary
    function (t) {
      var m = /^(?:event|new event|add event|appointment)\s+(.+)$/i.exec(t), a = m && quickAdd(m[1]);
      if (!a || a.kind !== 'event') return null;
      return { icon: 'calendar', app: 'calendar', title: 'Add the event “' + a.item.title + '”', sub: 'Calendar · ' + a.words.replace(/^Event: /, ''),
        run: function (done) { a.add(function () { done('Added to Calendar: ' + a.words.replace(/^Event: /, '')); }); } };
    },
    function (t) {
      var m = /^(?:define|definition of|meaning of)\s+(.+)$/i.exec(t);
      if (!m || !KOS.dict || !KOS.apps.get('dict')) return null;
      return { icon: 'dictionary', app: 'dict', title: 'Look up “' + trim(m[1]) + '” in the Dictionary', sub: 'Dictionary',
        run: function (done) { KOS.dict.open(trim(m[1])); done(); } };
    },
    // wiki lisbon · wikipedia e-ink · look up the tagus
    function (t) {
      var m = /^(?:wiki|wikipedia|look up)\s+(.+)$/i.exec(t);
      if (!m || !KOS.apps.get('wiki')) return null;
      var what = trim(m[1]), lang = KOS.kv('wiki').peek('lang', 'en') || 'en';
      return { icon: 'wiki', app: 'wiki', title: 'Look up “' + what + '” on Wikipedia',
        sub: 'Wikipedia · ' + (KOS.wiki ? KOS.wiki.langName(lang) : lang),
        run: function (done) {
          KOS.shell.launch('wiki', { q: what }, { stack: true });
          done();
        } };
    },
    // example.org/news · web e-ink paper · open example.org
    function (t) {
      if (!KOS.web || !KOS.apps.get('web')) return null;
      var m = /^(?:web|search the web for|google)\s+(.+)$/i.exec(t), o = /^(?:open|go to)\s+(\S+)$/i.exec(t), url = KOS.web.address(o ? o[1] : m ? m[1] : t);
      if (!url && !m) return null;
      var what = m ? trim(m[1]) : '';
      return { icon: 'web', app: 'web', title: url ? 'Open ' + url.replace(/^https?:\/\//i, '') : 'Search the web for “' + what + '”', sub: 'Browser',
        run: function (done) {
          KOS.shell.launch('web', url ? { url: url } : { q: what }, { stack: true });
          done();
        } };
    },
    // note call mum about Sunday
    function (t) {
      var m = /^(?:note|new note|write)\s+(.+)$/i.exec(t);
      if (!m) return null;
      var body = trim(m[1]);
      // soft: "note that the meter reads 4521", "write down: back on the 20th"
      // are sentences, and their first words no part of the note (understand.js)
      return { icon: 'notes', app: 'notes', soft: /^(note that|write down)\b/i.test(t), title: 'New note “' + (body.length > 40 ? body.slice(0, 39) + '…' : body) + '”',
        sub: 'Notes · opens it to go on writing',
        run: function (done) {
          var n = { id: U.uid(), title: '', body: body, pinned: false, tags: [], created: Date.now(), updated: Date.now() };
          n.title = body.split('\n')[0].slice(0, 60);
          KOS.kv('notes').get('items', function (err, l) {
            l = (l || []).slice();
            l.unshift(n);
            KOS.kv('notes').put('items', l, function () {
              KOS.shell.launch('notes', { id: n.id, only: true }, { stack: true });
              done();
            });
          }, []);
        } };
    },
    // light 8 · light off · brightness 50%
    function (t) {
      var m = /^(?:front ?light|light|brightness)\s+(off|max|\d{1,3}\s*%?)$/i.exec(t);
      if (!m || !KOS.can('light')) return null;
      var max = KOS.can('light'), v = m[1].toLowerCase(), level;
      if (v === 'off') level = 0;
      else if (v === 'max') level = max;
      else if (/%/.test(v)) level = Math.round(Math.min(100, parseInt(v, 10)) / 100 * max);
      else level = parseInt(v, 10);
      if (level > max) return null;
      var pct = Math.round(level / max * 100) + '%'; // as Quick settings says it
      return { icon: 'light', title: level ? 'Front light to ' + pct : 'Front light off', sub: 'Light · 0 to ' + max + ', or in %',
        // (the shell is told: the status bar, quick settings and a second "brighter" go on from the new level)
        run: function (done) { KOS.post('/api/system/frontlight', { level: level }, function (e) { if (!e) KOS.shell.refreshStatus(); done(e ? e.message : (level ? 'Front light: ' + pct : 'Front light off')); }); } };
    },
    // wifi on · wifi off
    function (t) {
      var m = /^(?:wi-?fi|wireless)\s+(on|off)$/i.exec(t);
      if (!m) return null;
      var on = m[1].toLowerCase() === 'on';
      return { icon: 'wifi', title: 'Turn Wi-Fi ' + (on ? 'on' : 'off'), sub: on ? 'Wi-Fi · connects to a known network' : 'Wi-Fi · saves battery; nothing syncs while it’s off',
        run: function (done) { KOS.post('/api/system/wifi', { on: on }, function (e) { if (!e) KOS.shell.refreshStatus(); done(e ? e.message : 'Wi-Fi ' + (on ? 'on' : 'off')); }); } };
    },
    // add milk · add milk to shopping · put eggs on the shopping list · add stamps tomorrow
    function (t) {
      var m = /^(?:add|put)\s+(.+)$/i.exec(t);
      if (!m || !KOS.apps.get('todo')) return null;
      var text = trim(m[1]), lists = KOS.kv('todo').peek('lists', null), list = '', named = false, i;
      if (!(lists instanceof Array) || !lists.length) lists = ['Personal', 'Work'];
      // (not a sum, and not one of the things that have a word of their own: "add event …", "add a note …")
      if (/^[\d\s.,+*\/()-]+(?:(?:and|to|plus)\s+[\d\s.,]+)?$/i.test(text)) return null;
      if (/^(?:an?\s+|the\s+|new\s+|another\s+)?(?:task|todo|to-do|event|note|alarm|habit|timer|reminder|appointment|meeting|city|feed|widget|bookmark|list|deck|card|recipe|book|highlight|sketch|pass)\b/i.test(text)) return null;
      function known(name) {
        name = trim(name).toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+list$/, '');
        for (var j = 0; j < lists.length; j++) if (String(lists[j]).toLowerCase().replace(/\s+list$/, '') === name) return lists[j];
        return '';
      }
      // "… to shopping", "… on the shopping list": only a list there is
      // (the day may stand before the list or after it: "add stamps tomorrow to work", "add stamps to work tomorrow")
      var d = parseDue(text), to = /^(.+?)\s+(?:to|on|onto|in|into)\s+(.+)$/i.exec(d.rest || '');
      if (to && known(to[2])) { text = trim(to[1]); list = known(to[2]); named = true; }
      // "… to the shopping list" with no such list: the list's name is no part of the task, and the row says where it goes instead
      else if (to && /^(?:the|my)\s+\S.*\s+list$/i.test(trim(to[2]))) { text = trim(to[1]); named = true; }
      if (named) d = d.due ? { rest: text, due: d.due } : parseDue(text);
      if (!d.rest) return null;
      text = cap(d.rest);
      // with no list named: the one for shopping, where there is one
      for (i = 0; !list && i < lists.length; i++) if (/^(shopping|groceries|grocery|to buy|buy|market|supermarket|errands)( list)?$/i.test(lists[i])) list = lists[i];
      var where = list || lists[0];
      var when = d.due ? (KOS.todoUtil ? KOS.todoUtil.dueWords(d.due) : d.due) : 'no date';
      if (/^(Today|Tomorrow)$/.test(when)) when = when.toLowerCase();
      // (the row and what it says afterwards are the task command's own, with the list where it isn't the first)
      var inList = named || where !== lists[0] ? ' \u00B7 in ' + where : '';
      return { icon: 'todo', app: 'todo', title: 'Add the task \u201C' + text + '\u201D',
        sub: 'To-Do \u00B7 ' + (d.due ? 'due ' + when : when) + inList,
        run: function (done) {
          var it = { id: U.uid(), text: text, done: false, due: d.due, priority: 0, list: where, created: Date.now() };
          KOS.kv('todo').get('items', function (err, l) {
            l = (l || []).slice();
            l.unshift(it);
            KOS.kv('todo').put('items', l, function (e2) { done(e2 ? e2.message : 'Added to To-Do' + (inList ? ', in ' + where : '') + (d.due ? ', due ' + when : '')); });
          }, []);
        } };
    },
    // lock · sleep
    function (t) {
      if (!/^(lock|sleep|lock screen)$/i.test(t)) return null;
      return { icon: 'lock', title: 'Lock the Kindle', sub: 'The lock screen, as with the power button',
        run: function (done) { done(); KOS.shell.lock(); } };
    },
    // refresh · flash · clean the screen
    function (t) {
      if (!/^(refresh|flash|refresh (the )?screen|clean (the )?screen)$/i.test(t)) return null;
      return { icon: 'refresh', title: 'Refresh the screen', sub: 'A full E-Ink flash clears ghosting',
        run: function (done) { done(); setTimeout(function () { KOS.screen.flash(); }, 200); } };
    },
    // plot sin(x)/x · x^2 - 3x + 2 = 0 · derivative of x^3 at 2 · sqrt(2)
    function (t) {
      var a = calc(t) === null && KOS.maths ? KOS.maths.ask(t) : null;
      if (!a) return null;
      var M = KOS.maths, to = null, title, sub, icon = 'graph';
      if (a.kind === 'plot') { title = 'Plot ' + a.fns.map(function (s) { return 'y = ' + M.show(M.parse(s)); }).join(', '); sub = 'Calculator · draws the graph'; to = { plot: { fns: a.fns } }; }
      if (a.kind === 'solve') { title = a.result.answer; sub = a.result.title.replace(/\n/g, ', ') + ' · tap for the steps'; icon = 'calculator'; to = { solve: a.eq }; }
      if (a.kind === 'derivative') { title = a.value ? a.value : 'y′ = ' + a.text; sub = 'The derivative of ' + a.of + (a.value ? ' is ' + a.text + ', at x = ' + M.fmt(a.at) : '') + ' · tap for both graphs'; to = { plot: { fns: [a.src].concat(/x/.test(a.text) ? [a.text] : []) } }; }
      if (a.kind === 'integral') { title = '= ' + a.text; sub = 'The integral of ' + a.of + ' from ' + M.fmt(a.a) + ' to ' + M.fmt(a.b) + ' · tap for the graph'; to = { plot: { fns: [a.src] }, area: [a.a, a.b] }; }
      if (a.kind === 'convert') { title = '= ' + a.text; sub = a.from + (a.of === 'money' ? ' · rates of ' + KOS.money.when(KOS.money.now()) : ' · tap for the converter'); icon = a.of === 'money' ? 'coins' : 'ruler'; to = { from: a.a, to: a.b, n: a.n, money: a.of === 'money', convert: a.of === 'money' ? false : a.of }; }
      if (a.kind === 'value') { title = '= ' + a.text; sub = a.expr + (a.degrees ? ' · in degrees' : '') + ' · tap to open the Calculator'; icon = 'calculator'; to = { expr: a.expr, angle: a.degrees ? 'deg' : 'rad' }; }
      return { icon: icon, app: 'calculator', title: title, sub: sub, run: function (done) { KOS.shell.launch('calculator', to, { stack: true }); done(); } };
    },
    // 12*7 · (3+4)/2 · 15% * 80
    function (t) {
      var v = calc(t);
      if (v === null) return null;
      return { icon: 'calculator', app: 'calculator', title: '= ' + show(v), sub: trim(t.replace(/^=\s*/, '')) + ' · tap to open the Calculator',
        run: function (done) { KOS.shell.launch('calculator', { expr: trim(t.replace(/^=\s*/, '')) }, { stack: true }); done(); } };
    }
  ];

  KOS.commands = {
    match: function (text) {
      var t = trim(text).replace(/\s+/g, ' ');
      if (t.length < 2) return [];
      for (var i = 0; i < COMMANDS.length; i++) {
        var c = null;
        try { c = COMMANDS[i](t); } catch (e) { c = null; }
        if (c) return [c];
      }
      return [];
    },
    parseDuration: parseDuration,
    parseDue: parseDue,
    parseWhen: parseWhen,
    quickAdd: quickAdd,
    calc: calc,
    examples: ['timer 10', 'focus 25', 'dark', 'task buy milk friday', 'add milk', 'event dentist friday 10:00', 'note call mum', 'light 8', '12*7', '10 km in miles', 'x^2 = 9', 'plot sin(x)']
  };
})(window.KOS);

/*
 * "Ask <name>": the Companion as a search companion (item 75, part 6).
 *
 * With a pet around, Find's page is its page (shell.js: openFind). Find looks
 * for words. A question says more: a kind ("notes", "what is due"), a time
 * ("last week", "in March", "on Friday"), somebody ("with Maria"). This file
 * reads those by rules, on the Kindle, in no time: no model is asked and
 * nothing leaves. It looks through the owner's own things with what it read,
 * then in the dictionaries and the Wikipedia pack that are on this Kindle,
 * and says in one line where it found something. The web and an assistant
 * are rows to tap, never a thing it does by itself.
 *
 * KOS.petask
 *   parse(text, now, weekStart) → null (no question about your things: Find
 *     as ever) or
 *     { kinds:  ['Notes', …] or null   Find's own groups
 *       from, to: 'YYYY-MM-DD' or ''   a day or a stretch of days, both ends in
 *       when:   'last week'            how the time was said, for the answer
 *       past:   true                   the question looks back ("did I write")
 *       agenda: true                   a time and nothing else: what is on then
 *       due, done: true                "what is due", "what did I finish"
 *       words:  'paint'                what is left to look for, lower case
 *       who:    'maria' }              the name after "with", also in words
 *   look(q, add, finders) → { Notes: 3, … }  the rows of a question, at most
 *     MOST of a kind (the count is of all of them)
 *   subject(text)        → { kind: 'define' | 'about', what } or null
 *   answer(sub, again)   → undefined (asked: again() when it is in), null, or
 *     { says, rows } from the dictionaries or the Wikipedia pack of this Kindle
 *   talk(text, g)        → { text, rows?, ask? } when it is spoken to, or null
 *   told(text, again)    → undefined (asked: again() when it is in) or the
 *     sentences its owner told it that share a telling word with the question
 *     (kernel/petknows.go); untold() after something was told or struck out
 *   elsewhere(text)      → the rows "Search the web" and "Shall I ask …?"
 *   says(o)              → its line over the results
 *   more(sub)            → the row "Look it up in the Dictionary" for a meaning no pack here has
 *
 * The rules are English ones, as the commands are (commands.js).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, DAY = 86400000;
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // the kinds a question can name, as Find's groups are called
  var KINDS = [
    [/^(notes?|memos?)$/, 'Notes'],
    [/^(tasks?|todos?|to-dos?|chores?)$/, 'Tasks'],
    [/^(events?|appointments?|meetings?|calendar|dates?|plans?)$/, 'Events'],
    [/^(journal|diary)$/, 'Journal'],
    [/^(highlights?|quotes?|passages?|clippings?)$/, 'Highlights'],
    [/^(books?|novels?)$/, 'Books'],
    [/^(sketch|sketches|drawings?)$/, 'Sketches'],
    [/^(recipes?)$/, 'Recipes'],
    [/^(cards?|flashcards?|decks?)$/, 'Flashcards']
  ];
  // words that carry no meaning of their own in a question
  var FILLER = {};
  U.each(('what whats what\u2019s what\'s which where when who is are was were am be been do does did have has had i my me mine our the a an any all some ' +
    'show find list give tell get see look search there here it its that this these those to and or please ' +
    'on in from of about for at by during within mentioning mention mentions mentioned containing called named titled say says said ' +
    'happening happens happen planned going coming up got anything something everything stuff things thing ' +
    'made make wrote write written writing added add noted saved kept put took taken read reading marked ' +
    'how many much done finished finish completed complete ticked can could would you u me').split(' '), function (w) { FILLER[w] = 1; });
  // What is said to have something done is no question ("remind me to…",
  // "add milk"): Find's commands and the Kindle's own model read those.
  var DEED = /^ (?:please |can you |could you |would you |will you |i want to |i need to |i'd like to |let's |lets )?(?:remind|add|set|start|stop|create|make|new|put|schedule|book|call|buy|write|note|task|todo|event|timer|alarm|wake|turn|switch|open|go|play|read|translate|define|wiki|wikipedia|lock|tick|mark|log|plot|convert|light|brightness|web|google) /;
  // a look back: "did I write", "what was", "have I"
  var PAST = /\b(did|was|were|wrote|written|had|made|added|noted|saved|read|marked|ago|last|yesterday|earlier|before|past)\b/;
  var BEHIND = /\b(notes?|memos?|journal|diary|highlights?|quotes?|passages?|clippings?|books?|novels?|sketch|sketches|drawings?)\b/;
  var AHEAD = /\b(events?|appointments?|meetings?|calendar|dates?|plans?|tasks?|todos?|to-dos?|chores?|due|next|tomorrow)\b/;

  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function add(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function ymd(d) { return U.ymd(d); }
  function range(a, b, said) { return { from: ymd(a), to: ymd(b || a), when: said }; }
  function monthEnd(y, m) { return new Date(y, m + 1, 0); }
  // a stretch of days that lies behind: over, or begun before today and ending with it ("the last 3 days")
  function behind(t, now) { var today = U.ymd(midnight(now)); return !!t.to && (t.to < today || t.to === today && t.from < today); }
  function weekOf(d, ws) { var back = (d.getDay() - ws + 7) % 7; return add(d, -back); }
  function validDay(y, m, d) { var x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? x : null; }
  function monthOf(name) {
    for (var i = 0; i < 12; i++) if (name === MONTHS[i] || (name.length === 3 && MONTHS[i].indexOf(name) === 0) || (name === 'sept' && i === 8)) return i;
    return -1;
  }
  var MON = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
  var WD = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)';
  function dayOf(name) { for (var i = 0; i < 7; i++) if (DAYS[i].indexOf(name.slice(0, 3)) === 0) return i; return -1; }

  // The time a question names, taken out of it: { from, to, when, rest }.
  // past: it looks back, so "on Monday" is the last one and "in March" the
  // March that has been. Each rule is one way of saying it; the first wins.
  function time(s, now, ws, past) {
    var today = midnight(now), m, y = today.getFullYear();
    function out(r, re) { r.rest = s.replace(re, ' '); return r; }
    var rules = [
      [/\b(\d{4})-(\d{2})-(\d{2})\b/, function (m) { var d = validDay(+m[1], +m[2] - 1, +m[3]); return d ? range(d, d, 'on ' + d.getDate() + ' ' + cap(MONTHS[d.getMonth()]) + (d.getFullYear() === y ? '' : ' ' + d.getFullYear())) : false; }],
      [new RegExp('\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + MON + '\\b(?:,? (\\d{4}))?'), function (m) { return dated(+m[1], monthOf(m[2]), m[3]); }],
      [new RegExp('\\b' + MON + ' (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?'), function (m) { return dated(+m[2], monthOf(m[1]), m[3]); }],
      [/\b(?:the )?day before yesterday\b/, function () { return range(add(today, -2), null, 'the day before yesterday'); }],
      [/\b(?:the )?day after tomorrow\b/, function () { return range(add(today, 2), null, 'the day after tomorrow'); }],
      [/\b(today|tonight|this (?:morning|afternoon|evening))\b/, function () { return range(today, null, 'today'); }],
      [/\b(tomorrow)\b/, function () { return range(add(today, 1), null, 'tomorrow'); }],
      [/\b(yesterday|last night)\b/, function () { return range(add(today, -1), null, 'yesterday'); }],
      [/\b(?:in |over |during |for )?the (?:last|past) (\d{1,3}|few|couple of) days\b/, function (m) { var n = /\d/.test(m[1]) ? +m[1] : 3; return n > 0 && range(add(today, -n), today, 'the last ' + (n === 1 ? 'day' : n + ' days')); }],
      [/\b(?:in |over |during |for )?the next (\d{1,3}|few|couple of) days\b/, function (m) { var n = /\d/.test(m[1]) ? +m[1] : 3; return n > 0 && range(today, add(today, n), 'the next ' + (n === 1 ? 'day' : n + ' days')); }],
      [/\b(this|next|last|past) week ?end\b/, function (m) {
        var sat = add(weekOf(today, 1), 5 + (m[1] === 'next' ? 7 : m[1] === 'last' || m[1] === 'past' ? -7 : 0));
        return range(sat, add(sat, 1), (m[1] === 'past' ? 'last' : m[1]) + ' weekend');
      }],
      [/\b(?:the |at the )?week ?end\b/, function () { var sat = add(weekOf(today, 1), past ? (today.getDay() === 6 || today.getDay() === 0 ? 5 : -2) : 5); return range(sat, add(sat, 1), past ? 'last weekend' : 'the weekend'); }],
      [/\b(this|next|last|past) week\b/, function (m) {
        var a = add(weekOf(today, ws), m[1] === 'next' ? 7 : m[1] === 'this' ? 0 : -7);
        return range(a, add(a, 6), (m[1] === 'past' ? 'last' : m[1]) + ' week');
      }],
      [/\b(this|next|last|past) month\b/, function (m) {
        var k = today.getMonth() + (m[1] === 'next' ? 1 : m[1] === 'this' ? 0 : -1), a = new Date(y, k, 1);
        return range(a, monthEnd(a.getFullYear(), a.getMonth()), (m[1] === 'past' ? 'last' : m[1]) + ' month');
      }],
      [/\b(this|next|last|past) year\b/, function (m) { var yy = y + (m[1] === 'next' ? 1 : m[1] === 'this' ? 0 : -1); return range(new Date(yy, 0, 1), new Date(yy, 11, 31), (m[1] === 'past' ? 'last' : m[1]) + ' year'); }],
      [new RegExp('\\b(last|next|this|on|past)? ?' + WD + '\\b'), function (m) {
        var wd = dayOf(m[2]), ahead = (wd - today.getDay() + 7) % 7, d;
        if (m[1] === 'last' || m[1] === 'past' || (past && m[1] !== 'next' && m[1] !== 'this')) d = add(today, ahead ? ahead - 7 : (m[1] === 'last' || m[1] === 'past' ? -7 : 0)); // (asked on a Monday, "what did I do on Monday" is today)
        else d = add(today, m[1] === 'next' && ahead === 0 ? 7 : ahead);
        return range(d, null, (m[1] === 'last' || m[1] === 'past' ? 'last ' : m[1] === 'next' ? 'next ' : 'on ') + cap(DAYS[wd]));
      }],
      [new RegExp('\\b(?:in |during |last |next |this )?' + MON + '\\b(?:,? (\\d{4}))?'), function (m) {
        var k = monthOf(m[1]), yy = m[2] ? +m[2] : y;
        // ("may" and "march" are words too: a month only when said as one)
        if (/^(may|march|mar)\b/.test(m[0]) && !m[2]) return null;
        if (!m[2]) { if (past || /^last /.test(m[0])) { if (k > today.getMonth()) yy--; } else if (k < today.getMonth() || /^next /.test(m[0]) && k === today.getMonth()) yy++; }
        return range(new Date(yy, k, 1), monthEnd(yy, k), 'in ' + cap(MONTHS[k]) + (yy === y ? '' : ' ' + yy));
      }],
      [/\b(?:in |during )?((?:19|20)\d{2})\b/, function (m) { return range(new Date(+m[1], 0, 1), new Date(+m[1], 11, 31), 'in ' + m[1]); }]
    ];
    // (false: a day that is none, "31 June". It is no time at all then, not the whole of June)
    function dated(d, k, year) {
      var yy = year ? +year : y, day = validDay(yy, k, d);
      if (!day) return false;
      // with no year: the one that has been for a look back, else the next one
      if (!year) { if (past && day > today) day = validDay(yy - 1, k, d); else if (!past && day < today) day = validDay(yy + 1, k, d); }
      return day ? range(day, null, 'on ' + d + ' ' + cap(MONTHS[k]) + (day.getFullYear() === y ? '' : ' ' + day.getFullYear())) : false;
    }
    for (var i = 0; i < rules.length; i++) {
      if ((m = rules[i][0].exec(s))) {
        var r = rules[i][1](m);
        if (r === false) return null;
        if (r) return out(r, rules[i][0]);
      }
    }
    return null;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // Spoken to by its name, at the start or at the end: "Pip, what's tomorrow",
  // "what's tomorrow, Pip". t: the words as norm() leaves them. A pet whose
  // name is itself a kind or a day ("Notes", "May") is not taken out of a
  // question: the word is needed there.
  function unnamed(t, name) {
    var names = ['companion'], i, n, hi = /^(?:hey |hi |ok |okay )?/.exec(t)[0].length;
    name = norm(name);
    if (name && !parse(name)) names.unshift(name);
    for (i = 0; i < names.length; i++) {
      n = names[i];
      if (t.indexOf(n + ' ', hi) === hi) return t.slice(hi + n.length + 1);
      if (t.length > n.length + 1 && t.slice(-n.length - 1) === ' ' + n) return t.slice(0, -n.length - 1);
    }
    return t;
  }

  function parse(text, now, ws, name) {
    var s = ' ' + unnamed(norm(text), name) + ' ';
    if (DEED.test(s)) return null;
    now = now || KOS.time.now();
    ws = ws === undefined ? (+KOS.settings.get('weekStart', 1) || 0) % 7 : ws;
    // (what is written, marked or read lies behind: "highlights in November" is the November that has been)
    var past = PAST.test(s) || (BEHIND.test(s) && !AHEAD.test(s)), t = time(s, now, ws, past), kinds = [], seen = {}, who = '', words = [];
    if (t) s = t.rest;
    // "due": tasks; "what is on": events and tasks
    var due = /\b(due|overdue|to do|todo)\b/.test(s), done = /\b(done|finished|finish|completed|complete|ticked)\b/.test(s);
    var m = /\bwith ([a-z][a-z'\-]+(?: [a-z][a-z'\-]+)?)\b/.exec(s);
    if (m && !FILLER[m[1].split(' ')[0]]) who = m[1].replace(/ (?:on|in|at|from|about|for|and)$/, '');
    U.each(s.split(' '), function (w) {
      if (!w) return;
      var kind = '';
      U.each(KINDS, function (k) { if (!kind && k[0].test(w)) kind = k[1]; });
      if (kind) { if (!seen[kind]) { seen[kind] = 1; kinds.push(kind); } return; }
      if (w === 'due' || w === 'overdue' || w === 'with' || w === 'todo') return;
      if (FILLER[w]) return;
      words.push(w);
    });
    if ((due || done) && !seen.Tasks) kinds.push('Tasks');
    // "what did I write": the journal and the notes
    if (!kinds.length && /\b(wrote|write|written)\b/.test(s)) kinds = ['Journal', 'Notes'];
    if (!kinds.length && /\b(highlighted|underlined)\b/.test(s)) kinds = ['Highlights'];
    if (!t && !kinds.length && !who) return null; // nothing but words: Find as ever
    var q = { kinds: kinds.length ? kinds : null, from: t ? t.from : '', to: t ? t.to : '', when: t ? t.when : '', past: past, words: words.join(' '), who: who };
    if (due) q.due = true;
    if (done) q.done = true;
    // a time and nothing else: what is on then
    if (t && !kinds.length && !q.words) { q.agenda = true; q.kinds = behind(t, now) ? ['Events', 'Tasks', 'Journal', 'Notes'] : ['Events', 'Tasks']; }
    return q;
  }

  // ------------------------------------------------------------ looking

  var MOST = 20; // rows of one kind: more are counted, not shown
  // what has a day of its own: looked through here, so that a time can be asked for
  var OWN = ['Events', 'Tasks', 'Notes', 'Journal', 'Highlights', 'Books'];

  // every word is in it ("paints" finds "paint" too)
  function holds(hay, ws) {
    hay = String(hay || '').toLowerCase();
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      if (hay.indexOf(w) < 0 && !(w.length > 3 && /s$/.test(w) && hay.indexOf(w.slice(0, -1)) > -1)) return false;
    }
    return true;
  }
  function within(day, q) { return !q.from || (!!day && day >= q.from && day <= q.to); }
  function dayOfMs(ms) { return ms ? U.ymd(KOS.time.of(ms)) : ''; }
  function lead(text, n) { return String(text || '').replace(/\s+/g, ' ').replace(/^ /, '').substr(0, n || 60); }
  // the words around the first of them that stands in it, or how it begins
  // (short: behind a day there is room for less)
  function near(text, ws, short) {
    var out = '';
    U.each(ws, function (w) { if (!out) out = KOS.find.around(text || '', w); });
    out = out || lead(text);
    return short && out.length > 36 ? out.slice(0, 36).replace(/\s+\S*$/, '') + '\u2026' : out;
  }
  function by(dir) { return function (a, b) { return a.key < b.key ? -dir : a.key > b.key ? dir : 0; }; }

  // the books read in a stretch of days: asked of the kernel once, kept a minute
  var books = null, booksAt = 0, booksBusy = false;
  function readBooks() {
    if (books && Date.now() - booksAt < 60000) return books;
    if (!booksBusy) {
      booksBusy = true;
      KOS.get('/api/reading', function (err, r) {
        booksBusy = false;
        if (err || !r) return;
        books = (r.books || []).concat(r.finished || []);
        booksAt = Date.now();
        KOS.find.refresh();
      });
    }
    return books;
  }

  function look(q, add, finders) {
    var F = KOS.find, ws = q.words ? q.words.split(' ') : [], want = {}, n = {}, today = U.ymd(KOS.time.now()), rest = [];
    var back = behind(q, KOS.time.now()), ahead = !!q.from && q.from > today;
    U.each(q.kinds || OWN, function (k) { want[k] = 1; });
    // (what add() refuses is a locked app's, or not a child's: neither shown nor counted)
    function put(kind, list) {
      var shown = 0;
      U.each(list.slice(0, MOST), function (x) { if (add(x.row) !== false) shown++; });
      n[kind] = shown ? list.length : 0;
    }
    if (want.Events && KOS.calendarUtil) {
      var CU = KOS.calendarUtil, ev = [];
      var fits = function (e) { return holds(e.title + ' ' + (e.location || '') + ' ' + (e.notes || ''), ws); };
      if (q.from) {
        // each day of the stretch, so that what repeats is found on its days
        var all = CU.all(), d = U.parseYmd(q.from), end = U.parseYmd(q.to), i = 0;
        var onDay = function (day) { return function (e) { if (fits(e)) ev.push({ key: day + (e.allDay ? '' : e.time || ''), row: F.row.event(e, day) }); }; };
        for (; d <= end && i < 371; i++, d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) U.each(CU.eventsOn(all, d), onDay(U.ymd(d)));
        ev.sort(by(back ? -1 : 1));
      } else {
        // no day named: each once; what is still to come first, the nearest of it at the top
        var seenFeed = {};
        U.each(KOS.kv('calendar').peek('events', []) || [], function (e) { if (fits(e)) ev.push({ key: e.date + (e.time || ''), on: e.date >= today || (e.repeat && e.repeat !== 'none'), row: F.row.event(e) }); });
        U.each(KOS.kv('calendar').peek('feedEvents', []) || [], function (e) {
          if (e.date < today || seenFeed[e.feed + '\x00' + e.title] || !fits(e)) return;
          seenFeed[e.feed + '\x00' + e.title] = true;
          ev.push({ key: e.date + (e.time || ''), on: true, row: F.row.event(e) });
        });
        ev.sort(function (a, b) { return a.on !== b.on ? (a.on ? -1 : 1) : by(a.on ? 1 : -1)(a, b); });
      }
      put('Events', ev);
    }
    if (want.Tasks) {
      var ts = [];
      U.each(KOS.kv('todo').peek('items', []) || [], function (t) {
        if (!holds(t.text + ' ' + (t.notes || '') + ' ' + (t.list || ''), ws)) return;
        // (the day it was ticked; a list from elsewhere may keep the moment instead)
        var ticked = typeof t.doneAt === 'number' ? dayOfMs(t.doneAt) : String(t.doneAt || '');
        if (q.done) { if (!t.done || !within(ticked, q)) return; }
        // what is due: today's, and what is overdue
        else if (q.due && !q.from) { if (t.done || !t.due || t.due > today) return; }
        else if (q.from && (q.due || q.agenda) && !back) {
          // a day still to come: what is open then; today's stretch also has what is overdue
          if (t.done || !t.due || t.due > q.to || (t.due < q.from && (ahead || t.due >= today))) return;
        } else if (q.from) { if (!within(t.due, q) && !(t.done && within(ticked, q))) return; }
        ts.push({ key: (t.done ? '1' : '0') + (t.due || '9999-99-99'), row: F.row.task(t) });
      });
      ts.sort(by(1));
      put('Tasks', ts);
    }
    if (want.Notes) {
      var ns = [];
      U.each(KOS.kv('notes').peek('items', []) || [], function (x) {
        if (!holds((x.title || '') + ' ' + (x.body || '') + ' ' + (x.tags || []).join(' '), ws)) return;
        var day = dayOfMs(x.updated || x.created), made = dayOfMs(x.created) || day;
        if (q.from && !within(day, q) && !within(made, q)) return;
        var r = F.row.note(x, ''), text = near(x.body, ws, !!q.from);
        // (a note that is its title alone says it once)
        r.sub = text === r.title ? '' : text;
        if (q.from) r.sub = KOS.ui.facts([F.dayOf(within(day, q) ? day : made), r.sub]);
        ns.push({ key: +x.updated || +x.created || 0, row: r });
      });
      ns.sort(by(-1));
      put('Notes', ns);
    }
    if (want.Journal) {
      var js = [], j = KOS.kv('journal').peek('entries', {}) || {};
      for (var day in j) {
        if (j.hasOwnProperty(day) && j[day] && j[day].text && within(day, q) && holds(j[day].text, ws)) {
          var jr = F.row.journal(day, j[day]);
          if (ws.length) jr.sub = near(j[day].text, ws);
          js.push({ key: day, row: jr });
        }
      }
      js.sort(by(-1));
      put('Journal', js);
    }
    if (want.Highlights && KOS.highlightsUtil && KOS.highlightsUtil.found && KOS.apps.get('highlights')) {
      var hs = [], list = KOS.highlightsUtil.found();
      U.each(list || [], function (c) {
        var hd = dayOfMs(c.d);
        if (!holds(c.t + ' ' + c.n + ' ' + c.b, ws) || (q.from && !within(hd, q))) return;
        var hr = KOS.highlightsUtil.findRow(c, ws[0] || '');
        if (q.from) hr.sub = KOS.ui.facts([F.dayOf(hd), near(c.t, ws, true)]);
        else if (!hr.sub) hr.sub = lead(c.t);
        hs.push({ key: +c.d || 0, row: hr });
      });
      hs.sort(by(-1));
      if (list) put('Highlights', hs);
    }
    if (want.Books && q.from) {
      // by the day each was last read
      var bs = [], bl = readBooks();
      U.each(bl || [], function (b) {
        var bd = dayOfMs(b.lastRead);
        if (!bd || !within(bd, q) || !holds(b.title + ' ' + (b.author || ''), ws)) return;
        bs.push({ key: +b.lastRead, row: { group: 'Books', icon: 'book', title: b.title, sub: KOS.ui.facts([F.dayOf(bd), Math.round(b.percent) + '%', b.author || '']), app: 'library', params: { open: { path: b.path, title: b.title } } } });
      });
      bs.sort(by(-1));
      if (bl) put('Books', bs);
    }
    // the kinds without a day (and the books, when none is asked for): the finders', by the same words
    U.each(q.kinds || [], function (k) { if (OWN.indexOf(k) < 0 || (k === 'Books' && !q.from)) rest.push(k); });
    if (rest.length && !q.from) {
      U.each(finders || [], function (fn) {
        try {
          fn(q.words, function (r) {
            if (!r || rest.indexOf(r.group) < 0 || (n[r.group] || 0) < 0) return;
            if ((n[r.group] || 0) >= MOST) { n[r.group]++; return; }
            if (add(r) === false) { n[r.group] = -1; return; } // (not for whoever holds the Kindle now)
            n[r.group] = (n[r.group] || 0) + 1;
          });
        } catch (e) {}
      });
    }
    for (var k0 in n) if (n.hasOwnProperty(k0) && n[k0] < 0) n[k0] = 0;
    return n;
  }

  // ------------------------------------------------------------ what a word means, who somebody was

  function norm(text) {
    return String(text || '').toLowerCase().replace(/[\u2018\u2019]/g, '\'').replace(/[?!.,;:"\u201C\u201D()]/g, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '');
  }
  // ("who is who", "what is this", "what is new": nobody to look up; the words are Find's)
  var NOBODY = /^(who|what|which|it|this|that|these|those|he|she|they|we|you|i|me|there|here|up|new|next|left|on|happening|going on)$/;
  function subject(text, name) {
    var t = unnamed(norm(text), name), m;
    if ((m = /^(?:what does|what do|what's|whats|what is|what are) (?:the word |the words )?(.{1,40}?) mean$/.exec(t)) ||
      (m = /^(?:what is the meaning of|what's the meaning of|whats the meaning of|the meaning of|meaning of|definition of|define) (?:the word )?(.{1,40})$/.exec(t))) return { kind: 'define', what: m[1] };
    if ((m = /^(?:who|what) (?:is|was|are|were) (?:an? |the )?(.{2,60})$/.exec(t)) || (m = /^(?:tell me about|who's|whos|what's|whats) (?:an? |the )?(.{2,60})$/.exec(t))) return NOBODY.test(m[1]) ? null : { kind: 'about', what: m[1] };
    return null;
  }

  // Asked once for each; what came is kept for the page's life and a little longer.
  var kept = {}, order = [];
  function keep(key, v) {
    if (!kept.hasOwnProperty(key)) { order.push(key); if (order.length > 24) delete kept[order.shift()]; }
    kept[key] = v;
  }
  function cut(s, n) { s = String(s || '').replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '\u2026' : s; }
  function plainText(s) { return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }

  function answer(sub, again) {
    var key = '$' + sub.kind + ':' + sub.what;
    if (kept.hasOwnProperty(key)) return kept[key];
    keep(key, undefined);
    var dictOk = KOS.dict && KOS.apps.get('dict') && KOS.kids.allows('dict'), wikiOk = KOS.apps.get('wiki') && KOS.kids.allows('wiki');
    // (null: looked for, and not on this Kindle)
    function done(v) { keep(key, v); again(); }
    function dict(then) {
      if (!dictOk || /\s\S+\s/.test(sub.what)) return then(null); // (a word or two: a dictionary has no sentences)
      KOS.dict.look(sub.what, '', function (err, d) {
        var e = err ? null : KOS.dict.first(d);
        then(e ? { says: '\u201C' + e.w + '\u201D, from the dictionary on this Kindle.',
          rows: [{ group: 'Dictionary', icon: 'dictionary', title: e.w + (e.p ? '  ' + e.p : ''), sub: cut(e.g, 200), wrap: true, app: 'dict', params: { word: e.w, lang: '' } }] } : null);
      }, true);
    }
    function wiki(then) {
      if (!wikiOk) return then(null);
      var lang = KOS.kv('wiki').peek('lang', 'en') || 'en';
      KOS.get('/api/wiki/search?lang=' + encodeURIComponent(lang) + '&q=' + encodeURIComponent(sub.what) + '&offline=1', function (err, d) {
        var l = err || !d ? [] : (d.results || []).slice(0, 3);
        then(l.length ? { says: 'From the Wikipedia pack on this Kindle.',
          rows: l.map(function (a) { return { group: 'Wikipedia', icon: 'wiki', title: a.title, sub: cut(plainText(a.description || a.excerpt), 120), wrap: true, app: 'wiki', params: { title: a.title, lang: lang, only: true } }; }) } : null);
      });
    }
    // a meaning: the dictionary. Somebody or something: the encyclopedia first, and a word's meaning when it has none
    if (sub.kind === 'define') dict(done);
    else wiki(function (w) { if (w) done(w); else dict(done); });
    return undefined;
  }

  // ------------------------------------------------------------ the web, and an assistant: rows to tap

  var WAY = { computer: ['computer', 'localai'], claude: ['claude', 'sparkle'], gemini: ['gemini', 'star4'] };
  function elsewhere(text, name) {
    // (its name is no part of what goes out)
    var t = String(text || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''), out = [], n = norm(name), low = t.toLowerCase();
    if (n && !parse(n)) {
      if (low.indexOf(n + ' ') === 0 || low.indexOf(n + ', ') === 0) t = t.slice(n.length).replace(/^[\s,]+/, '');
      else if (low.length > n.length + 1 && low.slice(-n.length - 1) === ' ' + n) t = t.slice(0, -n.length - 1).replace(/[\s,]+$/, '');
    }
    if (t.length < 3 || KOS.kids.on()) return out;
    if (KOS.shell.status && KOS.shell.status.online && KOS.web && KOS.apps.get('web')) {
      out.push({ group: 'Elsewhere', wrap: true, icon: 'web', title: 'Search the web', sub: 'Browser \u00B7 your words go to the search engine', app: 'web', params: { q: t } });
    }
    var ways = KOS.ask ? KOS.ask.ways() : [], w = ways[0], to = w && WAY[w.id];
    if (to && KOS.apps.get(to[0])) {
      // (written into its field: who is asked sends it)
      out.push({ group: 'Elsewhere', wrap: true, icon: to[1], title: 'Shall I ask ' + (w.id === 'computer' ? 'your computer' : w.name) + '?', sub: w.name + ' \u00B7 written there, sent when you say so', app: to[0], params: { draft: t } });
    }
    // (no computer and no cloud: Local AI answers on this Kindle, and looks on the web when you say so)
    if (!to && KOS.ask && KOS.ask.here && KOS.apps.get('computer')) {
      out.push({ group: 'Elsewhere', wrap: true, icon: 'localai', title: 'Shall I ask Local AI?', sub: 'It answers on this Kindle \u00B7 written there, sent when you say so', app: 'computer', params: { draft: t } });
    }
    return out;
  }

  // ------------------------------------------------------------ spoken to

  // how it is, said by itself (petHow's words, kernel/petaround.go)
  var HOW = { 'Not well': 'I am not well today.', 'In a hurry': 'I am in a bit of a hurry.', Grumpy: 'I am a little grumpy, to be honest.', Sleepy: 'I am sleepy.', Hungry: 'I am hungry.',
    Dusty: 'I am a bit dusty.', Bored: 'I am a little bored.', 'Wants a cuddle': 'I would like a cuddle.', Glad: 'I am glad you are here.', 'In the tub': 'I am in the tub!', Eating: 'I am eating.',
    Playing: 'I am playing.', 'In your hands': 'I am in your hands.', Content: 'I am well.' };
  function how(g) { return HOW[g.word] || 'I am well.'; }
  var HELP = 'Ask for your notes, tasks, events, journal, highlights and books by a word, a kind or a day: \u201Cnotes from last week\u201D, \u201Cwhat\u2019s tomorrow\u201D. ' +
    'A word\u2019s meaning, a sum, and small jobs too: \u201Cremind me to call mum friday\u201D, \u201Ctimer 10\u201D, \u201Cgood night\u201D.';
  var TALK = [
    [/^(hi|hello|hey|hullo|howdy)( there)?$/, function (g) { return 'Hello! ' + how(g); }],
    [/^how (are|r) (you|u)( doing| today| feeling)?$|^how do (you|u) (do|feel)$|^(are )?(you|u) (ok|okay|well|alright|all right)$/, function (g) { return how(g) + ' ' + g.together + '.'; }],
    [/^(thanks|thank you|thank u|thx|cheers)( very much| a lot| so much)?$/, function () { return 'Any time.'; }],
    [/^(who|what) (are|r) (you|u)$|^(what is|what's|whats) your name$/, function (g) { return 'I am ' + g.name + ', your ' + String(g.kindName || 'pet').toLowerCase() + '. I live on this Kindle and look through your things with you.'; }],
    [/^how old (are|r) (you|u)$|^when (were|was) (you|u) (born|hatched)$/, function (g) { return 'I hatched ' + (g.days < 1 ? 'today' : g.days === 1 ? 'yesterday' : g.days + ' days ago') + '. ' + g.together + '.'; }],
    [/^(help|what can (you|u) do|what do (you|u) do|what can i (ask|say)( you)?|examples)$/, function () { return HELP; }, true], // (said asleep too: it is the page's own help)
    [/^(i )?(love|like|adore) (you|u)$|^(good|clever) (boy|girl|one)$|^well done$|^(you are|youre|you're) (great|the best|clever|cute|lovely)$/, function () { return 'And I like being here with you.'; }],
    [/^(bye|goodbye|bye bye|see you|see ya|see you later|later)$/, function () { return 'See you soon.'; }],
    // (where "good night" is a job, the job comes first: commands.js. This is what is left: a child's Kindle.)
    [/^(good ?night|night night|nighty night|sleep well|sweet dreams)$/, function () { return 'Good night! Sleep well.'; }],
    [/^(sorry|i am sorry|i'm sorry|im sorry)$/, function () { return 'It is all right.'; }],
    [/^(what|what's|whats) (is )?(the )?(time|day|date)( is it)?( today| now)?$|^(the )?(time|date)$/, function () { return 'It is ' + KOS.time.dateLong() + ', ' + KOS.time.clock() + '.'; }],
    [/^(are (you|u) hungry|(do (you|u) )?(want|need) (anything|something)|what do (you|u) (want|need))$/, function (g) {
      return g.wish === 'food' ? 'A bite would be nice, when you are in my room.' : g.wish === 'wash' ? 'A wash would be nice, when you are in my room.' : g.wish === 'play' ? 'A game would be nice, when you are in my room.' :
        g.wish === 'cuddle' ? 'A cuddle would be nice, when you are in my room.' : 'Nothing at all, thank you.';
    }]
  ];
  // "Remember that my sister is called Ana": a row to tap, as every job is
  // (nothing is kept while it is being typed). What it keeps is the sentence
  // as it was typed, on the page "What I know about you".
  var TELL = /^(?:please )?(?:remember|do not forget|don[\u2019']?t forget|keep in mind)(?: that\b|[:,])\s*(.{3,})$/i;
  var KNOWS = /^(what do (you|u) (know|remember)( about me)?|what have i told (you|u)|what did i tell (you|u)|what (you|u) know about me)$/;
  function telling(text, g) {
    var raw = String(text || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''), n = norm(g.name), low = raw.toLowerCase();
    if (n && (low.indexOf(n + ' ') === 0 || low.indexOf(n + ', ') === 0)) raw = raw.slice(n.length).replace(/^[\s,]+/, '');
    var m = TELL.exec(raw);
    if (!m) return null;
    if (KOS.kids.on()) return { text: 'I keep such things for the Kindle\u2019s owner.' };
    var s = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    return { text: 'Shall I keep that? One tap on it, and it is on my page.', rows: [{ group: 'Do', icon: 'pet', title: 'Remember: \u201C' + cut(s, 140) + '\u201D', sub: 'On the page \u201CWhat I know about you\u201D', app: 'pet',
      run: function (done) {
        KOS.post('/api/pet/knows', { tell: s }, function (err) {
          untold();
          done(err ? err.message || 'That was not kept.' : g.name + ' will remember.', !err);
        });
      } }] };
  }
  // what its owner told it, by a word of the question (asked of the kernel once per question; not at all while it keeps nothing)
  var toldNone = false;
  function untold() {
    toldNone = false;
    var rest = [];
    U.each(order, function (k) { if (k.charAt(0) === '~') delete kept[k]; else rest.push(k); });
    order = rest;
  }
  function told(text, again) {
    var t = norm(text), key = '~' + t;
    if (toldNone || t.length < 3 || KOS.kids.on()) return [];
    if (kept.hasOwnProperty(key)) return kept[key];
    keep(key, undefined);
    KOS.get('/api/pet/knows?q=' + encodeURIComponent(t), function (err, d) {
      if (!err && d && d.told === 0) toldNone = true;
      keep(key, !err && d && d.matches instanceof Array ? d.matches : []);
      again();
    });
    return undefined;
  }
  function talk(text, g) {
    var t = unnamed(norm(text), g.name);
    if (t && t === norm(g.name)) t = 'hello'; // (called by its name, and nothing more)
    var tell = telling(text, g);
    if (tell) return tell;
    if (KNOWS.test(t)) {
      return KOS.kids.on() ? { text: 'That page is for the Kindle\u2019s owner.' } :
        { text: 'Only what is on one page. Every line of it can be struck out.', rows: [{ group: 'About you', icon: 'pet', title: 'What I know about you', sub: 'Every line ' + g.name + ' keeps', app: 'pet', params: { page: 'knows' } }] };
    }
    // "good morning": the day ahead, with its greeting
    if (/^(good )?morning$/.test(t)) return g.asleep ? asleep(g) : { text: 'Good morning!', ask: 'today' };
    for (var i = 0; i < TALK.length; i++) {
      if (TALK[i][0].test(t)) return g.asleep && !TALK[i][2] ? asleep(g) : { text: TALK[i][1](g) };
    }
    return null;
  }
  function asleep(g) { return { text: 'Zzz\u2026 ' + g.name + ' is asleep, and answers in the morning. Looking for things works all the same.' }; }

  // ------------------------------------------------------------ its line

  var NOUN = { Notes: ['note', 'notes'], Tasks: ['task', 'tasks'], Events: ['event', 'events'], Journal: ['journal entry', 'journal entries'], Highlights: ['highlight', 'highlights'],
    Books: ['book', 'books'], Sketches: ['sketch', 'sketches'], Recipes: ['recipe', 'recipes'], Flashcards: ['flashcard', 'flashcards'], Apps: ['app', 'apps'], Settings: ['setting', 'settings'],
    Dictionary: ['word you looked up', 'words you looked up'], Wikipedia: ['article', 'articles'], Web: ['web page', 'web pages'], News: ['news story', 'news stories'], Wallet: ['card', 'cards'],
    Today: ['line of today', 'lines of today'], 'By meaning': ['thing that means it', 'things that mean it'] };
  function noun(kind, n) { var w = NOUN[kind] || [kind.toLowerCase(), kind.toLowerCase()]; return n === 1 ? w[0] : w[1]; }
  function listing(l, last) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' ' + (last || 'and') + ' ' + l[l.length - 1]; }
  function names(s) { return String(s).replace(/(^|[ \-'])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }

  // o: { q, typed, term, n: {group: how many}, order: [groups], cmd, answer, hello }
  function says(o) {
    var q = o.q, parts = [], over = [], hello = o.hello ? o.hello + ' ' : '', back = !!q && behind(q, KOS.time.now());
    U.each(o.order || [], function (g) {
      var c = (o.n || {})[g] || 0;
      if (!c || g === 'Do' || g === 'Elsewhere' || g === 'You told me' || g === 'About you' || g === 'In its own words') return;
      if (c > MOST) over.push('the first ' + MOST + ' ' + noun(g, 2));
      // ("2 tasks due" of a day to come; of a day that is over they are its tasks)
      parts.push(c + ' ' + noun(g, c) + (g === 'Tasks' && q && (q.due || q.agenda && !back) && !q.done ? ' due' : g === 'Tasks' && q && q.done ? ' done' : ''));
    });
    // ("55 events and 1 task due. Here are the first 20 of each" was not so)
    var tail = !over.length ? '' : ' Here are ' + (over.length < parts.length ? listing(over) : 'the first ' + MOST + (parts.length > 1 ? ' of each' : '')) + '.';
    if (q) {
      var about = !q.words ? '' : q.who && q.who === q.words ? ' with ' + names(q.who) : ' about \u201C' + q.words + '\u201D';
      var head = q.when ? cap(q.when) + ': ' : '';
      if (parts.length) return hello + (head ? head + listing(parts) : 'I found ' + listing(parts)) + about + '.' + tail;
      if (q.agenda) return hello + head + (back ? 'nothing in your calendar, tasks, journal or notes.' : 'nothing planned, and nothing due.');
      var none = (q.kinds || []).map(function (k) { return k === 'Journal' ? 'journal entries' : noun(k, 2) + (k === 'Tasks' && q.due ? ' due' : k === 'Tasks' && q.done ? ' done' : ''); });
      return hello + head + (head ? 'no ' : 'No ') + (none.length ? listing(none, 'or') : 'things of yours') + about + '.';
    }
    var term = '\u201C' + (o.term || '') + '\u201D';
    // what its owner told it, word for word, comes before a dictionary's answer
    if (o.told && o.told.length) return 'You told me: \u201C' + o.told[0] + '\u201D' + (o.told.length === 2 ? ' And one thing more.' : o.told.length > 2 ? ' And ' + (o.told.length - 1) + ' things more.' : '');
    // what the dictionary or the encyclopedia of this Kindle says
    if (o.answer) return o.answer.says;
    if (o.sub && o.sub.kind === 'define' && !o.sub.quiet && !parts.length) return 'No dictionary on this Kindle has ' + term + '.';
    if (o.cmd && /^= /.test(o.cmd.title)) return 'That makes ' + o.cmd.title.slice(2) + '.';
    if (o.cmd) return o.cmd.says || 'Shall I? One tap on it, and it is done.';
    if (parts.length) return term + ': ' + listing(parts) + '.' + tail;
    return 'Nothing about ' + term + ' in your things.';
  }

  // a meaning that no dictionary here has: the Dictionary itself asks Wiktionary, when there is Wi-Fi
  function more(sub) {
    if (!sub || sub.kind !== 'define' || !KOS.dict || !KOS.apps.get('dict')) return [];
    return [{ group: 'Elsewhere', wrap: true, icon: 'dictionary', title: 'Look it up in the Dictionary', sub: 'Dictionary \u00B7 asks Wiktionary when there is Wi-Fi', app: 'dict', params: { word: sub.what, lang: '' } }];
  }

  KOS.petask = { parse: parse, look: look, subject: subject, answer: answer, talk: talk, told: told, untold: untold, elsewhere: elsewhere, says: says, more: more, MOST: MOST,
    // (for the self-test: how many answers are kept, and all of it forgotten)
    kept: function () { return order.length; },
    forget: function () { kept = {}; order = []; books = null; booksAt = 0; toldNone = false; } };
})(window.KOS);

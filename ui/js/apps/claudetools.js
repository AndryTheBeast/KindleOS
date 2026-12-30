/*
 * Claude's KindleOS tools: the Kindle side.
 *
 * kosbridge relays a tool call from the chat's Claude to the Claude app (it
 * arrives in /state as `calls`). Reads are answered at once from the local
 * stores; every change first shows a confirm dialog, and nothing is written
 * unless the user taps the confirm button. The answer goes back as
 * {ok, text, done}: text is for Claude, done is one line for the chat's record.
 *
 * Tools: list_tasks, add_task, complete_task, list_events, add_event,
 *        list_notes, read_note, add_note, append_to_note, make_background, calculate, plot
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  function trim(s) { return String(s === undefined || s === null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(U.parseYmd(s).getTime()) && U.ymd(U.parseYmd(s)) === s; }
  function isHm(s) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function today() { return U.ymd(KOS.time.now()); }
  function q(s) { return '“' + s + '”'; }
  // said: the same for the person, in the Kindle's own words. Local AI's chat shows it as it is:
  // its small model, told that the event was added and asked to say so, said that the Kindle
  // can't add events (28 Dec 2026).
  function fail(text, said) { return { ok: false, text: text, said: said || 'That didn’t work, and nothing was changed. Say it once more, with its name and its day.' }; }
  function ok(text, done, said) { return { ok: true, text: text, done: done || '', said: said || (done ? done + '.' : text) }; }
  // "Friday, 18 December" (+ " (today)")
  function dayWords(ymd) {
    var d = U.parseYmd(ymd), t = today();
    var w = KOS.time.dateLong(d).replace(/(\d) (?=\D)/, '$1\u00A0'); // ("31 December" never over two lines)
    if (ymd === t) return w + ' (today)';
    if (ymd === U.ymd(new Date(KOS.time.now().getTime() + 86400000))) return w + ' (tomorrow)';
    return w;
  }
  function hm(s) {
    var p = s.split(':');
    return KOS.time.clock(new Date(2000, 0, 1, +p[0], +p[1]));
  }
  // "Friday, 18 December, 08:30 – 19:30, at the office": an event's day, its hours and its place
  function whenWords(e) { return dayWords(e.date) + ', ' + hoursOf(e).toLowerCase(); }
  function hoursOf(e) { return e.allDay || !e.time ? 'All day' : hm(e.time) + (e.end ? ' – ' + hm(e.end) : ''); }
  function whereWords(e) { return e.location ? ', at ' + e.location.replace(/^at /i, '') : ''; }
  var PRIO = ['Normal', 'High', 'Urgent'];

  // ------------------------------------------------------------ tasks

  function tasks() { return KOS.kv('todo').peek('items', []) || []; }
  function lists() { return KOS.kv('todo').peek('lists', ['Personal', 'Work']) || ['Personal', 'Work']; }
  function taskById(id) {
    var l = tasks();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  // The open task somebody means by a few of its words (an assistant that
  // can't keep ids: the computer's small model). One, or it is said why not.
  function taskLike(words) {
    var w = words.toLowerCase().replace(/[^a-z0-9\u00C0-\u024F ]+/g, ' ').split(' ').filter(function (x) { return x.length > 1 && !/^(the|my|to|an|of|os|as|de|do|da|meu|minha)$/.test(x); });
    var hit = [], open = tasks().filter(function (t) { return !t.done; });
    U.each(open, function (t) {
      var s = ' ' + String(t.text || '').toLowerCase() + ' ', all = w.length > 0;
      U.each(w, function (x) { if (s.indexOf(x) < 0) all = false; });
      if (all) hit.push(t);
    });
    if (hit.length === 1) return hit[0];
    if (!hit.length) return fail('There is no open task like ' + q(words) + '.', 'There is no open task like ' + q(words) + ' in your To-Do.');
    var some = 'Several open tasks are like ' + q(words) + ': ' + hit.slice(0, 5).map(function (t) { return q(t.text); }).join(', ') + '.';
    return fail(some + ' Ask which one.', some + ' Say it once more with the words of the one you mean.');
  }

  function listTasks(a) {
    var all = !!a.show_done, l = tasks().filter(function (t) { return all || !t.done; });
    l.sort(function (x, y) { return (x.done ? 1 : 0) - (y.done ? 1 : 0) || ((x.due || '9999') < (y.due || '9999') ? -1 : (x.due || '9999') > (y.due || '9999') ? 1 : 0); });
    var out = ['Today is ' + today() + '. Lists: ' + lists().join(', ') + '.'];
    if (!l.length) out.push(all ? 'There are no tasks.' : 'There are no open tasks.');
    U.each(l, function (t) {
      var bits = [];
      if (t.due) bits.push('due ' + t.due + (t.due < today() && !t.done ? ', overdue' : ''));
      bits.push('list ' + (t.list || 'Personal'));
      if (t.priority) bits.push('priority ' + PRIO[t.priority].toLowerCase());
      if (t.repeat && !t.done) bits.push('repeats ' + KOS.todoUtil.repeatName(t.repeat).toLowerCase());
      if (t.done && t.doneAt) bits.push('done ' + t.doneAt);
      bits.push('id ' + t.id);
      out.push('- [' + (t.done ? 'x' : ' ') + '] ' + t.text + ' (' + bits.join(', ') + ')' + (t.notes ? '\n  Notes: ' + t.notes.replace(/\n/g, ' ') : ''));
    });
    return ok(out.join('\n'), '');
  }

  function checkTask(a) {
    var t = {
      text: trim(a.text), due: trim(a.due), list: trim(a.list) || 'Personal',
      priority: a.priority === undefined ? 0 : a.priority, notes: trim(a.notes)
    };
    if (!t.text) return fail('The task needs text.');
    if (t.text.length > 300) return fail('The task text is too long (300 characters at most); put details in notes.');
    if (t.due && !isYmd(t.due)) return fail('due must be a date written YYYY-MM-DD.');
    if (t.list.length > 40) return fail('That list name is too long.');
    if (t.priority !== 0 && t.priority !== 1 && t.priority !== 2) return fail('priority must be 0, 1 or 2.');
    if (t.notes.length > 4000) return fail('The notes are too long (4000 characters at most).');
    t.repeat = trim(a.repeat);
    var rn = /^after:(\d+)$/.exec(t.repeat);
    if (t.repeat && !/^(daily|weekdays|weekly|biweekly|monthly|yearly)$/.test(t.repeat) && !(rn && +rn[1] >= 1 && +rn[1] <= 365)) {
      return fail('repeat must be daily, weekdays, weekly, biweekly, monthly, yearly or after:N with N from 1 to 365.');
    }
    if (t.repeat && !t.due) t.due = today(); // a repeating task counts from a date
    return t;
  }

  // ------------------------------------------------------------ events

  function listEvents(a) {
    var from = trim(a.from) || today(), days = a.days === undefined ? 7 : a.days;
    if (!isYmd(from)) return fail('from must be a date written YYYY-MM-DD.');
    if (typeof days !== 'number' || days < 1 || days > 60 || days !== Math.floor(days)) return fail('days must be a whole number from 1 to 60.');
    var CU = KOS.calendarUtil, evs = CU.all(), out = [], d0 = U.parseYmd(from), n = 0;
    for (var i = 0; i < days; i++) {
      var d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i), list = CU.eventsOn(evs, d);
      if (!list.length) continue;
      out.push(KOS.time.DAYS[d.getDay()] + ' ' + U.ymd(d) + ':');
      U.each(list, function (ev) {
        var bits = [];
        if (ev.location) bits.push('at ' + ev.location);
        if (ev.repeat && ev.repeat !== 'none') bits.push('repeats ' + ev.repeat);
        var feed = CU.feedName(ev);
        bits.push(feed ? 'from the subscribed calendar ' + q(feed) + ', read-only' : 'id ' + ev.id);
        out.push('- ' + (ev.allDay || !ev.time ? 'all day' : ev.time + (ev.end ? '-' + ev.end : '')) + ' ' + ev.title + ' (' + bits.join(', ') + ')');
        n++;
      });
    }
    var last = U.ymd(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + days - 1));
    if (!n) return ok('No events from ' + from + ' to ' + last + '.', '');
    return ok('Events from ' + from + ' to ' + last + ' (times are the Kindle\'s local time):\n' + out.join('\n'), '');
  }

  function checkEvent(a) {
    var e = {
      title: trim(a.title), date: trim(a.date), time: trim(a.time), end: trim(a.end),
      repeat: trim(a.repeat) || 'none', location: trim(a.location), notes: trim(a.notes)
    };
    if (!e.title) return fail('The event needs a title.');
    if (e.title.length > 200) return fail('The title is too long (200 characters at most).');
    if (!isYmd(e.date)) return fail('date must be a date written YYYY-MM-DD.');
    if (e.time && !isHm(e.time)) return fail('time must be HH:MM, 24-hour.');
    if (e.end && !isHm(e.end)) return fail('end must be HH:MM, 24-hour.');
    if (e.end && !e.time) return fail('An end time needs a start time.');
    if (e.time && !e.end) {
      var p = e.time.split(':'), hh = +p[0] + 1;
      e.end = hh > 23 ? '23:59' : U.pad(hh) + ':' + p[1];
    }
    if (e.time && e.end <= e.time) return fail('end must be after time (events can\'t cross midnight).');
    if (['none', 'daily', 'weekly', 'monthly', 'yearly'].indexOf(e.repeat) < 0) return fail('repeat must be none, daily, weekly, monthly or yearly.');
    if (e.location.length > 200 || e.notes.length > 4000) return fail('The location or notes are too long.');
    e.allDay = !e.time;
    return e;
  }

  function eventById(id) {
    var l = KOS.kv('calendar').peek('events', []) || [], i;
    for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  // ------------------------------------------------------------ notes

  function notes() { return KOS.kv('notes').peek('items', []) || []; }
  function noteById(id) {
    var l = notes();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function noteTitle(n) { return KOS.noteLinks ? KOS.noteLinks.displayTitle(n) : (n.title || 'Untitled'); }
  function noteLine(n) {
    var l = (n.body || '').split('\n'), first = '';
    for (var i = 0; i < l.length && !first; i++) first = trim(l[i]);
    return first.length > 100 ? first.slice(0, 99) + '…' : first;
  }

  function listNotes(a) {
    var qy = trim(a.query).toLowerCase(), l = notes().filter(function (n) {
      return !qy || ((n.title || '') + '\n' + (n.body || '')).toLowerCase().indexOf(qy) >= 0;
    });
    l.sort(function (x, y) { return (y.updated || 0) - (x.updated || 0); });
    var more = l.length - 50, out = [];
    if (!l.length) return ok(qy ? 'No notes contain ' + q(a.query) + '.' : 'There are no notes.', '');
    U.each(l.slice(0, 50), function (n) {
      out.push('- ' + noteTitle(n) + ' (id ' + n.id + ', edited ' + U.ymd(KOS.time.of(n.updated || n.created || 0)) + (n.pinned ? ', pinned' : '') + ')' +
        (noteLine(n) ? ': ' + noteLine(n) : ''));
    });
    if (more > 0) out.push('(' + more + ' more; narrow it down with query)');
    return ok(out.join('\n'), '');
  }

  function readNote(a) {
    var n = null, id = trim(a.id), t = trim(a.title);
    if (id) n = noteById(id);
    else if (t && KOS.noteLinks) n = KOS.noteLinks.byTitle(notes(), t);
    if (!id && !t) return fail('Give the note\'s id or title.');
    if (!n) return fail('There is no note ' + (id ? 'with the id ' + id : 'called ' + q(t)) + '. list_notes shows them all.');
    var links = KOS.noteLinks ? KOS.noteLinks.backlinks(notes(), n) : [];
    var out = '# ' + noteTitle(n) + '\n(id ' + n.id + ', edited ' + U.ymd(KOS.time.of(n.updated || 0)) + ')\n\n' + (n.body || '(empty)');
    if (links.length) out += '\n\nLinked from: ' + links.map(function (b) { return noteTitle(b.note); }).join(', ');
    return ok(out, '');
  }

  function checkNote(a) {
    var n = { title: trim(a.title), body: String(a.body === undefined ? '' : a.body) };
    if (!n.title) return fail('The note needs a title.');
    if (n.title.length > 120) return fail('The title is too long (120 characters at most).');
    if (n.body.length > 20000) return fail('The text is too long (20000 characters at most).');
    var same = KOS.noteLinks ? KOS.noteLinks.byTitle(notes(), n.title) : null;
    if (same) return fail('A note called ' + q(noteTitle(same)) + ' already exists (id ' + same.id + '). Use append_to_note to add to it, or pick another title.',
      'There is a note called ' + q(noteTitle(same)) + ' already, so I didn’t write another one.');
    return n;
  }

  // ------------------------------------------------------------ fresh data

  // The local cache (peek) can be behind the kernel; every call re-reads what
  // it uses from the kernel first (the cache is the fallback when that fails).
  var STORES = { todo: ['items', 'lists'], calendar: ['events', 'feedEvents', 'feeds'], notes: ['items'] };
  var APP_OF = { list_tasks: 'todo', add_task: 'todo', complete_task: 'todo', list_events: 'calendar', add_event: 'calendar', change_event: 'calendar',
    list_notes: 'notes', read_note: 'notes', add_note: 'notes', append_to_note: 'notes' };
  function refresh(tool, cb) {
    var app = APP_OF[tool], keys = STORES[app] || [], left = keys.length;
    if (!left) return cb();
    U.each(keys, function (k) { KOS.kv(app).get(k, function () { if (--left === 0) cb(); }, null); });
  }

  // ------------------------------------------------------------ the tools

  /*
   * Each change tool has check(args) → value or {ok:false} (answered without asking),
   * ask(value) → {title, intro, rows: [[label, value]], preview, button},
   * and apply(value) → answer. apply re-reads the store right before writing.
   */
  var T = {
    list_tasks: { read: listTasks },
    list_events: { read: listEvents },
    list_notes: { read: listNotes },
    read_note: { read: readNote },

    add_task: {
      check: checkTask,
      ask: function (t) {
        var rows = [['Task', t.text], ['Due', t.due ? dayWords(t.due) : 'No date'],
          ['List', t.list + (lists().indexOf(t.list) < 0 ? ' (a new list)' : '')]];
        if (t.priority) rows.push(['Priority', PRIO[t.priority]]);
        if (t.repeat) rows.push(['Repeats', KOS.todoUtil.repeatName(t.repeat)]);
        return { title: 'Add a task?', intro: 'Claude wants to add this to your To-Do.', rows: rows, preview: t.notes, button: 'Add task' };
      },
      apply: function (t) {
        var db = KOS.kv('todo'), items = tasks().slice(0), ls = lists().slice(0);
        var it = { id: U.uid(), text: t.text, done: false, due: t.due, priority: t.priority, list: t.list, notes: t.notes, created: Date.now() };
        if (t.repeat) {
          it.repeat = t.repeat;
          if (/^(monthly|yearly)$/.test(t.repeat)) it.rday = U.parseYmd(t.due).getDate();
        }
        items.push(it);
        if (ls.indexOf(t.list) < 0) { ls.push(t.list); db.put('lists', ls); }
        db.put('items', items);
        return ok('Added the task ' + q(t.text) + ' (id ' + it.id + ').', 'Added the task ' + q(t.text),
          'I added ' + q(t.text) + ' to your To-Do' + (t.due ? ', for ' + dayWords(t.due) : '') + '.');
      }
    },

    complete_task: {
      check: function (a) {
        if (!trim(a.id) && trim(a.text)) return taskLike(trim(a.text));
        var t = taskById(trim(a.id));
        if (!t) return fail('There is no task with the id ' + trim(a.id) + '. list_tasks shows the ids.');
        if (t.done) return fail('That task is already done.');
        return t;
      },
      ask: function (t) {
        var rows = [['Task', t.text]];
        if (t.due) rows.push(['Due', dayWords(t.due)]);
        rows.push(['List', t.list || 'Personal']);
        return { title: 'Tick off a task?', intro: 'Claude wants to mark this as done.', rows: rows, button: 'Mark done' };
      },
      apply: function (t) {
        var r = KOS.todoUtil.tick(tasks(), t.id, true, today());
        if (!r) return fail('The task was deleted in the meantime.', 'That task was deleted in the meantime.');
        KOS.kv('todo').put('items', r.items);
        var hit = r.task;
        if (r.next) return ok('Marked ' + q(hit.text) + ' as done. It repeats (' + KOS.todoUtil.repeatName(hit.repeat).toLowerCase() + '): the next one is due ' + r.next.due + ', id ' + r.next.id + '.', 'Ticked off ' + q(hit.text),
          'I ticked off ' + q(hit.text) + '. The next one is due on ' + dayWords(r.next.due) + '.');
        return ok('Marked ' + q(hit.text) + ' as done.', 'Ticked off ' + q(hit.text), 'I ticked off ' + q(hit.text) + ' in your To-Do.');
      }
    },

    add_event: {
      check: checkEvent,
      ask: function (e) {
        var rows = [['Event', e.title], ['Day', dayWords(e.date)], ['Time', hoursOf(e)]];
        if (e.repeat !== 'none') rows.push(['Repeats', e.repeat.charAt(0).toUpperCase() + e.repeat.slice(1)]);
        if (e.location) rows.push(['Where', e.location]);
        return { title: 'Add an event?', intro: 'Claude wants to add this to your Calendar.', rows: rows, preview: e.notes, button: 'Add event' };
      },
      apply: function (e) {
        var db = KOS.kv('calendar'), evs = (db.peek('events', []) || []).slice(0);
        var ev = { id: U.uid(), title: e.title, date: e.date, time: e.time, end: e.end, allDay: e.allDay,
          repeat: e.repeat, location: e.location, notes: e.notes };
        evs.push(ev);
        db.put('events', evs);
        var r = ok('Added ' + q(e.title) + ' on ' + e.date + (e.allDay ? ' (all day)' : ' at ' + e.time) + ' (id ' + ev.id + ').', 'Added the event ' + q(e.title),
          'I added ' + q(e.title) + ' to your Calendar: ' + whenWords(e) + whereWords(e) + '.');
        r.id = ev.id; // (which one: a correction right after it is meant for this event)
        return r;
      }
    },

    // The event that a chat with Local AI added last, put right ("it's from 9 to 17"): what is
    // given is changed, the rest stays. The Kindle's own: no assistant is offered it
    // (kernel/aidoor_fix.go), so it is told only for the person (said).
    change_event: {
      check: function (a) {
        var was = eventById(trim(a.id)), gone = 'That event isn’t in your Calendar any more.', e;
        if (!was) return fail(gone, gone);
        e = checkEvent({
          title: a.title || was.title, date: a.date || was.date,
          time: a.allDay ? '' : a.time || was.time, end: a.allDay ? '' : a.time ? a.end : a.end || was.end,
          repeat: was.repeat, location: a.location || was.location, notes: was.notes
        });
        if (e.ok === false) return e;
        e.id = was.id;
        e.was = was;
        return e;
      },
      ask: function (e) {
        var was = e.was;
        function row(label, a, b) { return a === b || !b ? [label, a] : [label, a, 'was ' + b]; }
        var rows = [row('Event', e.title, was.title), row('Day', dayWords(e.date), dayWords(was.date)), row('Time', hoursOf(e), hoursOf(was))];
        if (e.repeat !== 'none') rows.push(['Repeats', e.repeat.charAt(0).toUpperCase() + e.repeat.slice(1)]);
        if (e.location) rows.push(row('Where', e.location, was.location));
        return { title: 'Change this event?', intro: 'Claude wants to change this in your Calendar.', rows: rows, button: 'Change event' };
      },
      apply: function (e) {
        var evs = (KOS.kv('calendar').peek('events', []) || []).slice(0), hit = null, i;
        for (i = 0; i < evs.length; i++) if (evs[i].id === e.id) { hit = evs[i] = U.clone(evs[i]); break; }
        if (!hit) return fail('The event was deleted in the meantime.', 'That event was deleted in the meantime.');
        hit.title = e.title; hit.date = e.date; hit.time = e.time; hit.end = e.end; hit.allDay = e.allDay; hit.location = e.location;
        KOS.kv('calendar').put('events', evs);
        var r = ok('Changed ' + q(e.title) + '.', 'Changed the event ' + q(e.title), 'I changed it in your Calendar: ' + q(e.title) + ' is on ' + whenWords(e) + whereWords(e) + ' now.');
        r.id = e.id;
        return r;
      }
    },

    add_note: {
      check: checkNote,
      ask: function (n) {
        return { title: 'Add a note?', intro: 'Claude wants to add this to your Notes.', rows: [['Title', n.title]], preview: n.body || '(empty)', button: 'Add note' };
      },
      apply: function (n) {
        if (KOS.noteLinks && KOS.noteLinks.byTitle(notes(), n.title)) return fail('A note with that title was made in the meantime; nothing was added.', 'A note with that title was made in the meantime, so I added nothing.');
        var now = Date.now(), items = notes().slice(0), it = { id: U.uid(), title: n.title, body: n.body, pinned: false, tags: [], created: now, updated: now };
        items.push(it);
        KOS.kv('notes').put('items', items);
        return ok('Added the note ' + q(n.title) + ' (id ' + it.id + ').', 'Added the note ' + q(n.title), 'I wrote the note ' + q(n.title) + '. It is in your Notes.');
      }
    },

    append_to_note: {
      check: function (a) {
        var byTitle = !trim(a.id) && trim(a.title) && KOS.noteLinks;
        var n = byTitle ? KOS.noteLinks.byTitle(notes(), trim(a.title)) : noteById(trim(a.id)), text = trim(a.text);
        if (!n && byTitle) return fail('There is no note called ' + q(trim(a.title)) + '.', 'There is no note called ' + q(trim(a.title)) + ' in your Notes.');
        if (!n) return fail('There is no note with the id ' + trim(a.id) + '. list_notes shows the ids.');
        if (!text) return fail('There is no text to add.');
        if (text.length > 20000) return fail('The text is too long (20000 characters at most).');
        return { id: n.id, title: noteTitle(n), text: text };
      },
      ask: function (x) {
        return { title: 'Add to a note?', intro: 'Claude wants to add this to the end of a note.', rows: [['Note', x.title]], preview: x.text, button: 'Add to note' };
      },
      apply: function (x) {
        var items = notes().slice(0), hit = null;
        for (var i = 0; i < items.length; i++) if (items[i].id === x.id) { hit = items[i] = U.clone(items[i]); break; }
        if (!hit) return fail('The note was deleted in the meantime.', 'That note was deleted in the meantime.');
        hit.body = (hit.body || '').replace(/\s+$/, '') + ((hit.body || '').replace(/\s+$/, '') ? '\n\n' : '') + x.text;
        hit.updated = Date.now();
        KOS.kv('notes').put('items', items);
        return ok('Added the text to ' + q(x.title) + '.', 'Added to the note ' + q(x.title), 'I added that to your note ' + q(x.title) + '.');
      }
    }
  };

  // ------------------------------------------------------------ a background

  // Claude draws an SVG; the kernel draws it as a draft (kernel/svgdraw.go,
  // backgrounds.go) and the user sees the picture before it is kept.
  var SVG_HELP = ' Only shapes are drawn: rect, circle, ellipse, line, polyline, polygon and path, with fill, stroke, stroke-width, opacity and transform, in grays. No text, images, gradients, filters or <use>.';
  T.make_background = {
    check: function (a) {
      var v = { svg: trim(a.svg), name: trim(a.name).replace(/\s+/g, ' ') };
      if (!/<svg[\s>]/i.test(v.svg)) return fail('svg must be a whole SVG document, starting with <svg …>.');
      if (v.svg.length > 300000) return fail('The SVG is too long (300000 characters at most). Draw it with fewer points.');
      if (!v.name) return fail('The drawing needs a short name.');
      if (v.name.length > 60) return fail('The name is too long (60 characters at most).');
      return v;
    },
    // makes the draft: cb(null) to go on and ask, cb(answer) to answer without asking
    prepare: function (v, cb) {
      KOS.api('POST', '/api/backgrounds', { svg: v.svg, name: v.name, maker: 'claude', draft: true }, function (err, d) {
        if (err) return cb(fail('The Kindle couldn\'t draw it: ' + err.message + SVG_HELP));
        v.draft = d;
        cb(null);
      }, { timeout: 60000 });
    },
    // the preview has three answers of its own (backgrounds.js)
    askWith: function (v, cb) {
      return KOS.backgrounds.review(v.draft, { intro: 'Claude drew this for your lock screen.' }, function (a, err) {
        if (err) return cb(fail('The Kindle couldn\'t keep the drawing: ' + err.message));
        if (a === 'no') return cb(fail('The user looked at the drawing on the Kindle and didn\'t keep it. Ask what they would like different before drawing another.'));
        if (a === 'keep') return cb(ok('The user kept the drawing ' + q(v.draft.name) + ' in their Backgrounds, but did not make it the lock screen.', 'Kept the drawing ' + q(v.draft.name)));
        cb(ok('The user made the drawing ' + q(v.draft.name) + ' their lock screen.', 'Made ' + q(v.draft.name) + ' the lock screen'));
      });
    }
  };

  // "Draw me a fox", in Local AI's chat: the Kindle draws it itself (kernel/drawask.go). No model is
  // offered this one: the Kindle hears it in the words.
  T.draw_picture = {
    check: function (a) { return { prompt: trim(a.prompt) }; },
    prepare: function (v, cb) {
      KOS.backgrounds.fromWords(v.prompt, function (err, d) {
        if (err) return cb(fail(err.message, err.message.replace(/^KindleOS can’t/, 'I can’t').replace(/ It knows /, ' I know ')));
        v.draft = d;
        cb(null);
      });
    },
    askWith: function (v, cb) {
      return KOS.backgrounds.drawn(v.draft, v.prompt, function (a, err, kept) {
        if (err) return cb(fail(err.message, 'I drew it, but it couldn’t be kept: ' + err.message));
        if (a === 'no') return cb(fail('not kept', 'I drew it, and you didn’t keep it. Say “another one”, or say it in other words.'));
        var r = ok('drawn', 'Drawn', 'I drew it, and it is ' + (a === 'use' ? 'your lock screen now.' : 'in your Backgrounds.'));
        r.pic = kept && kept.id;
        cb(r);
      });
    }
  };

  // ------------------------------------------------------------ maths (the Calculator's own engine)

  T.calculate = { read: function (a) {
    var M = KOS.maths, s = trim(a.expression), v, f;
    if (!s) return fail('expression is empty.');
    try {
      var c = M.convert(s);
      if (c) return ok(c.from + ' = ' + c.text);
      if (/=/.test(s)) {
        var r = M.solve(s);
        return ok(r.title + '\nAnswer: ' + r.answer + (r.note ? '\n' + r.note : '') + '\nSteps:\n' + r.steps.map(function (x) { return '- ' + x; }).join('\n'));
      }
      if (M.vars(M.parse(s)).length) return fail('There is an x in it. Write an equation with = to solve it, or use plot to draw it.');
      v = M.value(s, { angle: a.degrees ? 'deg' : 'rad' });
      f = M.fraction(s);
      return ok(s + ' = ' + M.fmt(v) + (f && f[1] > 1 ? ' (exactly ' + M.fractionText(f) + ')' : '') + (M.hasTrig(M.parse(s)) ? (a.degrees ? ' (angles in degrees)' : ' (angles in radians)') : ''));
    } catch (e) { return fail('The Calculator can\'t read that: ' + e.message + '. It knows + - * / ^ % ! ( ) | |, pi, e, sqrt, cbrt, ln, log, log2, exp, abs, sin, cos, tan and their inverses and hyperbolics, mod, nCr and nPr.'); }
  } };
  T.plot = { read: function (a) {
    var fns = a.functions, x = null;
    if (!(fns instanceof Array) || !fns.length || fns.length > 4) return fail('functions must be a list of 1 to 4 functions of x.');
    if (a.from !== undefined || a.to !== undefined) {
      if (typeof a.from !== 'number' || typeof a.to !== 'number' || !(a.to > a.from)) return fail('from and to must both be numbers, from smaller than to.');
      x = [a.from, a.to];
    }
    try {
      var text = fns.map(function (s) { return KOS.maths.drawable(trim(s)); }).join('\n') + (x ? '\nx: ' + x[0] + ' to ' + x[1] : '');
      var spec = KOS.graph.read(text), pts = KOS.graph.points(spec.fns, spec.win);
      return ok('The Kindle can draw this. Put this block in your reply, exactly, and the user sees the graph there:\n```graph\n' + text + '\n```\nIt shows x from ' + KOS.maths.fmt(spec.win.x0, 4) + ' to ' + KOS.maths.fmt(spec.win.x1, 4) + '. Points on it:\n' +
        (pts.length ? pts.slice(0, 40).map(function (p) { return '- ' + p.name + ' ' + p.text + ' on y = ' + spec.fns[p.of] + (p.and !== undefined ? ' and y = ' + spec.fns[p.and] : ''); }).join('\n') : 'none'));
    } catch (e) { return fail('That can\'t be drawn: ' + e.message + '.'); }
  } };

  // ------------------------------------------------------------ the confirm dialog

  // Its styles come with it: whoever asks (Claude, the computer's own AI) may
  // be the first to show it. They lay in Claude's app, and in the computer's
  // chat the dialog read "TaskBuy milk" until Claude had been opened once
  // (27 Dec 2026).
  var styled = false;
  function style() {
    if (styled) return;
    styled = true;
    var st = document.createElement('style');
    st.appendChild(document.createTextNode(
      '.cl-ask .cl-intro{margin-bottom:0.9rem}' +
      '.cl-kv{width:100%;border-collapse:collapse;margin-bottom:0.9rem}' +
      '.cl-kv th{width:5rem;text-align:left;vertical-align:baseline;font-size:0.8rem;text-transform:uppercase;letter-spacing:0.05em;padding:0.3rem 0.6rem 0.3rem 0;border-bottom:1px dotted #777}' +
      '.cl-kv td{vertical-align:baseline;padding:0.3rem 0;font-weight:bold;border-bottom:1px dotted #777;word-wrap:break-word}' +
      '.cl-kv .was{font-weight:normal}' + // (what it was before the change, on a line of its own)
      '.cl-prev{border:2px solid #000;border-radius:0.4rem;padding:0.5rem 0.7rem;font-size:0.85rem;margin-bottom:0.9rem}' +
      '.cl-prev>div{line-height:1.4;white-space:pre-wrap;word-wrap:break-word}' +
      'body.t-ink .cl-prev{border-color:#fff}'));
    document.getElementsByTagName('head')[0].appendChild(st);
  }

  // Shows the dialog; cb(true|false) once. Returns close() for a call that was withdrawn.
  function confirmDialog(spec, cb) {
    style();
    var box = h('div', { cls: 'dialog cl-ask' }, [h('h2', { text: ui.lastTwo(spec.title) }), h('p', { cls: 'cl-intro', text: spec.intro })]);
    var tb = h('table', { cls: 'cl-kv' });
    U.each(spec.rows, function (r) {
      tb.appendChild(h('tr', {}, [h('th', { text: r[0] }), r[2] ? h('td', {}, [h('div', { text: r[1] }), h('div', { cls: 'was', text: r[2] })]) : h('td', { text: r[1] })]));
    });
    box.appendChild(tb);
    // whole: what is agreed to can be read to its end (five lines of it were
    // shown, with no sign that there was more). A long one moves in the dialog.
    if (spec.preview) box.appendChild(h('div', { cls: 'cl-prev' }, h('div', { text: spec.preview })));
    var answered = false;
    // Back puts the question away: that is a no, and the asker is told (it
    // was left waiting for an answer that never came)
    var close = ui.overlay(box, { dismissable: false, onclose: function () { if (!answered) { answered = true; cb(false); } } });
    function done(yes) {
      if (answered) return;
      answered = true;
      close();
      cb(yes);
    }
    var no = h('button', { cls: 'btn', text: 'Don’t' }), yes = h('button', { cls: 'btn primary', text: spec.button });
    ui.tap(no, function () { done(false); });
    ui.tap(yes, function () { done(true); });
    box.appendChild(h('div', { cls: 'btn-row' }, [no, yes]));
    ui.fitButtons(box.lastChild);
    ui.fitDialog(box);
    return function () { if (!answered) { answered = true; close(); } };
  }

  KOS.claudeTools = {
    names: function () { var o = []; for (var k in T) if (T.hasOwnProperty(k)) o.push(k); return o; },
    /** A tool's answer without the ids in it, for an assistant that has no use for them. */
    plain: function (text) {
      return String(text || '').replace(/ \(id [^,)\s]+\)/g, '').replace(/\(id [^,)\s]+, /g, '(').replace(/, id [^,)\s]+/g, '');
    },
    /** The same for a person: what Local AI says of the tasks, the calendar or the notes where this
     *  Kindle answers by itself. */
    told: function (text) {
      return KOS.claudeTools.plain(text).replace(/^Today is [^\n]*\n/, '').replace(/ \(times are the Kindle's local time\)/, '').replace(/^(\s*)- \[x\] /gm, '$1✓ ').replace(/^(\s*)- (?:\[ \] )?/gm, '$1• ')
        .replace(/ \(list Personal\)/g, '').replace(/, list Personal\b/g, '').replace(/\blist (?=[^,()]+[,)])/g, 'in ')
        .replace(/\b\d{4}-\d\d-\d\d\b/g, function (d) { return KOS.time.dateShort(U.parseYmd(d)); }).replace(/ \(\)/g, '');
    },
    isChange: function (tool) { return !!(T[tool] && !T[tool].read); },
    /** The event with this id as it stands now, or null: cb(event). */
    event: function (id, cb) { refresh('add_event', function () { cb(eventById(id)); }); },
    // A read, answered without asking: cb(answer).
    read: function (tool, args, cb) {
      var t = T[tool];
      if (!t || !t.read) return cb(fail('KindleOS has no tool called ' + tool + '.'));
      refresh(tool, function () {
        try { cb(t.read(args || {})); } catch (e) { cb(fail('The Kindle hit an error: ' + e.message)); }
      });
    },
    /*
     * A change: checks the arguments, asks the user, applies it. cb(answer) is
     * called once. onAsk(close) gets the dialog's close() when the dialog opens
     * (to withdraw it); a call refused by its check never opens one. who: the
     * asker as the dialog names it, when it isn't Claude ("Local AI").
     */
    change: function (tool, args, cb, onAsk, who) {
      var t = T[tool];
      if (!t || t.read) return cb(fail('KindleOS has no change tool called ' + tool + '.'));
      refresh(tool, function () {
        var v;
        try { v = t.check(args || {}); } catch (e) { v = fail('The Kindle hit an error: ' + e.message); }
        if (v && v.ok === false) return cb(v);
        // a tool with a picture to show first makes it, then asks in its own dialog
        if (t.askWith) {
          return t.prepare(v, function (refused) {
            if (refused) return cb(refused);
            onAsk(t.askWith(v, cb));
          });
        }
        var spec = t.ask(v);
        if (who) spec.intro = spec.intro.replace(/^Claude\b/, who);
        onAsk(confirmDialog(spec, function (yes) {
          if (!yes) return cb(fail('The user declined on the Kindle, so nothing was changed. Don\'t ask again unless they bring it up.', 'All right, nothing was changed.'));
          // the dialog may have been open for minutes: write on top of the kernel's current data
          refresh(tool, function () {
            var r;
            try { r = t.apply(v); } catch (e) { r = fail('The Kindle hit an error: ' + e.message); }
            // (Local AI's chat says it itself, right there: a toast over that sentence said it twice)
            if (r.ok && !who) ui.toast(r.done);
            cb(r);
          });
        }));
      });
    }
  };
})(window.KOS);

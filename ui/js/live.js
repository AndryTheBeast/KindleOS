/*
 * What is going on, in the top bar (KOS.live).
 *
 * A timer, the stopwatch or a Focus round goes on while its app is closed; an alarm or an event
 * comes near; something is being downloaded. One small button in the bar says so ("12 min"), on
 * Home between the time and the categories and in every app before the page's own buttons. A tap
 * opens what it belongs to. When there is more than one, the most urgent is shown with "+1", and a
 * tap lists them all with their Pause and Stop (as holding it does with one). The app something
 * belongs to doesn't show it: it is on its page already. Where the bar has no room beside the
 * title, a mark stands in the bottom bar's corner instead (a low battery stands there anyway).
 *
 * The Companion has a pill of its own there, after that one (KOS.pet.pal, petaround.js): its face and
 * the fewest words for what it wants or has to say ("Hungry", "A question", "News"), else its name. A
 * tap is a talk with it, or its room when it wants something done. It is never counted in "+1", so a
 * timer's button still opens the timer. Where there is less room it is its face alone, then nothing,
 * as on a page that has a button of the Companion's own in the bar (a book: "reads along").
 *
 * What it costs on E-Ink: whole minutes, looked at in the same moment as the clock's own minute,
 * and drawn only when the words are others. A timer's last minute goes in steps of ten seconds.
 * The stopwatch shows minutes, never running seconds. Nothing is asked of the kernel for it.
 *
 * KOS.live.add({id, name, app, also, icon, off, kids, get: fn(now)}): a kind of thing, in Settings ›
 *   Home screen › Top bar by its name (off: until it is turned on there; also: another app whose page
 *   says it already; kids: a child sees it too, whatever apps are picked). get gives null, or
 *   {text: a few signs, title, sub, left: ms until it matters, open: fn,
 *    acts: [{label, run}], next: ms until its words change, when that is sooner than a minute}
 * KOS.live.soon(): something began or ended. KOS.live.list(): all of it now, the most urgent first.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, MIN = 60000;
  var kinds = [], bar = null, el = null, shown = '', palWas = '', marked = '', timer = null, asked = null;
  var L = KOS.live = {};

  // "50 s" in the last minute, "12 min", "2 h 5 min"
  function left(ms) {
    if (ms <= MIN) return Math.max(10, Math.ceil(ms / 10000) * 10) + ' s';
    var m = Math.ceil(ms / MIN), hh = Math.floor(m / 60);
    return hh ? hh + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min';
  }
  function at(ms) { return KOS.time.clock(KOS.time.of(ms)); }
  function to(app, params) { return function () { KOS.shell.launch(app, params); }; }

  L.add = function (k) { kinds.push(k); };
  L.kinds = function () { return kinds; };
  L.on = function (k) { return !!KOS.settings.get('live.' + k.id, !k.off); };
  L.list = function (all) {
    var now = Date.now(), out = [], here = KOS.shell.current;
    U.each(kinds, function (k) {
      if (k.pal || !L.on(k) || !k.kids && !KOS.kids.allows(k.app) || !all && k.id !== 'ai' && (here === k.app || here === k.also)) return; // (an answer has the app that writes it)
      var x = null;
      try { x = k.get(now, all); } catch (e) { if (window.console) console.log(e); }
      if (!x) return;
      x.id = k.id;
      x.icon = x.icon || k.icon;
      out.push(x);
    });
    return out.sort(function (a, b) { return a.left - b.left; });
  };

  // ------------------------------------------------------------ on the page

  function sheet() {
    ui.sheet('Going on', function (box, close) {
      var list = h('div', { cls: 'list boxed lv-list' });
      function draw() {
        var l = L.list(true);
        ui.clear(list);
        if (!l.length) return close();
        U.each(l, function (x) {
          var row = ui.row({ icon: x.icon, title: x.title, sub: x.sub, chevron: true, onclick: function () { close(); x.open(); } });
          list.appendChild(row);
          if (!x.acts) return;
          row.className += ' lv-on'; // (one thing with its buttons: the line comes after them)
          list.appendChild(h('div', { cls: 'row lv-acts' }, h('div', { cls: 'btn-row' }, x.acts.map(function (a) {
            return h('button', { cls: 'btn small', text: a.label, 'aria-label': a.label + ': ' + x.title, 'data-kind': a.label + ' ' + x.id, onclick: function () { a.run(); look(); draw(); } });
          }))));
        });
      }
      draw();
      box.appendChild(list);
      if (!KOS.kids.on()) box.appendChild(h('button', { cls: 'btn block', html: KOS.icon('settings') + 'What is shown here', onclick: function () { close(); KOS.shell.launch('settings', { section: 'live', only: true }, { stack: true }); } }));
    });
  }
  L.sheet = sheet;

  // The button for what is going on now, or null: on a page's bar, and in Quick settings.
  function button(l, before) {
    if (!l.length) return null;
    var x = l[0], more = l.length - 1;
    var b = h('button', { cls: 'btn small lv', html: KOS.icon(x.icon) + ui.times(x.text) + (more ? '<b>+' + more + '</b>' : ''),
      'aria-label': x.title + ', ' + x.text + (more ? ', and ' + more + ' more' : ''), 'data-kind': 'going on',
      onclick: function () { if (before) before(); if (more) sheet(); else x.open(); } });
    ui.hold(b, function () { if (before) before(); sheet(); });
    return b;
  }
  L.button = function (before) { return button(L.list(), before); };

  // The Companion's own: its face and a word. Not in its own room, and not where it isn't to be seen.
  function pal() {
    var k = null;
    U.each(kinds, function (x) { if (x.pal) k = x; });
    if (!k || !KOS.pet || !L.on(k) || !KOS.kids.allows('pet') || KOS.shell.current === 'pet') return null;
    if (bar && bar.shows && bar.shows('pet')) return null; // (a book's bar has its button already: the same face twice)
    return KOS.pet.pal();
  }
  function palButton(p) {
    var says = p.word === p.name ? 'Talk to ' + p.name : p.name + ': ' + p.word;
    return h('button', { cls: 'btn small lv-pal', html: (p.asleep ? KOS.face.asleep() : KOS.icon('pet')) + '<span class="lv-w">' + U.esc(p.word) + '</span>', 'aria-label': says, 'data-kind': 'the Companion', onclick: function () {
      // (hungry, or in need of a wash: that is done in its room)
      if (p.wish) KOS.shell.launch('pet', null, { stack: true }); else KOS.pettalk.go();
    } });
  }
  // Both, in one piece: with less room the pet gives up its word, then its place (ui.fitPill).
  function both(l, p) {
    var b = button(l);
    if (!p) return b;
    var pb = palButton(p), box = h('span', { cls: 'lv-two' }, b ? [b, pb] : [pb]);
    box.kosFull = function () { U.removeClass(pb, 'face'); if (pb.parentNode !== box) box.appendChild(pb); };
    box.kosLess = function () {
      if (!U.hasClass(pb, 'face')) { U.addClass(pb, 'face'); return true; }
      if (b && pb.parentNode === box) { box.removeChild(pb); return true; }
      return false;
    };
    return box;
  }

  // Looks again; draws only what is other than before.
  function look() {
    clearTimeout(timer);
    timer = null;
    clearTimeout(asked);
    asked = null;
    var l = L.list(), next = 0, says = l.map(function (x) { return x.id + x.text; }).join('|'), p = pal(), pals = p ? [p.kind, p.name, p.word, p.asleep].join('|') : '';
    U.each(l, function (x) { if (x.next && (!next || x.next < next)) next = x.next; });
    if (next) timer = setTimeout(function () { KOS.drawn(look); }, next + 30);
    if (says !== shown || pals !== palWas || bar && (l.length || p) && !el) {
      shown = says;
      palWas = pals;
      el = both(l, p);
      if (bar) bar.setLive(el, mark);
    }
    mark();
  }
  // no room in the bar, or no bar: a mark in the corner of the bottom bar. (Not for a low battery:
  // a second empty battery beside the real one with its figure says nothing.)
  function mark() {
    var m = '';
    if (el && !(bar && el.parentNode)) U.each(shown.split('|'), function (s) { s = s.replace(/[^a-z].*$/, ''); if (!m && s !== 'battery') m = s; });
    if (m === marked) return;
    marked = m;
    var icon = '';
    U.each(kinds, function (k) { if (k.id === m) icon = k.icon; });
    KOS.shell.liveMark(icon);
  }
  L.soon = function () { if (!asked) asked = setTimeout(function () { asked = null; KOS.drawn(look); }, 0); };
  // Another page is on the screen (shell.js): on = {setLive(el, told)}, or null for one without a bar.
  L.at = function (on) {
    if (bar && bar !== on && bar.setLive) bar.setLive(null);
    bar = on && on.setLive ? on : null;
    el = null;
    shown = palWas = '';
    look();
  };
  L.start = function () {
    KOS.time.everyMinute(look);
    KOS.settings.onChange(function (p) { if ('live' in p || 'kids' in p || 'clock24h' in p) L.soon(); });
    U.each(['kv', 'kvChanged'], function (e) { KOS.events.on(e, L.soon); });
  };

  // ------------------------------------------------------------ the kinds

  var clock = KOS.kv('clock'), focus = KOS.kv('focus');

  // a timer's Pause and Stop: whose it is (a step of a recipe) stays with it
  function timerActs(t) {
    return [
      { label: 'Pause', run: function () { clock.put('timer', { state: 'pause', total: t.total, end: 0, remain: Math.max(0, t.end - Date.now()), cook: t.cook }); } },
      { label: 'Stop', run: function () { clock.put('timer', { state: 'idle', total: 0, end: 0, remain: 0 }); } }
    ];
  }
  function steps(ms) { return ms <= MIN ? (ms - 1) % 10000 + 1 : ms - MIN < MIN ? ms - MIN : 0; }

  // A timer begun in a step of a recipe: which dish, which step, and the way back to it. It is the
  // Clock's timer, so it is said once: by this kind, or as a timer where this one may not say it.
  var cooking = { id: 'cook', name: 'A cooking step’s timer', app: 'cook', also: 'clock', icon: 'cook', get: function (now) {
    var t = clock.peek('timer', null), c = t && t.cook, ms = c && t.state === 'run' ? t.end - now : 0;
    if (!(ms > 0) || KOS.appLock.locked('cook')) return null;
    return { text: left(ms), title: c.title, sub: 'Step ' + (c.step + 1) + ' · ends at ' + at(t.end), left: ms,
      open: to('cook', { id: c.id, step: c.step, by: c.by, only: true }), next: steps(ms), acts: timerActs(t) };
  } };
  function ofCook(t) { return !!t.cook && L.on(cooking) && KOS.kids.allows('cook') && !KOS.appLock.locked('cook'); }

  L.add({ id: 'timer', name: 'Timer', app: 'clock', icon: 'timer', get: function (now) {
    var t = clock.peek('timer', null), ms = t && t.state === 'run' ? t.end - now : 0;
    if (!(ms > 0) || ofCook(t)) return null;
    return { text: left(ms), title: 'Timer', sub: 'Ends at ' + at(t.end), left: ms, open: to('clock', { tab: 'timer' }), next: steps(ms), acts: timerActs(t) };
  } });
  L.add(cooking);

  L.add({ id: 'stopwatch', name: 'Stopwatch', app: 'clock', icon: 'stopwatch', get: function (now) {
    var s = clock.peek('stopwatch', null);
    if (!s || !s.run) return null;
    var m = Math.floor(((s.acc || 0) + now - s.start) / MIN);
    return { text: m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min', title: 'Stopwatch', sub: 'Since ' + at(s.first || s.start), left: 9e8, open: to('clock', { tab: 'stopwatch' }),
      acts: [{ label: 'Pause', run: function () { clock.put('stopwatch', U.extend(U.extend({}, s), { run: false, acc: (s.acc || 0) + Date.now() - s.start })); } }] };
  } });

  var ROUND = { work: 'Focus', 'short': 'Short break', 'long': 'Long break' };
  L.add({ id: 'focus', name: 'Focus round', app: 'focus', icon: 'focus', get: function (now) {
    var s = focus.peek('state', null), ms = s && s.running ? s.endAt - now : 0;
    if (!(ms > 0)) return null;
    return { text: left(ms), title: ROUND[s.mode] || 'Focus', sub: 'Until ' + at(s.endAt), left: ms, open: to('focus'),
      next: steps(ms),
      acts: [{ label: 'Pause', run: function () { focus.put('state', U.extend(U.extend({}, s), { running: false, remaining: Math.max(0, s.endAt - Date.now()) })); } }] };
  } });

  // the next ring of an alarm, when it is less than an hour away
  L.add({ id: 'alarm', name: 'Alarm within the hour', app: 'clock', icon: 'alarm', get: function () {
    var now = KOS.time.now(), best = null;
    U.each(clock.peek('alarms', []) || [], function (a) {
      if (!a || !a.on || !/^\d\d?:\d\d$/.test(a.time)) return;
      var hm = a.time.split(':'), d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm[0], +hm[1]);
      if (d <= now) d.setDate(d.getDate() + 1);
      if (a.days && a.days.length && a.days.indexOf(d.getDay()) < 0) return;
      if (d - now < 60 * MIN && (!best || d < best.d)) best = { d: d, a: a };
    });
    return best && { text: KOS.time.clock(best.d), title: best.a.label || 'Alarm', sub: 'Rings at ' + KOS.time.clock(best.d), left: best.d - now, open: to('clock', { tab: 'alarm' }) };
  } });

  // an event that begins within half an hour, until it begins
  L.add({ id: 'event', name: 'Event that begins soon', app: 'calendar', icon: 'calendar', get: function () {
    if (!KOS.calendarUtil || KOS.appLock.locked('calendar')) return null;
    var now = KOS.time.now(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate()), best = null;
    U.each(KOS.calendarUtil.eventsOn(KOS.calendarUtil.all(), day), function (ev) {
      if (ev.allDay || !/^\d\d?:\d\d$/.test(ev.time || '')) return;
      var hm = ev.time.split(':'), ms = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm[0], +hm[1]) - now;
      if (ms > 0 && ms <= 30 * MIN && (!best || ms < best.ms)) best = { ms: ms, ev: ev };
    });
    return best && { text: Math.ceil(best.ms / MIN) + ' min', title: best.ev.title, sub: 'Begins at ' + KOS.time.clock(new Date(now.getTime() + best.ms)), left: best.ms, open: to('calendar') };
  } });

  // What is being fetched, by what the kernel says of it: KOReader, a Wikipedia, a small model.
  var gets = {};
  function got(id, title, open) {
    return function (d) {
      if (!d) return;
      var busy = !d.state || d.state === 'getting' || d.state === 'checking' || d.state === 'unpacking', was = gets[id], pc = d.total ? Math.floor(100 * d.done / d.total) : 0;
      if (busy) gets[id] = { title: title, open: open, pc: pc, at: Date.now() }; else delete gets[id];
      // (its figures come many times a second: looked at with the minute, and when it begins or ends)
      if (!was !== !gets[id]) L.soon();
    };
  }
  KOS.events.on('koget', got('koget', 'KOReader', to('store')));
  KOS.events.on('wikipack', got('wikipack', 'Offline Wikipedia', to('store')));
  KOS.events.on('tiny', got('tiny', 'A model for this Kindle', to('settings', { section: 'aikindle', only: true })));
  L.add({ id: 'download', name: 'Downloads', app: 'store', icon: 'download', get: function (now) {
    var l = [], k;
    for (k in gets) if (gets.hasOwnProperty(k)) { if (now - gets[k].at > 5 * MIN) delete gets[k]; else l.push(gets[k]); }
    if (!l.length) return null;
    return { text: l[0].pc + '%', title: l[0].title, sub: l.length > 1 ? 'And ' + (l.length - 1) + ' more' : 'Being downloaded', left: 8e8, open: l[0].open };
  } });

  // The battery at 15 % or less, while no cable is in (the bottom bar has the figure: this is the word
  // for it, and a tap has what is left and what uses it). After everything that has a time.
  L.add({ id: 'battery', name: 'A low battery', app: 'settings', icon: 'battery', kids: true, get: function () {
    var s = KOS.shell.status, b = s && s.battery;
    if (!(b >= 0) || b > 15 || s.charging || s.plugged) return null;
    return { text: b > 5 ? 'Low' : 'Charge it', title: b > 5 ? 'The battery is low' : 'The battery is nearly empty', sub: b + '% left', left: 7e8,
      open: function () { if (KOS.kids.allows('settings')) KOS.shell.launch('settings', { section: 'battery', only: true }, { stack: true }); else KOS.ui.toast(b + '% left: time to charge it'); } };
  } });

  // An answer that is being written while one is elsewhere (aichat.js, claude.js): it goes on, and says
  // so here; when it has come it stands here until its chat is opened. KOS.live.ai.set(id, {app, title,
  // state: 'writing', 'asks' (a change waits for a yes), 'done' or 'failed', open}), .clear(id), .of(id).
  var answers = {}, SAYS = { asks: ['Asks you', 'It asks before it changes something'], done: ['Answered', 'The answer is there'], failed: ['No answer', 'It didn’t work: open it to see why'], writing: ['Writing', 'Still writing'] };
  L.ai = {
    set: function (id, a) { a.at = Date.now(); answers[id] = a; L.soon(); },
    clear: function (id) { if (answers[id]) { delete answers[id]; L.soon(); } },
    of: function (id) { return answers[id] || null; }
  };
  L.add({ id: 'ai', name: 'An AI’s answer', app: 'computer', icon: 'chat', kids: true, get: function (now, all) {
    var l = [], id, a, order = { asks: 0, done: 1, failed: 2, writing: 3 };
    for (id in answers) {
      if (!answers.hasOwnProperty(id)) continue;
      a = answers[id];
      if (a.state !== 'writing' && now - a.at > 12 * 60 * MIN) { delete answers[id]; continue; } // (of this morning: nobody waits for it any more)
      if (KOS.kids.allows(a.app) && !KOS.appLock.locked(a.app) && (all || KOS.shell.current !== a.app)) l.push(a);
    }
    if (!l.length) return null;
    l.sort(function (x, y) { return order[x.state] - order[y.state] || y.at - x.at; });
    a = l[0];
    var app = KOS.apps.get(a.app) || {};
    return { text: SAYS[a.state][0], title: a.title || app.name, sub: (app.name || '') + ' · ' + SAYS[a.state][1] + (l.length > 1 ? ' · and ' + (l.length - 1) + ' more' : ''), left: 6e8, open: a.open };
  } });

  // (its name here, for its switch in Settings; what it says is KOS.pet.pal's)
  L.add({ id: 'companion', name: 'Your companion', app: 'pet', icon: 'pet', pal: true, get: function () { return null; } });
})(window.KOS);

/* Companion around (ui/js/petaround.js, kernel/petaround.go): the pet outside
 * its room. Home has a widget of it (how it is in a word, one tap to its
 * room), Today a section, Focus a line of what it does beside you and a word
 * of pride in the dialog that comes anyway, Habits a line of how many it did
 * with you, the Journal its question if wanted, Weather what it makes of the
 * day. Each place has its switch in Settings › Companion, and Quiet keeps it
 * to its room; the lock screen's bottom card can be the pet's.
 *
 * What these tests hold it to: it is polite. Nothing of it where it is not
 * wanted, where the Companion asks for the PIN, or before it has hatched; no
 * dialog of its own; and a glance at it is no visit (no leaves, no greeting).
 *
 * The pet's clock is the kernel's (/api/pet/clock, a sandbox and the
 * simulator only), and every test puts it back. Not checked here: the pixels
 * of its card on the lock screen (the kernel's tests draw and measure it, the
 * kernel check "lock styles" draws it in every style, and the Kindle's own
 * pictures), and the charger's real files on the Kindle (powerNow reads them
 * there; here the test clock pins the power).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion around', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy, there = P.there, sheet = P.sheet, rows = P.rows;
  var MIN = 60000;
  var SET = ['homeWidgets', 'homeWidgetIds', 'pet', 'lockscreen.widget', 'lockscreen.enabled', 'textScale', 'bigTargets', 'font', 'units'];
  var ON = { quiet: false, today: true, focus: true, habits: true, journal: false, weather: true, find: true, reader: true, foot: false };
  var PLAIN = { homeWidgets: true, homeWidgetIds: ['weather', 'pet', 'tasks'], pet: ON, textScale: 1, bigTargets: false, font: 'sans' };

  // what the OS knows of it, asked anew (the tests change the pet behind its back)
  function fresh(t) { return t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.ask(function () { done(); }); }); }
  function hungry(v, now) { well(v, now); v.food = 6; }
  function night(v, now) { well(v, now); v.seen = v.touched = now - 3 * 3600000; }
  function widget() {
    var w = document.querySelector('#view .page.home .widget[data-widget="pet"]');
    if (!w) return 'no widget';
    function tx(c) { var e = w.querySelector(c); return e ? ST.norm(e.textContent) : ''; }
    return tx('.w-label') + '|' + tx('.w-value') + '|' + tx('.w-sub');
  }
  function says(t, want, what) { return t.until(function () { var w = widget(); return w === want || 'the widget says \u201c' + w + '\u201d'; }, what, 9000); }
  function shown(el) { return !!el && el.offsetHeight > 0; }
  function one(sel) { return ST.layer().querySelector(sel); }
  function text(sel) { var e = one(sel); return e && shown(e) ? ST.norm(e.textContent) : ''; }
  function heads() { var out = []; U.each(ST.layer().querySelectorAll('.td-sec'), function (e) { out.push(ST.norm(e.textContent)); }); return out.join(','); }
  function box(el) { return el.getBoundingClientRect(); }
  // a sentence that is a row's title: all of it, on as many lines as it needs (and it does need two)
  function lines(r) {
    var e = r && r.querySelector('.r-title'), one = e && parseFloat(window.getComputedStyle(e).lineHeight);
    if (!e) return 'no such row';
    if (e.scrollWidth > e.clientWidth + 1) return '\u201c' + ST.norm(e.textContent) + '\u201d is cut: ' + e.scrollWidth + ' px in ' + e.clientWidth;
    return e.offsetHeight > 1.5 * one || 'on one line: \u201c' + ST.norm(e.textContent) + '\u201d, so nothing is proved';
  }
  function lockPet(on) {
    return function () {
      lockPet.pin = lockPet.pin === undefined ? KOS.appLock.hasPin : lockPet.pin;
      lockPet.apps = lockPet.apps || KOS.settings.get('appLock.apps', []) || [];
      KOS.appLock.hasPin = on ? true : lockPet.pin;
      KOS.settings.apply({ appLock: { apps: on ? ['pet'] : lockPet.apps } });
    };
  }
  function habit(id, name, done) { var log = {}; if (done) log[D.ymd(0)] = true; return { id: id, name: name, icon: 'habit', target: 7, log: log, created: Date.now() - 86400000 }; }
  function tickRow(t, name) {
    return K.pick(t, 'the circle of ' + name, function () {
      var r = ST.layer().querySelectorAll('.hb-row'), i;
      for (i = 0; i < r.length; i++) if (ST.norm(r[i].querySelector('.hb-name').textContent) === name) return r[i].querySelector('.check');
      return null;
    });
  }
  function end(t) {
    t.home()['do']('the Companion as it was', lockPet(false));
    K.unfake(t);
    K.restore(t);
    tidy(t);
    return fresh(t);
  }

  T('A glance at it: nobody, an egg, a well one, a hungry one, one asleep; it is no visit; a picture only when asked for; the charger and a low battery are felt; Quiet is said', function (t) {
    var seen = 0, leaves = -1;
    K.save(t, [], SET);
    K.set(t, { pet: ON });
    given(t, null);
    t.api('GET', '/api/pet/glance', null, function (d) { return d && d.pet === null && d.quiet === false || JSON.stringify(d); }, 'nobody: no pet, and not quiet');
    given(t, { warm: 2 });
    t.api('GET', '/api/pet/glance', null, function (d) {
      var g = d && d.pet;
      return g && g.egg === true && g.word === 'An egg' && g.together === 'Not hatched yet' && g.name === 'Pip' && g.kind === 'fox' && g.kindName === 'fox' || JSON.stringify(d).slice(0, 300);
    }, 'an egg says so');
    given(t, { out: true });
    t.kv('pet', 'state', function (v) { seen = v.seen; leaves = v.leaves || 0; return v.seen > 0 || 'never seen: ' + JSON.stringify(v).slice(0, 200); });
    clock(t, { add: 3600000 });
    t.api('GET', '/api/pet/glance?w=96', null, function (d) {
      var g = d && d.pet;
      if (!g || g.word !== 'Content' || g.together !== 'Day 1 together' || g.days !== 0 || g.egg || g.asleep || g.mood !== 'calm' || !(g.next > 0) || !/Pip/.test(g.line)) return JSON.stringify(d).slice(0, 300);
      return /^<svg /.test(g.picture || '') && g.picture.indexOf('width="96"') > 0 && /Pip/.test(g.label) || 'its picture: ' + String(g.picture).slice(0, 120) + ' / ' + g.label;
    }, 'a well one: Content, Day 1 together, its sentence, and its picture 96 wide')
      .api('GET', '/api/pet/glance', null, function (d) { return d && d.pet && !d.pet.picture || 'a picture nobody asked for'; }, 'no picture unless asked for')
      .kv('pet', 'state', function (v) { return v.seen === seen && (v.leaves || 0) === leaves || 'a glance counted as a visit: seen ' + v.seen + ' was ' + seen + ', leaves ' + v.leaves + ' were ' + leaves; });
    shape(t, 'hungry', hungry);
    t.api('GET', '/api/pet/glance', null, function (d) { var g = d && d.pet; return g && g.word === 'Hungry' && g.mood === 'wants' && g.wish === 'food' || JSON.stringify(g).slice(0, 200); }, 'hungry');
    clock(t, { add: 2 * P.DAY });
    shape(t, 'at night, nobody near', night, '23:30');
    t.api('GET', '/api/pet/glance', null, function (d) { var g = d && d.pet; return g && g.word === 'Asleep' && g.asleep === true && g.together === 'Day 3 together' || JSON.stringify(g).slice(0, 200); }, 'asleep at night, on its third day');
    // the charger and the battery: felt, and said in a quiet moment
    shape(t, 'well, by day', well, '12:00');
    clock(t, { power: 'plugged' });
    t.api('GET', '/api/pet/glance', null, function (d) { var g = d && d.pet; return g && g.plugged === true && !g.low || JSON.stringify(g).slice(0, 200); }, 'on the charger');
    clock(t, { power: 'low' });
    t.api('GET', '/api/pet/glance', null, function (d) { var g = d && d.pet; return g && g.low === true && !g.plugged || JSON.stringify(g).slice(0, 200); }, 'a low battery');
    clock(t, { power: 'fine' });
    t.api('GET', '/api/pet/glance', null, function (d) { var g = d && d.pet; return g && !g.low && !g.plugged || JSON.stringify(g).slice(0, 200); }, 'neither');
    t.api('POST', '/api/pet/clock', { power: 'solar' }, function (d, st) { return st === 400 || 'an unknown power: ' + st; }, 'no such power is refused');
    clock(t, { power: 'none' });
    K.set(t, { pet: { quiet: true } });
    t.api('GET', '/api/pet/glance', null, function (d) { return d && d.quiet === true && !!d.pet || JSON.stringify(d).slice(0, 200); }, 'Quiet is said with it');
    end(t);
  });

  T('Its icon is the animal that was chosen: on Home and its widget where they stand, in its room before Home asks; an egg, nobody, an app that asks for the PIN', function (t) {
    // (a stand-in for a kind that has no drawing yet)
    var made = [], tile = null, KINDS = ['fox', 'cat', 'egg'];
    function shows(what) {
      var l = document.querySelectorAll('#view .page.home svg[data-face]'), want, i;
      if (KOS.face.now() !== what) return 'the icon is ' + KOS.face.now();
      want = document.createElement('div');
      want.innerHTML = KOS.icon(what);
      for (i = 0; i < l.length; i++) if (l[i].querySelectorAll('*').length !== want.querySelectorAll('svg *').length || l[i].querySelector('path,circle').outerHTML !== want.querySelector('path,circle').outerHTML) return 'one of ' + l.length + ' on Home is another';
      return l.length > 1 || l.length + ' of them on Home';
    }
    function home() { var a = document.querySelectorAll('#view .page.home .app'), i; for (i = 0; i < a.length; i++) if (/^Companion/.test(ST.norm(a[i].textContent))) return a[i]; return null; }
    t['do']('drawings', function () {
      U.each(KINDS, function (k, i) { if (!KOS.icons['pet-' + k]) { made.push(k); KOS.icons['pet-' + k] = '<path d="M' + (4 + i) + ' 4l8 8"/>'; } });
    });
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    t.home();
    fresh(t);
    t.until(function () { return shows('pet-fox'); }, 'a fox, on its app and its widget', 9000)
      ['do']('the app on Home', function () { tile = home(); })
      .ok(function () { return !!tile || 'no Companion on Home'; }, 'its app is on Home')
      ['do']('it asks for the PIN', lockPet(true)).until(function () { return KOS.face.now() === 'pet' || 'it is ' + KOS.face.now(); }, 'locked: which animal it is is not said')
      ['do']('open again', lockPet(false)).until(function () { return shows('pet-fox'); }, 'open again: the fox');
    given(t, { warm: 2 });
    fresh(t);
    t.until(function () { return shows('pet-egg'); }, 'an egg while it is one', 9000);
    given(t, null);
    fresh(t);
    t.until(function () { return shows('pet'); }, 'nobody: the general one', 9000)
      .ok(function () { return tile === home() || 'Home was drawn anew for it'; }, 'changed where they stand');
    given(t, { kind: 'cat', out: true });
    t.launch('pet').until(function () { return KOS.face.now() === 'pet-cat' || 'it is ' + KOS.face.now(); }, 'its room says who lives here now', 15000);
    t.home().until(function () { return shows('pet-cat'); }, 'and Home has the cat', 9000)
      .ok(function () { return KOS.face.of('unicorn') === 'pet' && KOS.face.of('') === 'pet' && KOS.face.of('constructor') === 'pet'; }, 'no drawing of it: the general one')
      ['do']('the drawings away', function () { U.each(made, function (k) { delete KOS.icons['pet-' + k]; }); KOS.face.wear(''); });
    end(t);
  });

  T('Home\u2019s widget: its name, how it is in a word, the day together; hungry, asleep, an egg, nobody, Quiet, a Companion that asks for the PIN; one tap to its room, and what was done there is known on Home', function (t) {
    var errs = K.noErrors(t);
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    t.home();
    says(t, 'Pip|Content|Day 1 together', 'content, on its first day');
    t.ok(function () { var w = KOS.widgets.get('pet'); return w && w.name === 'Companion' && w.icon === 'pet' && /one tap to its room/.test(w.description) || JSON.stringify(w); }, 'among the widgets, by its name');
    clock(t, { add: 2 * P.DAY });
    shape(t, 'hungry, two days on', hungry);
    fresh(t);
    says(t, 'Pip|Hungry|Day 3 together', 'hungry, on its third day');
    // one tap to its room; fed there; Home knows without being asked
    t.tap({ text: 'widget pet', 'in': '#view .page.home .widgets' });
    there(t, 'baby').tap('Feed').tap(/^Porridge, /).noOverlay();
    clock(t, { add: 2 * MIN });
    t.home();
    t.until(function () { var w = widget(); return /^Pip\|/.test(w) && w.indexOf('|Hungry|') < 0 || 'still \u201c' + w + '\u201d'; }, 'fed in its room: no longer hungry on Home', 9000);
    shape(t, 'at night, nobody near', night, '23:30');
    fresh(t);
    says(t, 'Pip|Asleep|Day 3 together', 'asleep at night');
    // Quiet: it keeps to its room
    K.set(t, { pet: { quiet: true } });
    t.launch('clock').home();
    says(t, 'Pip|Quiet|Keeps to its room', 'Quiet says so');
    K.set(t, { pet: { quiet: false } });
    t.launch('clock').home();
    says(t, 'Pip|Asleep|Day 3 together', 'and back');
    // the Companion asks for the PIN: Home says only that
    t['do']('the Companion asks for the PIN', lockPet(true)).launch('clock').home();
    t.until(function () { var w = widget(); return /Locked/.test(w) && !/Pip|Asleep/.test(w) || '\u201c' + w + '\u201d'; }, 'a locked Companion: only \u201cLocked\u201d', 6000)
      .ok(function () { return KOS.pet.around('today') === false && KOS.pet.here('focus') === null || 'it is still around'; }, 'and it is nowhere else either')
      ['do']('no PIN any more', lockPet(false));
    // an egg, and nobody
    given(t, { warm: 2 });
    fresh(t);
    t.launch('clock').home();
    says(t, 'Pip|An egg|Not hatched yet', 'an egg');
    given(t, null);
    fresh(t);
    says(t, 'Companion|No pet yet|Tap to choose one', 'nobody yet');
    t.tap({ text: 'widget pet', 'in': '#view .page.home .widgets' }).see('Who will live on this Kindle with you?');
    // as lines, at a larger text: the name stands in the small line
    // (at the letters' real size: a Kindle that tests itself has a shorter page and smaller letters,
    // 49 px and not 53, which leave a tile 6.09 letters where lines begin under 6. Its runs of 27 and
    // 28 Dec 2026 said “Content”, “Day 1”: a tile's words, and right for a tile. Home takes three
    // widgets at most, so a fourth changes nothing.)
    given(t, { out: true });
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif' });
    fresh(t);
    t['do']('as large as on the whole screen', ST.fullText);
    t.launch('clock').home();
    t.until(function () {
      var w = document.querySelector('#view .page.home .widget[data-widget="pet"]'), v = w && w.querySelector('.w-value'), s = w && w.querySelector('.w-sub');
      if (!v || !s) return 'no widget';
      if (window.getComputedStyle(s).display !== 'inline') return 'the widgets are tiles, not lines';
      if (ST.norm(v.textContent) !== 'Content' || ST.norm(s.textContent) !== 'Pip \u00B7 Day 1 together') return '\u201c' + ST.norm(v.textContent) + '\u201d, \u201c' + ST.norm(s.textContent) + '\u201d';
      return s.scrollWidth <= s.clientWidth + 1 || 'its small line is cut';
    }, 'as a line: \u201cContent\u201d, then \u201cPip \u00B7 Day 1 together\u201d, whole', 9000);
    K.set(t, { textScale: 1, bigTargets: false, font: 'sans' });
    errs.check();
    end(t);
  });

  T('Today has it as a section after the weather: its own sentence, the day together, the way to its room and back; none for nobody, with its switch off, in Quiet, or when the Companion asks for the PIN', function (t) {
    var errs = K.noErrors(t), line = '';
    function sec() { var h = heads().split(','); return h.indexOf('Companion'); }
    // the row under its heading, whatever it says
    function row() {
      var hs = ST.layer().querySelectorAll('.td-sec'), i, l;
      for (i = 0; i < hs.length; i++) if (ST.norm(hs[i].textContent) === 'Companion') { l = hs[i].nextSibling; return l && l.querySelector('.row'); }
      return null;
    }
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    t.launch('today')
      .until(function () { return sec() >= 0 || 'the sections are ' + heads(); }, 'a Companion section', 8000)
      .ok(function () { var h = heads().split(','), i = sec(); return h[i - 1] === 'Weather' && h[i + 1] === 'Schedule' || heads(); }, 'after the weather, before the schedule')
      .ok(function () {
        var g = KOS.pet.peek(), r = row();
        if (!g || !r) return 'no row of it';
        line = g.line;
        return ST.norm(r.querySelector('.r-title').textContent) === ST.norm(g.line) && K.sub(r) === 'Day 1 together' || ST.norm(r.textContent);
      }, 'its own sentence, and \u201cDay 1 together\u201d')
      .ok(function () {
        // as far from the heading before it as every other section is
        var hs = ST.layer().querySelectorAll('.td-sec'), i, gaps = [];
        for (i = 1; i < hs.length; i++) { var prev = hs[i].previousSibling || hs[i].parentNode.previousSibling; gaps.push(Math.round(box(hs[i]).top - box(prev.lastChild && prev.className === 'level' ? prev.lastChild : prev).bottom)); }
        var want = gaps[gaps.length - 1];
        for (i = 0; i < gaps.length; i++) if (Math.abs(gaps[i] - want) > 1.5) return 'the gaps above the headings are ' + gaps.join(', ');
        return true;
      }, 'its heading as far from what is above it as every other');
    K.pick(t, 'its row', row); // (its name stands in the top bar too, and leads to the talk)
    there(t, 'baby').back()
      .until(function () { return KOS.shell.current === 'today' && sec() >= 0 || KOS.shell.current; }, 'its room, and back to Today', 8000);
    K.set(t, { pet: { today: false } });
    t.home().launch('today')
      .until(function () { return /Schedule/.test(heads()); }, 'Today', 8000)
      .ok(function () { return sec() < 0 && !row() || heads(); }, 'switched off: no section, no heading');
    K.set(t, { pet: { today: true, quiet: true } });
    t.home().launch('today').until(function () { return /Schedule/.test(heads()); }, 'Today', 8000)
      .ok(function () { return sec() < 0 || heads(); }, 'Quiet: none');
    K.set(t, { pet: { quiet: false } });
    t.home()['do']('the Companion asks for the PIN', lockPet(true)).launch('today').until(function () { return /Schedule/.test(heads()); }, 'Today', 8000)
      .ok(function () { return sec() < 0 && !/Companion/.test(ST.textIn()) || heads(); }, 'a locked Companion: none, and no \u201cLocked\u201d row for it')
      .home()['do']('no PIN any more', lockPet(false));
    // an egg has a row too; nobody has none
    given(t, { warm: 2 });
    fresh(t);
    t.launch('today').until(function () { return sec() >= 0 || heads(); }, 'an egg has its section', 8000)
      .ok(function () { var r = row(); return r && K.sub(r) === 'Not hatched yet' || (r ? ST.norm(r.textContent) : 'no row'); }, '\u201cNot hatched yet\u201d');
    given(t, null);
    fresh(t);
    t.until(function () { return sec() < 0 || heads(); }, 'nobody: the section goes by itself', 8000);
    errs.check();
    end(t);
  });

  T('Focus: it will work beside you, works, waits, has a break, sleeps; the dialog at the end says it is proud, and no dialog is its own; nothing of it with its switch off or for an egg', function (t) {
    var errs = K.noErrors(t);
    function pet() { return text('.fo-pet'); }
    function clean() { t.home(); D.del(t, 'focus', 'state'); D.del(t, 'focus', 'prefs'); return D.del(t, 'focus', 'log'); }
    function soon(ms) { t.home(); return D.put(t, 'focus', 'state', function () { return { mode: 'work', running: true, endAt: Date.now() + ms, remaining: 25 * MIN, length: 25 * MIN, cycle: 0 }; }); }
    K.save(t, ['focus/state', 'focus/prefs', 'focus/log'], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    clean();
    t.launch('focus')
      .until(function () { return pet() === 'Pip will work beside you.' || '\u201c' + pet() + '\u201d'; }, 'before a session: it will work beside you', 8000)
      .ok(function () {
        // one line under the day's own, in the same grey, at the same left edge
        var a = one('.fo-pet'), b = a.previousSibling;
        return Math.abs(box(a).left - box(b).left) < 0.6 && window.getComputedStyle(a).color === window.getComputedStyle(b).color && Math.abs(box(a).top - box(b).bottom) < 1.1 || 'it stands at ' + box(a).left + ', ' + (box(a).top - box(b).bottom) + ' under the line before it';
      }, 'under today\u2019s line, as that one is')
      .tap('Start').until(function () { return pet() === 'Pip is working beside you.' || pet(); }, 'running: it works beside you')
      .tap('Pause').until(function () { return pet() === 'Pip waits beside you.' || pet(); }, 'paused: it waits')
      .tap('Skip').until(function () { return pet() === 'Pip is ready for a break too.' || pet(); }, 'a break ahead')
      .tap('Start').until(function () { return pet() === 'Pip has a break with you.' || pet(); }, 'a break: it has one too');
    // a session ends: the one dialog that comes anyway carries its pride
    clean();
    soon(3500);
    t.launch('focus')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the session ends', 9000)
      .see('Focus session done')
      .see('25 minutes of focus. Time for a short break (5 min). Pip is proud of you.')
      .ok(function () { return document.querySelectorAll('#overlay .dialog').length === 1 || 'more than one dialog'; }, 'one dialog, the timer\u2019s own')
      .tap('Cancel').noOverlay();
    // asleep: it sleeps beside you, and will be proud when it wakes
    shape(t, 'at night, nobody near', night, '23:30');
    fresh(t);
    clean();
    soon(3500);
    t.launch('focus')
      .until(function () { return pet() === 'Pip is asleep beside you.' || pet(); }, 'asleep beside you', 8000)
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the session ends', 9000)
      .see('Pip will be proud when it wakes.')
      .tap('Cancel').noOverlay();
    // not wanted here: no line, and the dialog is the timer's alone
    shape(t, 'well, by day', well, '12:00');
    fresh(t);
    K.set(t, { pet: { focus: false } });
    clean();
    soon(3500);
    t.launch('focus')
      .ok(function () { return pet() === '' && !shown(one('.fo-pet')) || 'it says \u201c' + pet() + '\u201d'; }, 'its switch off: no line')
      .until(function () { return !!ST.layer().querySelector('.dialog'); }, 'the session ends', 9000)
      .ok(function () { return !/Pip/.test(ST.textIn()) || ST.textIn().slice(0, 200); }, 'and nothing of it in the dialog')
      .tap('Cancel').noOverlay();
    K.set(t, { pet: { focus: true } });
    given(t, { warm: 2 });
    fresh(t);
    clean();
    t.launch('focus').ok(function () { return pet() === '' || pet(); }, 'an egg does nothing yet: no line');
    clean();
    errs.check();
    end(t);
  });

  T('Habits: it does them with you, and counts today\u2019s as they are ticked: none, some, all, one habit alone; no line without habits, with its switch off or in Quiet', function (t) {
    var errs = K.noErrors(t);
    function pet() { return text('.hb-pet'); }
    K.save(t, ['habits/items'], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    D.put(t, 'habits', 'items', [habit('h1', 'ST Walk'), habit('h2', 'ST Water'), habit('h3', 'ST Read')]);
    t.launch('habits')
      .until(function () { return pet() === 'Pip does them with you.' || '\u201c' + pet() + '\u201d'; }, 'none done: it does them with you', 8000)
      .ok(function () {
        var a = one('.hb-pet'), b = a.previousSibling;
        return Math.abs(box(a).left - box(b).left) < 0.6 && window.getComputedStyle(a).fontSize === window.getComputedStyle(b).fontSize && Math.abs(box(a).top - box(b).bottom) < 1.1 || 'it stands at ' + box(a).left + ', ' + (box(a).top - box(b).bottom) + ' under the hint';
      }, 'one line under the hint, as that one is');
    tickRow(t, 'ST Walk').until(function () { return pet() === 'Pip did 1 of 3 with you today.' || pet(); }, 'one ticked: 1 of 3');
    tickRow(t, 'ST Water').until(function () { return pet() === 'Pip did 2 of 3 with you today.' || pet(); }, '2 of 3');
    tickRow(t, 'ST Read').until(function () { return pet() === 'Pip did all 3 with you today.' || pet(); }, 'all 3');
    tickRow(t, 'ST Read').until(function () { return pet() === 'Pip did 2 of 3 with you today.' || pet(); }, 'one taken back: 2 of 3 again');
    t.home();
    D.put(t, 'habits', 'items', [habit('h1', 'ST Walk')]);
    t.launch('habits').until(function () { return pet() === 'Pip does it with you.' || pet(); }, 'one habit: it does it with you', 8000);
    tickRow(t, 'ST Walk').until(function () { return pet() === 'Pip did it with you today.' || pet(); }, 'done: it did it with you');
    t.home();
    D.put(t, 'habits', 'items', []);
    t.launch('habits').see('No habits yet').ok(function () { return !one('.hb-pet') || pet() === '' || pet(); }, 'no habits: no line');
    t.home();
    D.put(t, 'habits', 'items', [habit('h1', 'ST Walk', true), habit('h2', 'ST Water')]);
    K.set(t, { pet: { habits: false } });
    t.launch('habits').see('ST Water').ok(function () { return pet() === '' || pet(); }, 'its switch off: no line');
    K.set(t, { pet: { habits: true, quiet: true } });
    t.home().launch('habits').see('ST Water').ok(function () { return pet() === '' || pet(); }, 'Quiet: no line');
    K.set(t, { pet: { quiet: false } });
    t.home().launch('habits').until(function () { return pet() === 'Pip did 1 of 2 with you today.' || pet(); }, 'and back: 1 of 2', 8000);
    errs.check();
    end(t);
  });

  T('The Journal\u2019s question is its own where it may be (it may, as it comes: the owner, 28 Dec 2026); switched off, the plain question; switched on, today\u2019s card says \u201cPip asks\u201d under its face; an older day keeps the plain question, and so do Quiet and an egg', function (t) {
    var errs = K.noErrors(t), q = KOS.journalUtil.promptFor(D.ymd(0));
    function card() { return text('.jr-pt'); }
    function drawn(name) { var d = document.createElement('div'); d.innerHTML = KOS.icon(name); return d.innerHTML; }
    function face() { var e = one('.jr-q'); return e && e.innerHTML === drawn('pet') ? 'pet' : e && e.innerHTML === drawn('quote') ? 'quote' : 'another'; }
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    t.ok(function () { return KOS.pet.places.journal === true && KOS.pet.places.foot === true || 'as it comes it keeps out of the Journal or from under the page'; }, 'as it comes it may speak everywhere')
      .ok(function () { return KOS.settings.get('pet.journal', null) === false || 'this test did not switch it off'; }, 'switched off here')
      .launch('journal')
      .until(function () { return card() === ST.norm(q) && face() === 'quote' || card() + ' / ' + face(); }, 'the plain question, under the quote mark', 8000);
    K.set(t, { pet: { journal: true } });
    t.home().launch('journal')
      .until(function () { return card() === ST.norm('Pip asks: ' + q) && face() === 'pet' || card() + ' / ' + face(); }, 'wanted: \u201cPip asks: \u2026\u201d, under its face', 8000)
      .ok(function () { var c = one('.jr-pt'); return c.scrollWidth <= c.clientWidth + 1 || 'the question is cut'; }, 'whole');
    K.set(t, { pet: { quiet: true } });
    t.home().launch('journal').until(function () { return card() === ST.norm(q) && face() === 'quote' || card(); }, 'Quiet: the plain question', 8000);
    K.set(t, { pet: { quiet: false } });
    given(t, { warm: 2 });
    fresh(t);
    t.home().launch('journal').until(function () { return card() === ST.norm(q) && face() === 'quote' || card(); }, 'an egg asks nothing', 8000);
    errs.check();
    end(t);
  });

  T('Weather: what it makes of the day, in one line with the way to its room: an umbrella out, one to take, none; thunder, snow, fog, heat, frost, a clear day and night, asleep; in both units; none with its switch off', function (t) {
    var errs = K.noErrors(t), W = KOS.pet.words.weather, g = { name: 'Pip' };
    function f(icon, rain, max, min, more) { return U.extend({ icon: icon, units: 'metric', isDay: true, daily: [{ max: max === undefined ? 18 : max, min: min === undefined ? 9 : min, rain: rain || 0 }] }, more || {}); }
    function is(got, icon, textWant) { return got.icon === icon && got.text === textWant || got.icon + ': ' + got.text; }
    t.ok(function () { return is(W(g, f('rain', 80)), 'umbrella', 'Pip has its umbrella out: 80% rain today.'); }, 'rain now')
      .ok(function () { return is(W(g, f('drizzle', 0)), 'umbrella', 'Pip has its umbrella out.'); }, 'drizzle, no figure')
      .ok(function () { return is(W(g, f('cloud', 50)), 'umbrella', 'Pip has its umbrella out: 50% rain today.'); }, 'likely later')
      .ok(function () { return is(W(g, f('cloud', 30)), 'umbrella', 'Pip would take an umbrella: 30% rain today.'); }, 'may be')
      .ok(function () { return is(W(g, f('cloud', 29)), 'umbrella', 'No umbrella today, says Pip.'); }, 'not likely')
      .ok(function () { return is(W(g, f('storm', 90)), 'pet', 'Thunder: Pip stays in with a book.'); }, 'thunder comes first')
      .ok(function () { return is(W(g, f('snow', 60)), 'pet', 'Snow! Pip wants to see its garden.'); }, 'snow')
      .ok(function () { return is(W(g, f('fog', 10)), 'pet', 'Fog: Pip can\u2019t see the end of its garden.'); }, 'fog')
      .ok(function () { return is(W(g, f('cloud', 0, 30, 19)), 'pet', 'A hot one, 30\u00B0: Pip keeps to the shade.'); }, 'hot, in Celsius')
      .ok(function () { return is(W(g, f('cloud', 0, 85, 60, { units: 'imperial' })), 'umbrella', 'No umbrella today, says Pip.'); }, '85 \u00B0F is not hot')
      .ok(function () { return is(W(g, f('cloud', 0, 86, 60, { units: 'imperial' })), 'pet', 'A hot one, 86\u00B0: Pip keeps to the shade.'); }, '86 \u00B0F is')
      .ok(function () { return is(W(g, f('cloud', 0, 4, -2)), 'pet', 'Down to \u22122\u00B0: Pip keeps warm inside.'); }, 'frost, with a true minus')
      .ok(function () { return is(W(g, f('cloud', 0, 40, 33, { units: 'imperial' })), 'umbrella', 'No umbrella today, says Pip.'); }, '33 \u00B0F is no frost')
      .ok(function () { return is(W(g, f('sun', 0)), 'pet', 'A clear day: Pip is out in its garden.'); }, 'a clear day')
      .ok(function () { return is(W(g, f('sun', 0, 18, 9, { isDay: false })), 'pet', 'A clear night: Pip looks at the stars.'); }, 'a clear night')
      .ok(function () { return is(W({ name: 'Pip', asleep: true }, f('rain', 90)), 'pet', 'Pip is asleep, whatever the weather.'); }, 'asleep')
      .ok(function () { return is(W(g, { icon: 'cloud', units: 'metric' }), 'umbrella', 'No umbrella today, says Pip.'); }, 'a forecast without days');
    // on the page: one row under the sky, for your own city
    function row() { var e = one('.wx-pet .row'); return e && shown(e) ? ST.norm(e.querySelector('.r-title').textContent) : ''; }
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true });
    fresh(t);
    t.launch('weather')
      .until(function () { return !!one('.wx-hero') || 'no forecast on the page'; }, 'the forecast', 12000)
      .until(function () {
        var now = KOS.forecast.now(), pet = KOS.pet.here('weather');
        if (!now || !pet) return 'no forecast or no pet';
        return row() === W(pet, now).text || '\u201c' + row() + '\u201d, not \u201c' + W(pet, now).text + '\u201d';
      }, 'its line for this forecast', 8000)
      .ok(function () {
        // as far from the sky above it as from the boxes under it
        var l = one('.wx-pet .list'), hero = one('.wx-hero'), next = one('.wx-pet').nextSibling;
        var a = box(l).top - box(hero).bottom, b = box(next).top - box(l).bottom;
        return Math.abs(a - b) < 1.1 && a > 8 || 'above it ' + a + ', under it ' + b;
      }, 'the same gap above it and under it');
    K.pick(t, 'its row', function () { return one('.wx-pet .row'); });
    there(t, 'baby').back().until(function () { return KOS.shell.current === 'weather' && !!row() || KOS.shell.current; }, 'its room, and back to the weather', 8000);
    K.set(t, { pet: { weather: false } });
    t.home().launch('weather').until(function () { return !!one('.wx-hero'); }, 'the forecast', 12000)
      .ok(function () { var e = one('.wx-pet'); return row() === '' && (!e || e.offsetHeight === 0) || 'it says \u201c' + row() + '\u201d, ' + (e && e.offsetHeight) + ' px'; }, 'its switch off: no line, and no room kept for one');
    errs.check();
    end(t);
  });

  T('Settings \u203A Companion: a switch for each place, each kept; Quiet puts them away and says what it means; Home and the lock screen say whether it is there; the count in Settings and in its About; found by searching', function (t) {
    var errs = K.noErrors(t);
    function sw(title) { var r = K.row(title); return r && r.querySelector('.switch'); }
    function isOn(title) { return D.on(sw(title)); }
    function endOf(title) { var r = K.row(title), e = r && r.querySelector('.r-end'); return e ? ST.norm(e.textContent) : ''; }
    function flip(title) { return K.pick(t, 'the switch of ' + title, function () { return sw(title); }); }
    K.save(t, [], SET);
    K.set(t, { homeWidgets: true, homeWidgetIds: ['weather', 'agenda', 'tasks'], pet: ON, lockscreen: { widget: 'quote', enabled: true }, textScale: 1, bigTargets: false, font: 'sans' });
    given(t, { out: true });
    fresh(t);
    t.ok(function () { return KOS.pet.summary() === '6 places' || KOS.pet.summary(); }, 'with the Journal off, as these tests set it: in 6 places (four apps, Find and your books)')
      .launch('settings')
      .ok(function () { var r = K.row('Companion'); return r && ST.norm(r.querySelector('.r-end, .r-sub').textContent) === '6 places' || (r ? ST.norm(r.textContent) : 'no row'); }, 'Settings says so')
      .tap('Companion')
      .until(function () { return D.bar() === 'Companion' && K.titles().join(',') === 'Quiet,Today,Focus,Habits,Journal,Weather,Find,Its question of the day,What it looks at,Suggestions,In the top bar,On Home,On the lock screen,Notes in the Journal,Beside the clock on the charger,A thought of its own,Reading along,Under the page,Home,Lock screen' || D.bar() + ': ' + K.titles().join(','); }, 'its page: Quiet, the five apps, Find and its suggestions, your books, Home and the lock screen', 8000)
      .ok(function () { return !isOn('Quiet') && isOn('Today') && isOn('Focus') && isOn('Habits') && !isOn('Journal') && isOn('Weather') && isOn('Find') && isOn('Reading along') && !isOn('Under the page') || 'the switches stand otherwise'; }, 'all on but Quiet, the Journal and its seat under a page')
      .ok(function () { return K.sub(K.row('Find')) === 'Ask it there: \u201cnotes from last week\u201d, \u201cwhat\u2019s tomorrow\u201d' || K.sub(K.row('Find')); }, 'Find says what it is there for')
      .ok(function () { return endOf('Home') === 'Off' && endOf('Lock screen') === 'Off' || endOf('Home') + ', ' + endOf('Lock screen'); }, 'neither on Home nor on the lock screen yet');
    flip('Journal').setting('pet.journal', function (v) { return v === true || v; });
    flip('Today').setting('pet.today', function (v) { return v === false || v; });
    flip('Focus').setting('pet.focus', function (v) { return v === false || v; });
    flip('Habits').setting('pet.habits', function (v) { return v === false || v; });
    flip('Weather').setting('pet.weather', function (v) { return v === false || v; });
    flip('Find').setting('pet.find', function (v) { return v === false || v; })
      .ok(function () { return KOS.pet.here('find') === null || 'it is still in Find'; }, 'Find off: the page is nobody\u2019s');
    // (its switch for the books counts as a place too; without it, its seat under a page has no switch)
    flip('Reading along').setting('pet.reader', function (v) { return v === false || v; })
      .until(function () { return K.titles().join(',') === 'Quiet,Today,Focus,Habits,Journal,Weather,Find,Its question of the day,What it looks at,Suggestions,In the top bar,On Home,On the lock screen,Notes in the Journal,Beside the clock on the charger,A thought of its own,Reading along,Home,Lock screen' || K.titles().join(','); }, 'not reading along: \u201cUnder the page\u201d is not offered');
    t.ok(function () { return KOS.pet.summary() === '1 place' || KOS.pet.summary(); }, 'the Journal alone: 1 place')
      .ok(function () { return KOS.pet.around('journal') && !KOS.pet.around('today') && !KOS.pet.around('focus') && !KOS.pet.around('habits') && !KOS.pet.around('weather') || 'the switches are not what holds'; }, 'and that is what holds');
    flip('Journal').setting('pet.journal', function (v) { return v === false || v; });
    t.ok(function () { return KOS.pet.summary() === 'Nowhere' || KOS.pet.summary(); }, 'none: Nowhere');
    flip('Today');
    // Quiet: the rest goes, and it says what Quiet means
    flip('Quiet').setting('pet.quiet', function (v) { return v === true || v; })
      .until(function () { return K.titles().join(',') === 'Quiet' || K.titles().join(','); }, 'Quiet: the places are put away')
      .see('In its room it is as ever, and it lives on by the clock.')
      .ok(function () { return KOS.pet.summary() === 'Quiet' && !KOS.pet.around('today') && !KOS.pet.around() || KOS.pet.summary(); }, 'Quiet, everywhere');
    flip('Quiet').until(function () { return K.titles().length === 19 && isOn('Today') && !isOn('Reading along') || K.titles().join(','); }, 'and back: its switches as they were left');
    // Home and the lock screen: said here, set where they belong
    K.set(t, { homeWidgetIds: ['weather', 'pet', 'tasks'], lockscreen: { widget: 'pet' } });
    t.back().tap('Companion')
      .until(function () { return endOf('Home') === 'On' && endOf('Lock screen') === 'On' || endOf('Home') + ', ' + endOf('Lock screen'); }, 'on Home and on the lock screen', 8000)
      .ok(function () { return KOS.pet.summary() === '3 places' || KOS.pet.summary(); }, 'Today, Home, the lock screen: 3 places')
      .tap('Lock screen').until(function () { return D.bar() === 'Lock screen' || D.bar(); }, 'the way to the lock screen\u2019s page', 8000)
      .back().until(function () { return D.bar() === 'Companion' || D.bar(); }, 'and back')
      .tap('Home').until(function () { return D.bar() === 'Home screen' || D.bar(); }, 'the way to Home\u2019s page', 8000)
      .back().until(function () { return D.bar() === 'Companion' || D.bar(); }, 'and back');
    K.set(t, { homeWidgets: false });
    t.ok(function () { return KOS.pet.summary() === '2 places' || KOS.pet.summary(); }, 'widgets off: Home no longer counts');
    K.set(t, { homeWidgets: true });
    // found by what it is about
    t.home()['do']('open Find', function () { KOS.shell.openFind(); })
      .type('$#view .page:last-child .search input', 'umbrella')
      .see('Settings')
      .tap({ text: 'Companion', 'in': '#view .find-res, #overlay, #view' })
      .until(function () { return KOS.shell.current === 'settings' && D.bar() === 'Companion' || KOS.shell.current + ': ' + D.bar(); }, 'Find knows it by “umbrella”, and opens its page', 8000);
    // its About knows the way
    t.home().launch('pet');
    there(t, 'baby').tap('About')
      .until(function () { return rows()['Around KindleOS'] === '3 places' || JSON.stringify(rows()); }, 'About: \u201cAround KindleOS\u201d, 3 places', 6000)
      .tap(/^Around KindleOS/)
      .until(function () { return D.bar() === 'Companion' && KOS.shell.current === 'settings' || D.bar(); }, 'it opens Settings \u203A Companion', 8000)
      .noOverlay()
      .back().until(function () { return KOS.shell.current === 'pet' || KOS.shell.current; }, 'and back to its room', 8000);
    errs.check();
    end(t);
  });

  T('The lock screen\u2019s bottom card can be the pet: \u201cPet\u201d among its choices, kept, explained, in the preview; its words are the kernel\u2019s: asleep at night, with you by day, nothing asked', function (t) {
    var errs = K.noErrors(t);
    function segOf() { var s = ST.layer().querySelectorAll('.seg'), i; for (i = 0; i < s.length; i++) if (/Quote/.test(s[i].textContent)) return s[i]; return null; }
    function labels() { var out = []; U.each(segOf() ? segOf().querySelectorAll('button') : [], function (b) { out.push(ST.norm(b.textContent)); }); return out.join(','); }
    K.save(t, [], SET.concat(['lockscreen.style']));
    K.set(t, { pet: ON, lockscreen: { widget: 'quote', enabled: true, style: 'tab' }, textScale: 1, bigTargets: false, font: 'sans' });
    given(t, { out: true });
    fresh(t);
    t.launch('settings', { section: 'lockscreen', only: true })
      .until(function () { return labels() === 'Quote,Text,Days,Book,Habits,Word,Pet,None' || labels(); }, 'the cards: \u2026, Word, Pet, None', 9000)
      .ok(function () {
        // four and four: every one as wide as the others, none cut, the second line under the first
        var b = segOf().querySelectorAll('button'), i, w = box(b[0]).width;
        if (Math.abs(box(b[4]).left - box(b[0]).left) > 0.6 || box(b[4]).top < box(b[0]).bottom - 0.6 || Math.abs(box(b[3]).top - box(b[0]).top) > 0.6) return 'not four to a line: the fifth stands at ' + box(b[4]).left + ', ' + box(b[4]).top;
        for (i = 0; i < b.length; i++) {
          if (Math.abs(box(b[i]).width - w) > 1.1) return ST.norm(b[i].textContent) + ' is ' + box(b[i]).width + ' wide, the first ' + w;
          if (b[i].scrollWidth > b[i].clientWidth + 1) return ST.norm(b[i].textContent) + ' is cut';
        }
        return true;
      }, 'each as wide as the others, none cut');
    K.pick(t, 'Pet', function () { var b = segOf().querySelectorAll('button'), i; for (i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === 'Pet') return b[i]; return null; })
      .setting('lockscreen.widget', function (v) { return v === 'pet' || v; })
      .see('Your Companion: a word in the morning, a look back in the evening, asleep at night. Without the live clock the Kindle wakes for it at most three times a day.')
      .until(function () {
        var imgs = ST.layer().querySelectorAll('img'), i;
        for (i = 0; i < imgs.length; i++) if (/lockscreen\/preview\.png/.test(imgs[i].src)) return imgs[i].complete && imgs[i].naturalWidth > 0 || 'the preview has not come';
        return 'no preview on the page';
      }, 'the preview is drawn with it', 9000);
    errs.check();
    end(t);
  });

  // (Home heals by itself at its next look; but whoever asked just then, a page
  // that had changed something and wanted to know, was told what was true
  // before the change: petaround.js, `stale`.)
  T('Odd: something changed while a glance at it was on its way: that glance is of before, so whoever asks is told what is true now, it is asked once more, and Home has the new name', function (t) {
    var get = null, held = null, n = 0, told = null;
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true, name: 'Pip' });
    fresh(t);
    t.home();
    says(t, 'Pip|Content|Day 1 together', 'Home knows it');
    t['do']('the next glance is kept back on its way', function () {
      get = KOS.get;
      KOS.get = function (path, cb, o) {
        if (path !== '/api/pet/glance') return get.apply(this, arguments);
        n++;
        if (held) return get.apply(this, arguments);
        return get.call(this, path, function (err, v) { held = function () { cb(err, v); }; }, o);
      };
      KOS.pet.changed();
    }).until(function () { return !!held || 'no glance yet'; }, 'a glance has been answered, and its answer has not arrived', 6000);
    given(t, { out: true, name: 'Momo' });
    t['do']('it changed meanwhile, a page asks, and the glance of before arrives', function () {
      KOS.pet.changed();
      KOS.pet.ask(function (g) { told = g ? g.name : '(nobody)'; });
      held();
    }).until(function () { return told !== null || 'not answered yet'; }, 'the page that asked is answered', 6000)
      .ok(function () { return told === 'Momo' || 'it was told \u201c' + told + '\u201d'; }, 'with its name of now, not the one of before')
      .until(function () { var w = widget(); return w === 'Momo|Content|Day 1 together' || 'the widget says \u201c' + w + '\u201d'; }, 'Home has the new name at once, not a minute later', 5000)
      .ok(function () { return n === 2 || n + ' glances'; }, 'asked once more, and only once')
      ['do']('as it was', function () { if (get) KOS.get = get; });
    end(t);
  });

  // Off the screen a page isn't in the document, and whoever watched was let go for good: after one page
  // had lain over it, Focus, Today, the Journal, Find and a book never heard again that it slept or was
  // sent to its room (31 Dec 2026, found as a book kept its button with \u201cReading along\u201d off)
  T('Under another page and back: what changed meanwhile is there on return, and what changes after it too; covered, nobody is told; closed, nobody is held', function (t) {
    var errs = K.noErrors(t);
    K.save(t, ['journal/' + D.ymd(0)], SET);
    K.set(t, PLAIN);
    K.set(t, { pet: { journal: true } });
    given(t, { kind: 'fox', name: 'Pip', out: true });
    shape(t, 'awake', well);
    fresh(t);
    var told = 0, before = 0;
    function its(app) {
      if (app === 'today') return /Companion/.test(heads());
      if (app === 'journal') return /Pip/.test(text('.jr-pt'));
      return /Pip/.test(text('.fo-pet'));
    }
    function put(on, app) { var o = {}; o[app] = on; K.set(t, { pet: o }); }
    t['do']('how many are held', function () { before = KOS.pet.kept(); });
    U.each(['focus', 'today', 'journal'], function (app) {
      t.home().launch(app).until(function () { return its(app); }, app + ': it is there', 9000);
      // over it Settings, with a minute gone by; its switch is turned there
      t['do']('Settings over it', function () { KOS.shell.launch('settings', null, { stack: true }); })
        .until(function () { return KOS.shell.current === 'settings' || KOS.shell.current; }, 'another page lies over it', 6000)
        .wait(200)['do']('a look, as each minute has', function () { KOS.events.emit('shown'); });
      put(false, app);
      t.back().until(function () { return KOS.shell.current === app && !its(app) || 'still there'; }, app + ': gone when the page is back', 6000);
      put(true, app);
      t.until(function () { return its(app) || 'it does not come'; }, app + ': on again, the page follows', 6000);
      put(false, app);
      t.until(function () { return !its(app) || 'it stays'; }, app + ': and off', 6000);
      put(true, app);
    });
    // a watcher of the test's own on a page: covered it hears nothing, back it hears once
    t.home().launch('focus')['do']('one more that watches', function () {
      KOS.pet.watch(ST.layer().appendChild(document.createElement('div')), function () { told++; });
    }).wait(300)['do']('counted from here', function () { told = 0; KOS.shell.launch('settings', null, { stack: true }); }).wait(300);
    put(false, 'weather');
    put(true, 'weather');
    put(false, 'weather');
    t.wait(300).ok(function () { return told === 0 || 'told ' + told + ' times while another page lay over it'; }, 'covered: not told')
      .back().until(function () { return told === 1 || 'told ' + told + ' times'; }, 'back: told once, of how it is now', 6000);
    put(true, 'weather');
    t.home().wait(300)['do']('a look', function () { KOS.events.emit('shown'); })
      .until(function () { return KOS.pet.kept() <= before || KOS.pet.kept() + ' are held, ' + before + ' before'; }, 'closed: nobody is held', 6000);
    errs.check();
    end(t);
  }, { timeout: 180000 });

  T('Odd ones: a glance that fails leaves what was known; a name of 24 letters fits Home, Today and Focus; a new name is known everywhere after its room; in the Kids profile it is around only if it was picked; watching does not pile up', function (t) {
    var errs = K.noErrors(t), LONG = 'Bartholomew Fitzgerald X';
    K.save(t, [], SET);
    K.set(t, PLAIN);
    given(t, { out: true, name: LONG });
    fresh(t);
    t.home();
    t.until(function () { var w = widget(); return w.indexOf('|Content|') > 0 || w; }, 'its widget', 9000)
      .ok(function () {
        var w = document.querySelector('#view .page.home .widget[data-widget="pet"]'), b = box(w), kids = w.querySelectorAll('.w-label, .w-value, .w-sub'), i;
        for (i = 0; i < kids.length; i++) if (box(kids[i]).right > b.right + 0.5 || box(kids[i]).bottom > b.bottom + 0.5) return kids[i].className + ' leaves the widget';
        return true;
      }, 'a long name stays inside the widget')
      .launch('today')
      .until(function () { return !!K.row(/Bartholomew/); }, 'Today has it', 8000)
      .ok(function () { var r = K.row(/Bartholomew/), ti = r.querySelector('.r-title'); return ti.scrollWidth <= ti.clientWidth + 1 && box(ti).right <= box(r).right || 'its sentence is cut'; }, 'its sentence whole, on as many lines as it needs')
      .home();
    // the longest it says, in the widest letters: whole, on two lines and more ("The charger is in:
    // … has a taste of electr…" was cut on the Kindle, 29 Dec 2026: the sentence before it was a short one)
    clock(t, { power: 'plugged' });
    shape(t, 'at the turn it speaks of the charger', function (v, now) { well(v, now); v.said = 1; });
    K.set(t, { textScale: 1.4, font: 'mono' });
    fresh(t);
    t.launch('today')
      .until(function () { return !!K.row(/Bartholomew[^]*electricity/) || 'no word of the charger'; }, 'Today, with the charger in', 8000)
      .ok(function () { return lines(K.row(/Bartholomew/)); }, 'the whole sentence is there to read')
      .home().launch('weather')
      .until(function () { return !!one('.wx-pet .row') || 'no line of it'; }, 'Weather\u2019s line', 12000)
      .ok(function () { return lines(one('.wx-pet .row')); }, 'Weather\u2019s line too')
      .home();
    clock(t, { power: 'none' });
    K.set(t, { textScale: 1, font: 'sans' });
    fresh(t);
    t.launch('focus')
      .until(function () { return text('.fo-pet') === LONG + ' will work beside you.' || text('.fo-pet'); }, 'Focus has it', 8000)
      .ok(function () { var e = one('.fo-pet'); return e.scrollWidth <= e.clientWidth + 1 || 'the line is cut'; }, 'whole');
    // renamed in its room: known everywhere after it
    t.home().launch('pet');
    there(t, 'baby').tap('About').tap('Rename').type('Its name', 'Momo').tap('Rename').noOverlay()
      .until(function () { return D.bar().indexOf('Momo') === 0 || D.bar(); }, 'renamed', 8000)
      .home();
    says(t, 'Momo|Content|Day 1 together', 'Home knows the new name');
    // a glance that fails: pages as they are without it, and no error
    K.fake(t, '/api/pet/glance', 'The Kindle is busy');
    t['do']('what is kept is old', function () { KOS.pet.changed(); })
      .launch('habits').home().launch('today')
      .until(function () { return /Schedule/.test(heads()); }, 'Today opens', 8000)
      .ok(function () { return !!K.row(/Momo/) || 'what was known went away with one failed glance'; }, 'what was last known stays');
    K.unfake(t);
    // the Kids profile: around only when it was picked for the child
    t.home()['do']('a Kids profile without it', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'focus'] } }); })
      .ok(function () { return !KOS.pet.around('focus') && KOS.pet.here('focus') === null || 'it is around in a profile it is not in'; }, 'not picked: nowhere')
      ['do']('a Kids profile with it', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'focus', 'pet'] } }); })
      .ok(function () { return KOS.pet.around('focus') && !!KOS.pet.here('focus') || 'it is not around though it was picked'; }, 'picked: it is there')
      ['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    // watched forty times without ever coming on a page: none of them is kept
    t.step('forty watchers that never come on a page', function (done) {
      var n = 0;
      (function again() {
        if (n++ >= 40) return KOS.pet.ask(function () { done(); });
        var el = document.createElement('div');
        KOS.pet.watch(el, function () {});
        setTimeout(again, 5);
      })();
    }).ok(function () { return KOS.pet.watching(Date.now() + 61000) <= 4 || KOS.pet.watching(Date.now() + 61000) + ' would still be watched a minute later'; }, 'what never came on a page is let go after a minute');
    // on a page and gone again at once, as a book opened and closed (each was
    // held with its whole page until the next look: 310 parts of a page a time)
    var before = 0;
    t['do']('how many are held', function () { before = KOS.pet.kept(); })
      .step('thirty pages that come, watch and go', function (done) {
        var n = 0;
        (function again() {
          if (n++ >= 30) return done();
          var el = document.createElement('div');
          document.body.appendChild(el);
          KOS.pet.watch(el, function () {});
          document.body.removeChild(el);
          setTimeout(again, 5);
        })();
      })
      .ok(function () { return KOS.pet.kept() <= before + 1 || KOS.pet.kept() + ' are held, ' + before + ' before'; }, 'none of them is held but the last, which goes with the next');
    errs.check();
    end(t);
  });
})();

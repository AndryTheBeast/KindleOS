/* Companion beside you (kernel/petlife.go, ui/js/petaround.js, live.js,
 * standby.js): where the pet is with its owner outside its room. Its pill in
 * the bar at the top (its face and the fewest words for what it wants), its
 * head over the edge of one of Home's widgets, its news and its question on
 * Today, its note in the Journal, Our story, its own day beside the clock,
 * what it makes of somebody in a book, what it may look at to know its owner,
 * and the switch of each.
 *
 * Where a thing stands is measured here (the middle of the bar, equal gaps,
 * inside its frame). Not checked here: the drawing of its head and its rooms
 * (kernel/petlife_test.go), the lock screen's figure beside the clock (the
 * same), and the pixels (the scenes and the Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.pet || !ST.kit) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, A = ST.sa, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('Companion beside you', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var given = P.given, tidy = P.tidy, post = P.post, clock = P.clock, shape = P.shape, well = P.well;
  var MIN = 60000, DAY = 86400000;
  var SET = ['pet', 'live', 'homeWidgets', 'homeWidgetIds', 'homeCategory', 'standby', 'owner', 'scrollMode', 'textScale', 'bigTargets', 'font', 'theme'];
  var SEES = { reading: true, habits: true, focus: true, tasks: true, calendar: true, games: true, notes: false, journal: false };
  var ON = { quiet: false, today: true, focus: true, habits: true, journal: false, weather: true, find: true, reader: true, foot: false, peek: true, clock: true, notes: true, asks: true, sees: SEES };
  var HOME = { pet: ON, live: { timer: true, companion: true }, homeWidgets: true, homeWidgetIds: ['weather', 'agenda', 'tasks'], homeCategory: 'all', owner: 'Ada', scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans', theme: 'paper',
    standby: { on: false, show: 'clock' } };

  // ------------------------------------------------------------ helpers

  function fresh(t) { return t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.ask(function () { done(); }); }); }
  function start(t, o, more) {
    K.save(t, ['clock/timer', 'journal/entries'].concat(more || []), SET);
    K.set(t, HOME);
    K.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
    given(t, o === undefined ? { out: true, days: 3 } : o);
    return fresh(t);
  }
  var lock = null;
  function locked(t, on) {
    return t['do'](on ? 'the Companion behind the PIN' : 'the Companion as it was', function () {
      if (on) { lock = { pin: KOS.appLock.hasPin, apps: KOS.settings.get('appLock.apps', []) || [] }; KOS.appLock.hasPin = true; KOS.settings.apply({ appLock: { apps: ['pet'] } }); }
      else if (lock) { KOS.appLock.hasPin = lock.pin; KOS.settings.apply({ appLock: { apps: lock.apps } }); lock = null; }
    });
  }
  function end(t) {
    t.home();
    locked(t, false);
    K.unfake(t);
    K.restore(t);
    tidy(t);
    return t.home();
  }
  function box(e) { return e.getBoundingClientRect(); }
  function top() { var p = document.querySelectorAll('#view > .page'); return p[p.length - 1]; }
  function bar() { return top() && top().querySelector('.bar'); }
  function pill() { return bar() && bar().querySelector('.lv-pal'); }
  function timer() { return bar() && bar().querySelector('.lv'); }
  // what it says: its word, 'its face' where there is no room for one, 'nothing'
  function says() {
    var p = pill(), w = p && p.querySelector('.lv-w');
    return !p || !p.offsetWidth ? 'nothing' : w.offsetWidth ? ST.norm(w.textContent) : 'its face';
  }
  // what an icon is drawn of (an SVG has no innerHTML in the Kindle's browser)
  function drawn(el) {
    var out = [];
    U.each(el.querySelector('svg').querySelectorAll('*'), function (e) { U.each(['d', 'cx', 'cy', 'r', 'class'], function (a) { out.push(e.getAttribute(a) || ''); }); });
    return out.length ? out.join('|') : 'nothing drawn';
  }
  function reads(t, want, what) { return t.until(function () { return says() === want || 'it says \u201c' + says() + '\u201d'; }, what, 8000); }
  // the pills stand whole on the bar's middle, clear of the title, as far from one another as from what follows them
  function stands() {
    var b = box(bar()), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), l = [], i, r;
    if (timer()) l.push(timer());
    if (pill()) l.push(pill());
    if (!l.length) return 'nothing on the bar';
    if (box(l[0]).left < box(bar().querySelector('.bar-tab')).right + 0.55 * rem) return 'the first begins at ' + box(l[0]).left + ', the title ends at ' + box(bar().querySelector('.bar-tab')).right;
    for (i = 0; i < l.length; i++) {
      r = box(l[i]);
      var above = r.top - b.top, under = b.bottom - 2 - r.bottom;
      if (Math.abs(above - under) > 2) return ST.norm(l[i].textContent) + ': ' + above + ' px above it, ' + under + ' under';
      if (l[i].scrollWidth > l[i].clientWidth + 2) return ST.norm(l[i].textContent) + ' is cut';
      if (r.right > b.right) return 'past the edge';
      if (Math.abs(r.height - box(l[0]).height) > 1) return 'one is ' + r.height + ' high, the other ' + box(l[0]).height;
      if (i && Math.abs(r.left - box(l[0]).right - 0.45 * rem) > 1) return 'between them: ' + (r.left - box(l[0]).right) + ' px, not ' + 0.45 * rem;
    }
    var p = pill(), s = p && p.querySelector('svg'), a = s && box(s);
    if (!s) return 'no face in it';
    r = box(p);
    if (Math.abs((a.top - r.top) - (r.bottom - a.bottom)) > 1.6) return 'its face: ' + (a.top - r.top) + ' above, ' + (r.bottom - a.bottom) + ' under';
    if (says() === 'its face' && Math.abs((a.left - r.left) - (r.right - a.right)) > 1.1) return 'its face alone: ' + (a.left - r.left) + ' before it, ' + (r.right - a.right) + ' after';
    // (the category beside it on Home, by the ink of a capital)
    var n = KOS.shell.current === null && bar().querySelector('.popup-trigger .pt-name');
    if (n) {
      var c = window.getComputedStyle(n), ink = KOS.ui.inkOf(c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily, 'H'), probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      n.insertBefore(probe, n.firstChild);
      var mid = box(probe).top - ink.above / 2 - b.top;
      n.removeChild(probe);
      if (Math.abs(mid - (b.height - 2) / 2) > 1.6) return 'the category\u2019s letters have their middle at ' + mid + ' of ' + (b.height - 2);
    }
    return true;
  }
  function bottomClean() { return !document.querySelector('#silk .sk-pet, #silk .sk-face') || 'something of it stands in the bar at the bottom'; }
  function runTimer(t, ms) { return K.put(t, 'clock', 'timer', { state: 'run', total: ms, end: Date.now() + ms, remain: 0 })['do']('told', function () { KOS.live.soon(); }); }
  function tick(t) { return t['do']('a minute\u2019s look', function () { KOS.live.soon(); }); }

  // ------------------------------------------------------------ its pill in the top bar

  T('Its pill in the top bar: its name, in a word what it wants, a question, news; the tap goes where that is done', function (t) {
    start(t);
    t.home();
    reads(t, 'Pip', 'it wants nothing: its name').ok(stands, 'on Home, in the middle of the bar').ok(bottomClean, 'and the bottom bar is as it always was')
      .tap('$#view > .page:last-child .bar .lv-pal', 'its pill').until(function () { return D.bar() === 'Talk with Pip' || D.bar(); }, 'a tap is a talk', 9000)
      .ok(function () { return !pill() || 'in its own talk it says it too'; }, 'not in its own pages')
      .back().until(function () { return KOS.shell.current === null || KOS.shell.current; }, 'Back is Home', 6000);
    U.each([['food', 'Hungry', 4], ['clean', 'A wash', 4], ['fun', 'A game', 4], ['close', 'A cuddle', 4]], function (w) {
      shape(t, 'it wants: ' + w[1], function (v, now) { well(v, now); v[w[0]] = w[2]; });
      fresh(t);
      reads(t, w[1], w[1]).ok(stands, w[1] + ': in its place');
    });
    t.tap('$#view > .page:last-child .bar .lv-pal', 'its pill').until(function () { return !!document.querySelector('#view .pt-room') || D.bar(); }, 'what it wants done is done in its room', 9000)
      .ok(function () { return !pill() || 'the pill in its own room'; }, 'and there is no pill in there');
    shape(t, 'well again', well);
    // its question of the day, until it is answered
    clock(t, { tips: true });
    t.home();
    fresh(t);
    reads(t, 'A question', 'its question of the day').ok(function () { return pill().getAttribute('aria-label') === 'Pip: A question' || pill().getAttribute('aria-label'); }, 'its name is said with it')
      .tap('$#view > .page:last-child .bar .lv-pal', 'its pill').until(function () { return !!document.querySelector('.ptk-not') || D.bar(); }, 'and there it asks', 9000)
      .tap('Not now').until(function () { return document.querySelectorAll('.ptk-chat .msg').length === 3; }, 'put off', 9000).home();
    fresh(t);
    t.until(function () { return says() === 'Pip' || says() === 'News' || says(); }, 'and it asks no more today', 8000);
    end(t);
  });

  T('Its pill in every app, beside a timer, and with less and less room: word, face, nothing; the timer\u2019s tap stays the timer\u2019s', function (t) {
    start(t);
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 4; });
    fresh(t);
    runTimer(t, 30 * MIN - 2000);
    t.home();
    reads(t, 'Hungry', 'beside the timer').ok(function () { return ST.norm(timer().textContent) === '30 min' || ST.norm(timer().textContent); }, 'which counts nobody but itself')
      .ok(stands, 'both in the middle, evenly')
      .tap('$#view > .page:last-child .bar .lv', 'the timer').until(function () { return KOS.shell.current === 'clock' || KOS.shell.current; }, 'its tap opens the timer, no list', 6000);
    U.each([[1, false, 'sans'], [1, false, 'serif'], [1.4, true, 'sans'], [1.4, true, 'mono']], function (l) {
      K.set(t, { textScale: l[0], bigTargets: l[1], font: l[2] });
      U.each([null, 'notes', 'settings', 'todo', 'calendar', 'weather', 'habits'], function (id) {
        var where = l[2] + ' at ' + l[0] * 100 + ' %, ' + (id || 'Home');
        if (id) t.launch(id); else t.home();
        t.wait(350).ok(function () {
          var tab = box(bar().querySelector('.bar-tab')), r = box(bar().querySelector('.bar-r'));
          if (r.width && tab.right > r.left + 1) return 'the title ends at ' + tab.right + ', what follows begins at ' + r.left;
          return !pill() || stands();
        }, where + ': whole and even, or not there');
      });
    });
    K.set(t, HOME);
    K.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
    tick(t);
    // (Calendar's bar has little room: its face alone, and a tap on that is as good)
    t.launch('calendar').wait(350).ok(function () { return says() === 'its face' || says() === 'Hungry' || says(); }, 'Calendar: at least its face').home();
    end(t);
  }, { timeout: 240000 });

  T('No pill for an egg, for nobody, behind the App lock, with it on Quiet, out or hiding, or with its switch off; asleep its eyes are shut', function (t) {
    start(t, { warm: 1 });
    t.home();
    reads(t, 'nothing', 'an egg says nothing');
    given(t, null); fresh(t);
    reads(t, 'nothing', 'nobody');
    given(t, { kind: 'cat', name: 'Tom', out: true }); fresh(t);
    reads(t, 'Tom', 'it is there')
      .ok(function () { return drawn(pill()) === (function (d) { d.innerHTML = KOS.icon('pet'); return drawn(d); })(document.createElement('div')) || 'another face: ' + drawn(pill()); }, 'with its own face');
    shape(t, 'late at night, long unseen', function (v, now) { well(v, now); v.seen = v.touched = now - 3 * 3600000; }, '23:30'); fresh(t);
    t.until(function () { return says() === 'Tom' && pill().querySelectorAll('circle.f').length === 0 && pill().innerHTML.indexOf('q1.') > 0 || says() + ', ' + (pill() ? pill().querySelectorAll('circle.f').length + ' eyes open' : ''); }, 'asleep: its name, its eyes shut', 8000);
    shape(t, 'at noon', well, '12:00'); fresh(t);
    t.until(function () { return says() === 'Tom' && pill().querySelectorAll('circle.f').length === 2 || says(); }, 'awake', 8000);
    K.set(t, { pet: { quiet: true } }); reads(t, 'nothing', 'Quiet: not here');
    K.set(t, { pet: { quiet: false } }); fresh(t); reads(t, 'Tom', 'and back');
    K.set(t, { live: { companion: false } }); reads(t, 'nothing', 'its switch off');
    K.set(t, { live: { companion: true } }); reads(t, 'Tom', 'and on');
    locked(t, true); reads(t, 'nothing', 'behind the App lock nobody is named');
    locked(t, false); fresh(t); reads(t, 'Tom', 'and back again');
    // (it hides in an app: a pill that says its name is no hiding)
    t.step('it hides', function (done) { var real = KOS.pet.pal, g = KOS.pet.peek(), was = g.hiding; g.hiding = true; var p = KOS.pet.pal(); g.hiding = was; done(p === null && real() ? null : 'it gives itself away'); });
    // the eyes of all ten are found and shut
    t.ok(function () {
      var was = KOS.face.now().replace('pet-', ''), bad = [], open = /<circle cx="[\d.]+" cy="([\d.]+)" r="[\d.]+" class="f"\/><circle cx="[\d.]+" cy="\1" /g;
      U.each(['owl', 'fox', 'blot', 'cat', 'hedgehog', 'tortoise', 'worm', 'bird', 'hamster', 'rabbit'], function (k) {
        KOS.face.wear(k);
        var a = KOS.icon('pet'), b = KOS.face.asleep(), lids = (b.match(/q[\d.]+ 1\.3 /g) || []).length, left = (b.match(open) || []).length;
        if (a === b || lids !== 2 || left > (k === 'worm' ? 1 : 0)) bad.push(k + ' (' + lids + ' lids)');
      });
      KOS.face.wear(was);
      return !bad.length || bad.join(', ');
    }, 'and so with all ten of them');
    end(t);
  });

  // ------------------------------------------------------------ over a widget's edge

  T('Its head looks over the lower edge of a widget now and then: where there is room, never its own widget, and not asleep or on Quiet', function (t) {
    function peek() { return document.querySelector('#view .page.home .w-peek'); }
    function at(t2, slot) { return t2['do']('at another time of the hour', function () { KOS.pet.overEdge(document.querySelector('#view .page.home .widgets'), slot); }); }
    start(t);
    t.home();
    at(t, 0);
    t.until(function () { return !!peek() && !!peek().querySelector('svg') || 'no head'; }, 'there it is', 8000)
      .ok(function () {
        var w = document.querySelector('#view .page.home .widget[data-widget="' + peek().getAttribute('data-on').split('|')[0] + '"]');
        if (!w) return 'over no widget: ' + peek().getAttribute('data-on');
        var a = box(peek()), b = box(w);
        if (Math.abs(a.bottom - (b.bottom - 2)) > 1.6) return 'its head ends at ' + a.bottom + ', the edge is at ' + (b.bottom - 2);
        if (a.right > b.right - 2 || a.left < b.left || a.top < b.top) return 'it stands outside the widget';
        var bad = '';
        U.each(w.querySelectorAll('.w-sub, .w-value'), function (e) {
          var r = document.createRange();
          r.selectNodeContents(e);
          U.each(r.getClientRects(), function (q) { if (q.width > 0 && q.right > a.left && q.left < a.right && q.bottom > a.top) bad = '\u201c' + ST.norm(e.textContent) + '\u201d is behind it'; });
        });
        return !bad || bad;
      }, 'on the edge, inside its widget, over no word')
      .ok(function () { return /looks over the edge$/.test(peek().getAttribute('aria-label')) || peek().getAttribute('aria-label'); }, 'and it is said what it is');
    at(t, -1);
    t.until(function () { return !peek() || 'still there'; }, 'one time in three it is elsewhere', 6000);
    at(t, 1);
    t.until(function () { return !!peek(); }, 'back', 6000);
    K.set(t, { pet: { peek: false } }); at(t, 1);
    t.until(function () { return !peek() || 'with its switch off'; }, 'its switch off', 6000);
    K.set(t, { pet: { peek: true, quiet: true } }); at(t, 1);
    t.until(function () { return !peek() || 'on Quiet'; }, 'Quiet', 6000);
    K.set(t, { pet: { quiet: false }, homeWidgetIds: ['pet'] });
    t.home(); fresh(t); at(t, 1);
    t.wait(400).ok(function () { return !peek() || 'over its own widget'; }, 'it is in its own widget already');
    K.set(t, { homeWidgetIds: ['weather', 'agenda', 'tasks'] });
    shape(t, 'asleep', function (v, now) { well(v, now); v.seen = v.touched = now - 3 * 3600000; }, '23:30');
    t.home(); fresh(t); at(t, 1);
    t.wait(400).ok(function () { return !peek() || 'in its sleep'; }, 'asleep it looks over nothing');
    end(t);
  });

  // ------------------------------------------------------------ Today, the Journal, Our story

  T('On Today: what is new first, and its question in a row of its own, which opens the talk', function (t) {
    start(t);
    function row() { return ST.layer().querySelector('[data-kind="its question"]'); }
    t.launch('today').until(function () { return /Pip/.test(ST.textIn()) || 'nothing of it'; }, 'its row', 9000).ok(function () { return !row() || 'a question with nothing to ask'; }, 'no question: no row');
    clock(t, { tips: true });
    fresh(t);
    t.launch('today').until(function () { return !!row() || 'no row for its question'; }, 'its question', 9000)
      .ok(function () { return /\?$/.test(ST.norm(row().querySelector('.r-title').textContent)) && ST.norm(row().querySelector('.r-sub').textContent) === 'Pip would like to know' || ST.norm(row().textContent); }, 'the question, and whose it is')
      .tap('$[data-kind="its question"]', 'the question').until(function () { return !!document.querySelector('.ptk-not') || D.bar(); }, 'the talk, with the question', 9000)
      .tap('Don\u2019t ask that').until(function () { return document.querySelectorAll('.ptk-chat .msg').length === 3; }, 'never', 9000)
      .back().until(function () { return KOS.shell.current === 'today' || KOS.shell.current; }, 'Back is Today', 6000);
    fresh(t);
    t.launch('today').until(function () { return !row() || 'still asked'; }, 'and it is gone there', 9000);
    // told of a hard day: the morning after it says so, first
    shape(t, 'yesterday was hard', function (v, now) { well(v, now); v.hardDay = U.ymd(new Date(now)); });
    clock(t, { add: DAY });
    shape(t, 'well', well, '14:00');
    fresh(t);
    t.launch('today').until(function () { return /Yesterday was a hard day\. I am here today, too\.|A new day\. I hope it is a lighter one\./.test(ST.textIn()) || ST.textIn().slice(0, 300); }, 'the morning after a hard day', 9000);
    end(t);
  });

  T('Its room, its talk, what it knows, our story: opened and left again and again, none is held', function (t) {
    start(t);
    ST.nobodyStays(t, [['its room', 'pet'], ['its talk', 'pet', { page: 'talk' }], ['what it knows', 'pet', { page: 'knows' }], ['our story', 'pet', { page: 'story' }],
      ['the books read together', 'pet', { page: 'reading' }], ['the garden', 'pet', { page: 'garden' }], ['its switches', 'settings', { section: 'companion', only: true }],
      ['what it looks at', 'settings', { section: 'petlooks', only: true }]]);
    end(t);
  }, { timeout: 180000 });
  T('Its note in the Journal: beside what was written, thrown away for good, and none with its switch off', function (t) {
    function note() { return ST.layer().querySelector('.jr-note'); }
    var TEXT = 'You told me it was hard today. I am glad that you told me.';
    start(t);
    K.put(t, 'journal', 'entries', {});
    t.step('a note on today', function (done) {
      KOS.api('PUT', '/api/kv/pet/life', JSON.stringify({ begun: true, notes: [{ day: U.ymd(KOS.time.now()), kind: 'hard', text: TEXT }] }), function (e) { done(e ? e.message : null); }, { raw: true });
    });
    t.launch('journal').until(function () { return !!note() || 'no note'; }, 'the note', 9000)
      .ok(function () { return ST.norm(note().textContent) === ST.norm('A note from Pip' + TEXT) || ST.norm(note().textContent); }, 'whose it is, and what it says')
      .ok(function () {
        var i = box(note().querySelector('.jr-q')), w = box(note().querySelector('.jr-pt')), n = box(note());
        return w.right <= n.right && i.left >= n.left && w.left > i.left || 'its words from ' + w.left + ' to ' + w.right + ' in ' + n.left + ' to ' + n.right;
      }, 'its words inside its frame')
      // (with nothing written there was an empty line between them, for the word "Saved": three times the gap, 30 Dec 2026)
      .ok(function () {
        var d = ST.layer(), q = box(d.querySelector('.jr-prompt')), w = box(d.querySelector('.jr-text')), a = w.top - q.bottom, b = box(note()).top - w.bottom;
        return Math.abs(a - b) <= ST.near(1.6) || a + ' px above the writing, ' + b + ' px below it';
      }, 'as far from the writing as the question above it is')
      .api('GET', '/api/kv/journal/entries', null, function (d) { return JSON.stringify(d || {}).indexOf('glad that you') < 0 || 'it wrote into the journal itself'; })
      .tap('$.jr-note', 'the note').see('Throw the note away?').tap('Cancel').noOverlay().ok(function () { return !!note(); }, 'left: it is there')
      .tap('$.jr-note', 'the note').tap('Throw it away').until(function () { return !note() || 'still there'; }, 'gone', 8000)
      .home().launch('journal').wait(700).ok(function () { return !note() || 'it came back'; }, 'for good')
      .api('POST', '/api/pet/note', { day: '2020-01-01' }, function (d, st) { return st === 404 || st + ''; });
    t.step('another note', function (done) {
      KOS.api('PUT', '/api/kv/pet/life', JSON.stringify({ begun: true, notes: [{ day: U.ymd(KOS.time.now()), kind: 'hard', text: TEXT }] }), function (e) { done(e ? e.message : null); }, { raw: true });
    });
    K.set(t, { pet: { notes: false } });
    t.home().launch('journal').wait(700).ok(function () { return !note() || 'with its switch off'; }, 'its switch off: none');
    K.set(t, { pet: { notes: true, quiet: true } });
    t.home().launch('journal').wait(700).ok(function () { return !note() || 'on Quiet'; }, 'Quiet: none');
    end(t);
  });

  T('Our story: from the first day on, the days that counted, how well it knows you, and Try again when it doesn\u2019t open', function (t) {
    function days() { return ST.layer().querySelectorAll('.pt-st'); }
    start(t, { out: true });
    t.home().launch('pet', { page: 'story' }).until(function () { return days().length >= 1 || days().length + ' days'; }, 'its first day', 9000)
      .ok(function () { return D.bar() === 'Our story Day 1' || D.bar(); }, 'day 1');
    var n = 0;
    clock(t, { add: 40 * DAY });
    shape(t, 'forty days on', well);
    t.home().launch('pet').tap('Its book').tap(/^Our story/)
      .until(function () { return D.bar() === 'Our story Day 41' || D.bar(); }, 'from its book', 9000)
      .ok(function () { n = days().length; return n >= 2 || n + ' days'; }, 'more has happened')
      .ok(function () {
        // one line down the left, its dots under one another, the last one without a line after it
        var l = days(), x = box(l[0]).left, i;
        for (i = 1; i < l.length; i++) {
          if (Math.abs(box(l[i]).left - x) > 0.6) return 'day ' + i + ' begins at ' + box(l[i]).left + ', the first at ' + x;
          if (Math.abs(box(l[i]).top - box(l[i - 1]).bottom) > 1) return 'between two days: ' + (box(l[i]).top - box(l[i - 1]).bottom) + ' px';
        }
        return window.getComputedStyle(l[l.length - 1], ':after').display === 'none' || 'the line goes on after the last day';
      }, 'one line, even')
      .see('How well I know you').see('So far').tap('Today').until(function () { return /What I know/.test(D.bar()) || D.bar(); }, 'what it knows today is one tap away', 9000)
      .back().until(function () { return /^Our story/.test(D.bar()) || D.bar(); }, 'and back', 9000);
    K.fake(t, '/api/pet/story', 'No answer from the kernel');
    t.home().launch('pet', { page: 'story' }).see('The page didn\u2019t open');
    K.unfake(t);
    t.tap('Try again').until(function () { return days().length === n || days().length + ' days'; }, 'there it is', 9000);
    end(t);
  });

  // ------------------------------------------------------------ beside the clock

  T('Beside the clock: the time over its own day; its picture is a talk, anywhere else leaves; and on the charger instead of the desk clock', function (t) {
    function stand() { return document.querySelector('.standby.sb-pet'); }
    function there() { var p = stand() && stand().querySelector('.sb-pic svg'); return !!p && ST.norm(stand().querySelector('.sb-says').textContent).length > 5 || 'no picture'; }
    start(t);
    t.home().launch('pet').tap('Its places').tap(/^Beside the clock/).until(there, 'it is beside the clock', 9000)
      .ok(function () { return ST.norm(stand().querySelector('.sb-time').textContent) === ST.norm(KOS.time.clock()) || ST.norm(stand().querySelector('.sb-time').textContent); }, 'the time')
      .ok(function () {
        // (the drawing's own height: the Kindle's old browser gives for a drawing's rectangle only what is painted in it)
        var p = stand().querySelector('.sb-pic'), cs = window.getComputedStyle(p.querySelector('svg')), a = { width: parseFloat(cs.width), height: parseFloat(cs.height) }, b = box(p), say = box(stand().querySelector('.sb-says')), hint = box(stand().querySelector('.sb-hint')), all = box(stand());
        if (Math.abs(a.width - p.clientWidth) > 1 || Math.abs(a.height - p.clientHeight) > 1) return 'the picture is ' + a.width + ' x ' + a.height + ' in ' + p.clientWidth + ' x ' + p.clientHeight;
        if (Math.abs((b.left - all.left) - (all.right - b.right)) > 1.1) return 'beside the picture: ' + (b.left - all.left) + ' and ' + (all.right - b.right);
        if (say.top < b.bottom || say.bottom > hint.top + 1) return 'its line stands from ' + say.top + ' to ' + say.bottom + ', between ' + b.bottom + ' and ' + hint.top;
        return hint.bottom <= all.bottom || 'the last line runs out of the screen';
      }, 'its picture whole and in the middle, its line under it, all on the screen')
      .ok(function () { return ST.norm(stand().querySelector('.sb-hint').textContent) === 'Tap Pip to talk, anywhere else to leave' || stand().querySelector('.sb-hint').textContent; }, 'what a tap does')
      .tap('$.standby .sb-pic', 'its picture').until(function () { return !stand() && D.bar() === 'Talk with Pip' || D.bar(); }, 'a talk with it', 9000)
      .home()['do']('beside the clock again', function () { KOS.standby.show('pet'); }).until(there, 'there', 9000)
      .tap('$.standby .sb-time', 'the time').until(function () { return !stand() || 'still there'; }, 'a tap anywhere else leaves', 6000);
    // instead of the desk clock, when that is chosen (offered once something stands there at all)
    K.set(t, { standby: { on: true, show: 'clock' } });
    t.launch('settings', { section: 'display', only: true });
    K.pick(t, 'Companion, as what stands there', function () { var out = null; U.each(ST.layer().querySelectorAll('.seg button'), function (b) { if (ST.norm(b.textContent) === 'Companion') out = b; }); return out; });
    t.setting('standby.show', function (v) { return v === 'pet' || v; })
      .see('your companion living its day under it')
      .home()['do']('the Kindle stands on its charger', function () { KOS.standby.show(); }).until(there, 'its day under the time', 9000)
      .ok(function () { return KOS.standby.pet() === true; }, 'it is the pet\u2019s')
      ['do']('left', function () { stand().click(); }).until(function () { return !stand(); }, 'left', 6000);
    K.set(t, { pet: { quiet: true } });
    t['do']('on Quiet', function () { KOS.standby.show(); }).until(function () { return !!document.querySelector('.standby') && !stand() || 'it is there on Quiet'; }, 'on Quiet it is the desk clock', 9000)
      ['do']('left', function () { document.querySelector('.standby').click(); }).until(function () { return !document.querySelector('.standby'); }, 'left', 6000);
    K.set(t, { pet: { quiet: false } });
    K.fake(t, '/api/pet/company', 'No answer from the kernel');
    t['do']('the kernel doesn\u2019t answer', function () { KOS.standby.show('pet'); }).until(function () { return !!stand() && ST.norm(stand().querySelector('.sb-says').textContent) === 'No answer from the kernel' || 'nothing said'; }, 'the time all the same, and what is wrong', 9000)
      .ok(function () { return ST.norm(stand().querySelector('.sb-hint').textContent) === 'Tap to leave' || stand().querySelector('.sb-hint').textContent; }, 'and the way out')
      .tap('$.standby .sb-pic', 'the empty frame').until(function () { return !stand() && KOS.shell.current === null || KOS.shell.current; }, 'left, for no talk', 6000);
    K.unfake(t);
    K.fake(t, '/api/pet/company', 'There is no companion yet.');
    t['do']('it has moved away meanwhile', function () { KOS.standby.show('pet'); }).until(function () { return !stand() || 'an empty room stands there'; }, 'no empty room beside the clock', 6000);
    K.unfake(t);
    // at the largest text all of it is on the screen as well
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif', theme: 'ink' });
    t['do']('large, serif, on Ink', function () { KOS.standby.show('pet'); }).until(there, 'there', 9000)
      .ok(function () {
        var s = box(stand().querySelector('.sb-says')), hint = box(stand().querySelector('.sb-hint')), p = box(stand().querySelector('.sb-pic'));
        return s.top >= p.bottom && s.bottom <= hint.top + 1 && hint.bottom <= box(stand()).bottom && U.hasClass(stand(), 'dark') || 'picture to ' + p.bottom + ', its line ' + s.top + ' to ' + s.bottom + ', the last line ' + hint.top + ' to ' + hint.bottom;
      }, 'nothing over anything')
      ['do']('left', function () { stand().click(); });
    end(t);
  });

  // ------------------------------------------------------------ what it makes of somebody in a book

  T('Beside the clock its line never ends in a word alone: at the biggest text, in every font', function (t) {
    function stand() { return document.querySelector('.standby.sb-pet'); }
    start(t);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 1, at: '14:00' });
    var broken = 0;
    U.each(['sans', 'serif', 'mono'], function (f) {
      K.set(t, { textScale: 1.4, bigTargets: true, font: f });
      t.home()['do']('beside the clock in ' + f, function () { KOS.standby.show('pet'); })
        .until(function () { var p = stand() && stand().querySelector('.sb-pic svg'); return !!p && ST.norm(stand().querySelector('.sb-says').textContent).length > 5 || 'no picture'; }, f + ': there', 9000)
        .ok(function () {
          var n = stand().querySelector('.sb-says').lastChild, s = n && n.nodeType === 3 ? n.nodeValue : '', r = document.createRange(), m = /(\S+)([\s\u00A0]+)(\S+)$/.exec(s), a, z, one;
          if (!m) return 'its line is \u201c' + s + '\u201d';
          r.setStart(n, m.index); r.setEnd(n, m.index + 1); a = r.getBoundingClientRect();
          r.setStart(n, s.length - m[3].length); r.setEnd(n, s.length - m[3].length + 1); z = r.getBoundingClientRect();
          r.setStart(n, 0); r.setEnd(n, 1); one = r.getBoundingClientRect();
          if (z.top - one.top > 3) broken++;
          return Math.abs(a.top - z.top) < 3 || '\u201c' + m[3] + '\u201d stands alone under \u201c' + s + '\u201d';
        }, f + ': the last two words of its line stand together')
        ['do']('left', function () { stand().click(); }).until(function () { return !stand(); }, 'left', 6000);
    });
    t.ok(function () { return broken > 0 || 'no line was long enough to break'; }, 'and one of them did go over two lines');
    end(t);
  });

  T('At a chapter\u2019s end it says what it makes of somebody in the book, stays with it, and tells it on Reading together', function (t) {
    var BOOK = 'documents/.selftest/Story.epub';
    start(t);
    K.set(t, { pet: { foot: true } }); // (its words under a page have a switch of their own)
    t.ok(function () {
      var n = KOS.pet.names, five = 'then Marlow came, and Marlow sat, for Marlow knew that Marlow would, and Marlow slept, and Marlow woke. ';
      if (n(five) !== 'Marlow') return 'five times named: \u201c' + n(five) + '\u201d';
      if (n('then Marlow came, and Marlow sat.') !== '') return 'twice is too little: ' + n('then Marlow came, and Marlow sat.');
      if (n('Marlow came. Marlow sat. Marlow went. Marlow slept. Marlow woke. Marlow ate.') !== '') return 'a first word is no name';
      if (n('on Monday, on Monday, on Monday, on Monday, on Monday, on Monday.') !== '') return 'a day is nobody';
      return n('') === '' && n(null) === '' || 'nothing has a name';
    }, 'who is named: in the middle of a sentence, five times, and no day of the week')
      .step('its opinion of Marlow', function (done) {
        var first = '';
        KOS.pet.mind(BOOK, 'Marlow', false, function (a) {
          first = a;
          if (!/Marlow/.test(a)) return done('it says \u201c' + a + '\u201d');
          KOS.pet.mind(BOOK, 'Marlow', false, function (b) {
            // (what it thinks of somebody it goes on thinking, in other words)
            var same = [[/trust/, /still don.t trust/], [/^I like/, /again\. Good/], [/up to/, /still wonder/], [/follow/, /Still with/], [/keep an eye/, /eye is still/]].some(function (p) { return p[0].test(first) && p[1].test(b); });
            done(same ? null : '\u201c' + first + '\u201d, and a moment later \u201c' + b + '\u201d');
          });
        });
      })
      .api('GET', '/api/pet/minds?path=' + encodeURIComponent(BOOK), null, function (d) { return d && d.minds.length === 1 && d.minds[0].name === 'Marlow' || JSON.stringify(d); })
      .api('POST', '/api/pet/minds', { path: BOOK, name: '' }, function (d, st) { return st === 400 || st + ''; });
    // in the book itself: a page before the chapter's end it thinks, on the last page it says it
    t['do']('the names of the book, as if somebody were named five times', function () { P.names = KOS.pet.names; KOS.pet.names = function () { return 'Marlow'; }; })
      .launch('library', { open: { path: BOOK, title: 'Self-test People' } })
      .until(function () { var r = KOS.reader.page && KOS.reader.page.reader; return !!r && r.at().parts === 3 && r.at().pages > 0 || 'not open'; }, 'the book opens', 15000)
      .wait(600);
    var seen = [];
    U.each([0, 1], function (n) {
      t['do']('to the last page of chapter ' + (n + 1), function () { KOS.reader.page.reader.go(n, function (f) { return f.pages.length - 1; }); })
        .wait(1200)['do']('away and back, as one who looks something up', function () { KOS.reader.page.reader.go(n, function () { return 0; }); }).wait(500)
        ['do']('its last page', function () { KOS.reader.page.reader.go(n, function (f) { return f.pages.length - 1; }); }).wait(900)
        .step('what the foot says', function (done) { var e = KOS.reader.page.el.querySelector('.rd-ch'); seen.push(ST.norm(e.textContent)); done(); });
    });
    t.ok(function () { return /Marlow/.test(seen.join(' / ')) || seen.join(' / '); }, 'one of two chapters ends with it')
      ['do']('the names as they are found', function () { KOS.pet.names = P.names; });
    t.home();
    end(t);
  }, { after: function () { if (P.names) KOS.pet.names = P.names; } });

  // ------------------------------------------------------------ what it knows, what it may look at, and its switches

  T('What I know in groups: people, likes, books, days; one struck out, and all it was told forgotten at once', function (t) {
    function groups() { var out = []; U.each(ST.layer().querySelectorAll('[data-group]'), function (g) { out.push(g.getAttribute('data-group') + ' ' + g.getAttribute('data-rows')); }); return out.join(', '); }
    start(t);
    U.each(['My sister is called Ana', 'My brother is called Rui', 'I love liquorice', 'My favourite author is Le Guin', 'I work as a nurse'], function (x) {
      t.api('POST', '/api/pet/knows', { tell: x }, function (d, st) { return st === 200 || st + ''; });
    });
    t.home().launch('pet', { page: 'knows' }).until(function () { return groups().replace(/, Noticed \d+$/, '') === 'People 2, Likes and dislikes 1, Work 1, Books 1' || groups(); }, 'each in its group', 9000)
      .tap(/My brother is called Rui/).see('Strike it out?').tap('Strike out').until(function () { return /^People 1, /.test(groups()) || groups(); }, 'one struck out', 9000)
      .tap('Forget all you told it').see('Forget all of it?').tap('Cancel').noOverlay().ok(function () { return /^People 1, /.test(groups()) || groups(); }, 'left: all there')
      .tap('Forget all you told it').tap('Forget it').until(function () { return !/People|Likes|Work|Books/.test(groups()) || groups(); }, 'all of it gone', 9000)
      .ok(function () { return !ST.find('Forget all you told it') || 'nothing left to forget, and still offered'; }, 'and nothing more to forget')
      .api('GET', '/api/pet/knows', null, function (d) { return d && d.told.length === 0 || JSON.stringify(d.told); })
      .tap('What it looks at').until(function () { return D.bar() === 'What it looks at' || D.bar(); }, 'what it learns from is one tap away', 9000);
    end(t);
  });

  T('Settings: what it looks at (your notes and your journal off until you want it), and where it is beside you, a switch each', function (t) {
    function sw(title) { var r = K.row(title); return r && r.querySelector('.switch'); }
    function flip(title) { return K.pick(t, 'the switch of ' + title, function () { return sw(title); }); }
    start(t);
    t.home().launch('settings', { section: 'petlooks', only: true })
      .until(function () { return K.titles().join(',') === 'Reading,Habits,Focus,To-Do,Calendar,Games,Notes,Journal' || K.titles().join(','); }, 'eight things', 9000);
    U.each([['Reading', 'reading', true], ['Habits', 'habits', true], ['Focus', 'focus', true], ['To-Do', 'tasks', true], ['Calendar', 'calendar', true], ['Games', 'games', true], ['Notes', 'notes', false], ['Journal', 'journal', false]], function (s) {
      t.ok(function () { return D.on(sw(s[0])) === s[2] || s[0] + ' stands on ' + D.on(sw(s[0])); }, s[0] + (s[2] ? ' is on' : ' is off'));
      flip(s[0]).setting('pet.sees.' + s[1], function (v) { return v === !s[2] || v + ''; });
      flip(s[0]).setting('pet.sees.' + s[1], function (v) { return v === s[2] || v + ''; });
    });
    t.back().home().launch('settings').tap('Companion').see('What it looks at').see('6 of 8').see('Beside you');
    U.each([['Its question of the day', 'pet.asks'], ['In the top bar', 'live.companion'], ['On Home', 'pet.peek'], ['On the lock screen', 'pet.clock'], ['Notes in the Journal', 'pet.notes']], function (s) {
      t.ok(function () { return D.on(sw(s[0])) === true || s[0] + ' is off'; }, s[0] + ' is on');
      flip(s[0]).setting(s[1], function (v) { return v === false || v + ''; });
      flip(s[0]).setting(s[1], function (v) { return v === true || v + ''; });
    });
    t.tap('Beside the clock on the charger').until(function () { return D.bar() === 'Display & refresh' || D.bar(); }, 'where that is chosen', 9000);
    // the same switch of its pill stands with the other pills
    t.home().launch('settings', { section: 'live', only: true });
    flip('Your companion').setting('live.companion', function (v) { return v === false || v + ''; });
    reads(t, 'nothing', 'its pill is gone from that page at once');
    flip('Your companion').setting('live.companion', function (v) { return v === true || v + ''; });
    reads(t, 'Pip', 'and there again');
    end(t);
  });
})();

/* Companion (pet.js, kernel/pet.go, petdraw.go): the pet that lives on the
 * Kindle. Here its coming and its room: nobody yet and the ten to choose from,
 * each one in large, a name (none, only spaces, the longest), the egg warmed
 * by its button and by itself until it opens, the hello, a stroke and the calm
 * after it, growing by the clock (baby to wise), night and day in its window,
 * About, Rename, Say goodbye (asked twice, left at either), what the kernel
 * refuses, a kernel that doesn't answer, a page left while its answer is on
 * the way, and the last animal reached at the biggest text, by finger and page
 * by page. What is done for it (food, a bath, a game, its bed, its album) is
 * the next file's: 65-petcare.js.
 *
 * The pet's clock is the kernel's: /api/pet/clock moves it (a sandbox and the
 * simulator only; a real Kindle answers 404). Every test puts it back.
 * Not checked here: the pixels of a picture (kernel/pet_test.go, the sweeps,
 * and the Kindle's own pictures).
 *
 * Also defines ST.pet, what both of its suites share.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily;
  var T = function (name, fn, o) { ST.test('Companion', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var P = ST.pet = {};
  var DAY = P.DAY = 86400000;
  var KINDS = [['owl', 'Owl'], ['fox', 'Fox'], ['blot', 'Ink drop'], ['cat', 'Cat'], ['hedgehog', 'Hedgehog'], ['tortoise', 'Tortoise'],
    ['worm', 'Bookworm'], ['bird', 'Songbird'], ['hamster', 'Hamster'], ['rabbit', 'Rabbit']];
  function calm(n) { return new RegExp('^(' + n + ' looks at you\\.|' + n + ' is here, and listens\\.|' + n + ' hums a little\\.|' + n + ' waits to see what you do next\\.)$'); }
  function late(n) { return new RegExp('^(It is night, and ' + n + ' is still up with you\\.|' + n + ' blinks at the dark window\\.|' + n + ' yawns\\. Bedtime\\?)$'); }
  function nice(n) { return new RegExp('^(' + n + ' likes that\\.|' + n + ' leans into your hand\\.|That was nice: ' + n + ' is glad\\.)$'); }

  function room() { return document.querySelector('#view .pt-room'); }
  function is(name) { var r = room(); return r ? r.getAttribute('data-' + name) : null; }
  function pic() { var r = room(); return r && r.kosPicture || ''; }
  function said() { var e = document.querySelector('#view .pt-line'); return e ? ST.norm(e.textContent) : ''; }
  function tiles() { return document.querySelectorAll('#view .pt-tile'); }
  function sheet() { return document.querySelector('#overlay .sheet'); }
  function rows() {
    var out = {}, s = sheet();
    U.each(s ? s.querySelectorAll('.row') : [], function (r) {
      var a = r.querySelector('.r-title'), b = r.querySelector('.r-end');
      if (a) out[ST.norm(a.textContent)] = b ? ST.norm(b.textContent) : '';
    });
    return out;
  }
  // the lines of the menu on top: {label: what stands under it, _: the labels in their order}
  function menu() {
    var out = {}, order = [], s = sheet();
    U.each(s ? s.querySelectorAll('.menu-item') : [], function (m) {
      var b = m.querySelector('b'), sm = m.querySelector('small');
      if (b) { out[ST.norm(b.textContent)] = sm ? ST.norm(sm.textContent) : ''; order.push(ST.norm(b.textContent)); }
    });
    out._ = order.join(',');
    return out;
  }
  function field() { return document.querySelector('#overlay .dialog.prompt input'); }
  function wrong() { var e = document.querySelector('#overlay .dialog.prompt p.wrong'); return e ? ST.norm(e.textContent) : ''; }
  // a picture is as large as the inside of its frame: none of its dots is scaled
  function fits(box) {
    var svg = box && box.querySelector('svg');
    if (!svg) return 'no picture in ' + (box ? box.className : 'a frame that is missing');
    var k = KOS.ui.panelRatio(), w = +svg.getAttribute('width') / k, h = +svg.getAttribute('height') / k;
    // (a food's band above its words is wider than its picture: that stands in the middle of it)
    var a = svg.getBoundingClientRect(), b = box.getBoundingClientRect(), band = /pt-fpic/.test(box.className) && box.clientWidth > w && Math.abs((a.left - b.left) - (b.right - a.right)) <= 1.1;
    if (!band && Math.abs(w - box.clientWidth) > 0.01 || Math.abs(h - box.clientHeight) > 0.01) return 'the picture is ' + w + ' x ' + h + ' in a frame of ' + box.clientWidth + ' x ' + box.clientHeight;
    if (parseFloat(svg.style.width) !== w || parseFloat(svg.style.height) !== h) return 'the picture is shown at ' + svg.style.width + ' x ' + svg.style.height + ', not at its own ' + w + ' x ' + h;
    return /transform|<g[ >]/.test(box.innerHTML) ? 'the picture has something scaled in it' : true;
  }
  // what can be done for it, as its tiles say it; a place in its room; one of its levels
  function care() { var out = []; U.each(document.querySelectorAll('#view .pt-care .qs-tile'), function (x) { out.push(x.getAttribute('aria-label')); }); return out.join(','); }
  function spot(id) { return document.querySelector('#view .pt-room .pt-spot[data-spot="' + id + '"]'); }
  function spots() { var out = []; U.each(document.querySelectorAll('#view .pt-room .pt-spot'), function (x) { out.push(x.getAttribute('data-spot')); }); return out.join(','); }
  function level(id) { var c = document.querySelector('#view .pt-need[data-need="' + id + '"]'), b = c && c.querySelector('.meter i'); return b ? parseFloat(b.style.width) : -1; }
  function word(id) { var c = document.querySelector('#view .pt-need[data-need="' + id + '"]'); return c ? c.getAttribute('aria-label') : ''; }

  // Letter by letter, the way the keyboard writes into a field (its longest
  // length holds there; t.type sets the whole text at once, past it).
  function keys(t, text) {
    return t.step('type “' + text + '” key by key', function (done) {
      var el = field();
      if (!el) return done('no field to type into');
      ST.typed(el);
      el.focus();
      for (var i = 0; i < text.length; i++) window.KOSField.apply(el, 'insert', text.charAt(i));
      if (KOS.keyboard && KOS.keyboard.shown()) KOS.keyboard.hide();
      setTimeout(function () { done(); }, 300);
    });
  }

  // the room's page is one screen: nothing of it is under the edge, at any size
  // (asked of what scrolls, the page's .body: until 27 Dec 2026 this looked at
  // the box inside it, which is never higher than itself, and so said yes to
  // a page that scrolled by 37 px at the biggest text with larger targets)
  function whole() {
    var sc = room();
    while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode;
    if (!sc) return 'the room stands in no page';
    return sc.scrollHeight <= sc.clientHeight + 1 + ST.lack() || 'the page is ' + sc.scrollHeight + ' high in a place of ' + sc.clientHeight + ': it scrolls';
  }

  // Every caption and line of small print under a picture in `root` is whole:
  // Is more in a box than it holds? Wider by more than a pixel, or taller by
  // more than a letter's own reach: the Kindle's browser counts what a font's
  // ascent and descent stand over its line as the box's content (its serif at
  // the biggest text: 52 px of "Cap" in a line of 50, nothing cut, 27 Dec
  // 2026; the simulator's says 50). A line too many is twenty times that.
  function cut(el) {
    return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + Math.max(1, Math.round(el.clientHeight / 20));
  }
  P.cut = cut;
  // nothing of it lies outside its box, and no word of it is cut in two where
  // a line ends ("13 October 20", "25": a tile too narrow for a date with its
  // year, where break-word broke the year; the sweep saw it on 27 Dec 2026,
  // this check had looked for what runs over only). want: what must be there.
  function words(root, want) {
    var els = document.querySelectorAll(root + ' .pt-cap, ' + root + ' .pt-sub'), i, all = '', n, re, m, r, a, b;
    if (!els.length) return 'no words under a picture in ' + root;
    for (i = 0; i < els.length; i++) {
      all += '|' + els[i].textContent.replace(/\u00A0/g, ' '); // (a date's day and month are held together)
      if (cut(els[i])) {
        return '\u201c' + els[i].textContent + '\u201d is cut: ' + els[i].scrollWidth + ' x ' + els[i].scrollHeight + ' in ' + els[i].clientWidth + ' x ' + els[i].clientHeight;
      }
      if (els[i].getBoundingClientRect().right > els[i].parentNode.getBoundingClientRect().right + 1) return '\u201c' + els[i].textContent + '\u201d runs out of its tile';
      n = els[i].firstChild;
      if (!n || n.nodeType !== 3 || !document.createRange) continue;
      re = /[A-Za-z0-9\u00C0-\u024F]{2,}/g;
      r = document.createRange();
      while ((m = re.exec(n.nodeValue))) {
        r.setStart(n, m.index); r.setEnd(n, m.index + 1); a = r.getBoundingClientRect();
        r.setStart(n, m.index + m[0].length - 1); r.setEnd(n, m.index + m[0].length); b = r.getBoundingClientRect();
        if (a.height && b.height && b.top > a.bottom - 2) return '\u201c' + m[0] + '\u201d of \u201c' + els[i].textContent + '\u201d is cut in two where its line ends';
      }
    }
    for (i = 0; i < (want || []).length; i++) if (all.indexOf('|' + want[i]) < 0) return 'no \u201c' + want[i] + '\u201d among' + all;
    return true;
  }

  function post(path, body, cb) { KOS.api('POST', path, body, function (err, d, status) { cb(err, d, status); }); }
  // Looked after a moment ago, and well: nothing it wants, nothing on the
  // floor, up and out of the tub. (What it has learnt and become stays.)
  function well(v, now) {
    v.at = v.seen = v.touched = now;
    v.food = v.rest = v.clean = v.fun = v.close = 90;
    U.each(['mess', 'bed', 'tucked', 'nap', 'grumpy', 'missed', 'back', 'due', 'sweets', 'sick', 'sickAt', 'well', 'found', 'cure', 'bath', 'foam', 'bathAt', 'did', 'didUntil', 'say', 'sayUntil', 'glad'], function (k) { delete v[k]; });
  }
  // The pet as the kernel keeps it, changed by fn(state, now): now is its
  // clock's, moved on to `at` o'clock first if that is given.
  function shape(t, what, fn, at) {
    return t.step(what, function (done) {
      post('/api/pet/clock', at ? { at: at } : {}, function (err, c) {
        if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
        KOS.get('/api/kv/pet/state', function (err2, v) {
          if (err2 || !v) return done('no companion to change: ' + (err2 ? err2.message : 'nothing kept'));
          fn(v, c.now);
          KOS.api('PUT', '/api/kv/pet/state', JSON.stringify(v), function (err3) { done(err3 ? 'keeping it: ' + err3.message : null); }, { raw: true });
        });
      });
    });
  }
  // The companion as a test needs it: o is null (nobody), or {kind, name,
  // warm: strokes on its egg, out: true (hatched, its hello over, and well),
  // days, at}.
  // What the line under the room has said lately. A sentence about what was
  // just done stays six seconds of the real clock: a test that comes a moment
  // later (a slow Kindle, a busy computer) has still heard it. heard(text) is true once: what was
  // heard up to it is forgotten, so a sentence of an earlier step never
  // answers for a later one. It listens from the test's beginning (given)
  // and stops by itself when no room has been on the page for a while.
  var lines = [], lineNow = '', ear = null, idle = 0;
  function listen() {
    idle = 0;
    if (ear) return;
    lines = []; lineNow = said();
    ear = setInterval(function () {
      var e = document.querySelector('#view .pt-line'), s = e ? ST.norm(e.textContent) : '';
      if (!e && ++idle > 300) { clearInterval(ear); ear = null; return; }
      if (s === lineNow) return;
      lineNow = s;
      if (s) { lines.push(s); if (lines.length > 12) lines.shift(); }
    }, 100);
  }
  P.heard = function (text) {
    listen();
    for (var i = 0; i < lines.length; i++) if (text instanceof RegExp ? text.test(lines[i]) : lines[i] === text) { lines = lines.slice(i + 1); return true; }
    return false;
  };
  function given(t, o) {
    listen();
    t.step(o ? 'a companion: ' + JSON.stringify(o) : 'no companion yet', function (done) {
      post('/api/pet/do', { what: 'goodbye', sure: true }, function () { // (409 when there is none; for good: nobody of a test's waits in a friend's garden)
        KOS.api('PUT', '/api/kv/petaway/list', '[]', function () {}, { raw: true });
        // (no day is a feast day in a test of something else: it is the same on New Year's Day and on a hundredth day; tidy() puts them back)
        // (nor has it a suggestion to make, which would stand on its Ask page some days and not on others: a test of those asks for them, { tips: true })
        post('/api/pet/clock', { reset: true, at: o && o.at || '12:00', feasts: false, tips: false }, function (err) {
          if (err) return done('the test clock: ' + err.message);
          if (!o) return done();
          post('/api/pet/do', { what: 'choose', kind: o.kind || 'fox', name: o.name || 'Pip' }, function (err2) {
            if (err2) return done('choosing: ' + err2.message);
            var n = o.out ? 6 : (o.warm || 0);
            (function stroke() {
              if (n-- > 0) return post('/api/pet/do', { what: 'stroke' }, function (e) { if (e) return done('a stroke: ' + e.message); stroke(); });
              if (!o.out) return done();
              post('/api/pet/clock', { add: 12000 + (o.days || 0) * DAY }, function (e) {
                if (e) return done('the test clock: ' + e.message);
                // (a look into its room, which is one with a size: it gets its needs, its first picture, and the day's mark on its chart)
                KOS.get('/api/pet?w=984&h=804', function (e2) { done(e2 ? 'a look at it: ' + e2.message : null); });
              });
            })();
          });
        });
      });
    });
    return o && o.out ? shape(t, 'it is well', well) : t;
  }
  function clock(t, body) {
    return t.api('POST', '/api/pet/clock', body, function (d, st) { return st === 200 && !!d && d.now > 0 || 'the test clock answered ' + st; });
  }
  // the clock as the Kindle has it, and nobody: what the next suite finds
  // (the shell is told too, as the app tells it: Find was still "Ask Pip" to the test after this one, on the Kindle, 30 Dec 2026)
  function tidy(t) {
    return t.step('nobody, and the clock as it is', function (done) {
      post('/api/pet/do', { what: 'goodbye', sure: true }, function () {
        KOS.api('PUT', '/api/kv/petaway/list', '[]', function () {
          post('/api/pet/clock', { reset: true }, function () { KOS.pet.changed(); KOS.pet.ask(function () { done(); }); });
        }, { raw: true });
      });
    });
  }
  function back(t) { return t.home().launch('pet'); } // (as somebody who comes back to it)
  function there(t, age, mood) {
    return t.until(function () { return is('age') === age && (!mood || is('mood') === mood) || 'age ' + is('age') + ', mood ' + is('mood') + ': “' + said() + '”'; },
      'it is ' + age + (mood ? ' and ' + mood : ''), 12000);
  }
  var shared = { calm: calm, late: late, nice: nice, room: room, is: is, pic: pic, said: said, tiles: tiles, sheet: sheet, rows: rows, menu: menu, field: field, wrong: wrong, fits: fits,
    care: care, spot: spot, spots: spots, level: level, word: word, keys: keys, whole: whole, words: words, post: post, well: well, shape: shape, given: given, clock: clock, tidy: tidy, back: back, there: there };
  for (var name in shared) if (shared.hasOwnProperty(name)) P[name] = shared[name];

  T('Nobody yet: ten animals to choose from, three to a row, each with its picture', function (t) {
    given(t, null);
    t.launch('pet')
      .see('Who will live on this Kindle with you?')
      .ok(function () { return D.bar() === 'Companion Choose yours' || D.bar() === 'Companion' || 'the title says “' + D.bar() + '”'; }, 'the title says what to do')
      .until(function () { return tiles().length === 10 || tiles().length + ' tiles'; }, 'ten of them', 8000)
      .ok(function () {
        var ts = tiles(), names = [];
        U.each(ts, function (x) { names.push(ST.norm(x.querySelector('.pt-cap').textContent)); });
        return names.join(',') === KINDS.map(function (k) { return k[1]; }).join(',') || 'they are ' + names.join(', ');
      }, 'in their order, by their names')
      .until(function () {
        var ts = tiles();
        for (var i = 0; i < ts.length; i++) { var r = fits(ts[i].querySelector('.pt-pic')); if (r !== true) return ts[i].getAttribute('aria-label') + ': ' + r; }
        return true;
      }, 'each has its picture, as large as its frame', 8000)
      .ok(function () {
        var ts = tiles(), grid = ts[0].parentNode.getBoundingClientRect(), a = ts[0].getBoundingClientRect(), b = ts[1].getBoundingClientRect(), c = ts[2].getBoundingClientRect();
        if (Math.abs(a.left - grid.left) > 0.6 || Math.abs(c.right - grid.right) > 1.1) return 'the row goes from ' + a.left + ' to ' + c.right + ' in ' + grid.left + ' to ' + grid.right;
        if (Math.abs((b.left - a.right) - (c.left - b.right)) > 1.1) return 'the gaps of a row are ' + (b.left - a.right) + ' and ' + (c.left - b.right);
        for (var i = 0; i < ts.length; i++) {
          var r = ts[i].getBoundingClientRect(), col = ts[i % 3].getBoundingClientRect();
          if (Math.abs(r.left - col.left) > 0.6 || Math.abs(r.width - a.width) > 0.6) return ts[i].getAttribute('aria-label') + ' stands at ' + r.left + ', ' + r.width + ' wide; its column at ' + col.left + ', ' + a.width + ' wide';
          if (i >= 3 && Math.abs((r.top - ts[i - 3].getBoundingClientRect().bottom) - (ts[3].getBoundingClientRect().top - a.bottom)) > 1.1) return 'the gap above ' + ts[i].getAttribute('aria-label') + ' is another one';
        }
        return true;
      }, 'three to a row: the same widths, the same gaps, edge to edge')
      .api('GET', '/api/pet', null, function (d) { return d && d.pet === null && !d.picture && d.next > 0 || JSON.stringify(d).slice(0, 200); })
      .kv('pet', 'state', function (v) { return v === null || v === undefined || JSON.stringify(v); });
    tidy(t);
  });

  T('Each animal in large: its picture, what it is like, and the way on', function (t) {
    given(t, null);
    t.launch('pet').until(function () { return tiles().length === 10; }, 'the ten', 8000);
    t.api('GET', '/api/pet/kinds', null, function (list) {
      if (!(list instanceof Array) || list.length !== 10) return 'the kinds: ' + JSON.stringify(list).slice(0, 200);
      for (var i = 0; i < list.length; i++) {
        if (list[i].id !== KINDS[i][0] || !list[i].line || list[i].picture) return 'kind ' + i + ': ' + JSON.stringify(list[i]).slice(0, 200);
        KINDS[i][2] = list[i].name;
        KINDS[i][3] = list[i].line;
      }
      return true;
    });
    U.each(KINDS, function (k) {
      t.tap(k[1])
        .until(function () { var s = sheet(), h2 = s && s.querySelector('h2'); return !!h2 && ST.norm(h2.textContent) === 'The ' + k[2] || 'the sheet of ' + k[1] + ' is not there'; }, 'the sheet “The ' + k[1].toLowerCase() + '”')
        .ok(function () { return ST.textIn(sheet()).indexOf(ST.norm(k[3])) >= 0 || 'its line is missing: ' + ST.textIn(sheet()).slice(0, 200); }, 'what it is like')
        .until(function () { return fits(sheet().querySelector('.pt-big')); }, 'its picture in large, as large as its frame', 8000)
        .ok(function () {
          var big = sheet().querySelector('.pt-big').getBoundingClientRect(), s = sheet().getBoundingClientRect();
          return Math.abs((big.left - s.left) - (s.right - big.right)) <= 1.1 || 'the picture stands ' + (big.left - s.left) + ' from the left and ' + (s.right - big.right) + ' from the right';
        }, 'in the middle of its sheet')
        .ok(function () { return !!ST.find('Choose the ' + k[2]) || 'no button “Choose the ' + k[2] + '”'; }, 'and the way on')
        .tap('$.scrim', 'tap outside the sheet')
        .noOverlay();
    });
    t.kv('pet', 'state', function (v) { return v === null || v === undefined || 'looking chose one: ' + JSON.stringify(v); });
    tidy(t);
  });

  T('A name: none, only spaces, more letters than it takes, then the egg arrives', function (t) {
    var longest = 'Bartholomew the Third Jr'; // 24 letters
    given(t, null);
    t.launch('pet')
      .tap('Fox').tap('Choose the fox')
      .see('Name your fox')
      .tap('Cancel').noOverlay()
      .ok(function () { return tiles().length === 10 && !room(); }, 'left: the ten are still there')
      .kv('pet', 'state', function (v) { return v === null || v === undefined || JSON.stringify(v); })
      .tap('Rabbit').tap('Choose the rabbit')
      .see('Name your rabbit')
      .tap('Bring its egg')
      .until(function () { return wrong() === 'Give it a name first.' || 'it says “' + wrong() + '”'; }, 'no name: it says so and stays')
      .type('Its name', '    ')
      .tap('Bring its egg')
      .ok(function () { return wrong() === 'Give it a name first.' && !!field() || 'it says “' + wrong() + '”'; }, 'only spaces are no name')
      .type('Its name', '');
    keys(t, longest + ' and then some')
      .ok(function () { return field().value === longest || 'the field holds “' + field().value + '”'; }, 'the field takes 24 letters and no more')
      .tap('Bring its egg')
      .noOverlay();
    there(t, 'egg')
      .ok(function () { return said() === 'An egg. Keep it warm: stroke it.' || 'it says “' + said() + '”'; }, 'the egg, and what to do with it')
      .ok(function () { var b = D.bar(); return b.indexOf('Bartholomew') === 0 || 'the title says “' + b + '”'; }, 'its name in the title')
      .ok(function () { return !!ST.find('Warm it') && !ST.find('Stroke') || 'the button isn’t “Warm it”'; }, 'the button says Warm it')
      .until(function () { return fits(room()); }, 'the room’s picture is as large as its frame', 8000)
      .kv('pet', 'state', function (v) { return v && v.kind === 'rabbit' && v.name === longest && v.egg > 0 && !v.hatched || JSON.stringify(v); })
      // what stands under a name: a name of spaces and line breaks is one line
      .api('POST', '/api/pet/do', { what: 'name', name: '  Mo \n mo\t ' }, function (d, st) { return st === 200 && d.pet.name === 'Mo mo' || st + ' ' + JSON.stringify(d).slice(0, 160); })
      .api('POST', '/api/pet/do', { what: 'name', name: new Array(26).join('x') }, function (d, st, err) { return st === 400 && /24 letters at most/.test(err && err.message) || st + ' ' + (err && err.message); });
    tidy(t);
  });

  T('The egg: warmed by its button and by itself, it cracks, opens and says hello', function (t) {
    var seen = [];
    function keep() { seen.push(pic()); return true; }
    given(t, { kind: 'fox', name: 'Pip' });
    t.launch('pet');
    there(t, 'egg').until(function () { return !!pic(); }, 'the egg is drawn', 8000).ok(keep, 'the whole egg')
      .ok(function () { return spots() === 'pet' && !document.querySelector('#view .pt-needs') && !document.querySelector('#view .pt-care') || 'places: ' + spots(); }, 'an egg: one place to touch, no levels and nothing to do but warm it');
    t.tap('Warm it').until(function () { return said() === 'It is getting warm.' || '“' + said() + '”'; }, 'one stroke: it gets warm')
      .ok(function () { return pic() === seen[0] || 'the egg changed at the first stroke'; }, 'and looks as it did')
      .tap('The egg').until(function () { return said() === 'A crack! Go on.' || '“' + said() + '”'; }, 'two, by the egg itself: a crack')
      .ok(function () { return pic() !== seen[0] && keep() || 'the egg has no crack'; }, 'the crack is drawn')
      .tap('Warm it').kv('pet', 'state', function (v) { return v && v.warm === 3 || JSON.stringify(v); })
      .tap('About')
      .until(function () { var r = rows(); return r.Kind === 'Fox' && r.Egg === '3 of 6 strokes' && /^\d/.test(r.Arrived || '') || JSON.stringify(r); }, 'About an egg: its kind, how warm, when it came')
      .ok(function () { var h2 = sheet().querySelector('h2'); return ST.norm(h2.textContent) === 'Pip' || 'the sheet is “' + h2.textContent + '”'; }, 'under its name')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      .tap('The egg').until(function () { return said() === 'Something moves in there.' || '“' + said() + '”'; }, 'four: something moves')
      .ok(function () { return pic() !== seen[1] && keep() || 'no second crack'; }, 'a second crack')
      .tap('Warm it').kv('pet', 'state', function (v) { return v && v.warm === 5 && !v.hatched || JSON.stringify(v); })
      .ok(function () { return D.bar() === 'Pip in its egg' || '“' + D.bar() + '”'; }, 'the title: Pip, in its egg')
      .tap('The egg')
      .kv('pet', 'state', function (v) { return v && v.warm === 6 && v.hatched > 0 || JSON.stringify(v); });
    // nobody touches anything now: it comes out by itself
    there(t, 'baby', 'glad')
      .ok(function () { return said() === 'Hello, Pip!' || '“' + said() + '”'; }, 'Hello, Pip!')
      .ok(function () { return D.bar() === 'Pip the fox' || '“' + D.bar() + '”'; }, 'the title: Pip, the fox')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && !ST.find('Warm it') || 'under its room: ' + care(); }, 'what can be done for it stands under its room, and Warm it has gone')
      .ok(function () { var h = spot('head'); return !!h && h.getAttribute('aria-label') === 'Stroke Pip' && spots() === 'head,tummy,lamp' || 'its places: ' + spots(); }, 'its head, its tummy and the lamp take a finger')
      .ok(function () { return level('food') === 60 && level('rest') === 90 && level('clean') === 100 && level('fun') === 70 && level('close') === 80 && level('health') === 100 || 'its levels: ' + [level('food'), level('rest'), level('clean'), level('fun'), level('close'), level('health')].join(', '); }, 'just out: a little hungry, clean, and well')
      .ok(function () { return seen.indexOf(pic()) < 0 && fits(room()); }, 'and it is drawn, out of its egg');
    there(t, 'baby', 'calm')
      .ok(function () { return calm('Pip').test(said()) || '“' + said() + '”'; }, 'the hello passes by itself');
    tidy(t);
  });

  T('A stroke on its head: glad for a moment, calm again by itself, and a calm pet asks for nothing', function (t) {
    var before = '', asked = 0, get = null;
    given(t, { kind: 'cat', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm').until(function () { return !!pic(); }, 'drawn', 8000)
      .ok(function () { before = pic(); return calm('Pip').test(said()) || '“' + said() + '”'; }, 'calm, and says so')
      .tap('Stroke Pip');
    there(t, 'baby', 'glad')
      .ok(function () { return nice('Pip').test(said()) || '“' + said() + '”'; }, 'it likes that')
      .ok(function () { return pic() !== before || 'the picture is the calm one'; }, 'and looks glad');
    there(t, 'baby', 'calm')
      .ok(function () { return pic() === before || 'the calm picture is another one now'; }, 'calm again by itself, as it was')
      .tap('Stroke Pip');
    there(t, 'baby', 'glad').kv('pet', 'state', function (v) { return v && v.strokes === 2 || JSON.stringify(v); });
    there(t, 'baby', 'calm');
    // calm, at noon: nothing changes by itself for minutes (a level, then), and the page asks nothing
    t['do']('count what the page asks', function () {
      get = KOS.get;
      KOS.get = function (path) { if (/^\/api\/pet(\?|$)/.test(path)) asked++; return get.apply(this, arguments); };
    })
      .wait(3000)
      .ok(function () { KOS.get = get; return asked === 0 || 'the page asked ' + asked + ' times in 3 s'; }, 'a calm pet costs nothing: the page asks only when its look changes')
      .api('GET', '/api/pet', null, function (d) { return d && d.next > 600000 && d.pet.mood === 'calm' || 'next is ' + (d && d.next); })
      // two fingers at once are one stroke
      .step('two taps at once', function (done) {
        var b = spot('head');
        if (!b) return done('its head takes no finger');
        b.click(); b.click();
        done();
      });
    there(t, 'baby', 'glad').kv('pet', 'state', function (v) { return v && v.strokes === 3 || 'strokes: ' + (v && v.strokes); });
    tidy(t);
  });

  T('It grows by the clock: baby, child, young, grown, wise; About says each', function (t) {
    var pics = [], hatched = 0, at = 0;
    given(t, { kind: 'owl', name: 'Pip', out: true });
    t.api('GET', '/api/pet', null, function (d) { hatched = d && d.pet && d.pet.hatched; return hatched > 0 || JSON.stringify(d).slice(0, 200); });
    U.each([[0, 'baby', 'Baby · 0 days'], [1, 'baby', 'Baby · 1 day'], [3, 'child', 'Child · 3 days'], [10, 'young', 'Young · 10 days'],
      [30, 'grown', 'Grown · 30 days'], [120, 'wise', 'Wise · 120 days']], function (w) {
      if (w[0] > at) { clock(t, { add: (w[0] - at) * DAY }); shape(t, 'looked after all the while', well); }
      at = w[0];
      (w[0] ? back(t) : t.launch('pet'));
      there(t, w[1], 'calm').until(function () { return !!pic(); }, 'drawn', 8000)
        .ok(function () {
          if (w[0] === 1) return pic() === pics[0] || 'a day older and still a baby, it looks different';
          if (pics.indexOf(pic()) >= 0) return 'a ' + w[1] + ' one looks like a younger one';
          pics.push(pic());
          return fits(room());
        }, 'a ' + w[1] + ' one has its own look')
        .tap('About')
        .until(function () {
          var r = rows(), day = ST.norm(KOS.time.dateLong(KOS.time.of(hatched), 'other').replace(/^\S+, /, ''));
          var born = K.sub(K.row('Age', sheet()));
          return r.Kind === 'Owl' && r.Age === ST.norm(w[2]) && born === 'Hatched on ' + day || JSON.stringify(r) + ', “' + born + '” (hatched on ' + day + ')';
        }, 'About: ' + w[2])
        .tap('$.scrim', 'tap outside the sheet').noOverlay();
    });
    // years on, and a clock that fell back to before it hatched: still itself
    clock(t, { add: 4000 * DAY });
    shape(t, 'looked after all the while', well);
    back(t);
    there(t, 'wise', 'calm');
    clock(t, { reset: true, at: '12:00', add: -30 * DAY }); // (noon: at night it would yawn)
    back(t);
    there(t, 'baby', 'calm').tap('About')
      .until(function () { var r = rows(); return r.Age === ST.norm('Baby · 0 days') || JSON.stringify(r); }, 'a clock set back: a baby of 0 days, not an egg again')
      .tap('$.scrim', 'tap outside the sheet').noOverlay();
    tidy(t);
  });

  T('Night and day in its window, by the clock; at its bedtime it yawns', function (t) {
    var day = '';
    given(t, { kind: 'hedgehog', name: 'Pip', out: true, at: '10:00' });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .until(function () { return is('night') === '0' && !!pic(); }, 'by day', 8000)
      .ok(function () { day = pic(); return calm('Pip').test(said()) || '“' + said() + '”'; }, 'a line of the day')
      .api('GET', '/api/pet', null, function (d) { return d && d.night === false && d.next > 0 && d.next <= 3700000 || 'night ' + (d && d.night) + ', next ' + (d && d.next); });
    shape(t, 'nine in the evening', well, '21:00');
    back(t);
    there(t, 'baby', 'sleepy')
      .until(function () { return is('night') === '1' && !!pic(); }, 'at nine in the evening: night', 8000)
      .ok(function () { return pic() !== day && late('Pip').test(said()) || 'the picture is the day’s, or it says “' + said() + '”'; }, 'another window, a yawn, and a line of the night')
      .tap('Stroke Pip');
    there(t, 'baby', 'glad');
    there(t, 'baby', 'sleepy');
    shape(t, 'a minute before seven, and up', well, '06:59');
    back(t);
    t.until(function () { return is('night') === '1' && is('mood') === 'sleepy' || 'night ' + is('night') + ', ' + is('mood'); }, 'a minute before seven: still night', 8000);
    shape(t, 'seven', well, '07:00');
    back(t);
    t.until(function () { return is('night') === '0' && is('mood') === 'calm' && pic() === day || 'night ' + is('night') + ', ' + is('mood'); }, 'at seven: the day’s window again, and awake', 8000);
    tidy(t);
  });

  T('Rename: no name is refused, the old one stays on Cancel, the new one stands everywhere', function (t) {
    given(t, { kind: 'bird', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .tap('About').tap('Rename')
      .see('Rename Pip')
      .ok(function () { return field().value === 'Pip' || 'the field holds “' + field().value + '”'; }, 'its name stands in the field')
      .type('Its name', '')
      .tap('Rename')
      .until(function () { return wrong() === 'Give it a name first.' || '“' + wrong() + '”'; }, 'no name: refused')
      .type('Its name', 'Momo')
      .tap('Cancel').noOverlay()
      .kv('pet', 'state', function (v) { return v && v.name === 'Pip' || JSON.stringify(v); })
      .ok(function () { return D.bar() === 'Pip the songbird' || '“' + D.bar() + '”'; }, 'Cancel: still Pip')
      .tap('About').tap('Rename')
      .type('Its name', 'Momo')
      .tap('Rename').noOverlay()
      .until(function () { return D.bar() === 'Momo the songbird' || '“' + D.bar() + '”'; }, 'the title: Momo')
      .ok(function () { return calm('Momo').test(said()) && spot('head').getAttribute('aria-label') === 'Stroke Momo' || '“' + said() + '”, ' + spot('head').getAttribute('aria-label'); }, 'its line and its places say Momo')
      .kv('pet', 'state', function (v) { return v && v.name === 'Momo' && v.kind === 'bird' && v.hatched > 0 || JSON.stringify(v); })
      .tap('About')
      .until(function () { var h2 = sheet() && sheet().querySelector('h2'); return !!h2 && ST.norm(h2.textContent) === 'Momo' || 'the sheet’s title'; }, 'About: Momo')
      .tap('$.scrim', 'tap outside the sheet').noOverlay();
    tidy(t);
  });

  T('Say goodbye is asked twice, can be left both times, and then it is gone', function (t) {
    given(t, { kind: 'tortoise', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .tap('About').tap('Say goodbye')
      .see('Say goodbye to Pip?')
      .tap('Cancel').noOverlay()
      .kv('pet', 'state', function (v) { return v && v.name === 'Pip' || JSON.stringify(v); })
      .tap('About').tap('Say goodbye')
      .tap('Go on')
      .see('Really say goodbye?').see('For 30 days you can call Pip back; after that it stays there for good.')
      .tap('Cancel').noOverlay()
      .kv('pet', 'state', function (v) { return v && v.name === 'Pip' || JSON.stringify(v); })
      .ok(function () { return is('age') === 'baby' && D.bar() === 'Pip the tortoise' || '“' + D.bar() + '”'; }, 'left at the second question: still here')
      .tap('About').tap('Say goodbye')
      .tap('Go on')
      .tap({ text: 'Say goodbye', 'in': '#overlay .dialog' })
      .toast('Pip has moved away')
      .until(function () { return tiles().length === 10 && !room() || tiles().length + ' tiles'; }, 'the ten to choose from again', 8000)
      .ok(function () { return D.bar() === 'Companion Choose yours' || D.bar() === 'Companion' || '“' + D.bar() + '”'; }, 'the title as at the start')
      .kv('pet', 'state', function (v) { return v === null || v === undefined || JSON.stringify(v); })
      .api('GET', '/api/pet', null, function (d) { return d && d.pet === null && d.away === 1 || JSON.stringify(d).slice(0, 200); })
      // (it is in a friend's garden, from where it can be called back: 71-petfriends.js)
      .see('In a friend’s garden').see('Somebody new')
      // and a new one can come
      .tap('Owl').tap('Choose the owl').type('Its name', 'Ada').tap('Bring its egg').noOverlay();
    there(t, 'egg').ok(function () { return D.bar() === 'Ada in its egg' || '“' + D.bar() + '”'; }, 'a new egg: Ada');
    tidy(t);
  });

  T('Odd: what makes no sense is refused in a sentence, and a kernel that doesn’t answer is said so', function (t) {
    function no(code, re) { return function (d, st, err) { return st === code && re.test(err && err.message || '') || st + ' ' + (err && err.message || JSON.stringify(d)); }; }
    var errs;
    given(t, null);
    t.api('POST', '/api/pet/do', { what: 'stroke' }, no(409, /There is no companion yet\./))
      .api('POST', '/api/pet/do', { what: 'name', name: 'Pip' }, no(409, /no companion yet/))
      .api('POST', '/api/pet/do', { what: 'choose', kind: 'dragon', name: 'Pip' }, no(400, /Choose one of the animals first\./))
      .api('POST', '/api/pet/do', { what: 'choose', kind: 'fox', name: ' ' }, no(400, /Give it a name first\./))
      .api('POST', '/api/pet/do', { what: 'choose', kind: 'fox', name: 'Pip' }, function (d, st) { return st === 200 && d.pet.age === 'egg' && d.picture === undefined || st + ' ' + JSON.stringify(d).slice(0, 200); })
      .api('POST', '/api/pet/do', { what: 'choose', kind: 'owl', name: 'Ada' }, no(409, /Pip is your companion already\./))
      .api('POST', '/api/pet/do', { what: 'goodbye' }, no(400, /A goodbye has to be meant\./))
      .api('POST', '/api/pet/do', { what: 'dance' }, no(400, /doesn’t know “dance”/))
      .api('GET', '/api/pet/do', null, function (d, st) { return st === 405 || 'GET answered ' + st; })
      .api('POST', '/api/pet/clock', { at: 'noon' }, no(400, /HH:MM/))
      .api('GET', '/api/pet/clock', null, function (d, st) { return st === 405 || 'GET answered ' + st; })
      .api('GET', '/api/pet?w=984&h=804', null, function (d) {
        return d && /^<svg [^>]*width="984" height="804"/.test(d.picture) && d.picture.indexOf('The egg of Pip, the fox') > 0 || String(d && d.picture).slice(0, 200);
      })
      // sizes nobody has: no picture, or one that stays within reason
      .api('GET', '/api/pet?w=-5&h=abc', null, function (d, st) { return st === 200 && d.pet && !d.picture || st + ' ' + String(d && d.picture).slice(0, 80); })
      .api('GET', '/api/pet?w=99999&h=99999', null, function (d, st) { return st === 200 && (!d.picture || d.picture.length < 200000) || st + ', a picture of ' + (d.picture || '').length + ' letters'; })
      .api('GET', '/api/pet/kinds?w=99999', null, function (d, st) { return st === 200 && d.length === 10 && (!d[0].picture || d[0].picture.length < 200000) || st + ', a picture of ' + (d[0].picture || '').length + ' letters'; });
    // the kernel is away
    K.fake(t, '/api/pet', 'The Kindle is busy');
    t.launch('pet')
      .see('The companion didn’t answer').see('The Kindle is busy')
      .ok(function () { return !room() && D.bar() === 'Companion' || '“' + D.bar() + '”'; }, 'no room, no half a pet');
    K.unfake(t);
    t.tap('Try again');
    there(t, 'egg').until(function () { return fits(room()); }, 'the room is there again', 8000);
    // a stroke the kernel never answers well: said in a toast, and the egg stays
    t['do']('the kernel refuses what is done', function () {
      var real = KOS.post;
      KOS.post = function (path, body, cb) {
        if (path === '/api/pet/do') { setTimeout(function () { cb(new Error('The Kindle is busy')); }, 60); return null; }
        return real.apply(this, arguments);
      };
      t.realPost = real;
    })
      .tap('Warm it')
      .toast('The Kindle is busy')
      .ok(function () { return is('age') === 'egg' && said() === 'An egg. Keep it warm: stroke it.' || '“' + said() + '”'; }, 'nothing changed')
      .tap('About').tap('Rename').type('Its name', 'Momo').tap('Rename')
      .see('The name stays').see('The Kindle is busy').tap('OK').noOverlay()
      .tap('About').tap('Say goodbye').tap('Go on').tap({ text: 'Say goodbye', 'in': '#overlay .dialog' })
      .see('Still here').tap('OK').noOverlay()
      ['do']('the kernel answers again', function () { KOS.post = t.realPost; })
      .kv('pet', 'state', function (v) { return v && v.name === 'Pip' && !v.warm || JSON.stringify(v); });
    // the page is left while its answer is on the way: nothing is thrown, nothing is drawn into another page
    errs = K.noErrors(t);
    K.fake(t, '/api/pet', null, undefined, 900);
    t.launch('pet').home().wait(1400)
      .ok(function () { return !document.querySelector('#view .pt-room svg') && KOS.shell.current !== 'pet' || 'the room was drawn after its page was left'; }, 'left before the answer came');
    K.unfake(t);
    errs.check();
    // choosing while the kernel refuses: said in a dialog, and the ten stay
    given(t, null);
    t.launch('pet').tap('Cat').tap('Choose the cat').type('Its name', 'Tom')
      ['do']('the kernel refuses what is done', function () {
        var real = KOS.post;
        KOS.post = function (path, body, cb) {
          if (path === '/api/pet/do') { setTimeout(function () { cb(new Error('The Kindle is busy')); }, 60); return null; }
          return real.apply(this, arguments);
        };
        t.realPost = real;
      })
      .tap('Bring its egg')
      .see('No egg yet').see('The Kindle is busy').tap('OK').noOverlay()
      ['do']('the kernel answers again', function () { KOS.post = t.realPost; })
      .ok(function () { return tiles().length === 10 || tiles().length + ' tiles'; }, 'the ten are still there')
      .kv('pet', 'state', function (v) { return v === null || v === undefined || JSON.stringify(v); });
    tidy(t);
  });

  T('The biggest text with larger targets: the last animal is reached by finger and page by page, and chosen', function (t) {
    K.save(t, [], ['textScale', 'bigTargets', 'scrollMode', 'font']);
    K.set(t, { textScale: 1.4, bigTargets: true, scrollMode: 'pages', font: 'serif' });
    given(t, null);
    t.launch('pet')
      .until(function () { return tiles().length === 10; }, 'the ten', 8000)
      .until(function () {
        var ts = tiles();
        for (var i = 0; i < ts.length; i++) { var r = fits(ts[i].querySelector('.pt-pic')); if (r !== true) return ts[i].getAttribute('aria-label') + ': ' + r; }
        return true;
      }, 'each picture as large as its frame at this size too', 8000)
      .ok(function () {
        var sc = document.querySelector('#view .page .scroll') || tiles()[0].parentNode.parentNode, last = tiles()[9].getBoundingClientRect();
        return last.bottom > window.innerHeight - 60 || sc.scrollHeight > sc.clientHeight + 4 || 'all ten fit one screen here: nothing to turn';
      }, 'more than fits one screen')
      .ok(function () { return !!ST.find('Next page') || 'no page buttons'; }, 'page buttons, as Settings say');
    t.step('page by page to the last row', function (done) {
      var n = 0;
      (function turn() {
        var last = tiles()[9].getBoundingClientRect(), bar = document.getElementById('silk'), floor = bar ? bar.getBoundingClientRect().top : window.innerHeight;
        if (last.top >= 0 && last.bottom <= floor + 1) return done();
        var b = ST.find('Next page');
        if (!b || n++ > 8) return done('the rabbit can’t be reached page by page (its box: ' + Math.round(last.top) + ' to ' + Math.round(last.bottom) + ', the bar at ' + Math.round(floor) + ')');
        b.click();
        setTimeout(turn, 500);
      })();
    })
      .tap('Rabbit')
      .until(function () { return fits(sheet().querySelector('.pt-big')); }, 'the rabbit in large', 8000)
      .ok(function () {
        var s = sheet().getBoundingClientRect(), b = ST.find('Choose the rabbit').getBoundingClientRect();
        if (sheet().querySelector('.sheet-body')) return 'the sheet has to be scrolled to reach its button';
        return s.top >= -1 && b.bottom <= s.bottom && s.bottom <= window.innerHeight + 1 || 'the sheet goes from ' + s.top + ' to ' + s.bottom + ', its button ends at ' + b.bottom;
      }, 'its sheet is whole on the screen: nothing to scroll for the way on')
      .tap('$.scrim', 'tap outside the sheet').noOverlay();
    K.set(t, { scrollMode: 'finger' });
    back(t);
    t.until(function () { return tiles().length === 10; }, 'the ten', 8000)
      .ok(function () { return !ST.find('Next page') || 'page buttons while the finger scrolls'; }, 'no page buttons now')
      .tap('Rabbit').tap('Choose the rabbit')
      .type('Its name', 'Wilhelmina Featherstone') // a long one, at the biggest text
      .tap('Bring its egg').noOverlay();
    there(t, 'egg')
      .until(function () { return fits(room()); }, 'the room at this size: its picture as large as its frame', 8000)
      .ok(function () {
        var r = room().getBoundingClientRect(), b = ST.find('Warm it').getBoundingClientRect(), bar = document.getElementById('silk').getBoundingClientRect();
        if (!(r.top > 0 && b.bottom <= bar.top + 1)) return 'the room begins at ' + r.top + ', the button ends at ' + b.bottom + ', the bar begins at ' + bar.top;
        return whole();
      }, 'room, line and buttons on one screen, and nothing to scroll')
      .tap('Warm it')
      .until(function () { return said() === 'It is getting warm.' || '“' + said() + '”'; }, 'and it can be warmed');
    K.restore(t);
    tidy(t);
  });

  // The line under the room stands in the middle of the place two lines take,
  // so nothing under it moves when it says more: a new kind of thing, checked.
  // (The words are put on the middle by their ink, which the sweeps measure on
  // the picture; here their box, which may stand 2 px off it in a serif or Mono.)
  T('The line under the room: in the middle of its place, short or two lines long, and what is under it doesn’t move', function (t) {
    var top = 0;
    function mid() {
      var line = document.querySelector('#view .pt-line'), r = document.createRange();
      r.selectNodeContents(line.firstChild);
      var ink = r.getBoundingClientRect(), box = line.getBoundingClientRect(), rm = room().getBoundingClientRect(), under = document.querySelector('#view .pt-needs').getBoundingClientRect();
      return { above: ink.top - rm.bottom, under: under.top - ink.bottom, left: ink.left - box.left, right: box.right - ink.right, top: under.top, h: ink.height };
    }
    given(t, { kind: 'hamster', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () {
        var m = mid();
        top = m.top;
        if (whole() !== true) return whole();
        if (Math.abs(m.above - m.under) > 4.5) return 'the line stands ' + m.above.toFixed(1) + ' under the room and ' + m.under.toFixed(1) + ' over its levels';
        return Math.abs(m.left - m.right) <= 5.5 || 'the line stands ' + m.left.toFixed(1) + ' from the left and ' + m.right.toFixed(1) + ' from the right';
      }, 'a short line: in the middle, up and down and left and right')
      .api('POST', '/api/pet/do', { what: 'name', name: 'Wilhelmina Mummelwummwum' }, function (d, st) { return st === 200 || 'renaming: ' + st; });
    // (a name of wide letters: with "Featherstones" the line was one line long in the Kindle's own narrower
    // letters, 47 px, and the two lines this is about were never seen there: 27 Dec 2026)
    shape(t, 'ten at night, its longest line', function (v, now) { well(v, now); v.said = 0; }, '22:00');
    back(t);
    there(t, 'baby', 'sleepy')
      .ok(function () {
        var m = mid(), one = parseFloat(window.getComputedStyle(document.querySelector('#view .pt-line')).lineHeight);
        if (said() !== 'It is night, and Wilhelmina Mummelwummwum is still up with you.') return 'it says “' + said() + '”';
        if (!(m.h > 1.6 * one)) return 'the long line is ' + m.h + ' high: one line';
        if (Math.abs(m.top - top) > 0.6) return 'what is under it moved from ' + top + ' to ' + m.top;
        if (Math.abs(m.above - m.under) > 4.5) return 'the long line stands ' + m.above.toFixed(1) + ' under the room and ' + m.under.toFixed(1) + ' over its levels';
        return Math.abs(m.left - m.right) <= 5.5 || 'the long line stands ' + m.left.toFixed(1) + ' from the left and ' + m.right.toFixed(1) + ' from the right';
      }, 'a long name at night, on two lines: still in the middle, and its levels where they were');
    // (the same line in the widest letters at the largest size would be three lines long, and
    // with larger targets the room no longer fitted the screen: since 30 Dec 2026 it is held to
    // two, in letters a little smaller, in the middle of its place all the same)
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    K.set(t, { font: 'mono', textScale: 1.4, bigTargets: true });
    t.home().launch('pet');
    there(t, 'baby', 'sleepy')
      .until(function () {
        // (the height of two of the lines it would have: two or three lines of its smaller letters, by the width of
        // the frame; and those never as small as small text is at 100 %, 0.85 of the plain: 31 Dec 2026)
        var m = mid(), own = window.getComputedStyle(document.querySelector('#view .pt-line > span > span')), one = parseFloat(window.getComputedStyle(document.querySelector('#view .pt-line')).lineHeight),
          rows = m.h / parseFloat(own.lineHeight), plain = parseFloat(window.getComputedStyle(document.documentElement).fontSize) / 1.4;
        if (said() !== 'It is night, and Wilhelmina Mummelwummwum is still up with you.') return 'it says “' + said() + '”';
        if (!(rows > 1.6 && m.h < 2.1 * one)) return 'it is ' + rows.toFixed(1) + ' lines, as high as ' + (m.h / one).toFixed(1) + ' of the large ones';
        if (parseFloat(own.fontSize) < 0.85 * plain) return 'its letters are ' + parseFloat(own.fontSize).toFixed(1) + ' px, plain text at 100 % is ' + plain.toFixed(1);
        if (whole() !== true) return whole();
        if (m.under < 0.15 * one) return 'its second line stands ' + m.under.toFixed(1) + ' px over its levels';
        return Math.abs(m.above - m.under) <= 6 || 'the two lines stand ' + m.above.toFixed(1) + ' under the room and ' + m.under.toFixed(1) + ' over its levels';
      }, 'Mono at 140 %, larger targets: held to the height of two lines, in the middle of their place, clear of what is under them', 8000);
    t.home();
    K.restore(t);
    tidy(t);
  });

  // ------------------------------------------------------------------ in the Kids profile

  T('In the Kids profile a child looks after it, and what is its owner\u2019s is not offered: no goodbye, no other name, no birthday, no picture taken out; the kernel says no as well; back with its owner, all of it is there', function (t) {
    var errs = K.noErrors(t), own = '';
    var NO = /That is for the Kindle\u2019s owner: leave the Kids profile first\./;
    function head() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
    function no(what) { return function (d, st, err) { return st === 403 && NO.test(err && err.message || '') || what + ': ' + st + ' ' + (err && err.message); }; }
    function aboutIt() { return t.tap('About').until(function () { return head() === 'Pip' && !!rows().Kind || '\u201c' + head() + '\u201d'; }, 'About', 6000); }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    shape(t, 'a little hungry, and a birthday told', function (v, now) { well(v, now); v.food = 40; v.yours = '03-14'; });
    t.api('POST', '/api/pet/do', { what: 'photo' }, function (d, st) { return st === 200 || 'a picture: ' + st; }, 'a picture of its owner\u2019s in the album')
      .api('GET', '/api/pet/album', null, function (d) { var l = d && d.photos || [], last = l[l.length - 1]; own = last && last.own ? last.id : ''; return !!own || JSON.stringify(d).slice(0, 200); }, 'which one it is')
      .api('POST', '/api/kids/pin', { pin: ST.sa.KIDS_PIN }, function (d, st) { return st === 200 || 'pin: ' + st; })
      .api('POST', '/api/kids/start', { apps: ['clock', 'pet'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'pet'] } }); })
      .launch('pet');
    // a child looks after it
    there(t, 'baby').tap('Feed').tap(/^Porridge, /).noOverlay()
      .until(function () { return is('place') === 'kitchen' || is('place'); }, 'a child feeds it: off to the kitchen', 8000);
    clock(t, { add: 60000 });
    back(t);
    there(t, 'baby');
    aboutIt()
      .ok(function () {
        var r = rows();
        if ('Your birthday' in r) return 'the owner\u2019s birthday is offered to a child';
        if (ST.find('Say goodbye') || ST.find('Rename')) return 'a child can send it away or call it otherwise';
        return r.Kind === 'Fox' && 'Age' in r && /^Hatched on \d/.test(K.sub(K.row('Age', sheet()))) || JSON.stringify(r);
      }, 'About: what it is; no goodbye, no other name, no birthday')
      .ok(function () { var b = sheet().getBoundingClientRect(), l = sheet().querySelector('.list.boxed').getBoundingClientRect(); return b.bottom - l.bottom > 8 && b.bottom - l.bottom < 60 || 'under the list: ' + (b.bottom - l.bottom); }, 'and the sheet ends under its list, with the sheet\u2019s own edge')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay()
      .tap('Its book')
      .until(function () { return menu()._ === 'Diary,Album,Growth,Collection,Our story,Reading together' || menu()._; }, 'its book is a child\u2019s to look at: album, growth, collection', 6000)
      .tap(/^Album/)
      .until(function () { return D.bar() === 'Album 2 pictures' || D.bar(); }, 'its album: an age and the owner\u2019s own', 8000)
      .step('open the owner\u2019s own picture', function (done) {
        var ts = tiles(), el = ts[ts.length - 1];
        if (!el) return done('no picture to open');
        ST.press(el);
        setTimeout(function () { done(); }, 300);
      })
      .until(function () { return !!sheet() && 'Taken' in rows() || 'no picture in large'; }, 'in large', 6000)
      .ok(function () { return !ST.find('Take it out') || 'a child can throw the picture away'; }, 'no \u201cTake it out\u201d')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      .back();
    there(t, 'baby');
    // the kernel's own no
    t.api('POST', '/api/pet/do', { what: 'goodbye', sure: true }, no('goodbye'), 'goodbye: for the Kindle\u2019s owner')
      .api('POST', '/api/pet/do', { what: 'name', name: 'Rex' }, no('another name'), 'another name: no')
      .api('POST', '/api/pet/do', { what: 'yours', day: '' }, no('the birthday forgotten'), 'forgetting the birthday: no')
      .api('POST', '/api/pet/do', { what: 'yours', day: '07-01' }, no('another birthday'), 'another birthday: no')
      .step('taking its owner\u2019s picture out: no', function (done) {
        post('/api/pet/do', { what: 'unphoto', id: own }, function (err, d, st) { done(st === 403 && NO.test(err && err.message || '') ? null : 'the picture: ' + st); });
      })
      .api('GET', '/api/pet', null, function (d) { return d.pet && d.pet.name === 'Pip' && d.pet.yours === '03-14' || JSON.stringify(d.pet).slice(0, 200); }, 'Pip is still Pip, with the birthday it was told')
      .api('GET', '/api/pet/album', null, function (d) { return d.own === 1 || 'own pictures: ' + d.own; }, 'and its picture is in the album')
      .home();
    // back with its owner
    ST.sa.adult(t);
    t.until(function () { return !KOS.kids.on(); }, 'the profile is left').launch('pet');
    there(t, 'baby');
    aboutIt()
      .ok(function () { return rows()['Your birthday'] === '14 March' && !!ST.find('Say goodbye') && !!ST.find('Rename') || JSON.stringify(rows()); }, 'its owner has the birthday, the goodbye and the name again')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay();
    errs.check();
    tidy(t);
  });
})();

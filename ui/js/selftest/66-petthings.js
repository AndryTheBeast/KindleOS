/* Companion things (pet.js, kernel/petthings.go, petwear.go): its leaves and
 * what they get. Leaves come from what its owner really did, counted at a look
 * into its room and said once; a leaf for each care. The shop and its wardrobe
 * are one page: every thing under where it goes, tried on (or seen in its
 * room) before it is taken, got, put on, taken off, put away; what is too
 * dear, what is another season's, a toy that becomes a game, its favourite
 * game; the list of its leaves. With nothing, with a little, and with more
 * than fits a screen (the whole shop, sixty days of leaves) reached by finger
 * and page by page, at the usual and at the biggest text. And what is odd: a
 * state that makes no sense, two fingers on one button, a page left while its
 * pictures are on their way, a kernel that doesn't answer, a purse full to
 * its brim under the longest name.
 *
 * The pet's clock is the kernel's (/api/pet/clock, a sandbox and the simulator
 * only). Every test puts it back, and what it wrote into the journal too.
 * Not checked here: the pixels of a thing (kernel/petthings_test.go, the
 * sweeps, and the Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion things', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var pic = P.pic, said = P.said, sheet = P.sheet, fits = P.fits, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy,
    back = P.back, there = P.there, post = P.post, words = P.words;
  var DAY = P.DAY;
  // the shop as its page shows it: what a thing is called, where it goes, its leaves, its season
  var GOODS = [['cap', 'Cap', 'hat', 20, ''], ['party', 'Party hat', 'hat', 15, ''], ['nightcap', 'Nightcap', 'hat', 25, ''], ['flower', 'Flower', 'hat', 15, 'spring'],
    ['straw', 'Straw hat', 'hat', 25, 'summer'], ['beanie', 'Woolly hat', 'hat', 20, 'winter'], ['tophat', 'Top hat', 'hat', 60, ''], ['wizard', 'Wizard\u2019s hat', 'hat', 80, ''],
    ['crown', 'Crown', 'hat', 120, ''], ['square', 'Square glasses', 'glasses', 30, ''], ['winged', 'Winged glasses', 'glasses', 35, ''], ['halfmoon', 'Half-moon glasses', 'glasses', 40, ''],
    ['monocle', 'Monocle', 'glasses', 50, ''], ['bell', 'Bell', 'neck', 20, ''], ['kerchief', 'Kerchief', 'neck', 25, ''], ['key', 'Key', 'neck', 35, ''], ['scarf', 'Scarf', 'neck', 25, 'winter'],
    ['garland', 'Garland of leaves', 'neck', 30, 'autumn'], ['stripes', 'Striped wallpaper', 'wall', 30, ''], ['dots', 'Dotted wallpaper', 'wall', 30, ''], ['checks', 'Checked wallpaper', 'wall', 35, ''],
    ['stars', 'Starry wallpaper', 'wall', 45, ''], ['waves', 'Wavy wallpaper', 'wall', 40, ''], ['rugstripes', 'Striped rug', 'rug', 25, ''], ['rugdots', 'Dotted rug', 'rug', 30, ''],
    ['rugstar', 'Star rug', 'rug', 35, ''], ['cactus', 'Cactus', 'shelf', 20, ''], ['globe', 'Globe', 'shelf', 35, ''], ['clock', 'Clock', 'shelf', 45, ''], ['cup', 'Cup', 'shelf', 60, ''],
    ['curtains', 'Curtains', 'window', 30, ''], ['box', 'Window box', 'window', 25, 'spring'], ['lights', 'String of lights', 'window', 35, 'winter'], ['blocks', 'Blocks', 'toy', 25, ''],
    ['kite', 'Kite', 'toy', 35, ''], ['teddy', 'Teddy', 'toy', 40, '']];
  var SLOTS = ['On its head', 'Before its eyes', 'Round its neck', 'The wall', 'The rug', 'On the shelf', 'At the window', 'To play with'];
  var FULL = { visit: 2, care: 6, reading: 6, habits: 8, focus: 4, journal: 3, cards: 3 };
  var ALL = [];
  U.each(GOODS, function (g) { ALL.push(g[0]); });

  function dayKey(ms) { return U.ymd(KOS.time.of(ms)); }
  function leavesOf(n) { return n === 1 ? '1 leaf' : n + ' leaves'; }
  function tile(id) { var l = document.querySelectorAll('#view .pt-tile[data-thing="' + id + '"]'); return l.length ? l[l.length - 1] : null; }
  function things() { return document.querySelectorAll('#view .pt-tile[data-thing]'); }
  function under(id) { var x = tile(id), s = x && x.querySelector('.pt-sub'); return s ? ST.norm(s.textContent) : '(no tile of ' + id + ')'; }
  function purse() { var b = ST.find('Its things'); return b ? ST.norm(b.textContent) : '(no leaves in the bar)'; }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  // what a thing's sheet says it takes (nothing, for one it has)
  function takes() { var s = sheet(), p = s && s.querySelector('.pt-take'); return p ? ST.norm(p.textContent) : ''; }
  // the moment is over (what was said of a thing), and somebody looks into its room again
  function later(t) { clock(t, { add: 120000 }); return back(t); }
  function nameOf(id) { var n = ''; U.each(GOODS, function (g) { if (g[0] === id) n = g[1]; }); return n; }
  function boxOf(el) { return el.getBoundingClientRect(); }
  function bodyOf(el) { var sc = el; while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode; return sc; }
  function floor() { var bar = document.getElementById('silk'); return bar ? boxOf(bar).top : window.innerHeight; }
  function seen(el) { var b = boxOf(el); return b.top >= 0 && b.bottom <= floor() + 1; }
  function says(t, text, what) {
    return t.until(function () { return (text instanceof RegExp ? text.test(said()) : said() === text) || ST.pet.heard(text) || 'it says \u201c' + said() + '\u201d'; }, what || 'it says \u201c' + (text instanceof RegExp ? text.source : text) + '\u201d', 8000);
  }
  function state(t, check, what) { return t.kv('pet', 'state', function (v) { return v ? check(v) : 'nothing is kept'; }, what); }
  // a menu's lines: what each is called, and what stands under it
  function menu() {
    var out = {}, order = [], s = sheet();
    U.each(s ? s.querySelectorAll('.menu-item') : [], function (m) {
      var b = m.querySelector('b'), sm = m.querySelector('small');
      if (b) { out[ST.norm(b.textContent)] = sm ? ST.norm(sm.textContent) : ''; order.push(ST.norm(b.textContent)); }
    });
    out._ = order.join(',');
    return out;
  }
  // the rows of the page in front: [{title, sub, end}]
  function lines() {
    var out = [];
    U.each(ST.layer().querySelectorAll('.row'), function (r) {
      var a = r.querySelector('.r-title'), b = r.querySelector('.r-sub'), c = r.querySelector('.r-end');
      out.push({ title: a ? ST.norm(a.textContent) : '', sub: b ? ST.norm(b.textContent) : '', end: c ? ST.norm(c.textContent) : '', el: r });
    });
    return out;
  }
  function line(name) { var l = lines(), i; for (i = 0; i < l.length; i++) if (l[i].title === name) return l[i]; return null; }

  // Its leaves and its things as a test needs them, and it well looked after.
  // Every way of the last days is written as paid in full, so a look brings
  // nothing new whatever the simulator's sample reading says of those days;
  // o.open: [[days back, way], …] are left to be found.
  function purseIs(t, o, what) {
    return shape(t, what || 'its leaves and things: ' + JSON.stringify(o).slice(0, 80), function (v, now) {
      var i;
      well(v, now);
      v.leaves = o.leaves || 0;
      v.earned = o.earned === undefined ? v.leaves : o.earned;
      v.own = (o.own || []).slice();
      v.on = U.clone(o.on || {});
      v.toys = U.clone(o.toys || {});
      v.paid = {};
      for (i = 0; i < (o.days || 14); i++) v.paid[dayKey(now - i * DAY)] = U.clone(FULL);
      U.each(o.open || [], function (x) { delete v.paid[dayKey(now - x[0] * DAY)][x[1]]; });
    });
  }
  function shop(t, leaves, what) {
    return t.tap('Its things').until(function () {
      return D.bar() === 'Things ' + leavesOf(leaves) && things().length === GOODS.length || '\u201c' + D.bar() + '\u201d, ' + things().length + ' things';
    }, what || 'the shop: ' + GOODS.length + ' things, and ' + leavesOf(leaves) + ' to spend', 8000);
  }
  // a thing's tile brought under the finger (as somebody scrolling to it), and
  // pressed. id: its name in the shop, or a function that gives it when the
  // step runs (a thing of another season is known only then).
  function open(t, id) {
    var pick = typeof id === 'function' ? id : function () { return id; };
    return t.step('open ' + (typeof id === 'function' ? 'it' : '\u201c' + nameOf(id) + '\u201d'), function (done) {
      var x = tile(pick()), sc = x && bodyOf(x), a, b;
      if (!x || !sc) return done('no tile of ' + pick());
      a = boxOf(x); b = boxOf(sc);
      if (a.top < b.top || a.bottom > Math.min(b.bottom, floor())) sc.scrollTop += a.top - b.top - 12;
      setTimeout(function () { ST.press(x); setTimeout(function () { done(); }, 300); }, 150);
    }).until(function () { return title() === nameOf(pick()) || 'the sheet is \u201c' + title() + '\u201d'; }, 'its sheet', 6000);
  }
  // its large picture has come, as large as its frame
  function drawn(t, what) {
    return t.until(function () { var s = sheet(); return fits(s && s.querySelector('.pt-big')); }, what || 'it is seen in large, in whole pixels', 8000);
  }
  // the sheet is whole on the screen: its last button is not under the edge
  function wholeSheet() {
    var s = sheet(), bs = s ? s.querySelectorAll('button') : [], a, b;
    if (!s) return 'no sheet';
    a = boxOf(s);
    if (s.querySelector('.sheet-body')) return 'the sheet scrolls';
    if (a.top < -1 || a.bottom > window.innerHeight + 1) return 'the sheet goes from ' + a.top + ' to ' + a.bottom;
    if (bs.length) { b = boxOf(bs[bs.length - 1]); if (b.bottom > a.bottom) return 'its button ends at ' + b.bottom + ', the sheet at ' + a.bottom; }
    return true;
  }
  function shut(t) { return t['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay(); }

  // ------------------------------------------------------------------ leaves

  T('Its leaves: none for an egg; a look brings what its owner did and says so once; a leaf for each care, six a day; and the list of them', function (t) {
    var errs = K.noErrors(t);
    given(t, { kind: 'fox', name: 'Pip' });
    t.launch('pet');
    there(t, 'egg')
      .ok(function () { return purse() === '(no leaves in the bar)' && !!ST.find('About') || 'the bar of an egg: ' + purse(); }, 'an egg has no leaves and no things: only About is in its bar')
      .api('GET', '/api/pet/things', null, function (d) { return !!d && d.leaves === 0 && d.owned === 0 && d.all === GOODS.length && d.groups.length === 8 || JSON.stringify(d).slice(0, 200); })
      .api('GET', '/api/pet/leaves', null, function (d) { return !!d && d.leaves === 0 && d.days.length === 0 && d.ways.length === 10 && d.ways[7].id === 'quiz' && d.ways[7].each === 3 && d.ways[8].id === 'games' && d.ways[8].each === 1 && d.ways[8].most === 3 && d.ways[9].id === 'feast' && d.ways[9].each === 20 || JSON.stringify(d).slice(0, 200); })
      .api('POST', '/api/pet/do', { what: 'buy', thing: 'cap' }, function (d, st, err) { return st === 409 && /still in its egg/.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('GET', '/api/pet/try?thing=cap&w=200', null, function (d, st) { return st === 409 || 'an egg tried a cap on: ' + st; });
    // out of its egg, with ten leaves; its owner wrote in the journal today and yesterday
    K.save(t, ['journal/entries'], []);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 2 }); // (two days out of its egg: yesterday counts)
    purseIs(t, { leaves: 10, open: [[0, 'journal'], [1, 'journal'], [0, 'care']] });
    t.step('the owner wrote in the journal today and yesterday', function (done) {
      post('/api/pet/clock', {}, function (err, c) {
        var e = {};
        if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
        e[dayKey(c.now)] = { text: 'A walk by the river.', mood: 3 };
        e[dayKey(c.now - DAY)] = { text: 'Rain all day.', mood: 2 };
        KOS.api('PUT', '/api/kv/journal/entries', JSON.stringify(e), function (err2) { done(err2 ? 'the journal: ' + err2.message : null); }, { raw: true });
      });
    });
    back(t);
    there(t, 'baby', 'calm');
    says(t, '6 new leaves: the journal.', 'the look that finds them says so: \u201c6 new leaves: the journal.\u201d')
      .ok(function () { return purse() === '16 leaves' || purse(); }, 'and the bar counts them: 16 leaves');
    back(t);
    there(t, 'baby', 'calm');
    says(t, P.calm('Pip'), 'said once: the next look has its own line again')
      .ok(function () { return purse() === '16 leaves' || purse(); }, 'and no leaf more');
    // care: a leaf each time it takes what is done, six a day
    t.step('six strokes', function (done) {
      var n = 0;
      (function one() {
        var h = P.spot('head');
        if (!h) return done('no head to stroke');
        ST.press(h);
        setTimeout(function () {
          if (++n < 6) return one();
          done();
        }, 700);
      })();
    }).until(function () { return purse() === '22 leaves' || purse(); }, 'six strokes, six leaves: 22', 8000)
      .tap('Stroke Pip')
      .until(function () { return P.nice('Pip').test(said()) || said(); }, 'a seventh stroke is as welcome', 6000)
      .ok(function () { return purse() === '22 leaves' || purse(); }, 'and brings no seventh leaf today');
    state(t, function (v) { return v.leaves === 22 && v.earned === 22 || 'kept: ' + v.leaves + ' leaves, ' + v.earned + ' earned'; }, 'kept: 22 leaves, 22 earned');
    // the next day there are six more to be had
    clock(t, { add: DAY });
    back(t);
    there(t, 'child');
    t.until(function () { return /^\d+ leaves$/.test(purse()) && purse() !== '22 leaves' || purse(); }, 'a day later a look brings the new day\u2019s leaves', 8000);
    // the list
    t.tap('Its things').until(function () { return /^Things \d+ leaves$/.test(D.bar()) || D.bar(); }, 'its things', 8000)
      .tap('Leaves')
      .until(function () { return /^Leaves \d+ to spend$/.test(D.bar()) && !!line('To spend') && !!line('Yesterday') || D.bar(); }, 'the list of its leaves', 8000)
      .ok(function () {
        var spend = line('To spend'), earned = line('Earned so far'), y = line('Yesterday'), td = line('Today'), l = lines();
        if (!spend || !earned || spend.end !== earned.end || 'Leaves ' + spend.end + ' to spend' !== D.bar()) return 'to spend ' + (spend && spend.end) + ', earned ' + (earned && earned.end) + ', the bar \u201c' + D.bar() + '\u201d';
        // (yesterday was the day of the test: every way in full, the journal and six strokes among them)
        if (!y || y.end !== '+32' || !/The journal 3/.test(y.sub) || !/Looking after it 6/.test(y.sub) || !/Looking in 2/.test(y.sub)) return 'yesterday: ' + (y && y.end + ' ' + y.sub);
        if (!td || !/^\+\d+$/.test(td.end) || !/Looking in 2/.test(td.sub)) return 'today: ' + (td && td.end + ' ' + td.sub);
        return l[2].title === 'Today' && l[3].title === 'Yesterday' || 'the days begin with ' + l[2].title + ', ' + l[3].title;
      }, 'what there is to spend, what was earned, and each day with what brought its leaves, the newest first')
      .ok(function () {
        var want = { 'Looking in': '2 leaves a day', 'Looking after it': '1 leaf each time, 6 a day at most', 'Reading': '6 leaves a day', 'A habit kept': '2 leaves each time, 8 a day at most',
          'A focus session': '4 leaves a day', 'The journal': '3 leaves a day', 'Flashcards': '3 leaves a day', 'A chapter quiz': '3 leaves a day', 'A game together': '1 leaf each time, 3 a day at most', 'A feast day': '20 leaves a day' }, k, r;
        for (k in want) if (want.hasOwnProperty(k)) { r = line(k); if (!r || r.sub !== want[k]) return k + ': \u201c' + (r && r.sub) + '\u201d'; }
        return true;
      }, 'and what brings them: ten ways, each with what it gives')
      .back().back();
    there(t, 'child');
    K.restore(t);
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ the shop

  T('The shop: every thing under where it goes, with its picture; one tried on and got, on at once, off and on again', function (t) {
    var errs = K.noErrors(t), bare = '', season = '', capped = '';
    given(t, { kind: 'fox', name: 'Pip', out: true });
    purseIs(t, { leaves: 60 });
    t.api('GET', '/api/pet/things?w=150', null, function (d) {
      var n = 0, bad = '';
      if (!d || !(d.groups instanceof Array) || d.groups.length !== 8) return 'no shop: ' + JSON.stringify(d).slice(0, 120);
      season = d.season;
      U.each(d.groups, function (g, i) {
        if (g.name !== SLOTS[i]) bad = bad || 'group ' + i + ' is \u201c' + g.name + '\u201d';
        U.each(g.things, function (x) {
          var w = GOODS[n++];
          if (!w || x.id !== w[0] || x.name.charAt(0).toUpperCase() + x.name.slice(1) !== w[1] || x.slot !== w[2] || x.price !== w[3] || (x.when || '') !== w[4]) bad = bad || 'thing ' + n + ': ' + JSON.stringify(x).slice(0, 120);
          if (!/^<svg [^>]*width="150" height="150"/.test(x.picture || '') || x.owned || x.on || x.sold !== (!w[4] || w[4] === season)) bad = bad || x.id + ': ' + String(x.picture).slice(0, 60) + ' ' + x.owned + x.on + x.sold;
        });
      });
      return bad || n === GOODS.length && /^(spring|summer|autumn|winter)$/.test(season) || n + ' things, in \u201c' + season + '\u201d';
    });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () { bare = pic(); return purse() === '60 leaves' && !!bare || purse(); }, '60 leaves in the bar');
    shop(t, 60)
      .ok(function () {
        var hs = ST.layer().querySelectorAll('.caps'), i, ts = things(), x;
        if (hs.length !== SLOTS.length) return hs.length + ' headings';
        for (i = 0; i < SLOTS.length; i++) if (ST.norm(hs[i].textContent).toLowerCase() !== SLOTS[i].toLowerCase()) return 'heading ' + i + ' is \u201c' + hs[i].textContent + '\u201d';
        for (i = 0; i < GOODS.length; i++) {
          x = ts[i];
          if (x.getAttribute('data-thing') !== GOODS[i][0] || ST.norm(x.querySelector('.pt-cap').textContent) !== GOODS[i][1]) return 'tile ' + i + ' is \u201c' + ST.norm(x.textContent) + '\u201d';
          if (under(GOODS[i][0]) !== (GOODS[i][4] && GOODS[i][4] !== season ? 'In ' + GOODS[i][4] : leavesOf(GOODS[i][3]))) return GOODS[i][1] + ' says \u201c' + under(GOODS[i][0]) + '\u201d';
          if (x.getAttribute('aria-label') !== GOODS[i][1] + ', ' + under(GOODS[i][0]).charAt(0).toLowerCase() + under(GOODS[i][0]).slice(1)) return 'its name for a reader: ' + x.getAttribute('aria-label');
        }
        return true;
      }, 'eight kinds under their headings; each thing with its name and what it takes, or the season it comes in')
      .until(function () { var a = fits(tile('cap').querySelector('.pt-pic')), b = fits(tile('teddy').querySelector('.pt-pic')); return a === true && b === true || a + '; ' + b; }, 'their pictures, from the first to the last, as large as their frames', 8000)
      .ok(function () {
        var a = boxOf(tile('cap')), b = boxOf(tile('party')), c = boxOf(tile('nightcap')), d = boxOf(tile('flower')), p = boxOf(tile('cap').querySelector('.pt-pic'));
        return Math.abs(a.top - b.top) < 0.6 && Math.abs(a.top - c.top) < 0.6 && d.top > a.bottom - 0.6 && Math.abs(d.left - a.left) < 0.6 && Math.abs(p.width - p.height) < 0.6 || [a.top, b.top, c.top, d.top, d.left, a.left, p.width, p.height].join(' ');
      }, 'three to a row, each picture a square');
    // tried on, then got
    open(t, 'party');
    drawn(t, 'the party hat, tried on: Pip with it, in large')
      .ok(function () {
        var big = sheet().querySelector('.pt-big');
        return takes() === 'It takes 15 leaves, and Pip has 60.' && big.getAttribute('aria-label') === 'Pip with the party hat' && !!ST.find('Get it') && /For a day that is one\./.test(ST.norm(sheet().textContent)) && wholeSheet() || takes() + ' ' + wholeSheet() + ' ' + ST.norm(sheet().textContent);
      }, 'a line about it, what it takes and what Pip has, and the way to get it')
      .api('GET', '/api/pet/try?thing=party&w=200', null, function (d) { return !!d && d.thing === 'party' && d.room === false && d.label === 'Pip with the party hat' && /^<svg [^>]*width="200" height="220"/.test(d.picture) || JSON.stringify(d).slice(0, 160); });
    state(t, function (v) { return v.leaves === 60 && !(v.own || []).length || 'trying on took ' + (60 - v.leaves) + ' leaves, own: ' + v.own; }, 'trying on costs nothing and gets nothing');
    t.tap('Get it').noOverlay()
      .until(function () { return under('party') === 'On' && D.bar() === 'Things 45 leaves' || under('party') + ', \u201c' + D.bar() + '\u201d'; }, 'got: it says \u201cOn\u201d, and 45 leaves are left', 8000)
      .ok(function () { var s = tile('party').querySelector('.pt-sub'); return /pt-on/.test(s.className) && !/muted/.test(s.className) && tile('party').getAttribute('aria-label') === 'Party hat, on' || s.className; }, 'in the ink of a name, not the grey of a price');
    state(t, function (v) { return v.leaves === 45 && v.earned === 60 && v.own.join() === 'party' && v.on.hat === 'party' || JSON.stringify([v.leaves, v.earned, v.own, v.on]); }, 'kept: 45 leaves, a party hat, on');
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { capped = pic(); return purse() === '45 leaves' && capped !== bare || purse() + (capped === bare ? ', and its room is as before' : ''); }, 'in its room it wears it, and the bar says 45 leaves');
    shop(t, 45);
    open(t, 'party');
    drawn(t)
      .ok(function () { return !ST.find('Get it') && !takes() && !!ST.find('Take it off') && wholeSheet() || takes() + ' ' + wholeSheet(); }, 'its own now: no price, and the way to take it off')
      .tap('Take it off').noOverlay()
      .until(function () { return under('party') === 'Its own' && D.bar() === 'Things 45 leaves' || under('party') + ', \u201c' + D.bar() + '\u201d'; }, 'off: \u201cIts own\u201d, nothing paid back or taken', 8000);
    state(t, function (v) { return v.leaves === 45 && v.own.join() === 'party' && !(v.on && v.on.hat) || JSON.stringify([v.leaves, v.own, v.on]); }, 'kept: its own, and on nothing');
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { return pic() === bare || 'its room is not as it was before the hat'; }, 'its room is as it was before the hat');
    shop(t, 45);
    open(t, 'party');
    t.ok(function () { return !!ST.find('Put it on') || 'no way to put it on'; }, 'the way to put it on')
      .tap('Put it on').noOverlay()
      .until(function () { return under('party') === 'On' || under('party'); }, 'on again', 8000);
    state(t, function (v) { return v.leaves === 45 && v.on.hat === 'party' || JSON.stringify([v.leaves, v.on]); }, 'kept: on again, and nothing paid for it');
    t.back();
    there(t, 'baby');
    errs.check();
    tidy(t);
  });

  T('The shop says no kindly: a second hat takes the first one\u2019s place; too dear leads to how leaves come; another season\u2019s can only be looked at; and what the kernel refuses', function (t) {
    var errs = K.noErrors(t), other = null, capped = '';
    given(t, { kind: 'fox', name: 'Pip', out: true });
    purseIs(t, { leaves: 45, earned: 60, own: ['party'], on: { hat: 'party' } });
    t.api('GET', '/api/pet/things', null, function (d) {
      U.each(GOODS, function (g) { if (g[4] && d && g[4] !== d.season && !other) other = g; });
      return !!other || 'no thing of another season than ' + (d && d.season);
    });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () { capped = pic(); return !!capped && purse() === '45 leaves' || purse(); }, 'in its party hat, with 45 leaves');
    shop(t, 45);
    // a second hat takes the place of the first, which stays its own
    open(t, 'cap');
    drawn(t).tap('Get it').noOverlay()
      .until(function () { return under('cap') === 'On' && under('party') === 'Its own' && D.bar() === 'Things 25 leaves' || under('cap') + ', ' + under('party') + ', \u201c' + D.bar() + '\u201d'; }, 'a cap: on, the party hat its own, 25 leaves', 8000);
    // too dear
    open(t, 'crown');
    drawn(t)
      .ok(function () { return takes() === 'It takes 120 leaves, and Pip has 25.' && !ST.find('Get it') && !!ST.find('How leaves come') && wholeSheet() || takes() + ' ' + wholeSheet(); }, 'a crown takes 120 and Pip has 25: no way to get it, but one to see how leaves come')
      .tap('How leaves come').noOverlay()
      .until(function () { return D.bar() === 'Leaves 25 to spend' || D.bar(); }, 'the list of its leaves', 8000)
      .back()
      .until(function () { return D.bar() === 'Things 25 leaves' && things().length === GOODS.length || D.bar(); }, 'and back in the shop', 6000)
      .api('POST', '/api/pet/do', { what: 'buy', thing: 'crown' }, function (d, st, err) { return st === 409 && /That takes 120 leaves, and Pip has 25\./.test(err && err.message || '') || st + ' ' + (err && err.message); });
    // another season's
    open(t, function () { return other[0]; });
    drawn(t, 'what another season brings can be tried on all the same')
      .ok(function () { return takes() === 'It takes ' + leavesOf(other[3]) + ', and the shop has it only in ' + other[4] + '.' && !sheet().querySelector('button') && wholeSheet() || takes(); }, 'what it takes, and when the shop has it; nothing to press');
    shut(t);
    t.step('the kernel says the same', function (done) {
      post('/api/pet/do', { what: 'buy', thing: other[0] }, function (err, d, st) {
        done(st === 409 && new RegExp('only in ' + other[4] + '\\.$').test(err && err.message || '') ? null : st + ' ' + (err && err.message));
      });
    })
      .api('POST', '/api/pet/do', { what: 'buy', thing: 'umbrella' }, function (d, st, err) { return st === 400 && /no such thing/.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'buy', thing: 'cap' }, function (d, st, err) { return st === 409 && /Pip has the cap already\./.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'use', thing: 'tophat' }, function (d, st, err) { return st === 409 && /Pip has no top hat yet\./.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'off', slot: 'glasses' }, function (d, st, err) { return st === 409 && /Nothing is there\./.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'off', slot: 'pocket' }, function (d, st) { return st === 400 || 'a pocket: ' + st; })
      .api('GET', '/api/pet/try?thing=umbrella&w=200', null, function (d, st) { return st === 400 || 'an umbrella tried on: ' + st; });
    state(t, function (v) { return v.leaves === 25 && v.own.join() === 'party,cap' && v.on.hat === 'cap' || JSON.stringify([v.leaves, v.own, v.on]); }, 'none of that changed what is kept');
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { return purse() === '25 leaves' && pic() !== capped || purse(); }, 'back in its room: 25 leaves in the bar, and a cap on its head in place of the party hat');
    errs.check();
    tidy(t);
  });

  T('Its room: a wallpaper, a rug, something for the shelf and for the window, each seen in its room before it is taken, put in and put away', function (t) {
    var errs = K.noErrors(t), before = '', full = '', norug = '', four = [['stars', 'wall'], ['rugstar', 'rug'], ['cup', 'shelf'], ['curtains', 'window']], left = 500, i;
    function one(g, n) {
      var w = null;
      U.each(GOODS, function (x) { if (x[0] === g[0]) w = x; });
      open(t, g[0]);
      drawn(t, w[1] + ': Pip\u2019s room with it, in large')
        .ok(function () {
          var big = sheet().querySelector('.pt-big');
          return big.clientWidth > big.clientHeight && big.getAttribute('aria-label') === 'Pip\u2019s room with the ' + w[1].toLowerCase() && wholeSheet() || big.clientWidth + ' x ' + big.clientHeight + ', \u201c' + big.getAttribute('aria-label') + '\u201d, ' + wholeSheet();
        }, 'a picture of its room, wider than high')
        .ok(function () { return takes() === 'It takes ' + leavesOf(w[3]) + ', and Pip has ' + left + '.' || takes(); }, 'what it takes, and what Pip has')
        .tap('Get it').noOverlay()
        .until(function () { return under(g[0]) === 'In its room' && D.bar() === 'Things ' + leavesOf(left - w[3]) || under(g[0]) + ', \u201c' + D.bar() + '\u201d'; }, 'got: \u201cIn its room\u201d', 8000)
        .ok(function () { left -= w[3]; return true; }, leavesOf(w[3]) + ' less');
      state(t, function (v) { return v.on[g[1]] === g[0] || JSON.stringify(v.on); }, 'kept: ' + g[1] + ' = ' + g[0]);
    }
    given(t, { kind: 'cat', name: 'Pip', out: true });
    purseIs(t, { leaves: 500 });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () { before = pic(); return !!before && before.indexOf('wall-') < 0 || 'a wallpaper in a room that has none'; }, 'its room as it comes: bare');
    shop(t, 500);
    for (i = 0; i < four.length; i++) one(four[i], i);
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { full = pic(); return full !== before && full.indexOf('wall-stars') > 0 || 'its room is as before'; }, 'its room has all four, the stars on its wall among them');
    shop(t, 500 - 45 - 35 - 60 - 30);
    t.api('GET', '/api/pet/try?thing=waves&w=400&h=300', null, function (d) { return !!d && d.room === true && d.label === 'Pip\u2019s room with the wavy wallpaper' && /^<svg [^>]*width="400" height="300"/.test(d.picture) || JSON.stringify(d).slice(0, 160); })
      .api('GET', '/api/pet/try?thing=waves&w=400', null, function (d) { return !!d && /^<svg [^>]*width="400" height="320"/.test(d.picture) || String(d && d.picture).slice(0, 80); });
    // put away, and in again
    open(t, 'rugstar');
    drawn(t)
      .ok(function () { return !!ST.find('Put it away') && !ST.find('Get it') && !takes() || 'no way to put it away'; }, 'the rug it has: the way to put it away')
      .tap('Put it away').noOverlay()
      .until(function () { return under('rugstar') === 'Its own' || under('rugstar'); }, 'away: \u201cIts own\u201d', 8000);
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { norug = pic(); return norug !== full && norug !== before || 'its room is as it was'; }, 'its room without the rug: neither bare nor as it was with it');
    shop(t, 330);
    open(t, 'rugstar');
    t.tap('Put it in its room').noOverlay()
      .until(function () { return under('rugstar') === 'In its room' || under('rugstar'); }, 'in again', 8000);
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { return pic() === full || 'its room is not as it was with all four'; }, 'its room as it was with all four');
    shop(t, 330);
    // another wallpaper takes the first one's place
    open(t, 'dots');
    drawn(t).tap('Get it').noOverlay()
      .until(function () { return under('dots') === 'In its room' && under('stars') === 'Its own' || under('dots') + ', ' + under('stars'); }, 'dots on the wall now, the stars its own', 8000);
    state(t, function (v) { return v.on.wall === 'dots' && v.on.rug === 'rugstar' && v.on.shelf === 'cup' && v.on.window === 'curtains' && v.own.join() === 'stars,rugstar,cup,curtains,dots' || JSON.stringify([v.on, v.own]); }, 'kept: what is where, and what is its own');
    later(t);
    there(t, 'baby', 'calm')
      .ok(function () { return pic().indexOf('wall-dots') > 0 && pic().indexOf('wall-stars') < 0 || 'the wall is not dotted'; }, 'dots on its wall')
      // it stays as it is through what happens in the room
      .tap('Wash').tap(/^Bath/).noOverlay();
    // (the tub stands in the bathroom, which has tiles of its own; back in its room, everything is where it was)
    t.until(function () { return !!ST.find('Soap') && P.is('place') === 'bath' && pic().indexOf('wall-dots') < 0 || 'no tub, or its own wall around the tub'; }, 'in the tub, in the bathroom: its own wall is not there', 8000)
      .tap('Soap').wait(400).tap('Rinse').wait(400).tap('Dry').wait(400).tap('Dry') // (each a tap of its own: see quickBath in 65-petcare.js)
      .until(function () { return !!ST.find('Feed') && P.is('place') === 'room' && pic().indexOf('wall-dots') > 0 || 'still in the tub, or another wall'; }, 'out of the tub, back in its room: dots on the wall as before', 8000);
    state(t, function (v) { return v.on.wall === 'dots' && v.on.rug === 'rugstar' && v.on.shelf === 'cup' && v.on.window === 'curtains' && !v.bath || JSON.stringify([v.on, v.bath]); }, 'a bath takes none of it away');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ toys

  T('Toys: a toy got is a game in the Play menu, played from the shop and from the menu; its favourite game says so once; no toy, no game', function (t) {
    var errs = K.noErrors(t), fav = '', lines2 = {};
    function played(id, line) {
      // (rested, and a little later: one game after another)
      shape(t, 'rested and ready for ' + id, function (v, now) { well(v, now); v.rest = 90; v.fun = 30; });
      back(t);
      there(t, 'baby');
      t.tap('Play').tap(new RegExp('^' + id.charAt(0).toUpperCase() + id.slice(1))).noOverlay();
      P.there(t, 'baby', 'playing')
        .until(function () { return said().indexOf(line) === 0 || said(); }, id + ': \u201c' + line + '\u201d', 6000)
        .ok(function () { lines2[id] = said(); if (/Its favourite game!$/.test(said())) fav = fav ? fav + '+' + id : id; return true; }, 'what it says of it');
      clock(t, { add: 60000 });
    }
    given(t, { kind: 'rabbit', name: 'Pip', out: true });
    purseIs(t, { leaves: 200 });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Play')
      .until(function () { return title() === 'Play with Pip' && menu()._ === 'Ball,Peekaboo,Tickle,Pick up,Games' || menu()._; }, 'the games it knows without a toy: a ball, peekaboo, a tickle, up in the air', 6000)
      .ok(function () { var m = menu(); return m.Ball === 'A run after it: fun, and tiring' && m.Peekaboo === 'A quiet game' || JSON.stringify(m); }, 'each with what kind of game it is');
    shut(t)
      .api('POST', '/api/pet/do', { what: 'play', game: 'kite' }, function (d, st, err) { return st === 409 && /Pip has no kite yet\./.test(err && err.message || '') || st + ' ' + (err && err.message); });
    shop(t, 200);
    open(t, 'kite');
    drawn(t, 'the kite, seen in a game: Pip with it')
      .ok(function () { var big = sheet().querySelector('.pt-big'); return big.getAttribute('aria-label') === 'Pip with the kite' && big.clientWidth > big.clientHeight && takes() === 'It takes 35 leaves, and Pip has 200.' || big.getAttribute('aria-label') + ': ' + takes(); }, 'in its room, at play')
      .tap('Get it').noOverlay()
      .until(function () { return under('kite') === 'Its own' && D.bar() === 'Things 165 leaves' || under('kite') + ', \u201c' + D.bar() + '\u201d'; }, 'got: a toy is \u201cIts own\u201d (it is put nowhere)', 8000)
      .api('POST', '/api/pet/do', { what: 'use', thing: 'kite' }, function (d, st, err) { return st === 400 && /under Play/.test(err && err.message || '') || st + ' ' + (err && err.message); });
    open(t, 'kite');
    t.ok(function () { return !!ST.find('Play') && !ST.find('Get it') && wholeSheet() || 'no way to play'; }, 'its sheet has the way to play now')
      .tap({ text: 'Play', 'in': '#overlay' }).noOverlay();
    P.there(t, 'baby', 'playing')
      .until(function () { return D.bar() === 'Pip the rabbit' && said().indexOf('Pip runs with the kite!') === 0 || '\u201c' + D.bar() + '\u201d: ' + said(); }, 'played from the shop: back in its room, running with the kite', 8000);
    clock(t, { add: 60000 });
    back(t);
    there(t, 'baby').tap('Play')
      .until(function () { return menu()._ === 'Ball,Peekaboo,Kite,Tickle,Pick up,Games' || menu()._; }, 'the kite is a game now, after the two it always knew', 6000);
    shut(t);
    // every toy, and its favourite among the five games
    purseIs(t, { leaves: 100, own: ['kite', 'blocks', 'teddy'] });
    played('ball', 'Pip runs after the ball!');
    played('peekaboo', 'Peekaboo! Pip laughs.');
    played('blocks', 'Pip builds a tower. Down it comes!');
    played('kite', 'Pip runs with the kite!');
    played('teddy', 'Pip hugs its teddy.');
    t.ok(function () { return /^(ball|peekaboo|blocks|kite|teddy)$/.test(fav) || 'its favourite: \u201c' + fav + '\u201d of ' + JSON.stringify(lines2); }, 'exactly one of the five was its favourite game, and it said so');
    back(t);
    there(t, 'baby').tap('Play')
      .until(function () { return menu()._ === 'Ball,Peekaboo,Blocks,Kite,Teddy,Tickle,Pick up,Games' || menu()._; }, 'all seven in the menu', 6000)
      .ok(function () {
        var m = menu(), name = fav.charAt(0).toUpperCase() + fav.slice(1), k, n = 0;
        for (k in m) if (m.hasOwnProperty(k) && m[k] === 'Its favourite game') n++;
        return n === 1 && m[name] === 'Its favourite game' || JSON.stringify(m);
      }, 'and the menu knows its favourite');
    shut(t);
    shape(t, 'rested', function (v, now) { well(v, now); v.rest = 90; v.fun = 30; });
    back(t);
    there(t, 'baby');
    t.step('its favourite once more', function (done) { ST.press(ST.find('Play')); setTimeout(function () { var b = ST.find(new RegExp('^' + fav.charAt(0).toUpperCase() + fav.slice(1))); if (!b) return done('not in the menu'); ST.press(b); done(); }, 600); }).noOverlay();
    P.there(t, 'baby', 'playing')
      .ok(function () { return !/favourite/.test(said()) || said(); }, 'the second time it is no news');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ more than fits

  T('More than fits a screen: the whole shop reached by finger and page by page, at the usual and the biggest text in Mono; every word under a thing whole', function (t) {
    var errs = K.noErrors(t);
    function toEnd(mode) {
      if (mode === 'pages') {
        return t.ok(function () { return !!ST.find('Next page') || 'no page buttons'; }, 'more than fits: page buttons, as Settings say')
          .step('page by page to the last thing', function (done) {
            var n = 0;
            (function turn() {
              var b = ST.find('Next page');
              if (seen(tile('teddy'))) return done();
              if (!b || b.disabled || n++ > 30) return done('the last thing can\u2019t be reached page by page (it stands at ' + Math.round(boxOf(tile('teddy')).top) + ', the bar at ' + Math.round(floor()) + ')');
              b.click();
              setTimeout(turn, 450);
            })();
          });
      }
      return t.ok(function () { return !ST.find('Next page') || 'page buttons while the finger scrolls'; }, 'no page buttons: the finger scrolls')
        .step('scroll to the end with a finger', function (done) {
          var sc = bodyOf(tile('teddy'));
          if (!sc || !(sc.scrollHeight > sc.clientHeight + 4)) return done('the whole shop, and the page has nothing to scroll');
          sc.scrollTop = sc.scrollHeight;
          setTimeout(function () { done(seen(tile('teddy')) ? null : 'scrolled to its end, the last thing stands at ' + Math.round(boxOf(tile('teddy')).top)); }, 400);
        });
    }
    function look(set, what) {
      K.set(t, set);
      back(t);
      there(t, 'baby');
      shop(t, 74, 'the shop, ' + what);
      toEnd(set.scrollMode)
        .until(function () { return fits(tile('teddy').querySelector('.pt-pic')); }, what + ': the last thing is drawn', 8000)
        .ok(function () { return words('#view', ['Cap', 'On', 'Half-moon glasses', 'Garland of leaves', 'String of lights', 'In its room', 'Its own', 'Teddy']); }, what + ': every word under a thing is whole, none cut in two')
        .ok(function () {
          var a = boxOf(tile('blocks')), b = boxOf(tile('kite')), c = boxOf(tile('teddy'));
          return Math.abs(a.top - b.top) < 0.6 && Math.abs(a.top - c.top) < 0.6 && a.right <= b.left && b.right <= c.left || [a.top, b.top, c.top].join(' ');
        }, what + ': three to a row to the last row');
      t.step('open the last thing', function (done) { ST.press(tile('teddy')); setTimeout(function () { done(); }, 300); })
        .until(function () { return title() === 'Teddy' && fits(sheet().querySelector('.pt-big')) === true || title(); }, what + ': its sheet, with its picture', 8000)
        .ok(function () { return wholeSheet(); }, what + ': the sheet whole on the screen, its button in it');
      shut(t).back();
      there(t, 'baby');
    }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    purseIs(t, { leaves: 74, own: ['cap', 'square', 'bell', 'rugdots', 'cactus', 'curtains', 'kite'], on: { hat: 'cap', neck: 'bell', rug: 'rugdots', shelf: 'cactus', window: 'curtains' } });
    t.launch('pet');
    there(t, 'baby');
    look({ scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' }, 'by finger');
    look({ scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' }, 'page by page');
    look({ scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' }, 'page by page at the biggest text in Mono');
    look({ scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'serif' }, 'by finger at the biggest text in a serif');
    K.restore(t);
    errs.check();
    tidy(t);
  });

  T('Sixty days of leaves: the list reached by finger and page by page, its lines whole at the biggest text; nothing yet; a list and a shop that don\u2019t open', function (t) {
    var errs = K.noErrors(t);
    function days() { var el = ST.layer().querySelector('[data-days]'); return el ? el.querySelectorAll('.row') : []; }
    function list(what) {
      return t.tap('Its things').until(function () { return /^Things /.test(D.bar()); }, 'its things', 8000)
        .tap('Leaves')
        .until(function () { return D.bar() === 'Leaves 600 to spend' && days().length === 60 || '\u201c' + D.bar() + '\u201d, ' + days().length + ' days'; }, what + ': sixty days', 8000);
    }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    given(t, { kind: 'owl', name: 'Pip', out: true, days: 70 });
    purseIs(t, { leaves: 600, earned: 1900, days: 60 });
    K.set(t, { scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' });
    t.launch('pet');
    there(t, 'grown');
    list('page by page')
      .ok(function () { return line('Earned so far').end === '1900' && days()[0].querySelector('.r-title').textContent === 'Today' && !!ST.find('Next page') || line('Earned so far').end; }, 'earned 1900 in all; today first; page buttons')
      .step('page by page to the last way', function (done) {
        var n = 0;
        (function turn() {
          var last = line('A feast day'), b = ST.find('Next page');
          if (last && seen(last.el)) return done();
          if (!b || b.disabled || n++ > 40) return done('the last line can\u2019t be reached page by page');
          b.click();
          setTimeout(turn, 400);
        })();
      })
      .back().back();
    there(t, 'grown');
    K.set(t, { scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'mono' });
    back(t);
    there(t, 'grown');
    list('by finger, at the biggest text in Mono')
      .ok(function () {
        var l = lines(), i, s;
        for (i = 0; i < l.length; i++) {
          s = l[i].el.querySelector('.r-sub');
          if (s && P.cut(s)) return '\u201c' + l[i].sub + '\u201d is cut: ' + s.scrollWidth + ' x ' + s.scrollHeight + ' in ' + s.clientWidth + ' x ' + s.clientHeight;
          if (boxOf(l[i].el.querySelector('.r-title')).right > boxOf(l[i].el).right + 1) return '\u201c' + l[i].title + '\u201d runs out of its row';
        }
        return l.length === 2 + 60 + 10 || l.length + ' rows'; // (ten ways: a chapter quiz came with the reading companion, a game together with its games)
      }, 'every day\u2019s line and every way whole: nothing cut, nothing out of its row')
      .step('scroll to the end with a finger', function (done) {
        var last = line('A feast day'), sc = last && bodyOf(last.el);
        if (!sc || !(sc.scrollHeight > sc.clientHeight + 4)) return done('sixty days, and the page has nothing to scroll');
        sc.scrollTop = sc.scrollHeight;
        setTimeout(function () { done(seen(last.el) ? null : 'scrolled to its end, the last way is not on the screen'); }, 400);
      })
      .back().back();
    there(t, 'grown');
    K.restore(t);
    // nothing yet (a list as it is before the first look has counted anything)
    K.fake(t, '/api/pet/leaves', null, { leaves: 0, earned: 0, days: [], ways: [{ id: 'visit', name: 'Looking in', each: 2, most: 2 }] });
    t.tap('Its things').until(function () { return /^Things /.test(D.bar()); }, 'its things', 8000)
      .tap('Leaves')
      .until(function () { return D.bar() === 'Leaves 0 to spend' || D.bar(); }, 'a list of nothing', 8000)
      .see('No leaves yet. They come with what you do on this Kindle.')
      .ok(function () { return line('To spend').end === '0' && !ST.layer().querySelector('[data-days]') || 'days in an empty list'; }, 'nothing to spend, and no day')
      .back();
    K.unfake(t);
    // a list that doesn't open, and one more try
    K.fake(t, '/api/pet/leaves', 'The kernel is busy');
    t.tap('Leaves')
      .see('The list didn\u2019t open').see('The kernel is busy');
    K.unfake(t);
    t.tap('Try again')
      .until(function () { return D.bar() === 'Leaves 600 to spend' && days().length === 60 || D.bar(); }, 'tried again: there it is', 8000)
      .back().back();
    there(t, 'grown');
    // a shop that doesn't open
    K.fake(t, '/api/pet/things', 'The kernel is busy');
    t.tap('Its things')
      .see('The shop didn\u2019t open').see('The kernel is busy');
    K.unfake(t);
    t.tap('Try again')
      .until(function () { return D.bar() === 'Things 600 leaves' && things().length === GOODS.length || D.bar(); }, 'tried again: the shop', 8000)
      .back();
    there(t, 'grown');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ odd

  T('Odd: things kept in a state that makes no sense, two fingers on \u201cGet it\u201d, the shop left while its pictures are on their way, a full purse under the longest name', function (t) {
    var errs = K.noErrors(t);
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    given(t, { kind: 'hedgehog', name: 'Pip', out: true });
    purseIs(t, { leaves: 40 });
    // a state from another hand: things that are none, a hat before its eyes, a rug it has not, a debt
    shape(t, 'a state that makes no sense', function (v) {
      v.leaves = -40;
      v.own = ['cap', 'cap', 'umbrella', 7, 'kite', 'square'];
      v.on = { hat: 'square', glasses: 'square', rug: 'rugstar', toy: 'kite', neck: 5, pocket: 'cap' };
      v.toys = { kite: 3, chess: 9, ball: -2 };
    });
    t.launch('pet');
    there(t, 'baby')
      .ok(function () { return purse() === '0 leaves' || purse(); }, 'no debt: 0 leaves');
    shop(t, 0)
      .ok(function () { return under('cap') === 'Its own' && under('square') === 'On' && under('kite') === 'Its own' && under('rugstar') === '35 leaves' && under('party') === '15 leaves' || [under('cap'), under('square'), under('kite'), under('rugstar')].join(', '); },
        'what can be is kept: a cap and a kite of its own, the glasses on; the rug it never had is in the shop');
    t.api('GET', '/api/pet/things', null, function (d) { return !!d && d.leaves === 0 && d.owned === 3 || JSON.stringify([d && d.leaves, d && d.owned]); });
    open(t, 'party');
    t.ok(function () { return takes() === 'It takes 15 leaves, and Pip has none.' && !ST.find('Get it') && !!ST.find('How leaves come') || takes(); }, 'with no leaves, nothing can be got');
    shut(t).back();
    there(t, 'baby');
    // two fingers on "Get it": got once, paid once
    purseIs(t, { leaves: 40 });
    back(t);
    there(t, 'baby');
    shop(t, 40);
    open(t, 'cap');
    t.step('two fingers on \u201cGet it\u201d', function (done) { var b = ST.find('Get it'); if (!b) return done('no \u201cGet it\u201d'); b.click(); b.click(); setTimeout(function () { done(); }, 400); })
      .noOverlay()
      .until(function () { return under('cap') === 'On' && D.bar() === 'Things 20 leaves' || under('cap') + ', \u201c' + D.bar() + '\u201d'; }, 'one cap, paid once: 20 leaves left', 8000);
    state(t, function (v) { return v.leaves === 20 && v.own.join() === 'cap' || JSON.stringify([v.leaves, v.own]); }, 'kept: one cap, 20 leaves');
    t.back();
    there(t, 'baby');
    // left while its pictures are on their way, and while a thing's large picture is
    K.fake(t, '/api/pet/things?w=', null, undefined, 900);
    t.tap('Its things').until(function () { return things().length === GOODS.length; }, 'the shop\u2019s frames stand, their pictures on the way', 8000)
      .back();
    there(t, 'baby').wait(1200);
    K.unfake(t);
    K.fake(t, '/api/pet/try', null, undefined, 900);
    shop(t, 20);
    open(t, 'bell');
    shut(t).back();
    there(t, 'baby').wait(1200);
    K.unfake(t);
    errs.check();
    // a purse full to its brim under the longest name, at the biggest text in Mono: its things are still within reach
    shape(t, 'the longest name, and more leaves than can be', function (v, now) { well(v, now); v.name = 'Bartholomew Longwhiskers'; v.leaves = 5000000; v.earned = 5000000; v.own = ALL.slice(); });
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'mono' });
    back(t);
    there(t, 'baby')
      .ok(function () {
        var bar = ST.layer().querySelector('.bar'), b = ST.find('Its things') || ST.find('More');
        if (!b) return 'neither its things nor a menu in the bar';
        return bar.scrollWidth <= bar.clientWidth + 1 || 'the bar is ' + bar.scrollWidth + ' wide in ' + bar.clientWidth;
      }, 'a way to its things in the bar (or behind its menu), and the bar no wider than the screen')
      .tap('Its things')
      .until(function () { return D.bar().indexOf('Things') === 0 && things().length === GOODS.length || D.bar(); }, 'the shop', 8000)
      .ok(function () { var i, n = 0; for (i = 0; i < GOODS.length; i++) if (/^(Its own|On|In its room)$/.test(under(GOODS[i][0]))) n++; return n === GOODS.length || n + ' of ' + GOODS.length + ' are its own'; }, 'every thing its own: nothing left to get')
      .api('GET', '/api/pet/things', null, function (d) { return !!d && d.leaves === 99999 && d.owned === GOODS.length && d.all === GOODS.length || JSON.stringify([d && d.leaves, d && d.owned]); })
      .back();
    there(t, 'baby');
    K.restore(t);
    // and all of it goes with it
    t.api('POST', '/api/pet/do', { what: 'goodbye', sure: true }, function (d, st) { return st === 200 || 'goodbye: ' + st; })
      .api('GET', '/api/pet/things', null, function (d) { return !!d && d.leaves === 0 && d.owned === 0 || JSON.stringify([d && d.leaves, d && d.owned]); })
      .api('GET', '/api/pet/leaves', null, function (d) { return !!d && d.leaves === 0 && d.earned === 0 && d.days.length === 0 || JSON.stringify(d).slice(0, 120); });
    errs.check();
    tidy(t);
  });
})();

/* Companion care (pet.js, kernel/petcare.go, petprops.go): what is done for the
 * pet, as a person does it. Its six levels and what they are in words; the
 * larder, what it thinks of each thing, full, one sweet too many; a bath by
 * tile and by finger, its teeth, the floor, the potty and learning to go; the
 * ball, peekaboo, a tickle, up in the air; the thermometer, medicine and tea;
 * the lamp, a nap, its bedtime, woken too early, the morning; the places in
 * its room; About, its album (with nothing of the owner's, a little, and the
 * most it holds, reached by finger and page by page) and its growth chart
 * (one day, a few, more than there is room for); and the odd: a state from
 * before it had needs, one that makes no sense, a kernel that refuses, a sheet
 * open while its look changes, a page left while an answer is on the way.
 *
 * Its helpers are ST.pet's (64-pet.js); its clock is the kernel's.
 * Not checked here: the pixels of a picture (kernel/petcare_test.go draws every
 * scene of every kind; tools/scenes/pet.js and the sweeps measure the page).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.pet) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion care', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var room = P.room, is = P.is, pic = P.pic, said = P.said, sheet = P.sheet, rows = P.rows, fits = P.fits, care = P.care, spot = P.spot, spots = P.spots,
    level = P.level, word = P.word, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy, back = P.back, there = P.there, post = P.post;
  var MIN = 60000, HOUR = 3600000;
  var FOODS = [['porridge', 'Porridge'], ['soup', 'Soup'], ['fish', 'Fish'], ['pancakes', 'Pancakes'], ['pizza', 'Pizza'], ['sandwich', 'Sandwich'],
    ['apple', 'Apple'], ['berries', 'Berries'], ['carrot', 'Carrot'], ['banana', 'Banana'], ['melon', 'Melon'], ['mushroom', 'Mushroom'],
    ['nuts', 'Nuts'], ['cheese', 'Cheese'], ['seeds', 'Seeds'], ['cake', 'Cake'], ['honey', 'Honey'], ['biscuit', 'Biscuit']];
  var SHELF = [0, 6, 12, 15]; // (which of them is the first of its shelf) // (as the larder shows them: a shelf is a row)
  var TASTE = { '2': 'Loves it', '1': 'Likes it', '0': 'Not tried', '-1': 'No thanks' };

  function says(t, text, what) {
    return t.until(function () { return (text instanceof RegExp ? text.test(said()) : said() === text) || ST.pet.heard(text) || 'it says \u201c' + said() + '\u201d'; }, what || 'it says \u201c' + (text instanceof RegExp ? text.source : text) + '\u201d', 8000);
  }
  // Soap, rinse and the towel twice, each a tap of its own: with less than a third of a second between two
  // taps the page takes the second for the same touch while the first is still being answered, and drops
  // it (on a busy computer the second Dry was dropped, and the test read "A little more rubbing.").
  function quickBath(t) { return t.tap('Soap').wait(400).tap('Rinse').wait(400).tap('Dry').wait(400).tap('Dry'); }
  function mood(t, m) { return t.until(function () { return is('mood') === m || 'it is ' + is('mood') + ': \u201c' + said() + '\u201d'; }, 'it is ' + m, 8000); }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  // a menu's lines: what each is called, and what stands under it
  function menu() {
    var out = {}, s = sheet();
    U.each(s ? s.querySelectorAll('.menu-item') : [], function (m) {
      var b = m.querySelector('b'), sm = m.querySelector('small');
      if (b) out[ST.norm(b.textContent)] = sm ? ST.norm(sm.textContent) : '';
    });
    return out;
  }
  function opened(t, name, lines) {
    return t.until(function () {
      var m = menu(), k;
      if (title() !== name) return 'the sheet is \u201c' + title() + '\u201d';
      for (k in lines) if (lines.hasOwnProperty(k) && m[k] !== lines[k]) return k + ' says \u201c' + m[k] + '\u201d, not \u201c' + lines[k] + '\u201d';
      return true;
    }, 'the menu \u201c' + name + '\u201d', 6000);
  }
  function tileOf(label) { return document.querySelector('#view .pt-care .qs-tile[aria-label="' + label + '"]'); }
  function state(t, check) { return t.kv('pet', 'state', function (v) { return v ? check(v) : 'nothing is kept'; }); }
  function icon(el, name) { var d = document.createElement('div'); d.innerHTML = KOS.icon(name); return !!el && el.innerHTML.indexOf(d.innerHTML) === 0; }
  // one thing of the larder, pressed from inside a step (which one is known only then)
  function press(t, what, pick) {
    return t.step(what, function (done) {
      var id = pick(), el = id && sheet() && sheet().querySelector('.pt-food[data-food="' + id + '"]');
      if (!el) return done(what + ': \u201c' + id + '\u201d is not in the larder on screen');
      ST.press(el);
      setTimeout(function () { done(); }, 200);
    });
  }
  // the moment is over (what it does, and what is said of it), and somebody looks in again
  function passed(t, ms) { clock(t, { add: ms || 7000 }); return back(t); }
  function levels() { return [level('food'), level('rest'), level('clean'), level('fun'), level('close'), level('health')].join(', '); }
  function boxOf(el) { return el.getBoundingClientRect(); }

  // ------------------------------------------------------------------ levels

  T('How it is: six levels under their pictograms, the same in words in a sheet, and they fall by the clock but never to nothing', function (t) {
    var WANT = [['food', 62, 'Food', 'Fine', 'bowl'], ['rest', 88, 'Energy', 'Wide awake', 'bolt'], ['clean', 38, 'Clean', 'A bit dusty', 'drop'], ['fun', 71, 'Fun', 'Fine', 'ball'],
      ['close', 12, 'Closeness', 'Misses you', 'heart'], ['health', 100, 'Health', 'Well', 'aid']];
    given(t, { kind: 'fox', name: 'Pip', out: true });
    shape(t, 'it misses its owner', function (v, now) { well(v, now); v.food = 62; v.rest = 88; v.clean = 38; v.fun = 71; v.close = 12; });
    t.launch('pet');
    there(t, 'baby', 'wants')
      .ok(function () { return /^(Pip wants to be near you\.|Pip would like a cuddle\.)$/.test(said()) || '\u201c' + said() + '\u201d'; }, 'it says what it wishes for')
      .ok(function () {
        var cells = document.querySelectorAll('#view .pt-need'), i;
        if (cells.length !== 6) return cells.length + ' levels';
        for (i = 0; i < 6; i++) {
          if (cells[i].getAttribute('data-need') !== WANT[i][0]) return 'level ' + i + ' is ' + cells[i].getAttribute('data-need');
          if (level(WANT[i][0]) !== WANT[i][1]) return WANT[i][2] + ' stands at ' + level(WANT[i][0]) + ', not at ' + WANT[i][1];
          if (word(WANT[i][0]) !== WANT[i][2] + ': ' + WANT[i][3]) return WANT[i][2] + ' is called \u201c' + word(WANT[i][0]) + '\u201d';
          if (!icon(cells[i], WANT[i][4])) return WANT[i][2] + ' has another pictogram than ' + WANT[i][4];
        }
        return true;
      }, 'six levels in their order: each as long as its number, with its pictogram and its word')
      .ok(function () {
        var cells = document.querySelectorAll('#view .pt-need'), ts = document.querySelectorAll('#view .pt-care .qs-tile > div'), i, w0 = boxOf(cells[0]).width;
        for (i = 0; i < 6; i++) {
          var ic = boxOf(cells[i].querySelector('.ic')), m = boxOf(cells[i].querySelector('.meter'));
          if (Math.abs(boxOf(cells[i]).width - w0) > 1.1) return 'level ' + i + ' is ' + boxOf(cells[i]).width + ' wide, the first ' + w0;
          if (Math.abs((ic.left + ic.right) / 2 - (m.left + m.right) / 2) > 0.6) return 'the pictogram of level ' + i + ' stands ' + ((ic.left + ic.right) / 2 - (m.left + m.right) / 2) + ' off the middle of its bar';
        }
        var first = boxOf(cells[0].querySelector('.meter')), last = boxOf(cells[5].querySelector('.meter')), a = boxOf(ts[0]), b = boxOf(ts[ts.length - 1]);
        if (Math.abs(first.left - a.left) > 1.1 || Math.abs(last.right - b.right) > 1.1) return 'the levels go from ' + first.left + ' to ' + last.right + ', the tiles under them from ' + a.left + ' to ' + b.right;
        return P.whole();
      }, 'six of one width, each pictogram over the middle of its bar, the row as wide as the tiles under it, and nothing to scroll')
      .tap('How it is')
      .until(function () { return title() === 'How Pip is' || 'the sheet is \u201c' + title() + '\u201d'; }, 'the sheet \u201cHow Pip is\u201d')
      .ok(function () {
        var r = rows(), ms = sheet().querySelectorAll('.meter'), i, w0;
        for (i = 0; i < 6; i++) if (r[WANT[i][2]] !== WANT[i][3]) return WANT[i][2] + ' says \u201c' + r[WANT[i][2]] + '\u201d';
        if (ms.length !== 6) return ms.length + ' bars';
        w0 = boxOf(ms[0]).width;
        for (i = 0; i < 6; i++) {
          if (parseFloat(ms[i].firstChild.style.width) !== WANT[i][1]) return 'the bar of ' + WANT[i][2] + ' stands at ' + ms[i].firstChild.style.width;
          if (Math.abs(boxOf(ms[i]).width - w0) > 0.6 || w0 < 100) return 'the bar of ' + WANT[i][2] + ' is ' + boxOf(ms[i]).width + ' long, the first ' + w0;
        }
        // the name's capitals and the bar's end stand as far from the hairline over them as from the one
        // under them (4 px low until 29 Dec 2026; the capital's top reckoned from the sans's own figures)
        for (i = 0; i < 6; i++) {
          var row = ms[i].parentNode.parentNode, name = row.querySelector('.r-title'), f = parseFloat(getComputedStyle(name).fontSize), a = boxOf(row), n = boxOf(name);
          var over = n.top + (n.height - 1.117 * f) / 2 + 0.189 * f - a.top, under = a.bottom - boxOf(ms[i]).bottom;
          if (Math.abs(over - under) > 3) return WANT[i][2] + ' stands ' + over.toFixed(1) + ' under its line and ' + under.toFixed(1) + ' over the next';
        }
        return true;
      }, 'each level in a word, and six bars of one length')
      .tap('$.scrim', 'tap outside the sheet').noOverlay();
    // two hours on: each has fallen by its own pace, and what was lowest stays at "it wants something"
    passed(t, 2 * HOUR);
    t.until(function () { return level('food') === 55 && level('rest') === 78 && level('clean') === 35 && level('fun') === 63 && level('close') === 10 || levels(); }, 'two hours on: 55, 78, 35, 63, and closeness no lower than 10', 8000);
    // three weeks alone: it has not died, it is not ill, and it is glad
    passed(t, 20 * P.DAY);
    there(t, 'young', 'glad')
      .ok(function () { return said() === 'Pip is so glad that you are here.' || '\u201c' + said() + '\u201d'; }, 'no blame: it is glad')
      .ok(function () { return level('food') === 10 && level('clean') === 10 && level('fun') === 10 && level('close') === 10 && level('health') === 100 || levels(); }, 'every level at \u201cit wants something\u201d, none lower, and it is well');
    passed(t, 9000);
    t.until(function () { return (is('mood') === 'wants' || is('mood') === 'sleepy') && said() !== 'Pip is so glad that you are here.' || is('mood') + ': \u201c' + said() + '\u201d'; }, 'then it says what it would like', 8000);
    tidy(t);
  });

  // ------------------------------------------------------------------ food

  // where a name, a mark and a picture stand in a food's box
  function foodsOf() { return sheet().querySelectorAll('.pt-food:not(.pt-wish)'); }
  T('Feed: the larder\u2019s four shelves, what it thinks of each thing, full, crumbs, and one sweet too many', function (t) {
    var tastes = {}, before = '';
    function one(n) { for (var i = 0; i < FOODS.length; i++) if (tastes[FOODS[i][0]] === n) return FOODS[i][0]; return ''; }
    function treat() { var l = ['honey', 'cake', 'biscuit'], i; for (i = 0; i < 3; i++) if (tastes[l[i]] > 0) return l[i]; return ''; }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    // what this one likes is its own from the egg on: found out by offering each thing once
    U.each(FOODS, function (f) {
      shape(t, 'peckish', function (v, now) { well(v, now); v.food = 50; });
      t.api('POST', '/api/pet/do', { what: 'feed', food: f[0] }, function (d, st) {
        if (st !== 200 || !d.pet) return 'feeding ' + f[0] + ': ' + st;
        tastes[f[0]] = /doesn\u2019t like/.test(d.pet.line) ? -1 : /loves/.test(d.pet.line) ? 2 : 1;
        return /^Now you know: Pip (loves|doesn\u2019t like) |^Pip eats the /.test(d.pet.line) || 'offered ' + f[0] + ' for the first time, it says \u201c' + d.pet.line + '\u201d';
      });
    });
    t.ok(function () {
      var n = { '2': 0, '1': 0, '-1': 0 }, k;
      for (k in tastes) if (tastes.hasOwnProperty(k)) n[tastes[k]]++;
      return tastes.berries === 2 && n['2'] === 3 && n['-1'] === 3 && n['1'] === 12 || JSON.stringify(tastes);
    }, 'a fox loves berries and two things more, likes twelve, and has three it doesn\u2019t');
    shape(t, 'peckish', function (v, now) { well(v, now); v.food = 50; });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () { before = pic(); return true; }, 'calm')
      .tap('Feed')
      .until(function () { return title() === 'Feed Pip' || 'the sheet is \u201c' + title() + '\u201d'; }, 'the larder: \u201cFeed Pip\u201d')
      .ok(function () {
        var hs = sheet().querySelectorAll('.pt-larder .section-title'), ts = foodsOf(), names = [], i;
        U.each(hs, function (x) { names.push(ST.norm(x.textContent)); });
        if (names.join(',') !== 'Meals,Garden,Snacks,Treats') return 'the shelves are ' + names.join(', ');
        if (ts.length !== 18) return ts.length + ' things';
        for (i = 0; i < 18; i++) {
          var nm = ST.norm(ts[i].querySelector('.pt-cap').textContent), mark = ts[i].querySelector('.pt-sub'), n = tastes[FOODS[i][0]], want = TASTE[String(n)];
          var sub = !mark ? '' : mark.querySelector('svg') ? 'heart' : ST.norm(mark.textContent);
          if (ts[i].getAttribute('data-food') !== FOODS[i][0] || nm !== FOODS[i][1]) return 'thing ' + i + ' is ' + nm;
          if (sub !== { '2': 'heart', '1': '', '-1': 'No thanks' }[n] || ts[i].getAttribute('aria-label') !== FOODS[i][1] + ', ' + want.toLowerCase()) return nm + ' says \u201c' + sub + '\u201d, and it is: ' + want;
        }
        return true;
      }, 'four shelves by name, each with its own things; a heart by what it loves, \u201cNo thanks\u201d by what it doesn\u2019t like, nothing by what it likes')
      .until(function () {
        var ts = foodsOf(), i, r;
        for (i = 0; i < ts.length; i++) { r = fits(ts[i].querySelector('.pt-fpic')); if (r !== true) return ts[i].getAttribute('aria-label') + ': ' + r; }
        return true;
      }, 'each has its picture, as large as its frame', 8000)
      .ok(function () {
        var hs = sheet().querySelectorAll('.pt-larder .section-title'), ts = foodsOf(), grid = boxOf(ts[0].parentNode), i, a = boxOf(ts[0]), gap = boxOf(ts[1]).left - a.right;
        if (Math.abs(a.left - grid.left) > 0.6 || Math.abs(boxOf(ts[2]).right - grid.right) > 1.1) return 'a row goes from ' + a.left + ' to ' + boxOf(ts[2]).right + ' in ' + grid.left + ' to ' + grid.right;
        for (i = 0; i < 18; i++) {
          var r = boxOf(ts[i]), col = boxOf(ts[i % 3]), pic = boxOf(ts[i].querySelector('.pt-fpic')), cap = boxOf(ts[i].querySelector('.pt-cap'));
          if (Math.abs(r.left - col.left) > 0.6 || Math.abs(r.width - col.width) > 0.6 || Math.abs(r.width - a.width) > 1.1 || Math.abs(r.height - a.height) > 0.6) return FOODS[i][1] + ' is ' + r.width + ' x ' + r.height + ' at ' + r.left + '; the first ' + a.width + ' x ' + a.height;
          if (i % 3 && Math.abs((r.left - boxOf(ts[i - 1]).right) - gap) > 1.1) return 'the gap before ' + FOODS[i][1] + ' is ' + (r.left - boxOf(ts[i - 1]).right) + ', the first ' + gap;
          if (i % 3 && Math.abs(r.top - boxOf(ts[i - 1]).top) > 0.6) return FOODS[i][1] + ' is not in one line with the one before';
          if ((i === 3 || i === 9) && Math.abs(r.top - boxOf(ts[i - 3]).bottom - gap) > 1.1) return 'the second row of a shelf is ' + (r.top - boxOf(ts[i - 3]).bottom) + ' under the first, and ' + gap + ' beside each other';
          if (pic.right > cap.left + 0.6 || cap.right > r.right - 3) return FOODS[i][1] + ': its picture ends at ' + pic.right + ', its name goes from ' + cap.left + ' to ' + cap.right + ' in a box to ' + r.right;
        }
        // each shelf's name over its own things, nearer to them than to the shelf above
        for (i = 0; i < 4; i++) {
          var hd = boxOf(hs[i]), own = boxOf(ts[SHELF[i]]).top - hd.bottom;
          if (Math.abs(hd.left - a.left) > 0.6 || own < 0) return 'the name of shelf ' + i + ' stands at ' + hd.left + ', ' + own + ' above its things';
          if (i && hd.top - boxOf(ts[SHELF[i] - 1]).bottom < own * 1.5) return 'shelf ' + i + ': ' + own + ' px to its own things, ' + (hd.top - boxOf(ts[SHELF[i] - 1]).bottom) + ' to the shelf above';
        }
        var sb = sheet().querySelector('.sheet-body');
        if (sb && sb.scrollHeight - sb.clientHeight > ST.lack()) return 'the larder has to be scrolled at the usual text size: ' + sb.scrollHeight + ' px in a place of ' + sb.clientHeight;
        return boxOf(sheet()).top >= 0 || 'the sheet begins above the screen';
      }, 'a shelf is rows of three under its name, the same gaps beside and under each other, edge to edge, and all eighteen on one screen')
      .api('GET', '/api/pet/larder', null, function (d) {
        var n = 0, bad = '';
        U.each(d && d.groups || [], function (g) { U.each(g.foods, function (f) { n++; if (f.picture || f.taste !== tastes[f.id]) bad = f.id; }); });
        return n === 18 && !bad || 'the larder: ' + n + ' things, ' + bad;
      })
      .api('GET', '/api/pet/larder?w=120', null, function (d) { var f = d && d.groups && d.groups[3].foods[0]; return !!f && /^<svg [^>]*width="120" height="120"/.test(f.picture) || JSON.stringify(f).slice(0, 160); })
      .tap(/^Berries, /)
      .noOverlay();
    there(t, 'baby', 'eating')
      .ok(function () { return said() === 'Pip loves berries!' && level('food') === 60 && pic() !== before || '\u201c' + said() + '\u201d, food ' + level('food'); }, 'it eats them, says so, and is less hungry');
    state(t, function (v) { return v.care && v.care.fed >= 1 && v.due > 0 && v.meals >= 1 || JSON.stringify(v).slice(0, 300); });
    passed(t);
    there(t, 'baby', 'calm')
      .ok(function () { return pic() === before || 'after its meal it looks another way'; }, 'after its meal: as before')
      // something it doesn't like, while it is not hungry: it turns away, and nothing is eaten
      .tap('Feed');
    press(t, 'offer one it doesn\u2019t like', function () { return one(-1); }).noOverlay();
    says(t, /^Pip turns away: it doesn\u2019t like [a-z]+\.$/, 'it turns away')
      .ok(function () { return level('food') === 60 && is('mood') === 'calm' || 'food ' + level('food') + ', ' + is('mood'); }, 'nothing eaten');
    // hungry enough, it eats that too
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 30; });
    back(t).tap('Feed');
    press(t, 'offer it again', function () { return one(-1); }).noOverlay();
    there(t, 'baby', 'eating');
    says(t, /^Pip eats the [a-z]+, but would rather have something else\.$/, 'hungry: it eats it, and says what it thinks');
    // full: no more meals, but there is always room for a sweet
    shape(t, 'full', function (v, now) { well(v, now); v.food = 99; });
    back(t).tap('Feed').tap(/^Porridge, /).noOverlay();
    says(t, 'Pip is full.').ok(function () { return is('mood') === 'calm' && level('food') === 99 || is('mood') + ', food ' + level('food'); }, 'nothing eaten');
    t.tap('Feed');
    press(t, 'a sweet it likes', treat).noOverlay();
    there(t, 'baby', 'eating').ok(function () { return level('food') === 100 || 'food ' + level('food'); }, 'a sweet goes in all the same');
    // cake leaves crumbs
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 20; });
    back(t)
      // (waited for: the room is drawn when its data has come, and on a busy computer this look came
      // first and found no room at all, in the whole run of the evening of 28 Dec 2026)
      .until(function () { return spots() === 'head,tummy,lamp' || spots(); }, 'a clean floor')
      .tap('Feed').tap(/^Cake, /).noOverlay();
    there(t, 'baby', 'eating')
      .until(function () { var m = spot('mess'); return !!m && m.getAttribute('aria-label') === 'What lies on the floor' || 'places: ' + spots(); }, 'crumbs on the floor, and a place to tidy them from');
    state(t, function (v) { return v.mess && v.mess.join() === 'crumbs' || JSON.stringify(v.mess); });
    // four sweets in an afternoon: a tummy ache
    shape(t, 'no sweets yet', function (v, now) { well(v, now); v.food = 20; });
    U.each([1, 2, 3], function () {
      t.api('POST', '/api/pet/do', { what: 'feed', food: 'biscuit' }, function (d, st) { return st === 200 && !d.pet.sick || 'a biscuit: ' + st + ', ' + (d.pet && d.pet.sick); });
      shape(t, 'hungry again', function (v) { v.food = 20; });
    });
    back(t).tap('Feed').tap(/^Biscuit, /).noOverlay();
    says(t, 'One sweet too many: Pip has a tummy ache.');
    passed(t);
    there(t, 'baby', 'sick')
      .ok(function () { return said() === 'Pip doesn\u2019t feel well.' && level('health') === 45 && word('health') === 'Health: Not well' || '\u201c' + said() + '\u201d, health ' + level('health') + ', ' + word('health'); }, 'it is not well, and nobody has looked yet what it is')
      .tap('Feed').tap(/^Honey, /).noOverlay();
    says(t, 'No sweets with a tummy ache.');
    t.tap('Feed').tap(/^Soup, /).noOverlay();
    says(t, /^Pip eats the soup|^Pip loves soup!$/, 'soup is still taken');
    // the larder doesn't open: said, and nothing half
    K.fake(t, '/api/pet/larder', 'The Kindle is busy');
    t.tap('Feed').toast('The Kindle is busy').ok(function () { return !sheet() || 'a sheet opened all the same'; }, 'no larder, no sheet');
    K.unfake(t);
    K.fake(t, '/api/pet/larder', null, { nothing: true });
    t.tap('Feed').toast('The larder is shut').ok(function () { return !sheet() || 'a sheet opened all the same'; }, 'an answer that is no larder: said so');
    K.unfake(t);
    tidy(t);
  });

  // ------------------------------------------------------------------ washing

  T('Wash: the potty and learning to go, the floor tidied from the menu and by a finger, its teeth', function (t) {
    given(t, { kind: 'cat', name: 'Pip', out: true });
    shape(t, 'it has to go, and things lie about', function (v, now) { well(v, now); v.clean = 30; v.mess = ['drop', 'crumbs']; v.due = now - 1000; v.meals = 2; });
    t.launch('pet');
    there(t, 'baby', 'needs');
    says(t, 'Pip has to go!')
      .ok(function () { return spots() === 'head,tummy,lamp,mess' || spots(); }, 'what lies on the floor is a place too')
      .tap('Wash');
    opened(t, 'Wash Pip', { 'Bath': 'Soap, rinse and a towel', 'Brush teeth': 'Best after a meal', 'Tidy up': '2 things lie on the floor', 'Potty': 'Pip has to go' })
      .tap(/^Potty/).noOverlay();
    says(t, 'Well done, Pip!');
    mood(t, 'glad');
    state(t, function (v) { return v.trained === 1 && !v.due || 'trained ' + v.trained + ', due ' + v.due; });
    t.tap('Wash');
    opened(t, 'Wash Pip', { 'Potty': 'Some time after a meal' }).tap(/^Tidy up/).noOverlay();
    says(t, 'All tidy again.')
      .until(function () { return spots() === 'head,tummy,lamp' || spots(); }, 'the floor is clear, and its place has gone');
    state(t, function (v) { return !v.mess || !v.mess.length || JSON.stringify(v.mess); });
    t.tap('Wash');
    opened(t, 'Wash Pip', { 'Tidy up': 'Nothing lies about' }).tap(/^Tidy up/).noOverlay();
    says(t, 'Nothing lies about.');
    // one thing, tidied by a finger on it
    shape(t, 'something lies on the floor', function (v, now) { well(v, now); v.mess = ['drop']; });
    back(t).tap('Wash');
    opened(t, 'Wash Pip', { 'Tidy up': 'Something lies on the floor' }).tap('$.scrim', 'tap outside the sheet').noOverlay()
      .tap('What lies on the floor');
    says(t, 'All tidy again.').until(function () { return !spot('mess') || spots(); }, 'gone');
    // its teeth: after a meal, and not twice
    shape(t, 'two meals since its teeth were brushed', function (v, now) { well(v, now); v.meals = 2; v.teeth = 0; v.clean = 60; });
    back(t).tap('Wash').tap(/^Brush teeth/).noOverlay();
    says(t, 'Brushed. Pip shows its teeth.');
    mood(t, 'glad').ok(function () { return level('clean') === 68 || 'clean ' + level('clean'); }, 'a little cleaner');
    state(t, function (v) { return !v.meals && v.teeth > 0 && v.care.washed >= 1 || 'meals ' + v.meals + ', teeth ' + v.teeth; });
    t.tap('Wash').tap(/^Brush teeth/).noOverlay();
    says(t, 'They shine already.');
    // not yet time, but soon: it goes to be on the safe side; much too early: it doesn't
    shape(t, 'it has to go in half an hour', function (v, now) { well(v, now); v.due = now + 30 * MIN; });
    back(t).tap('Wash').tap(/^Potty/).noOverlay();
    says(t, 'Pip went, to be on the safe side.');
    state(t, function (v) { return !v.due && v.trained === 1 || 'due ' + v.due + ', trained ' + v.trained; }); // (the one time it went in time, earlier: this one taught it nothing)
    t.tap('Wash').tap(/^Potty/).noOverlay();
    says(t, 'Pip doesn\u2019t have to go.');
    // the fifth time in time: it has learnt it, and goes by itself from then on
    shape(t, 'four times in time, and it has to go', function (v, now) { well(v, now); v.trained = 4; v.due = now - 1000; });
    back(t).tap('Wash').tap(/^Potty/).noOverlay();
    says(t, 'Well done! From now on Pip goes by itself.');
    t.tap('Wash');
    opened(t, 'Wash Pip', { 'Potty': 'Pip goes by itself' }).tap('$.scrim', 'tap outside the sheet').noOverlay();
    // nobody came in time: something lies on the floor, and nobody is blamed
    shape(t, 'it had to go an hour ago', function (v, now) { well(v, now); v.trained = 0; v.at = v.seen = v.touched = now - HOUR; v.due = now - HOUR; });
    back(t)
      .until(function () { return !!spot('mess') || spots(); }, 'too late: something lies on the floor', 8000)
      .ok(function () { return is('mood') !== 'needs' && !/has to go/.test(said()) || is('mood') + ': \u201c' + said() + '\u201d'; }, 'and it no longer has to go');
    tidy(t);
  });

  T('A bath: soap by its tile, by a tap and by a rubbing finger, rinse, towel; each step in its order, and what happens when it is left in the tub', function (t) {
    var dry = '';
    function rub(way) { // a finger put on it, moved so far to the right, and lifted: the tap that ends it comes too
      return function (done) {
        var el = spot('pet'), r = el && boxOf(el), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), x, y, n = 0;
        if (!el) return done('it is not in the tub');
        x = r.left + 4; y = r.top + r.height / 2;
        KOS.drive.mouse(el, 'mousedown', x, y);
        (function go() {
          if (n++ < 8) { x += way * rem / 8; KOS.drive.mouse(el, 'mousemove', x, y); return setTimeout(go, 15); }
          KOS.drive.mouse(el, 'mouseup', x, y);
          el.click();
          setTimeout(function () { done(); }, 300);
        })();
      };
    }
    given(t, { kind: 'rabbit', name: 'Pip', out: true });
    shape(t, 'dusty', function (v, now) { well(v, now); v.clean = 30; });
    t.launch('pet');
    there(t, 'baby', 'calm').ok(function () { dry = pic(); return care() === 'Feed,Wash,Play,Heal,Sleep'; }, 'on its rug')
      .tap('Wash').tap(/^Bath/).noOverlay();
    mood(t, 'bath');
    says(t, 'Into the tub! Now the soap.')
      .ok(function () {
        var g = document.querySelector('#view .pt-care'), ts = g.querySelectorAll('.qs-tile'), a = boxOf(ts[0]), b = boxOf(ts[1]), c = boxOf(ts[2]);
        if (care() !== 'Soap,Rinse,Dry' || !/\bc3\b/.test(g.className)) return 'under the tub: ' + care();
        if (Math.abs(a.width - b.width) > 1.1 || Math.abs(b.width - c.width) > 1.1 || Math.abs(a.top - c.top) > 0.6) return 'the three are ' + a.width + ', ' + b.width + ' and ' + c.width + ' wide';
        return P.whole();
      }, 'the bath\u2019s three in a row of thirds, and still nothing to scroll')
      // (the tub stands in the bathroom: its lamp is in its own room, and is not to be touched from here)
      .ok(function () { return spots() === 'pet' && spot('pet').getAttribute('aria-label') === 'Rub Pip' && pic() !== dry && is('place') === 'bath' || spots() + ', in the ' + is('place'); }, 'in the tub, in the bathroom, it is rubbed, not stroked; no lamp there')
      .api('POST', '/api/pet/do', { what: 'lamp' }, function (d) { return d && d.pet && d.pet.line === 'Pip is in the tub.' && d.pet.mood === 'bath' || JSON.stringify(d).slice(0, 160); }, 'a lamp switched all the same: \u201cPip is in the tub.\u201d, and it stays there');
    t.tap('Rinse');
    says(t, 'No foam yet: the soap first.');
    // only wet: the towel takes it out again, a little cleaner
    t.tap('Dry');
    says(t, 'Dry again.')
      .until(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && level('clean') === 40 || care() + ', clean ' + level('clean'); }, 'out of the tub, a little cleaner');
    t.tap('Wash').tap(/^Bath/).noOverlay();
    mood(t, 'bath');
    t.tap('Soap');
    says(t, 'More foam!');
    t.tap('Rub Pip');
    says(t, 'Almost a cloud.');
    // a finger that has only just moved is a tap, and a tap is one rub; a long way is one rub for each stretch of it
    t.step('a finger rubs it, three and a half widths of a letter far', rub(3.5));
    says(t, 'All foam. Now rinse it off.');
    state(t, function (v) { return v.bath === 1 && v.foam === 3 || 'bath ' + v.bath + ', foam ' + v.foam; });
    t.wait(800).tap('Soap');
    says(t, 'More won\u2019t fit. Now rinse it off.');
    t.tap('Dry');
    says(t, 'First rinse the foam off.');
    t.tap('Rinse');
    says(t, 'Rinsed. Now the towel.');
    t.tap('Soap');
    says(t, 'The foam is rinsed off already.');
    t.tap('Rinse');
    says(t, 'Rinsed already. Now the towel.');
    t.tap('Dry');
    says(t, 'A little more rubbing.');
    state(t, function (v) { return v.bath === 3 || 'bath ' + v.bath; });
    t.wait(800).step('the towel, by a rubbing finger', rub(3.5));
    says(t, 'All clean and fluffy!');
    mood(t, 'glad')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && level('clean') === 100 && spots() === 'head,tummy,lamp' || care() + ', clean ' + level('clean') + ', ' + spots(); }, 'out, clean all over, and its five tiles again');
    state(t, function (v) { return !v.bath && !v.foam && v.care.washed === 1 || JSON.stringify(v).slice(0, 300); });
    // a little soap only: clean, but not fluffy
    shape(t, 'dusty', function (v, now) { well(v, now); v.clean = 30; });
    back(t).tap('Wash').tap(/^Bath/).noOverlay();
    mood(t, 'bath');
    quickBath(t);
    says(t, 'Clean again.').ok(function () { return level('clean') === 60 || 'clean ' + level('clean'); }, 'as clean as there was foam');
    // what can't be done from the tub's own tiles is refused by the kernel in a sentence
    t.api('POST', '/api/pet/do', { what: 'soap' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is not in the tub.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'rinse' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is not in the tub.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'dry' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is not in the tub.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'rub' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is not in the tub.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'bath' }, function (d, st) { return st === 200 && d.pet.mood === 'bath' || st + ' ' + (d.pet && d.pet.mood); })
      .api('POST', '/api/pet/do', { what: 'bath' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is in the tub already.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'feed', food: 'soup' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is in the tub.' && d.pet.mood === 'bath' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'play', game: 'ball' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is in the tub.' || st + ' ' + (d.pet && d.pet.line); })
      .api('POST', '/api/pet/do', { what: 'tickle' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is in the tub.' || st + ' ' + (d.pet && d.pet.line); });
    // left in the water for more than ten minutes: it climbs out by itself, wet, and catches a cold
    passed(t, 11 * MIN);
    there(t, 'baby', 'sick')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && said() === 'Pip doesn\u2019t feel well.' && level('health') === 35 || care() + ': \u201c' + said() + '\u201d, health ' + level('health'); }, 'out by itself, and not well')
      .tap('Wash').tap(/^Bath/).noOverlay();
    says(t, 'Not with a cold: Pip stays dry today.').ok(function () { return is('mood') === 'sick' || is('mood'); }, 'no bath with a cold');
    tidy(t);
  });

  // ------------------------------------------------------------------ playing

  T('Play: the ball, peekaboo, a tickle, up in the air by the menu and by a held finger; too tired, not well, not in the mood', function (t) {
    given(t, { kind: 'hamster', name: 'Pip', out: true });
    shape(t, 'bored', function (v, now) { well(v, now); v.fun = 30; v.rest = 60; v.close = 50; });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Play');
    opened(t, 'Play with Pip', { 'Ball': 'A run after it: fun, and tiring', 'Peekaboo': 'A quiet game', 'Tickle': 'A giggle', 'Pick up': 'Up in the air, and close' })
      .tap(/^Ball/).noOverlay();
    mood(t, 'playing');
    // (One of its five games is its favourite, its own from the egg on, by the
    // very millisecond the egg came: ten more fun, and it says so the first
    // time. So in one run of five the ball is, in another Peekaboo, and this
    // test compared the bare sentence and the bare figure: it fell once in a
    // while, four times on 27 Dec 2026, and was taken for a slow computer.)
    var fav = { ball: 0, peekaboo: 0 };
    function played(id, line) {
      return t.until(function () {
        var s = said(), more = line + ' Its favourite game!';
        if (s === more || ST.pet.heard(more)) { fav[id] = 10; return true; }
        if (s === line || ST.pet.heard(line)) { fav[id] = 0; return true; }
        return 'it says \u201c' + s + '\u201d';
      }, 'it says \u201c' + line + '\u201d, and that it is its favourite game if it is');
    }
    played('ball', 'Pip runs after the ball!')
      .ok(function () { return level('fun') === 60 + fav.ball && level('rest') === 52 && level('food') === 86 && level('close') === 55 || levels() + ' (its favourite: ' + JSON.stringify(fav) + ')'; }, 'more fun, closer, and a little tired and hungry from it');
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    mood(t, 'playing');
    played('peekaboo', 'Peekaboo! Pip laughs.')
      .ok(function () { return level('fun') === 78 + fav.ball + fav.peekaboo && level('rest') === 50 && level('close') === 63 || levels() + ' (its favourite: ' + JSON.stringify(fav) + ')'; }, 'a quiet game: fun, and hardly tiring')
      .ok(function () { return fav.ball + fav.peekaboo <= 10 || 'two favourite games'; }, 'one favourite at the most');
    t.tap('Play').tap(/^Tickle/).noOverlay();
    mood(t, 'glad');
    says(t, 'Pip giggles.');
    t.tap('Play').tap(/^Pick up/).noOverlay();
    mood(t, 'held');
    says(t, 'Up you go, Pip!').ok(function () { return level('close') === 79 || levels(); }, 'close to its owner');
    state(t, function (v) { return v.care.played === 2 && v.care.cuddled === 2 || JSON.stringify(v.care); });
    // by a finger: its tummy tickles, and held a while (its head, or its tummy) it is picked up
    passed(t);
    there(t, 'baby', 'calm').tap('Tickle Pip');
    says(t, 'Pip giggles.');
    passed(t);
    there(t, 'baby', 'calm').hold('Stroke Pip');
    mood(t, 'held');
    says(t, 'Up you go, Pip!');
    passed(t);
    there(t, 'baby', 'calm').hold('Tickle Pip');
    mood(t, 'held');
    state(t, function (v) { return v.care.cuddled === 5 && !v.strokes || 'cuddled ' + v.care.cuddled + ', strokes ' + v.strokes; }); // (the finger that held it stroked nothing on its way up)
    // too tired for the ball, not for a quiet game
    shape(t, 'tired', function (v, now) { well(v, now); v.rest = 15; });
    back(t).tap('Play').tap(/^Ball/).noOverlay();
    says(t, 'Pip is too tired to play.').ok(function () { return is('mood') !== 'playing' || is('mood'); }, 'no run');
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    mood(t, 'playing');
    // not well: no games
    shape(t, 'a cold', function (v, now) { well(v, now); v.sick = 'cold'; v.sickAt = now; v.well = now + 48 * HOUR; v.found = true; });
    back(t).tap('Play').tap(/^Ball/).noOverlay();
    says(t, 'Pip doesn\u2019t feel like playing.');
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    says(t, 'Pip doesn\u2019t feel like playing.');
    // woken too early: no tickling, but a game puts that right
    shape(t, 'grumpy', function (v, now) { well(v, now); v.grumpy = now + 20 * MIN; });
    back(t);
    there(t, 'baby', 'grumpy');
    says(t, 'Pip was woken too early, and is grumpy.').tap('Tickle Pip');
    says(t, 'Pip is not in the mood.');
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    mood(t, 'playing');
    state(t, function (v) { return !v.grumpy || 'grumpy until ' + v.grumpy; });
    t.api('POST', '/api/pet/do', { what: 'play', game: 'chess' }, function (d, st, err) { return st === 400 && /doesn\u2019t know the game \u201cchess\u201d/.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'play' }, function (d, st) { return st === 400 || 'a game without a name: ' + st; });
    tidy(t);
  });

  // ------------------------------------------------------------------ healing

  T('Heal: the thermometer says what it is, medicine and tea each help where they can, and it is well again by the clock', function (t) {
    given(t, { kind: 'tortoise', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Heal');
    opened(t, 'Look after Pip', { 'Thermometer': 'See how it is', 'Medicine': 'One spoon, against a cold', 'Tea': 'Warm, and good for the tummy' })
      .tap(/^Thermometer/).noOverlay();
    says(t, 'The thermometer says: Pip is well.');
    t.tap('Heal').tap(/^Medicine/).noOverlay();
    says(t, 'Pip is well and needs none.');
    t.tap('Heal').tap(/^Tea/).noOverlay();
    says(t, 'Pip sips its tea.').ok(function () { return is('mood') === 'calm' || is('mood'); }, 'tea for one that is well: just nice');
    // a cold nobody has looked at yet
    shape(t, 'a cold', function (v, now) { well(v, now); v.sick = 'cold'; v.sickAt = now; v.well = now + 48 * HOUR; });
    back(t);
    there(t, 'baby', 'sick');
    says(t, 'Pip doesn\u2019t feel well.')
      .ok(function () { return level('health') === 35 && word('health') === 'Health: Not well' || level('health') + ', ' + word('health'); }, 'not well: what it is, nobody knows yet')
      .tap('Heal').tap(/^Thermometer/).noOverlay();
    says(t, 'The thermometer says: Pip has a cold.');
    passed(t);
    says(t, 'Pip has a cold.').ok(function () { return word('health') === 'Health: A cold' || word('health'); }, 'now it has a name')
      .tap('Heal').tap(/^Medicine/).noOverlay();
    says(t, 'Pip swallows it bravely.');
    state(t, function (v) { return v.cure === 1 && v.well - v.sickAt <= 12 * HOUR + 60000 || 'cure ' + v.cure + ', well in ' + (v.well - v.sickAt) / HOUR + ' h'; });
    t.tap('Heal').tap(/^Medicine/).noOverlay();
    says(t, 'One spoon a day is enough.');
    t.tap('Heal').tap(/^Tea/).noOverlay();
    says(t, 'Warm tea. That helps.');
    state(t, function (v) { return v.cure === 3 && v.well - v.sickAt <= 2 * HOUR + 60000 || 'cure ' + v.cure + ', well in ' + (v.well - v.sickAt) / HOUR + ' h'; });
    passed(t);
    says(t, 'Pip is getting better.').ok(function () { return level('health') === 70 && word('health') === 'Health: Getting better' || level('health') + ', ' + word('health'); }, 'on the mend');
    passed(t, 2 * HOUR + MIN);
    t.until(function () { return is('mood') !== 'sick' && level('health') === 100 && word('health') === 'Health: Well' || is('mood') + ', ' + word('health'); }, 'two hours on: well again', 8000);
    state(t, function (v) { return !v.sick && !v.cure && !v.found || JSON.stringify(v).slice(0, 300); });
    // a tummy ache: medicine is the wrong thing, tea the right one
    shape(t, 'a tummy ache', function (v, now) { well(v, now); v.sick = 'tummy'; v.sickAt = now; v.well = now + 12 * HOUR; });
    back(t);
    there(t, 'baby', 'sick').tap('Heal').tap(/^Thermometer/).noOverlay();
    says(t, 'No fever: it is Pip\u2019s tummy. Too many sweets.');
    passed(t);
    says(t, 'Pip has a tummy ache.').ok(function () { return level('health') === 45 && word('health') === 'Health: A tummy ache' || level('health') + ', ' + word('health'); }, 'a tummy ache by name')
      .tap('Heal').tap(/^Medicine/).noOverlay();
    says(t, 'Medicine doesn\u2019t help a tummy ache. Tea does.');
    state(t, function (v) { return !v.cure || 'cure ' + v.cure; });
    t.tap('Heal').tap(/^Tea/).noOverlay();
    says(t, 'Warm tea. That helps.');
    passed(t, HOUR + MIN);
    t.until(function () { return is('mood') !== 'sick' && level('health') === 100 || is('mood') + ', health ' + level('health'); }, 'an hour on: well again', 8000);
    // nobody does anything: it gets well by itself all the same, only later
    shape(t, 'a cold, and nobody helps', function (v, now) { well(v, now); v.sick = 'cold'; v.sickAt = now; v.well = now + 48 * HOUR; });
    passed(t, 47 * HOUR);
    t.until(function () { return level('health') === 35 || 'health ' + level('health'); }, 'a day and 23 hours on: still a cold', 8000);
    passed(t, HOUR + MIN);
    t.until(function () { return level('health') === 100 || 'health ' + level('health'); }, 'two days on: well by itself', 8000);
    tidy(t);
  });

  // ------------------------------------------------------------------ sleeping

  T('Sleep: not tired, a nap and what it won\u2019t do in it, woken too early, the lamp, its bedtime, the rug, and the morning', function (t) {
    var up = '';
    function asleep(d) { return function (x, st) { return st === 200 && x.pet.line === 'Pip is asleep.' && x.pet.mood === 'asleep' || d + ': ' + st + ' ' + (x.pet && x.pet.line); }; }
    given(t, { kind: 'owl', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm').ok(function () { up = pic(); return !/\bon\b/.test(tileOf('Sleep').className) || 'Sleep is lit'; }, 'wide awake at noon')
      .tap('Sleep');
    says(t, 'Pip isn\u2019t tired.').ok(function () { return is('mood') === 'calm' && care() === 'Feed,Wash,Play,Heal,Sleep' || is('mood') + ', ' + care(); }, 'it stays up');
    // tired enough for a nap
    shape(t, 'tired', function (v, now) { well(v, now); v.rest = 50; });
    back(t).tap('Sleep');
    mood(t, 'asleep');
    says(t, 'A little nap for Pip.')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Wake' || care(); }, 'Wake stands where Sleep stood')
      .ok(function () { var w = tileOf('Wake'); return /\bon\b/.test(w.className) && icon(w.firstChild, 'sun') || 'Wake is not lit, or has another pictogram'; }, 'lit, with the sun on it')
      .ok(function () { return spots() === 'pet,lamp' && spot('pet').getAttribute('aria-label') === 'Pip, asleep' && pic() !== up || spots(); }, 'the lamp is off, and it lies under its blanket');
    state(t, function (v) { return v.bed > 0 && v.tucked === true && v.nap === true || JSON.stringify(v).slice(0, 300); });
    passed(t);
    says(t, 'Pip is asleep. Sleep well.').tap('Pip, asleep');
    says(t, 'Pip smiles in its sleep.');
    mood(t, 'asleep');
    t.tap('Feed').tap(/^Porridge, /).noOverlay();
    says(t, 'Pip is asleep.');
    t.tap('Play').tap(/^Tickle/).noOverlay();
    says(t, 'Pip wriggles in its sleep.');
    t.tap('Wash').tap(/^Bath/).noOverlay();
    says(t, 'Pip is asleep.');
    t.tap('Heal').tap(/^Tea/).noOverlay();
    says(t, 'Pip is asleep.');
    mood(t, 'asleep')
      .api('POST', '/api/pet/do', { what: 'play', game: 'ball' }, asleep('the ball'))
      .api('POST', '/api/pet/do', { what: 'lift' }, asleep('picked up'))
      .api('POST', '/api/pet/do', { what: 'teeth' }, asleep('its teeth'))
      .api('POST', '/api/pet/do', { what: 'toilet' }, asleep('the potty'))
      .api('POST', '/api/pet/do', { what: 'check' }, asleep('the thermometer'))
      .api('POST', '/api/pet/do', { what: 'medicine' }, asleep('medicine'))
      .api('POST', '/api/pet/do', { what: 'sleep' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is asleep already.' || st + ' ' + (d.pet && d.pet.line); })
      // up again before it has fallen asleep: a slip of the finger costs nothing
      .tap('Wake');
    says(t, 'Pip hadn\u2019t fallen asleep yet.')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && is('mood') !== 'grumpy' || care() + ', ' + is('mood'); }, 'up, and not grumpy');
    state(t, function (v) { return !v.grumpy && !v.bed || 'grumpy ' + v.grumpy + ', bed ' + v.bed; });
    // the same by the lamp: off and on again
    passed(t);
    t.tap('The lamp');
    mood(t, 'asleep');
    t.tap('The lamp');
    says(t, 'Pip hadn\u2019t fallen asleep yet.');
    state(t, function (v) { return !v.grumpy && !v.bed || 'grumpy ' + v.grumpy + ', bed ' + v.bed; });
    // woken from a nap it had not finished: grumpy for a while
    passed(t);
    t.tap('Sleep');
    mood(t, 'asleep');
    passed(t, 10 * MIN);
    mood(t, 'asleep').tap('Wake');
    says(t, 'Pip was fast asleep. It is grumpy now.')
      .ok(function () { return care() === 'Feed,Wash,Play,Heal,Sleep' && spots() === 'head,tummy,lamp' || care() + ', ' + spots(); }, 'up again, and Sleep is back');
    passed(t);
    mood(t, 'grumpy');
    says(t, 'Pip was woken too early, and is grumpy.');
    passed(t, 31 * MIN);
    t.until(function () { return is('mood') !== 'grumpy' || '\u201c' + said() + '\u201d'; }, 'half an hour on: no longer grumpy', 8000)
      .api('POST', '/api/pet/do', { what: 'wake' }, function (d, st) { return st === 200 && d.pet.line === 'Pip is up already.' || st + ' ' + (d.pet && d.pet.line); });
    // a nap ends by itself once it is rested, and then it is not grumpy
    shape(t, 'tired', function (v, now) { well(v, now); v.rest = 50; });
    back(t).tap('Sleep');
    mood(t, 'asleep');
    passed(t, 5 * HOUR);
    mood(t, 'calm').ok(function () { return level('rest') >= 95 && care() === 'Feed,Wash,Play,Heal,Sleep' || 'energy ' + level('rest') + ', ' + care(); }, 'five hours on: up by itself, and rested');
    // worn out in the day: it lies down on the rug by itself; the lamp tucks it in
    shape(t, 'worn out', function (v, now) { well(v, now); v.rest = 12; }, '12:00');
    passed(t, HOUR);
    mood(t, 'asleep');
    says(t, 'Pip is having a nap.').ok(function () { return care() === 'Feed,Wash,Play,Heal,Wake' || care(); }, 'asleep on the rug')
      .tap('The lamp');
    says(t, 'Lamp off. Sleep well, Pip.');
    state(t, function (v) { return v.tucked === true && v.bed > 0 || 'tucked ' + v.tucked; });
    // its bedtime: it yawns; Sleep is a whole night then
    shape(t, 'ten past nine in the evening', well, '21:10');
    back(t);
    mood(t, 'sleepy')
      .ok(function () { return is('night') === '1' && P.late('Pip').test(said()) || 'night ' + is('night') + ': \u201c' + said() + '\u201d'; }, 'night in its window, and it yawns')
      .tap('Sleep');
    mood(t, 'asleep');
    says(t, 'Good night, Pip.');
    state(t, function (v) { return v.tucked === true && !v.nap || 'tucked ' + v.tucked + ', nap ' + v.nap; });
    // the lamp wakes one that is tucked in: in the middle of its night that makes it grumpy
    passed(t, 10 * MIN);
    mood(t, 'asleep').tap('The lamp');
    says(t, 'Pip was fast asleep. It is grumpy now.');
    t.tap('The lamp');
    mood(t, 'asleep');
    says(t, 'Good night, Pip.');
    // the morning: up by itself, rested, and not grumpy
    clock(t, { at: '07:00' });
    back(t);
    t.until(function () { return is('night') === '0' && is('mood') !== 'asleep' && is('mood') !== 'grumpy' && care() === 'Feed,Wash,Play,Heal,Sleep' || 'night ' + is('night') + ', ' + is('mood') + ', ' + care(); }, 'at seven: up by itself', 8000)
      .ok(function () { return level('rest') === 100 || 'energy ' + level('rest'); }, 'and rested');
    // nobody puts it to bed: half an hour after its bedtime it falls asleep where it is
    shape(t, 'ten past nine, and nobody says good night', well, '21:10');
    passed(t, 19 * MIN);
    mood(t, 'sleepy');
    passed(t, 2 * MIN);
    mood(t, 'asleep');
    says(t, 'Pip fell asleep on the rug.');
    state(t, function (v) { return v.bed > 0 && !v.tucked && !v.nap || JSON.stringify(v).slice(0, 300); });
    t.tap('Pip, asleep');
    says(t, 'Pip smiles in its sleep.');
    t.tap('The lamp');
    says(t, 'Lamp off. Sleep well, Pip.');
    // its night is its owner's: with quiet hours from seven in the evening it yawns at five past, by daylight
    K.save(t, [], ['notify.quiet', 'notify.quietFrom', 'notify.quietTo']);
    K.set(t, { notify: { quiet: true, quietFrom: '19:00', quietTo: '06:00' } });
    shape(t, 'five past seven in the evening', well, '19:05');
    back(t);
    mood(t, 'sleepy').ok(function () { return is('night') === '0' || 'night in its window at five past seven'; }, 'quiet hours from seven: it yawns at five past, the sun still in its window');
    shape(t, 'half past six in the morning', well, '06:30');
    back(t);
    mood(t, 'calm').ok(function () { return is('night') === '1' || 'day in its window at half past six'; }, 'and its day begins at six, before the sun\u2019s');
    K.restore(t);
    tidy(t);
  }, { timeout: 360000 });

  // ------------------------------------------------------------------ its room's places

  T('The places in its room: each takes a finger, none lies over another, in every state; and each does its own thing', function (t) {
    function apart(what) {
      return function () {
        var l = document.querySelectorAll('#view .pt-room .pt-spot'), rm = boxOf(room()), least = 60 / KOS.ui.panelRatio() - 0.6, i, j, a, b;
        if (!l.length) return what + ': nothing to touch';
        for (i = 0; i < l.length; i++) {
          a = boxOf(l[i]);
          if (a.left < rm.left - 0.6 || a.top < rm.top - 0.6 || a.right > rm.right + 0.6 || a.bottom > rm.bottom + 0.6) return what + ': ' + l[i].getAttribute('aria-label') + ' reaches out of the room';
          if (a.width < least || a.height < least) return what + ': ' + l[i].getAttribute('aria-label') + ' is ' + a.width + ' x ' + a.height + ', too small for a finger';
          if (l[i].getAttribute('role') !== 'button' || !l[i].getAttribute('aria-label')) return what + ': a place without a name';
          for (j = 0; j < i; j++) {
            b = boxOf(l[j]);
            if (a.left < b.right - 0.6 && b.left < a.right - 0.6 && a.top < b.bottom - 0.6 && b.top < a.bottom - 0.6) return what + ': ' + l[i].getAttribute('aria-label') + ' lies over ' + l[j].getAttribute('aria-label');
          }
        }
        return true;
      };
    }
    given(t, { kind: 'bird', name: 'Pip', warm: 2 });
    t.launch('pet');
    there(t, 'egg').until(function () { return spots() === 'pet' || spots(); }, 'the egg').ok(apart('an egg'), 'the egg is one place, in its room');
    given(t, { kind: 'bird', name: 'Pip', out: true });
    shape(t, 'three things on the floor', function (v, now) { well(v, now); v.mess = ['drop', 'crumbs', 'drop']; v.clean = 60; });
    back(t);
    there(t, 'baby', 'calm')
      .until(function () { return spots() === 'head,tummy,lamp,mess' || spots(); }, 'its head, its tummy, the lamp and what lies about')
      .ok(apart('up, the floor full'), 'four places, each large enough, none over another')
      .ok(function () {
        var hd = boxOf(spot('head')), tm = boxOf(spot('tummy'));
        return Math.abs(hd.left - tm.left) < 0.6 && Math.abs(hd.right - tm.right) < 0.6 && Math.abs(hd.bottom - tm.top) < 0.6 && hd.top < tm.top || 'its head: ' + [hd.left, hd.top, hd.right, hd.bottom].join(' ') + ', its tummy: ' + [tm.left, tm.top, tm.right, tm.bottom].join(' ');
      }, 'its head right above its tummy, nothing between them')
      .tap('Stroke Pip');
    mood(t, 'glad').ok(function () { return P.nice('Pip').test(said()) || '\u201c' + said() + '\u201d'; }, 'its head: a stroke');
    t.tap('Tickle Pip');
    says(t, 'Pip giggles.');
    t.tap('What lies on the floor');
    says(t, 'All tidy again.').until(function () { return spots() === 'head,tummy,lamp' || spots(); }, 'the floor\u2019s place goes with what lay there');
    t.tap('The lamp');
    says(t, 'Pip isn\u2019t tired.');
    shape(t, 'tired', function (v, now) { well(v, now); v.rest = 40; });
    back(t).tap('The lamp');
    mood(t, 'asleep').until(function () { return spots() === 'pet,lamp' || spots(); }, 'asleep: itself and the lamp').ok(apart('asleep'), 'two places, apart');
    passed(t, 10 * MIN);
    mood(t, 'asleep').tap('The lamp');
    mood(t, 'grumpy');
    shape(t, 'well', well);
    back(t).tap('Wash').tap(/^Bath/).noOverlay();
    mood(t, 'bath').until(function () { return spots() === 'pet' || spots(); }, 'in the tub: only itself (the lamp is in its own room)').ok(apart('in the tub'), 'one place, in the room and large enough');
    // the same at the biggest text with larger targets, where its room is lower
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'mono' });
    shape(t, 'three things on the floor', function (v, now) { well(v, now); v.mess = ['drop', 'crumbs', 'drop']; });
    back(t);
    there(t, 'baby', 'calm')
      .until(function () { return spots() === 'head,tummy,lamp,mess' && fits(room().firstChild) === true || spots() + ', ' + fits(room().firstChild); }, 'the biggest text: the four places, and its picture as large as its frame', 8000)
      .ok(apart('the biggest text, up'), 'each large enough, none over another')
      .ok(P.whole, 'and its room, its line, its levels and its tiles on one screen');
    K.restore(t);
    tidy(t);
  });

  // ------------------------------------------------------------------ about, album

  T('About one that has grown: what it became and why; its album with a picture of each age, the owner\u2019s own taken, looked at and taken out', function (t) {
    var own = 0;
    function shots() { return document.querySelectorAll('#view .pt-tile'); }
    function count(n) { return function () { return shots().length === n && D.bar() === 'Album ' + n + ' pictures' || shots().length + ' pictures, \u201c' + D.bar() + '\u201d'; }; }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    shape(t, 'played with a lot', function (v, now) { well(v, now); v.care = { played: 40, fed: 10, cuddled: 4, washed: 1 }; });
    clock(t, { add: 12 * P.DAY });
    shape(t, 'looked after all the while', well);
    t.launch('pet');
    there(t, 'young', 'calm').tap('About');
    t.until(function () {
      var r = rows(), sub = K.sub(K.row('Quick and strong', sheet()));
      if (title() !== 'Pip') return 'the sheet is \u201c' + title() + '\u201d';
      if (r.Kind !== 'Fox' || r.Age !== ST.norm('Young \u00B7 12 days')) return JSON.stringify(r);
      if (!('Quick and strong' in r) || sub !== 'You played a lot together') return 'what it became: ' + JSON.stringify(r) + ', \u201c' + sub + '\u201d';
      return !('Album' in r) && !('Growth' in r) && !('Collection' in r) && !!ST.find('Say goodbye') && !!ST.find('Rename') || 'About: ' + JSON.stringify(r);
    }, 'About: young, quick and strong because it was played with; its goodbye and its name', 6000)
      .ok(function () { var b = sheet().getBoundingClientRect(); return !sheet().querySelector('.sheet-body') && b.bottom <= window.innerHeight + 1 || 'About is taller than the screen: it scrolls'; }, 'About whole on the screen: nothing of it to scroll to')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay()
      .tap('Its book')
      .until(function () {
        var m = P.menu();
        if (title() !== 'Pip\u2019s book') return 'the sheet is \u201c' + title() + '\u201d';
        return m._ === 'Diary,Album,Growth,Collection,Our story,Reading together' && m.Album === '3 pictures' && /^\d+(\.\d)? cm \u00B7 \d+(\.\d)? k?g$/.test(m.Growth) && /^\d+ of 83$/.test(m.Collection) || JSON.stringify(m);
      }, 'its book: the album with its pictures counted, how tall and heavy it is, and how much it has found', 6000)
      .tap(/^Album/)
      .until(count(3), 'the album: three pictures, one of each age it has been', 8000)
      .ok(function () {
        var ts = shots(), want = [['Baby', 'Its first day', 'Pip, the fox, as a baby'], ['Child', 'Day 3', 'Pip, the fox, as a child'], ['Young', 'Day 10', 'Pip, the fox, as a young one']], i;
        for (i = 0; i < 3; i++) {
          if (ST.norm(ts[i].querySelector('.pt-cap').textContent) !== want[i][0] || ST.norm(ts[i].querySelector('.pt-sub').textContent) !== want[i][1] || ts[i].getAttribute('aria-label') !== want[i][2]) return 'picture ' + i + ': ' + ST.norm(ts[i].textContent) + ' (' + ts[i].getAttribute('aria-label') + ')';
        }
        return ST.find('Take a picture') ? true : 'no camera in the bar';
      }, 'each by its age and its day, and a camera in the bar')
      .until(function () {
        var ts = shots(), i, r, seen = {};
        for (i = 0; i < ts.length; i++) { r = fits(ts[i].querySelector('.pt-pic')); if (r !== true) return ts[i].getAttribute('aria-label') + ': ' + r; seen[ts[i].querySelector('.pt-pic').innerHTML] = 1; }
        return Object.keys(seen).length === 3 || 'two ages look alike';
      }, 'each drawn as large as its frame, and each age its own look', 8000)
      .ok(function () {
        var ts = shots(), grid = boxOf(ts[0].parentNode), a = boxOf(ts[0]), b = boxOf(ts[1]), c = boxOf(ts[2]);
        return Math.abs(a.left - grid.left) <= 0.6 && Math.abs(c.right - grid.right) <= 1.1 && Math.abs((b.left - a.right) - (c.left - b.right)) <= 1.1 && Math.abs(a.width - c.width) <= 0.6 || 'a row: ' + [a.left, a.right, b.left, b.right, c.left, c.right].join(' ') + ' in ' + grid.left + ' to ' + grid.right;
      }, 'three to a row, edge to edge, the same gaps')
      .tap('Pip, the fox, as a baby')
      .until(function () {
        var r = rows();
        if (title() !== 'Baby') return 'the sheet is \u201c' + title() + '\u201d';
        return r.Age === ST.norm('Baby \u00B7 its first day') && /^\d/.test(r.Taken || '') && /cm \u00B7 .*g$/.test(r.Size || '') && !ST.find('Take it out') || JSON.stringify(r);
      }, 'a picture of an age in large: its age, when, its size then; it can\u2019t be taken out')
      .until(function () { var big = sheet().querySelector('.pt-big'); return fits(big) === true && big.getAttribute('aria-label') === 'Pip, the fox, as a baby' || fits(big); }, 'drawn as large as its frame', 8000)
      .ok(function () { var big = boxOf(sheet().querySelector('.pt-big')), s = boxOf(sheet()); return Math.abs((big.left - s.left) - (s.right - big.right)) <= 1.1 || 'the picture stands ' + (big.left - s.left) + ' from the left and ' + (s.right - big.right) + ' from the right'; }, 'in the middle of its sheet')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      // the owner's own
      .tap('Take a picture')
      .toast('In the album')
      .until(count(4), 'four pictures now', 8000)
      .api('GET', '/api/pet/album', null, function (d) {
        var l = d && d.photos || [], last = l[l.length - 1];
        own = last && last.id;
        return l.length === 4 && d.own === 1 && d.most === 24 && last.own === true && last.age === 'young' && last.days === 12 && !last.picture || JSON.stringify(d).slice(0, 300);
      })
      .api('GET', '/api/pet/album?w=200', null, function (d) { var l = d && d.photos || []; return l.length === 4 && /^<svg [^>]*width="200" height="220"/.test(l[3].picture) || String(l[3] && l[3].picture).slice(0, 120); })
      .ok(function () {
        var x = shots()[3], day = ST.norm(KOS.time.dateLong(KOS.time.now(), 'other').replace(/^\S+, /, ''));
        return x.getAttribute('data-kind') === 'a picture of mine' && ST.norm(x.querySelector('.pt-sub').textContent) === 'Young, day 12' && /^\d+ \S+/.test(ST.norm(x.querySelector('.pt-cap').textContent)) || ST.norm(x.textContent) + ' (today is ' + day + ')';
      }, 'the new one stands last, under its date, with its age and day');
    t.step('open the picture of mine', function (done) { ST.press(shots()[3]); setTimeout(function () { done(); }, 300); })
      .until(function () { var r = rows(); return r.Age === ST.norm('Young \u00B7 day 12') && /^\d+ [A-Z][a-z]{2,}/.test(r.Taken || '') && /cm/.test(r.Size || '') && !!ST.find('Take it out') || JSON.stringify(r); }, 'in large: its age and size, and the way to take it out', 6000)
      .tap('Take it out')
      .see('Take this picture out?').see('leaves the album for good')
      .tap('Cancel').noOverlay()
      .ok(count(4), 'Cancel: still four');
    t.step('open the picture of mine', function (done) { ST.press(shots()[3]); setTimeout(function () { done(); }, 300); })
      .tap('Take it out')
      .tap({ text: 'Take it out', 'in': '#overlay .dialog' }).noOverlay()
      .until(count(3), 'taken out: three again', 8000)
      .api('GET', '/api/pet/album', null, function (d) { return d && d.photos.length === 3 && d.own === 0 || JSON.stringify(d).slice(0, 200); })
      // what the album refuses
      .api('POST', '/api/pet/do', { what: 'unphoto', id: 1 }, function (d, st, err) { return st === 409 && /pictures of its ages stay/.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'unphoto', id: 9999 }, function (d, st, err) { return st === 404 && /no such picture/.test(err && err.message || '') || st + ' ' + (err && err.message); })
      .api('POST', '/api/pet/do', { what: 'unphoto' }, function (d, st) { return st === 404 || 'no number: ' + st; })
      .ok(function () { return typeof own === 'number' && own > 3 || 'the picture of mine had the number ' + own; }, 'a picture\u2019s number is never one of an age\u2019s')
      .back()
      .until(function () { return !!room() && D.bar() === 'Pip the fox' || D.bar(); }, 'back in its room')
      .ok(function () { return said() !== 'Click! That one is in the album.' || 'the room still says Click'; }, 'and the room says nothing about a picture taken long ago');
    tidy(t);
  });

  T('The album with nothing of the owner\u2019s, with the most it holds reached by finger and page by page, full, and one that doesn\u2019t open', function (t) {
    var errs;
    function shots() { return document.querySelectorAll('#view .pt-tile'); }
    function fill(v, now) {
      var i;
      well(v, now);
      v.album = (v.album || []).filter(function (p) { return !p.own; });
      for (i = 0; i < 24; i++) v.album.push({ id: 100 + i, at: now - (24 - i) * HOUR, age: 'baby', mood: i % 3 ? 'calm' : 'glad', days: 0, g: 180 + i, mm: 80 + i, own: true });
      v.photos = 200;
    }
    given(t, { kind: 'blot', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Its book').tap(/^Album/)
      .until(function () { return shots().length === 1 && D.bar() === 'Album 1 picture' || shots().length + ', \u201c' + D.bar() + '\u201d'; }, 'a baby\u2019s album: one picture, and \u201c1 picture\u201d', 8000)
      .ok(function () { var sc = document.querySelector('#view .page:last-child .scroll') || shots()[0].parentNode.parentNode; return !ST.find('Next page') && sc.scrollHeight <= sc.clientHeight + 1 || 'one picture, and the page scrolls'; }, 'nothing to scroll');
    // the most it holds: 24 of the owner's, and the one of its age
    shape(t, '24 pictures of the owner\u2019s', fill);
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets']);
    K.set(t, { scrollMode: 'pages' });
    back(t);
    there(t, 'baby', 'calm').tap('Its book').tap(/^Album/)
      .until(function () { return shots().length === 25 && D.bar() === 'Album 25 pictures' || shots().length + ', \u201c' + D.bar() + '\u201d'; }, '25 pictures', 8000)
      .ok(function () { return !!ST.find('Next page') || 'no page buttons'; }, 'more than fits: page buttons, as Settings say')
      .step('page by page to the last picture', function (done) {
        var n = 0;
        (function turn() {
          var last = boxOf(shots()[24]), bar = document.getElementById('silk'), floor = bar ? boxOf(bar).top : window.innerHeight, b = ST.find('Next page');
          if (last.top >= 0 && last.bottom <= floor + 1) return done();
          if (!b || b.disabled || n++ > 12) return done('the last picture can\u2019t be reached page by page (it stands from ' + Math.round(last.top) + ' to ' + Math.round(last.bottom) + ', the bar at ' + Math.round(floor) + ')');
          b.click();
          setTimeout(turn, 500);
        })();
      })
      .until(function () { return fits(shots()[24].querySelector('.pt-pic')); }, 'the last one is drawn', 8000);
    t.step('open the last picture', function (done) { ST.press(shots()[24]); setTimeout(function () { done(); }, 300); })
      .until(function () { return !!ST.find('Take it out') && fits(sheet().querySelector('.pt-big')) === true || fits(sheet() && sheet().querySelector('.pt-big')); }, 'it opens, in large', 8000)
      .ok(function () { var s = boxOf(sheet()), b = boxOf(ST.find('Take it out')); return !sheet().querySelector('.sheet-body') && s.top >= -1 && b.bottom <= s.bottom || 'the sheet goes from ' + s.top + ' to ' + s.bottom + ', its button ends at ' + b.bottom; }, 'its sheet whole on the screen')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      // full: the camera says so, and nothing is added
      .tap('Take a picture')
      .see('No picture').see('The album is full: take one of your pictures out first.')
      .tap('OK').noOverlay()
      .ok(function () { return shots().length === 25 || shots().length + ' pictures'; }, 'still 25');
    // by finger: no page buttons, and the last row comes under a finger's scroll
    K.set(t, { scrollMode: 'finger' });
    back(t);
    there(t, 'baby', 'calm').tap('Its book').tap(/^Album/)
      .until(function () { return shots().length === 25; }, '25 pictures', 8000)
      .ok(function () { return !ST.find('Next page') || 'page buttons while the finger scrolls'; }, 'no page buttons now')
      .step('scroll to the end with a finger', function (done) {
        var sc = shots()[0].parentNode;
        while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode; // (what scrolls of a page)
        if (!sc || !(sc.scrollHeight > sc.clientHeight + 4)) return done('25 pictures, and the page has nothing to scroll');
        sc.scrollTop = sc.scrollHeight;
        setTimeout(function () {
          var last = boxOf(shots()[24]), bar = document.getElementById('silk'), floor = bar ? boxOf(bar).top : window.innerHeight;
          done(last.top >= 0 && last.bottom <= floor + 1 ? null : 'scrolled to its end, the last picture stands from ' + Math.round(last.top) + ' to ' + Math.round(last.bottom) + ', the bar at ' + Math.round(floor));
        }, 400);
      });
    t.step('open the last picture', function (done) { ST.press(shots()[24]); setTimeout(function () { done(); }, 300); })
      .tap('Take it out').tap({ text: 'Take it out', 'in': '#overlay .dialog' }).noOverlay()
      .until(function () { return shots().length === 24 && D.bar() === 'Album 24 pictures' || shots().length + ', \u201c' + D.bar() + '\u201d'; }, 'one taken out: 24', 8000)
      .tap('Take a picture').toast('In the album')
      .until(function () { return shots().length === 25; }, 'and there is room for a new one', 8000);
    // the same at the biggest text with larger targets
    K.set(t, { scrollMode: 'pages', textScale: 1.4, bigTargets: true });
    back(t);
    there(t, 'baby', 'calm').tap('Its book').tap(/^Album/)
      .until(function () { return shots().length === 25 && fits(shots()[0].querySelector('.pt-pic')) === true || shots().length + ', ' + fits(shots()[0] && shots()[0].querySelector('.pt-pic')); }, '25 pictures at the biggest text, as large as their frames', 8000)
      .ok(function () {
        var ts = shots(), a = boxOf(ts[0]), b = boxOf(ts[1]), c = boxOf(ts[2]), i;
        if (Math.abs((b.left - a.right) - (c.left - b.right)) > 1.1 || Math.abs(a.top - c.top) > 0.6) return 'a row: ' + [a.left, a.right, b.left, b.right, c.left, c.right].join(' ');
        for (i = 0; i < ts.length; i++) { var nm = ts[i].querySelector('.pt-cap'); if (nm.scrollWidth > nm.clientWidth + 1) return 'the date under picture ' + i + ' is cut: ' + nm.textContent; }
        return true;
      }, 'three to a row, and no date cut short');
    K.restore(t);
    // the album doesn't open; and one with nothing in it at all
    errs = K.noErrors(t);
    K.fake(t, '/api/pet/album', 'The Kindle is busy');
    back(t);
    there(t, 'baby', 'calm').tap('Its book').tap(/^Album/)
      .see('The album didn\u2019t open').see('The Kindle is busy');
    K.unfake(t);
    t.tap('Try again').until(function () { return shots().length === 25; }, 'Try again: there it is', 8000);
    K.fake(t, '/api/pet/album', null, { photos: [], own: 0, most: 24 });
    t.back();
    t.tap('Its book').tap(/^Album/).see('No pictures yet').see('The first one is taken when it is out of its egg.')
      .ok(function () { return D.bar() === 'Album 0 pictures' || '\u201c' + D.bar() + '\u201d'; }, 'an album with nothing in it says so');
    K.unfake(t);
    // left while its pictures are on the way
    K.fake(t, '/api/pet/album', null, undefined, 900);
    t.back();
    t.tap('Its book').tap(/^Album/).home().wait(1400)
      .ok(function () { return KOS.shell.current !== 'pet' && !document.querySelector('#view .pt-tile') || 'the album was drawn after its page was left'; }, 'left before the album came: nothing is drawn into another page');
    K.unfake(t);
    errs.check();
    tidy(t);
  });

  // On Ink a food's picture has a white ground: its word began right at the edge of it (the sweep on
  // Ink, 29 Dec 2026; on Paper the same drawing has air round it, and nobody saw).
  // And the names stand in the middle of the room they have, with what is under them: the owner, the same
  // day, of names that began at the left ("can the names be centered??").
  T('The larder\u2019s names: in the middle of the room beside the picture, or under it at the biggest text, on Paper and on Ink, and off the picture\u2019s white ground', function (t) {
    var errs = K.noErrors(t), looks = [['paper', 1, 'sans'], ['ink', 1, 'sans'], ['ink', 1, 'mono'], ['paper', 1, 'serif'], ['paper', 1.4, 'sans'], ['ink', 1.4, 'sans']], i;
    K.save(t, [], ['textScale', 'theme', 'font']);
    // How far to the right of the middle of [a, b] a word or a heart is drawn
    function off(el, a, b) {
      var s = el.querySelector('svg'), r;
      if (s) { r = s.getBoundingClientRect(); return (r.left + r.right - a - b) / 2; }
      s = document.createRange(); s.selectNodeContents(el); r = s.getBoundingClientRect();
      return (r.left + r.right - a - b) / 2;
    }
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 12 });
    function size(theme, n, font) {
      var at = theme + ', ' + n * 100 + ' %, ' + font, seen = {};
      K.set(t, { textScale: n, theme: theme, font: font });
      back(t);
      t.tap('Feed').until(function () { return !!sheet() && foodsOf().length >= 8 || 'no larder'; }, 'the larder: ' + at, 6000)
        .until(function () { var r = fits(foodsOf()[0].querySelector('.pt-fpic')); return r === true || String(r); }, 'its pictures', 8000)
        .ok(function () {
          var ts = foodsOf(), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), tall = /tall/.test(sheet().querySelector('.pt-larder').className), i, r, p, c, j, l, d;
          for (i = 0; i < ts.length; i++) {
            r = boxOf(ts[i]); p = boxOf(ts[i].querySelector('.pt-fpic')); c = boxOf(ts[i].querySelector('.pt-cap')); l = ts[i].querySelectorAll('.pt-cap, .pt-sub');
            for (j = 0; j < l.length; j++) {
              // (beside it: from the picture's ground on Ink, from its drawing on Paper, which ends half a rem before)
              d = off(l[j], tall ? r.left + 2 : theme === 'ink' ? p.right : p.right - rem / 2, r.right - 2);
              if (Math.abs(d) > 1) return ts[i].getAttribute('aria-label') + ': \u201c' + (ST.norm(l[j].textContent) || 'the heart') + '\u201d is ' + d.toFixed(1) + ' px right of the middle';
              seen[l[j].querySelector('svg') ? 'heart' : /pt-cap/.test(l[j].className) ? 'name' : 'word'] = 1;
            }
            if (theme !== 'ink') continue;
            if (tall ? c.top < p.bottom - 0.6 : c.left - p.right < rem * 0.35 || r.right - c.right < rem * 0.35) return ts[i].getAttribute('aria-label') + ': its ground ends at ' + (tall ? p.bottom + ', its name begins at ' + c.top : p.right + ', its name goes from ' + c.left + ' to ' + c.right + ' in a box to ' + r.right);
            if (tall && Math.abs(p.width - ts[i].clientWidth) > 1.1) return ts[i].getAttribute('aria-label') + ': a white square of ' + p.width + ' px in a box of ' + ts[i].clientWidth;
          }
          return true;
        }, 'every name and what is under it in the middle, and on Ink off the picture\u2019s ground')
        .ok(function () { return !!(seen.name && seen.word) || 'looked at: ' + JSON.stringify(seen); }, 'names and words both')
        .do(function () { KOS.ui.closeSheets(); }, 'the larder shut').noOverlay();
    }
    for (i = 0; i < looks.length; i++) size(looks[i][0], looks[i][1], looks[i][2]);
    errs.check();
  });

  // A word of the OS's own under a picture is never cut short. (The sweep at
  // the biggest text in Mono, 27 Dec 2026: "Its first d…" under the album's
  // first picture; a late day of a grown one and a long month were longer.)
  T('No word under a picture is cut short or cut in two: the album of a wise one with a late day and a picture of another year, and the larder, at the biggest text in Mono, serif and sans', function (t) {
    var errs = K.noErrors(t), fonts = ['mono', 'serif', 'sans'], f;
    function shots() { return document.querySelectorAll('#view .pt-tile'); }
    var whole = P.words; // (nothing of a caption outside its box, and no word of it cut in two)
    // (a look, and the words as that look draws them: wait for the font)
    function look(font) {
      K.set(t, { textScale: 1.4, bigTargets: true, font: font });
      back(t);
      there(t, 'wise').tap('Its book').tap(/^Album/)
        .until(function () { return shots().length === 8 || shots().length + ' pictures'; }, 'the album in ' + font + ': five ages and three of the owner\u2019s', 8000)
        // (a short month under a picture, and the year of one taken in another year: "13 October 20", "25" was that one, cut)
        .ok(function () { return whole('#view', ['Baby', 'Its first day', 'Wise', 'Day 120', '23 Sep', 'Grown, day 119', '30 Nov', 'Young, day 29', '13 Oct 2025', 'Child, day 5']); },
          font + ': every word under the album\u2019s pictures is whole')
        .ok(function () {
          var ts = shots(), a = boxOf(ts[0]), b = boxOf(ts[1]), c = boxOf(ts[2]), d = boxOf(ts[3]);
          return Math.abs(a.top - b.top) < 0.6 && Math.abs(a.top - c.top) < 0.6 && d.top > a.bottom - 0.6 && Math.abs(d.left - a.left) < 0.6 || 'the rows: ' + [a.top, b.top, c.top, d.top, a.bottom, d.left, a.left].join(' ');
        }, font + ': three to a row, the next row below the tallest of them')
        .back();
      there(t, 'wise');
      t.tap('Feed').until(function () { return !!sheet() && foodsOf().length >= 8 || 'no larder'; }, 'the larder in ' + font, 6000)
        .ok(function () { return whole('#overlay', ['New']); }, font + ': every word under a food is whole')
        .do(function () { KOS.ui.closeSheets(); }, 'the larder shut').noOverlay();
    }
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 125 });
    shape(t, 'three pictures of its owner\u2019s: a long month, a late day, another year', function (v, now) {
      well(v, now);
      v.album = (v.album || []).filter(function (p) { return !p.own; });
      v.album.push({ id: 100, at: new Date(2026, 8, 23, 12).getTime(), age: 'grown', mood: 'glad', days: 119, g: 3100, mm: 310, own: true });
      v.album.push({ id: 101, at: new Date(2026, 10, 30, 12).getTime(), age: 'young', mood: 'calm', days: 29, g: 2100, mm: 250, own: true });
      v.album.push({ id: 102, at: new Date(2025, 9, 13, 12).getTime(), age: 'child', mood: 'calm', days: 5, g: 900, mm: 150, own: true });
    });
    t.launch('pet');
    for (f = 0; f < fonts.length; f++) look(fonts[f]);
    K.restore(t);
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ growth

  T('Growth: its height and weight, a bar for each day looked in; one day, a few, and more than there is room for', function (t) {
    var errs;
    function charts() { return document.querySelectorAll('#view .pt-chart'); }
    function bars(c) { return c.querySelectorAll('.pt-col i'); }
    function axis(n) { var out = []; U.each(document.querySelectorAll('#view .pt-axis')[n].querySelectorAll('span'), function (x) { out.push(ST.norm(x.textContent)); }); return out.join('|'); }
    function days(n) { return function (v, now) { var i; well(v, now); v.marks = []; for (i = 0; i < n; i++) v.marks.push({ d: i, g: 150 + 6 * i, mm: 80 + i }); }; }
    given(t, { kind: 'worm', name: 'Pip', out: true });
    t.launch('pet');
    t.until(function () { return is('age') === 'baby'; }, 'out of its egg', 8000).tap('Its book').tap(/^Growth/)
      .until(function () { return charts().length === 2 && D.bar() === 'Growth 0 days' || charts().length + ' charts, \u201c' + D.bar() + '\u201d'; }, 'Growth on its first day: two charts', 8000)
      .ok(function () {
        var r = {}, c = charts();
        U.each(document.querySelectorAll('#view .page:last-child .row'), function (x) { r[ST.norm(x.querySelector('.r-title').textContent)] = ST.norm(x.querySelector('.r-end').textContent); });
        if (!/^\d+(\.\d)? cm$/.test(r.Height || '') || !/^\d+(\.\d)? k?g$/.test(r.Weight || '')) return JSON.stringify(r);
        if (bars(c[0]).length !== 1 || bars(c[1]).length !== 1 || c[0].getAttribute('data-bars') !== '1') return bars(c[0]).length + ' and ' + bars(c[1]).length + ' bars';
        if (c[0].querySelectorAll('td').length !== 12) return c[0].querySelectorAll('td').length + ' places for bars';
        if (axis(0) !== 'Day 0||' || axis(1) !== 'Day 0||') return 'under them: ' + axis(0);
        return ST.textIn(document.querySelector('#view .page:last-child')).indexOf('Each bar is a day you looked in.') >= 0 || 'the note is missing';
      }, 'its height and weight in figures, one bar in each chart at the left, \u201cDay 0\u201d under it, and what a bar is')
      .ok(function () {
        var c = charts(), list = boxOf(document.querySelector('#view .page:last-child .list')), a = boxOf(c[0]), col = boxOf(c[0].querySelector('.pt-col')), bar = boxOf(bars(c[0])[0]);
        if (Math.abs(a.left - list.left) > 1.1 || Math.abs(a.right - list.right) > 1.1) return 'the chart goes from ' + a.left + ' to ' + a.right + ', the figures above it from ' + list.left + ' to ' + list.right;
        return Math.abs(bar.height - (col.height - 2)) <= 1.6 && Math.abs(bar.bottom - (col.bottom - 2)) <= 1.1 || 'the only bar is ' + bar.height + ' high in a place of ' + col.height;
      }, 'as wide as the figures above it, the tallest bar as high as its place, standing on its line')
      .api('GET', '/api/pet/growth', null, function (d) { return d && d.marks.length === 1 && d.marks[0].d === 0 && d.days === 0 && d.mm > 0 && d.g > 0 && /cm$/.test(d.height) || JSON.stringify(d).slice(0, 200); });
    // thirteen days looked in
    shape(t, 'thirteen days of marks', days(13));
    back(t).tap('Its book').tap(/^Growth/)
      .until(function () { return charts().length === 2 && bars(charts()[0]).length === 13 || (charts()[0] ? bars(charts()[0]).length + ' bars' : 'no chart'); }, 'thirteen bars', 8000)
      .ok(function () {
        var b = bars(charts()[0]), w = bars(charts()[1]), i, cw = boxOf(charts()[0].querySelectorAll('td')[0]).width;
        if (axis(0) !== 'Day 0|Day 6|Day 12') return 'under them: ' + axis(0);
        for (i = 1; i < 13; i++) {
          if (boxOf(b[i]).height < boxOf(b[i - 1]).height - 0.6 || boxOf(w[i]).height < boxOf(w[i - 1]).height - 0.6) return 'bar ' + i + ' is lower than the one before it';
          if (Math.abs(boxOf(charts()[0].querySelectorAll('td')[i]).width - cw) > 1.1) return 'place ' + i + ' is ' + boxOf(charts()[0].querySelectorAll('td')[i]).width + ' wide, the first ' + cw;
        }
        return boxOf(b[12]).height > boxOf(b[0]).height || 'it has not grown';
      }, 'each as wide as the others, none lower than the day before, and the days under them');
    // four hundred days: 24 of them are shown, the first and the last among them
    shape(t, 'four hundred days of marks', days(400));
    back(t).tap('Its book').tap(/^Growth/)
      .until(function () { return charts().length === 2 && bars(charts()[0]).length === 24 || (charts()[0] ? bars(charts()[0]).length + ' bars' : 'no chart'); }, '24 bars', 8000)
      .ok(function () {
        if (axis(0) !== 'Day 0|Day 200|Day 399') return 'under them: ' + axis(0);
        if (charts()[0].querySelectorAll('td').length !== 24) return charts()[0].querySelectorAll('td').length + ' places';
        var sc = document.querySelector('#view .page:last-child .scroll') || charts()[0].parentNode.parentNode;
        if (sc.scrollHeight > sc.clientHeight + 1 && !ST.find('Next page') && KOS.settings.get('scrollMode') === 'pages') return 'the page is longer than the screen and has no page buttons';
        return ST.textIn(document.querySelector('#view .page:last-child')).indexOf('Each bar is a day you looked in; of 400 such days, 24 are shown.') >= 0 || 'the note doesn\u2019t say how many are shown';
      }, 'from day 0 to day 399, and the note says 24 of 400');
    // the chart doesn't open; one with nothing to measure; left while it is on the way
    errs = K.noErrors(t);
    K.fake(t, '/api/pet/growth', 'The Kindle is busy');
    t.back();
    t.tap('Its book').tap(/^Growth/).see('The chart didn\u2019t open').see('The Kindle is busy');
    K.unfake(t);
    t.tap('Try again').until(function () { return charts().length === 2; }, 'Try again: there it is', 8000);
    K.fake(t, '/api/pet/growth', null, { marks: [] });
    t.back();
    t.tap('Its book').tap(/^Growth/).see('Nothing to measure yet').see('Its height and weight are noted from the day it is out of its egg.');
    K.unfake(t);
    K.fake(t, '/api/pet/growth', null, undefined, 900);
    t.back();
    t.tap('Its book').tap(/^Growth/).home().wait(1400)
      .ok(function () { return KOS.shell.current !== 'pet' && !document.querySelector('#view .pt-chart') || 'the chart was drawn after its page was left'; }, 'left before the chart came: nothing is drawn into another page');
    K.unfake(t);
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ odd

  T('Odd: care for an egg, a pet from before it had needs, a state that makes no sense, a kernel that refuses, two fingers at once', function (t) {
    function no(code, re) { return function (d, st, err) { return st === code && re.test(err && err.message || '') || st + ' ' + (err && err.message || JSON.stringify(d).slice(0, 120)); }; }
    var errs, n = 0;
    // nothing is done for an egg but warming it
    given(t, { kind: 'cat', name: 'Pip', warm: 1 });
    U.each(['feed', 'bath', 'soap', 'rinse', 'dry', 'rub', 'teeth', 'tidy', 'toilet', 'play', 'sleep', 'wake', 'lamp', 'check', 'medicine', 'tea', 'tickle', 'lift', 'photo', 'unphoto'], function (what) {
      t.api('POST', '/api/pet/do', { what: what, food: 'soup', game: 'ball' }, no(409, /^Pip is still in its egg\.$/));
    });
    t.api('GET', '/api/pet/album', null, function (d) { return d && d.photos.length === 0 && d.own === 0 || JSON.stringify(d).slice(0, 120); })
      .api('GET', '/api/pet/growth', null, function (d) { return d && d.marks.length === 0 || JSON.stringify(d).slice(0, 120); })
      .api('GET', '/api/pet/larder', null, function (d) { return d && d.groups.length === 4 && d.groups[0].foods[0].taste === 0 || JSON.stringify(d).slice(0, 120); })
      .kv('pet', 'state', function (v) { return v && v.warm === 1 && !v.hatched && !v.care || JSON.stringify(v); });
    // one out of its egg: what the larder and the games don't have
    given(t, { kind: 'cat', name: 'Pip', out: true });
    t.api('POST', '/api/pet/do', { what: 'feed', food: 'stone' }, no(400, /The larder has no \u201cstone\u201d\./))
      .api('POST', '/api/pet/do', { what: 'feed' }, no(400, /The larder has no/))
      .api('GET', '/api/pet/larder?w=99999', null, function (d, st) { return st === 200 && (!d.groups[0].foods[0].picture || d.groups[0].foods[0].picture.length < 200000) || 'a picture of ' + d.groups[0].foods[0].picture.length + ' letters'; })
      .api('GET', '/api/pet/album?w=-4', null, function (d, st) { return st === 200 && !d.photos[0].picture || st + ' ' + String(d.photos[0] && d.photos[0].picture).slice(0, 60); })
      .api('GET', '/api/pet/growth?w=abc', null, function (d, st) { return st === 200 && d.marks.length >= 1 || st + ''; });
    // a pet kept by the first version: a kind, a name, when it hatched, and its strokes
    K.putKernel(t, 'pet', 'state', { kind: 'cat', name: 'Old Tom', egg: Date.now() - 40 * P.DAY, warm: 6, hatched: Date.now() - 40 * P.DAY, strokes: 7, said: 2 });
    clock(t, { reset: true, at: '12:00' });
    errs = K.noErrors(t);
    t.launch('pet');
    there(t, 'grown')
      .ok(function () { return D.bar() === 'Old Tom the cat' && care() === 'Feed,Wash,Play,Heal,Sleep' || D.bar() + ', ' + care(); }, 'it is here, grown, with everything that can be done for it')
      .ok(function () { var l = [level('food'), level('rest'), level('clean'), level('fun'), level('close')], i; for (i = 0; i < 5; i++) if (!(l[i] >= 10 && l[i] <= 100)) return 'levels ' + levels(); return level('health') === 100 || 'levels ' + levels(); }, 'it has its levels, none of them nothing, and it is well')
      .tap('Its book').tap(/^Album/)
      .until(function () { return document.querySelectorAll('#view .pt-tile').length === 4 || document.querySelectorAll('#view .pt-tile').length + ' pictures'; }, 'its album has the four ages it has been', 8000)
      .back();
    t.tap('Its book').tap(/^Growth/)
      .until(function () { return document.querySelectorAll('#view .pt-chart').length === 2 && D.bar() === 'Growth 40 days' || D.bar(); }, 'and its growth begins today', 8000)
      .back();
    // a state that makes no sense: levels out of all bounds, a floor too full, in the tub and asleep and ill at once
    shape(t, 'a state that makes no sense', function (v, now) {
      v.at = now + 400 * P.DAY; v.food = 9999; v.rest = -50; v.clean = 'dusty'; v.fun = null; v.close = 1e300;
      v.mess = ['drop', 'crumbs', 'drop', 'drop', 'drop', 'banana', 7]; v.bath = 7; v.foam = 99; v.bed = now - 9999 * P.DAY; v.tucked = true; v.sick = 'plague'; v.cure = 77; v.due = -5;
      v.did = 'fly:moon'; v.didUntil = now + 99 * P.DAY; v.say = 'I am not Pip'; v.sayUntil = now + 99 * P.DAY; v.grumpy = now + 99 * P.DAY; v.glad = now + 99 * P.DAY;
      v.album = [{ id: -1, own: true, age: 'dragon' }, null]; v.marks = [{ d: -3 }, { d: 1e9, g: -1, mm: -1 }]; v.tastes = { stone: 5 }; v.care = { fed: -9 }; v.fat = 55; v.trained = -2; v.sweets = [1, 2, 3, 4, 5, 6];
    });
    back(t);
    t.until(function () { return !!room() && !!pic() && D.bar() === 'Old Tom the cat' || D.bar(); }, 'its room opens all the same', 10000)
      .ok(function () { var l = [level('food'), level('rest'), level('clean'), level('fun'), level('close'), level('health')], i; for (i = 0; i < 6; i++) if (!(l[i] >= 0 && l[i] <= 100)) return 'its levels: ' + levels(); return true; }, 'every level between nothing and full')
      .ok(function () { return said() !== 'I am not Pip' && said().length > 3 || '\u201c' + said() + '\u201d'; }, 'it says something of its own')
      .ok(function () { return fits(room().firstChild); }, 'and its picture is as large as its frame')
      .api('GET', '/api/pet?w=984&h=804', null, function (d, st) { return st === 200 && d.pet && d.spots.length >= 1 && d.spots.length <= 4 && d.next > 0 || st + ' ' + JSON.stringify(d).slice(0, 200); })
      .api('GET', '/api/pet/album?w=120', null, function (d, st) { return st === 200 && d.photos instanceof Array || st + ''; })
      .api('GET', '/api/pet/growth', null, function (d, st) { return st === 200 && d.marks instanceof Array || st + ''; })
      .api('GET', '/api/pet/larder?w=120', null, function (d, st) { return st === 200 && d.groups.length === 4 || st + ''; });
    t.tap('Its book').tap(/^Album/).wait(900).back();
    t.tap('Its book').tap(/^Growth/).wait(900).back();
    errs.check();
    // the kernel refuses what is done: said in a toast, and nothing changes
    given(t, { kind: 'cat', name: 'Pip', out: true });
    back(t);
    there(t, 'baby', 'calm')
      ['do']('the kernel refuses what is done', function () {
        var real = KOS.post;
        KOS.post = function (path, body, cb) {
          if (path === '/api/pet/do') { n++; setTimeout(function () { cb(new Error('The Kindle is busy')); }, 60); return null; }
          return real.apply(this, arguments);
        };
        t.realPost = real;
      })
      .tap('Sleep').toast('The Kindle is busy')
      .tap('Stroke Pip').toast('The Kindle is busy')
      .tap('Play').tap(/^Ball/).noOverlay().toast('The Kindle is busy')
      .tap('Its book').tap(/^Album/).tap('Take a picture').see('No picture').see('The Kindle is busy').tap('OK').noOverlay()
      .back()
      .ok(function () { return is('mood') === 'calm' && care() === 'Feed,Wash,Play,Heal,Sleep' || is('mood') + ', ' + care(); }, 'nothing changed')
      ['do']('the kernel is slow now', function () {
        var real = t.realPost;
        n = 0;
        KOS.post = function (path, body, cb) {
          if (path === '/api/pet/do') { n++; setTimeout(function () { real.call(KOS, path, body, cb); }, 400); return null; }
          return real.apply(this, arguments);
        };
      })
      // two fingers at once, and a second thing asked for before the first has answered: one thing is done
      .step('two tiles and a place, all at once', function (done) {
        tileOf('Heal').click();
        document.querySelector('#overlay .menu-item').click(); // (the thermometer)
        spot('tummy').click(); spot('tummy').click(); spot('head').click();
        tileOf('Sleep').click();
        setTimeout(function () { done(); }, 900);
      })
      .ok(function () { return n === 1 || 'the kernel was asked ' + n + ' times'; }, 'one of them reached the kernel')
      ['do']('the kernel answers as usual', function () { KOS.post = t.realPost; });
    says(t, 'The thermometer says: Pip is well.');
    state(t, function (v) { return !v.strokes && !(v.care && v.care.cuddled) && !v.bed || JSON.stringify(v).slice(0, 300); });
    tidy(t);
  });

  T('Odd: its look changes while a sheet is open, a clock set back, and a page left while the larder is on its way', function (t) {
    var errs, asked = 0, get = null;
    given(t, { kind: 'hedgehog', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Tickle Pip');
    mood(t, 'glad')
      // a sheet opened at once: the giggle ends behind it, and the room is not drawn anew under a sheet
      .tap('How it is')
      .until(function () { return !!sheet(); }, 'the sheet is open')
      ['do']('count what the page asks', function () { get = KOS.get; KOS.get = function (path) { if (/^\/api\/pet(\?|$)/.test(path)) asked++; return get.apply(this, arguments); }; })
      .wait(7200)
      .ok(function () { return asked === 0 && is('mood') === 'glad' && !!sheet() || 'asked ' + asked + ' times, the room shows ' + is('mood'); }, 'seven seconds on: nothing asked and nothing drawn under the sheet')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      .until(function () { return is('mood') === 'calm' || is('mood') + ': \u201c' + said() + '\u201d'; }, 'the sheet gone: the room is as the clock has made it', 3000)
      .ok(function () { KOS.get = get; return asked === 1 || 'asked ' + asked + ' times'; }, 'asked for once');
    // a menu left open over a change, then something chosen from it: what was chosen is what shows
    t.tap('Tickle Pip');
    mood(t, 'glad').tap('Play').wait(7000).tap(/^Peekaboo/).noOverlay();
    mood(t, 'playing');
    says(t, /^Peekaboo! Pip laughs\.( Its favourite game!)?$/); // (it may be its favourite, and it says so the first time)
    // a clock that fell back a year (a Kindle whose battery ran flat): it is no younger, its levels stay, nothing is thrown
    errs = K.noErrors(t);
    passed(t, 5 * P.DAY);
    shape(t, 'looked after', well);
    back(t);
    there(t, 'child', 'calm');
    clock(t, { add: -365 * P.DAY });
    back(t);
    t.until(function () { return !!room() && !!pic() && is('age') !== 'egg' || is('age'); }, 'a year back: still out of its egg', 8000)
      .ok(function () { var l = [level('food'), level('rest'), level('clean'), level('fun'), level('close')], i; for (i = 0; i < 5; i++) if (l[i] !== 90) return 'its levels: ' + levels(); return true; }, 'its levels as they were: a clock set back takes nothing')
      .tap('Stroke Pip');
    mood(t, 'glad');
    // (an apple: what every hedgehog loves. Whether this one likes soup is its own, and one in five doesn't)
    t.tap('Feed').tap(/^Apple, /).noOverlay();
    mood(t, 'eating');
    t.tap('Its book').tap(/^Growth/).until(function () { return document.querySelectorAll('#view .pt-chart').length === 2; }, 'its chart opens', 8000).back();
    clock(t, { add: 365 * P.DAY });
    back(t);
    t.until(function () { return is('age') === 'child' || is('age'); }, 'the clock right again: a child, as before', 8000);
    errs.check();
    // the page left while the larder is on its way: no sheet over another page
    errs = K.noErrors(t);
    K.fake(t, '/api/pet/larder', null, undefined, 900);
    t.tap('Feed').home().wait(1400)
      .ok(function () { return !KOS.ui.hasOverlay() && KOS.shell.current !== 'pet' || 'the larder opened over ' + KOS.shell.current; }, 'left before the larder came: no sheet over Home');
    K.unfake(t);
    errs.check();
    tidy(t);
  });

  // (On the Kindle a stroke takes most of a second to come back: the one tapped
  // before that was dropped. ui/js/apps/pet.js, act and `waiting`.)
  T('Odd: stroked six times faster than the Kindle answers: every stroke counts, one after the other; of eleven while it waits, six wait at the most; a burst of taps is one stroke; and none is done after its room was left', function (t) {
    var post = null, before = 0, sent = 0, held = null, hold = false, ms = 0;
    function wrap() {
      post = KOS.post;
      KOS.post = function (path, body, cb, o) {
        if (path !== '/api/pet/do') return post.apply(this, arguments);
        sent++;
        return post.call(this, path, body, function (err, v) {
          if (hold && !held) { held = function () { if (cb) cb(err, v); }; return; }
          setTimeout(function () { if (cb) cb(err, v); }, ms);
        }, o);
      };
    }
    function strokes(n, every) {
      return t.step(n + ' strokes, one every ' + every + ' ms', function (done) {
        var i = 0;
        (function one() {
          var h = P.spot('head');
          if (!h) return done('no head to stroke');
          ST.press(h);
          if (++i < n) return setTimeout(one, every);
          done();
        })();
      });
    }
    function count(want, what, wait) {
      return t.step(what, function (done) {
        var end = Date.now() + (wait || 12000);
        (function look() {
          KOS.kv('pet').get('state', function (e, v) {
            var n = v ? (v.strokes || 0) - before : -1;
            if (n === want) return done();
            if (Date.now() > end) return done(what + ': ' + n + ' strokes were counted, ' + sent + ' sent');
            setTimeout(look, 300);
          });
        })();
      });
    }
    function fresh() { return state(t, function (v) { before = v.strokes || 0; sent = 0; return true; }); }
    given(t, { out: true });
    shape(t, 'well', function (v, now) { well(v, now); });
    t.launch('pet');
    there(t, 'baby', 'calm');
    fresh();
    t['do']('the Kindle answers after 800 ms', function () { wrap(); ms = 800; });
    strokes(6, 400);
    count(6, 'six strokes, six counted');
    t.wait(1100) // (the last answer is still on its slow way)
      .ok(function () { return sent === 6 || sent + ' were sent'; }, 'each was sent once, the next when the one before had come')
      .ok(function () { return is('mood') === 'glad' || is('mood'); }, 'and it is glad');
    // eleven while the first is still on its way: six wait at the most
    fresh();
    t['do']('the next answer is kept back', function () { hold = true; held = null; ms = 0; });
    strokes(11, 320);
    t.until(function () { return !!held || 'not answered'; }, 'the first is on its way back', 6000)
      .ok(function () { return sent === 1 || sent + ' were sent'; }, 'one was sent, the others wait')
      ['do']('it arrives', function () { hold = false; held(); });
    // (as long as a busy computer needs for six: in a whole run with other simulators beside it,
    // three had been sent after 15 s, and the test said two were counted; 28 Dec 2026)
    count(7, 'eleven while it waited: the first and six more', 40000);
    t.wait(900).ok(function () { return sent === 7 || sent + ' were sent'; }, 'and no more follow');
    // a burst is one touch
    fresh();
    t['do']('the Kindle answers after 800 ms', function () { ms = 800; });
    strokes(8, 30);
    count(1, 'eight taps in a quarter of a second are one stroke', 5000);
    t.wait(1800).ok(function () { return sent === 1 || sent + ' were sent'; }, 'one was sent');
    // left while two still wait: they are not done behind the owner's back
    fresh();
    strokes(3, 320);
    t.home().wait(2800);
    count(1, 'left with two waiting: only the one on its way was done', 4000);
    t.ok(function () { return sent === 1 || sent + ' were sent'; }, 'nothing was sent after the room was left')
      ['do']('the Kindle as fast as it is', function () { if (post) KOS.post = post; });
    tidy(t);
  }, { timeout: 150000 });

  // The room looks again by itself when a line has been said long enough. A
  // tap at that moment was answered first, and the older look, arriving after
  // it, drew the room as it had been before the tap (ui/js/apps/pet.js, load).
  T('Odd: the room\u2019s own look arrives after what was done meanwhile: it is not drawn over the game, the levels stay, and the room goes on looking by itself', function (t) {
    var get = null, held = null, before = '', line = '';
    given(t, { kind: 'hamster', name: 'Pip', out: true });
    shape(t, 'bored', function (v, now) { well(v, now); v.fun = 30; v.rest = 60; v.close = 50; });
    t.launch('pet');
    there(t, 'baby', 'calm').tap('Tickle Pip');
    says(t, 'Pip giggles.')
      ['do']('the room\u2019s next look is kept back on its way home', function () {
        get = KOS.get;
        KOS.get = function (path, cb, o) {
          if (held || !/^\/api\/pet(\?|$)/.test(path)) return get.apply(this, arguments);
          return get.call(this, path, function (err, v) { held = function () { cb(err, v); }; }, o);
        };
      })
      .until(function () { return !!held || 'no look yet'; }, 'the giggle is over: the room has looked by itself, and the answer is on its way', 12000);
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    says(t, /^Peekaboo! Pip laughs\./); // (the first game it plays may turn out to be its favourite, and it says so)
    mood(t, 'playing')
      ['do']('the older look arrives now', function () { before = levels(); line = said(); KOS.get = get; held(); })
      .wait(700)
      .ok(function () { return said() === line && /^Peekaboo! Pip laughs\./.test(line) && is('mood') === 'playing' || 'it is ' + is('mood') + ': \u201c' + said() + '\u201d'; }, 'the game is still what the room shows')
      .ok(function () { return levels() === before || levels() + ', not ' + before; }, 'and its levels are those after the game');
    // (its own look is not lost for good: when the game is over the room says so)
    mood(t, 'calm');
    t.ok(function () { return said() !== line || 'the line of the game is still there'; }, 'the room went on looking by itself');
    t['do']('as it was', function () { if (get) KOS.get = get; });
    tidy(t);
  }, { timeout: 90000 });

  // ------------------------------------------------------------------ the themes

  // (the sweep found it: "Likes it", "Day 3" and the chart's days were a grey of
  // the page's own, and stayed grey in High contrast: 27 Dec 2026)
  T('In High contrast the small print under a food, a picture and the chart is black; in Ink it is light on dark', function (t) {
    function ink(el) { return window.getComputedStyle(el).color.replace(/\s/g, ''); }
    function all(sel, want, where) {
      return function () {
        var l = document.querySelectorAll(sel), i;
        if (!l.length) return 'nothing at ' + sel;
        for (i = 0; i < l.length; i++) if (ink(l[i]) !== want) return where + ': \u201c' + ST.norm(l[i].textContent) + '\u201d is ' + ink(l[i]) + ', not ' + want;
        return true;
      };
    }
    function look(theme, small, strong) {
      K.set(t, theme === 'contrast' ? { theme: 'paper', contrast: 5 } : { theme: theme, contrast: 2 });
      back(t);
      there(t, 'young', 'calm').tap('Feed')
        .until(function () { return !!sheet() && foodsOf().length === 18; }, 'the larder', 8000)
        .ok(all('#overlay .pt-sub.muted', small, 'beside a food'), theme + ': what it makes of each food')
        .ok(all('#overlay .pt-cap', strong, 'a food\u2019s name'), theme + ': the foods\u2019 names')
        .tap('$.scrim', 'tap outside the sheet').noOverlay()
        .tap('Its book').tap(/^Album/)
        .until(function () { return document.querySelectorAll('#view .pt-tile').length >= 3; }, 'the album', 8000)
        .ok(all('#view .pt-tile .pt-sub', small, 'under a picture'), theme + ': the day under each picture')
        .back().tap('Its book').tap(/^Growth/)
        .until(function () { return document.querySelectorAll('#view .pt-chart').length === 2; }, 'its chart', 8000)
        .ok(all('#view .pt-axis span', small, 'under the chart'), theme + ': the chart\u2019s days')
        .back();
    }
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 12 });
    K.save(t, [], ['theme', 'contrast']);
    t.launch('pet');
    look('contrast', 'rgb(0,0,0)', 'rgb(0,0,0)');
    look('ink', 'rgb(187,187,187)', 'rgb(255,255,255)');
    look('paper', 'rgb(68,68,68)', 'rgb(0,0,0)');
    K.restore(t);
  });

  // ------------------------------------------------------------------ the biggest text

  // On the Kindle, 30 Dec 2026: 18 px too long in the serif, 74 px in Mono, where the line under a name of
  // twenty-three letters took a third line and the tiles were cut off at the foot. The simulator's serif is
  // narrower and passed: so each font is tried, and the line is held to the height of two by itself.
  T('A name of twenty-three letters, hungry, the biggest text with larger targets, in every font: the line under its room is as high as two, and the page has nothing to scroll', function (t) {
    function line() { return document.querySelector('#view .pt-line'); }
    function even() {
      var sc = room(), a, z;
      while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode;
      a = boxOf(room()).top - boxOf(sc).top; z = boxOf(sc).bottom - boxOf(document.querySelector('#view .pt-care .qs-tile > div')).bottom;
      return Math.abs(a - z) <= ST.near(2.2) || a + ' px above the room, ' + z + ' px under the tiles';
    }
    K.save(t, [], ['textScale', 'bigTargets', 'scrollMode', 'font']);
    given(t, { kind: 'rabbit', name: 'Wilhelmina Featherstone', out: true });
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 15; });
    U.each(['mono', 'serif', 'sans'], function (f) {
      K.set(t, { textScale: 1.4, bigTargets: true, scrollMode: 'finger', font: f });
      t.home().launch('pet');
      there(t, 'baby', 'wants')
        .until(function () { return fits(room().firstChild); }, f + ': its picture as large as its frame', 8000)
        .ok(P.whole, f + ': nothing to scroll')
        .ok(function () {
          var h = line().offsetHeight, em = parseFloat(window.getComputedStyle(line()).fontSize);
          return h <= 3 * em + 1.5 || 'the line is ' + h + ' high, with letters of ' + em;
        }, f + ': its line is no higher than two')
        .ok(function () {
          var w = boxOf(line().querySelector('span span')), b = boxOf(line()), k = boxOf(line().querySelector('.pt-tk'));
          return w.top >= b.top + 1 && w.bottom <= b.bottom - 1 && w.right <= k.left || 'its words from ' + w.top + ' to ' + w.bottom + ' in ' + b.top + ' to ' + b.bottom + ', right at ' + w.right + ' with the sign at ' + k.left;
        }, f + ': its words inside the frame and clear of the sign')
        .ok(function () {
          var l = document.querySelectorAll('#view .pt-care .qs-tile > div'), i, b, p, w, a, z;
          for (i = 0; i < l.length; i++) {
            b = boxOf(l[i]); p = boxOf(l[i].querySelector('.ic')); w = boxOf(l[i].querySelector('span'));
            a = p.top - b.top; z = b.bottom - w.bottom;
            // (boxes: a word's reaches 16 px below its letters here. The ink is measured in the pictures of "On show")
            if (a < 0.4 * parseFloat(window.getComputedStyle(document.documentElement).fontSize) || z < 2) return 'tile ' + (i + 1) + ': ' + a + ' px over its picture, ' + z + ' px under its word';
          }
          return l.length === 5 || l.length + ' tiles';
        }, f + ': the tiles give, and stay tiles')
        .ok(even, f + ': as much white under the tiles as above the room');
    });
    K.set(t, { textScale: 1, bigTargets: false, scrollMode: 'finger', font: 'sans' });
    t.home().launch('pet');
    there(t, 'baby', 'wants').until(function () { return fits(room().firstChild); }, 'the usual text: its picture as large as its frame', 8000)
      .ok(even, 'the usual text: as much white under the tiles as above the room');
    K.restore(t);
    tidy(t);
  }, { timeout: 120000 });
  T('The biggest text with larger targets, in a serif: its room on one screen, five tiles with their words whole, and the larder\u2019s last shelf by page and by finger', function (t) {
    function tilesOK() {
      var ts = document.querySelectorAll('#view .pt-care .qs-tile'), i, a = boxOf(ts[0]);
      for (i = 0; i < ts.length; i++) {
        var sp = ts[i].querySelector('span'), r = boxOf(ts[i]), box = boxOf(ts[i].firstChild), w = boxOf(sp);
        if (Math.abs(r.top - a.top) > 0.6 || Math.abs(r.width - a.width) > 1.1) return ts[i].getAttribute('aria-label') + ' stands at ' + r.top + ', ' + r.width + ' wide';
        if (sp.scrollWidth > sp.clientWidth + 1 || w.left < box.left + 1 || w.right > box.right - 1) return 'the word \u201c' + sp.textContent + '\u201d doesn\u2019t fit its tile (' + w.left + ' to ' + w.right + ' in ' + box.left + ' to ' + box.right + ')';
      }
      return true;
    }
    function lastFood() { return sheet() && sheet().querySelector('.pt-food[data-food="biscuit"]:not(.pt-wish)'); }
    function inView(el) { var b = sheet().querySelector('.sheet-body') || sheet(), r = boxOf(el), s = boxOf(b); return r.top >= s.top - 1 && r.bottom <= Math.min(s.bottom, window.innerHeight) + 1; }
    K.save(t, [], ['textScale', 'bigTargets', 'scrollMode', 'font']);
    K.set(t, { textScale: 1.4, bigTargets: true, scrollMode: 'pages', font: 'serif' });
    given(t, { kind: 'rabbit', name: 'Wilhelmina Featherstone', out: true });
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 15; });
    t.launch('pet');
    there(t, 'baby', 'wants')
      .until(function () { return fits(room().firstChild); }, 'its picture as large as its frame', 8000)
      .ok(P.whole, 'room, line, levels and tiles on one screen: nothing to scroll')
      .ok(tilesOK, 'five tiles in one row, each word whole in its tile')
      .ok(function () { var r = boxOf(room()); return r.height >= 0.36 * r.width - 1 || 'its room is ' + r.width + ' x ' + r.height + ': too low to see it'; }, 'and the room still a good third as high as it is wide')
      .tap('How it is')
      .until(function () { return title() === 'How Wilhelmina Featherstone is' || title(); }, 'how it is, under its long name')
      .ok(function () { var s = boxOf(sheet()); return s.top >= -1 && s.bottom <= window.innerHeight + 1 || 'the sheet goes from ' + s.top + ' to ' + s.bottom; }, 'on the screen')
      .tap('$.scrim', 'tap outside the sheet').noOverlay()
      .tap('Feed')
      .until(function () { return !!lastFood() && fits(lastFood().querySelector('.pt-fpic')) === true || 'the larder is not there yet'; }, 'the larder', 8000)
      .ok(function () {
        var ts = sheet().querySelectorAll('.pt-food'), i;
        for (i = 0; i < ts.length; i++) {
          var nm = boxOf(ts[i].querySelector('.pt-cap')), sb = ts[i].querySelector('.pt-sub'), r = boxOf(ts[i]);
          if (nm.left < r.left + 2 || nm.right > r.right - 2 || sb && (boxOf(sb).right > r.right - 2 || boxOf(sb).bottom > r.bottom - 1)) return 'in ' + ts[i].getAttribute('data-food') + '\u2019s box a word is cut';
        }
        return true;
      }, 'no name and no \u201cNew\u201d cut short')
      .ok(function () { var h = sheet().querySelector('.pt-larder .section-title'), w = sheet().querySelectorAll('.pt-wish'); return ST.norm(h.textContent) === 'What it would like now' && w.length === 1 && w[0].parentNode === h.nextSibling || ST.norm(h.textContent) + ', ' + w.length; }, 'it is hungry: first of all the one thing it would like now')
      .step('page by page to the last shelf', function (done) {
        var n = 0;
        (function turn() {
          if (inView(lastFood())) return done();
          var b = ST.find('Next page');
          if (!b || b.disabled || n++ > 6) return done('the biscuit can\u2019t be reached page by page');
          b.click();
          setTimeout(turn, 500);
        })();
      })
      .tap(/^Biscuit, /).noOverlay();
    there(t, 'baby', 'eating');
    says(t, /biscuit/, 'it eats the biscuit');
    K.set(t, { scrollMode: 'finger' });
    shape(t, 'hungry', function (v, now) { well(v, now); v.food = 30; });
    back(t);
    there(t, 'baby', 'calm').tap('Feed')
      .until(function () { return !!lastFood(); }, 'the larder', 8000)
      .ok(function () { return !ST.find({ text: 'Next page', 'in': '#overlay' }) || 'page buttons while the finger scrolls'; }, 'no page buttons now')
      .step('a finger scrolls to the last shelf', function (done) {
        var b = sheet().querySelector('.sheet-body');
        if (b) b.scrollTop = b.scrollHeight;
        setTimeout(function () { done(inView(lastFood()) ? null : 'scrolled to its end, the biscuit is still out of sight'); }, 400);
      })
      .tap(/^Biscuit, /).noOverlay();
    there(t, 'baby', 'eating');
    // the bath's three, and the dark room, at this size
    shape(t, 'well', well);
    back(t).tap('Wash')
      .step('a finger scrolls the menu to its last line', function (done) {
        var b = sheet().querySelector('.sheet-body'), last = sheet().querySelectorAll('.menu-item')[3];
        if (b) b.scrollTop = b.scrollHeight;
        setTimeout(function () { done(inView(last) ? null : 'the Potty line can\u2019t be brought into sight'); }, 400);
      })
      .tap(/^Potty/).noOverlay();
    says(t, 'Wilhelmina Featherstone doesn\u2019t have to go.');
    K.set(t, { scrollMode: 'pages' });
    back(t).tap('Wash')
      .step('page by page to its last line', function (done) {
        var n = 0;
        (function turn() {
          var last = sheet().querySelectorAll('.menu-item')[3], b = ST.find('Next page');
          if (inView(last)) return done();
          if (!b || b.disabled || n++ > 4) return done('the Potty line can\u2019t be reached page by page');
          b.click();
          setTimeout(turn, 500);
        })();
      })
      .tap(/^Potty/).noOverlay();
    says(t, 'Wilhelmina Featherstone doesn\u2019t have to go.');
    t.tap('Wash').tap(/^Bath/).noOverlay();
    mood(t, 'bath').ok(tilesOK, 'the bath\u2019s three tiles, their words whole').ok(P.whole, 'and nothing to scroll');
    quickBath(t);
    says(t, 'Clean again.');
    K.restore(t);
    tidy(t);
  });
})();

/* Companion book (pet.js, kernel/petcollect.go): its book, the collection
 * in it, and its feast days. The book is a button in the room's bar: its
 * album, its growth and its collection, each with a word of how much there
 * is. The collection is a page of two groups and fifteen rows: its things by where they go, and its days
 * (foods tasted, games played, places it has been, skies over its garden,
 * seasons, ages, feast days kept). It fills by living with the pet, and what
 * is still to find is counted, never named. A feast day is its owner's
 * birthday (told in About, a day and a month, and forgotten again whenever
 * they like), its own, every hundredth day together and New Year's Day: it
 * says so, a cake stands in its room on a birthday, and the day brings
 * leaves once.
 *
 * The pet's clock is the kernel's (/api/pet/clock, a sandbox and the
 * simulator only): a test of a feast day sets it to a day of the calendar,
 * so it is the same whatever day it runs on, and every test puts it back.
 * Not checked here: that "Your birthday" is not offered in the Kids profile
 * (the Companion suite's test of the profile), and the pixels of the cake (the
 * kernel's tests, the scenes and the Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion book', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var pic = P.pic, said = P.said, sheet = P.sheet, rows = P.rows, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy,
    back = P.back, there = P.there, is = P.is, menu = P.menu;
  var MONTHS = KOS.time.MONTHS;
  var ROWS = 'On its head|Before its eyes|Round its neck|The wall|The rug|On the shelf|At the window|To play with|Foods tasted|Games played|Places it has been|Skies over its garden|Seasons|Ages|Feast days kept';
  var ALL = {
    own: ['cap', 'party', 'nightcap', 'flower', 'straw', 'beanie', 'tophat', 'wizard', 'crown', 'square', 'winged', 'halfmoon', 'monocle', 'bell', 'kerchief', 'key', 'scarf', 'garland',
      'stripes', 'dots', 'checks', 'stars', 'waves', 'rugstripes', 'rugdots', 'rugstar', 'cactus', 'globe', 'clock', 'cup', 'curtains', 'box', 'lights', 'blocks', 'kite', 'teddy'],
    foods: ['porridge', 'soup', 'fish', 'pancakes', 'pizza', 'sandwich', 'apple', 'berries', 'carrot', 'banana', 'melon', 'mushroom', 'nuts', 'cheese', 'seeds', 'cake', 'honey', 'biscuit'],
    games: ['ball', 'peekaboo', 'blocks', 'kite', 'teddy']
  };

  function boxOf(el) { return el.getBoundingClientRect(); }
  function bodyOf(el) { var sc = el; while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode; return sc; }
  function floor() { var b = document.getElementById('silk'); return b ? boxOf(b).top : window.innerHeight; }
  function seen(el) { var b = boxOf(el); return b.top >= 0 && b.bottom <= floor() + 1; }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  function state(t, check, what) { return t.kv('pet', 'state', function (v) { return v ? check(v) : 'nothing is kept'; }, what); }
  function later(t) { clock(t, { add: 60000 }); return back(t); }
  // the book's rows as the page shows them: what each is called, what stands under it, and how much of it
  function book() {
    var out = {}, order = [];
    U.each(ST.layer().querySelectorAll('.list.boxed .row'), function (r) {
      var a = r.querySelector('.r-title'), s = r.querySelector('.r-sub'), e = r.querySelector('.r-end'), k = a ? ST.norm(a.textContent) : '';
      if (!k) return;
      out[k] = { el: r, sub: s ? ST.norm(s.textContent) : '', end: e ? ST.norm(e.textContent) : '' };
      order.push(k);
    });
    out._ = order.join('|');
    return out;
  }
  function has(name, end, sub) {
    var r = book()[name];
    if (!r) return 'no row \u201c' + name + '\u201d';
    return r.end === end && (sub instanceof RegExp ? sub.test(r.sub) : r.sub === sub) || '\u201c' + name + '\u201d: ' + r.end + ', \u201c' + r.sub + '\u201d';
  }
  // the numbers of the rows make the number in the bar
  function addsUp() {
    var b = book(), k, n = 0, of = 0, m, bar = /^Collection (\d+) of (\d+)$/.exec(D.bar());
    for (k in b) {
      if (!b.hasOwnProperty(k) || k === '_') continue;
      m = /^(\d+) of (\d+)$/.exec(b[k].end);
      if (!m) return 'the row \u201c' + k + '\u201d ends in \u201c' + b[k].end + '\u201d';
      n += +m[1]; of += +m[2];
    }
    return !!bar && +bar[1] === n && +bar[2] === of && of === 83 || 'the bar says \u201c' + D.bar() + '\u201d, the rows make ' + n + ' of ' + of;
  }
  // About; and its book, with the collection in it
  function about(t) { return t.tap('About').until(function () { return title() === 'Pip' && !!rows().Kind || '\u201c' + title() + '\u201d'; }, 'About', 6000); }
  function itsBook(t) { return t.tap('Its book').until(function () { return title() === 'Pip\u2019s book' && menu()._ === 'Diary,Album,Growth,Collection,Our story,Reading together' || '\u201c' + title() + '\u201d: ' + menu()._; }, 'its book: album, growth, collection', 6000); }
  function open(t, bar) {
    itsBook(t);
    return t.tap(/^Collection/).until(function () { return (bar ? D.bar() === bar : /^Collection \d+ of 83$/.test(D.bar())) && book()._ === ROWS || '\u201c' + D.bar() + '\u201d: ' + book()._; }, bar ? '\u201c' + bar + '\u201d' : 'its collection', 8000);
  }
  // the pet's own clock at a day of the calendar, at noon (nothing else on the Kindle moves)
  function toDay(t, y, m, d) {
    return t.step('the pet\u2019s clock at noon on ' + y + '-' + m + '-' + d, function (done) {
      P.post('/api/pet/clock', {}, function (err, c) {
        if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
        P.post('/api/pet/clock', { add: new Date(y, m - 1, d, 12, 0, 0).getTime() - c.now }, function (e) { done(e ? 'the test clock: ' + e.message : null); });
      });
    });
  }
  function at(y, m, d) { return new Date(y, m - 1, d, 9, 0, 0).getTime(); }
  // a cell of the month the picker shows
  function day(n) {
    var tds = document.querySelectorAll('#overlay .pk td'), i;
    for (i = 0; i < tds.length; i++) if (ST.norm(tds[i].textContent) === String(n) && !/\b(other|gap)\b/.test(tds[i].className)) return tds[i];
    return null;
  }
  function pick(t, n) {
    return t.step('tap the ' + n + '. of the month shown', function (done) {
      var td = day(n);
      if (!td) return done('the month shown has no ' + n + '.');
      ST.press(td);
      setTimeout(function () { done(); }, 300);
    }).noOverlay();
  }
  // ------------------------------------------------------------------ the bar

  T('The bar of its room: its book, its places, its leaves and About, each as far from the next as two icons are, all on the bar\u2019s middle; where the bar is too narrow About goes behind \u201cMore\u201d first and the leaves stay longest; an egg has About alone', function (t) {
    var errs = K.noErrors(t);
    var WAYS = ['Its book|Its places|Its things|About', 'Its places|Its things|More', 'Its things|More', 'More']; // “More” takes a place itself: with About goes its book
    function kids() { return document.querySelectorAll('#view .bar-r > *'); }
    function acts() { var out = []; U.each(kids(), function (b) { out.push(b.getAttribute('aria-label') || ST.norm(b.textContent)); }); return out.join('|'); }
    // what is seen of a control: an icon's own square, a worded button's frame
    function seenOf(b) { var svg = /btn-ic/.test(b.className) && b.querySelector('svg'); return svg ? ST.icBox(svg) : b.getBoundingClientRect(); }
    function behind() { var out = []; U.each(document.querySelectorAll('#overlay .menu-item'), function (m) { out.push(ST.norm(m.textContent)); }); return out.join('|'); }
    function middle() {
      var bar = document.querySelector('#view .bar').getBoundingClientRect(), rule = parseFloat(window.getComputedStyle(document.querySelector('#view .bar')).borderBottomWidth) || 0;
      var mid = (bar.top + bar.bottom - rule) / 2, k = kids(), i, r;
      for (i = 0; i < k.length; i++) { r = seenOf(k[i]); if (Math.abs((r.top + r.bottom) / 2 - mid) > ST.near(1.6)) return (k[i].getAttribute('aria-label')) + ' stands ' + ((r.top + r.bottom) / 2 - mid).toFixed(1) + ' px off the bar\u2019s middle'; }
      return true;
    }
    function look(set, what) {
      K.set(t, set);
      back(t);
      there(t, 'baby')
        .ok(function () { return WAYS.indexOf(acts()) >= 0 || acts(); }, what + ': About and its book give way first, then its places; the leaves stay longest')
        .ok(middle, what + ': each on the bar\u2019s middle');
    }
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    K.set(t, { textScale: 1, bigTargets: false, font: 'sans' });
    t.launch('pet');
    there(t, 'baby')
      .ok(function () { return acts() === WAYS[0] || acts(); }, 'all four in the bar: its book, its places, its leaves, About')
      .ok(function () {
        // an icon is drawn from 3 to 21 of its square of 24: an eighth of air on each side. A worded button is ink to its edge, so it stands one such air farther from a square than two squares stand from each other (on the Kindle's pictures: 54, 55 and 54 px of paper between the ink)
        var k = kids(), a = seenOf(k[0]), b = seenOf(k[1]), c = seenOf(k[2]), d = seenOf(k[3]), air = a.width / 8;
        var icons = b.left - a.right, left = c.left - b.right - air, right = d.left - c.right - air;
        return Math.abs(left - icons) <= ST.near(2.5) && Math.abs(right - icons) <= ST.near(2.5) && Math.abs(left - right) <= ST.near(1.1) || 'between the icons ' + icons.toFixed(1) + ', left of the leaves ' + left.toFixed(1) + ', right of them ' + right.toFixed(1) + ' (an icon\u2019s air ' + air.toFixed(1) + ')';
      }, 'the leaves as far from the icons beside them as the two icons from each other')
      .ok(middle, 'and each on the bar\u2019s middle');
    look({ textScale: 1, bigTargets: true, font: 'sans' }, 'larger targets');
    look({ textScale: 1, bigTargets: false, font: 'serif' }, 'a serif');
    look({ textScale: 1.4, bigTargets: false, font: 'sans' }, 'the biggest text');
    look({ textScale: 1.4, bigTargets: true, font: 'serif' }, 'the biggest text, larger targets, a serif');
    look({ textScale: 1.4, bigTargets: true, font: 'mono' }, 'the biggest text, larger targets, Mono');
    // what is behind "More" there opens what it says
    t.ok(function () { return /More$/.test(acts()) || 'everything fits in Mono at 140 %: ' + acts(); }, 'in that look something is behind \u201cMore\u201d')
      .tap('More')
      .until(function () { return /About$/.test(behind()) && /Its book/.test(behind()) || behind(); }, 'its menu: what did not fit, About at its end', 6000)
      .tap('Its book')
      .until(function () { return menu()._ === 'Diary,Album,Growth,Collection,Our story,Reading together' || menu()._; }, 'its book from there', 6000)
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay();
    // a long name at the usual size: the tab takes room, and the same order holds
    K.set(t, { textScale: 1, bigTargets: false, font: 'sans' });
    t.api('POST', '/api/pet/do', { what: 'name', name: 'Wilhelmina Featherstones' }, function (d, st) { return st === 200 || 'renaming: ' + st; });
    back(t);
    there(t, 'baby')
      .ok(function () { return WAYS.indexOf(acts()) >= 0 || acts(); }, 'a name of 24 letters: the same order of giving way')
      .ok(middle, 'and each on the bar\u2019s middle');
    // an egg: About alone
    given(t, { kind: 'cat', name: 'Pip', warm: 1 });
    back(t);
    there(t, 'egg')
      .ok(function () { return acts() === 'About' || acts(); }, 'an egg has About alone')
      .ok(middle, 'on the bar\u2019s middle');
    K.restore(t);
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ the book

  T('Its book: in About with how much it holds; two groups, fifteen rows, \u201cNothing yet\u201d where nothing is; it fills as it lives: a place, a sky, a food, a game, a thing; and the numbers add up', function (t) {
    var errs = K.noErrors(t), n = 0;
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clock(t, { sky: 'none' });
    t.api('GET', '/api/pet/collection', null, function (d, st) {
      return st === 200 && d.name === 'Pip' && d.have === 3 && d.of === 83 && d.groups.length === 2 && d.groups[0].rows.length === 8 && d.groups[1].rows.length === 7 || st + ' ' + JSON.stringify(d).slice(0, 160);
    }, 'the kernel\u2019s book of a new one: 3 of 83, in two groups');
    t.launch('pet');
    there(t, 'baby', 'calm');
    itsBook(t).ok(function () { var m = menu(); return m.Collection === '3 of 83' && m.Album === '1 picture' && /^\d+(\.\d)? cm \u00B7 \d+ g$/.test(m.Growth) || JSON.stringify(m); }, 'its book: one picture in the album, its size, and \u201c3 of 83\u201d');
    t.tap(/^Collection/).until(function () { return D.bar() === 'Collection 3 of 83' && book()._ === ROWS || '\u201c' + D.bar() + '\u201d: ' + book()._; }, 'the book: fifteen rows in their order', 8000)
      .ok(function () {
        var heads = [], lists = ST.layer().querySelectorAll('.list.boxed');
        U.each(ST.layer().querySelectorAll('.pt-ch'), function (x) { heads.push(ST.norm(x.textContent)); });
        return heads.join('|').toLowerCase() === 'its things|its days' && lists.length === 2 && lists[0].getAttribute('data-rows') === '8' && lists[1].getAttribute('data-rows') === '7' || heads.join('|') + ', ' + lists.length + ' lists';
      }, 'two groups: its things (8 rows) and its days (7)')
      .ok(function () { return has('On its head', '0 of 9', 'Nothing yet'); }, 'no hat yet: \u201cNothing yet\u201d, 0 of 9')
      .ok(function () { return has('To play with', '0 of 3', 'Nothing yet'); }, 'no toy yet')
      .ok(function () { return has('Places it has been', '1 of 5', 'Its room'); }, 'it has been in its room')
      .ok(function () { return has('Seasons', '1 of 4', /^(Spring|Summer|Autumn|Winter)$/); }, 'one season')
      .ok(function () { return has('Ages', '1 of 5', 'Baby'); }, 'a baby')
      .ok(function () { return has('Feast days kept', '0 of 4', 'Nothing yet'); }, 'no feast day yet')
      .ok(addsUp, 'the rows make the number in the bar')
      .see('It fills by living with Pip. What is in it stays in it.')
      .back();
    // it lives: out into the rain, a meal, a game, a cap
    there(t, 'baby');
    clock(t, { sky: 'rain' });
    t.tap('Its places').tap(/^The garden/).noOverlay()
      .until(function () { return is('place') === 'garden' || is('place'); }, 'out in the garden, in the rain', 8000);
    shape(t, 'hungry, and with leaves to spend', function (v, now) { well(v, now); v.food = 30; v.fun = 30; v.where = 'garden'; v.leaves = 100; });
    back(t);
    there(t, 'baby').tap('Feed').tap(/^Porridge, /).noOverlay()
      .until(function () { return is('place') === 'kitchen' || is('place'); }, 'a meal in the kitchen', 8000);
    later(t);
    there(t, 'baby').tap('Play').tap(/^Peekaboo/).noOverlay();
    there(t, 'baby', 'playing')
      .api('POST', '/api/pet/do', { what: 'buy', thing: 'cap' }, function (d, st) { return st === 200 || 'a cap: ' + st; }, 'a cap from the shop');
    later(t);
    there(t, 'baby');
    itsBook(t).ok(function () { n = +(/^(\d+) of 83$/.exec(menu().Collection) || [0, 0])[1]; return n === 9 || menu().Collection; }, 'its book: 9 of 83 now');
    t.tap(/^Collection/).until(function () { return D.bar() === 'Collection 9 of 83' || D.bar(); }, 'the collection again', 8000)
      .ok(function () { return has('Places it has been', '3 of 5', 'Its room, The kitchen, The garden'); }, 'three places, in the book\u2019s order')
      .ok(function () { return has('Skies over its garden', '1 of 6', 'Rain'); }, 'rain over its garden')
      .ok(function () { return has('Foods tasted', '1 of 18', 'Porridge'); }, 'porridge tasted')
      .ok(function () { return has('Games played', '1 of 5', 'Peekaboo'); }, 'peekaboo played')
      .ok(function () { return has('On its head', '1 of 9', 'Cap'); }, 'a cap')
      .ok(addsUp, 'and it adds up')
      .back();
    // taken off, the cap is still its own; back in its room, the garden is still a place it has been
    t.api('POST', '/api/pet/do', { what: 'off', slot: 'hat' }, function (d, st) { return st === 200 || 'cap off: ' + st; })
      .api('POST', '/api/pet/do', { what: 'go', where: 'room' }, function (d, st) { return st === 200 || 'back in: ' + st; })
      .api('GET', '/api/pet/collection', null, function (d) { return d.have === 9 || 'after taking things back: ' + d.have; }, 'nothing found is lost again');
    errs.check();
    tidy(t);
  });

  T('A full book: every row whole at the biggest text, none cut and none out of its row; reached by finger and page by page; a book that doesn\u2019t open, and one more try; an egg has none', function (t) {
    var errs = K.noErrors(t);
    function whole() {
      var b = book(), k, s, e, r, names, i;
      for (k in b) {
        if (!b.hasOwnProperty(k) || k === '_') continue;
        s = b[k].el.querySelector('.r-sub'); e = b[k].el.querySelector('.r-end'); r = boxOf(b[k].el);
        if (b[k].el.querySelector('.r-title').scrollWidth > b[k].el.querySelector('.r-title').clientWidth + 1) return '\u201c' + k + '\u201d is cut';
        if (P.cut(s)) return '\u201c' + b[k].sub + '\u201d is cut: ' + s.scrollWidth + ' x ' + s.scrollHeight + ' in ' + s.clientWidth + ' x ' + s.clientHeight;
        if (boxOf(b[k].el.querySelector('.r-title')).right > boxOf(e).left + 1) return '\u201c' + k + '\u201d runs into its number';
        if (boxOf(e).right > r.right + 1 || boxOf(s).right > r.right + 1) return '\u201c' + k + '\u201d runs out of its row';
        if (e.scrollWidth > e.clientWidth + 1) return 'the number of \u201c' + k + '\u201d is cut: ' + b[k].end;
        // a name is whole on one line: none is broken at a space or a hyphen
        names = s.querySelectorAll('.pt-whole');
        for (i = 0; i < names.length; i++) if (names[i].getClientRects().length > 1) return '\u201c' + names[i].textContent + '\u201d is broken where its line ends';
        if (b[k].end.charAt(0) !== '0' && !names.length) return '\u201c' + k + '\u201d holds no names';
      }
      return true;
    }
    function toEnd(mode) {
      if (mode === 'pages') {
        return t.ok(function () { return !!ST.find('Next page') || 'no page buttons'; }, 'more than fits: page buttons, as Settings say')
          .step('page by page to the last row', function (done) {
            var n = 0;
            (function turn() {
              var last = book()['Feast days kept'], b = ST.find('Next page');
              if (last && seen(last.el)) return done();
              if (!b || b.disabled || n++ > 30) return done('the last row can\u2019t be reached page by page');
              b.click();
              setTimeout(turn, 450);
            })();
          });
      }
      return t.ok(function () { return !ST.find('Next page') || 'page buttons while the finger scrolls'; }, 'no page buttons: the finger scrolls')
        .step('scroll to the end with a finger', function (done) {
          var last = book()['Feast days kept'], sc = last && bodyOf(last.el);
          if (!sc || !(sc.scrollHeight > sc.clientHeight + 4)) return done('a full book, and the page has nothing to scroll');
          sc.scrollTop = sc.scrollHeight;
          setTimeout(function () { done(seen(last.el) ? null : 'scrolled to its end, the last row is not on the screen'); }, 400);
        });
    }
    function look(set, what) {
      K.set(t, set);
      back(t);
      there(t, 'wise');
      open(t, 'Collection 83 of 83')
        .ok(function () { return has('On its head', '9 of 9', 'Cap, Party hat, Nightcap, Flower, Straw hat, Woolly hat, Top hat, Wizard\u2019s hat, Crown'); }, what + ': nine hats by name')
        .ok(function () { return has('Foods tasted', '18 of 18', 'Porridge, Soup, Fish, Pancakes, Pizza, Sandwich, Apple, Berries, Carrot, Banana, Melon, Mushroom, Nuts, Cheese, Seeds, Cake, Honey, Biscuit'); }, what + ': eighteen foods')
        .ok(function () { return has('Feast days kept', '4 of 4', 'Your birthday, Its birthday, A hundredth day, New Year\u2019s Day'); }, what + ': four feast days')
        .ok(whole, what + ': every row whole, nothing cut, nothing out of its row')
        .ok(addsUp, what + ': it adds up');
      toEnd(set.scrollMode).back();
      there(t, 'wise');
    }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    given(t, { kind: 'owl', name: 'Pip', out: true, days: 500 });
    shape(t, 'everything found', function (v, now) {
      well(v, now);
      v.own = ALL.own.slice(); v.tastes = {}; v.toys = {};
      U.each(ALL.foods, function (f) { v.tastes[f] = 1; });
      U.each(ALL.games, function (g) { v.toys[g] = 2; });
      v.been = ['room', 'kitchen', 'bath', 'garden', 'library'];
      v.skies = ['clear', 'cloud', 'fog', 'rain', 'snow', 'storm'];
      v.seasons = ['spring', 'summer', 'autumn', 'winter'];
      v.feasts = ['yours', 'its', 'days', 'newyear'];
    });
    t.launch('pet');
    there(t, 'wise');
    look({ scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' }, 'by finger');
    look({ scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' }, 'page by page');
    look({ scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' }, 'page by page at the biggest text in Mono');
    look({ scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'serif' }, 'by finger at the biggest text in a serif');
    K.restore(t);
    back(t);
    there(t, 'wise');
    // a book that doesn't open, and one more try
    K.fake(t, '/api/pet/collection', 'The Kindle is busy');
    itsBook(t);
    t.tap(/^Collection/).see('The collection didn\u2019t open').see('The Kindle is busy')
      .ok(function () { return D.bar() === 'Collection' && !book()._ || D.bar() + ': ' + book()._; }, 'no rows, and the bar says no number');
    K.unfake(t);
    t.tap('Try again').until(function () { return D.bar() === 'Collection 83 of 83' && book()._ === ROWS || D.bar(); }, 'one more try: the book', 8000).back();
    K.fake(t, '/api/pet/collection', null, { name: 'Pip', have: 1, of: 83, groups: 'none' });
    itsBook(t);
    t.tap(/^Collection/).see('The collection didn\u2019t open').back();
    K.unfake(t);
    // left while it is on its way: nothing is drawn into a page that has gone
    K.fake(t, '/api/pet/collection', null, undefined, 1200);
    itsBook(t);
    t.tap(/^Collection/).back().wait(1700)
      .ok(function () { return !!P.room() && !/Collection/.test(D.bar()) || D.bar(); }, 'left before it came: the room, and no book over it');
    K.unfake(t);
    // an egg has no book yet
    given(t, { kind: 'cat', name: 'Pip', warm: 2 });
    back(t);
    there(t, 'egg').tap('About')
      .until(function () { return title() === 'Pip' && !!rows().Egg || title(); }, 'About an egg', 6000)
      .ok(function () { return rows()['Your birthday'] === undefined && !ST.find('Its book') && !ST.find('Its places') || JSON.stringify(rows()); }, 'no birthday to tell, and no book in the bar: it is an egg')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay()
      .api('GET', '/api/pet/collection', null, function (d, st, err) { return st === 409 && /Pip is still in its egg\./.test(err && err.message || '') || st + ' ' + (err && err.message); }, 'the kernel: \u201cPip is still in its egg.\u201d');
    given(t, null);
    t.api('GET', '/api/pet/collection', null, function (d, st) { return st === 409 || 'the book of nobody: ' + st; }, 'nobody has no book');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ its owner's birthday

  T('Your birthday: told in About by a tap on a day of a month, with no year and no weekdays; shown there as a day and a month, another day, the twelve months, the 29th of February, and forgotten again; days that are none; nothing of it for an egg', function (t) {
    var errs = K.noErrors(t), first = -1, two = function (n) { return (n < 10 ? '0' : '') + n; };
    function shown() { var e = document.querySelector('#overlay .pk-said'); return e ? ST.norm(e.textContent) : ''; }
    function cells() { var out = [], c = document.querySelectorAll('#overlay .pk td'), i; for (i = 0; i < c.length; i++) if (!/\bgap\b/.test(c[i].className)) out.push(c[i]); return out; }
    function ask(what) {
      about(t);
      return t.tap(/^Your birthday/).until(function () { return title() === 'Your birthday' && !!day(14) && !!shown() || '\u201c' + title() + '\u201d'; }, what || 'the days of a month to tap', 6000);
    }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm');
    about(t).ok(function () { return rows()['Your birthday'] === 'Not told' && !('Album' in rows()) || JSON.stringify(rows()); }, 'About: no birthday told');
    t.tap(/^Your birthday/).until(function () { return title() === 'Your birthday' && !!day(14) || '\u201c' + title() + '\u201d'; }, 'the days of a month to tap', 6000)
      .ok(function () { first = MONTHS.indexOf(shown()); return first === KOS.time.now().getMonth() || 'it shows \u201c' + shown() + '\u201d'; }, 'this month by its name, and no year')
      .ok(function () { return !document.querySelector('#overlay .pk th') || 'weekdays over the days'; }, 'no weekdays over the days: a day of the year has none')
      .ok(function () {
        var last = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][first], c = cells(), all = document.querySelectorAll('#overlay .pk td'), i;
        if (c.length !== last || all.length !== 35) return c.length + ' days in ' + all.length + ' cells';
        for (i = 0; i < c.length; i++) if (ST.norm(c[i].textContent) !== String(i + 1) || c[i].getAttribute('aria-label') !== (i + 1) + ' ' + MONTHS[first]) return 'cell ' + i + ': ' + c[i].textContent + ', ' + c[i].getAttribute('aria-label');
        return true;
      }, 'the month\u2019s own days from the 1st on, each with its name, in five rows')
      .ok(function () { var now = document.querySelector('#overlay .pk td.now'); return !!now && ST.norm(now.textContent) === String(KOS.time.now().getDate()) && !document.querySelector('#overlay .pk td.on') || 'today is not framed'; }, 'today has its frame, and no day is marked yet')
      .ok(function () { return !ST.find('Forget it') && !!ST.find('Today') && !!ST.find('Later') && !!ST.find('Earlier') || 'the buttons of the sheet'; }, 'nothing to forget yet: no such button')
      .ok(function () { var b = sheet().getBoundingClientRect(); return b.top >= -1 && b.bottom <= window.innerHeight + 1 || 'the sheet goes from ' + b.top + ' to ' + b.bottom; }, 'the sheet whole on the screen');
    pick(t, 14);
    t.until(function () { return said() === 'Pip will remember: 14 ' + MONTHS[first] + '.' || said(); }, '\u201cPip will remember: 14 \u2026\u201d with the month shown', 6000);
    state(t, function (v) { return v.yours === two(first + 1) + '-14' || 'kept: ' + v.yours; }, 'kept as a day and a month, and no year');
    about(t).ok(function () { return rows()['Your birthday'] === '14 ' + MONTHS[first] || rows()['Your birthday']; }, 'About: the day and the month');
    t.tap(/^Your birthday/).until(function () { var c = day(14); return title() === 'Your birthday' && !!c && /\bon\b/.test(c.className) && shown() === MONTHS[first] || 'the 14th is not marked'; }, 'the days again: its month, and the 14th marked', 6000)
      .ok(function () { return !!ST.find('Forget it') || 'no \u201cForget it\u201d'; }, 'and it can be forgotten')
      .tap('Later')
      .until(function () { return shown() === MONTHS[(first + 1) % 12] || 'after \u201cLater\u201d: ' + shown(); }, 'the month after', 4000)
      .ok(function () { return !document.querySelector('#overlay .pk td.on') || 'a day is marked in another month'; }, 'no day marked there');
    pick(t, 3);
    t.until(function () { return said() === 'Pip will remember: 3 ' + MONTHS[(first + 1) % 12] + '.' || said(); }, 'another day: the 3rd of the month after', 6000);
    state(t, function (v) { return v.yours === two((first + 1) % 12 + 1) + '-03' || 'kept: ' + v.yours; });
    // round the year with the arrow: twelve times "Earlier" is the same month again
    ask('once more');
    t.step('twelve months back, one by one', function (done) {
      var n = 0, seen = {};
      (function turn() {
        seen[shown()] = 1;
        if (n++ === 12) return done(Object.keys(seen).length === 12 && shown() === MONTHS[(first + 1) % 12] ? null : Object.keys(seen).length + ' months, and back at ' + shown());
        ST.find('Earlier').click();
        setTimeout(turn, 120);
      })();
    });
    // the twelve months behind the month's name; February has its 29th, and no 30th
    t.step('tap the month\u2019s name', function (done) { document.querySelector('#overlay .pk-said').click(); setTimeout(done, 250); })
      .ok(function () {
        var c = document.querySelectorAll('#overlay .pk td'), i, on = document.querySelector('#overlay .pk td.on');
        if (c.length !== 12) return c.length + ' months';
        for (i = 0; i < 12; i++) if (ST.norm(c[i].textContent) !== MONTHS[i].slice(0, 3) || c[i].getAttribute('aria-label') !== MONTHS[i]) return 'month ' + i + ': ' + c[i].textContent;
        return !!on && on.getAttribute('aria-label') === MONTHS[(first + 1) % 12] || 'the month it is in is not marked';
      }, 'the twelve months, the one it is in marked')
      .step('February', function (done) { document.querySelectorAll('#overlay .pk td')[1].click(); setTimeout(done, 250); })
      .ok(function () { return shown() === 'February' && cells().length === 29 && !day(30) || shown() + ': ' + cells().length + ' days'; }, 'February: 29 days');
    pick(t, 29);
    t.until(function () { return said() === 'Pip will remember: 29 February.' || said(); }, 'the 29th of February is a day to keep', 6000);
    // "Today" is today
    ask('and once more').tap('Today').noOverlay();
    state(t, function (v) { var d = KOS.time.now(); return v.yours === two(d.getMonth() + 1) + '-' + two(d.getDate()) || 'kept: ' + v.yours; }, '\u201cToday\u201d keeps today\u2019s day and month');
    // a tap outside changes nothing
    ask('to leave it').tap('$.scrim', 'tap outside the sheet').noOverlay();
    state(t, function (v) { var d = KOS.time.now(); return v.yours === two(d.getMonth() + 1) + '-' + two(d.getDate()) || 'kept: ' + v.yours; }, 'left without a tap on a day: as it was');
    // forgotten again
    ask('to forget it').tap('Forget it').noOverlay()
      .until(function () { return said() === 'Forgotten: Pip keeps no birthday of yours now.' || said(); }, '\u201cForgotten: Pip keeps no birthday of yours now.\u201d', 6000);
    state(t, function (v) { return v.yours === undefined || 'still kept: ' + v.yours; }, 'nothing kept');
    about(t).ok(function () { return rows()['Your birthday'] === 'Not told' || rows()['Your birthday']; }, 'About: not told');
    t['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay();
    // days that are none, and a state that holds one
    t.api('POST', '/api/pet/do', { what: 'yours', day: '02-30' }, function (d, st, err) { return st === 400 && /That is no day of the year\./.test(err && err.message || '') || st + ' ' + (err && err.message); }, 'the 30th of February: \u201cThat is no day of the year.\u201d')
      .api('POST', '/api/pet/do', { what: 'yours', day: '14 March' }, function (d, st) { return st === 400 || 'told in words: ' + st; }, 'told in words: no')
      .api('POST', '/api/pet/do', { what: 'yours', day: '02-29' }, function (d, st) { return st === 200 && d.pet.yours === '02-29' && d.pet.line === 'Pip will remember: 29 February.' || st + ' ' + JSON.stringify(d).slice(0, 120); }, 'the 29th of February is a day');
    t.home();
    shape(t, 'kept with a day that is none', function (v, now) { well(v, now); v.yours = '99-99'; v.been = ['attic', 'room']; v.skies = 'rain'; });
    t.launch('pet');
    there(t, 'baby');
    about(t).ok(function () { return rows()['Your birthday'] === 'Not told' || JSON.stringify(rows()); }, 'a day that is none is not told');
    t.tap(/^Your birthday/).until(function () { return title() === 'Your birthday' && shown() === MONTHS[KOS.time.now().getMonth()] && !document.querySelector('#overlay .pk td.on') || shown(); }, 'and its days open at this month, none marked', 6000)
      .tap('$.scrim', 'tap outside the sheet').noOverlay();
    itsBook(t).ok(function () { return /^\d+ of 83$/.test(menu().Collection) || menu().Collection; }, 'and its book opens all the same')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay();
    // an egg is told nothing
    given(t, { kind: 'cat', name: 'Pip', warm: 1 });
    t.api('POST', '/api/pet/do', { what: 'yours', day: '03-14' }, function (d, st) { return st === 409 || 'told to an egg: ' + st; }, 'an egg is told nothing');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ feast days

  T('Both birthdays: the first look of the day brings its leaves, then it says so with a cake in its room; its owner by name; both on one day; what it needs comes first; kept in its book and in the list of its leaves', function (t) {
    var errs = K.noErrors(t), plain = '', cake = '';
    K.save(t, [], ['owner']);
    K.set(t, { owner: 'Ada' });
    given(t, { kind: 'fox', name: 'Pip', out: true });
    toDay(t, 2027, 5, 10);
    clock(t, { sky: 'none' });
    // its own birthday, with the feast days put aside: a day like others
    shape(t, 'hatched a year ago today', function (v, now) { well(v, now); v.hatched = v.egg = at(2026, 5, 10); v.paid = {}; v.aged = ''; });
    t.launch('pet');
    there(t, 'wise', 'calm')
      .ok(function () { plain = pic(); return !/birthday/i.test(said()) || said(); }, 'put aside, a birthday is a day like others');
    // (the page is shut while the day begins anew: the look that brings the leaves is the one that is seen)
    t.home();
    clock(t, { feasts: true });
    shape(t, 'not paid for today yet', function (v, now) { well(v, now); v.paid = {}; });
    t.launch('pet');
    there(t, 'wise')
      .until(function () { return /^\d+ new leaves: /.test(said()) || said(); }, 'the first look of its birthday brings leaves, and says so', 8000);
    state(t, function (v) { return v.paid && v.paid['2027-05-10'] && v.paid['2027-05-10'].feast === 20 || JSON.stringify(v.paid); }, 'kept: 20 leaves for the feast day');
    later(t);
    there(t, 'wise', 'glad')
      .until(function () { return said() === 'Happy birthday, Pip! One year together.' || said(); }, '\u201cHappy birthday, Pip! One year together.\u201d', 8000)
      .ok(function () { cake = pic(); return cake !== plain || 'its room looks as on any day'; }, 'and its room is not as on any day: the cake');
    later(t);
    there(t, 'wise', 'glad')
      .ok(function () { return said() === 'Happy birthday, Pip! One year together.' && pic() === cake || said(); }, 'all day long, whenever it wants nothing');
    state(t, function (v) { return v.paid['2027-05-10'].feast === 20 && v.feasts.join() === 'its' || JSON.stringify([v.paid['2027-05-10'], v.feasts]); }, 'the leaves once, and the day in its book');
    // what it needs comes first
    shape(t, 'hungry on its birthday', function (v, now) { well(v, now); v.food = 10; });
    back(t);
    there(t, 'wise', 'wants')
      .ok(function () { return !/birthday/i.test(said()) || said(); }, 'hungry, it says that it is hungry');
    // its owner's birthday, by name
    shape(t, 'its owner\u2019s birthday', function (v, now) { well(v, now); v.hatched = v.egg = at(2027, 5, 1); v.yours = '05-10'; v.aged = ''; });
    back(t);
    there(t, 'child', 'glad')
      .until(function () { return said() === 'Happy birthday, Ada! Pip has a cake for you.' || said(); }, '\u201cHappy birthday, Ada! Pip has a cake for you.\u201d', 8000);
    K.set(t, { owner: '' });
    later(t);
    there(t, 'child', 'glad')
      .until(function () { return said() === 'Happy birthday! Pip has a cake for you.' || said(); }, 'with no name in Settings: \u201cHappy birthday! Pip has a cake for you.\u201d', 8000);
    K.set(t, { owner: 'Ada' });
    // both on one day
    shape(t, 'both birthdays on one day', function (v, now) { well(v, now); v.hatched = v.egg = at(2026, 5, 10); v.yours = '05-10'; v.aged = ''; });
    back(t);
    there(t, 'wise', 'glad')
      .until(function () { return said() === 'Two birthdays today: Pip\u2019s and yours! One year together.' || said(); }, '\u201cTwo birthdays today: Pip\u2019s and yours! One year together.\u201d', 8000);
    // its book, and the list of its leaves
    open(t).ok(function () { return has('Feast days kept', '2 of 4', 'Your birthday, Its birthday'); }, 'its book: both birthdays kept').back();
    there(t, 'wise');
    t.tap('Its things').until(function () { return /^Things /.test(D.bar()); }, 'its things', 8000)
      .tap('Leaves').until(function () { return /^Leaves \d+ to spend$/.test(D.bar()) || D.bar(); }, 'its leaves', 8000)
      .ok(function () {
        var b = book(), today = b.Today, way = b['A feast day'];
        if (!today || !/A feast day 20/.test(today.sub)) return 'today\u2019s line: ' + (today && today.sub);
        return !!way && way.sub === '20 leaves a day' || 'the way: ' + (way && way.sub);
      }, 'today\u2019s line names the feast day, and it is one of the ways leaves come')
      .back().back();
    there(t, 'wise');
    // the day after: a day like others, and the feast stays in its book
    clock(t, { add: 86400000 });
    shape(t, 'the day after', function (v, now) { well(v, now); });
    back(t);
    later(t);
    there(t, 'wise', 'calm')
      .ok(function () { return !/birthday/i.test(said()) && pic() !== cake || said(); }, 'the day after: no cake, and no word of a birthday');
    t.api('GET', '/api/pet/collection', null, function (d) { var r = d.groups[1].rows[6]; return r.id === 'feasts' && r.have === 2 || JSON.stringify(r); }, 'kept for good');
    K.restore(t);
    errs.check();
    tidy(t);
  });

  T('A hundredth day and New Year\u2019s Day: a word, leaves once, and no cake; the day before and after are days like others', function (t) {
    var errs = K.noErrors(t);
    given(t, { kind: 'hedgehog', name: 'Pip', out: true });
    toDay(t, 2027, 5, 10);
    clock(t, { feasts: true, sky: 'none' });
    shape(t, 'hatched 99 days ago', function (v, now) { well(v, now); v.hatched = v.egg = at(2027, 1, 31); v.paid = {}; v.aged = ''; });
    t.launch('pet');
    later(t);
    there(t, 'grown', 'calm')
      .ok(function () { return !/days together/.test(said()) || said(); }, 'the 99th day: a day like others');
    t.home();
    shape(t, 'hatched 100 days ago', function (v, now) { well(v, now); v.hatched = v.egg = at(2027, 1, 30); v.paid = {}; });
    t.launch('pet');
    there(t, 'grown')
      .until(function () { return /^\d+ new leaves: /.test(said()) || said(); }, 'the hundredth day brings leaves', 8000);
    state(t, function (v) { return v.paid['2027-05-10'].feast === 20 || JSON.stringify(v.paid['2027-05-10']); }, 'kept: 20 for the feast day');
    later(t);
    there(t, 'grown', 'glad')
      .until(function () { return said() === 'A hundred days together! Pip is proud.' || said(); }, '\u201cA hundred days together! Pip is proud.\u201d', 8000);
    shape(t, 'hatched 300 days ago', function (v, now) { well(v, now); v.hatched = v.egg = at(2026, 7, 14); v.aged = ''; });
    back(t);
    there(t, 'wise', 'glad')
      .until(function () { return said() === '300 days together! Pip is proud.' || said(); }, 'the 300th: \u201c300 days together! Pip is proud.\u201d', 8000);
    shape(t, 'hatched 101 days ago', function (v, now) { well(v, now); v.hatched = v.egg = at(2027, 1, 29); v.aged = ''; });
    back(t);
    there(t, 'grown', 'calm')
      .ok(function () { return !/days together/.test(said()) || said(); }, 'the 101st: a day like others');
    // New Year's Day
    t.home();
    toDay(t, 2028, 1, 1);
    shape(t, 'hatched before Christmas', function (v, now) { well(v, now); v.hatched = v.egg = at(2027, 12, 20); v.paid = {}; v.aged = ''; });
    t.launch('pet');
    there(t, 'young')
      .until(function () { return /^\d+ new leaves: /.test(said()) || said(); }, 'New Year\u2019s Day brings leaves', 8000);
    later(t);
    there(t, 'young', 'glad')
      .until(function () { return said() === 'A happy new year from Pip!' || said(); }, '\u201cA happy new year from Pip!\u201d', 8000);
    t.api('GET', '/api/pet/collection', null, function (d) { var r = d.groups[1].rows[6]; return r.have === 2 && r.found.join() === 'A hundredth day,New Year\u2019s Day' || JSON.stringify(r); }, 'its book: a hundredth day and New Year\u2019s Day');
    // put aside again (as every other test has them), no day is one
    clock(t, { feasts: false });
    back(t);
    there(t, 'young', 'calm')
      .ok(function () { return !/new year/i.test(said()) || said(); }, 'put aside: a day like others');
    errs.check();
    tidy(t);
  });
})();

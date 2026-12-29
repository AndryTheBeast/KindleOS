/*
 * How fast an everyday thing is, the shell's half (the kernel's is kernel/pace.go, asked with
 * `kosbridge lab pace`). Fetched by lab.js when the computer asks for it, never at the start.
 *
 * For each thing there is a way to where it begins; then the place to touch is answered, in the
 * page's pixels, and kosd puts a real finger there and watches the screen's own memory. Nothing
 * here writes anything of the owner's: what a book's page turn leaves (its place, the reading
 * pace) is put back at the end, and the book is one that kosd makes for it and takes away.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, D = KOS.drive, S = KOS.shell, findEl = D.find; // (a bare name: the ES5 check reads .find() as an Array’s)
  var kept = null; // what stood in the stores before: the places in books, the reading pace, the apps opened last
  var BOOK = 'kindleos/cache/pace-book.txt';

  // the apps opened from Home: those a day is made of
  var APPS = ['today', 'notes', 'todo', 'calendar', 'library', 'weather', 'clock', 'calculator', 'settings', 'pet'];

  function wide() { return window.innerWidth; }
  // the middle of a thing on the screen
  function at(el, done) {
    if (!el) return done('nothing to touch there');
    var r = el.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    if (r.width < 2 || y < 0 || y > window.innerHeight || x < 0 || x > wide()) return done('what to touch is not on the screen');
    done(null, { x: x, y: y, w: wide() });
  }
  function home(then) { S.home(true); setTimeout(then, 700); }
  function open(id, params, then) { S.launch(id, params || null, { sure: true }); setTimeout(then, 1500); }
  // waits for something to be there (the Kindle takes its time)
  function until(get, then, done, ms) {
    var end = Date.now() + (ms || 15000);
    (function look() {
      var v = get();
      if (v) return then(v);
      if (Date.now() > end) return done('it did not come');
      setTimeout(look, 150);
    })();
  }
  // the keyboard's own key for a letter, once it is up
  function letter(ch) {
    var l = document.querySelectorAll('#kbd .kb-k');
    for (var i = 0; i < l.length; i++) if (l[i].kbKey && l[i].kbKey.t === 'char' && String(l[i].kbKey.v).toLowerCase() === ch && D.visible(l[i])) return l[i];
    return null;
  }
  function typed(ready, done) {
    if (!KOS.keyboard || !KOS.keyboard.enabled()) return done(null, { none: 'KindleOS’s keyboard is switched off' });
    home(function () {
      ready();
      until(function () { return letter('n'); }, function (k) { setTimeout(function () { at(k, done); }, 900); }, done);
    });
  }
  function bar(label) { return document.querySelector('#silk [aria-label="' + label + '"]'); }

  // an app's tile, on whichever page of Home it is
  function tile(id, done) {
    var a = KOS.apps.get(id);
    if (!a || a.hidden) return done(null, { none: 'this Kindle has no ' + id });
    home(function () {
      var turns = 0;
      (function look() {
        var box = document.querySelector('.home-apps'), l = box ? box.querySelectorAll('.app') : [], el = null, i;
        for (i = 0; i < l.length; i++) if (D.norm(l[i].textContent) === D.norm(a.name)) el = l[i];
        if (!el) return done(null, { none: a.name + ' is not among Home’s icons' });
        var r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
        if (r.top >= b.top - 2 && r.bottom <= b.bottom + 2) return at(el.querySelector('.a-ic') || el, done);
        if (++turns > 12 || !S.pager()) return done('Home does not come to ' + a.name);
        S.pager().go(1);
        setTimeout(look, 400);
      })();
    });
  }

  var things = {
    'home': function (done) { open('settings', null, function () { at(bar('Home'), done); }); },
    'back': function (done) { open('settings', { section: 'display' }, function () {
      // (a section opened by itself goes back to Home: from the list, as a person comes to it)
      open('settings', null, function () {
        var row = findEl('Display & refresh');
        if (!row) return done('no row to open');
        D.click(row);
        setTimeout(function () { at(D.layer().querySelector('.bar-tab'), done); }, 1500);
      });
    }); },
    'section': function (done) { open('settings', null, function () { at(findEl('Display & refresh'), done); }); },
    'quick': function (done) { home(function () { at(bar('Quick settings'), done); }); },
    'quick-close': function (done) { home(function () { S.quickSettings(); setTimeout(function () { done(null, { x: wide() / 2, y: 40, w: wide() }); }, 1200); }); },
    'find': function (done) { home(function () { at(bar('Find'), done); }); },
    // a letter where nothing else happens, and one in Find, where the results come with it
    'letter': function (done) { typed(function () { ui.prompt('How fast is a letter?', { placeholder: 'Any' }, function () {}); }, done); },
    'find-letter': function (done) { typed(function () { S.openFind(); }, done); },
    'key': function (done) { open('calculator', null, function () { at(findEl('7'), done); }); },
    'scroll': function (done) { open('settings', null, function () {
      var w = wide(), h = window.innerHeight;
      done(null, { x: w / 2, y: h * 0.72, to: [w / 2, h * 0.32], w: w });
    }); },
    'page': function (done) {
      // a tap on the right turns the page; following the finger, a swipe goes on
      function go() { done(null, { x: wide() * 0.85, y: window.innerHeight * 0.55, w: wide() }); }
      if (KOS.shell.current === 'pace') return setTimeout(go, 300); // (open already: the next page)
      // the reader itself, in an app of its own that nobody sees on Home: the Library
      // doesn't take the book for the one to go on with
      KOS.apps.register({ id: 'pace', name: 'Pace', icon: 'book', hidden: true, open: function (ctx) {
        KOS.reader.open(ctx, BOOK, 'The lamp', { opened: function () { setTimeout(go, 2500); }, failed: function () { done('the book did not open'); } });
      } });
      S.launch('pace', null, { sure: true });
    }
  };
  U.each(APPS, function (id) { things['open-' + id] = function (done) { tile(id, done); }; });

  KOS.pace = {
    names: function () { var l = []; for (var k in things) if (things.hasOwnProperty(k)) l.push(k); return l; },
    ready: function (id, done) {
      if (!things[id]) return done('no such thing to measure: ' + id);
      var lib = KOS.kv('library');
      if (!kept) kept = { places: lib.peek('places', {}) || {}, pace: lib.peek('pace', null), recent: KOS.kv('system').peek('recent', []), last: KOS.kv('system').peek('lastApp', '') };
      ui.closeSheets();
      if (KOS.keyboard) KOS.keyboard.hide();
      things[id](done);
    },
    // Home again, and what the page turns left is taken back
    done: function (done) {
      ui.closeSheets();
      if (KOS.keyboard) KOS.keyboard.hide();
      S.home(true);
      if (!kept) return done(null, {});
      setTimeout(function () { // (the reader keeps its place as it closes)
        var lib = KOS.kv('library'), sys = KOS.kv('system'), all = lib.peek('places', {}) || {}, was = kept;
        kept = null;
        KOS.apps.forget('pace');
        sys.put('recent', was.recent);
        sys.put('lastApp', was.last);
        if (!all[BOOK]) return done(null, {});
        delete all[BOOK];
        lib.put('places', all, function () {
          if (was.pace === null) lib.del('pace', function () { done(null, {}); }); else lib.put('pace', was.pace, function () { done(null, {}); });
        });
      }, 800);
    }
  };
})(KOS);

/* Home: the launcher (shell.js renderHome): the clock in the title tab, the
 * date and the greeting, the category picker with every category, the app
 * tiles (each opens its app), the list layout, the columns, the custom app
 * order, the empty category, the page-by-page pager, a Kindle swipe (the
 * finger's moves, not the wheel step the Kindle adds) and the widgets switch.
 *
 * Also defines ST.sa, small helpers the shell suites (20–24) share.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var T = function (name, fn, o) { ST.test('Home', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };

  // ------------------------------------------------------------ shared helpers

  var A = ST.sa = {};
  // a setting, saved on the kernel before the next step
  A.set = function (t, path, value) {
    return t.step('set ' + path + ' = ' + JSON.stringify(value), function (done) {
      KOS.settings.set(path, value, function (err) { done(err ? 'set ' + path + ': ' + err.message : null); });
    });
  };
  // a kv value, the way the apps save it (cache and kernel)
  A.put = function (t, app, key, value) {
    return t.step('put ' + app + '/' + key, function (done) {
      KOS.kv(app).put(key, typeof value === 'function' ? value() : value, function (err) { done(err ? 'put ' + app + '/' + key + ': ' + err.message : null); });
    });
  };
  A.del = function (t, app, key) {
    return t.step('delete ' + app + '/' + key, function (done) {
      KOS.kv(app).del(key, function () { done(); });
    });
  };
  // taps an element found when the step runs (fn returns it)
  A.tapEl = function (t, label, fn) {
    return t.step('tap ' + label, function (done) {
      var end = Date.now() + 6000;
      (function poll() {
        var el = null;
        try { el = fn(); } catch (e) { el = null; }
        if (el && A.look(el) && !el.disabled) {
          el.click();
          return setTimeout(function () { done(); }, 200);
        }
        if (Date.now() > end) return done('tap ' + label + ': ' + (el && el.disabled ? 'it is disabled' : 'not on screen (screen: ' + ST.textIn().slice(0, 140) + ')'));
        setTimeout(poll, 120);
      })();
    });
  };
  // the runner's finder (a person's view of the screen)
  A.look = function (target) { return ST['find'](target); };
  // the bar's status area (outside the page, so found anywhere)
  A.stat = { text: '$#silk .sk-stat', anywhere: true };
  // waits until fn() returns true; anything else it returns is what was
  // there instead, reported when it never gets there
  A.is = function (t, what, fn, ms) {
    return t.step(what, function (done) {
      var end = Date.now() + (ms || 6000), last = '';
      (function poll() {
        var r;
        try { r = fn(); } catch (e) { r = 'error: ' + e.message; }
        if (r === true) return done();
        last = typeof r === 'string' ? r : JSON.stringify(r);
        if (Date.now() > end) return done(what + ' (got: ' + String(last).slice(0, 240) + ')');
        setTimeout(poll, 150);
      })();
    });
  };
  // a list check for A.is: true, or the list it got
  A.eq = function (get, want) {
    return function () { var g = get(), w = typeof want === 'function' ? want() : want; return A.same(g, w) ? true : g; };
  };
  // the Kids profile's PIN in these tests; a failed test may leave the
  // profile on, which would spoil the next ones: leave it first
  A.KIDS_PIN = '2468';
  // Every test of these suites starts from the shell as it comes: a failed
  // test (that stopped before putting things back) can't spoil the next.
  var FRESH = { theme: 'paper', oneHand: 'off', textScale: 1, bigTargets: false, scrollMode: 'finger', clock24h: true,
    homeCategory: 'all', homeCats: [], homeLayout: 'grid', homeColumns: 4, homeApps: [], homeWidgets: true,
    homeWidgetIds: ['weather', 'agenda', 'tasks'], dock: ['notes', 'todo', 'calendar', 'store'], owner: 'Ada', sticky: false,
    standby: { after: 2, on: false, show: 'clock' },
    gestures: true,
    nightLight: { bedtime: '23:00', from: '21:00', ink: false, level: 6, mode: 'off', to: '07:00', warmth: 18, windDown: false, windLevel: 2 },
    keyboard: { autoCaps: true, fast: true, layout: 'qwerty', on: true, size: 'normal', suggest: true },
    notify: { backups: true, claude: true, events: true, lead: 15, lock: true, quiet: false, quietFrom: '22:00', quietTo: '07:00', tasks: true, timers: true, wake: true } }; // keys in the kernel's (sorted) order
  A.adult = function (t) {
    return t.step('not in the Kids profile', function (done) {
      // with whichever of the tests' PINs is set, and not without a word when none does: the suite
      // of the Kids profile ends with its second one, and 17 tests after the drawings' fell for it
      // (on the Kindle, 30 Dec 2026)
      if (!KOS.kids.on()) return done();
      ST.leaveKids(function (why) { setTimeout(function () { done(why || null); }, 300); });
    }).step('the shell as it comes', function (done) {
      var patch = {}, n = 0;
      for (var k in FRESH) {
        if (FRESH.hasOwnProperty(k) && !A.same(KOS.settings.get(k), FRESH[k])) { patch[k] = FRESH[k]; n++; }
      }
      if (!n) return done();
      KOS.settings.set(patch, function (err) { KOS.shell.home(); setTimeout(function () { done(err ? 'reset: ' + err.message : null); }, 300); });
    });
  };
  A.home = function () { return document.querySelector('#view .page.home'); };
  A.homeTiles = function () {
    var out = [], els = document.querySelectorAll('#view .page.home .home-apps .apps .app .a-name');
    for (var i = 0; i < els.length; i++) out.push(els[i].textContent);
    return out;
  };
  A.homeRows = function () {
    var out = [], els = document.querySelectorAll('#view .page.home .home-apps .list .row .r-title');
    for (var i = 0; i < els.length; i++) out.push(els[i].textContent);
    return out;
  };
  A.menuItems = function () {
    var out = [], els = ST.layer().querySelectorAll('.menu-item');
    for (var i = 0; i < els.length; i++) out.push(ST.norm(els[i].textContent));
    return out;
  };
  A.ymd = function (days) {
    var d = KOS.time.now();
    return U.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + (days || 0)));
  };
  A.same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  A.names = function (apps) { return apps.map(function (a) { return a.name; }); };
  // Home as it comes: every app in a 4-column grid, widgets on
  A.defaults = function (t) {
    A.set(t, 'homeCats', []);
    A.set(t, 'homeCategory', 'all');
    A.set(t, 'homeLayout', 'grid');
    A.set(t, 'homeColumns', 4);
    A.set(t, 'homeApps', []);
    A.set(t, 'homeWidgets', true);
    A.set(t, 'scrollMode', 'finger');
    return t;
  };

  // ------------------------------------------------------------ tests

  T('Home shows the time in the tab, the date and a greeting with your name', function (t) {
    A.defaults(t);
    t.home()
      .ok(function () { return !!A.home(); }, 'Home is on screen')
      .ok(function () { return KOS.shell.current === null; }, 'no app is current on Home')
      .ok(function () { return !/no-silk/.test(document.body.className); }, 'the bottom bar shows on Home')
      .ok(function () { return !A.home().querySelector('.bar-back'); }, 'Home has nothing to go back to')
      .ok(function () { return A.home().querySelector('.bar-tab .bar-t').textContent === KOS.time.clock(); }, 'the tab shows the clock')
      .ok(function () { return ST.norm(A.home().querySelector('.hh-date').textContent) === ST.dateLong(); }, 'the date line shows today')
      .ok(function () { return ST.greets(A.home().querySelector('.hh-greet').textContent, 'Ada'); }, 'the greeting has the owner’s name');
    // the 24-hour setting changes the clock in the tab
    A.set(t, 'clock24h', false).home()
      .ok(function () { return /(AM|PM)$/.test(A.home().querySelector('.bar-tab .bar-t').textContent); }, 'the 12-hour clock shows AM/PM');
    A.set(t, 'clock24h', true).home()
      .ok(function () { return /^\d\d:\d\d$/.test(A.home().querySelector('.bar-tab .bar-t').textContent); }, 'the 24-hour clock is back');
    // without a name, just the greeting
    A.set(t, 'owner', '').home()
      .ok(function () { return A.home().querySelector('.hh-greet').textContent === KOS.time.greeting(); }, 'no name: only the greeting');
    // a name too long for the line is left out at once, not only when the
    // minute turns (it said "Good morning, AndryTheB…" on the Kindle)
    function whole(sel) { return function () { var g = document.querySelector(sel), l = g && g.parentNode; return !!g && l.clientWidth > 0 && l.scrollWidth <= l.clientWidth + 1 && !/,/.test(g.textContent) || (g ? g.textContent : 'no greeting'); }; }
    A.set(t, 'owner', 'Augusta Ada King, Countess of Lovelace').home()
      .ok(whole('.home .hh-greet'), 'a long name is never cut on Home')
      .launch('today').ok(whole('.td-greet'), 'nor on Today');
    A.set(t, 'owner', 'Ada').home()
      .ok(function () { return /, Ada$/.test(A.home().querySelector('.hh-greet').textContent); }, 'the name is back');
  });

  T('Every app has a tile on Home and each tile opens its app', function (t) {
    A.defaults(t);
    t.home();
    var apps = KOS.apps.list();
    t.ok(function () { return A.same(A.homeTiles(), A.names(KOS.apps.list())); }, 'Home shows a tile for every app, in order')
      .ok(function () { return A.homeTiles().indexOf('Welcome') < 0; }, 'the hidden setup app has no tile');
    U.each(apps, function (a) {
      t.tap({ text: a.name, 'in': '#view .page.home .home-apps' }, 'tap the ' + a.name + ' tile')
        .until(function () { return KOS.shell.current === a.id; }, a.name + ' opens')
        .ok(function () { return !A.home(); }, a.name + ' replaced Home')
        .home();
    });
    // opening an app is remembered (lastApp and recent)
    t.kv('system', 'lastApp', function (v) { return v === apps[apps.length - 1].id || 'lastApp is ' + v; })
      .kv('system', 'recent', function (v) { return v && v[0] === apps[apps.length - 1].id && v.length <= 8 || 'recent is ' + JSON.stringify(v); });
  }, { timeout: 240000 });

  // (the owner, 28 Dec 2026: “I think the icon is smaller than the rest or has less area”. It was: a
  // laptop 19 units wide and 13.5 high, with a screen of 14 by 10, among icons of 17 by 17. An icon
  // is drawn on a square of 24; what is drawn is asked of the picture itself.)
  T('No app’s icon is small: each of KindleOS’s own is drawn at least 15 of its square’s 24 one way and 12 the other, and Local AI’s at least 17 both ways, as the Clock’s', function (t) {
    A.defaults(t);
    t.home().ok(function () {
      var a = document.querySelectorAll('#view .page.home .home-apps .app'), small = [], is = {}, own = {}, seen = 0, i;
      U.each(KOS.apps.list(), function (x) { if (String(x.id).indexOf('.') < 0) own[x.name] = true; }); // (an installed app brings its own picture)
      for (i = 0; i < a.length; i++) {
        var svg = a[i].querySelector('.a-ic svg'), n = a[i].querySelector('.a-name'), name = n ? n.textContent : '', b;
        if (!svg || !own[name]) continue;
        // Each part of the drawing is asked, and the answers are put together here: the Kindle's browser
        // leaves a straight line out of a whole drawing's box (a box of no height “isn't there”), and said
        // of Highlights, whose third part is the line under the pen, “14 by 14” for 16 by 17 (28 Dec 2026).
        try {
          var parts = svg.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon'), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          for (var p = 0; p < parts.length; p++) {
            var pb = parts[p].getBBox();
            x0 = Math.min(x0, pb.x); y0 = Math.min(y0, pb.y); x1 = Math.max(x1, pb.x + pb.width); y1 = Math.max(y1, pb.y + pb.height);
          }
          if (!parts.length) throw new Error('no parts');
          b = { width: x1 - x0, height: y1 - y0 };
        } catch (e) { return 'the icon of ' + name + ' can’t be asked for its drawing'; }
        is[name] = b;
        seen++;
        if (Math.max(b.width, b.height) < 15 || Math.min(b.width, b.height) < 12) small.push(name + ' ' + Math.round(b.width * 10) / 10 + ' by ' + Math.round(b.height * 10) / 10);
      }
      if (seen < 20) return 'only ' + seen + ' tiles of its own on Home';
      if (small.length) return 'small: ' + small.join(', ');
      var l = is['Local AI'];
      if (!l) return 'no tile of Local AI';
      return l.width >= 17 && l.height >= 17 || 'Local AI is drawn ' + l.width + ' by ' + l.height;
    }, 'every drawing fills its square');
  });

  T('Category picker: every category lists its apps and is remembered', function (t) {
    A.defaults(t);
    t.home();
    var cats = [{ id: 'all', name: 'All' }].concat(KOS.categories);
    function used() {
      var u = {};
      U.each(KOS.apps.list(), function (a) { u[a.category || 'apps'] = 1; });
      var out = [];
      U.each(cats, function (c) { if (c.id === 'all' || u[c.id]) out.push(c); });
      return out;
    }
    var list = used();
    t.ok(function () { return list.length > 2; }, 'there are categories to pick');
    U.each(list.concat([cats[0]]), function (c) {
      A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
        .see('Category')
        .ok(function () { return A.same(A.menuItems(), A.names(used()).concat(['Edit categories'])); }, 'the picker offers All and every category that has apps, and to edit them')
        .ok(function () {
          var on = ST.layer().querySelectorAll('.menu-item');
          for (var i = 0; i < on.length; i++) if (on[i].querySelector('svg') && ['Edit categories', ST.norm(A.home().querySelector('.popup-trigger').textContent)].indexOf(ST.norm(on[i].textContent)) < 0) return false;
          return true;
        }, 'only the current category is ticked')
        .tap({ text: c.name, 'in': '#overlay' }, 'pick ' + c.name)
        .noOverlay()
        .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === c.name; }, 'the picker says ' + c.name)
        .ok(function () {
          return A.same(A.homeTiles(), A.names(KOS.apps.list(function (a) { return c.id === 'all' || (a.category || 'apps') === c.id; })));
        }, c.name + ' shows exactly its apps')
        .setting('homeCategory', function (v) { return v === c.id; })
        // leaving and coming back keeps it
        .launch('calculator').home()
        .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === c.name; }, c.name + ' is still picked after leaving Home');
    });
    t.ok(function () {
      var cs = {};
      U.each(KOS.apps.list(), function (a) { cs[a.category || 'apps'] = 1; });
      return cs.apps ? true : A.menuItems().indexOf('Installed') < 0;
    }, 'a category without apps isn’t offered');
  }, { timeout: 180000 });

  T('A remembered category with no apps says so', function (t) {
    A.defaults(t);
    // e.g. the last game was uninstalled while Games was picked
    var empty = null;
    U.each(KOS.categories, function (c) {
      if (!empty && !KOS.apps.list(function (a) { return (a.category || 'apps') === c.id; }).length) empty = c;
    });
    if (!empty) return t.skip('every category has apps on this Kindle');
    A.set(t, 'homeCategory', empty.id).home()
      .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === empty.name; }, 'the picker says ' + empty.name)
      .ok(function () { return A.homeTiles().length === 0; }, 'no tiles')
      .see('Nothing here')
      .see('No apps in this category yet. Find more in the Store.');
    // the picker still works from there (and doesn't offer the empty one)
    A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
      .see('Category')
      .ok(function () { return A.menuItems().indexOf(empty.name) < 0 && A.menuItems()[0] === 'All'; }, 'the empty category isn’t offered')
      .tap({ text: 'All', 'in': '#overlay' })
      .noOverlay()
      .setting('homeCategory', function (v) { return v === 'all'; })
      .ok(function () { return A.homeTiles().length === KOS.apps.list().length; }, 'All shows every app again');
  });

  T('List layout and columns: every app as a row that opens it', function (t) {
    A.defaults(t);
    A.set(t, 'homeLayout', 'list').home()
      .ok(function () { return A.same(A.homeRows(), A.names(KOS.apps.list())); }, 'a row for every app')
      .ok(function () { return A.homeTiles().length === 0; }, 'no tiles in the list layout')
      .ok(function () {
        var r = document.querySelector('#view .page.home .home-apps .list .row .r-sub');
        return r && ST.norm(r.textContent) === KOS.apps.list()[0].description;
      }, 'each row shows the app’s description')
      .tap({ text: 'Calculator', 'in': '#view .page.home .home-apps' }, 'tap the Calculator row')
      .until(function () { return KOS.shell.current === 'calculator'; }, 'Calculator opens')
      .home();
    A.set(t, 'homeLayout', 'grid');
    U.each([3, 5, 6, 4], function (n) {
      A.set(t, 'homeColumns', n).home()
        .ok(function () {
          var tile = document.querySelector('#view .page.home .apps .app');
          return tile && Math.abs(parseFloat(tile.style.width) - 100 / n) < 0.01;
        }, n + ' columns: each tile is 1/' + n + ' wide')
        .ok(function () {
          var tiles = document.querySelectorAll('#view .page.home .apps .app');
          if (tiles.length <= n) return true;
          return tiles[0].offsetTop === tiles[n - 1].offsetTop && tiles[n].offsetTop > tiles[0].offsetTop;
        }, n + ' tiles fit on a row');
    });
  });

  T('Arranged app order: All and every category follow it', function (t) {
    A.defaults(t);
    // unknown, hidden and repeated ids are left out; apps that aren't in the
    // arranged list (installed since) follow in the usual order
    A.set(t, 'homeApps', ['todo', 'nope', 'welcome', 'notes', 'calculator', 'notes']).home()
      .ok(function () {
        var want = ['To-Do', 'Notes', 'Calculator'];
        U.each(KOS.apps.list(), function (a) { if (['todo', 'notes', 'calculator'].indexOf(a.id) < 0) want.push(a.name); });
        return A.same(A.homeTiles(), want);
      }, 'All shows the arranged apps first, each once, then every other app')
      .tap({ text: 'To-Do', 'in': '#view .page.home .home-apps' })
      .until(function () { return KOS.shell.current === 'todo'; }, 'the To-Do tile opens To-Do')
      .home();
    A.set(t, 'homeCategory', 'essentials').home()
      .ok(function () { return A.same(A.homeTiles().slice(0, 2), ['To-Do', 'Notes']) && A.same(A.homeTiles().slice(0).sort(), A.names(KOS.apps.list(function (a) { return a.category === 'essentials'; })).sort()) || A.homeTiles().join(', '); }, 'Essentials has its apps in the arranged order too');
    A.set(t, 'homeCategory', 'all');
    A.set(t, 'homeApps', []).home()
      .ok(function () { return A.same(A.homeTiles(), A.names(KOS.apps.list())); }, 'the default order is back');
  });

  // ------------------------------------------------------------ your own categories (KOS.cats)

  function rowOf(title) {
    var l = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < l.length; i++) { var t = l[i].querySelector('.r-title'); if (t && ST.norm(t.textContent) === title) return l[i]; }
    return null;
  }
  function rowNames() { var out = [], l = ST.layer().querySelectorAll('.row .r-title'); for (var i = 0; i < l.length; i++) out.push(ST.norm(l[i].textContent)); return out; }
  function subOf(title) { var r = rowOf(title); return r ? ST.norm(r.querySelector('.r-sub').textContent) : 'no row ' + title; }
  function swOf(title) { var r = rowOf(title); return r && r.querySelector('.switch'); }
  function barT() { var b = ST.layer().querySelector('.bar-t'); return b ? ST.norm(b.textContent) : ''; }
  function catNames() { return KOS.cats.list().map(function (c) { return c.name; }); }
  function inCat(name) { return A.names(KOS.cats.apps(KOS.cats.list().filter(function (c) { return c.name === name; })[0].id)); }
  function editCats(t) {
    A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
      .tap('Edit categories')
      .until(function () { return barT() === 'Categories'; }, 'the Categories page opens');
    return t;
  }
  ST.alike('settings', /^(Essentials|Productivity|AI|Reading|Tools|Games|Installed|System|Evenings|Mornings|Work.*|Shelf.*)$/, 'a category');
  ST.alike('home', /^(Essentials|Productivity|AI|Reading|Tools|Games|Installed|System|Evenings|Mornings|Work.*|Shelf.*)$/, 'a category');

  T('Your own categories: a new one, its apps by switches, on Home, its name, its place, and gone again', function (t) {
    A.defaults(t);
    t.home();
    editCats(t)
      .ok(function () { return A.same(rowNames(), A.names(KOS.categories)); }, 'the built-in ones, in order')
      .ok(function () { return !ST['find']('Back to the built-in ones'); }, 'nothing to undo yet')
      .tap('New category')
      .type('Name', 'Evenings', { keep: true })
      .tap('Add').noOverlay()
      .until(function () { return barT() === 'Evenings'; }, 'its page opens, to pick its apps')
      .ok(function () { return rowNames().length === KOS.apps.list().length; }, 'every app is offered')
      .ok(function () { return subOf('Notes') === 'In Essentials' || subOf('Notes'); }, 'each says where it is now');
    U.each(['Notes', 'Library', 'Settings'], function (n) {
      A.tapEl(t, n + ' in', function () { return swOf(n); })
        .until(function () { return subOf(n) === 'Here' || subOf(n); }, n + ' is here');
    });
    A.tapEl(t, 'Settings out again', function () { return swOf('Settings'); })
      .until(function () { return subOf('Settings') === 'In System' || subOf('Settings'); }, 'Settings is back in System')
      .setting('homeCats', function (v) { return v && v[v.length - 1].name === 'Evenings' && A.same(v[v.length - 1].apps, ['notes', 'library']) || JSON.stringify(v); })
      .back()
      .until(function () { return subOf('Evenings') === '2 apps: Notes, Library' || subOf('Evenings'); }, 'the list says what is in it')
      .ok(function () { return subOf('Essentials').indexOf('Notes') < 0; }, 'Essentials has Notes no more');
    // up, past the others; the first has nowhere to go
    A.tapEl(t, 'Evenings up', function () { return rowOf('Evenings').querySelector('[aria-label="Move up"]'); })
      .until(function () { return rowNames()[7] === 'Evenings' || rowNames().join(', '); }, 'one place up');
    A.tapEl(t, 'Evenings down', function () { return rowOf('Evenings').querySelector('[aria-label="Move down"]'); })
      .until(function () { return rowNames()[8] === 'Evenings' || rowNames().join(', '); }, 'and down again');
    A.tapEl(t, 'the last one down', function () { return rowOf('Evenings').querySelector('[aria-label="Move down"]'); })
      .ok(function () { return rowNames()[8] === 'Evenings'; }, 'nothing below the last');
    A.tapEl(t, 'the first one up', function () { return rowOf('Essentials').querySelector('[aria-label="Move up"]'); })
      .ok(function () { return rowNames()[0] === 'Essentials'; }, 'nothing above the first')
      .home();
    // on Home
    A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
      .tap({ text: 'Evenings', 'in': '#overlay' })
      .until(function () { return A.same(A.homeTiles(), ['Notes', 'Library']) || A.homeTiles().join(', '); }, 'Home shows its two apps')
      .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === 'Evenings'; }, 'the picker says Evenings');
    // another name
    editCats(t).tap('Evenings').tap('Rename').type('Name', 'Mornings', { keep: true }).tap('Save').noOverlay()
      .until(function () { return barT() === 'Mornings'; }, 'the page has the new name')
      .home()
      .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === 'Mornings' && A.homeTiles().length === 2; }, 'Home too');
    // gone: its apps are where they came from, and Home shows All
    editCats(t).tap('Mornings').tap('Delete').see('No app is removed.').tap('Cancel').noOverlay()
      .ok(function () { return barT() === 'Mornings'; }, 'Cancel keeps it')
      .tap('Delete').tap({ text: 'Delete', 'in': '#overlay' }).noOverlay()
      .until(function () { return A.same(rowNames(), A.names(KOS.categories)); }, 'only the built-in ones')
      .setting('homeCats', function (v) { return v && v.length === 0 || JSON.stringify(v); })
      .setting('homeCategory', function (v) { return v === 'all'; })
      .home()
      .ok(function () { return ST.norm(A.home().querySelector('.popup-trigger').textContent) === 'All' && A.homeTiles().length === KOS.apps.list().length; }, 'Home shows All, with every app')
      .ok(function () { return KOS.cats.of(KOS.apps.get('notes')) === 'essentials' && KOS.cats.of(KOS.apps.get('library')) === 'reading'; }, 'each back in its own');
  });

  T('Hold an app on Home: its category, a new one from there, the bottom bar', function (t) {
    A.defaults(t);
    A.set(t, 'dock', ['notes', 'todo', 'calendar']).home()
      .hold({ text: 'Weather', 'in': '#view .page.home .home-apps' })
      .see('Category').see('Essentials')
      .tap(/^Category/).see('Category for Weather')
      .tap({ text: 'New category', 'in': '#overlay' })
      .type('Name', 'Mornings', { keep: true }).tap('Add').noOverlay()
      .toast('Weather is in Mornings now')
      .ok(function () { return A.same(inCat('Mornings'), ['Weather']) || 'in it: ' + inCat('Mornings').join(', '); }, 'it is');
    t.hold({ text: 'Weather', 'in': '#view .page.home .home-apps' })
      .see('Mornings').tap(/^Category/).tap({ text: 'Tools', 'in': '#overlay' }).noOverlay()
      .toast('Weather is in Tools now')
      .ok(function () { return inCat('Tools').indexOf('Weather') > -1 && inCat('Mornings').length === 0; }, 'moved to a built-in one');
    // in none: only All has it, and it can come back
    A.set(t, 'homeCategory', 'tools').home()
      .hold({ text: 'Weather', 'in': '#view .page.home .home-apps' })
      .tap(/^Category/).tap({ text: 'None: only in All', 'in': '#overlay' }).noOverlay()
      .toast('Weather is only in All now')
      .ok(function () { return A.homeTiles().indexOf('Weather') < 0; }, 'it left Tools at once');
    A.set(t, 'homeCategory', 'all').home()
      .ok(function () { return A.homeTiles().indexOf('Weather') > -1; }, 'All has it')
      .hold({ text: 'Weather', 'in': '#view .page.home .home-apps' })
      .see('None: only in All').tap(/^Category/).tap({ text: 'Essentials', 'in': '#overlay' }).noOverlay()
      .ok(function () { return KOS.cats.of(KOS.apps.get('weather')) === 'essentials'; }, 'back where it belongs');
    // the bottom bar: on, full, off
    t.hold({ text: 'Weather', 'in': '#view .page.home .home-apps' }).tap('Put on the bottom bar').noOverlay()
      .setting('dock', function (v) { return A.same(v, ['notes', 'todo', 'calendar', 'weather']) || JSON.stringify(v); })
      .until(function () { return !!document.querySelector('#silk [aria-label="Weather"]'); }, 'the bar has it')
      .hold({ text: 'Clock', 'in': '#view .page.home .home-apps' }).tap('Put on the bottom bar').toast('The bottom bar holds 4 favourite apps')
      .hold({ text: 'Weather', 'in': '#view .page.home .home-apps' }).tap('Take off the bottom bar').noOverlay()
      .until(function () { return !document.querySelector('#silk [aria-label="Weather"]'); }, 'and gone from it');
    // the list layout holds the same
    A.set(t, 'homeLayout', 'list').home()
      .hold({ text: /^Clock/, 'in': '#view .page.home .home-apps' }).see('Put on the bottom bar')
      .tap(/^Category/).see('Category for Clock');
    t['do']('close', function () { KOS.ui.closeSheets(); });
    A.set(t, 'dock', ['notes', 'todo', 'calendar', 'store']);
    A.set(t, 'homeLayout', 'grid').home();
  });

  T('Categories, the odd cases: no name, one twice, “All”, thirty letters, marks, forty of them, an empty built-in one, a broken settings file', function (t) {
    A.defaults(t);
    t.home();
    editCats(t);
    U.each([['', 'A category needs a name'], ['   ', 'A category needs a name'], [' all ', '“All” is the one with every app'], ['tools', 'There is a category called Tools already']], function (x) {
      t.tap('New category').type('Name', x[0], { keep: true }).tap('Add').see(x[1])
        .ok(function () { return KOS.cats.list().length === 8 && ST.layer().querySelector('input').value === x[0]; }, 'nothing was made of “' + x[0] + '”, and it is still there to be put right')
        .tap('Cancel').noOverlay();
    });
    var MARKS = 'Work <b>&amp; "home"</b> \\ ../é', LONG = 'Shelfshelfshelfshelfshelfshelf';
    t.tap('New category').type('Name', MARKS, { keep: true }).tap('Add').noOverlay()
      .until(function () { return barT() === MARKS || barT(); }, 'marks are only letters')
      .tap('Rename').type('Name', 'TOOLS', { keep: true }).tap('Save').see('There is a category called Tools already').tap('Cancel').noOverlay()
      .ok(function () { return barT() === MARKS; }, 'it keeps its name');
    A.tapEl(t, 'Clock in', function () { return swOf('Clock'); }).back()
      .tap('New category')
      .ok(function () { return ST.layer().querySelector('input').maxLength === 30; }, 'the field takes thirty letters')
      .type('Name', LONG, { keep: true }).tap('Add').noOverlay();
    A.tapEl(t, 'Notes in', function () { return swOf('Notes'); });
    A.set(t, 'textScale', 1.4);
    t['do']('show the long one', function () { KOS.settings.set('homeCategory', KOS.cats.list()[9].id); KOS.shell.home(); })
      .ok(function () {
        var tab = A.home().querySelector('.bar-tab').getBoundingClientRect(), n = A.home().querySelector('.pt-name').getBoundingClientRect(), tri = A.home().querySelector('.tri').getBoundingClientRect();
        return n.left >= tab.right && tri.right <= window.innerWidth && n.width > 40 || [tab.right, n.left, n.width, tri.right].join(' ');
      }, 'at 140% a long name ends before the clock and leaves its triangle');
    A.set(t, 'textScale', 1);
    // every app out of a built-in one: the picker doesn't offer it, All has them all
    t['do']('AI empty', function () {
      var n = 0; // every app that is in it (three now, with Local AI), into two other places
      U.each(KOS.apps.list(), function (a) { if (a.category === 'ai' && !a.hidden) KOS.cats.put(a, n++ % 2 ? 'tools' : 'none'); });
      KOS.settings.set('homeCategory', 'ai');
      KOS.shell.home();
    })
      .see('Nothing here');
    A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
      .ok(function () { return A.menuItems().indexOf('AI') < 0 && A.menuItems().indexOf(MARKS) > 0 || A.menuItems().join(', '); }, 'AI isn’t offered, the one with marks is')
      .tap({ text: 'All', 'in': '#overlay' })
      .until(function () { return A.homeTiles().length === KOS.apps.list().length; }, 'no app is lost');
    // forty: the menu and the page reach their last one
    t['do']('forty', function () { for (var i = 1; i <= 30; i++) KOS.cats.put(KOS.apps.list()[i % 9], KOS.cats.add('Shelf ' + i)); });
    A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
      .ok(function () { return A.menuItems().length > 12; }, 'many to pick from')
      .tap('Edit categories')
      .ok(function () { return rowNames().length === 40 || rowNames().length + ' rows'; }, 'forty on the page')
      // back to the built-in ones, at once
      .tap('Back to the built-in ones').tap('Cancel').noOverlay()
      .tap('Back to the built-in ones').tap('Reset').noOverlay()
      .until(function () { return A.same(rowNames(), A.names(KOS.categories)); }, 'as it came');
    // a settings file edited by hand, or from another version
    U.each([null, 'x', 7, {}, [null, 3, 'a', {}, { id: 5 }, { id: 'all', name: 'All' }, { id: 'own-1' }, { id: 'own-2', name: 'Work', apps: 'notes' }, { id: 'own-2', name: 'Again', apps: ['todo'] }, { id: 'tools', apps: [null, 'notes', 'notes', 'gone.app'] }]], function (v) {
      A.set(t, 'homeCats', v).home()
        .ok(function () { return A.homeTiles().length === KOS.apps.list().length; }, 'every app is on Home with ' + JSON.stringify(v).slice(0, 30));
      A.tapEl(t, 'the category picker', function () { return A.home().querySelector('.popup-trigger'); })
        .tap('Edit categories')
        .ok(function () { return rowNames().length >= 8 && rowNames().indexOf('Tools') > -1 || rowNames().join(', '); }, 'the page opens').home();
    });
    t.ok(function () { return A.same(catNames().slice(0, 2), ['Work', 'Tools']) && inCat('Tools').indexOf('Notes') > -1 || catNames().join(', '); }, 'what could be read of it counts');
    A.set(t, 'homeCats', []);
    // a child has nothing to arrange (Home in the Kids profile)
    t['do']('as in the Kids profile', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'sketch'] } }); KOS.shell.home(); })
      .hold({ text: 'Clock', 'in': '#view .page.home .home-apps' })
      .ok(function () { return !KOS.ui.hasOverlay(); }, 'holding an app does nothing');
    t['do']('grown up again', function () { KOS.ui.closeSheets(); KOS.settings.apply({ kids: { on: false } }); KOS.shell.home(); });
    A.defaults(t);
  }, { timeout: 180000 });

  T('Page by page: Home’s pager turns the app list a page at a time', function (t) {
    A.defaults(t);
    function pager() { return document.querySelector('#view .page.home .pager'); }
    function body() { return document.querySelector('#view .page.home .home-apps'); }
    A.set(t, 'scrollMode', 'pages');
    A.set(t, 'homeLayout', 'list').home()
      .until(function () { return pager() && !/hidden/.test(pager().className); }, 'the pager shows (the list is longer than the screen)')
      .ok(function () { return /^1 \/ \d+$/.test(pager().querySelector('.pg-n').textContent); }, 'page 1 of n')
      .ok(function () { return !document.querySelector('#view .page.home .scroll-ind'); }, 'no scroll bar in page-by-page mode')
      .tap({ text: 'Next page', 'in': '#view .page.home' })
      .until(function () { return body().scrollTop > 0 && /^2 \//.test(pager().querySelector('.pg-n').textContent); }, 'Next page turns to page 2')
      .tap({ text: 'Previous page', 'in': '#view .page.home' })
      .until(function () { return body().scrollTop === 0 && /^1 \//.test(pager().querySelector('.pg-n').textContent); }, 'Previous page turns back to page 1');
    A.set(t, 'scrollMode', 'finger');
    A.set(t, 'homeLayout', 'grid').home()
      .ok(function () { return !pager(); }, 'follow-finger mode has no pager');
  });

  T('A Kindle swipe: the page follows the finger, and the wheel step the Kindle adds mid-swipe is ignored', function (t) {
    A.defaults(t);
    var top0 = 0;
    function body() { return document.querySelector('#view .page.home .home-apps'); }
    function mouse(type, el, y) {
      var r = body().getBoundingClientRect(), e = document.createEvent('MouseEvents');
      e.initMouseEvent(type, true, true, window, 1, 0, 0, Math.round(r.left + r.width / 2), y, false, false, false, false, 0, null);
      el.dispatchEvent(e);
    }
    function wheelStep(delta) {
      var e = document.createEvent('Event');
      e.initEvent('mousewheel', true, true);
      e.wheelDelta = delta;
      body().dispatchEvent(e);
    }
    // what the Kindle's web engine sends for a swipe (measured on the
    // Kindle 11th gen): press, a move every few pixels, one wheel step of 120
    // in the middle, release
    function swipe(y0, y1) {
      return t.step('a Kindle swipe ' + y0 + ' → ' + y1, function (done) {
        var r = body().getBoundingClientRect(), a = r.top + y0, b = r.top + y1, n = 10;
        mouse('mousedown', body(), a);
        for (var i = 1; i <= n; i++) {
          mouse('mousemove', document, a + (b - a) * i / n);
          if (i === n / 2) wheelStep(y1 < y0 ? -120 : 120);
        }
        mouse('mouseup', document, b);
        done();
      });
    }
    // Home moves by whole rows: a swipe comes to rest on the next row the
    // way the finger went
    var p = 0;
    function from(rows) { return t.step('scroll to row ' + rows, function (done) { body().scrollTop = rows * p; top0 = rows * p; done(); }); }
    function scrolled(px, what) {
      return t.ok(function () {
        var want = top0 + (px > 0 ? Math.ceil(px / p) : -Math.ceil(-px / p)) * p;
        return body().scrollTop === want || 'at ' + body().scrollTop + ', not ' + want + ' (rows of ' + p + ' px)';
      }, what);
    }
    A.set(t, 'homeLayout', 'list').home()
      .until(function () { return body() && body().scrollHeight - body().clientHeight > 300; }, 'the list is long enough to scroll')
      .ok(function () {
        var r = body().querySelectorAll('.list .row');
        p = r[1].getBoundingClientRect().top - r[0].getBoundingClientRect().top;
        return (p > 20 && p === Math.round(p) && Math.ceil(200 / p) !== Math.ceil(320 / p)) || 'rows ' + p + ' px apart';
      }, 'the rows are a whole number of pixels apart');
    from(0); swipe(300, 100);
    scrolled(200, 'a 200 px swipe up moves the page by the rows 200 px reach (not those of 320 px, with the wheel step)');
    t.wait(700);
    from(4); swipe(80, 230);
    scrolled(-150, 'a 150 px swipe down moves it back by the rows 150 px reach');
    t.wait(700);
    from(0);
    t.step('a mouse wheel on its own (the simulator)', function (done) { wheelStep(-120); done(); });
    t.ok(function () { var st = body().scrollTop; return (st > 0 && st % p === 0) || 'at ' + st; }, 'a wheel step with no finger down turns a page of whole rows');
    A.set(t, 'homeLayout', 'grid').home();
  });

  T('Whole rows: Home never shows half an app, at rest, after a swipe, a page turn, and at big text', function (t) {
    A.defaults(t);
    function body() { return document.querySelector('#view .page.home .home-apps'); }
    function mouse(type, el, y) {
      var r = body().getBoundingClientRect(), e = document.createEvent('MouseEvents');
      e.initMouseEvent(type, true, true, window, 1, 0, 0, Math.round(r.left + r.width / 2), y, false, false, false, false, 0, null);
      el.dispatchEvent(e);
    }
    function drag(y0, y1) {
      return t.step('drag ' + y0 + ' → ' + y1, function (done) {
        var r = body().getBoundingClientRect(), n = 8;
        mouse('mousedown', body(), r.top + y0);
        for (var i = 1; i <= n; i++) mouse('mousemove', document, r.top + y0 + (y1 - y0) * i / n);
        mouse('mouseup', document, r.top + y1);
        setTimeout(function () { done(); }, 400);
      });
    }
    // every tile or row is all in the window or all out of it, and the
    // window ends above the bottom bar
    function whole(sel) {
      return function () {
        var b = body().getBoundingClientRect(), els = body().querySelectorAll(sel), seen = 0;
        for (var i = 0; i < els.length; i++) {
          var r = els[i].getBoundingClientRect();
          if (r.bottom <= b.top + 0.5 || r.top >= b.bottom - 0.5) continue;
          if (r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) return ST.norm(els[i].textContent) + ' is cut (' + r.top.toFixed(1) + '–' + r.bottom.toFixed(1) + ' in ' + b.top.toFixed(1) + '–' + b.bottom.toFixed(1) + ')';
          seen++;
        }
        var silk = document.getElementById('silk') || document.querySelector('.silk');
        if (silk && b.bottom > silk.getBoundingClientRect().top + 0.5) return 'the window runs under the bottom bar';
        return seen > 0 || 'nothing shows';
      };
    }
    // the name and the pictogram: what a person sees of a tile
    var TILE = '.apps .app .a-ic, .apps .app .a-name', ROW = '.list .row';
    t.home()
      .until(function () { return body() && body().scrollHeight > body().clientHeight; }, 'more apps than fit')
      .ok(whole(TILE), 'at rest, no tile is cut');
    drag(300, 180);
    t.ok(function () { return body().scrollTop > 0 || 'it didn’t move'; }, 'a drag scrolls').ok(whole(TILE), 'after a drag, no tile is cut');
    drag(120, 330);
    t.ok(function () { return body().scrollTop === 0 || 'at ' + body().scrollTop; }, 'dragged back to the top').ok(whole(TILE), 'and whole again');
    t.step('the last rows', function (done) { KOS.shell.pager().last(); setTimeout(function () { done(); }, 300); })
      .ok(function () { var b = body(); return b.scrollTop > 0 && b.scrollTop >= b.scrollHeight - b.clientHeight - 1 || 'at ' + b.scrollTop + ' of ' + (b.scrollHeight - b.clientHeight); }, 'the end shows the last row')
      .ok(whole(TILE), 'at the end, no tile is cut');
    A.set(t, 'homeColumns', 3).home().ok(whole(TILE), '3 columns: no tile is cut');
    A.set(t, 'homeColumns', 4);
    A.set(t, 'homeLayout', 'list').home().ok(whole(ROW), 'the list: no row is cut');
    drag(300, 150);
    t.ok(whole(ROW), 'the list after a drag: no row is cut');
    A.set(t, 'scrollMode', 'pages').home()
      .tap({ text: 'Next page', 'in': '#view .page.home' })
      .until(function () { return body().scrollTop > 0; }, 'page by page: the next page')
      .ok(whole(ROW), 'page by page: no row is cut');
    A.set(t, 'scrollMode', 'finger');
    A.set(t, 'homeLayout', 'grid');
    A.set(t, 'textScale', 1.4);
    A.set(t, 'bigTargets', true).do('the text as large as on the whole screen', ST.fullText).home().wait(600)
      .ok(whole(TILE), '140% text with larger tap targets: no tile is cut');
    drag(200, 120);
    t.ok(whole(TILE), 'and none after a drag');
    A.set(t, 'textScale', 1);
    A.set(t, 'bigTargets', false).home().wait(400)
      .ok(whole(TILE), 'back at 100%: no tile is cut');
  });

  T('Show widgets off hides the widgets row; on brings it back', function (t) {
    A.defaults(t);
    A.set(t, 'homeWidgetIds', ['weather', 'agenda', 'tasks']);
    A.set(t, 'homeWidgets', false).home()
      .ok(function () { return !A.home().querySelector('.widgets'); }, 'no widgets')
      .ok(function () { return !!A.home().querySelector('.home-head .hh-date'); }, 'the date line is still there')
      .ok(function () { // (it stood on the rule: 42 px above it, 12 below, 2026-12-24)
        var d = A.home().querySelector('.hh-date'), mark = document.createElement('span'), size = parseFloat(window.getComputedStyle(d).fontSize);
        mark.style.cssText = 'display:inline-block;width:0;height:0';
        d.appendChild(mark);
        var base = mark.getBoundingClientRect().bottom;
        d.removeChild(mark);
        var c = window.getComputedStyle(d), ink = KOS.ui.rowsOf(c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily, 'H');
        var above = base - (ink ? ink.up : size * 0.716) - A.home().querySelector('.home-top').getBoundingClientRect().top, below = A.home().querySelector('.home-rule').getBoundingClientRect().top - base;
        return Math.abs(above - below) < 3.5 || Math.round(above) + ' px above the date, ' + Math.round(below) + ' under it';
      }, 'midway between the bar and the rule')
      .ok(function () {
        var head = A.home().querySelector('.home-top'), body = A.home().querySelector('.home-apps');
        // under the head, and no further down than the strip a cut row left
        // (the grid sits midway between the rule and the bottom bar)
        var d = parseInt(body.style.top, 10) - (head.offsetTop + head.offsetHeight), tile = body.querySelector('.app');
        return (d >= 0 && d < (tile ? tile.offsetHeight / 2 : 1)) || 'it starts ' + d + ' px under the head';
      }, 'the app grid starts under the date line');
    A.set(t, 'homeWidgets', true).home()
      .ok(function () {
        var w = A.home().querySelectorAll('.widgets .widget');
        return w.length === 3 && w[0].getAttribute('data-widget') === 'weather' && w[1].getAttribute('data-widget') === 'agenda' && w[2].getAttribute('data-widget') === 'tasks';
      }, 'the three widgets are back')
      .ok(function () {
        var head = A.home().querySelector('.home-top'), body = A.home().querySelector('.home-apps');
        var d = parseInt(body.style.top, 10) - (head.offsetTop + head.offsetHeight), tile = body.querySelector('.app');
        return (d >= 0 && d < (tile ? tile.offsetHeight / 2 : 1)) || 'it starts ' + d + ' px under the widgets';
      }, 'the app grid starts under the widgets');
  });

  T('Home redraws when a calendar subscription refreshes', function (t) {
    A.defaults(t);
    var feedId = null;
    t.home()
      ['do']('mark this Home', function () { A.home().setAttribute('data-st-old', '1'); })
      .api('POST', '/api/calendar/feeds', { url: ST.fixtures + '/feed.ics', name: 'Self-test Feed' }, function (d) { feedId = d && d.id; return !!feedId || 'no feed id'; })
      .until(function () { return A.home() && !A.home().getAttribute('data-st-old'); }, 'Home was drawn again when the kernel wrote the subscription’s events', 10000)
      .until(function () { return KOS.kv('calendar').peek('feedEvents', []).length > 0; }, 'the subscription’s events are in the cache')
      .step('unsubscribe', function (done) {
        KOS.api('DELETE', '/api/calendar/feeds/' + feedId, null, function (err) { done(err ? err.message : null); });
      })
      .until(function () { return !KOS.kv('calendar').peek('feedEvents', []).length; }, 'the subscription’s events are gone', 10000);
  });
  // Found on 28 Dec 2026 by the sweep in the serif font: "Your compu…" under its icon. No test looked at
  // the names on Home in a serif at the usual text: here every font, at the usual text, with larger
  // targets and at the biggest, with three and four apps in a row (more than four is the owner's choice).
  T('Every app\u2019s name is whole under its icon: in sans, a serif and Mono, at the usual text, with larger targets and at the biggest text, three and four in a row', function (t) {
    var K = ST.kit, seen = 0, all = [], now = '';
    function cut() {
      var l = document.querySelectorAll('#view .page.home .home-apps .apps .app .a-name'), bad = [], i;
      for (i = 0; i < l.length; i++) if (l[i].scrollWidth > l[i].clientWidth + 1) bad.push('\u201c' + l[i].textContent + '\u201d is ' + l[i].scrollWidth + ' px wide in a place of ' + l[i].clientWidth + ' (its letters ' + window.getComputedStyle(l[i]).fontSize + (l[i].style.fontSize ? ', fitted' : ', as they come') + ')');
      seen += l.length;
      if (bad.length) all.push(now + ': ' + bad.join('; '));
      return l.length < 12 ? 'only ' + l.length + ' apps on Home' : true;
    }
    K.save(t, [], ['textScale', 'bigTargets', 'font', 'homeColumns', 'homeCategory', 'homeLayout']);
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([[1, false], [1, true], [1.15, false], [1.4, true]], function (size) {
        U.each([4, 3], function (cols) {
          var what = font + ', ' + Math.round(size[0] * 100) + ' %' + (size[1] ? ', larger targets' : '') + ', ' + cols + ' in a row';
          K.set(t, { font: font, textScale: size[0], bigTargets: size[1], homeColumns: cols, homeCategory: 'all', homeLayout: 'grid' });
          t.home().until(function () { return !!A.home() && A.homeTiles().length > 0 || 'no Home'; }, what + ': Home', 8000)
            .wait(250)['do']('which look', function () { now = what; })
            .ok(cut, what + ': its names are looked at');
        });
      });
    });
    t.ok(function () { return seen > 300 || 'only ' + seen + ' names were looked at'; }, 'names enough were looked at')
      .ok(function () { return !all.length || all.join(' | '); }, 'every name is whole, in every look');
    return K.restore(t);
  }, { timeout: 300000 });
})();

/* Store: the catalog (the sandbox's own registry: every app in store/apps and
 * the test app com.kindleos.selftest, 1.0.0 installed and 1.0.1 offered),
 * Discover, categories, search, app pages, the update, installing and opening
 * every app through the Store, uninstalling (with or without the data),
 * sources and errors. Uses ST.ex (50-settings.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.ex) return;
  var X = ST.ex, U = KOS.util, seek = X.seek;
  var T = function (name, fn, o) { ST.test('Store', name, fn, o); };
  var TEST_APP = 'com.kindleos.selftest';

  function installed(cb) { KOS.get('/api/store/installed', function (e, l) { cb(e ? [] : l || []); }); }
  // the catalog, for a test that is made from it: read by the first one, or now
  // (a part of the suite on its own)
  function catalog() {
    if (!ST.state.storeCat) {
      var x = new XMLHttpRequest();
      x.open('GET', '/api/store/catalog', false);
      if (window.KOS_TOKEN) x.setRequestHeader('X-KOS-Token', window.KOS_TOKEN);
      x.send();
      if (x.status === 200) share(JSON.parse(x.responseText));
    }
    return ST.state.storeCat;
  }
  // storeApps, what 01-expect checks: every one of these is installed and
  // opened; storeCat, the catalog as the Store shows it
  function share(c) {
    var ids = [], list = [];
    U.each(c.apps, function (a) {
      // an offline Wikipedia pack is listed like an app but isn't one (46-wiki.js tests it)
      if (a.kind !== 'wikipack') ids.push(a.id);
      list.push({ id: a.id, name: a.name, category: a.category, kind: a.kind });
    });
    ST.state.storeApps = ids;
    // an empty category isn't shown (KOReader is always offered, in Reading)
    ST.state.storeCat = { apps: list, categories: c.categories.filter(function (k) { return k.id === 'reading' || list.some(function (a) { return a.category === k.id; }); }) };
    ST.save();
    return ids;
  }
  // The test app and every other one there, for a part of the suite on its own.
  function allThere(t, but) {
    return t.step(but ? 'the test app is there' : 'every app is there', function (done) {
      catalog();
      installed(function (l) {
        var want = (but ? [TEST_APP] : ST.state.storeApps).filter(function (id) { return !version(l, id) || id === TEST_APP && version(l, id) === '1.0.0'; }); // (the sandbox begins with its older version)
        (function next() { var id = want.shift(); if (!id) return KOS.apps.loadInstalled(function () { done(); }); KOS.post('/api/store/install', { id: id }, function (e) { if (e) return done(id + ': ' + e.message); next(); }); })();
      });
    });
  }
  function version(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i].version; return null; }
  // the Store with its catalog in
  function openStore(t) {
    return t.launch('store')
      .until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'the catalog is in', 15000);
  }
  function subtitle() { var s = ST.layer().querySelector('.bar-t small'); return s ? ST.norm(s.textContent) : ''; }
  // how many New & updated has: the Store's own, and KOReader, always offered
  function newest() { return Math.min(10, ST.state.storeCat.apps.length + 1); }
  function rowsOf(root) {
    var out = [], rs = (root || ST.layer()).querySelectorAll('.sto-row');
    for (var i = 0; i < rs.length; i++) if (seek(rs[i])) out.push(ST.norm(rs[i].querySelector('.r-title').textContent));
    return out;
  }
  // a Store app open in its frame: the shell's Refresh and Back work
  function useApp(t, id, name) {
    return t.until(function () { return KOS.shell.current === id && !!document.querySelector('#view .app-frame'); }, name + ' opens in its frame', 10000)
      .tap('Refresh the screen')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Back leaves ' + name);
  }

  T('The catalog: Discover, the featured app, categories and what’s new', function (t) {
    var cat = null;
    t.api('GET', '/api/store/catalog', null, function (c) {
      cat = c;
      if (!c || !(c.apps instanceof Array) || !c.apps.length) return 'no catalog';
      // every app has a pictogram of its own from the OS's set: a known name,
      // not the jigsaw piece the Store draws for an unknown one, shared by no
      // other app (the owner, 2026-12-22: Sudoku had the jigsaw piece)
      var seenIc = {};
      for (var j = 0; j < c.apps.length; j++) {
        var a = c.apps[j];
        if (a.kind === 'wikipack') continue;
        if (!a.icon || !KOS.icons[a.icon]) return a.name + ': its icon “' + a.icon + '” isn’t in the icon set';
        if (a.icon === 'puzzle') return a.name + ' has the jigsaw piece, not an icon of its own';
        if (seenIc[a.icon]) return a.name + ' and ' + seenIc[a.icon] + ' share the icon “' + a.icon + '”';
        seenIc[a.icon] = a.name;
      }
      var ids = share(c);
      return ids.indexOf(TEST_APP) > -1 || 'the test app isn’t in the catalog';
    })
      .api('GET', '/api/store/catalog?refresh=1', null, function (c) { return c.apps.length === cat.apps.length || 'a refresh changed the catalog'; });
    openStore(t)
      .until(function () { return subtitle() === cat.name; }, 'the title names the catalog')
      .see('Featured')
      .ok(function () { return ST.textIn(ST.layer().querySelector('.st-hero')).indexOf('Self-test app') > -1; }, 'the featured app is the test app')
      .ok(function () { return ST.layer().querySelectorAll('.sto-tile').length === Math.min(6, ST.state.storeCat.categories.length); }, 'a tile for each category with something in it')
      // the pictogram and the name sit in the tile's middle: as much room above
      // the pictogram as under the name (the name's own descender space apart)
      .ok(function () {
        var ts = ST.layer().querySelectorAll('.sto-tile > div');
        for (var i = 0; i < ts.length; i++) {
          // measured from the tile's own padding and the name's box: the Kindle's
          // browser gives an SVG's rectangle as its ink, not its box, so the
          // pictogram itself can't be asked (found on the Kindle, 2026-12-21);
          // the pixel audit measures the ink. The name's box holds its
          // descender's room: a twentieth of the tile is allowed.
          var b = ts[i].getBoundingClientRect(), nm = ts[i].querySelector('span').getBoundingClientRect(), cs = getComputedStyle(ts[i]);
          var above = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth), under = b.bottom - nm.bottom, side = (nm.left - b.left) - (b.right - nm.right);
          if (cs.textAlign !== 'center') return 'tile ' + i + ': not centred (' + cs.textAlign + ')';
          if (Math.abs(above - under) > b.height / 20 || Math.abs(side) > 2) return 'tile ' + i + ': ' + above.toFixed(1) + ' px above the pictogram, ' + under.toFixed(1) + ' under the name, ' + side.toFixed(1) + ' off centre';
        }
        return true;
      }, 'every tile’s pictogram and name are in its middle')
      .ok(function () { return rowsOf().length === newest() || rowsOf().join(' | '); }, 'New & updated lists the ten newest')
      .see('Updates (1)')
      .tap('Discover')
      .see('New & updated');
  });

  T('Updates: the test app from 1.0.0 to 1.0.1', function (t) {
    t.step('1.0.0 is installed', function (done) { installed(function (l) { done(version(l, TEST_APP) === '1.0.0' ? null : 'installed: ' + version(l, TEST_APP)); }); });
    openStore(t)
      .tap('Updates (1)')
      .see('Update all (1)')
      .see('1.0.0 → 1.0.1')
      .ok(function () { return rowsOf().join() === 'Self-test app'; }, 'only the test app has an update')
      // the row itself is its page, where the old one still opens
      .step('tap the row', function (done) { var r = ST.layer().querySelector('.sto-row'); r.click(); setTimeout(done, 300); })
      .see('Version history')
      .step('Open, beside Update', function (done) {
        var l = KOS.shell.launch, id = '';
        KOS.shell.launch = function (x) { id = x; KOS.shell.launch = l; };
        var b = null, all = ST.layer().querySelectorAll('.btn.block');
        for (var i = 0; i < all.length; i++) if (ST.norm(all[i].textContent) === 'Open') b = all[i];
        if (b) b.click();
        KOS.shell.launch = l;
        done(id === TEST_APP ? null : b ? 'opened ' + id : 'no Open button');
      })
      .back()
      .until(function () { return rowsOf().join() === 'Self-test app'; }, 'the list again')
      // Update all, and the row's own Update while it runs: it isn't updated twice
      .step('tap Update all, then the row’s Update', function (done) {
        var all = seek('Update all (1)'), row = seek('Update');
        if (!all || !row) return done('the buttons aren’t there');
        all.click();
        row.click();
        if (row.textContent !== 'Update') return done('the row started a second update: ' + row.textContent);
        done(all.disabled ? null : 'Update all wasn’t busy');
      })
      .toast('All apps updated', 15000)
      .see('Everything is up to date')
      .step('1.0.1 is installed', function (done) { installed(function (l) { done(version(l, TEST_APP) === '1.0.1' ? null : 'installed: ' + version(l, TEST_APP)); }); })
      .ok(function () { return !seek('Updates (1)') && !!seek('Updates'); }, 'the tab has no count any more')
      .tap('Updates')
      .tap('Check again')
      .see('Everything is up to date')
      .tap('Installed')
      .see('Version 1.0.1')
      .tap('Discover')
      // the featured app is installed: its button opens it
      .tap({ text: 'Open', 'in': '.st-hero' });
    useApp(t, TEST_APP, 'the test app');
  });

  // The pictures: two beside each other, the arrows, a large one, and one that
  // can't be got. The test app has four (kernel/selftest.go), the last missing.
  T('An app page: its pictures, features and what it can do', function (t) {
    function pics() { return ST.layer().querySelectorAll('.sto-pic'); }
    function img(i) { var p = pics()[i]; return p && p.querySelector('img'); }
    function there(i) { var m = img(i); return !!(m && m.complete && m.naturalWidth === 480 && m.naturalHeight === 648); }
    function count() { var s = ST.layer().querySelector('.sto-turn span'); return s ? ST.norm(s.textContent) : ''; }
    function large() { var m = ST.layer().querySelector('.pic-img'); return !!(m && m.complete && m.naturalWidth === 536); }
    openStore(t)
      .tap(/^Featured/)
      .until(function () { return X.title() === 'Self-test app' && there(0) && there(1); }, 'its page opens with two pictures', 15000)
      .ok(function () { return count() === '1–2 of 4' || count(); }, '1–2 of 4')
      .see('The first picture').see('The second picture')
      .ok(function () {
        var a = pics()[0].getBoundingClientRect(), b = pics()[1].getBoundingClientRect(), page = pics()[0].parentNode.parentNode.getBoundingClientRect();
        if (Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1 || Math.abs(a.top - b.top) > 1) return 'not a pair: ' + [a.width, b.width, a.height, b.height].join(' ');
        if (Math.abs(a.left - page.left) > 1 || Math.abs(page.right - b.right) > 1) return 'not from side to side';
        return Math.abs(a.height / a.width - 1448 / 1072) < 0.02 || 'the frame isn’t the screen’s shape: ' + a.height / a.width;
      }, 'two frames of the screen’s shape, side by side')
      .ok(function () { return !seek('Previous pictures') && !!seek('Next pictures'); }, 'only Next at the start')
      .tap('Next pictures')
      .until(function () { return count() === '3–4 of 4' && there(0); }, 'the next two')
      .see('Not there')
      .until(function () { return /This picture didn’t come/.test(ST.textIn(pics()[1])); }, 'one that can’t be got says so', 15000)
      .ok(function () { return !!seek('Previous pictures') && !seek('Next pictures'); }, 'only Previous at the end');
    X.tapEl(t, 'tap it to try again', function () { return pics()[1]; })
      .until(function () { return X.title() === 'Self-test app' && /This picture didn’t come/.test(ST.textIn(pics()[1])); }, 'it tries again, on the same page', 15000)
      .tap('Previous pictures')
      .until(function () { return count() === '1–2 of 4' && there(1); }, 'back to the first two');
    X.tapEl(t, 'tap the second picture', function () { return pics()[1]; })
      .until(large, 'it opens large', 15000)
      .ok(function () { return ST.norm(ST.layer().querySelector('.pic-pos').textContent) === '2 of 4'; }, '2 of 4')
      .ok(function () {
        var m = ST.layer().querySelector('.pic-img').getBoundingClientRect(), f = ST.layer().querySelector('.foot').getBoundingClientRect(), b = ST.layer().querySelector('.bar').getBoundingClientRect();
        if (m.bottom > f.top || m.top < b.bottom) return 'it doesn’t fit: ' + [b.bottom, m.top, m.bottom, f.top].join(' ');
        return Math.abs((m.left - b.left) - (b.right - m.right)) < 2 && Math.abs((m.top - b.bottom) - (f.top - m.bottom)) < 5 || 'not in the middle: ' + [m.left - b.left, b.right - m.right, m.top - b.bottom, f.top - m.bottom].join(' ');
      }, 'the whole picture, in the middle')
      .tap('Next')
      .until(function () { return large() && ST.norm(ST.layer().querySelector('.pic-pos').textContent) === '3 of 4'; }, 'Next')
      .tap('Next')
      .see('This picture didn’t come')
      .ok(function () { return !seek('Next'); }, 'no Next on the last')
      .tap('Previous')
      .until(large, 'Previous shows a picture again')
      .back()
      .until(function () { return X.title() === 'Self-test app' && count() === '1–2 of 4'; }, 'Back is the app’s page')
      .see('Features').see('Every SDK call in one page').see('Works without Wi-Fi')
      .see('What it can do').see('Save and read').see('Keeps a value and reads it back.').see('Ask')
      .do('the parts are in order', function () {
        var ts = ST.layer().querySelectorAll('.section-title'), got = [];
        for (var i = 0; i < ts.length; i++) got.push(ST.norm(ts[i].textContent).replace(/^.*(Pictures)$/, '$1'));
        if (got.join() !== 'Pictures,Features,What it can do,About,What’s new,Information') throw new Error(got.join());
      });
  });

  // every other app's page: its pictures come, its features and functions are there
  T('Every app’s page is whole: pictures, features, what it can do, changelog', function (t) {
    var c = null;
    t.api('GET', '/api/store/catalog', null, function (d) { c = d; return true; })
      .step('every picture comes, small and large', function (done) {
        var todo = [];
        U.each(c.apps, function (a) {
          if (a.id === TEST_APP || a.kind === 'wikipack') return;
          for (var i = 0; i < (a.screenshots || []).length; i++) todo.push([a, i + 1]);
          if ((a.screenshots || []).length < 2) todo.push([a, 0]);
        });
        if (!todo.length) return done('no app has pictures');
        (function next() {
          var x = todo.shift();
          if (!x) return done();
          if (!x[1]) return done(x[0].name + ' has fewer than two pictures');
          var m = new Image(), small = x[1] !== 1; // the first one large, the others small
          m.onload = function () { return m.naturalWidth === (small ? 480 : 1072) ? next() : done(x[0].name + ' ' + x[1] + ' is ' + m.naturalWidth + ' wide'); };
          m.onerror = function () { done(x[0].name + ': picture ' + x[1] + ' doesn’t come'); };
          m.src = KOS.url('/api/store/shot?id=' + x[0].id + '&n=' + x[1] + (small ? '&small=1' : ''));
        })();
      })
      .do('every page has its texts', function () {
        U.each(c.apps, function (a) {
          if (a.kind === 'wikipack' || a.id === TEST_APP) return;
          if (!(a.features && a.features.length > 2 && a.functions && a.functions.length > 2 && a.description && a.changelog && a.changelog.length)) throw new Error(a.name + ': something is missing');
          U.each(a.functions, function (f) { if (!f.title || !f.text) throw new Error(a.name + ': ' + f.title + ' has no text'); });
        });
      });
  }, { timeout: 240000 });

  T('An app page: about, what’s new, version history and information', function (t) {
    var app = null;
    t.api('GET', '/api/store/catalog', null, function (c) {
      for (var i = 0; i < c.apps.length; i++) if (c.apps[i].id === TEST_APP) app = c.apps[i];
      return !!app || 'not in the catalog';
    });
    openStore(t)
      .tap(/^Featured/)
      .until(function () { return X.title() === 'Self-test app'; }, 'the featured card opens its page')
      .see('Checks the store app SDK.')
      .see('What’s new')
      .see('Version 1.0.1')
      .see('Checks every SDK call')
      .ok(function () { return seek('Open') && !seek(/^Update to/); }, 'it offers Open, no update')
      .do('the information', function () {
        var tds = ST.layer().querySelectorAll('.sto-info td'), info = {};
        for (var i = 0; i + 1 < tds.length; i += 2) info[ST.norm(tds[i].textContent)] = ST.norm(tds[i + 1].textContent);
        // what the catalog says about it
        var want = { Version: '1.0.1', Author: 'KindleOS', Kind: 'App', Category: 'Tools', Requires: 'KindleOS ' + app.minOS,
          Permissions: app.permissions && app.permissions.length ? app.permissions.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) : 'None' };
        for (var k in want) if (info[k] !== want[k]) throw new Error(k + ' is ' + info[k]);
      })
      .ok(function () { return X.rowSub('Version history') === '2 releases'; }, 'two releases')
      .tap('Version history')
      .until(function () { return X.title() === 'Version history'; }, 'the history opens')
      .see('Version 1.0.1')
      .see('Version 1.0.0')
      .see('First release')
      .back()
      .tap('Open');
    useApp(t, TEST_APP, 'the test app');
  });

  T('A Store of many kinds: six of them and “All categories”; an icon that can’t be got; an item with no app to open', function (t) {
    t.step('a catalog with eight kinds', function (done) {
      var get = KOS.get;
      KOS.get = function (path, cb, o) {
        if (path.indexOf('/api/store/catalog') !== 0) return get.call(KOS, path, cb, o);
        get.call(KOS, path, function (err, d, st) {
          KOS.get = get;
          var l = d && (d.apps || d), kinds = ['games', 'reading', 'tools', 'news', 'health', 'education', 'music', 'travel'];
          if (d) d.categories = kinds.map(function (k) { return { id: k, name: 'ST ' + k, icon: k === 'travel' ? 'nosuchicon' : 'grid' }; });
          for (var i = 0; l && i < kinds.length; i++) l.push({ id: 'com.example.st' + i, name: 'ST ' + kinds[i], version: '1.0.0', author: 'ST', repo: 'example/none', icon: 'icon.png', category: kinds[i], kind: 'app', description: 'x' });
          cb(err, d, st);
        }, o);
      };
      done();
    });
    openStore(t)
      .ok(function () { return ST.layer().querySelectorAll('.sto-tiles > *').length === 6 || ST.layer().querySelectorAll('.sto-tiles > *').length; }, 'six tiles')
      .tap('All categories')
      .until(function () { return ST.layer().querySelectorAll('.sto-tiles > *, .list .row').length > 6; }, 'all of them')
      .tap('Search').type('$input', 'ST music')
      .until(function () { return rowsOf().join() === 'ST music' || rowsOf().join(); }, 'one of them')
      .step('its icon is on another computer: here it can’t come', function (done) {
        var m = ST.layer().querySelector('.sto-row img');
        if (!m) return done(ST.layer().querySelector('.sto-row svg') ? null : 'neither a picture nor the stand-in');
        var box = m.parentNode;
        m.onerror();
        done(box.querySelector('svg') && !box.querySelector('img') ? null : 'no stand-in');
      });
    t['do']('the Store as it is', function () { KOS.shell.home(); });
    openStore(t).tapIf('Refresh catalog');
  });

  T('Categories: each one, from its tile and from the Categories tab', function (t) {
    var c = catalog();
    if (!c) return t.do('the catalog was read', function () { return false; });
    openStore(t);
    U.each(c.categories.slice(0, 6), function (k) {
      var apps = [];
      U.each(c.apps, function (a) { if (a.category === k.id) apps.push(a.name); });
      if (k.id === 'reading') apps.push('KOReader'); // always offered (53-koreader.js)
      t.tap({ text: k.name, 'in': '.sto-tiles' })
        .until(function () { return X.title() === k.name; }, k.name + ' opens');
      t.ok(function () { return rowsOf().sort().join() === apps.sort().join(); }, k.name + ' lists its ' + apps.length + ' apps');
      t.back();
    });
    t.tap('Categories');
    U.each(c.categories, function (k) {
      var n = 0;
      U.each(c.apps, function (a) { if (a.category === k.id) n++; });
      if (k.id === 'reading') n++; // KOReader, always offered (53-koreader.js)
      t.ok(function () { return X.rowSub(k.name) === n + (n === 1 ? ' item' : ' items'); }, k.name + ' says ' + n)
        .tap(k.name)
        .until(function () { return X.title() === k.name && rowsOf().length === n; }, k.name + ' lists them')
        .back();
    });
  });

  T('Search: by name, by author, by a word, and nothing found', function (t) {
    var c = catalog();
    openStore(t)
      .tap('Search')
      .until(function () { return X.title() === 'Search'; }, 'search opens')
      .see('Type a name, a word from the description or an author.')
      .type('Search apps and games', 'sudoku')
      .until(function () { return rowsOf().join() === 'Sudoku'; }, 'Sudoku is found by its name')
      .type('Search apps and games', 'AndryTheBeast')
      .until(function () { var n = 0; U.each(c.apps, function (a) { if (a.id.indexOf('andrythebeast') > -1) n++; }); return rowsOf().length === n; }, 'every app by AndryTheBeast')
      .type('Search apps and games', 'zzqx no such app')
      .see('No matches')
      .see('Nothing matches “zzqx no such app”.')
      .type('Search apps and games', 'SDK')
      .until(function () { return rowsOf().join() === 'Self-test app'; }, 'a word from the summary finds the test app')
      .tap('Self-test app')
      .until(function () { return X.title() === 'Self-test app'; }, 'a result opens its page')
      .back()
      .type('Search apps and games', '')
      .see('Type a name, a word from the description or an author.');
  });

  T('Install every app from its page, then open it', function (t) {
    var c = catalog();
    if (!c) return t.do('the catalog was read', function () { return false; });
    var cats = {};
    allThere(t, true);
    U.each(c.categories, function (k) { cats[k.id] = k.name; });
    U.each(c.apps, function (a) {
      if (a.id === TEST_APP || a.kind === 'wikipack') return; // installed and updated already; a pack is no app
      openStore(t)
        .tap('Categories')
        .tap(cats[a.category] || a.category)
        .until(function () { return rowsOf().indexOf(a.name) > -1; }, a.name + ' is listed')
        .ok(function () {
          var rs = ST.layer().querySelectorAll('.sto-row');
          for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === a.name) return !/Installed/.test(rs[i].querySelector('.r-end').textContent);
          return false;
        }, a.name + ' isn’t installed yet')
        .tap(a.name)
        .until(function () { return X.title() === a.name; }, a.name + '’s page opens')
        .tap(/^Install · /)
        .toast(a.name + ' installed: tap Open', 30000)
        .step(a.name + ' is installed', function (done) { installed(function (l) { done(version(l, a.id) ? null : 'not installed'); }); })
        .until(function () { return !!seek('Open') && !!seek('Uninstall'); }, 'the page offers Open and Uninstall')
        .tap('Open');
      useApp(t, a.id, a.name);
    });
    // the lists say Installed
    openStore(t)
      .ok(function () {
        var rs = ST.layer().querySelectorAll('.sto-row'), packs = {}, n = 0;
        U.each(c.apps, function (a) { if (a.kind === 'wikipack') packs[a.name] = true; });
        for (var i = 0; i < rs.length; i++) {
          if (packs[ST.norm(rs[i].querySelector('.r-title').textContent)] || /^KOReader/.test(rs[i].textContent)) continue;
          if (ST.norm(rs[i].querySelector('.r-end').textContent) !== 'Installed') return false;
          n++;
        }
        return n > 0;
      }, 'every app in New & updated says Installed');
    // each is on Home too, and its tile opens it (the first one on screen)
    var one = null;
    t.home();
    X.tapEl(t, 'tap a Store app’s Home tile', function () {
      var ns = document.querySelectorAll('#view .home-apps .app .a-name');
      for (var i = 0; i < ns.length; i++) for (var j = 0; j < c.apps.length; j++) {
        if (ns[i].textContent === c.apps[j].name && seek(ns[i].parentNode)) { one = c.apps[j]; return ns[i].parentNode; }
      }
      return null;
    });
    t.until(function () { return !!one && KOS.shell.current === one.id && !!document.querySelector('#view .app-frame'); }, 'the tile opens its app in its frame', 10000)
      .tap('Refresh the screen')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Back leaves it');
  }, { timeout: 600000 });

  T('Uninstall from the page or from Installed, keeping the data or not', function (t) {
    var id = 'com.andrythebeast.sudoku';
    t.api('PUT', '/api/kv/' + id + '/selftest-probe', { v: 1 }, function () { return true; });
    openStore(t)
      .tap('Search')
      .type('Search apps and games', 'sudoku')
      .tap('Sudoku')
      .tap('Uninstall')
      .see('Uninstall Sudoku?')
      .ok(function () { return X.swOn('Keep my data'); }, 'keeping the data is the default')
      .tap('Cancel')
      .noOverlay()
      .step('still installed', function (done) { installed(function (l) { done(version(l, id) ? null : 'it was removed on Cancel'); }); })
      .tap('Uninstall')
      .tap({ text: 'Uninstall', 'in': '#overlay' })
      .toast('Sudoku removed')
      .until(function () { return !!seek(/^Install · /); }, 'the page offers Install again')
      .step('removed', function (done) { installed(function (l) { done(version(l, id) ? 'still installed' : null); }); })
      .kv(id, 'selftest-probe', function (v) { return !!(v && v.v === 1); })
      .tap(/^Install · /)
      .toast('Sudoku installed: tap Open', 30000)
      .until(function () { return !!seek('Open'); }, 'installed again')
      // from Installed, without the data
      .launch('store')
      .tap('Installed')
      .until(function () { return rowsOf().indexOf('Sudoku') > -1; }, 'Sudoku is in Installed')
      .step('tap Sudoku’s Remove', function (done) {
        var rs = ST.layer().querySelectorAll('.sto-row');
        for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === 'Sudoku') { rs[i].querySelector('button').click(); return setTimeout(function () { done(); }, 200); }
        done('no Remove for Sudoku');
      })
      .see('Uninstall Sudoku?')
      .tap('switch Keep my data')
      .ok(function () { return !X.swOn('Keep my data'); }, 'the data goes too')
      .tap({ text: 'Uninstall', 'in': '#overlay' })
      .toast('Sudoku removed')
      .until(function () { return rowsOf().indexOf('Sudoku') < 0; }, 'Sudoku left Installed')
      .step('its data is gone', function (done) {
        KOS.get('/api/kv/' + id, function (e, keys) { done(!keys || !keys.length ? null : 'still saved: ' + JSON.stringify(keys)); });
      })
      // a row of Installed opens the app's page
      .tap('Self-test app')
      .until(function () { return X.title() === 'Self-test app'; }, 'an installed app’s row opens its page')
      // and back for the rest of the run
      .launch('store')
      .tap('Search')
      .type('Search apps and games', 'sudoku')
      .tap('Sudoku')
      .tap(/^Install · /)
      .toast('Sudoku installed: tap Open', 30000)
      .step('installed again', function (done) { installed(function (l) { done(version(l, id) ? null : 'not installed'); }); });
  }, { timeout: 180000 });

  T('Installed: with nothing installed it says so', function (t) {
    var had = [];
    t.step('remove every Store app (keeping their data)', function (done) {
      installed(function (l) {
        had = l;
        var n = l.length;
        if (!n) return done();
        var why = [];
        U.each(l, function (m) { KOS.post('/api/store/uninstall', { id: m.id, keepData: true }, function (e) { if (e) why.push(m.id + ': ' + (e.message || e)); if (--n === 0) done(why.length ? 'uninstalling failed: ' + why.join('; ') : null); }); });
      });
    });
    openStore(t)
      .tap('Installed')
      .see('No Store apps yet')
      .tap('Discover apps')
      .until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'back on Discover')
      .ok(function () { return !!seek({ text: 'View', 'in': '.st-hero' }); }, 'the featured app offers View, not Open')
      .tap(/^Featured/)
      .until(function () { return X.title() === 'Self-test app' && !!seek(/^Install · /); }, 'the card opens its page, to install it')
      .tap('Back')
      .until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'the page’s Back returns to Discover')
      .tap({ text: 'View', 'in': '.st-hero' })
      .until(function () { return X.title() === 'Self-test app' && !!seek(/^Install · /); }, 'View opens its page, to install it')
      .step('put them all back', function (done) {
        var i = 0;
        (function next() {
          if (i >= had.length) return done();
          KOS.post('/api/store/install', { id: had[i++].id }, function (e) { if (e) return done(e.message); next(); }, { timeout: 120000 });
        })();
      })
      .step('all back', function (done) { installed(function (l) { done(l.length === had.length ? null : l.length + ' of ' + had.length); }); });
  }, { timeout: 240000 });

  T('One update from its row; an app the shell hasn’t heard of opens from its page', function (t) {
    allThere(t);
    var get = null;
    t['do']('an older one is installed', function () {
      get = KOS.get;
      KOS.get = function (p, cb, o) { return get.call(KOS, p, p !== '/api/store/installed' ? cb : function (e, l, s) { U.each(l || [], function (m) { if (m.id === TEST_APP) m.version = '1.0.0'; }); cb(e, l, s); }, o); };
    });
    openStore(t).tap('Updates (1)').see('1.0.0 → 1.0.1')
      ['do']('and now the new one', function () { KOS.get = get; })
      .tap('Update').see('Everything is up to date', 15000).home()
      ['do']('the shell doesn’t know it yet', function () {
        var real = KOS.apps.get, load = KOS.apps.loadInstalled;
        KOS.apps.get = function (id) { return id === TEST_APP ? null : real.apply(KOS.apps, arguments); };
        KOS.apps.loadInstalled = function (cb) { KOS.apps.get = real; KOS.apps.loadInstalled = load; return load.call(KOS.apps, cb); };
      });
    openStore(t).tap('Installed');
    t.step('its page', function (done) { var rs = ST.layer().querySelectorAll('.sto-row'); for (var i = 0; i < rs.length; i++) if (/Self-test app/.test(rs[i].textContent)) { rs[i].click(); return setTimeout(done, 400); } done('not listed'); })
      .tap('Open').until(function () { return KOS.shell.current === TEST_APP; }, 'it opens', 8000).home();
  });

  T('The Store can’t be reached, isn’t where it was, or keeps its last list', function (t) {
    var get = KOS.get, cat = null;
    // as the kernel answers: with the words in the answer too
    function answers(what, say, body) {
      t['do'](what, function () {
        KOS.get = function (path, cb, o) {
          if (path.indexOf('/api/store/catalog') !== 0) return get.call(KOS, path, cb, o);
          setTimeout(function () { cb(say ? { message: say } : null, say ? { error: say } : JSON.parse(JSON.stringify(body())), say ? 502 : 200); }, 60);
        };
      });
    }
    t.step('the catalog', function (done) { KOS.get('/api/store/catalog', function (e, d) { cat = d; done(e ? e.message : null); }); });
    answers('no Wi-Fi', 'Couldn’t reach that server. Is the Kindle online?');
    t.launch('store').see('Can’t reach the Store', 15000).see('Couldn’t reach that server. Is the Kindle online?').notSee('Check that Wi-Fi is on');
    answers('its address is wrong', 'raw.example.org answered with error 404: there is no such page.');
    t.tap('Try again').see('The Store isn’t there', 15000).see('Its address answered with error 404. Try again later, or look at ⋯ › Sources.').notSee('Can’t reach the Store');
    answers('its file is gone', 'open /mnt/us/registry.json: no such file or directory');
    t.tap('Try again').see('Its file isn’t on this Kindle. Look at ⋯ › Sources.', 15000);
    answers('there again', '', function () { return cat; });
    t.tap('Try again').until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'the catalog comes', 15000);
    answers('gone while it is open', '', function () { var c = JSON.parse(JSON.stringify(cat)); c.stale = 'Couldn’t reach that server. Is the Kindle online?'; return c; });
    t.tap('More').tap('Refresh catalog').toast('Not refreshed. Couldn’t reach that server. Is the Kindle online?')
      .until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'and the last list stays')
      ['do']('the real answers again', function () { KOS.get = get; });
    t.home();
  });

  T('Sources: add one, refuse a bad or a repeated address, remove it', function (t) {
    var src = ST.fixtures + '/no-registry.json';
    allThere(t);
    openStore(t)
      .tap('More')
      .see('Refresh catalog')
      .tap('$.scrim')
      .noOverlay()
      .tap('More')
      .tap('Sources')
      .until(function () { return X.title() === 'Sources'; }, 'Sources opens')
      .ok(function () { return X.rowSub('KindleOS Store') === KOS.settings.get('store.registry'); }, 'the main catalog is listed')
      .see('No extra sources.')
      .tap('Add source')
      .type('https://…/registry.json', 'not an address')
      .tap('Add')
      .see('Enter a full http(s) address')
      .tap('Cancel')
      .noOverlay()
      .setting('store.sources', function (v) { return !v || v.length === 0; })
      .tap('Add source')
      .type('https://…/registry.json', src)
      .tap('Add')
      .toast('Source added: refreshing the Store')
      .setting('store.sources', function (v) { return v && v.length === 1 && v[0] === src; })
      .until(function () { return X.rowSub(src.replace(/^https?:\/\//, '').split('/')[0]) === src; }, 'the source is listed')
      .see(/Left out: .* answered with error 404: there is no such page\./, 15000)
      .tap('Add source')
      .type('https://…/registry.json', src, { enter: true })
      .see('That source is already added')
      .tap('Cancel')
      .noOverlay()
      .tap('Remove')
      .see('Remove source?')
      .tap('Cancel')
      .setting('store.sources', function (v) { return v && v.length === 1; })
      .tap('Remove')
      .tap({ text: 'Remove', 'in': '#overlay' })
      .setting('store.sources', function (v) { return v && v.length === 0; })
      .see('No extra sources.')
      .back()
      // the catalog still works: a source that can't be read is left out
      .tap('More')
      .tap('Refresh catalog')
      .until(function () { return ST.layer().querySelector('.st-hero') && rowsOf().length === newest(); }, 'the catalog is still there')
      .tap('More')
      .tap('Updates')
      .see('Everything is up to date')
      .tap('More')
      .tap('Installed')
      .until(function () { return rowsOf().length === ST.state.storeApps.length || rowsOf().length + ' of ' + ST.state.storeApps.length; }, 'Installed lists every app');
  });

  T('Store errors: an app that isn’t in the catalog, bad ids', function (t) {
    allThere(t);
    t.api('POST', '/api/store/install', { id: 'com.nobody.nothing' }, function (d, st, err) { return st === 502 && /not in the store/.test(err.message) || st + ' ' + (err && err.message); })
      .api('POST', '/api/store/install', { id: '../apps' }, function (d, st) { return st === 400 || 'answered ' + st; })
      .api('POST', '/api/store/uninstall', { id: '../apps' }, function (d, st) { return st === 400 || 'answered ' + st; })
      .api('GET', '/api/store/installed', null, function (l) { return l.length === ST.state.storeApps.length || l.length + ' installed'; });
  });
})();

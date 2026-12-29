/* Store apps, part 1: the SDK (ui/sdk/kos-sdk.js), the Store's kernel
 * routes and the shell's side of a Store app (its title bar, the messages it
 * sends), checked with the test app com.kindleos.selftest
 * (kernel/selftest.go, selftestAppFiles) and with bare SDK pages.
 *
 * It also holds the kit the other Store app suites (71–79) use, ST.storeKit:
 * Store apps run in an iframe and don't use the shell's ui.tap, so the
 * runner can't see their controls. The kit watches each app's frame: every
 * control a suite declares (SK.controls) that was on screen must have been
 * clicked (or pressed) by some test, or the suite's last test fails and
 * names it.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var SK = ST.storeKit = {};
  var TEST_APP = 'com.kindleos.selftest';
  SK.ids = ['com.andrythebeast.2048', 'com.andrythebeast.chess', 'com.andrythebeast.minesweeper',
    'com.andrythebeast.nonograms', 'com.andrythebeast.solitaire', 'com.andrythebeast.sudoku',
    'com.andrythebeast.wordsearch'];

  // ------------------------------------------------------------ the frame

  function frame() {
    var all = document.querySelectorAll('#view .page iframe.app-frame');
    for (var i = all.length - 1; i >= 0; i--) if (all[i].offsetWidth) return all[i];
    return all.length ? all[all.length - 1] : null;
  }
  function fwin() { var f = frame(); return f ? f.contentWindow : null; }
  function fdoc() { var f = frame(); try { if (f) ST.giveClick(f.contentWindow); return f ? f.contentDocument : null; } catch (e) { return null; } }
  SK.frame = frame;
  SK.win = fwin;
  SK.doc = fdoc;

  function norm(s) { return String(s || '').replace(/\u2011/g, '-').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
  SK.norm = norm;
  function fvisible(el) {
    if (!el || !el.ownerDocument) return false;
    var d = el.ownerDocument, w = d.defaultView;
    if (!w || !d.body || !d.body.contains(el)) return false;
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!r || (!r.width && !r.height)) return false;
    for (var n = el; n && n !== d.body && n.nodeType === 1; n = n.parentNode) {
      var cs = w.getComputedStyle(n);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    }
    return true;
  }
  SK.visible = fvisible;
  // a target in the frame: a CSS selector (the first visible match), an
  // element, or fn(doc, win) → element
  function resolve(target) {
    var d = fdoc();
    if (!d || !d.body) return null;
    if (typeof target === 'function') return target(d, fwin());
    if (target && target.nodeType === 1) return target;
    var all = d.querySelectorAll(target);
    for (var i = 0; i < all.length; i++) if (fvisible(all[i])) return all[i];
    return null;
  }
  SK.$ = resolve;
  // the text of a frame element as a person sees it
  function text(target) { var el = resolve(target); return el ? norm(el.textContent) : ''; }
  SK.text = text;

  function fire(el, type, x, y) {
    var d = el.ownerDocument, r = el.getBoundingClientRect();
    var cx = x === undefined ? r.left + r.width / 2 : x, cy = y === undefined ? r.top + r.height / 2 : y;
    var e = d.createEvent('MouseEvents');
    e.initMouseEvent(type, true, true, d.defaultView, 1, cx, cy, cx, cy, false, false, false, false, 0, null);
    el.dispatchEvent(e);
  }
  SK.fire = fire;
  function click(el) {
    if (typeof el.click === 'function') el.click();
    else fire(el, 'click');
  }

  // ------------------------------------------------------------ controls in the frame

  var defs = {}, cov = {};
  // SK.controls(app, [{sel, name: 'text' | fn(el)}]): every element matching
  // sel is a control; name gives its key (elements made from data share one).
  SK.controls = function (app, list) {
    defs[app] = list;
    cov[app] = cov[app] || { seen: {}, used: {} };
  };
  function matches(el, sel) {
    var f = el.matches || el.webkitMatchesSelector || el.msMatchesSelector || el.mozMatchesSelector;
    return f ? f.call(el, sel) : false;
  }
  function keyOf(def, el) {
    if (typeof def.name === 'function') return def.name(el);
    if (def.name) return def.name;
    if (el.id) return '#' + el.id;
    return norm(el.getAttribute('aria-label') || el.textContent).slice(0, 40) || el.tagName.toLowerCase();
  }
  function controlOf(app, el, d) {
    var list = defs[app];
    for (var n = el; n && n.nodeType === 1 && n !== d.documentElement; n = n.parentNode) {
      for (var i = 0; i < list.length; i++) if (matches(n, list[i].sel)) return { el: n, key: keyOf(list[i], n) };
    }
    return null;
  }
  function instrument(app, d) {
    if (!d || !d.body || d.__stCov) return;
    d.__stCov = app;
    function rec(e) {
      var c = controlOf(app, e.target, d);
      if (!c) return;
      cov[app].used[c.key] = true;
      if (!cov[app].seen[c.key]) cov[app].seen[c.key] = ST.current || '?';
    }
    d.addEventListener('click', rec, true);
    d.addEventListener('mousedown', rec, true);
    d.addEventListener('touchstart', rec, true);
    d.addEventListener('submit', function (e) { cov[app].used['form submit'] = true; cov[app].seen['form submit'] = cov[app].seen['form submit'] || ST.current; }, true);
  }
  function scan() {
    var app = KOS.shell.current;
    if (!defs[app]) return;
    var d = fdoc();
    if (!d || !d.body || d.readyState !== 'complete') return;
    instrument(app, d);
    var list = defs[app], c = cov[app];
    for (var i = 0; i < list.length; i++) {
      var all = d.querySelectorAll(list[i].sel);
      for (var j = 0; j < all.length; j++) {
        if (!fvisible(all[j])) continue;
        var k = keyOf(list[i], all[j]);
        if (!c.seen[k]) c.seen[k] = ST.current || '?';
      }
    }
  }
  SK.scan = scan;
  setInterval(scan, 250);
  // the suite's last test: every control that was on screen was used
  SK.coverageTest = function (suite, app) {
    ST.test(suite, 'Every control in the app was used', function (t) {
      t.step('every control was used', function (done) {
        var c = cov[app];
        if (!c) return done('no controls were declared for ' + app);
        var miss = [], n = 0;
        for (var k in c.seen) {
          if (!c.seen.hasOwnProperty(k)) continue;
          n++;
          if (!c.used[k]) miss.push(k + ' [seen in: ' + c.seen[k] + ']');
        }
        if (!n) return done('no control of ' + app + ' was ever seen');
        if (miss.length) return done('never used: ' + miss.join('; '));
        t.notes.push(n + ' controls, all used');
        done();
      });
    });
  };
  SK.coverage = function (app) { return cov[app]; };

  // A board’s squares: all of one size, as wide as they are tall between their
  // lines, with nothing between two rows (the Kindle's browser shares borders
  // in its own way: Chess had a gap in its frame, 25 Dec 2026).
  SK.squares = function (sel) {
    return function (d) {
      var a = d.querySelectorAll(sel), odd = [], w = a.length ? a[0].clientWidth : 0;
      for (var i = 0; i < a.length; i++) if (a[i].clientWidth !== w || a[i].clientHeight !== w) odd.push('square ' + i + ' is ' + a[i].clientWidth + ' × ' + a[i].clientHeight);
      var rows = a.length ? a[0].parentNode.parentNode.rows : [];
      for (i = 1; i < rows.length; i++) {
        var gap = rows[i].cells[0].getBoundingClientRect().top - rows[i - 1].cells[0].getBoundingClientRect().bottom;
        if (Math.abs(gap) > 0.01) odd.push('a gap of ' + gap + ' px above row ' + (i + 1));
      }
      return !w ? 'no squares' : odd.length ? 'the first square is ' + w + ' wide; ' + odd.slice(0, 4).join(', ') : true;
    };
  };

  // For fok: what stands in each square (a figure, a letter, a drawing) is in
  // its middle, by its drawn ink. Flags stood 5 px low and a player's own
  // figures 3 px lower than the given ones, and nothing had looked (24 Dec 2026).
  // Also for the system's own pages. o.up: only up and down (words that begin at
  // the left of their cell); o.over: px of black frame above it that count as its own.
  SK.inMiddle = function (sel, o) {
    o = o || {};
    return function (d) {
      var all = d.querySelectorAll(sel), n = 0, i, el, svg, cs, r, b, foot, range, ink, y, x, text;
      for (i = 0; i < all.length; i++) {
        el = all[i]; svg = el.querySelector('svg'); text = (el.textContent || '').replace(/^\s+|\s+$/g, '');
        if ((!svg && !text) || el.querySelector('table')) continue;
        r = (o.box ? o.box(el) : el).getBoundingClientRect(); // o.box(el): the box whose middle counts, when it isn't its own
        // (the words may have a box of their own in it, moved onto the middle)
        while (!svg && el.children.length === 1 && el.firstElementChild.textContent === el.textContent) el = el.firstElementChild;
        cs = d.defaultView.getComputedStyle(el);
        if (svg) { b = ST.icBox(svg); y = (b.top + b.bottom) / 2; x = (b.left + b.right) / 2; }
        else {
          range = d.createRange(); range.selectNodeContents(el); b = range.getBoundingClientRect(); x = (b.left + b.right) / 2;
          foot = d.createElement('span'); foot.style.cssText = 'display:inline-block;width:0;height:0'; el.appendChild(foot);
          y = foot.getBoundingClientRect().bottom; el.removeChild(foot);
          var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, want = (r.top - (o.over || 0) + r.bottom) / 2, own;
          ink = KOS.ui.rowsOf(font, /\d/.test(text) ? '8' : 'H');
          if (!ink) continue;
          // (the Kindle's Mono has a 3, a 5 and a 7 that hang below the line: a
          // number stands by its own figures, or by the line it shares, as "123"
          // among the keys)
          own = /^\d+$/.test(text) && KOS.ui.rowsOf(font, text);
          if (own && Math.abs(y - (own.up - own.down) / 2 - want) < Math.abs(y - (ink.up - ink.down) / 2 - want)) ink = own;
          y -= (ink.up - ink.down) / 2;
        }
        n++;
        // (half a line of the grid belongs to each side of it, and a line is up to 4 px)
        y -= (r.top - (o.over || 0) + r.bottom) / 2; x = o.up ? 0 : x - (r.left + r.right) / 2;
        if (Math.abs(y) > 1.8 || Math.abs(x) > 1.8) return (svg ? 'a drawing' : '“' + text + '”') + ' is ' + Math.round(x * 10) / 10 + ' px right and ' + Math.round(y * 10) / 10 + ' px below the middle';
      }
      return n > 0 || 'nothing in ' + sel;
    };
  };

  // ------------------------------------------------------------ the shell's flashes

  var flashes = 0;
  var origFlash = KOS.screen.flash;
  KOS.screen.flash = function () { flashes++; return origFlash.apply(this, arguments); };
  SK.flashes = function () { return flashes; };
  // what apps posted to the shell ({action, text}), newest last
  var posts = [];
  window.addEventListener('message', function (e) {
    var m;
    try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!m || m.type !== 'kos') return;
    var f = frame();
    posts.push({ action: m.action, text: m.text, fromApp: !!(f && e.source === f.contentWindow), source: e.source, at: Date.now() });
  }, false);
  SK.posts = posts;

  // ------------------------------------------------------------ steps

  function isInstalled(id, cb) {
    KOS.get('/api/store/installed', function (err, list) {
      var hit = null;
      U.each(list || [], function (m) { if (m && m.id === id) hit = m; });
      cb(err, hit);
    });
  }
  SK.isInstalled = isInstalled;

  // SK.on(t) gives a test the Store app steps:
  //   t.openApp(id, ready(doc, win))  install if needed, open, wait until loaded
  //   t.reopen(id, ready)             close (Home) and open again: a fresh frame
  //   t.ftap(target, what)            click a control in the frame
  //   t.fpress(target, ms)            press and hold (mousedown … mouseup, click)
  //   t.fsee(target, text|RegExp)     text of a frame element
  //   t.fok(fn(doc, win), what)       a check on the frame
  //   t.funtil(fn(doc, win), what, ms)
  //   t.fdo(label, fn(doc, win))      anything in the frame (false fails)
  //   t.seed(app, key, value)         store an app's value (null deletes it)
  //   t.shellBar(id)                  the title bar: Refresh flashes, Back closes
  SK.on = function (t) {
    t.openApp = function (id, ready, ms) {
      return t.step('install ' + id + ' if needed', function (done) {
        isInstalled(id, function (err, m) {
          if (err) return done('installed list: ' + err.message);
          function reg() {
            KOS.apps.loadInstalled(function () { done(KOS.apps.get(id) ? null : id + ' is not in the shell’s apps after installing'); });
          }
          if (m) return KOS.apps.get(id) ? done() : reg();
          KOS.post('/api/store/install', { id: id }, function (e2, man) {
            if (e2) return done('install ' + id + ': ' + e2.message);
            if (!man || man.id !== id) return done('install answered ' + JSON.stringify(man).slice(0, 120));
            reg();
          });
        });
      }).launch(id).until(function () {
        var d = fdoc(), w = fwin();
        if (!d || d.readyState !== 'complete' || !w || !w.KOS || !w.KOS.ready || !d.body) return false;
        if (/(^| )wait( |$)/.test(d.body.className)) return 'its first picture isn’t made yet';
        var r = false;
        w.KOS.ready(function () { r = true; });
        if (!r) return false;
        scan();
        return ready ? ready(d, w) : true;
      }, id + ' opened and loaded', ms || 12000);
    };
    t.reopen = function (id, ready, ms) { return t.home().openApp(id, ready, ms); };
    t.ftap = function (target, what) {
      var label = what || 'tap ' + (typeof target === 'string' ? target : 'a control') + ' in the app';
      return t.step(label, function (done) {
        var end = Date.now() + 6000;
        (function poll() {
          var el = null;
          try { el = resolve(target); } catch (e) { el = null; }
          if (el && (fvisible(el) || el.tagName === 'FORM')) {
            try { scan(); click(el); } catch (e2) { return done(label + ': ' + e2.message); }
            return setTimeout(function () { scan(); done(); }, 160);
          }
          if (Date.now() > end) return done(label + ': not on screen (app: ' + text('body').slice(0, 140) + ')');
          setTimeout(poll, 120);
        })();
      });
    };
    t.fpress = function (target, ms, what) {
      return t.step(what || 'press and hold ' + target, function (done) {
        var el = resolve(target);
        if (!el || !fvisible(el)) return done('press ' + target + ': not on screen');
        scan();
        fire(el, 'mousedown');
        setTimeout(function () {
          fire(el, 'mouseup');
          click(el);
          setTimeout(function () { done(); }, 160);
        }, ms || 700);
      });
    };
    t.fsee = function (target, want, ms) {
      return t.until(function () {
        var s = text(target);
        return want instanceof RegExp ? want.test(s) : s.indexOf(want) >= 0;
      }, 'the app shows “' + want + '” in ' + target, ms || 8000);
    };
    t.fok = function (fn, what) {
      return t.step(what, function (done) {
        var r;
        try { r = fn(fdoc(), fwin()); } catch (e) { return done(what + ': ' + e.message); }
        done(r === true ? null : what + (typeof r === 'string' ? ': ' + r : ''));
      });
    };
    t.funtil = function (fn, what, ms) {
      return t.until(function () { var r = fn(fdoc(), fwin()); return r === true; }, what, ms);
    };
    t.fdo = function (label, fn) {
      return t.step(label, function (done) {
        var r;
        try { r = fn(fdoc(), fwin()); } catch (e) { return done(label + ': ' + e.message); }
        done(r === false ? 'failed: ' + label : null);
      });
    };
    t.seed = function (app, k, v) {
      return t.step('store ' + app + '/' + k, function (done) {
        if (v === null || v === undefined) {
          KOS.api('DELETE', '/api/kv/' + app + '/' + k, null, function (err) { done(err ? 'delete ' + k + ': ' + err.message : null); });
          return;
        }
        KOS.api('PUT', '/api/kv/' + app + '/' + k, v, function (err) { done(err ? 'store ' + k + ': ' + err.message : null); });
      });
    };
    t.shellBar = function (id, title) {
      var n0 = 0;
      return t.see(title)
        .do('count flashes', function () { n0 = flashes; })
        .tap('Refresh the screen')
        .ok(function () { return flashes > n0; }, 'Refresh flashed the screen')
        .ok(function () { return KOS.shell.current === id; }, 'the app is still open')
        .tap('Back')
        .until(function () { return KOS.shell.current !== id && !frame(); }, 'Back closed the app');
    };
    return t;
  };

  // the title bar: the game's name, its level the small words beside it (left
  // out where a large text has no room for them)
  SK.titled = function (name, level) {
    var b = document.querySelector('#view .page .bar-t'), s = b && b.querySelector('small');
    return !!s && norm(b.firstChild.nodeValue) === name && norm(s.textContent) === level;
  };

  // ------------------------------------------------------------ the SDK suite

  var T = function (name, fn, o) { ST.test('Store app: SDK', name, function (t) { return fn(SK.on(t)); }, o); };
  var BAR = '#view .page .bar-t';
  function barTitle() { var b = document.querySelector(BAR); return b ? norm(b.textContent) : ''; }
  // the test app writes its log as "k=v<br>k=v"
  function outText() { var el = resolve('#out'); return el ? el.innerHTML.replace(/<br\s*\/?>/gi, ' ') : ''; }
  // the app's log: "k=v" entries; the last one of k counts
  function outVal(k) {
    var re = new RegExp('(^| )' + k + '=(\\S+)', 'g'), s = outText().replace(/\s+/g, ' '), m, last = null;
    while ((m = re.exec(s))) last = m[2];
    return last;
  }
  var ALL = ['ready', 'scale', 'storage', 'del', 'system', 'weather', 'chess', 'fetchLocal', 'esc'];
  function allIn() { for (var i = 0; i < ALL.length; i++) if (outVal(ALL[i]) === null) return false; return true; }

  T('The test app runs every SDK call through the shell', function (t) {
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .ok(function () { return outVal('ready') === TEST_APP; }, 'KOS.ready gave the app its id')
      .ok(function () { return outVal('scale') === String(KOS.settings.get('textScale', 1)); }, 'KOS.textScale() is the user’s text size')
      .ok(function () { return outVal('storage') === 'ok'; }, 'storage put then get gave the value back')
      .ok(function () { return outVal('del') === 'ok'; }, 'storage del removed it (get gives the default)')
      .ok(function () { return outVal('system') === 'ok'; }, 'KOS.system gave the battery')
      .ok(function () { return outVal('weather') === 'ok'; }, 'KOS.weather answered (the stand-in Open-Meteo)')
      .ok(function () { return outVal('chess') === 'ok'; }, 'KOS.chess played 1. e4 (black to move)')
      .ok(function () { return outVal('fetchLocal') === 'refused'; }, 'KOS.fetch of a local address was refused')
      .ok(function () { return outVal('esc') === 'ok'; }, 'KOS.esc escapes < & "')
      .until(function () { return barTitle() === 'Self-test app ✓'; }, 'KOS.setTitle changed the title bar')
      .api('GET', '/api/kv/' + TEST_APP + '/probe', null, function (v) { return v === null ? true : 'probe is still stored: ' + JSON.stringify(v); })
      .ok(function () { var f = frame(); return f && parseInt(f.style.height, 10) > 200; }, 'the frame fills the page below the bar')
      .shellBar(TEST_APP, 'Self-test app ✓');
  });

  // A move, then Home at once: the app's first write was still on its way and
  // the newer one waited behind it in the frame, which went (Minesweeper's
  // first square, on a busy computer, 2026-12-24).
  T('What an app wrote last is kept when it is closed at once, and there when it is opened again', function (t) {
    function slow(d, w) { // nothing the frame sends is answered any more, as when the kernel is busy
      var real = w.KOS.api, n = 0;
      w.KOS.api = function (m, path, body, cb, raw) { if (/last-/.test(path)) { if (!n++) real.call(w.KOS, m, path, body, function () {}, raw); return; } real.apply(w.KOS, arguments); };
    }
    U.each(['home', 'back'], function (way, i) {
      t.seed(TEST_APP, 'last-a', { n: 0 }).seed(TEST_APP, 'last-b', { n: 0 }).seed(TEST_APP, 'last-c', { n: 7 })
        .openApp(TEST_APP, function () { return allIn(); }, 15000)
        .fdo('three writes and one taken away', function (d, w) {
          slow(d, w);
          for (var k = 1; k <= 3; k++) w.KOS.storage.put('last-a', { n: k + i });
          w.KOS.storage.put('last-b', null);
          w.KOS.storage.del('last-c');
        }).wait(60);
      if (way === 'home') t.home(); else t.back();
      t.openApp(TEST_APP, function () { return allIn(); }, 15000)
        .step('the app reads what it wrote', function (done) {
          fwin().KOS.storage.get('last-a', function (e, v) { done(!e && v && v.n === 3 + i ? null : 'after ' + way + ' it reads ' + JSON.stringify(v)); }, 'none');
        })
        .kv(TEST_APP, 'last-a', function (v) { return !!v && v.n === 3 + i; })
        .kv(TEST_APP, 'last-b', function (v) { return v === null; })
        .kv(TEST_APP, 'last-c', function (v) { return v === null || v === undefined; })
        .ok(function () { return localStorage.getItem('kos.kv.' + TEST_APP + '.last-a') === null; }, 'no second copy stays in the shell')
        .home();
    });
    // Home and its icon again in the same moment: it waits for the writing
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fdo('two writes', function (d, w) { slow(d, w); w.KOS.storage.put('last-a', { n: 8 }); w.KOS.storage.put('last-a', { n: 9 }); }).wait(60)
      ['do']('closed and opened again at once', function () { KOS.shell.home(true); KOS.shell.launch(TEST_APP); })
      .openApp(TEST_APP, function () { return allIn(); }, 15000)
      .step('the app reads what it wrote', function (done) {
        fwin().KOS.storage.get('last-a', function (e, v) { done(!e && v && v.n === 9 ? null : 'it reads ' + JSON.stringify(v)); }, 'none');
      }).home();
    t.seed(TEST_APP, 'last-a', null).seed(TEST_APP, 'last-b', null);
  }, { timeout: 90000 });

  T('Toast, flash, back and home sent by the app reach the shell', function (t) {
    var n0 = 0;
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .home()
      .launch('calculator')
      .step('open the test app on top of Calculator', function (done) {
        KOS.shell.launch(TEST_APP, null, { stack: true });
        done(KOS.shell.current === TEST_APP ? null : 'it didn’t open (now ' + KOS.shell.current + ')');
      })
      .until(function () { return allIn(); }, 'the test app loaded', 15000)
      .fdo('KOS.toast', function (d, w) { w.selftestCall('toast'); })
      .toast('Hello from the test app')
      // (an app's KOS.flash cleans the screen: without the black flash, unless
      // Settings › Display › Cleaning says Flash)
      .do('count the clean-ups', function () { n0 = flashes + (KOS.screen.cleans || 0); })
      .fdo('KOS.flash', function (d, w) { w.selftestCall('flash'); })
      .until(function () { return flashes + (KOS.screen.cleans || 0) > n0; }, 'the screen was cleaned')
      .fdo('KOS.back', function (d, w) { w.selftestCall('back'); })
      .until(function () { return KOS.shell.current === 'calculator'; }, 'Back went to Calculator, under the app')
      .step('open the test app on top again', function (done) {
        KOS.shell.launch(TEST_APP, null, { stack: true });
        done(KOS.shell.current === TEST_APP ? null : 'it didn’t open');
      })
      .until(function () { return allIn(); }, 'the test app loaded', 15000)
      .fdo('KOS.home', function (d, w) { w.selftestCall('home'); })
      .until(function () { return KOS.shell.current === null && !frame(); }, 'Home closed every app');
  });

  T('The keyboard types into an app’s field through the SDK, and the app makes room', function (t) {
    var KB = KOS.keyboard, h0 = 0;
    function key(label) { return t.tap({ text: label, 'in': '#kbd' }, 'key ' + label); }
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .do('measure the frame', function () { h0 = frame().offsetHeight; })
      .fdo('the app focuses its field', function (d) { d.getElementById('kf').focus(); })
      .until(function () { var tg = KB.target(); return KB.shown() && tg && tg.frame === frame(); }, 'the shell’s keyboard opened for the app’s field')
      .fok(function (d) { var f = d.getElementById('kf'); return f.readOnly && f.getAttribute('data-kos-kbd') === '1'; }, 'the field is read-only in the app: the Kindle’s keyboard stays shut')
      .until(function () { return frame().offsetHeight < h0 && frame().getBoundingClientRect().bottom <= document.getElementById('kbd').getBoundingClientRect().top; }, 'the frame ends above the keyboard')
      .ok(function () { return KB.shiftState() === 1; }, 'a capital to start the app’s text field');
    key('Key h');
    key('Key i');
    t.funtil(function (d, w) { return d.getElementById('kf').value === 'Hi' && w.kf.input >= 2; }, 'the keys reached the app’s field, with input events', 4000)
      .until(function () { return KB.target() && KB.target().text === 'Hi'; }, 'the app told the keyboard what is before the caret', 4000);
    // each press asks the Kindle for a quick refresh, of the app's field too
    ST.ex.clearDevice(t);
    t['do']('ask for the refresh in the simulator too', function () { KB.forceFast = true; });
    key('Delete');
    t.funtil(function (d) { return d.getElementById('kf').value === 'H'; }, 'Delete works in the app', 4000);
    ST.ex.device(t, 'a quick refresh that takes in the app’s own field', function (calls) {
      var s = window.devicePixelRatio || 1, f = frame().getBoundingClientRect();
      for (var i = 0; i < calls.length; i++) { var m = /^refresh fast (\d+),(\d+) (\d+)x(\d+)$/.exec(calls[i]); if (m && +m[4] > 0 && +m[2] <= Math.ceil((f.bottom) * s * 1448 / (window.innerHeight * s))) return true; }
      return false;
    });
    t['do']('no more', function () { KB.forceFast = false; });
    key('Enter');
    t.funtil(function (d, w) { return w.kf.enter === 1; }, 'Enter reached the app as a key press', 4000);
    key('Hide the keyboard');
    t.until(function () { return !KB.shown() && frame().offsetHeight === h0; }, 'the keyboard closed and the frame is its full height again')
      .fok(function (d) { return d.activeElement !== d.getElementById('kf'); }, 'the app’s field let go of the focus')
      .home();
  });

  T('A word of the app’s own field: marked by the shell, all of it, cut and put back; a tap in the field moves the cursor', function (t) {
    var f = null, W = ST.words;
    function press(ms, dx) {
      return function (done) {
        var r = f.getBoundingClientRect(), x = r.left + 22, y = r.top + r.height / 2;
        fire(f, 'mousedown', x, y);
        if (dx) fire(f.ownerDocument.body, 'mousemove', x + dx, y);
        setTimeout(function () { fire(f, 'mouseup', x + (dx || 0), y); if (!dx) fire(f, 'click', x, y); setTimeout(done, 400); }, ms);
      };
    }
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fdo('words in its field', function (d) { f = d.getElementById('kf'); f.focus(); f.value = 'harbour light'; })
      .until(function () { return KOS.keyboard.shown(); }, 'the keyboard').wait(300)
      .step('a tap in it', press(60)).ok(function () { return KOS.keyboard.shown() && !W.pop(); }, 'the keyboard stays')
      .step('press and draw away', press(700, 60)).ok(function () { return !W.pop(); }, 'that is no hold')
      .step('hold its first word', press(700))
      .until(function () { return W.head() === 'harbour' || 'the panel says “' + W.head() + '”'; }, 'the shell’s panel', 8000)
      .tap('Mark all').until(function () { return /harbour light/.test(W.head()) || W.head(); }, 'all of it')
      .tap('Cut').until(function () { return f.value === '' || f.value; }, 'cut').ok(function () { return KOS.clip.text === 'harbour light'; }, 'and kept')
      .step('hold the empty field', press(700)).until(function () { return !!W.pop(); }, 'the panel again', 8000)
      .tap('Paste').until(function () { return f.value === 'harbour light' || f.value; }, 'put back')
      .home();
  });

  // (nothing had looked at what a measure costs: on the Kindle each of 2048's numbers took a canvas of 15 MB and a
  // quarter of a second, and the tenth in a row was refused, which stopped the board's drawing; 27 Dec 2026)
  T('In an app too, a stretch of text that has no box measures as nothing, never as null', function (t) {
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fok(function (d, w) {
        var e = d.createElement('div'), r = d.createRange(), a, b;
        e.style.cssText = 'position:absolute;left:0;top:0;width:60px;visibility:hidden';
        e.innerHTML = '<p>x</p> <p>y</p>';
        d.body.appendChild(e);
        try {
          r.selectNodeContents(e.childNodes[1]);
          a = r.getBoundingClientRect();
          r.selectNodeContents(e.firstChild.firstChild);
          b = r.getBoundingClientRect();
        } finally { d.body.removeChild(e); }
        if (!a || typeof a.width !== 'number') return 'the space between two paragraphs measures as ' + a;
        if (!b || !(b.width > 0)) return 'a letter has no box';
        return !!w.Range.prototype.kosBoxed || 'the SDK has not mended it';
      }, 'a box of nothing for the space, its own for a letter')
      .home();
  });

  T('KOS.low measures on a small canvas however large the letters; a measure that fails gives 0, throws nothing and is made again', function (t) {
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fok(function (d, w) {
        var P = w.CanvasRenderingContext2D.prototype, real = P.getImageData, seen = [], said = [], a, b, c, e, f;
        // (what the canvas really gave: the Kindle's answers with 3.2 pixels for each one asked for; its 10 by 10 trial is not counted)
        function watch(x, y, cw, ch) { var r = real.apply(this, arguments); if (cw * ch > 400) seen.push(Math.round(r.data.length / 4)); return r; }
        P.getImageData = watch;
        try {
          a = w.KOS.low('bold 110px Georgia, serif', '64'); b = w.KOS.low('bold 75px Georgia, serif', '2048'); c = w.KOS.low('bold 20px Georgia, serif', '8');
          if (seen.length !== 3) said.push(seen.length + ' canvases read for three measures');
          for (var i = 0; i < seen.length; i++) if (seen[i] > 720000) said.push('a canvas of ' + seen[i] + ' pixels was read');
          w.KOS.low('bold 110px Georgia, serif', '64');
          if (seen.length !== 3) said.push('a measure made once was made again');
          P.getImageData = function () { throw new Error('no room'); };
          try { e = w.KOS.low('bold 111px Georgia, serif', '64'); } catch (x) { e = 'it threw: ' + x.message; }
          if (e !== 0) said.push('one that failed gave ' + e);
          P.getImageData = watch;
          f = w.KOS.low('bold 111px Georgia, serif', '64');
          if (seen.length !== 4) said.push('the one that failed was not made again');
          if (typeof f !== 'number' || f !== f || Math.abs(f - a) > 0.6) said.push('111 px gives ' + f + ', 110 px ' + a);
          if (typeof b !== 'number' || typeof c !== 'number' || Math.abs(b) > 20 || Math.abs(c) > 6) said.push('75 px gives ' + b + ', 20 px ' + c);
        } finally { P.getImageData = real; }
        return said.length ? said.join('; ') + ' (canvases of ' + seen.join(', ') + ' pixels)' : true;
      }, 'three measures, none over 720 000 pixels of canvas (a 110 px figure took 1 160 000, and 3 750 000 on the Kindle), remembered; a refused one is 0 and asked again; a px more of letter is no px more of measure')
      .home();
  });

  // (nothing had held a word with the app's page moved up: on the Kindle, where the keyboard leaves less room
  // and the field is brought into view, the hold marked nothing; found by the run on the Kindle of 27 Dec 2026)
  T('A word of the app\u2019s own field is marked when the app\u2019s page is scrolled: far down a long page, and back at its top', function (t) {
    var f = null, W = ST.words;
    function press(done) {
      var r = f.getBoundingClientRect(), x = r.left + 22, y = r.top + r.height / 2;
      fire(f, 'mousedown', x, y);
      setTimeout(function () { fire(f, 'mouseup', x, y); fire(f, 'click', x, y); setTimeout(done, 400); }, 700);
    }
    function scrolled(d) { var w = d.defaultView; return w.pageYOffset || d.documentElement.scrollTop || d.body.scrollTop || 0; }
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fdo('words in its field, on a page with a screen and a half above it', function (d, w) {
        var tall = d.createElement('div'); tall.id = 'st-tall'; tall.style.height = Math.round(w.innerHeight * 1.5) + 'px';
        d.body.insertBefore(tall, d.body.firstChild);
        f = d.getElementById('kf'); f.focus(); f.value = 'harbour light';
      })
      .until(function () { return KOS.keyboard.shown(); }, 'the keyboard').wait(300)
      .fdo('the page moved up until the field is in sight', function (d, w) { var r = f.getBoundingClientRect(); w.scrollTo(0, scrolled(d) + r.top - 40); })
      .fok(function (d, w) { var r = f.getBoundingClientRect(); return scrolled(d) > 100 && r.top >= 0 && r.bottom <= w.innerHeight || 'scrolled ' + scrolled(d) + ', the field from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' of ' + w.innerHeight; }, 'the page is scrolled and the field is in its window')
      .step('hold its first word', press)
      .until(function () { return W.head() === 'harbour' || 'the panel says \u201c' + W.head() + '\u201d' + (W.pop() ? '' : ' (no panel)'); }, 'the shell\u2019s panel, with the word', 8000)
      .tap('Mark all').until(function () { return /harbour light/.test(W.head()) || W.head(); }, 'all of it')
      .fdo('back at its top, with the field in sight', function (d, w) { var tall = d.getElementById('st-tall'); tall.parentNode.removeChild(tall); w.scrollTo(0, 0); })
      .back()
      .home();
  });

  T('An app served by kosbridge dev: a new copy loads by itself, and its console goes to the computer', function (t) {
    var src = '', logs = [], hear = null, b = null;
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .do('somebody else’s new copy', function () { src = frame().src; KOS.events.emit('dev', { id: 'com.example.other', hash: 'a1' }); })
      .ok(function () { return frame().src === src; }, 'is none of its business')
      .do('its own', function () { KOS.events.emit('dev', { id: TEST_APP, hash: 'a1' }); })
      .toast(/reloaded$/).ok(function () { return /[?&]v=a1/.test(frame().src) || frame().src; }, 'the new copy')
      .until(function () { return allIn(); }, 'it runs', 15000).home();
    t.step('a page with the SDK, served that way', function (done) {
      b = bare('dev');
      window.addEventListener('message', hear = function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } if (e.source === b.contentWindow && m.action === 'log') logs.push(m.level + ': ' + m.text); }, false);
      setTimeout(function () {
        init(b, { dev: true }); init(b, { dev: true }); // told twice: each line still goes once
        setTimeout(function () {
          var w = b.contentWindow, c = w.console;
          c.log('one', { two: 2 }); c.warn(new w.Error('ST wrong')); var ring = {}; ring.ring = ring; c.info(ring);
          var bare = new w.Error('ST bare'); bare.stack = ''; c.warn(bare); // (as the Kindle makes one that was never thrown: without a stack)
          w.onerror('ST broke', 'http://x/apps/a/app.js', 7);
          setTimeout(done, 300);
        }, 300);
      }, 700);
    }).ok(function () { return logs.length === 5 && logs[0] === 'log: one {"two":2}' && /^warn: ST wrong/.test(logs[1]) && /^info: \[object/.test(logs[2]) && logs[3] === 'warn: ST bare' && logs[4] === 'error: ST broke (app.js:7)' || logs.join(' | '); }, 'five lines, once each; an error says its message, with a stack or without')
      .do('take it away', function () { window.removeEventListener('message', hear, false); clearBare(); });
  });

  T('A new text size reaches an open app', function (t) {
    var was = 1;
    t.do('remember the text size', function () { was = KOS.settings.get('textScale', 1); })
      .openApp(TEST_APP, function () { return allIn(); }, 15000)
      .do('set the text size to 120%', function () { KOS.settings.set({ textScale: 1.2 }); })
      .until(function () { return outVal('resize') === '1.2'; }, 'the app got a resize with KOS.textScale() = 1.2')
      .fok(function (d, w) { return w.KOS.textScale() === 1.2; }, 'KOS.textScale() is 1.2')
      .do('put the text size back', function () { KOS.settings.set({ textScale: was }); })
      .until(function () { return outVal('resize') === String(was); }, 'the app got the size back')
      .setting('textScale', function (v) { return (v === undefined ? 1 : v) === was; });
  });

  // A bare page with only the SDK, driven by hand: what kos-init sets up,
  // whose messages count, and every error path.
  function bare(name) {
    var f = document.createElement('iframe');
    f.className = 'st-bare-sdk';
    f.setAttribute('data-name', name);
    f.style.cssText = 'position:absolute;left:-2000px;top:0;width:300px;height:200px;border:0';
    document.body.appendChild(f);
    // an empty page of the sandbox's own origin with only the SDK in it
    var d = f.contentDocument;
    d.open();
    d.write('<!DOCTYPE html><html><head><script src="' + KOS.apiBase + '/sdk/kos-sdk.js"></scr' + 'ipt></head><body></body></html>');
    d.close();
    return f;
  }
  function init(f, extra) {
    var msg = { type: 'kos-init', token: KOS.token, apiBase: KOS.apiBase, appId: TEST_APP, theme: 'ink', settings: { textScale: 1.2, units: 'metric' } };
    for (var k in extra) if (extra.hasOwnProperty(k)) msg[k] = extra[k];
    f.contentWindow.postMessage(JSON.stringify(msg), '*');
  }
  function clearBare() { var all = document.querySelectorAll('iframe.st-bare-sdk'); for (var i = 0; i < all.length; i++) all[i].parentNode.removeChild(all[i]); }

  T('The SDK on its own: kos-init, settings, storage, the API and its errors', function (t) {
    var f = null, w = null, got = {}, readyInfo = null, resizes = 0;
    function call(label, fn, check) {
      return t.step(label, function (done) {
        var timer = setTimeout(function () { done(label + ': no answer'); }, 8000);
        fn(function () {
          clearTimeout(timer);
          var r;
          try { r = check.apply(null, arguments); } catch (e) { r = e.message; }
          done(r === true ? null : label + ': ' + (r || JSON.stringify([].slice.call(arguments)).slice(0, 200)));
        });
      });
    }
    t.do('open a page of the test app by hand (no shell)', function () { clearBare(); f = bare('main'); })
      .until(function () { try { return f.contentDocument.readyState === 'complete' && !!f.contentWindow.KOS && !!f.contentWindow.KOS.ready; } catch (e) { return false; } }, 'the page loaded')
      .do('before kos-init', function () {
        w = f.contentWindow;
        w.addEventListener('resize', function () { resizes++; }, false);
        w.KOS.ready(function (info) { readyInfo = info; });
        return readyInfo === null && w.KOS.textScale() === 1;
      })
      .do('a kos-init posted by the page itself is ignored', function () {
        w.eval('window.postMessage(JSON.stringify({type: "kos-init", token: "x", appId: "evil"}), "*")');
      })
      .wait(300)
      .ok(function () { return readyInfo === null; }, 'KOS.ready did not run for a message that isn’t from the shell')
      .do('kos-init from the parent', function () { init(f); })
      .until(function () { return readyInfo !== null; }, 'KOS.ready ran')
      .ok(function () { return readyInfo.appId === TEST_APP && readyInfo.theme === 'ink' && readyInfo.settings.units === 'metric'; }, 'ready got {appId, theme, settings}')
      .ok(function () { return / t-ink/.test(f.contentDocument.documentElement.className); }, 'the theme class is on <html>')
      .ok(function () { return w.KOS.textScale() === 1.2; }, 'textScale is 1.2 from the settings')
      .ok(function () { var later = null; w.KOS.ready(function (i) { later = i; }); return later && later.appId === TEST_APP; }, 'KOS.ready after init runs at once')
      .do('kos-settings with a new text size', function () { resizes = 0; f.contentWindow.postMessage(JSON.stringify({ type: 'kos-settings', textScale: 1.4 }), '*'); })
      .until(function () { return w.KOS.textScale() === 1.4 && resizes > 0; }, 'the text size changed and the page got a resize')
      .do('the same size again', function () { resizes = 0; f.contentWindow.postMessage(JSON.stringify({ type: 'kos-settings', textScale: 1.4 }), '*'); })
      .wait(300)
      .ok(function () { return resizes === 0; }, 'no resize when the size didn’t change')
      .do('a size out of range', function () { f.contentWindow.postMessage(JSON.stringify({ type: 'kos-settings', textScale: 7 }), '*'); })
      .until(function () { return w.KOS.textScale() === 1; }, 'an out-of-range size counts as 100%')
      .do('garbage messages', function () { f.contentWindow.postMessage('not json', '*'); f.contentWindow.postMessage(JSON.stringify({ type: 'other' }), '*'); })
      .wait(200)
      .ok(function () { return w.KOS.textScale() === 1; }, 'garbage is ignored');
    // storage
    call('storage.put an object', function (cb) { w.KOS.storage.put('sdk-a', { x: 1, s: 'é<>' }, cb); }, function (err, d) { return !err && d && d.ok === true; });
    call('storage.get it back', function (cb) { w.KOS.storage.get('sdk-a', cb, 'none'); }, function (err, v) { return !err && v && v.x === 1 && v.s === 'é<>'; });
    t.kv(TEST_APP, 'sdk-a', function (v) { return v && v.x === 1; });
    call('storage.put a number, a string, false', function (cb) {
      w.KOS.storage.put('sdk-n', 0, function () { w.KOS.storage.put('sdk-s', 'text', function () { w.KOS.storage.put('sdk-f', false, cb); }); });
    }, function (err) { return !err; });
    call('two puts and a get at once: the newest', function (cb) { var s = w.KOS.storage; s.put('sdk-q', { n: 1 }); s.put('sdk-q', { n: 2 }); s.get('sdk-q', cb, 'none'); }, function (err, v) { return !err && v && v.n === 2 || JSON.stringify(v); });
    call('a del and a get at once: the default', function (cb) { var s = w.KOS.storage; s.del('sdk-q'); s.get('sdk-q', cb, 'none'); }, function (err, v) { return v === 'none' || JSON.stringify(v); });
    // the service is away for a moment: the write waits and goes again, the newest one, and everybody hears
    call('a write while the service is away', function (cb) {
      var real = w.KOS.api, fell = 0, heard = 0;
      w.KOS.api = function (m, path, body, back, raw) {
        if (m === 'PUT' && /sdk-w$/.test(path) && fell < 2) { fell++; return setTimeout(function () { back(new Error('no answer'), null, 0); }, 10); }
        return real.apply(w.KOS, arguments);
      };
      function one(err, d) {
        if (err || !d || !d.ok || ++heard < 2) return;
        w.KOS.api = real;
        w.KOS.storage.get('sdk-w', function (e, v) { cb(e, { v: v, fell: fell }); }, 'none');
      }
      w.KOS.storage.put('sdk-w', { n: 1 }, one);
      setTimeout(function () { w.KOS.storage.put('sdk-w', { n: 2 }, one); }, 300);
    }, function (err, r) { return !err && r.v && r.v.n === 2 && r.fell === 2 || JSON.stringify(r); });
    call('…and it goes', function (cb) { w.KOS.storage.del('sdk-w', cb); }, function (err) { return !err; });
    call('get 0', function (cb) { w.KOS.storage.get('sdk-n', cb, 9); }, function (err, v) { return v === 0; });
    call('get a string', function (cb) { w.KOS.storage.get('sdk-s', cb, 9); }, function (err, v) { return v === 'text'; });
    call('get false', function (cb) { w.KOS.storage.get('sdk-f', cb, 9); }, function (err, v) { return v === false; });
    call('storage.put null clears it', function (cb) { w.KOS.storage.put('sdk-a', null, cb); }, function (err, d) { return !err && d && d.ok; });
    call('get after null gives the default', function (cb) { w.KOS.storage.get('sdk-a', cb, 'none'); }, function (err, v) { return !err && v === 'none'; });
    call('storage.put undefined clears too', function (cb) { w.KOS.storage.put('sdk-n', undefined, cb); }, function (err) { return !err; });
    call('get it', function (cb) { w.KOS.storage.get('sdk-n', cb, 'gone'); }, function (err, v) { return v === 'gone'; });
    call('storage.put without a callback, then del', function (cb) {
      w.KOS.storage.put('sdk-b', [1, 2]);
      setTimeout(function () { w.KOS.storage.del('sdk-b'); setTimeout(function () { w.KOS.storage.get('sdk-b', cb, 'gone'); }, 500); }, 500);
    }, function (err, v) { return v === 'gone'; });
    call('storage.del with a callback', function (cb) { w.KOS.storage.del('sdk-s', cb); }, function (err, d) { return !err && d && d.ok; });
    call('raw KOS.api body (text/plain)', function (cb) { w.KOS.api('PUT', '/api/kv/' + TEST_APP + '/sdk-raw', '{"raw":true}', cb, true); }, function (err) { return !err; });
    call('…stored as sent', function (cb) { w.KOS.storage.get('sdk-raw', cb); }, function (err, v) { return v && v.raw === true; });
    call('storage.del', function (cb) { w.KOS.storage.del('sdk-raw', cb); }, function (err) { return !err; });
    call('storage.del the rest', function (cb) { w.KOS.storage.del('sdk-f', cb); }, function (err) { return !err; });
    // kernel helpers
    call('KOS.system', function (cb) { w.KOS.system(cb); }, function (err, s) { return !err && typeof s.battery === 'number'; });
    call('KOS.weather', function (cb) { w.KOS.weather(cb); }, function (err, x) { return !err && !!x; });
    call('KOS.chess', function (cb) { w.KOS.chess({ moves: ['e2e4', 'e7e5'], level: 1 }, cb); }, function (err, r) {
      return !err && r.turn === 'w' && r.legal.indexOf('g1f3') >= 0 && r.san.join(' ') === 'e4 e5' ? true : JSON.stringify(r).slice(0, 160);
    });
    call('KOS.chess refuses an illegal move', function (cb) { w.KOS.chess({ moves: ['e2e5'] }, cb); }, function (err) { return !!err && err.message.length > 0; });
    // the Companion: there is none here, so nobody is beside the game, and a game told to it is refused in words
    // (with one: the Store's Chess, 2048 and Sudoku, in their own suites)
    if (ST.pet) ST.pet.tidy(t);
    call('KOS.pet.who with no Companion', function (cb) { w.KOS.pet.who(function (who) { cb(null, { who: who }); }); }, function (err, r) { return r.who === null ? true : JSON.stringify(r); });
    call('KOS.pet.played with no Companion', function (cb) { w.KOS.pet.played('2048', { score: 4 }, cb); }, function (err) { return err && /no companion/i.test(err.message) ? true : 'answer: ' + (err && err.message); });
    // fetch
    call('KOS.fetch with method, headers and a body to a local address', function (cb) {
      w.KOS.fetch('http://127.0.0.1:1/x', cb, { method: 'POST', headers: { 'X-A': 'b' }, body: 'hi' });
    }, function (err) { return err && /local addresses/.test(err.message) ? true : 'answer: ' + (err && err.message); });
    call('KOS.fetch of localhost', function (cb) { w.KOS.fetch('http://localhost/', cb); }, function (err) { return err && /local addresses/.test(err.message); });
    call('KOS.fetch of a non-web address', function (cb) { w.KOS.fetch('ftp://example.com/', cb); }, function (err) { return err && /only http/.test(err.message); });
    // errors
    call('a kernel error comes back as err.message', function (cb) { w.KOS.api('GET', '/api/no-such-route', null, cb); }, function (err) { return !!err; });
    // esc
    t.ok(function () {
      var e = w.KOS.esc;
      return e(null) === '' && e(undefined) === '' && e(0) === '0' && e('<b a="1">&</b>') === '&lt;b a=&quot;1&quot;&gt;&amp;&lt;/b&gt;';
    }, 'KOS.esc: null, undefined, numbers and markup');
    // messages to the shell from a page that isn't the open app are ignored
    var cur = null, n0 = 0;
    t.do('note the shell', function () { cur = KOS.shell.current; n0 = posts.length; })
      .do('the page sends toast, title, flash, back and home', function () {
        w.KOS.toast('from a stranger'); w.KOS.setTitle('Stranger'); w.KOS.flash(); w.KOS.back(); w.KOS.home();
      })
      .until(function () { return posts.length >= n0 + 5; }, 'five messages were posted')
      .ok(function () {
        var a = [];
        for (var i = n0; i < posts.length; i++) a.push(posts[i].action + (posts[i].text ? ':' + posts[i].text : ''));
        return a.join(',') === 'toast:from a stranger,title:Stranger,flash,back,home' ? true : a.join(',');
      }, 'each SDK call posts its action')
      .ok(function () { return KOS.shell.current === cur; }, 'the shell ignored them (only the open app’s frame counts)')
      .ok(function () {
        for (var i = ST.toasts.length - 1; i >= 0; i--) if (ST.toasts[i].text === 'from a stranger') return false;
        return true;
      }, 'no toast from a stranger');
    // a wrong token, and no kernel at all
    var f2 = null, f3 = null;
    t.do('a page with a wrong token', function () { f2 = bare('badtoken'); f3 = bare('nokernel'); })
      .until(function () { try { return f2.contentDocument.readyState === 'complete' && f3.contentDocument.readyState === 'complete' && !!f2.contentWindow.KOS && !!f3.contentWindow.KOS; } catch (e) { return false; } }, 'the pages loaded')
      .do('init them', function () { init(f2, { token: 'wrong' }); init(f3, { apiBase: 'http://127.0.0.1:1' }); })
      .wait(300);
    call('a wrong token is refused', function (cb) { f2.contentWindow.KOS.storage.get('x', cb); }, function (err) { return err && /token/.test(err.message) ? true : 'answer: ' + (err && err.message); });
    call('no kernel: “KindleOS service not running”', function (cb) { f3.contentWindow.KOS.system(cb); }, function (err) {
      return err && err.message === 'KindleOS service not running' ? true : 'answer: ' + (err && err.message);
    });
    t.do('close the pages', function () { clearBare(); });
  });

  T('The Store offers every Store app; each installs and its files are served', function (t) {
    var cat = null;
    t.api('GET', '/api/store/catalog?refresh=1', null, function (d) {
      cat = d;
      var apps = (d && d.apps) || [], ids = {};
      U.each(apps, function (a) { ids[a.id] = a; });
      var miss = [];
      U.each(SK.ids.concat([TEST_APP]), function (id) { if (!ids[id]) miss.push(id); });
      return miss.length ? 'the catalog lacks ' + miss.join(', ') : true;
    }).api('GET', '/api/store/catalog', null, function (d) { return d && d.apps && d.apps.length === cat.apps.length ? true : 'the cached catalog differs'; });
    U.each(SK.ids, function (id) {
      t.api('POST', '/api/store/install', { id: id }, function (m) { return m && m.id === id && m.entry === 'index.html' ? true : JSON.stringify(m).slice(0, 160); })
        .step('/apps/' + id + '/ serves the app’s page', function (done) {
          var x = new XMLHttpRequest();
          x.open('GET', KOS.apiBase + '/apps/' + id + '/index.html', true);
          x.onreadystatechange = function () {
            if (x.readyState !== 4) return;
            done(x.status === 200 && /\/sdk\/kos-sdk\.js/.test(x.responseText) && /app\.js/.test(x.responseText) ? null : 'status ' + x.status);
          };
          x.send(null);
        });
    });
    t.api('GET', '/api/store/installed', null, function (list) {
      var have = {};
      U.each(list || [], function (m) { have[m.id] = m; });
      var miss = [];
      U.each(SK.ids, function (id) { if (!have[id]) miss.push(id); });
      return miss.length ? 'not installed: ' + miss.join(', ') : true;
    }).step('the shell lists them as apps', function (done) {
      KOS.apps.loadInstalled(function () {
        var miss = [];
        U.each(SK.ids, function (id) { var a = KOS.apps.get(id); if (!a || !a.store) miss.push(id); });
        done(miss.length ? 'not in the shell: ' + miss.join(', ') : null);
      });
    })
      .api('POST', '/api/store/install', { id: '../etc' }, function (d, st) { return st === 400 ? true : 'a bad id answered ' + st; })
      .api('POST', '/api/store/install', { id: 'com.nobody.nothing' }, function (d, st) { return st >= 400 ? true : 'an unknown app answered ' + st; });
  }, { timeout: 180000 });

  T('Uninstall removes the app, and its data unless kept', function (t) {
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .home()
      .seed(TEST_APP, 'kept', { n: 1 })
      .api('POST', '/api/store/uninstall', { id: TEST_APP, keepData: true }, function (d) { return d && d.ok === true; })
      .until(function () { return !KOS.apps.get(TEST_APP); }, 'the shell dropped the app (the apps event)')
      .api('GET', '/api/store/installed', null, function (l) { for (var i = 0; i < (l || []).length; i++) if (l[i].id === TEST_APP) return 'still installed'; return true; })
      .kv(TEST_APP, 'kept', function (v) { return v && v.n === 1; })
      .api('POST', '/api/store/uninstall', { id: TEST_APP, keepData: true }, function (d, st) { return st >= 400 && /isn’t installed/.test(d.error) || 'uninstalling it again answered ' + st + ' ' + JSON.stringify(d); })
      .api('POST', '/api/store/uninstall', { id: '../apps' }, function (d, st) { return st === 400 ? true : 'a bad id answered ' + st; })
      .openApp(TEST_APP, function () { return allIn(); }, 15000)
      .kv(TEST_APP, 'kept', function (v) { return v && v.n === 1; })
      .home()
      .api('POST', '/api/store/uninstall', { id: TEST_APP, keepData: false }, function (d) { return d && d.ok === true; })
      .until(function () { return !KOS.apps.get(TEST_APP); }, 'the shell dropped the app')
      .kv(TEST_APP, 'kept', function (v) { return v === null || v === undefined; })
      .openApp(TEST_APP, function () { return allIn(); }, 15000)
      .ok(function () { return outVal('storage') === 'ok' && outVal('del') === 'ok'; }, 'reinstalled, it works again');
  }, { timeout: 120000 });

  // The sheet a game opens with (its sizes) or shows on New: whole on the
  // screen at the largest text, the button that goes on the black one, the
  // level in the title's small words. Chess's and Word Search's "Continue" ran
  // under the bottom bar at 140% (2026-12-24).
  var FIRST = { chess: '#p-levels [data-l="1"]', solitaire: '#p-levels [data-d="1"]' };
  U.each(['2048', 'chess', 'minesweeper', 'nonograms', 'solitaire', 'sudoku', 'wordsearch'], function (g) {
    T('A game’s sheet at the largest text: ' + g, function (t) {
      var ID = 'com.andrythebeast.' + g, K = ST.kit;
      function up(d) { var p = d.getElementById('panel'); return !!p && p.offsetHeight > 0; }
      function whole(d) {
        var H = d.defaultView.innerHeight, s = d.querySelector('#panel .sheet'), r = s.getBoundingClientRect(), bad = [];
        if (r.top < 2 || r.bottom > H - 2) bad.push('the sheet stands from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' of ' + H);
        U.each(s.querySelectorAll('.btn, .choice td'), function (b) { var q = b.getBoundingClientRect(); if (q.height && !s.kosBar && q.bottom > r.bottom) bad.push(norm(b.textContent) + ' is past its edge'); });
        return !bad.length || bad.join('; ');
      }
      K.save(t, [], ['textScale', 'bigTargets', 'font']);
      K.set(t, { bigTargets: true, font: 'serif' });
      t['do']('the text as large as on the whole screen', ST.fullText);
      // (2048 asks before a new game only when one is going: a kept game of nine moves, which is there when
      // its 16 is on the board. Until 28 Dec 2026 the game was kept here as "cells", which 2048 does not
      // know: it began a new one each time, and "New" asked only if the one move of this test moved a tile.)
      t.seed(ID, 'game', g === '2048' ? { grid: [2, 4, 8, 16, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 40, moves: 9, won: false } : null)
        .openApp(ID, function (d) { return up(d) || (g === '2048' ? /16/.test(d.getElementById('board').textContent) : !!d.querySelector('#board, #table')); }, 20000)
        .wait(300)
        .fok(function (d) { return !up(d) || whole(d); }, 'the first sheet is whole')
        .fdo('begin a game', function (d) {
          if (!up(d)) return;
          var b = d.querySelector(FIRST[g] || '#p-levels [data-l]') || d.getElementById('p-close');
          b.click();
        })
        .funtil(function (d) { return !up(d); }, 'a game', 30000)
        .fdo('move once', function (d) { var a = d.querySelector('#tools td[data-t=left], #tools td[data-d=left]'); if (g === '2048' && a) a.click(); })
        .fdo('New', function (d) { d.querySelector('#tools td[data-t=new], #tools td[data-a=new]').click(); })
        .funtil(up, 'the sheet again', 8000)
        .fok(whole, 'the sheet is whole, with the button that goes on')
        .fok(function (d) { var c = d.getElementById('p-close'), n = 0; U.each(d.querySelectorAll('#panel .btn.primary'), function (b) { if (b.offsetHeight) n++; }); return c.offsetHeight > 0 && /primary/.test(c.className) && n === 1 || 'not the one black button: ' + c.className; }, 'going on with the game is the one black button')
        .ok(function () {
          var b = document.querySelector(BAR), s = b.querySelector('small');
          return norm(b.firstChild.nodeValue) === norm(KOS.apps.get(ID).name) || 'the title says ' + b.textContent + (s ? '' : ' in one piece');
        }, 'the title is the game’s name, the level its small words')
        .fdo('go on', function (d) { d.getElementById('p-close').click(); })
        .fok(function (d) { return !up(d); }, 'the game goes on');
      K.restore(t);
    }, { timeout: 90000 });
  });

  // The Kindle's browser leaves a box's white under its last line out of
  // what can be scrolled to once the box's bar has moved (KOS.forgetsFoot):
  // the SDK has the box counted anew, as the shell does. Chrome doesn't
  // forget; here its way is walked as if it did, and nothing may differ. (That
  // the white is there on the Kindle is the next test's to say, run there.)
  T('A long sheet ends with its own white under its last line, also where the browser forgets a box\u2019s foot', function (t) {
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fdo('a hundred and fifty lines, to the end and back, in this browser and the Kindle\u2019s way', function (d, w) {
        var said = [], own = w.KOS.forgetsFoot;
        function sheet() {
          var old = d.getElementById('panel'), p = d.createElement('div'), h = '<div class="sheet" style="padding:12px 0 24px;-webkit-box-sizing:border-box;box-sizing:border-box">';
          if (old) old.parentNode.removeChild(old);
          for (var i = 1; i <= 150; i++) h += '<div class="btn block">Line ' + i + '</div>';
          p.id = 'panel'; p.className = 'overlay'; p.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;background:#fff;padding:1.5rem 1.1rem;z-index:9';
          p.innerHTML = h + '</div>'; d.body.appendChild(p);
          w.KOS.sheet(p);
          return p.querySelector('.sheet');
        }
        function walk(name) {
          var s = sheet(), l = s.querySelectorAll('.btn'), r = s.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height * 0.8), n, was;
          function m(type, to) { var e = d.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, w, 1, x, to, x, to, false, false, false, false, 0, null); l[5].dispatchEvent(e); }
          function drag(by) { m('mousedown', y); m('mousemove', y + by); m('mouseup', y + by); }
          for (var round = 1; round < 3; round++) {
            for (n = 0; n < 90; n++) { was = s.scrollTop; drag(-200); if (s.scrollTop === was) break; }
            var under = Math.round(s.getBoundingClientRect().bottom - l[l.length - 1].getBoundingClientRect().bottom), foot = Math.round(s.kosBar.getBoundingClientRect().bottom - s.getBoundingClientRect().bottom);
            if (n < 3 || n === 90) said.push(name + ', round ' + round + ': ' + n + ' moves to its end');
            if (Math.abs(under - 24) > 1) said.push(name + ', round ' + round + ': ' + under + ' px under its last line, not its own 24');
            if (Math.abs(foot) > 1.5) said.push(name + ', round ' + round + ': its bar ends ' + foot + ' px from its foot');
            for (n = 0; n < 90; n++) { was = s.scrollTop; drag(200); if (s.scrollTop === was) break; }
            if (s.scrollTop) said.push(name + ', round ' + round + ': back at ' + s.scrollTop + ', not at its first line');
          }
          return s;
        }
        if (typeof own !== 'function') said.push('KOS.forgetsFoot is no function');
        else {
          var s = walk('this browser');
          if (!own() && s.style.minHeight) said.push('a box touched where nothing is forgotten: min-height ' + s.style.minHeight);
          w.KOS.forgetsFoot = function () { return true; };
          try { s = walk('the Kindle\u2019s way'); if (!/^[01]px$/.test(s.style.minHeight)) said.push('the box was not counted anew: its min-height is \u201C' + s.style.minHeight + '\u201D'); } finally { w.KOS.forgetsFoot = own; }
        }
        var p = d.getElementById('panel'); if (p) p.parentNode.removeChild(p);
        w.kosFoot = said.join('; ') || 'as it should';
      })
      .fok(function (d, w) { return w.kosFoot === 'as it should' || w.kosFoot; }, 'its last line stands 24 px over the sheet\u2019s edge, each time');
  });

  T('A sheet longer than the screen scrolls; with room again it stands as before', function (t) {
    var K = ST.kit;
    t.openApp(TEST_APP, function () { return allIn(); }, 15000)
      .fdo('a sheet with two hundred lines', function (d, w) {
        // (with white of its own above its first line and under its last: the Kindle's browser left the second out)
        var p = d.createElement('div'), h = '<div class="sheet" style="padding:12px 0 24px;-webkit-box-sizing:border-box;box-sizing:border-box">'; // (its size with its padding, as kos-app.css gives every box)
        for (var i = 1; i <= 200; i++) h += '<div class="btn block">Line ' + i + '</div>';
        p.id = 'panel'; p.className = 'overlay'; p.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;background:#fff;padding:1.5rem 1.1rem;z-index:9';
        p.innerHTML = h + '</div>'; d.body.appendChild(p);
        w.KOS.sheet(p);
      })
      .fok(function (d) {
        var s = d.querySelector('#panel .sheet'), r = s.getBoundingClientRect(), H = d.defaultView.innerHeight;
        return s.kosBar && s.kosBar.offsetHeight > 20 && Math.abs(r.top - (H - r.bottom)) <= 2 || 'from ' + r.top + ' to ' + r.bottom + ' of ' + H;
      }, 'as far from the top as from the foot, with a bar')
      .fdo('a finger moves it, and is no tap on the line it ends on', function (d, w) {
        var s = d.querySelector('#panel .sheet'), l = s.querySelectorAll('.btn'), r = s.getBoundingClientRect(), y = Math.round(r.top + r.height * 0.8), x = Math.round(r.left + r.width / 2), taps = 0;
        function m(type, to, el) { var e = d.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, w, 1, x, to, x, to, false, false, false, false, 0, null); (el || l[5]).dispatchEvent(e); }
        s.addEventListener('click', function () { taps++; }, false);
        var said = [];
        m('mousedown', y); m('mousemove', y - 6); if (s.scrollTop) said.push('6 px moved it');
        m('mousemove', y - 120); m('mousemove', y - 200); m('mouseup', y - 200); m('click', y - 200);
        if (Math.abs(s.scrollTop - 200) > 1) said.push('200 px moved it ' + s.scrollTop);
        if (taps) said.push('the finger’s lift was a tap');
        if (s.kosBar.getBoundingClientRect().top - s.getBoundingClientRect().top < 4) said.push('its bar stayed at the top');
        m('mousemove', y - 400); if (Math.abs(s.scrollTop - 200) > 1) said.push('it moved with no finger on it');
        var e = d.createEvent('Event'); e.initEvent('mousewheel', true, true); e.wheelDelta = -120; s.dispatchEvent(e);
        if (Math.abs(s.scrollTop - 320) > 1) said.push('the wheel moved it to ' + s.scrollTop);
        m('mousedown', y); m('mousemove', y + 9999); m('mouseup', y + 9999); if (s.scrollTop) said.push('it didn’t go back to its beginning: ' + s.scrollTop);
        m('mousedown', y); m('mousemove', y - 99999); m('mouseup', y - 99999); if (Math.abs(s.scrollTop - (s.scrollHeight - s.clientHeight)) > 1) said.push('its last line isn’t reached: at ' + s.scrollTop + ' of ' + s.scrollHeight + ' - ' + s.clientHeight + ', the last line ends ' + Math.round(l[l.length - 1].getBoundingClientRect().bottom - s.getBoundingClientRect().bottom) + ' px under its foot');
        // (the white under its last line is the sheet's own: on the Kindle the last line stood on the sheet's edge, found by its run of 27 Dec 2026)
        var cs = w.getComputedStyle(s), under = s.getBoundingClientRect().bottom - l[l.length - 1].getBoundingClientRect().bottom, own = (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
        if (Math.abs(under - own) > 1) said.push('under its last line stand ' + Math.round(under * 10) / 10 + ' px, not the sheet’s own ' + Math.round(own * 10) / 10);
        var foot = s.kosBar.getBoundingClientRect().bottom - (s.getBoundingClientRect().bottom - (parseFloat(cs.borderBottomWidth) || 0));
        if (Math.abs(foot) > 1.5) said.push('at the end its bar ends ' + Math.round(foot * 10) / 10 + ' px from the sheet’s foot (' + s.kosBar.style.cssText + ')');
        w.kosMoved = said.join('; ') || 'as it should';
      })
      .fok(function (d, w) { return w.kosMoved === 'as it should' || w.kosMoved; }, 'it follows the finger');
    // page by page: a swipe turns a screenful, on whole rows
    K.save(t, [], ['scrollMode']);
    K.set(t, { scrollMode: 'pages' });
    t.wait(200)
      .fdo('page by page', function (d, w) {
        var s = d.querySelector('#panel .sheet'), rows = '', said = [], n = 0, was = -1;
        for (var i = 1; i <= 90; i++) rows += '<tr><td style="padding:' + (0.3 + i % 3 * 0.2) + 'rem 0">Move ' + i + '</td></tr>';
        s.innerHTML = '<table>' + rows + '</table>';
        w.KOS.sheet(d.getElementById('panel'));
        var l = s.querySelectorAll('tr'), r = s.getBoundingClientRect(), y = Math.round(r.top + r.height / 2), x = Math.round(r.left + 60);
        function m(type, to) { var e = d.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, w, 1, x, to, x, to, false, false, false, false, 0, null); l[3].dispatchEvent(e); }
        function swipe(by) { m('mousedown', y); m('mousemove', y + by); m('mouseup', y + by); }
        function firstRow() { var top = s.getBoundingClientRect().top; for (var i = 0; i < l.length; i++) { var q = l[i].getBoundingClientRect(); if (q.bottom > top + 1) return q.top - top; } }
        swipe(-20); if (s.scrollTop) said.push('20 px turned a page');
        while (s.scrollTop !== was && ++n < 99) {
          was = s.scrollTop; swipe(-90);
          var end = s.scrollTop >= s.scrollHeight - s.clientHeight - 1;
          if (!end && Math.abs(firstRow()) > 1) said.push('page ' + (n + 1) + ' begins ' + Math.round(firstRow()) + ' px into a row');
        }
        if (n < 3 || s.scrollTop < s.scrollHeight - s.clientHeight - 1) said.push(n + ' pages, and not at the end');
        was = -1; n = 0;
        while (s.scrollTop !== was && ++n < 99) { was = s.scrollTop; swipe(90); }
        if (s.scrollTop) said.push('it doesn’t go back to the first page');
        w.kosMoved = said.join('; ') || 'as it should';
      })
      .fok(function (d, w) { return w.kosMoved === 'as it should' || w.kosMoved; }, 'whole rows, to the end and back');
    K.set(t, { scrollMode: 'finger' });
    t.fdo('two hundred lines become three', function (d, w) {
        var s = d.querySelector('#panel .sheet');
        s.innerHTML = '<div class="btn block">One</div><div class="btn block">Two</div><div class="btn block">Three</div>';
        w.KOS.sheet(d.getElementById('panel'));
      })
      .fok(function (d) { var p = d.getElementById('panel'), s = p.querySelector('.sheet'); return !/close/.test(p.className) && s.scrollHeight <= s.clientHeight + 1 && s.kosBar.offsetHeight === 0 || p.className + ', bar ' + s.kosBar.offsetHeight; }, 'no bar, nothing closer');
  });
})();

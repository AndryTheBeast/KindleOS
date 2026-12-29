/* Odd hands: what a hand can do that nobody planned (docs/BREAK-IT.md, lines
 * 1 to 28, 36, 38 to 42 and 76 to 79). Buttons pressed twice, names of 300
 * letters, a page left half written, thousands of things and none at all,
 * settings nobody would write, a book of one word. Each test goes through
 * every app it applies to and says at its end which ones were wrong. */
(function () {
  'use strict';
  if (!window.ST || !ST.kit || !ST.mf || !ST.daily || !ST.words) return;
  var U = KOS.util, ui = KOS.ui, S = KOS.settings, K = ST.kit, D = ST.daily, MF = ST.mf, W = ST.words, SK = ST.storeKit;
  var bad = [], errs = 0;
  function T(name, fn, o) {
    ST.test('Odd hands', name, function (t) {
      ST.sa.adult(t);
      t['do']('nothing wrong yet', function () { bad = []; errs = K.errors.length; });
      fn(t);
      // what was wrong is said once, for all the apps together
      t['do']('no error on the way', function () { U.each(K.errors.slice(errs, errs + 3), function (e) { bad.push('an error was thrown: ' + e); }); });
      t.ok(function () { return !bad.length || bad.join('; '); }, 'as it should be, everywhere');
    }, o);
  }
  // notes what is wrong and goes on: one app's fault doesn't hide another's
  function look(t, where, fn) {
    return t.step('look: ' + where, function (done) {
      var end = Date.now() + 2500;
      (function again() {
        var r;
        try { r = fn(); } catch (e) { r = e.message; }
        if (r === true) return done();
        if (Date.now() < end) return setTimeout(again, 150);
        bad.push(where + ': ' + (r || 'no'));
        done();
      })();
    });
  }
  function now() { return KOS.shell.current || 'home'; } // the app on the screen
  function mid(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function at(x, y) { return document.elementFromPoint(Math.max(1, Math.min(window.innerWidth - 2, x)), Math.max(1, Math.min(window.innerHeight - 2, y))); }
  // a finger as the Kindle sends it: a mouse pressed and let go on whatever
  // is at that place by then; a click only where both were the same
  function press(x, y) {
    var el = at(x, y), up;
    ST.lastAction = Date.now();
    if (!el) return;
    ST.mouse(el, 'mousemove', x, y);
    ST.mouse(el, 'mousedown', x, y);
    up = at(x, y);
    if (!up) return;
    ST.mouse(up, 'mouseup', x, y);
    if (up === el) ST.mouse(up, 'click', x, y);
  }
  // brings a control to where a finger can get at it
  function seen(target) {
    var el = ST['find'](target);
    if (!el) return null;
    var p = mid(el), on = at(p[0], p[1]);
    if (!on || (on !== el && !el.contains(on) && !on.contains(el))) el.scrollIntoView(false);
    return el;
  }
  // two presses at one place, `gap` ms apart
  function twice(t, target, gap) {
    return t.until(function () { return !!seen(target); }, 'there is a “' + (target.text || target) + '”').wait(120)
      .step('two quick taps on ' + (target.text || target), function (done) {
        var p = mid(seen(target));
        press(p[0], p[1]);
        setTimeout(function () { press(p[0], p[1]); setTimeout(done, 700); }, gap || 0);
      });
  }
  function kvNow(app, key, cb) { KOS.get('/api/kv/' + app + '/' + key, function (e, v) { cb(e ? null : v); }); }
  // the kernel's own copy, judged by fn(list): true, or what is wrong
  function kept(t, where, k, fn) {
    var a = k.split('/');
    return t.step('kept: ' + where, function (done) {
      var end = Date.now() + 10000; // (a busy PC writes late)
      (function again() {
        kvNow(a[0], a[1], function (v) {
          var r;
          try { r = fn(v || []); } catch (e) { r = e.message; }
          if (r === true) return done();
          if (Date.now() < end) return setTimeout(again, 250);
          bad.push(where + ': ' + (r || 'not kept') + (localStorage.getItem('kos.kv.' + a[0] + '.' + a[1]) !== JSON.stringify(v) ? ' (the page has more than the kernel)' : ''));
          done();
        });
      })();
    });
  }
  // the row of that name, whatever the app draws it with
  function rowsNamed(n) { return K.all('#view .page .r-title, #view .page .hb-name').filter(function (x) { return x.offsetWidth && ST.norm(x.textContent) === n; }); }
  function tapName(t, n) { return t.until(function () { return rowsNamed(n).length > 0; }, 'there is a row “' + n + '”')['do']('tap ' + n, function () { rowsNamed(n)[0].click(); }); }
  function toastNow() { var e = document.getElementById('toast'); return e && e.style.display !== 'none' ? ST.norm(e.textContent) : ''; }
  function noToast(t) { return t['do']('no message', function () { var e = document.getElementById('toast'); if (e) e.style.display = 'none'; ST.toasts.length = 0; }); }
  // what a dialog that stays says is wrong with the answer in it, or ''
  function wrongNow() { var l = K.all('#overlay .dialog p.wrong'); return l.length ? ST.norm(l[l.length - 1].textContent) : ''; }
  // said in a message, or in the dialog that asked
  function said(re) { for (var i = 0; i < ST.toasts.length; i++) if (re.test(ST.toasts[i].text)) return true; return re.test(wrongNow()); }
  // a refused answer: the dialog says why, stays, and still holds what was typed
  function refused(re, typed) {
    var l = K.all('#overlay .dialog input, #overlay .dialog textarea'), f = l[l.length - 1];
    if (!re.test(wrongNow())) return 'the dialog says “' + wrongNow() + '”, a message “' + toastNow() + '”';
    if (!f) return 'the field is gone';
    return f.value === typed || 'the field holds “' + f.value.slice(0, 40) + '”';
  }
  function clean(t, what) {
    return t['do'](what || 'Home', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); KOS.shell.home(); }).wait(150);
  }
  // no part of the page reaches past its sides; what is too long for its
  // place ends with …, wherever it is cut
  function inside() {
    var l = ST.layer(), bs = l.querySelectorAll('button, .row, .r-title, .hb-name, h2, .bar-t, .chip, .card'), W1 = window.innerWidth + 1;
    if (document.documentElement.scrollWidth > W1) return 'the page is ' + document.documentElement.scrollWidth + ' wide';
    for (var i = 0; i < bs.length; i++) {
      var r = bs[i].getBoundingClientRect(), dots = false;
      if (!r.width || r.right <= W1 && r.left >= -1) continue;
      for (var n = bs[i]; n && n !== l.parentNode && n.nodeType === 1 && !dots; n = n.parentNode) {
        var cs = window.getComputedStyle(n);
        dots = cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && n.getBoundingClientRect().right <= W1;
      }
      if (!dots) return '“' + ST.norm(bs[i].textContent || bs[i].getAttribute('aria-label')).slice(0, 14) + '…” (' + (bs[i].className || bs[i].tagName) + ') goes from ' + Math.round(r.left) + ' to ' + Math.round(r.right) + ' of ' + window.innerWidth;
    }
    return true;
  }

  // Everything that is made on a page with a name and a button: the app, its
  // list, the way there, the name's field, what else it needs, its button and
  // what it says to nobody's name.
  var MAKERS = [
    { app: 'todo', what: 'task', key: 'items', field: 'text', open: ['New task'], name: 'What needs doing?', save: 'Add task', says: /Give the task a name/ },
    { app: 'calendar', what: 'event', key: 'events', field: 'title', open: ['New event'], name: 'What\u2019s happening?', more: function (t) { t.tap('switch All day'); }, save: 'Add event', says: /Give the event a title/ },
    { app: 'habits', what: 'habit', key: 'items', field: 'name', open: ['New habit'], name: 'e.g. Read 20 pages', save: 'Add habit', says: /Give the habit a name/ },
    { app: 'wallet', what: 'pass', key: 'items', field: 'name', open: ['New pass'], name: 'e.g. Concert ticket', more: function (t) { t.type('The text or link in the code', 'ST-1'); }, save: 'Add pass', says: /Give the pass a name/ },
    { app: 'cook', what: 'recipe', key: 'recipes', field: 'title', open: ['Add a recipe', 'Type or paste it'], name: 'e.g. Tomato soup', more: function (t) { t.type('A step per line or paragraph', 'Stir'); }, save: 'Add recipe', says: /Give the recipe a name/ },
    { app: 'cards', what: 'pasted deck', key: 'decks', field: 'name', open: ['New deck', 'Paste a list of cards'], name: 'e.g. Spanish verbs', more: function (t) { t.type('Cards', 'uno, one\ndos, two'); }, save: 'Make deck', says: /Give the deck a name/ }
  ];
  var KEYS = ['notes/items', 'todo/items', 'todo/lists', 'calendar/events', 'habits/items', 'wallet/items', 'cook/recipes', 'cards/decks', 'journal/entries', 'bin/items'];
  function empty(t, keys) {
    U.each(keys || KEYS, function (k) { var a = k.split('/'); K.put(t, a[0], a[1], k === 'journal/entries' ? {} : k === 'todo/lists' ? ['Personal'] : []); });
    return t;
  }
  function openMaker(t, m) {
    t.launch(m.app);
    U.each(m.open, function (x) { t.tap(x); });
    return t.until(function () { return !!ST.layer().querySelector('input, textarea'); }, 'the page for a new ' + m.what);
  }
  function names(l, m) { return (l || []).map(function (x) { return x && x[m.field]; }); }

  // rows and results made here: data, one control each
  U.each(['notes', 'todo', 'calendar', 'habits', 'wallet', 'cook', 'cards', 'files', 'clock', 'journal', 'sketch', 'library'], function (a) { ST.alike(a, /^OH /, 'something the Odd hands made'); });

  // ------------------------------------------------------------ fingers

  T('Two quick taps on the button that keeps it, in every app: one thing is made', function (t) {
    K.save(t, KEYS);
    empty(t);
    U.each(MAKERS, function (m, i) {
      openMaker(t, m).type(m.name, 'OH twice');
      if (m.more) m.more(t);
      twice(t, m.save, i % 2 ? 0 : 130);
      kept(t, 'two taps on ' + m.save, m.app + '/' + m.key, function (l) { return l.length === 1 && l[0][m.field] === 'OH twice' || l.length + ' made: ' + names(l, m).join(', '); });
      clean(t);
    });
    // and on the ones that are not on such a page
    t.launch('todo').type('Add a task…', 'OH adder');
    twice(t, 'Add', 130);
    kept(t, 'two taps on + beside Add a task', 'todo/items', function (l) { return l.length === 2 || l.length + ' tasks, not 2'; });
    K.put(t, 'cards', 'decks', []);
    t.launch('cards').tap('New deck').tap('Make one card by card').type('Name', 'OH empty deck');
    twice(t, 'Make deck', 0);
    kept(t, 'two taps on Make deck in the dialog', 'cards/decks', function (l) { return l.length === 1 || l.length + ' decks, not 1'; });
    clean(t);
    K.restore(t);
  });

  T('Two quick taps on Delete, Create and Install: once, and nothing else goes', function (t) {
    var posts = 0, real = KOS.post, names3 = ['OH one', 'OH two', 'OH three'];
    K.save(t, KEYS);
    K.put(t, 'bin', 'items', []); // (what other tests threw away isn't counted)
    K.put(t, 'todo', 'items', names3.map(function (n, i) { return { id: 'oh' + i, text: n, done: false, due: '', priority: 0, list: 'Personal', notes: '', created: i }; }));
    K.put(t, 'wallet', 'items', names3.map(function (n, i) { return { id: 'oh' + i, name: n, kind: 'text', code: '1' + i, note: '', until: '', created: i }; }));
    K.put(t, 'notes', 'items', names3.map(function (n, i) { return { id: 'oh' + i, title: n, body: 'x', pinned: false, tags: [], created: i, updated: i }; }));
    t.launch('todo').tap('OH two').tap('Delete');
    twice(t, 'Delete', 130);
    kept(t, 'two taps on Delete (task)', 'todo/items', function (l) { return names(l, { field: 'text' }).join() === 'OH one,OH three' || names(l, { field: 'text' }).join(); });
    t.launch('notes').tap('OH two').tap('More').tap('Delete note');
    twice(t, 'Delete', 0);
    kept(t, 'two taps on Delete (note)', 'notes/items', function (l) { return names(l, { field: 'title' }).sort().join() === 'OH one,OH three' || names(l, { field: 'title' }).join(); });
    t.launch('wallet').tap('OH two').tap('Edit').tap('Delete');
    twice(t, 'Delete', 130);
    kept(t, 'two taps on Delete (pass)', 'wallet/items', function (l) { return names(l, { field: 'name' }).join() === 'OH one,OH three' || names(l, { field: 'name' }).join(); });
    kept(t, 'the bin', 'bin/items', function (l) { return l.length === 3 || l.length + ' in Recently deleted, not 3'; });
    // a folder: one asked for, no message that it is there already
    t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents')
      .tap('New').tap('New folder').type('Folder name', 'OH folder')
      ['do']('count what is asked of the kernel', function () { posts = 0; KOS.post = function (p) { if (/mkdir|install/.test(p)) posts++; return real.apply(KOS, arguments); }; });
    twice(t, 'Create', 0);
    look(t, 'two taps on Create (folder)', function () { return posts === 1 && !ui.hasOverlay() || posts + ' folders asked for; ' + ST.textIn().slice(0, 60); });
    MF.remove(t, 'documents/OH folder');
    // an app from the Store: asked for once (its answer is a stand-in)
    t['do']('the Store answers slowly', function () { posts = 0; KOS.post = function (p, d, cb) { if (/store\/install/.test(p)) { posts++; setTimeout(function () { cb(new Error('not now')); }, 900); return null; } return real.apply(KOS, arguments); }; });
    K.fake(t, '/api/store/installed', null, []);
    t.launch('store', { app: 'com.andrythebeast.minesweeper' }).until(function () { return !!ST['find'](/^Install · /); }, 'an app to install', 15000);
    twice(t, /^Install · /, 130);
    t.wait(900);
    K.unfake(t);
    look(t, 'two taps on Install', function () { return posts === 1 || posts + ' installs asked for'; });
    t['do']('the real kernel again', function () { KOS.post = real; });
    clean(t);
    K.restore(t);
  });

  T('A double tap that opens or closes a page doesn’t press what has just come under the finger', function (t) {
    var many = [];
    for (var i = 0; i < 40; i++) many.push({ id: 'oh' + i, text: 'OH task ' + (i + 1), done: false, due: '', priority: 0, list: 'Personal', notes: '', created: i });
    K.save(t, KEYS, ['homeLayout', 'homeCategory']);
    empty(t);
    K.put(t, 'todo', 'items', many);
    K.put(t, 'notes', 'items', many.map(function (x, n) { return { id: x.id, title: 'OH note ' + (n + 1), body: 'words', pinned: false, tags: [], created: n, updated: n }; }));
    // Save, then the list comes back with a task under the finger
    t.launch('todo').tap('New task').type('What needs doing?', 'OH the last');
    twice(t, 'Add task', 130);
    look(t, 'Add task in To-Do, tapped twice', function () { return K.titles().length > 5 && !ui.hasOverlay() || 'opened what was under it: ' + ST.textIn().slice(0, 50) + tapNote(); });
    kept(t, 'Add task in To-Do, tapped twice', 'todo/items', function (l) { var d = l.filter(function (x) { return x.done; }); return !d.length || '“' + d[0].text + '” was ticked off by the second tap'; });
    // + opens the editor: the second tap falls on the editor's own corner
    t.launch('notes');
    twice(t, 'New note', 130);
    look(t, 'New note, tapped twice', function () { return !ui.hasOverlay() || 'the menu that is in the same corner opened: ' + ST.textIn().slice(0, 40); });
    clean(t);
    // a row: the second tap falls on the page it opened
    t.launch('notes');
    twice(t, 'OH note 3', 130);
    look(t, 'a note, tapped twice', function () { return !ui.hasOverlay() && now() === 'notes' && ST.layer().textContent.indexOf('OH note 3') > -1 || 'the second tap opened ' + ST.textIn().slice(0, 50); });
    clean(t);
    // an app on Home: the second tap falls on the app
    K.set(t, { homeLayout: 'list', homeCategory: 'all' });
    U.each(['Notes', 'To-Do'], function (n) {
      t.home();
      twice(t, n, 130);
      look(t, n + ' on Home, tapped twice', function () {
        if (now() !== (n === 'Notes' ? 'notes' : 'todo')) return 'it is ' + now();
        return ST.layer().querySelectorAll('.r-title').length > 10 && !ui.hasOverlay() || 'the second tap opened what was under it: ' + ST.textIn().slice(0, 50);
      });
      kept(t, n + ' on Home, tapped twice', 'todo/items', function (l) { var d = l.filter(function (x) { return x.done; }); return !d.length || '“' + d[0].text + '” was ticked off by the second tap'; });
    });
    // a dialog's button, with the page behind it
    t.launch('todo').tap('OH task 1').tap('Delete');
    twice(t, 'Cancel', 130);
    look(t, 'Cancel in a dialog, tapped twice', function () { return !ui.hasOverlay() && D.bar().indexOf('Edit task') === 0 || ST.textIn().slice(0, 50); });
    clean(t);
    K.restore(t);
  });

  // The Kindle's own whole run found it (28 Dec 2026): there the test above opened the task, the menu and the
  // note under the finger. Drawing the new page takes the Kindle longer than the guard waited, and the second
  // tap, kept waiting meanwhile, came "too late" to be the second of two. Here the page is made that slow.
  var quickMoved = null; // ui.moved as it is, while the test below has a slow one in its place
  T('The same on a Kindle that needs longer to draw the new page than the guard waits: the second tap is still the second of two', function (t) {
    var many = [];
    for (var i = 0; i < 40; i++) many.push({ id: 'oh' + i, title: 'OH note ' + (i + 1), body: 'words', pinned: false, tags: [], created: i, updated: i });
    K.save(t, KEYS, ['homeLayout', 'homeCategory']);
    empty(t);
    K.put(t, 'notes', 'items', many);
    // an app on Home, in a list: where its row was, a note's row is when the app has opened
    K.set(t, { homeLayout: 'list', homeCategory: 'all' });
    var place = null;
    t.home()['do']('whatever moves the page takes 600 ms more, in the same turn', function () {
      quickMoved = ui.moved;
      ui.moved = function () { quickMoved.apply(ui, arguments); for (var end = Date.now() + 600; Date.now() < end;) { /* as the Kindle draws */ } };
    }).until(function () { return !!seen('Notes'); }, 'the app to tap')['do']('where the finger is', function () { place = mid(seen('Notes')); });
    twice(t, 'Notes', 130);
    look(t, 'Notes on Home, tapped twice, slowly drawn', function () {
      if (now() !== 'notes') return 'it is ' + now();
      return ST.layer().querySelectorAll('.r-title').length > 10 && !ui.hasOverlay() || 'the second tap opened what was under it: ' + ST.textIn().slice(0, 50);
    });
    // and a tap that comes when the page has been there for a while is a tap of its own
    t.wait(700).ok(function () { return !ui.secondTap({ clientX: place[0], clientY: place[1] }) || 'a tap in the same place a second later is still taken for the second of two'; }, 'a later tap there is one of its own')
      ['do']('as fast as it is', function () { ui.moved = quickMoved; quickMoved = null; });
    clean(t);
    K.restore(t);
  }, { after: function () { if (quickMoved) { ui.moved = quickMoved; quickMoved = null; } } });

  // The Kindle once more, the same evening, with a guard that counted from the first turn after the move:
  // “Add task in To-Do, tapped twice: opened what was under it: Edit task”. A page is not done in the turn
  // that moved it: its rows are drawn, its words measured and the screen painted in the turns that follow,
  // and those came after the guard's own turn. Here they take 600 ms, twice over.
  function tapNote() { // what the guard knew when the last tap with a place came (ui.tapSeen)
    var s = ui.tapSeen && ui.tapSeen();
    return s ? ' (the last tap came ' + s.sinceTap + ' ms after the one before, ' + s.sinceMove + ' ms after the page moved' + (s.free < 0 ? ', and the page had not come to rest' : ', the page at rest for ' + s.free + ' ms') + '; taken for the second of two: ' + (s.second ? 'yes' : 'no') + ')' : '';
  }
  T('And on a Kindle that goes on working in the turns after the move: Add task tapped twice opens no task, an app’s row no note', function (t) {
    var many = [], place = null;
    for (var i = 0; i < 40; i++) many.push({ id: 'oh' + i, text: 'OH task ' + (i + 1), done: false, due: '', priority: 0, list: 'Personal', notes: '', created: i });
    K.save(t, KEYS, ['homeLayout', 'homeCategory']);
    empty(t);
    K.put(t, 'todo', 'items', many);
    K.put(t, 'notes', 'items', many.map(function (x, n) { return { id: x.id, title: 'OH note ' + (n + 1), body: 'words', pinned: false, tags: [], created: n, updated: n }; }));
    function slow() {
      quickMoved = ui.moved;
      ui.moved = function () {
        quickMoved.apply(ui, arguments);
        setTimeout(function () { for (var end = Date.now() + 600; Date.now() < end;) { /* the rows */ } }, 0);
        setTimeout(function () { for (var end = Date.now() + 600; Date.now() < end;) { /* the words, the paint */ } }, 20);
      };
    }
    function quick() { if (quickMoved) { ui.moved = quickMoved; quickMoved = null; } }
    t.launch('todo').tap('New task').type('What needs doing?', 'OH the last')['do']('the turns after whatever moves the page take 600 ms each', slow);
    twice(t, 'Add task', 130);
    look(t, 'Add task in To-Do, tapped twice, the page at work after it', function () { return K.titles().length > 5 && !ui.hasOverlay() || 'opened what was under it: ' + ST.textIn().slice(0, 50) + tapNote(); });
    kept(t, 'Add task in To-Do, tapped twice, the page at work after it', 'todo/items', function (l) { var d = l.filter(function (x) { return x.done; }); return !d.length || '“' + d[0].text + '” was ticked off by the second tap'; });
    t['do']('as fast as it is', quick);
    clean(t);
    // an app whose list comes a moment after the app (its notes are asked of the kernel first): the page was
    // free in between, and the second tap had waited through the drawing all the same
    K.set(t, { homeLayout: 'list', homeCategory: 'all' });
    t.home().until(function () { return !!seen('Notes'); }, 'the app to tap')['do']('where the finger is', function () { place = mid(seen('Notes')); })['do']('slow again', slow);
    twice(t, 'Notes', 130);
    look(t, 'Notes on Home, tapped twice, the page at work after it', function () {
      if (now() !== 'notes') return 'it is ' + now();
      return ST.layer().querySelectorAll('.r-title').length > 10 && !ui.hasOverlay() || 'the second tap opened what was under it: ' + ST.textIn().slice(0, 50) + tapNote();
    });
    // and it ends: when the page has been at rest for a while, a tap there is a tap of its own
    t.wait(900).ok(function () { return !ui.secondTap({ clientX: place[0], clientY: place[1] }) || 'a tap in the same place, with the page long at rest, is still taken for the second of two'; }, 'a later tap there is one of its own')
      ['do']('as fast as it is', quick);
    clean(t);
    K.restore(t);
  }, { after: function () { if (quickMoved) { ui.moved = quickMoved; quickMoved = null; } } });

  T('An app’s icon twice, two icons at once: one app opens and one Back leaves it; Back thirty times ends Home', function (t) {
    var ids = ['clock', 'calculator', 'weather', 'files', 'journal', 'sketch'];
    U.each(ids, function (id, i) {
      var n = KOS.apps.get(id).name;
      t.home();
      twice(t, n, 0);
      look(t, n + ' twice', function () { return now() === id || 'it is ' + now(); });
      t.back();
      look(t, 'one Back from ' + n, function () { return now() === 'home' || 'still in ' + now(); });
      // this icon and the next, in the same moment
      var other = ids[(i + 1) % ids.length], m = KOS.apps.get(other).name;
      t.home().step(n + ' and ' + m + ' at once', function (done) {
        var a = ST['find'](n), b = ST['find'](m);
        a.click(); b.click();
        setTimeout(done, 700);
      });
      look(t, n + ' and ' + m + ' at once', function () { return now() === id || now() === other || 'it is ' + now(); });
      t.back();
      look(t, 'one Back from ' + n + ' and ' + m, function () { return now() === 'home' || 'still in ' + now(); });
    });
    // deep in, then Back thirty times as fast as a hand can
    U.each([['settings', { section: 'display' }], ['clock', { tab: 'world' }], ['files', { path: 'documents' }], ['store', {}]], function (a) {
      t.launch(a[0], a[1])['do']('Find over it, a note over that', function () { KOS.shell.openFind(); })
        .wait(200).step('Back thirty times', function (done) {
          var i = 0;
          (function go() {
            var b = document.querySelector('#silk [aria-label="Back"]');
            if (b) b.click(); else KOS.shell.back();
            if (++i < 30) return setTimeout(go, 15);
            setTimeout(done, 400);
          })();
        });
      look(t, 'thirty Backs from ' + a[0], function () { return now() === 'home' && !ui.hasOverlay() && K.vis(K.one('#view .home, #view .app')) !== false || 'it is ' + now(); });
    });
    clean(t);
  });

  T('Home with a dialog, a sheet, a menu, the keyboard or a full-screen view open: nothing is left over it', function (t) {
    K.save(t, KEYS, ['focus.dnd']);
    empty(t);
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH note', body: 'river', pinned: false, tags: [], created: 1, updated: 1 }]);
    var OPEN = [
      ['a dialog', function () { t.launch('files').tap('New').tap('New folder'); }],
      ['a dialog over a sheet', function () { t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'its files').tap('Options').tap('Info'); }, true],
      ['a menu', function () { t.launch('todo').tap('Filter'); }],
      ['the calendar’s month', function () { t.launch('calendar').tap('New event')['do']('its day', function () { ST.pickField('Date').click(); }); }, true],
      ['the keyboard', function () { t.launch('notes').tap('New note').type('Title', 'OH half', { keep: true }); }],
      ['quick settings', function () { t.launch('clock').tap(ST.sa.stat); }],
      ['the notifications', function () { t.launch('clock')['do']('open them', function () { KOS.shell.openNotify(); }); }, true],
      ['Find with the keyboard', function () { t.launch('clock')['do']('Find', function () { KOS.shell.openFind(); }).wait(300); }, true],
      ['held words', function () { t.launch('notes', { id: 'oh1', only: true }).until(function () { return ST.layer().textContent.indexOf('river') > -1; }, 'the note'); W.hold(t, function () { return ST.layer().querySelector('.body'); }, 'river'); W.shows(t, 'river'); }, true],
      ['a PIN pad', function () { t.launch('settings', { section: 'kids' })['do']('the pad', function () { ui.pinPad({ title: 'OH' }, function () {}); }); }],
      ['three dialogs, one over another', function () { t.launch('clock')['do']('three', function () { ui.alert('OH 1', 'x'); ui.confirm('OH 2', 'y', 'OK', function () { throw new Error('nobody said OK'); }); ui.prompt('OH 3', {}, function () { throw new Error('nobody said OK'); }); }).wait(800); }],
      ['a question, a field and a sheet', function () { t.launch('clock')['do']('three', function () { ui.confirm('OH 2', 'y', 'OK', function () { throw new Error('nobody said OK'); }); ui.prompt('OH 3', {}, function () { throw new Error('nobody said OK'); }); ui.sheet('OH 4', function () {}); }).wait(200); }, true]
    ];
    U.each(OPEN, function (o) {
      o[1]();
      // the finger goes to Home in the bar. What lies over the bar is put away
      // first, as a hand does it: the keyboard with its own key, a sheet with a
      // tap beside it (a dialog leaves the bar free: the first tap there only
      // puts the dialog away). Or it swipes up from the bar: KOS.shell.home().
      t.step('Home, with ' + o[0] + ' open', function (done) {
        var n = 0, had = [];
        if (o[2]) { KOS.shell.home(); return setTimeout(done, 500); }
        function tapOnce() {
          // (the bar isn’t there while the keyboard is: its place is taken anew)
          var hide = KOS.keyboard.shown() && document.querySelector('#kbd [aria-label="Hide the keyboard"]'), p = mid(document.querySelector('#silk [aria-label="Home"]')), e = at(p[0], p[1]);
          if (hide) { var q = mid(hide); had.push('Hide'); return press(q[0], q[1]); }
          for (var x = e; x; x = x.parentNode) {
            if (x.className && / ?(sheet|dialog)( |$)/.test(x.className)) { had.push('beside'); return press(window.innerWidth / 2, Math.max(4, x.getBoundingClientRect().top / 2)); }
          }
          had.push('Home');
          press(p[0], p[1]);
        }
        (function go() {
          tapOnce();
          setTimeout(function () {
            if (now() === 'home' && !ui.hasOverlay()) return done();
            if (++n < 8) return setTimeout(go, 500);
            bad.push(o[0] + ': eight taps (' + had.join(', ') + ') didn’t get Home');
            done();
          }, 350);
        })();
      });
      look(t, o[0], function () {
        if (now() !== 'home') return 'it is ' + now();
        if (ui.hasOverlay() || K.all('#overlay > *').length) return 'something is over Home';
        if (KOS.keyboard.shown()) return 'the keyboard is still there';
        if (document.querySelector('.wd-m, .wd-pop, .wd-h')) return 'the marks of the held word are still there';
        var c = at(window.innerWidth / 2, window.innerHeight / 2);
        return !!c && document.getElementById('view').contains(c) || 'a finger on Home hits ' + (c && c.className);
      });
    });
    K.restore(t);
  });

  T('The same app from Find, a notification and the bar while it is open: what was asked for shows, and Back passes no copies', function (t) {
    var today = null;
    K.save(t, KEYS);
    empty(t);
    t['do']('today', function () { today = D.ymd(0); });
    t.step('two tasks', function (done) { KOS.kv('todo').put('items', [
      { id: 'oh1', text: 'OH first', done: false, due: D.ymd(0), priority: 0, list: 'Personal', notes: '', created: 1 },
      { id: 'oh2', text: 'OH second', done: false, due: D.ymd(0), priority: 0, list: 'Personal', notes: '', created: 2 }], function () { done(); }); });
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH note one', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }, { id: 'oh2', title: 'OH note two', body: 'y', pinned: false, tags: [], created: 2, updated: 2 }]);
    t.launch('todo');
    U.each(['OH first', 'OH second', 'OH first'], function (n) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', n).tap(n)
        .until(function () { var f = ST.layer().querySelector('input'); return now() === 'todo' && f && f.value === n || ST.textIn().slice(0, 60); }, n + ' is open');
    });
    U.each(['OH note one', 'OH note two'], function (n) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', n).tap(n)
        .until(function () { return now() === 'notes' && ST.layer().textContent.indexOf(n) > -1; }, n + ' is open');
    });
    // the bar's own icon: the app from its first page
    t['do']('To-Do from the bar', function () {
      var l = document.querySelectorAll('#silk .sk-favs button');
      for (var i = 0; i < l.length; i++) if (l[i].getAttribute('aria-label') === 'To-Do') return void l[i].click();
      KOS.shell.launch('todo');
    }).until(function () { return now() === 'todo' && K.titles().indexOf('OH second') > -1; }, 'the list');
    t.back();
    look(t, 'one Back after the bar', function () { return now() === 'home' || 'it is ' + now() + ': ' + ST.textIn().slice(0, 50); });
    // a notification, twice
    t.launch('todo');
    U.each([1, 2], function () {
      t['do']('the notifications', function () { KOS.shell.openNotify(); }).until(function () { return !!K.row(/OH first|2 tasks|tasks? due/); }, 'the tasks are due')
        ['do']('open it', function () { K.row(/OH first|2 tasks|tasks? due/).click(); }).until(function () { return now() === 'todo'; }, 'To-Do');
    });
    t.step('Back until Home, counted', function (done) {
      var n = 0, last = '', same = 0;
      (function go() {
        if (now() === 'home') { if (n > 6) bad.push('after two notifications Back had to be tapped ' + n + ' times'); if (same) bad.push('Back showed the same page ' + (same + 1) + ' times'); return done(); }
        var seenNow = now() + ':' + ST.textIn().slice(0, 200);
        if (seenNow === last) same++;
        last = seenNow;
        if (++n > 20) { bad.push('twenty Backs didn’t get Home'); return done(); }
        KOS.shell.back();
        setTimeout(go, 200);
      })();
    });
    K.restore(t);
  });

  T('Second fingers, palms and corners: the page stays with the first finger, and nothing opens by itself', function (t) {
    function body() { var l = ST.layer().querySelectorAll('.body'); return l[l.length - 1]; }
    var y0 = 0, H = window.innerHeight, X = window.innerWidth;
    K.save(t, KEYS, ['scrollMode']);
    empty(t);
    K.put(t, 'notes', 'items', (function () { var l = []; for (var i = 0; i < 60; i++) l.push({ id: 'oh' + i, title: 'OH note ' + (i + 1), body: 'x', pinned: false, tags: [], created: i, updated: i }); return l; })());
    U.each(['finger', 'pages'], function (how) {
      K.set(t, { scrollMode: how });
      t.launch('notes').step('one finger drags, a second comes down on the way', function (done) {
        var b = body(), i;
        b.scrollTop = 0;
        ST.touch(b, 'touchstart', [X / 2, 600]);
        for (i = 1; i <= 6; i++) ST.touch(b, 'touchmove', [X / 2, 600 - i * 20]);
        y0 = b.scrollTop;
        ST.touch(b, 'touchstart', [X / 4, 300], [[X / 2, 480], [X / 4, 300]]);
        for (i = 1; i <= 6; i++) ST.touch(b, 'touchmove', [X / 4, 300 + i * 40], [[X / 2, 480], [X / 4, 300 + i * 40]]);
        ST.touch(b, 'touchend', [X / 4, 540], [[X / 2, 480]]);
        ST.touch(b, 'touchend', [X / 2, 480], []);
        setTimeout(done, 900);
      });
      look(t, 'a second finger, ' + how, function () { var y = body().scrollTop; return Math.abs(y - y0) < 60 || 'the page went from ' + y0 + ' to ' + y; });
      t['do']('two fingers from the start', function () {
        var b = body(), i;
        y0 = b.scrollTop;
        ST.touch(b, 'touchstart', [X / 2, 600], [[X / 2, 600], [X / 4, 600]]);
        for (i = 1; i <= 8; i++) ST.touch(b, 'touchmove', [X / 2, 600 - i * 40], [[X / 2, 600 - i * 40], [X / 4, 600 - i * 40]]);
        ST.touch(b, 'touchend', [X / 2, 280], []);
      }).wait(500);
      look(t, 'two fingers, ' + how, function () { return Math.abs(body().scrollTop - y0) < 60 && now() === 'notes' || 'the page went from ' + y0 + ' to ' + body().scrollTop; });
    });
    // a palm: a wide, slow touch that hardly moves, at every edge and corner
    // but the bar's buttons, and in the middle of an empty page
    t.launch('clock').step('a palm on every edge and corner', function (done) {
      var bar = document.getElementById('silk').getBoundingClientRect().top, spots = [], n = 0;
      U.each([1, X / 2, X - 2], function (x) { U.each([1, H / 2, bar - 3], function (y) { spots.push([x, y]); }); });
      (function next() {
        var p = spots.shift();
        if (!p) return done();
        var el = at(p[0], p[1]);
        n++;
        ST.touch(el, 'touchstart', p);
        ST.touch(el, 'touchmove', [p[0] + 6, p[1] + 5]);
        ST.touch(el, 'touchmove', [p[0] + 9, p[1] + 8]);
        ST.touch(el, 'touchend', [p[0] + 9, p[1] + 8]);
        ST.mouse(el, 'mousedown', p[0], p[1]);
        ST.mouse(el, 'mousemove', p[0] + 9, p[1] + 8);
        ST.mouse(el, 'mouseup', p[0] + 9, p[1] + 8);
        setTimeout(function () {
          if (now() !== 'clock' || ui.hasOverlay()) { bad.push('a palm at ' + Math.round(p[0]) + ', ' + Math.round(p[1]) + ' opened ' + now() + ' ' + ST.textIn().slice(0, 30)); KOS.shell.launch('clock'); }
          next();
        }, 90);
      })();
    });
    // a drag from the middle of the page towards each edge is no edge gesture
    t.step('swipes that begin in the middle', function (done) {
      var l = [[[X / 2, H * 0.6], [X / 2, 80]], [[X / 2, H * 0.4], [X / 2, H - 80]], [[X * 0.3, H / 2], [X - 40, H / 2]]], n = 0;
      (function next() {
        var g = l.shift();
        if (!g) return done();
        n++;
        var el = at(g[0][0], g[0][1]);
        ST.touch(el, 'touchstart', g[0]);
        for (var i = 1; i <= 8; i++) ST.touch(el, 'touchmove', [g[0][0] + (g[1][0] - g[0][0]) * i / 8, g[0][1] + (g[1][1] - g[0][1]) * i / 8]);
        ST.touch(el, 'touchend', g[1]);
        setTimeout(function () { if (now() !== 'clock' || ui.hasOverlay()) { bad.push('swipe ' + n + ' from the middle opened something'); KOS.shell.launch('clock'); } next(); }, 200);
      })();
    });
    K.restore(t);
  });

  T('A list dragged past its end and its beginning, over and over, stops there; a row tapped as the list reloads', function (t) {
    function body() { var l = ST.layer().querySelectorAll('.body'); return l[l.length - 1]; }
    var X = window.innerWidth, items = [], drawn = 0;
    for (var i = 0; i < 60; i++) items.push({ id: 'oh' + i, title: 'OH note ' + (i + 1), body: 'x', pinned: false, tags: [], created: i, updated: i });
    K.save(t, KEYS, ['scrollMode']);
    empty(t);
    K.put(t, 'notes', 'items', items);
    function drags(dy, n) {
      return function (done) {
        var b = body(), i = 0;
        (function one() {
          if (i++ === n) return setTimeout(done, 900);
          var from = dy < 0 ? 620 : 200;
          ST.touch(b, 'touchstart', [X / 2, from]);
          for (var k = 1; k <= 5; k++) ST.touch(b, 'touchmove', [X / 2, from + dy * k / 5]);
          ST.touch(b, 'touchend', [X / 2, from + dy]);
          setTimeout(one, 40);
        })();
      };
    }
    U.each(['finger', 'pages'], function (how) {
      K.set(t, { scrollMode: how });
      t.launch('notes').step('to the end and past it, 25 drags', drags(-420, 25));
      look(t, 'past the end, ' + how, function () {
        var b = body(), r = b.getBoundingClientRect(), l = b.querySelectorAll('.r-title'), e = l[l.length - 1].getBoundingClientRect();
        if (b.scrollTop > b.scrollHeight - b.clientHeight + 1) return 'scrolled ' + b.scrollTop + ' of ' + (b.scrollHeight - b.clientHeight);
        return e.bottom <= r.bottom + 1 && e.top >= r.top || 'the last note is at ' + Math.round(e.top) + ', the page is ' + Math.round(r.top) + ' to ' + Math.round(r.bottom);
      });
      t.step('back to the beginning and past it', drags(420, 25));
      look(t, 'past the beginning, ' + how, function () { return body().scrollTop === 0 && now() === 'notes' && !ui.hasOverlay() || 'at ' + body().scrollTop + ' in ' + now(); });
    });
    K.set(t, { scrollMode: 'finger' });
    // the list is drawn anew between the finger's coming down and its lifting
    t.launch('notes').step('a row held down while the list reloads', function (done) {
      var p = mid(K.row('OH note 58')), el = at(p[0], p[1]), was = K.row('OH note 58');
      ST.mouse(el, 'mousedown', p[0], p[1]);
      KOS.kv('notes').put('items', items.slice(0, 50));
      KOS.shell.launch('notes');
      setTimeout(function () {
        var up = at(p[0], p[1]);
        drawn = was !== K.row('OH note 58') ? 1 : 0;
        ST.mouse(up, 'mouseup', p[0], p[1]);
        if (up === el) ST.mouse(up, 'click', p[0], p[1]);
        setTimeout(done, 500);
      }, 200);
    });
    look(t, 'a row that went while the finger was on it', function () { return drawn === 1 && now() === 'notes' && K.titles().length >= 10 && !ui.hasOverlay() || drawn + ' ' + ST.textIn().slice(0, 60); });
    t.step('a tap in the moment after it is drawn anew', function (done) {
      var r = K.row('OH note 40') || K.all('#view .row')[2], p, want;
      KOS.shell.launch('notes');
      p = mid(K.all('#view .page .row')[2]);
      want = ST.norm(K.all('#view .page .row')[2].querySelector('.r-title').textContent);
      press(p[0], p[1]);
      setTimeout(function () { if (ST.layer().textContent.indexOf(want) < 0) bad.push('the tap was on “' + want + '”, what opened is ' + ST.textIn().slice(0, 40)); done(r ? null : 'no rows'); }, 600);
    });
    clean(t);
    K.restore(t);
  });

  T('Words held in a note, an article and a book, then Back, Home or the next page: the panel goes, no marks stay', function (t) {
    K.save(t, KEYS.concat(['library/places', 'library/look', 'library/readerHint', 'wiki/saved', 'wiki/recent', 'wiki/pos', 'wiki/lang', 'wiki/today']), ['scrollMode']);
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH note', body: 'the river runs\n\nand the mountain stays', pinned: false, tags: [], created: 1, updated: 1 }]);
    K.put(t, 'library', 'readerHint', true);
    function gone(where, app) {
      look(t, where, function () {
        var m = document.querySelectorAll('.wd-m, .wd-pop, .wd-h');
        if (m.length) return m.length + ' marks stay (' + m[0].className + ')';
        if (ui.hasOverlay()) return 'the panel is still open';
        return !app || now() === app || 'it is ' + now();
      });
    }
    function noteUp() {
      t.launch('notes')['do']('the note', function () { KOS.shell.launch('notes', { id: 'oh1', only: true }, { stack: true }); }).until(function () { return ST.layer().textContent.indexOf('mountain') > -1; }, 'the note');
      W.hold(t, function () { return ST.layer().querySelector('.body'); }, 'river');
      W.shows(t, 'river');
    }
    noteUp();
    t.back();
    gone('Back in a note');
    look(t, 'Back in a note', function () { return ST.layer().textContent.indexOf('mountain') > -1 || 'the note itself closed too'; });
    noteUp();
    t['do']('Home', function () { KOS.shell.home(); }).wait(300);
    gone('Home from a note', 'home');
    noteUp();
    t['do']('another app from a notification', function () { KOS.shell.launch('clock', {}, { stack: true }); }).wait(300);
    gone('another app over the note', 'clock');
    // an article of Wikipedia (the self-test's own), read in pages and with the finger
    U.each([['Back', 'pages'], ['Home', 'finger'], ['the next page', 'pages']], function (w) {
      K.set(t, { scrollMode: w[1] });
      t.home().launch('wiki', { title: 'Electronic ink', lang: 'en', only: true }).until(function () { return !!ST.layer().querySelector('.wk-art p'); }, 'the article', 9000);
      W.hold(t, function () { return ST.layer().querySelector('.wk-art'); }, 'display');
      look(t, 'a word held in an article', function () { return ui.hasOverlay() || 'no panel came'; });
      if (w[0] === 'Back') t.back();
      else if (w[0] === 'Home') t['do']('Home', function () { KOS.shell.home(); });
      else t['do']('the panel is put away and the page turned', function () { ui.closeTopOverlay(); }).wait(200)['do']('a tap on the right', function () { var r = ST.layer().querySelector('.body').getBoundingClientRect(); press(r.right - 60, r.top + r.height * 0.7); });
      t.wait(400);
      gone(w[0] + ' in an article (' + w[1] + ')', w[0] === 'Home' ? 'home' : 'wiki');
    });
    U.each(['pages', 'finger'], function (how) {
      K.set(t, { scrollMode: how });
      t.launch('library').tap('Self-test Book').until(function () { return !!KOS.reader.page && KOS.reader.page.reader.at().pages > 0; }, 'the book opens', 15000);
      U.each(['the next page', 'Back', 'Home'], function (way, i) {
        if (i) t.launch('library').tap('Self-test Book').until(function () { return !!KOS.reader.page && KOS.reader.page.reader.at().pages > 0; }, 'the book opens', 15000);
        t.wait(300).step('hold a word of the book', function (done) {
          var v = KOS.reader.page.el.querySelector('.rd-view'), r = v.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height * 0.45, x = mx, y = my, el, best = 1e9;
          // the word nearest to the middle (at the largest text a page can have a gap there)
          var tw = document.createTreeWalker(v, 4, null, false), g = document.createRange(), n;
          // (the chapters laid out beside this one are there too, unseen)
          while ((n = tw.nextNode())) if (window.getComputedStyle(n.parentNode).visibility !== 'hidden') for (var re = /[A-Za-z]{3,}/g, w = re.exec(n.data); w; w = re.exec(n.data)) {
            g.setStart(n, w.index); g.setEnd(n, w.index + w[0].length);
            var q = g.getBoundingClientRect(), a = (q.left + q.right) / 2, b = (q.top + q.bottom) / 2, d = Math.abs(a - mx) + Math.abs(b - my);
            if (q.height < 90 && q.left > r.left && q.right < r.right && q.top > r.top && q.bottom < r.bottom && d < best) { best = d; x = a; y = b; }
          }
          el = at(x, y);
          ST.mouse(el, 'mousedown', x, y);
          setTimeout(function () { ST.mouse(el, 'mouseup', x, y); ST.mouse(el, 'click', x, y); setTimeout(done, 300); }, 750);
        });
        look(t, 'a word held in a book (' + how + ')', function () { return ui.hasOverlay() || 'no panel came'; });
        if (way === 'the next page') t['do']('the panel is put away and the page turned', function () { ui.closeTopOverlay(); KOS.reader.page.reader.turn(1); });
        else if (way === 'Back') t.back(); else t['do']('Home', function () { KOS.shell.home(); });
        t.wait(400);
        gone(way + ' in a book (' + how + ')');
      });
    });
    clean(t);
    K.restore(t);
  });

  T('Taps outside a dialog, on it and on what is behind: behind is never pressed', function (t) {
    var was = '';
    function behind() { var l = document.querySelectorAll('#view .page .bar-t'); return l.length + ' ' + ST.norm(l.length ? l[l.length - 1].textContent : ''); }
    var hits = 0, answers = 0, spy = function (e) { if (document.getElementById('view').contains(e.target) || document.getElementById('silk').contains(e.target)) hits++; };
    var KINDS = [
      ['a question', function () { ui.confirm('OH sure?', 'Really.', 'Yes', function () { answers++; }); }, true],
      ['a field', function () { ui.prompt('OH name', { message: 'A name.' }, function () { answers++; }); }, true],
      ['a sheet', function () { ui.sheet('OH sheet', function (el) { el.appendChild(ui.h('p', { text: 'words' })); }); }, true],
      ['a menu', function () { ui.menu('OH menu', [{ icon: 'info', label: 'OH one', onclick: function () { answers++; } }]); }, true],
      ['a PIN pad', function () { ui.pinPad({ title: 'OH PIN' }, function () { answers++; }); }, true]
    ];
    U.each(KINDS, function (k) {
      t.launch('todo')['do'](k[0], function () { hits = 0; answers = 0; was = behind(); k[1](); }).wait(400)
        .step('on its words, its edges, then outside it', function (done) {
          var l = K.all('#overlay .dialog, #overlay .sheet'), b = l[l.length - 1], r = b.getBoundingClientRect(), h2 = b.querySelector('h2'), n = 0;
          document.addEventListener('click', spy, true);
          var p = h2 ? mid(h2) : [r.left + 8, r.top + 8];
          // (its rounded corners are beside it)
          U.each([p, [r.left + 5, p[1]], [r.right - 6, p[1]], [r.left + r.width / 2, r.top + 5], [r.left + r.width / 2, r.bottom - 6]], function (q) { press(q[0], q[1]); if (!ui.hasOverlay()) { n++; return false; } });
          if (n) bad.push(k[0] + ': a tap on it closed it');
          // outside: over a control of the page behind, if there is one
          var out = r.top > 60 ? [window.innerWidth - 40, 24] : [window.innerWidth / 2, r.bottom + 20];
          press(out[0], out[1]);
          setTimeout(function () { document.removeEventListener('click', spy, true); done(); }, 350);
        });
      look(t, k[0], function () {
        if (hits) return 'pressed through to what is behind, ' + hits + ' times';
        if (answers) return 'it was answered by a tap beside it';
        if (ui.hasOverlay()) return 'a tap beside it doesn’t put it away';
        return now() === 'todo' && behind() === was || 'behind it is now ' + now() + ' ' + behind();
      });
      clean(t);
    });
  });

  // ------------------------------------------------------------ typing

  var LONG = 'OH' + new Array(150).join('ab') + 'cd', // 302 letters without a space
    MARKS = 'OH <script>window.OH_RAN=1</script><img src=x onerror="window.OH_RAN=1"> &amp; "q" \'q\' \\n ../../x %00 "},{ <b>b</b>',
    FAR = 'OH \uD83D\uDE00 \u0391\u03B8\u03AE\u03BD\u03B1 \u0645\u0631\u062D\u0628\u0627 \u4F60\u597D e\u0301a\u0308 \u200Fok';

  T('Every field empty, or only spaces, then its button: a plain message in every app, and nothing is kept', function (t) {
    K.save(t, KEYS);
    empty(t);
    U.each(MAKERS, function (m) {
      openMaker(t, m);
      U.each(['', '     '], function (v) {
        noToast(t);
        if (v) t.type(m.name, v);
        t.tap(m.save).wait(250);
        look(t, (v ? 'only spaces' : 'nothing') + ' as the name of a ' + m.what, function () { return said(m.says) && !!ST.layer().querySelector('input') && !ui.hasOverlay() || 'it said “' + toastNow() + '”'; });
      });
      kept(t, 'a ' + m.what + ' without a name', m.app + '/' + m.key, function (l) { return !l.length || JSON.stringify(l).slice(0, 80); });
      clean(t);
    });
    // a recipe without a step, a pass without a code, a card without its answer
    t.launch('cook').tap('Add a recipe').tap('Type or paste it').type('e.g. Tomato soup', 'OH soup');
    noToast(t).tap('Add recipe').wait(200);
    look(t, 'a recipe without a step', function () { return said(/Add at least one step/); });
    clean(t);
    t.launch('wallet').tap('New pass').type('e.g. Concert ticket', 'OH pass');
    noToast(t).tap('Add pass').wait(200);
    look(t, 'a pass without a code', function () { return said(/Type the code/) || toastNow(); });
    clean(t);
    // the small fields: a blank adds nothing and says nothing is wrong
    t.launch('todo').type('Add a task…', '   ').tap('Add').type('Add a task…', '', { enter: true });
    t.tap('New task').tap('+ New list').type('Name', '  ').tap('Save').noOverlay();
    kept(t, 'a list without a name', 'todo/lists', function (l) { return l.length === 1 || JSON.stringify(l); });
    kept(t, 'a blank in Add a task', 'todo/items', function (l) { return !l.length || l.length + ' tasks'; });
    clean(t);
    t.launch('cards').tap('New deck').tap('Make one card by card').type('Name', '  ').tap('Make deck').wait(200);
    kept(t, 'a deck without a name', 'cards/decks', function (l) { return !l.length || JSON.stringify(l).slice(0, 80); });
    clean(t);
    t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents')['do']('count the rows', function () { ST.state.ohRows = K.titles().length; })
      .tap('New').tap('New folder').type('Folder name', '   ').tap('Create').wait(400);
    look(t, 'a folder without a name', function () { return K.titles().length === ST.state.ohRows || 'there is one more thing in the folder'; });
    clean(t);
    t.launch('clock', { tab: 'world' }).tap('Add city').tap('Search for a city').type('City name', '  ').tap('Search').wait(300);
    look(t, 'a city without a name', function () { return !ui.hasOverlay() || ST.textIn().slice(0, 40); });
    // Beam asks for the address, then for the PIN
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH note', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }]);
    t.launch('notes').tap('OH note').tap('More').tap('Beam to another Kindle').wait(300);
    noToast(t).type('192.168.1.20:8017', ' ').tap('Beam it').wait(200);
    look(t, 'Beam without an address', function () { return said(/Type the address/) || toastNow(); });
    t.type('192.168.1.20:8017', '127.0.0.1:1').tap('Beam it').wait(200);
    look(t, 'Beam without a PIN', function () { return said(/Type the PIN/) || toastNow(); });
    clean(t);
    K.restore(t);
  });

  // a name shows whole or cut with …, on a line or two, and nothing leaves the page
  function shown(want, sel) {
    var l = ST.layer().querySelectorAll(sel || '.r-title'), el = null;
    for (var i = 0; i < l.length && !el; i++) if (l[i].textContent.indexOf(want.slice(0, 40)) >= 0) el = l[i];
    if (!el) return 'it isn’t there: ' + ST.textIn().slice(0, 80);
    var cs = window.getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3, n = Math.round(el.offsetHeight / lh);
    if (n > 3) return 'its name takes ' + n + ' lines';
    if (el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.overflow === 'visible' && el.clientWidth) return 'its name runs out at the side';
    return inside();
  }

  T('A name of 300 letters without a space: in every app the list, the page and the question keep their shape', function (t) {
    K.save(t, KEYS.concat(['clock/cities']), ['homeWidgetIds', 'homeLayout']);
    empty(t);
    U.each(MAKERS, function (m) {
      openMaker(t, m).type(m.name, LONG);
      if (m.more) m.more(t);
      look(t, 'the page of a ' + m.what, inside);
      t.tap(m.save).wait(400);
      kept(t, 'a ' + m.what + ' of 300 letters', m.app + '/' + m.key, function (l) { return l.length === 1 && l[0][m.field].length >= 60 && LONG.indexOf(l[0][m.field].replace(/…$/, '')) === 0 || JSON.stringify(l).slice(0, 60); });
      if (m.app !== 'cards') look(t, 'the list of ' + m.what + 's', function () { return m.app === 'calendar' ? inside() : shown(LONG, m.app === 'habits' ? '.hb-name' : ''); });
      else look(t, 'the pasted deck', inside);
    });
    t.launch('notes').tap('New note').type('Title', LONG, { blur: true }).back();
    look(t, 'the list of notes', function () { return shown(LONG); });
    // a list of that name, chosen in the editor and in the filter
    t.launch('todo').tap('New task').tap('+ New list').type('Name', LONG).tap('Save').wait(200);
    look(t, 'a list’s chip', inside);
    clean(t);
    t.launch('todo').tap('Filter');
    look(t, 'the menu of lists', inside);
    t['do']('that list', function () { var l = K.all('#overlay .menu-item'); l[l.length - 1].click(); }).wait(200);
    look(t, 'the list’s own page', inside);
    clean(t);
    // a city, a folder
    t.launch('clock', { tab: 'world' }).tap('Add city').tap('Search for a city');
    noToast(t).type('City name', LONG).tap('Search').wait(700);
    look(t, 'a city of 300 letters', function () { return /No places found|Couldn.t search/.test(ST.textIn()) && inside() || 'no answer: ' + ST.textIn().slice(0, 60); });
    clean(t);
    t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents').tap('New').tap('New folder').type('Folder name', LONG).tap('Create').wait(600);
    look(t, 'a folder of 300 letters', function () { var m = ST.textIn() + ' ' + toastNow(); return /folder|too long/.test(m) && !/mkdir|run-|\\/i.test(m) && inside() || 'it says: ' + ST.textIn().slice(0, 50) + '…' + ST.textIn().slice(-90); });
    clean(t);
    // Home with all of them in its widgets, then Find
    U.each([['agenda', 'tasks', 'note'], ['habits', 'world', 'countdown']], function (w) {
      K.set(t, { homeWidgetIds: w });
      t.home().wait(500);
      look(t, 'Home’s widgets ' + w.join(), inside);
    });
    t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'OHabab').wait(500);
    look(t, 'Find', function () { return ST.layer().querySelectorAll('.r-title').length > 5 ? shown(LONG) : 'only ' + K.titles().length + ' found'; });
    clean(t);
    // the question before it goes: both buttons in sight
    t.launch('todo').tap('Filter').tap('All tasks')['do']('the task', function () { K.all('#view .page .row .r-title').filter(function (x) { return x.textContent.indexOf('OHab') === 0; })[0].click(); }).tap('Delete').wait(200);
    look(t, 'the question', function () { var r = K.one('#overlay .dialog').getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && inside(); });
    clean(t);
    K.restore(t);
  });

  T('Marks of programs, and letters of every script, in every name: shown as typed, never run, never a path', function (t) {
    K.save(t, KEYS);
    empty(t);
    t['do']('nothing has run', function () { window.OH_RAN = 0; });
    U.each([MARKS, FAR], function (v, i) {
      var how = i ? 'letters of every script' : 'marks of programs';
      empty(t);
      U.each(MAKERS, function (m) {
        openMaker(t, m).type(m.name, v);
        if (m.more) m.more(t);
        t.tap(m.save).wait(300);
        kept(t, how + ' in the name of a ' + m.what, m.app + '/' + m.key, function (l) { return l.length === 1 && l[0][m.field] === v || JSON.stringify(l).slice(0, 160); });
        look(t, how + ', a ' + m.what + ' as shown', function () { return ST.layer().textContent.indexOf(v) >= 0 || ST.norm(ST.layer().textContent).indexOf(ST.norm(v)) >= 0 || 'the page has “' + ST.textIn().slice(0, 140) + '”'; });
        // and closed and opened again
        t.home().launch(m.app);
        look(t, how + ', a ' + m.what + ' opened again', function () { return ST.norm(ST.layer().textContent).indexOf(ST.norm(v)) >= 0 || ST.textIn().slice(0, 100); });
      });
      t.launch('notes').tap('New note').type('Title', v).type('$textarea', v + '\n\n' + v, { blur: true }).back();
      kept(t, how + ' in a note', 'notes/items', function (l) { return l.length === 1 && l[0].title === v && l[0].body === v + '\n\n' + v || JSON.stringify(l).slice(0, 160); });
      look(t, how + ', a note as shown', function () { return K.titles().indexOf(ST.norm(v)) >= 0 || K.titles().join().slice(0, 100); });
      t['do']('open it', function () { K.row(ST.norm(v)).click(); }).wait(400);
      look(t, how + ', a note to read', function () { return !ST.layer().querySelector('.body script, .body img[src=x]') || 'the page has the marks as a program'; });
      clean(t);
      t.launch('journal').type('$textarea', v, { blur: true }).wait(200);
      kept(t, how + ' in the Journal', 'journal/entries', function (e) { var k = Object.keys(e); return k.length === 1 && e[k[0]].text === v || JSON.stringify(e).slice(0, 100); });
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', i ? '\u0391\u03B8\u03AE' : 'window.OH_RAN').wait(500);
      look(t, how + ' in Find', function () { return K.titles().length >= 5 || K.titles().length + ' found: ' + K.titles().join().slice(0, 80); });
      clean(t);
    });
    // Home, the notifications and the lock screen’s words have them too
    t.home().wait(300);
    // a name can't leave its folder: refused in words, and nothing outside
    U.each(['../../OH out', '..', 'OH\\out', '/OH out'], function (v) {
      t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents').tap('New').tap('New folder');
      noToast(t).type('Folder name', v).tap('Create').wait(300);
      look(t, 'a folder called ' + v, function () { return refused(/can.t contain/, v); });
      t.tap('Cancel').noOverlay();
      clean(t);
    });
    MF.exists(t, 'documents/OH out', false);
    t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents').tap('New').tap('New folder').type('Folder name', 'OH %00 "},{ <b>\uD83D\uDE00').tap('Create').wait(900);
    look(t, 'a folder with marks in its name', function () { return K.titles().indexOf('OH %00 "},{ <b>\uD83D\uDE00') >= 0 || ui.hasOverlay() && /folder/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
    clean(t);
    MF.remove(t, 'documents/OH %00 "},{ <b>\uD83D\uDE00');
    t.ok(function () { return window.OH_RAN === 0 || 'what was typed has run'; }, 'nothing typed has run');
    K.restore(t);
  }, { timeout: 170000 });

  T('100,000 letters in a note, a journal day and a task: kept whole, and the page still answers', function (t) {
    var line = 'The quick brown fox jumps over the lazy dog, line ', big = '', t0 = 0, len = 0;
    for (var i = 0; big.length < 100000; i++) big += line + i + '.\n';
    K.save(t, KEYS);
    empty(t);
    t.launch('notes').tap('New note').type('Title', 'OH long').type('$textarea', function () { return big; }, { blur: true, wait: 800 });
    kept(t, 'the note', 'notes/items', function (l) { return l.length === 1 && l[0].body === big || (l[0] ? l[0].body.length : 'no') + ' letters of ' + big.length; });
    function quick(what, fn, ms) {
      t.step(what, function (done) {
        t0 = Date.now();
        fn();
        setTimeout(function () { var d = Date.now() - t0; if (d > (ms || 3000)) bad.push(what + ' took ' + d + ' ms'); done(); }, 0);
      });
    }
    quick('one more letter', function () { var a = ST.layer().querySelector('textarea'); a.value += 'x'; var e = document.createEvent('HTMLEvents'); e.initEvent('input', true, true); a.dispatchEvent(e); }, 1500);
    quick('Back', function () { KOS.shell.back(); });
    t.wait(300);
    look(t, 'in the list', function () { return shown('OH long'); });
    quick('opened again', function () { K.row('OH long').click(); }, 5000);
    t.wait(500);
    look(t, 'its last line', function () { return ST.layer().textContent.indexOf(line + (i - 1) + '.') > 0 || 'the end isn’t on the page'; });
    quick('Home', function () { KOS.shell.home(); });
    t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'line ' + (i - 1)).wait(400);
    look(t, 'Find finds its end', function () { return !!K.row('OH long') || K.titles().join().slice(0, 60); });
    clean(t);
    t.launch('journal').type('$textarea', function () { return big; }, { blur: true, wait: 800 });
    kept(t, 'the journal day', 'journal/entries', function (e) { var k = Object.keys(e); return k.length === 1 && e[k[0]].text === big || JSON.stringify(e).length + ' letters'; });
    clean(t);
    t.launch('todo').tap('New task').type('What needs doing?', 'OH long').type('Notes', function () { return big; }).tap('Add task').wait(300);
    kept(t, 'the task’s notes', 'todo/items', function (l) { return l.length === 1 && l[0].notes === big || (l[0] ? l[0].notes.length : 'no') + ' letters'; });
    look(t, 'the task in its list', function () { return shown('OH long'); });
    clean(t);
    K.restore(t);
  });

  T('Typing while the page behind saves, reloads or hears of a change: no letter is lost', function (t) {
    var late = 1300;
    K.save(t, KEYS);
    empty(t);
    // each page asks the kernel anew when it opens: its answer comes late,
    // with something new in it, while somebody already types
    var ANSWERS = [
      ['To-Do’s Add a task', 'todo', 'items', [{ id: 'oh9', text: 'OH from elsewhere', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }], 'Add a task…'],
      ['Notes’ search', 'notes', 'items', [{ id: 'oh9', title: 'OH from elsewhere', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }, { id: 'oh8', title: 'OH too', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }], null],
      ['the Journal', 'journal', 'entries', { '2020-01-01': { text: 'OH old', mood: 1, updated: 1 } }, null]
    ];
    U.each(ANSWERS, function (a) {
      if (a[1] === 'notes') K.put(t, 'notes', 'items', [{ id: 'oh8', title: 'OH too', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }]);
      K.fake(t, '/api/kv/' + a[1] + '/' + a[2], null, a[3], late);
      t.launch(a[1]).type(a[4] || '$input, textarea', 'OH half a w', { keep: true }).wait(late + 400);
      look(t, a[0] + ' while its list comes', function () {
        var l = ST.layer().querySelectorAll('input, textarea'), v = [];
        for (var i = 0; i < l.length; i++) { if (l[i].value === 'OH half a w') return document.activeElement === l[i] || 'the words are there, but the field lost its place'; v.push(l[i].value); }
        return 'the field holds “' + v.join('|') + '”';
      });
      K.unfake(t);
      clean(t);
      empty(t);
    });
    // a page being written on, and the same thing changed from the computer
    t.launch('notes').tap('New note').type('Title', 'OH mine').type('$textarea', 'one two', { keep: true });
    K.putKernel(t, 'notes', 'items', [{ id: 'oh7', title: 'OH theirs', body: 'z', pinned: false, tags: [], created: 1, updated: 1 }]);
    t.wait(900).type('$textarea', ' three', { append: true, keep: true });
    look(t, 'a note changed elsewhere while it is written', function () { var a = ST.layer().querySelector('textarea'); return a && a.value === 'one two three' || 'the field holds “' + (a && a.value) + '”'; });
    t.back().wait(400);
    kept(t, 'the note written meanwhile', 'notes/items', function (l) { return l.some(function (n) { return n.title === 'OH mine' && n.body === 'one two three'; }) || JSON.stringify(l).slice(0, 120); });
    clean(t);
    // the makers' own pages, with the kernel announcing changes to their list
    U.each(MAKERS, function (m) {
      openMaker(t, m).type(m.name, 'OH while', { keep: true });
      K.putKernel(t, m.app, m.key, []);
      t.wait(500).type(m.name, ' typing', { append: true, keep: true });
      look(t, 'a new ' + m.what + ' while its list changes', function () { var f = ST.layer().querySelectorAll('input'); for (var i = 0; i < f.length; i++) if (f[i].value === 'OH while typing') return true; return 'the name is gone'; });
      clean(t);
    });
    K.restore(t);
  });

  T('The keyboard closed, a dialog opened and put away: every field still has its words', function (t) {
    K.save(t, KEYS);
    empty(t);
    var OVER = { todo: '+ New list', calendar: null, habits: null, wallet: null, cook: null, cards: null };
    U.each(MAKERS, function (m) {
      openMaker(t, m).type(m.name, 'OH words', { keep: true })
        ['do']('the keyboard is put away', function () { KOS.keyboard.hide(); }).wait(200);
      if (OVER[m.app]) t.tap(OVER[m.app]).type('Name', 'OH never', { keep: true }).tap('Cancel').wait(200);
      if (m.app === 'calendar') t['do']('the day', function () { ST.pickField('Date').click(); }).wait(250).back();
      t['do']('Quick settings over it', function () { KOS.shell.quickSettings(); }).wait(250).back().wait(150)
        ['do']('a question over it', function () { ui.confirm('OH?', 'x', 'OK', function () {}); }).wait(100).tap('Cancel').wait(150);
      look(t, 'a new ' + m.what, function () { var f = ST.layer().querySelectorAll('input'); for (var i = 0; i < f.length; i++) if (f[i].value === 'OH words') return true; return 'the name is gone: ' + ST.textIn().slice(0, 50); });
      clean(t);
    });
    t.launch('notes').tap('New note').type('Title', 'OH title').type('$textarea', 'OH body', { keep: true }).tap('More').tap('Tags…').wait(200)['do']('put away', function () { ui.closeTopOverlay(); }).wait(200);
    look(t, 'a note', function () { var a = ST.layer().querySelector('textarea'); return a && a.value === 'OH body' || 'the note is gone'; });
    clean(t);
    K.restore(t);
  });

  T('Left half written with Back, Home or the lock: it is kept, or it asks first', function (t) {
    K.save(t, KEYS);
    empty(t);
    // what a person would find when they come back: the thing itself, or the
    // page asking, or the words waiting in the same page
    function there(m, way) {
      t.step('is it there: ' + m.what, function (done) {
        if (ui.hasOverlay() && /leave|save|keep|discard/i.test(ST.textIn())) return done();
        kvNow(m.app, m.key, function (l) {
          if (names(l, m).indexOf('OH half written') >= 0) return done();
          while (ui.hasOverlay()) ui.closeTopOverlay();
          KOS.shell.home();
          KOS.shell.launch(m.app);
          var q = m.open.slice();
          (function next() {
            var f = ST.layer().querySelectorAll('input, textarea'), o = q.shift();
            for (var i = 0; i < f.length; i++) if (f[i].value === 'OH half written') return done();
            if (!o) { bad.push('a new ' + m.what + ' left with ' + way + ' is gone, and nobody asked'); return done(); }
            var b = ST['find'](o);
            if (b) b.click();
            setTimeout(next, 250);
          })();
        });
      });
    }
    U.each(MAKERS, function (m) {
      openMaker(t, m).type(m.name, 'OH half written').back().wait(250);
      there(m, 'Back');
      clean(t);
    });
    U.each([['Home', function () { KOS.shell.home(); }], ['another app', function () { KOS.shell.launch('clock'); }]], function (w, i) {
      openMaker(t, MAKERS[i]).type(MAKERS[i].name, 'OH half written')['do'](w[0], w[1]).wait(300);
      there(MAKERS[i], w[0]);
      clean(t);
    });
    // the lock: the page is still there after it
    U.each([MAKERS[0], MAKERS[1], MAKERS[4]], function (m) {
      openMaker(t, m).type(m.name, 'OH half written')['do']('locked, and awake again', function () { KOS.events.emit('power', 'lock'); }).wait(400)['do']('awake', function () { KOS.events.emit('power', 'unlock'); }).wait(300);
      look(t, 'a new ' + m.what + ' over the lock', function () { var f = ST.layer().querySelectorAll('input'); for (var i = 0; i < f.length; i++) if (f[i].value === 'OH half written') return true; return 'the words are gone'; });
      clean(t);
    });
    // a note and the journal keep themselves
    t.launch('notes').tap('New note').type('Title', 'OH kept', { keep: true })['do']('Home', function () { KOS.shell.home(); }).wait(400);
    kept(t, 'a note left with Home', 'notes/items', function (l) { return l.length === 1 && l[0].title === 'OH kept' || JSON.stringify(l).slice(0, 80); });
    t.launch('journal').type('$textarea', 'OH the day', { keep: true })['do']('Home', function () { KOS.shell.home(); }).wait(400);
    kept(t, 'the journal left with Home', 'journal/entries', function (e) { return JSON.stringify(e).indexOf('OH the day') > 0 || JSON.stringify(e).slice(0, 80); });
    K.restore(t);
  });

  T('KindleOS loads itself anew (an update) while a note and a day of the Journal are written: every word is there', function (t) {
    K.put(t, 'notes', 'items', []);
    K.put(t, 'journal', 'entries', {});
    t.launch('journal').type('$textarea', 'OH this day', { keep: true }).wait(1800)
      .launch('notes').tap('New note').type('Title', 'OH before').type('$textarea', 'OH the first words', { keep: true })
      .wait(5400).type('$textarea', ' and the last', { append: true, keep: true, wait: 100 })
      ['do']('an update asks for the new page', function () { ST.save(); KOS.shell.loadAgain('oh' + Date.now()); })
      .wait(8000)['do']('it didn’t load again', function () { return false; });
  }, { reloads: true, after: function (t) {
    var got = '', day = '';
    t.step('what the kernel has', function (done) { kvNow('notes', 'items', function (l) { got = l && l[0] ? l[0].title + ': ' + l[0].body : 'no note'; kvNow('journal', 'entries', function (e) { day = JSON.stringify(e); done(); }); }); });
    K.put(t, 'notes', 'items', []);
    K.put(t, 'journal', 'entries', {});
    t.ok(function () { return got.indexOf('OH before: OH the first words') === 0 || 'it holds “' + got + '”'; }, 'what was typed more than five seconds before')
      .ok(function () { return day.indexOf('OH this day') > 0 || day; }, 'the day of the Journal')
      .ok(function () { return got === 'OH before: OH the first words and the last' || 'the words typed just before are gone: it holds “' + got + '”'; }, 'and the last words');
  } });

  // the Kindle's memory is nearly full (kernel/memwatch.go): nobody loses a word
  T('The memory fills up while a task is half written: it waits, and with nothing half done KindleOS begins anew in the same app', function (t) {
    K.put(t, 'todo', 'items', []);
    t.launch('todo').tap('New task').type('What needs doing?', 'OH half', { keep: true })
      ['do']('the memory watch asks', function () { KOS.shell.beginAnew(false); })
      .wait(2500)
      .ok(function () { return K.text('.bar-t').indexOf('New task') === 0 && ST.layer().querySelector('input').value === 'OH half' || 'the half-written task is gone'; }, 'a half-written task stays as it is')
      ['do']('it must, for the memory is full', function () { KOS.shell.beginAnew(true); })
      .toast('Save this page now: KindleOS has to start again, its memory is full')
      .ok(function () { return ST.layer().querySelector('input').value === 'OH half'; }, 'and still there to be saved')
      ['do']('what the test holds is kept', function () { ST.save(); })
      .tap('Add task')
      .wait(12000)['do']('it didn’t begin anew', function () { return false; });
  }, { reloads: true, after: function (t) {
    var got = '';
    t.until(function () { return KOS.shell.current === 'todo'; }, 'the same app is open again', 8000)
      .step('what the kernel has', function (done) { kvNow('todo', 'items', function (l) { got = l && l[0] ? l.length + ' ' + l[0].text : 'no task'; done(); }); })
      .ok(function () { return got === '1 OH half' || 'it holds “' + got + '”'; }, 'and the task, saved in time, is there');
    K.put(t, 'todo', 'items', []);
  } });

  T('Words where a number belongs, numbers where words belong: a plain message, or simply kept', function (t) {
    K.save(t, KEYS, ['claude.bridge']);
    empty(t);
    U.each(['', 'abc', '0', '366', '-3', '99999999999999999999'], function (v) {
      noToast(t);
      t.launch('todo').tap('New task').type('What needs doing?', 'OH days')['do']('the repeats', function () { K.row('Doesn’t repeat') ? K.row('Doesn’t repeat').click() : K.all('#view .page .row .r-title').slice(-1)[0].click(); }).tap('Days after it’s done…')
        .type('Days (1 to 365)', v).tap('Save').wait(200);
      look(t, '“' + v + '” days', function () { return refused(/A number of days from 1 to 365/, v); });
      t.tap('Cancel').noOverlay();
      clean(t);
    });
    // a name of digits only is a name
    U.each(MAKERS, function (m) {
      openMaker(t, m).type(m.name, '0');
      if (m.more) m.more(t);
      t.tap(m.save).wait(300);
      kept(t, 'a ' + m.what + ' called 0', m.app + '/' + m.key, function (l) { return l.length === 1 && String(l[0][m.field]) === '0' || JSON.stringify(l).slice(0, 80); });
      clean(t);
    });
    // Beam and the computer: an address that is none, a port that can't be
    t.launch('notes')['do']('a note', function () { KOS.kv('notes').put('items', [{ id: 'oh1', title: 'OH note', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }]); });
    U.each([['127.0.0.1:99999', '123456'], ['127.0.0.1:abc', '123456'], ['12.5 minutes', '123456'], ['127.0.0.1', 'abcdef'], ['', '']], function (v) {
      t.launch('notes').tap('OH note').tap('More').tap('Beam to another Kindle').wait(300);
      noToast(t).type('192.168.1.20:8017', v[0]).type('6-digit PIN', v[1])['do']('send it', function () { var b = K.all('#view .page .btn.primary'); b[b.length - 1].click(); }).wait(1200);
      look(t, 'Beam to “' + v[0] + '” with “' + v[1] + '”', function () {
        var s = ui.hasOverlay() ? ST.textIn() : ST.toasts.map(function (x) { return x.text; }).join(' ');
        return s.length > 12 && !/undefined|NaN|\[object|strconv|dial tcp|parse "/.test(s) || 'it said “' + s.slice(0, 140) + '”';
      });
      clean(t);
    });
    U.each(['127.0.0.1:99999', '127.0.0.1:x', ''], function (v) {
      t.step('the computer’s address “' + v + '”', function (done) {
        KOS.post('/api/claude/pair', { address: v, code: 'abc' }, function (err) {
          if (!err) bad.push('pairing with “' + v + '” said yes');
          else if (/strconv|parse "|undefined/.test(err.message)) bad.push('pairing with “' + v + '” says “' + err.message.slice(0, 100) + '”');
          done();
        });
      });
    });
    // Find's commands
    U.each(['timer abc', 'timer 0', 'timer 99999999', 'light abc', 'light 900'], function (v) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', v).wait(300);
      look(t, 'Find “' + v + '”', function () { return !/NaN|undefined|Infinity/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
      clean(t);
    });
    K.restore(t);
  });

  // ------------------------------------------------------------ lists and data

  // the empty page: a title, a sentence of what to do, and its button when there is one
  function emptyPage(re) {
    var l = ST.layer().querySelectorAll('.empty'), e = null;
    for (var i = 0; i < l.length; i++) if (K.vis(l[i])) e = l[i];
    if (!e) return 'no word that it is empty: ' + ST.textIn().slice(0, 80);
    var s = ST.norm(e.textContent);
    if (re && !re.test(s)) return 'it says “' + s.slice(0, 80) + '”';
    return s.length > 24 || 'it only says “' + s + '”';
  }

  T('With nothing at all, every app says what to do first', function (t) {
    K.save(t, KEYS.concat(['clock/cities', 'clock/alarms', 'sketch/items', 'weather/places', 'weather/last', 'claude/chats', 'gemini/chats', 'web/marks', 'web/recent']), ['location']);
    empty(t);
    U.each(['clock/cities', 'clock/alarms', 'sketch/items', 'weather/places'], function (k) { var a = k.split('/'); K.put(t, a[0], a[1], []); });
    var PAGES = [
      ['Notes', 'notes', {}, /No notes yet/], ['To-Do', 'todo', {}, /All clear/], ['Habits', 'habits', {}, /No habits yet/], ['Wallet', 'wallet', {}, /No passes yet/],
      ['Cooking', 'cook', {}, /No recipes yet/], ['Flashcards', 'cards', {}, /No decks yet/], ['Clock’s cities', 'clock', { tab: 'world' }, /No cities yet/], ['Clock’s alarms', 'clock', { tab: 'alarm' }, /No alarms yet/],
      ['Sketch', 'sketch', {}, /No sketches yet/], ['Recently deleted', 'settings', { section: 'bin' }, /Nothing deleted/]
    ];
    U.each(PAGES, function (p) {
      t.launch(p[1], p[2]).wait(200);
      look(t, p[0], function () { return emptyPage(p[3]); });
    });
    t.launch('journal').tap('History');
    look(t, 'the Journal’s History', function () { return emptyPage(/No entries yet/); });
    t.launch('calendar').wait(200);
    look(t, 'Calendar', function () { return /No events|Nothing planned/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
    t.launch('today').wait(400);
    look(t, 'Today', function () { return ST.textIn().length > 120 && !/undefined|NaN/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
    t['do']('the notifications', function () { KOS.shell.openNotify(); }).wait(300);
    look(t, 'the notifications', function () { return emptyPage(/All caught up/); });
    clean(t);
    t['do']('Find, nothing typed', function () { KOS.shell.openFind(); }).wait(300);
    look(t, 'Find', function () { return emptyPage(/Find anything/); });
    clean(t);
    // answers of the kernel with nothing in them, and none (null) at all
    U.each([[], null], function (nothing) {
      K.fake(t, '/api/books', null, nothing);
      K.fake(t, '/api/highlights', null, nothing && { total: 0, hidden: 0, books: [] });
      K.fake(t, '/api/highlights/list', null, nothing);
      K.fake(t, '/api/fs/list', null, nothing);
      K.fake(t, '/api/backups', null, { backups: nothing });
      K.fake(t, '/api/store/installed', null, nothing);
      U.each([['Library', 'library', {}, /No books yet/], ['Highlights', 'highlights', {}, /No highlights yet|Can’t read/], ['Files', 'files', { path: 'documents' }, /Empty folder/], ['Backups', 'settings', { section: 'backup' }, /No backups yet/], ['the Store’s Installed', 'store', { tab: 'installed' }, null]], function (p) {
        t.launch(p[1], p[2]).wait(500);
        look(t, p[0] + (nothing ? '' : ', answered with null'), function () { return p[3] ? emptyPage(p[3]) : ST.textIn().length > 30; });
      });
      K.unfake(t);
      clean(t);
    });
    // Home’s widgets with nothing behind them
    K.restore(t);
  });

  T('One of each: the last one deleted, and the empty page is back', function (t) {
    K.save(t, KEYS.concat(['clock/cities', 'clock/alarms', 'sketch/items']));
    empty(t);
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH last', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }]);
    t.step('one of each', function (done) {
      var today = D.ymd(0), l = [
        ['todo', 'items', [{ id: 'oh1', text: 'OH last', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }]],
        ['calendar', 'events', [{ id: 'oh1', title: 'OH last', date: today, time: '', end: '', allDay: true, repeat: 'none', location: '', notes: '' }]],
        ['habits', 'items', [{ id: 'oh1', name: 'OH last', icon: 'habit', target: 7, log: {}, created: 1 }]],
        ['wallet', 'items', [{ id: 'oh1', name: 'OH last', kind: 'text', code: '1', note: '', until: '', created: 1 }]],
        ['cook', 'recipes', [{ id: 'oh1', title: 'OH last', serves: 2, minutes: 0, ingredients: ['1 egg'], steps: ['Boil'], source: '', site: '', added: 1 }]],
        ['cards', 'decks', [{ id: 'oh1', name: 'OH last', cards: [{ id: 'c1', front: 'a', back: 'b' }], created: 1, updated: 1 }]],
        ['clock', 'cities', [{ id: 'oh1', name: 'OH last', label: 'OH last', tz: 'UTC', off: 0, dst: '' }]],
        ['sketch', 'items', [{ id: 'oh1', title: 'OH last', strokes: [{ t: 'pen', s: 1, c: 0, p: [10, 10, 40, 40] }], created: 1, updated: 1 }]],
        ['clock', 'alarms', [{ id: 'oh1', time: '07:30', days: [], on: false, sunrise: 0, light: 10, label: 'OH last' }]]];
      (function next() { var x = l.shift(); if (!x) return done(); KOS.kv(x[0]).put(x[1], x[2], function (e) { if (e) return done(e.message); next(); }); })();
    });
    var LAST = [
      ['the note', 'notes', {}, ['OH last', 'More', 'Delete note', 'Delete'], /No notes yet/],
      ['the task', 'todo', {}, ['OH last', 'Delete', 'Delete'], /All clear/],
      ['the event', 'calendar', {}, ['OH last', 'Delete', 'Delete'], null],
      ['the habit', 'habits', {}, ['OH last', 'Delete', 'Delete'], /No habits yet/],
      ['the pass', 'wallet', {}, ['OH last', 'Edit', 'Delete', 'Delete'], /No passes yet/],
      ['the recipe', 'cook', {}, ['OH last', 'Edit', 'Delete', 'Delete'], /No recipes yet/],
      ['the deck', 'cards', {}, ['OH last', 'More', 'Delete deck', 'Delete'], /No decks yet/],
      ['the city', 'clock', { tab: 'world' }, ['OH last', 'Remove', 'Remove'], /No cities yet/],
      ['the sketch', 'sketch', {}, ['Options', 'Delete', 'Delete'], /No sketches yet/]
    ];
    U.each(LAST, function (x) {
      t.launch(x[1], x[2]).wait(250);
      U.each(x[3], function (c) { if (c === 'OH last') tapName(t, c); else t.tap(c); t.wait(150); });
      look(t, x[0], function () { return x[4] ? emptyPage(x[4]) : ST.textIn().indexOf('OH last') < 0 && /No events/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
      t.home().launch(x[1], x[2]).wait(250);
      look(t, x[0] + ', opened again', function () { return x[4] ? emptyPage(x[4]) : ST.textIn().indexOf('OH last') < 0 || 'it is back'; });
    });
    // a folder and the last thing in it
    t.api('POST', '/api/fs/mkdir?path=documents%2FOH%20box', {}, function (d) { return !!d; });
    MF.write(t, 'documents/OH box/OH only.txt', 'x');
    t.launch('files', { path: 'documents/OH box' }).until(function () { return K.titles().length === 1; }, 'one file').tap('Options').tap('Delete').tap('Move to trash').wait(600);
    look(t, 'the last file of a folder', function () { return emptyPage(/Empty folder/); });
    clean(t);
    MF.remove(t, 'documents/OH box');
    K.restore(t);
  });

  // is the page as high as n rows, by the middle one of those that are there?
  function asHigh(b, n) {
    var l = b.querySelectorAll('.row'), hs = [], i, mid;
    for (i = 0; i < l.length; i++) hs.push(l[i].offsetHeight);
    mid = hs.sort(function (x, y) { return x - y; })[hs.length >> 1] || 0;
    return b.scrollHeight > 0.85 * n * mid && b.scrollHeight < 1.4 * n * mid + 2 * b.clientHeight || b.scrollHeight + ' px for ' + n + ' rows of ' + mid + ', ' + l.length + ' of them drawn';
  }
  T('Three hundred recipes, cards and days of the journal: the list is as high as all of them at once, and its end is there at one leap, and its beginning again', function (t) {
    var N = 300, l = [], c = [], e = {}, d = new Date(2025, 0, 1), i;
    function b() { var x = ST.layer().querySelectorAll('.body'); return x[x.length - 1]; }
    function on(word) {
      var q = b().getBoundingClientRect(), r = b().querySelectorAll('.row'), i, y;
      for (i = 0; i < r.length; i++) if (ST.norm(r[i].textContent).indexOf(word) >= 0) { y = r[i].getBoundingClientRect(); return y.top >= q.top - 1 && y.bottom <= q.bottom + 1 || word + ' is at ' + Math.round(y.top) + ' of ' + Math.round(q.bottom); }
      return word + ' isn’t there: ' + r.length + ' rows, the last ' + (r.length ? ST.norm(r[r.length - 1].textContent).slice(0, 30) : '');
    }
    for (i = 1; i <= N; i++) {
      l.push({ id: 'oh' + i, title: 'OH recipe ' + i + '.', serves: 2, minutes: 0, ingredients: ['1 egg'], steps: ['Boil'], site: '', source: '', added: 1e12 - i });
      c.push({ id: 'c' + i, front: 'OH card ' + i + '.', back: 'b' });
      e[U.ymd(d)] = { text: 'OH day ' + (N + 1 - i) + '.', mood: 0 };
      d.setDate(d.getDate() + 1);
    }
    K.save(t, ['cook/recipes', 'cards/decks', 'journal/entries'], ['scrollMode']);
    K.set(t, { scrollMode: 'finger' });
    K.put(t, 'cook', 'recipes', l);
    K.put(t, 'cards', 'decks', [{ id: 'ohd', name: 'OH deck', cards: c, created: 1, updated: 1 }]);
    K.put(t, 'journal', 'entries', e);
    U.each([['cook', 'OH recipe ', null], ['cards', 'OH card ', 'OH deck'], ['journal', 'OH day ', 'History']], function (a) {
      t.launch(a[0]);
      if (a[2]) t.tap(a[2]);
      t.until(function () { return on(a[1] + '1.') === true || b().querySelectorAll('.row').length > 5 || 'not there yet'; }, a[0] + ' has its list')
        .ok(function () { return asHigh(b(), N); }, a[0] + ' is as high as all of its rows')
        .ok(function () { var n = b().querySelectorAll('.row').length; return n < 120 || n + ' rows'; }, 'and not all of them are drawn');
      t['do']('to its end', function () { b().scrollTop = b().scrollHeight; }).until(function () { return on(a[1] + N + '.'); }, 'the last is on the screen');
      t['do']('to its beginning', function () { b().scrollTop = 0; }).until(function () { return b().scrollTop === 0 && b().querySelectorAll('.row').length < 200 && ST.norm(b().textContent).indexOf(a[1] + '1.') >= 0; }, 'the first is there again');
      clean(t);
    });
    K.restore(t);
  }, { timeout: 120000 });

  T('Thousands: 2,000 notes, 3,000 tasks, 1,000 events on one day, 5,000 files: each opens, and its last can be reached', function (t) {
    function body() { var l = ST.layer().querySelectorAll('.body'); return l[l.length - 1]; }
    var t0 = 0, took = [], long = function (n) { return asHigh(body(), n); };
    K.save(t, KEYS, ['scrollMode']);
    empty(t);
    function many(n, one) { var l = []; for (var i = 0; i < n; i++) l.push(one(i)); return l; }
    t.step('all of them', function (done) {
      var today = D.ymd(0), l = [
        ['notes', 'items', many(2000, function (i) { return { id: 'oh' + i, title: 'OH note ' + (i + 1), body: 'some words of it', pinned: false, tags: [], created: 1e12 + i, updated: 1e12 - i }; })],
        ['todo', 'items', many(3000, function (i) { return { id: 'oh' + i, text: 'OH task ' + (i + 1), done: false, due: '', priority: 0, list: 'Personal', notes: '', created: i }; })],
        ['calendar', 'events', many(1000, function (i) { return { id: 'oh' + i, title: 'OH event ' + (i + 1), date: today, time: U.pad(Math.floor(i / 60)) + ':' + U.pad(i % 60), end: '', allDay: false, repeat: 'none', location: '', notes: '' }; })]];
      (function next() { var x = l.shift(); if (!x) return done(); KOS.kv(x[0]).put(x[1], x[2], function (e) { if (e) return done(e.message); next(); }); })();
    });
    // a folder of 5,000 files, the kernel's answer made here: all of it in one
    // step (the self-test looks at every row on the screen after each step,
    // which takes far longer than the page does)
    var real = KOS.get, files = many(5000, function (i) { return { name: 'OH file ' + (i + 1) + '.txt', path: 'OH/OH file ' + (i + 1) + '.txt', dir: false, size: 10, modified: 1e12 }; });
    t.step('a folder of 5,000 files, down to its last', function (done) {
      var s0 = 0, tries = 0, d = 0; // d: the page's own time (what follows is the self-test's: it looks at every row)
      function end(wrong) { KOS.get = real; if (wrong) bad.push(wrong); KOS.shell.home(); setTimeout(function () { done(); }, 200); }
      function drawn() {
        var b = body();
        took.push('files ' + d + ' ms');
        if (d > 8000) bad.push('5,000 files took ' + d + ' ms to draw');
        b.scrollTop = b.scrollHeight;
        setTimeout(function () {
          var l = b.querySelectorAll('.r-title'), e = l[l.length - 1], r = e && e.getBoundingClientRect(), q = b.getBoundingClientRect();
          if (!e || ST.norm(e.textContent) !== 'OH file 5000.txt') return end('the last of 5,000 files is ' + (e && ST.norm(e.textContent)) + ', of ' + l.length);
          end(r.bottom <= q.bottom + 1 && r.top >= q.top - 1 ? '' : 'the last of 5,000 files can’t be reached: it is at ' + Math.round(r.top) + ' of ' + Math.round(q.bottom));
        }, 200);
      }
      KOS.get = function (p, cb, o) {
        if (p.indexOf('/api/fs/list?path=OH') !== 0) return real.call(KOS, p, cb, o);
        setTimeout(function () {
          s0 = Date.now();
          try { cb(null, files); } catch (e) { return end('5,000 files: ' + e.message); }
          d = document.body.offsetHeight && Date.now() - s0;
          setTimeout(drawn, 0);
        }, 30);
        return null;
      };
      KOS.shell.launch('files', { path: 'OH' });
      (function wait() { if (!s0 && tries++ < 40) return setTimeout(wait, 100); if (!s0) end('Files never asked for the folder'); })();
    });
    U.each([['notes', {}, 'OH note 2000', 'finger'], ['todo', {}, 'OH task 3000', 'finger'], ['calendar', {}, 'OH event 1000', 'finger'], ['notes', {}, 'OH note 2000', 'pages']], function (a) {
      var name = a[0] + (a[3] === 'pages' ? ', page by page' : '');
      K.set(t, { scrollMode: a[3] });
      t['do']('open ' + name, function () { t0 = Date.now(); KOS.shell.launch(a[0], a[1]); })
        .until(function () { return now() === a[0] && K.all('#view .page .r-title').length > 3; }, name + ' opens', 20000)
        ['do']('how long', function () { var d = Date.now() - t0; took.push(name + ' ' + d + ' ms'); if (d > 8000) bad.push(name + ' took ' + d + ' ms to open'); })
        // (what isn’t drawn has its height all the same: the scroll bar and the number of pages say how much there is)
        .ok(function () { return long(+a[2].replace(/\D/g, '')); }, name + ' is as high as all of its rows')
        // (a long list draws the rest as it is scrolled: down until it doesn’t grow)
        .step('to the end of ' + name, function (done) {
          var n = 0, last = -1;
          (function go() {
            var b = body(), h = b.scrollHeight;
            b.scrollTop = h;
            var e = document.createEvent('HTMLEvents'); e.initEvent('scroll', false, false); b.dispatchEvent(e);
            if (h === last || n++ > 60) return setTimeout(done, 300);
            last = h;
            setTimeout(go, 200);
          })();
        });
      look(t, 'the last of ' + name, function () {
        var l = K.all('#view .page .r-title').filter(function (x) { return x.offsetWidth; }), e = l[l.length - 1], b = body().getBoundingClientRect(), r = e.getBoundingClientRect();
        var it = l.filter(function (x) { return ST.norm(x.textContent) === a[2]; })[0];
        if (!it) return a[2] + ' isn’t in the list: ' + l.length + ' rows, the last is ' + ST.norm(e.textContent);
        r = it.getBoundingClientRect();
        return r.bottom <= b.bottom + 1 && r.top >= b.top - 1 || a[2] + ' is at ' + Math.round(r.top) + ' of ' + Math.round(b.bottom);
      });
      t['do']('open the last', function () { t0 = Date.now(); var r = K.row(a[2]); if (r) r.click(); }).wait(500);
      look(t, 'the last of ' + name + ', opened', function () { var f = ST.layer().querySelector('input'); return (ST.layer().textContent + (f ? f.value : '')).indexOf(a[2]) >= 0 && ST.layer().querySelectorAll('.r-title').length < 100 || ST.textIn().slice(0, 60); });
      clean(t);
    });
    t.note(function () { return took.join(', '); });
    // Find, Home and the notifications with all of that behind them
    t['do']('Find', function () { t0 = Date.now(); KOS.shell.openFind(); }).type('$.search input', 'OH event 1000').wait(500);
    look(t, 'Find among six thousand', function () { return !!K.row('OH event 1000') || K.titles().join().slice(0, 80); });
    clean(t);
    K.restore(t);
  }, { timeout: 170000 });

  T('Two things of one name: both stay, and each opens its own', function (t) {
    K.save(t, KEYS);
    empty(t);
    function two(o) { return [0, 1].map(function (i) { var x = U.clone(o); x.id = 'oh' + i; for (var k in x) if (x[k] === '#') x[k] = i ? 'second' : 'first'; return x; }); }
    t.step('two of each', function (done) {
      var today = D.ymd(0), l = [
        ['notes', 'items', two({ title: 'OH same', body: '#', pinned: false, tags: [], created: 1, updated: 1 })],
        ['todo', 'items', two({ text: 'OH same', done: false, due: '', priority: 0, list: 'Personal', notes: '#', created: 1 })],
        ['calendar', 'events', two({ title: 'OH same', date: today, time: '', end: '', allDay: true, repeat: 'none', location: '#', notes: '' })],
        ['wallet', 'items', two({ name: 'OH same', kind: 'text', code: '#', note: '', until: '', created: 1 })],
        ['cook', 'recipes', two({ title: 'OH same', serves: 2, minutes: 0, ingredients: ['1 egg'], steps: ['Boil'], site: '#', source: 'http://x.invalid', added: 1 }).map(function (r, i) { r.steps = [i ? 'second' : 'first']; return r; })],
        ['cards', 'decks', two({ name: 'OH same', cards: [], created: 1, updated: 1 }).map(function (d, i) { d.cards = [{ id: 'c' + i, front: i ? 'second' : 'first', back: 'b' }]; return d; })]];
      (function next() { var x = l.shift(); if (!x) return done(); KOS.kv(x[0]).put(x[1], x[2], function (e) { if (e) return done(e.message); next(); }); })();
    });
    U.each(['notes', 'todo', 'calendar', 'wallet', 'cook', 'cards'], function (app) {
      var got = [];
      U.each([0, 1], function (i) {
        t.launch(app).wait(250)['do'](app + ', number ' + (i + 1), function () {
          if (!i) got = [];
          var l = rowsNamed('OH same');
          if (l.length !== 2) throw new Error(l.length + ' of the two are in the list');
          l[i].click();
        }).wait(500)['do']('which', function () {
          var s = ST.layer().textContent;
          U.each(ST.layer().querySelectorAll('input, textarea'), function (f) { s += ' ' + f.value; });
          got.push(/first/.test(s) && !/second/.test(s) ? 'first' : /second/.test(s) && !/first/.test(s) ? 'second' : 'both or neither: ' + ST.textIn().slice(0, 60));
        });
      });
      look(t, 'the two in ' + app, function () { return got.slice().sort().join() === 'first,second' || got.join(); });
    });
    // from Find, too
    U.each([0, 1], function (i) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'OH same').wait(400);
      look(t, 'Find has all twelve', function () { return K.titles().filter(function (x) { return x === 'OH same'; }).length === 12 || K.titles().filter(function (x) { return x === 'OH same'; }).length + ' of 12'; });
      clean(t);
    });
    // made again under a name that is there: a task, a habit; a file is refused in words
    MF.write(t, 'documents/OH same.txt', 'first');
    t.launch('files', { path: 'documents' }).until(function () { return K.titles().length > 0; }, 'documents').tap('New').tap('New text file');
    noToast(t).type('$input', 'OH same.txt').tap('Create').wait(300);
    look(t, 'a file of that name', function () { return refused(/already exists/, 'OH same.txt'); });
    t.tap('Cancel').noOverlay();
    t.api('GET', '/api/fs/read?path=documents%2FOH%20same.txt', null, function (d) { return String(d).indexOf('first') === 0; });
    clean(t);
    MF.remove(t, 'documents/OH same.txt');
    K.restore(t);
  });

  T('A thing deleted while it is open or found somewhere else: no error, and the page says it is gone', function (t) {
    K.save(t, KEYS.concat(['clock/cities', 'sketch/items']), ['homeWidgetIds', 'homeWidgets']);
    empty(t);
    var THINGS = [
      ['a note', 'notes', 'items', { id: 'oh1', title: 'OH gone', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }],
      ['a task', 'todo', 'items', { id: 'oh1', text: 'OH gone', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }],
      ['an event', 'calendar', 'events', { id: 'oh1', title: 'OH gone', date: '2026-12-20', time: '', end: '', allDay: true, repeat: 'none', location: '', notes: '' }],
      ['a pass', 'wallet', 'items', { id: 'oh1', name: 'OH gone', kind: 'text', code: '1', note: '', until: '', created: 1 }],
      ['a recipe', 'cook', 'recipes', { id: 'oh1', title: 'OH gone', serves: 2, minutes: 0, ingredients: ['1 egg'], steps: ['Boil'], source: '', site: '', added: 1 }],
      ['a deck', 'cards', 'decks', { id: 'oh1', name: 'OH gone', cards: [{ id: 'c', front: 'a', back: 'b' }], created: 1, updated: 1 }],
      ['a sketch', 'sketch', 'items', { id: 'oh1', title: 'OH gone', strokes: [{ t: 'pen', s: 1, c: 0, p: [10, 10, 40, 40] }], created: 1, updated: 1 }]
    ];
    // found, then deleted, then tapped
    var early = false;
    U.each(THINGS, function (x) {
      K.put(t, x[1], x[2], [x[3]]);
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'OH gone').until(function () { return !!K.row('OH gone'); }, x[0] + ' is found');
      K.put(t, x[1], x[2], []);
      noToast(t)['do']('tap what was found', function () {
        var r = K.row('OH gone');
        // (the search may have come back once more in between, on a busy PC: then
        // it isn't in the list any more, which is as right)
        early = !r;
        if (r) r.click();
      }).wait(500);
      look(t, x[0] + ' deleted between Find and the tap', function () {
        var s = ST.layer().textContent + ' ' + ST.toasts.map(function (q) { return q.text; }).join(' ');
        if (early) return !K.row('OH gone') || 'it came back';
        if (now() !== x[1]) return 'it is ' + now();
        return /deleted|gone|no longer|isn.t (there|here)|not there|any more/i.test(s) || 'nothing says so: ' + ST.textIn().slice(0, 70);
      });
      clean(t);
    });
    // open, then deleted from the computer, then used
    U.each([['notes', THINGS[0], 'More'], ['todo', THINGS[1], 'Save'], ['wallet', THINGS[3], 'Edit'], ['cook', THINGS[4], 'Edit'], ['cards', THINGS[5], 'More']], function (o) {
      var x = o[1];
      K.put(t, x[1], x[2], [x[3]]);
      t.launch(x[1]).tap('OH gone').wait(200);
      K.put(t, x[1], x[2], []);
      t.wait(200)['do'](o[2] + ' in what is gone', function () { var e = ST['find'](o[2]); if (e) e.click(); }).wait(300);
      look(t, x[0] + ' deleted while it is open', function () { return now() === x[1] && ST.textIn().length > 5 && !/undefined|NaN/.test(ST.textIn()) || ST.textIn().slice(0, 60); });
      clean(t);
    });
    // the city a widget shows
    K.put(t, 'clock', 'cities', [{ id: 'oh1', name: 'OH city', label: 'OH city', tz: 'UTC', off: 0, dst: '' }]);
    K.set(t, { homeWidgetIds: ['world', 'note', 'tasks'], homeWidgets: true });
    t.home().until(function () { return ST.textIn().indexOf('OH city') >= 0; }, 'the widget shows the city');
    K.put(t, 'clock', 'cities', []);
    t.launch('clock').home().wait(400);
    look(t, 'the widget of a city that is gone', function () { return ST.textIn().indexOf('OH city') < 0 && /Add a city/.test(ST.textIn()) || ST.textIn().slice(0, 120); });
    K.restore(t);
  });

  T('Undo pressed twice, and after leaving the page: the thing comes back once', function (t) {
    function undo() { return document.querySelector('#toast .toast-act'); }
    // two taps at Undo’s place, the second on whatever is there then
    function undoTwice(where) {
      t.until(function () { return !!undo() && toastNow() !== '' || 'the message is “' + toastNow() + '”, on ' + now() + ': ' + ST.textIn().slice(0, 90); }, where + ': Undo is offered')
        // (a person came here by a tap somewhere else. Without one, this first tap is in the place where
        // the last Undo stood, and while the page is still at work it counts as that one's second tap:
        // on the Kindle, 29 Dec 2026)
        ['do']('something else was tapped before', function () { ST.mouse(document.body, 'click', 0, 0); })
        .step('Undo, twice', function (done) { var p = mid(undo()); press(p[0], p[1]); setTimeout(function () { press(p[0], p[1]); setTimeout(done, 500); }, 130); });
    }
    K.save(t, KEYS);
    empty(t);
    var one = [{ id: 'oh1', text: 'OH task', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }, { id: 'oh2', text: 'OH other', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 2 }];
    function tick(n) { return t['do']('tick ' + n, function () { K.row(n).querySelector('.check').click(); }).wait(250); }
    K.put(t, 'todo', 'items', one);
    t.launch('todo');
    tick('OH task');
    undoTwice('To-Do');
    kept(t, 'a task unticked twice', 'todo/items', function (l) { return l.length === 2 && !l[0].done && !l[1].done || JSON.stringify(l.map(function (x) { return x.text + (x.done ? ' done' : ''); })); });
    look(t, 'To-Do after two Undos', function () { return now() === 'todo' && !ui.hasOverlay() && K.titles().length >= 2 || ST.textIn().slice(0, 60); });
    // a repeating one: its next copy goes, once
    K.put(t, 'todo', 'items', [{ id: 'oh1', text: 'OH daily', done: false, due: '2026-12-24', priority: 0, list: 'Personal', notes: '', repeat: 'daily', created: 1 }]);
    t.launch('todo');
    tick('OH daily');
    t['do']('Home, with Undo still there', function () { KOS.shell.home(); }).wait(200);
    undoTwice('Home');
    kept(t, 'a repeating task, undone from Home', 'todo/items', function (l) { return l.length === 1 && !l[0].done || JSON.stringify(l.map(function (x) { return x.text + (x.done ? ' done' : ''); })); });
    look(t, 'Home after it', function () { return now() === 'home' && !ui.hasOverlay() || 'the second tap opened ' + now(); });
    t.launch('todo');
    look(t, 'To-Do, opened again', function () { return K.titles().filter(function (x) { return x === 'OH daily'; }).length === 1 || K.titles().join(); });
    // a habit
    K.put(t, 'habits', 'items', [{ id: 'oh1', name: 'OH habit', icon: 'habit', target: 7, log: {}, created: 1 }]);
    t.launch('habits')['do']('check in', function () { document.querySelector('#view .page .hb-row .check').click(); }).wait(250);
    kept(t, 'the check-in', 'habits/items', function (l) { return Object.keys(l[0].log).length === 1 || JSON.stringify(l[0].log); });
    t['do']('another app', function () { KOS.shell.launch('clock'); }).wait(200);
    undoTwice('Clock');
    kept(t, 'the check-in undone from Clock', 'habits/items', function (l) { return Object.keys(l[0].log).filter(function (k) { return l[0].log[k]; }).length === 0 || JSON.stringify(l[0].log); });
    // Today’s own field
    K.put(t, 'todo', 'items', []);
    t.launch('today').wait(300).type('$input', 'OH from today', { enter: true });
    kept(t, 'added from Today', 'todo/items', function (l) { return l.length === 1 || l.length + ' tasks'; });
    undoTwice('Today');
    kept(t, 'taken back in Today', 'todo/items', function (l) { return !l.length || l.length + ' tasks, the last tap: ' + JSON.stringify(ui.tapSeen()); });
    clean(t);
    // put back from Recently deleted, twice
    K.put(t, 'notes', 'items', [{ id: 'oh1', title: 'OH back', body: 'x', pinned: false, tags: [], created: 1, updated: 1 }]);
    t.launch('notes').tap('OH back').tap('More').tap('Delete note').tap('Delete').wait(300).launch('settings', { section: 'bin' }).wait(300);
    t['do']('what is deleted', function () { K.row(/^OH back/).click(); }).wait(250);
    twice(t, 'Put back', 130);
    kept(t, 'a note put back twice', 'notes/items', function (l) { return l.length === 1 || l.length + ' notes'; });
    clean(t);
    K.restore(t);
  });

  // ------------------------------------------------------------ settings

  var PLAIN = { textScale: 1, bigTargets: false, oneHand: 'off', scrollMode: 'finger' };
  // to page p (from 0) of part n; the reader takes the last page for one too far
  function toPage(n, p) { reader().go(n, function (f) { return Math.min(p, f.pages.length - 1); }); }
  function reader() { return KOS.reader.page && KOS.reader.page.reader; }
  function openBook(t, title) {
    return t.launch('library').tap(title || 'Self-test Book').until(function () { return !!reader() && reader().at().pages > 0 && !!KOS.reader.page.el.parentNode; }, 'the book opens', 15000);
  }

  T('Text size, theme, font, targets, one hand and scrolling changed with a dialog, a book or a game open: it follows, nothing is cut', function (t) {
    var CHANGES = [{ textScale: 1.4 }, { theme: 'ink' }, { font: 'serif' }, { bigTargets: true }, { scrollMode: 'pages' }, { oneHand: 'left' }, { textScale: 0.85 }];
    var place = null, box = function () { var l = document.querySelectorAll('#overlay .dialog, #overlay .sheet'); return l[l.length - 1]; };
    K.save(t, KEYS.concat(['library/places', 'library/look', 'library/readerHint']), ['textScale', 'theme', 'font', 'bigTargets', 'scrollMode', 'oneHand']);
    K.set(t, PLAIN);
    function follow(what, check) {
      U.each(CHANGES, function (c) {
        t.step(what + ' and ' + JSON.stringify(c), function (done) { S.set(U.clone(c), function (e) { setTimeout(function () { done(e && e.message); }, 350); }); });
        look(t, what + ' with ' + JSON.stringify(c), function () {
          if (c.theme && !U.hasClass(document.body, 't-ink')) return 'the theme didn’t follow';
          if (c.font && !U.hasClass(document.body, 'f-serif')) return 'the font didn’t follow';
          return check(c);
        });
      });
      t.step('plain again', function (done) { S.set(U.extend({ theme: 'paper', font: 'sans' }, PLAIN), function () { setTimeout(done, 300); }); });
    }
    function dialogOn() {
      var b = box(), r = b && b.getBoundingClientRect(), l = b ? b.querySelectorAll('button') : [];
      if (!b) return 'the dialog is gone';
      if (r.top < -1 || r.bottom > window.innerHeight + 1 || r.left < -1 || r.right > window.innerWidth + 1) return 'it goes from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' of ' + window.innerHeight;
      for (var i = 0; i < l.length; i++) { var q = l[i].getBoundingClientRect(); if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) return '“' + ST.norm(l[i].textContent) + '” is outside it'; }
      return true;
    }
    t.launch('todo')['do']('a question', function () { ui.confirm('Delete the task you are looking at?', 'You can put it back from Recently deleted for 30 days.', 'Delete', function () { bad.push('it was answered'); }, true); }).wait(200);
    follow('a question', dialogOn);
    t.tap('Cancel').launch('files').tap('New').tap('New folder').type('Folder name', 'OH half a na', { keep: true });
    follow('a field with the keyboard', function () { var f = box() && box().querySelector('input'); return dialogOn() === true ? f.value === 'OH half a na' || 'its words are gone' : dialogOn(); });
    clean(t);
    MF.kvDel(t, 'library', 'places');
    MF.kvDel(t, 'library', 'look');
    K.put(t, 'library', 'readerHint', true);
    openBook(t);
    t['do']('to the middle', function () { toPage(4, 3); }).wait(700)['do']('where', function () { place = reader().at(); });
    follow('a book', function () {
      var a = reader().at(), r = KOS.reader.page.el.getBoundingClientRect();
      if (a.part !== place.part) return 'it went from part ' + place.part + ' to ' + a.part;
      if (Math.abs(a.pct - place.pct) > 4) return 'it went from ' + place.pct + '% to ' + a.pct + '%';
      return a.pages > 0 && r.right <= window.innerWidth + 1 || 'the page is ' + Math.round(r.right) + ' wide';
    });
    t.ok(function () { return reader().at().page === place.page || 'page ' + reader().at().page + ', it was ' + place.page; }, 'and with everything as it was, on the same page');
    clean(t);
    if (SK) {
      SK.on(t);
      U.each(['com.andrythebeast.2048', 'com.andrythebeast.sudoku', 'com.andrythebeast.wordsearch'], function (id) {
        t.seed(id, 'game', null).openApp(id, function (d) { var p = d.getElementById('panel'); return d.querySelectorAll('#board td, #grid td').length > 5 || !!p && SK.visible(p); })
          ['do']('begin', function () { var p = SK.doc().getElementById('panel'), b = p && SK.visible(p) && p.querySelector('[data-l]'); if (b) b.click(); }).wait(500);
        follow(id.split('.').pop(), function (c) {
          var d = SK.doc(), f = SK.frame().getBoundingClientRect(), b = d && d.querySelector('#board, #grid');
          if (!d || !b) return 'the game is gone';
          var r = b.getBoundingClientRect(), p = d.getElementById('panel');
          if (p && SK.visible(p)) r = (p.firstElementChild || p).getBoundingClientRect();
          return r.right <= f.width + 1 && r.left >= -1 && f.right <= window.innerWidth + 1 || 'its board goes from ' + Math.round(r.left) + ' to ' + Math.round(r.right) + ' of ' + Math.round(f.width);
        });
        t.home();
      });
    }
    K.restore(t);
  }, { timeout: 170000 });

  T('Every switch off, no widget, no favourite, every app in a category of its own: Settings and the way back are still there', function (t) {
    var was = null;
    t.step('every switch off', function (done) {
      was = U.clone(S.all());
      var p = {};
      (function off(from, to) {
        for (var k in from) {
          if (!from.hasOwnProperty(k) || /^(setupDone|kids|appLock|store|claude|dev|lab)$/.test(k)) continue;
          if (from[k] === true) to[k] = false;
          else if (from[k] && typeof from[k] === 'object' && !(from[k] instanceof Array)) { to[k] = {}; off(from[k], to[k]); }
        }
      })(was, p);
      p.dock = []; p.homeWidgetIds = []; p.homeWidgets = false; p.gestures = false; p.homeApps = [];
      p.homeCats = [{ id: 'own-1', name: 'OH box', apps: KOS.apps.list().map(function (a) { return a.id; }) }];
      p.homeCategory = 'own-1';
      S.set(p, function (e) { done(e && e.message); });
    });
    t.home().wait(400);
    look(t, 'Home', function () { return K.all('#view .app').length > 10 || K.all('#view .app').length + ' apps on Home'; });
    look(t, 'the bar', function () { return !!document.querySelector('#silk [aria-label="Home"]') && !!document.querySelector('#silk [aria-label="Find"]') && !!document.querySelector('#silk .sk-stat') || ST.norm(document.getElementById('silk').textContent); });
    // three ways into Settings: its icon, quick settings, Find
    t.tap('Settings').until(function () { return now() === 'settings'; }, 'Settings from Home').back();
    look(t, 'Back to Home', function () { return now() === 'home'; });
    t.tap(ST.sa.stat).tap('Settings').until(function () { return now() === 'settings'; }, 'Settings from quick settings').home();
    t['do']('Find from the bar', function () { document.querySelector('#silk [aria-label="Find"]').click(); }).type('$.search input', 'settings').until(function () { return !!K.row('Settings'); }, 'Find has it')['do']('open it', function () { K.row('Settings').click(); })
      .until(function () { return now() === 'settings'; }, 'Settings from Find');
    U.each(KOS.apps.list().filter(function (a) { return a.builtin !== false && !/\./.test(a.id) && !/selftest|welcome/.test(a.id); }).slice(0, 30), function (a) {
      t['do'](a.name, function () { KOS.shell.launch(a.id); }).wait(120);
      look(t, a.name + ' with every switch off', function () { return now() === a.id && ST.textIn().length > 3 || 'it is ' + now(); });
    });
    t.home().step('as before', function (done) { var b = U.clone(was); delete b.kids; delete b.appLock; b.homeCats = b.homeCats || []; b.homeApps = b.homeApps || []; b.homeWidgetIds = b.homeWidgetIds || ['weather', 'agenda', 'tasks']; b.dock = b.dock || ['notes', 'todo', 'calendar', 'store']; b.homeCategory = b.homeCategory || 'all'; S.set(b, function (e) { done(e && e.message); }); })
      .ok(function () { return S.get('homeCategory') !== 'own-1' && S.get('dock', []).length > 0; }, 'the settings are back');
  });

  // digits on the PIN pad
  function digits(t, s) {
    return t.step('enter ' + s.replace(/\d/g, '•'), function (done) {
      for (var i = 0; i < s.length; i++) {
        var k = K.all('.pin-keys td').filter(function (x) { return ST.norm(x.textContent) === s.charAt(i); })[0];
        if (!k) return done('no key ' + s.charAt(i));
        k.click();
      }
      setTimeout(done, 100);
    });
  }
  function unlock(t) {
    return t.step('App lock off, its PIN taken out of the kernel’s secrets', function (done) {
      KOS.api('DELETE', '/api/secrets/appLockPin', null, function () {
        KOS.post('/api/applock/off', {}, function (e) { S.apply({ appLock: { apps: [] } }); KOS.appLock.refresh(function () { done(e && e.message); }); });
      });
    });
  }

  T('Settings locked and the PIN forgotten: nothing opens without it, there is a way, and it is written where it can be read', function (t) {
    var doc = '';
    unlock(t).step('Settings and Notes are locked', function (done) {
      KOS.post('/api/applock/pin', { pin: '1357' }, function (e) {
        if (e) return done(e.message);
        KOS.post('/api/applock/apps', { pin: '1357', apps: ['settings', 'notes'] }, function (e2) { S.apply({ appLock: { apps: ['settings', 'notes'] } }); KOS.appLock.refresh(function () { done(e2 && e2.message); }); });
      });
    }).home();
    U.each([['its icon', function () { KOS.shell.launch('settings'); }], ['a section from Find', function () { KOS.shell.launch('settings', { section: 'applock' }, { stack: true }); }], ['Recently deleted', function () { KOS.shell.launch('settings', { section: 'bin', only: true }, { stack: true }); }]], function (w) {
      t['do'](w[0], w[1]).until(function () { return !!K.one('.pin-pad'); }, 'the PIN is asked for');
      digits(t, '9999').tap({ text: 'Unlock', 'in': '#overlay .pin-pad' }).wait(400);
      look(t, 'a wrong PIN, by ' + w[0], function () { return now() !== 'settings' && /wrong|not the PIN|try/i.test(K.text('.pin-msg')) || 'it says “' + K.text('.pin-msg') + '”'; });
      t['do']('is the way out written on it', function () { doc += ' ' + ST.textIn(); }).tap({ text: 'Cancel', 'in': '#overlay .pin-pad' }).noOverlay();
      look(t, 'Cancel, by ' + w[0], function () { return now() === 'home' || 'it is ' + now(); });
    });
    t.step('the manual’s words', function (done) {
      var l = ['app-lock', 'faq', 'troubleshooting', 'privacy-and-security'];
      (function next() { var f = l.shift(); if (!f) return done(); KOS.get('/api/manual?page=' + f, function (e, d) { doc += ' ' + (e ? '' : d.text); next(); }); })();
    });
    t.ok(function () { return doc.length > 2000 || 'the manual didn’t come'; }, 'the manual’s chapters');
    look(t, 'the forgotten PIN', function () { return /forg[eo]t(ten)?[^.]{0,40}PIN|PIN[^.]{0,40}forgotten/i.test(doc.replace(/\*\*Turn off App lock\*\* forgets the PIN/, '')) || 'neither the PIN pad nor the manual’s App lock, FAQ, Troubleshooting or Privacy chapters say what to do'; });
    // the way itself: without its PIN (config/secrets.json, from the computer) a list of locked apps locks nothing
    t.step('the PIN taken out of the secrets', function (done) { KOS.api('DELETE', '/api/secrets/appLockPin', null, function (e) { KOS.appLock.refresh(function () { done(e && e.message); }); }); })
      .launch('settings', { section: 'applock' }).until(function () { return now() === 'settings' && !K.one('.pin-pad'); }, 'Settings opens again')
      .launch('notes').until(function () { return now() === 'notes' && !K.one('.pin-pad'); }, 'and so does Notes');
    unlock(t);
  });

  T('A Kids profile without a PIN or an app doesn’t start; inside it, no way out by Find, a link, a swipe or a restart', function (t) {
    t.step('no PIN yet, no apps', function (done) {
      KOS.api('DELETE', '/api/secrets/kidsPin', null, function () {
        KOS.post('/api/kids/start', { apps: ['clock'] }, function (e, o, st) {
          if (st !== 400) return done('it started without a PIN: ' + st);
          KOS.post('/api/kids/pin', { pin: '2468' }, function (e2) {
            if (e2) return done(e2.message);
            KOS.post('/api/kids/start', { apps: [] }, function (e3, o3, st3) { done(st3 === 400 ? null : 'it started without an app: ' + st3); });
          });
        });
      });
    }).step('two apps, and in', function (done) {
      KOS.post('/api/kids/start', { apps: ['clock', 'calculator'] }, function (e) { S.apply({ kids: { on: true, apps: ['clock', 'calculator'] } }); setTimeout(function () { done(e && e.message); }, 400); });
    }).home()['do']('KindleOS starts again', function () { ST.save(); location.reload(); }).wait(8000)['do']('it didn’t restart', function () { return false; });
  }, { reloads: true, after: function (t) {
    t['do']('nothing wrong yet', function () { bad = []; }).until(function () { return now() === 'home' && K.all('#view .app').length > 0; }, 'Home');
    look(t, 'after a restart', function () { var l = K.all('#view .app .a-name').map(function (e) { return ST.norm(e.textContent); }).sort().join(); return KOS.kids.on() && l === 'Calculator,Clock' || 'Home has ' + l; });
    U.each(['settings', 'store', 'notes', 'files', 'selftest', 'claude', 'web'], function (id) {
      t['do']('open ' + id, function () { KOS.shell.launch(id, {}, { stack: true }); }).wait(150);
      look(t, id + ' in the Kids profile', function () { return now() !== id || 'it opened'; });
      t['do']('Home', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); KOS.shell.home(); });
    });
    U.each(['settings', 'pin', 'store', 'wifi', 'dark'], function (q) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', q).wait(300);
      look(t, 'Find “' + q + '”', function () { return !K.row(/^(Settings|Store|Kids profile|App lock|Wi.Fi)$/) || 'it offers ' + K.titles().join(); });
      t['do']('Home', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); KOS.shell.home(); });
    });
    // the calls behind the buttons
    U.each([['POST', '/api/settings/reset', {}], ['POST', '/api/kids/pin', { pin: '0000' }], ['DELETE', '/api/secrets/kidsPin', null], ['PUT', '/api/settings', { kids: { on: false } }]], function (c) {
      t.step(c[0] + ' ' + c[1], function (done) { KOS.api(c[0], c[1], c[2], function () { KOS.get('/api/kids', function (e, d) { if (!d || !d.on || !d.hasPin) bad.push(c[1] + ' undid the profile'); done(); }); }); });
    });
    t['do']('quick settings', function () { KOS.shell.quickSettings(); }).tap('Leave Kids').until(function () { return !!K.one('.pin-pad'); }, 'the PIN is asked for');
    digits(t, '1111').tap({ text: 'Unlock', 'in': '#overlay .pin-pad' }).wait(400);
    look(t, 'a wrong PIN', function () { return KOS.kids.on() && !!K.one('.pin-pad') || 'it let them out'; });
    digits(t, '2468').tap({ text: 'Unlock', 'in': '#overlay .pin-pad' }).until(function () { return !KOS.kids.on(); }, 'the right one lets the parent out');
    look(t, 'after the Kids profile', function () { return K.all('#view .app').length > 10 && !ui.hasOverlay(); });
    t.step('its PIN and apps are gone', function (done) { KOS.api('DELETE', '/api/secrets/kidsPin', null, function () { done(); }); })
      .ok(function () { return !bad.length || bad.join('; '); }, 'as it should be, everywhere');
  } });

  T('Reset all settings in the middle of a note, a timer and locked apps: a working setup and Home, and the note is there', function (t) {
    t.step('remember the settings', function (done) { var all = U.clone(S.all()); delete all.kids; delete all.appLock; ST.state.ohSnap = all; ST.save(); done(); });
    unlock(t);
    K.put(t, 'notes', 'items', []);
    t.step('Files is locked', function (done) { KOS.post('/api/applock/pin', { pin: '1357' }, function () { KOS.post('/api/applock/apps', { pin: '1357', apps: ['files'] }, function (e) { S.apply({ appLock: { apps: ['files'] } }); KOS.appLock.refresh(function () { done(e && e.message); }); }); }); })
      .step('another look', function (done) { S.set({ theme: 'ink', textScale: 1.4, homeCategory: 'nosuch', dock: ['clock'] }, function (e) { done(e && e.message); }); })
      .step('a timer', function (done) { KOS.kv('clock').put('timer', { state: 'run', total: 600000, end: Date.now() + 600000, remain: 600000 }, function () { done(); }); })
      .launch('notes').tap('New note').type('Title', 'OH in the middle').type('$textarea', 'half a sentence', { keep: true })
      // (Reset is in Settings: the way there leaves the note)
      .home().tap(ST.sa.stat).tap('Settings').until(function () { return now() === 'settings'; }, 'Settings')['do']('Advanced', function () { KOS.shell.launch('settings', { section: 'advanced' }); }).tap('Reset all settings')
      ['do']('kept for after it', function () { ST.save(); }).tap('Reset')
      .wait(8000)['do']('it didn’t reload', function () { return false; });
  }, { reloads: true, after: function (t) {
    t['do']('nothing wrong yet', function () { bad = []; }).until(function () { return now() === 'welcome'; }, 'the setup opens');
    look(t, 'the look', function () { return U.hasClass(document.body, 't-paper') && +S.get('textScale', 1) === 1 || document.body.className; });
    t.step('the settings from before', function (done) { var s = ST.state.ohSnap; delete ST.state.ohSnap; ST.save(); if (!s) return done('they were lost'); S.set(s, function (e) { done(e && e.message); }); })
      .home();
    look(t, 'Home', function () { return now() === 'home' && K.all('#view .app').length > 10 && !ui.hasOverlay(); });
    kept(t, 'the note being written', 'notes/items', function (l) { return l.length === 1 && l[0].title === 'OH in the middle' && l[0].body === 'half a sentence' || JSON.stringify(l).slice(0, 100); });
    look(t, 'the apps that were locked', function () { return KOS.appLock.apps().join() === '' || KOS.appLock.apps().join() === 'files'; });
    unlock(t);
    K.put(t, 'notes', 'items', []);
    t.step('no timer', function (done) { KOS.kv('clock').put('timer', { state: 'idle', total: 0, end: 0, remain: 0 }, function () { done(); }); })
      .ok(function () { return !bad.length || bad.join('; '); }, 'as it should be, everywhere');
  } });

  T('Settings nobody would write (a file changed by hand, another version’s): the defaults, no error, and Settings to put them right', function (t) {
    var rem1 = 0;
    var ODD = [{ textScale: 'big' }, { textScale: 0 }, { textScale: 99 }, { textScale: -1 }, { theme: 7 }, { theme: 'nosuch' }, { font: 'nosuch' }, { font: 5 }, { iconStyle: 'nosuch' }, { dock: 5 }, { dock: 'notes' }, { dock: [null, 'nosuch', 7, {}] },
      { homeWidgetIds: 'x' }, { homeWidgetIds: 3 }, { homeWidgetIds: [null, {}, 'nosuch'] }, { homeColumns: 0 }, { homeColumns: 'four' }, { homeColumns: 99 }, { homeLayout: 3 }, { homeCategory: { a: 1 } }, { homeApps: 'x' }, { homeApps: [null, 3] }, { homeCats: 4 },
      { homeCats: [null, 7, { id: 5 }] }, { scrollMode: 'sideways' }, { oneHand: 5 }, { batterySaver: 'yes' }, { sticky: 3 }, { fullRefreshEvery: 'often' }, { cleanMode: 9 }, { gestures: 'x' }, { lockscreen: 7 }, { keyboard: 'x' }, { weekStart: 'monday' }, { clock24h: 'maybe' }, { units: 9 }, { owner: 12 }, { countdown: 'x' }, { location: 'here' }, { timezone: 'Mars/Base' }, { notify: 4 }];
    K.save(t, [], ['theme']);
    t.home()['do']('the size of a letter', function () { rem1 = parseFloat(window.getComputedStyle(document.documentElement).fontSize); });
    U.each(ODD, function (p) {
      var k = Object.keys(p)[0], v = JSON.stringify(p);
      t.step(v, function (done) {
        var was = U.clone(S.all()[k]), n = K.errors.length, wrong = [];
        function check(where, ok) { if (ok !== true) wrong.push(where + (ok ? ' ' + ok : '')); }
        function step2() {
          var steps = [
            function () { KOS.shell.home(); },
            function () {
              var a = K.all('#view .app'), f = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
              check('Home', now() === 'home' && a.length > 5 || a.length + ' apps');
              if (a[0]) { var r = a[0].getBoundingClientRect(); check('an app on Home', r.width > 40 && r.width <= window.innerWidth && r.height > 30 || Math.round(r.width) + ' × ' + Math.round(r.height)); }
              check('the letters', f > rem1 * 0.6 && f < rem1 * 2.2 || f + ' px, usually ' + rem1);
              check('the bar', !!document.querySelector('#silk [aria-label="Home"]') && !!document.querySelector('#silk .sk-stat'));
              KOS.shell.launch('settings');
            },
            function () { check('Settings', now() === 'settings' && K.titles().length > 10 || K.titles().length + ' rows'); KOS.shell.launch('settings', { section: 'home' }); },
            function () { check('Settings › Home screen', ST.textIn().length > 40 || ST.textIn()); KOS.shell.quickSettings(); },
            function () { check('quick settings', !!K.one('.qs-grid')); while (ui.hasOverlay()) ui.closeTopOverlay(); }
          ];
          (function next() {
            var f = steps.shift();
            if (f) { try { f(); } catch (e) { check('a step stopped:', e.message); } return setTimeout(next, 90); }
            if (K.errors.length > n) wrong.push('an error was thrown: ' + K.errors[n]);
            K.errors.length = n;
            if (wrong.length) bad.push(v + ': ' + wrong.join(', '));
            back();
          })();
        }
        function back() {
          var q = {};
          q[k] = was === undefined ? null : was;
          try { S.set(q, function () { while (ui.hasOverlay()) ui.closeTopOverlay(); done(); }); } catch (e) { bad.push('setting ' + k + ' right again threw: ' + e.message); S.all()[k] = was; done(); }
        }
        var gone = false;
        try { S.set(U.clone(p), function () { gone = true; setTimeout(step2, 60); }); } catch (e) { wrong.push('taking it in threw: ' + e.message); if (!gone) setTimeout(step2, 300); }
      });
    });
    K.restore(t);
  }, { timeout: 170000 });

  T('Lists of an older version, half written or of the wrong kind: every app opens, Home, Today and Find too', function (t) {
    var L1 = ['notes/items', 'todo/items', 'todo/lists', 'calendar/events', 'habits/items', 'wallet/items', 'cook/recipes', 'cards/decks', 'journal/entries', 'bin/items', 'clock/cities', 'clock/alarms', 'clock/timer', 'sketch/items', 'focus/log', 'library/places', 'files/prefs'];
    K.save(t, L1, ['homeWidgetIds', 'homeWidgets']);
    K.set(t, { homeWidgetIds: ['agenda', 'tasks', 'note'], homeWidgets: true });
    U.each([['a word', 'x'], ['a number', 7], ['a list of rubbish', [null, 7, 'x', {}, { id: 'oh1' }, []]], ['another shape', { a: 1, items: [] }]], function (v) {
      U.each(L1, function (k) {
        var a = k.split('/');
        t.step(k + ' is ' + v[0], function (done) {
          var n = K.errors.length, wrong = '';
          KOS.api('PUT', '/api/kv/' + k, JSON.stringify(v[1]), function () {
            if (KOS.kvForget) KOS.kvForget(a[0], a[1]);
            try { localStorage.setItem('kos.kv.' + k, JSON.stringify(v[1])); } catch (e) {}
            try { KOS.shell.home(); KOS.shell.launch(a[0] === 'bin' ? 'settings' : a[0], a[0] === 'bin' ? { section: 'bin' } : a[0] === 'clock' ? { tab: a[1] === 'cities' ? 'world' : a[1] === 'alarms' ? 'alarm' : 'timer' } : {}); } catch (e) { wrong = e.message; }
            setTimeout(function () {
              var where = a[0] === 'bin' ? 'settings' : a[0];
              if (wrong) bad.push(k + ' as ' + v[0] + ': it doesn’t open: ' + wrong);
              else if (now() !== where || ST.textIn().length < 4) bad.push(k + ' as ' + v[0] + ': an empty page');
              if (K.errors.length > n) bad.push(k + ' as ' + v[0] + ': ' + K.errors[n]);
              K.errors.length = n;
              try { KOS.shell.home(); } catch (e) { bad.push(k + ' as ' + v[0] + ': Home: ' + e.message); }
              KOS.kv(a[0]).del(a[1], function () { done(); });
            }, 130);
          }, { raw: true });
        });
      });
    });
    t.home();
    K.restore(t);
  }, { timeout: 170000 });

  // ------------------------------------------------------------ books and games

  // an EPUB made here: a ZIP without compression, byte by byte
  function epub(files) {
    var T1 = [], out = [], dir = [], n, c, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T1[n] = c >>> 0; }
    function utf(s) { s = unescape(encodeURIComponent(s)); var b = []; for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i)); return b; }
    function u16(a, v) { a.push(v & 255, (v >>> 8) & 255); }
    function u32(a, v) { a.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); }
    U.each(files, function (f) {
      var name = utf(f[0]), d = utf(f[1]), crc = 0xffffffff, at0 = out.length, i;
      for (i = 0; i < d.length; i++) crc = T1[(crc ^ d[i]) & 255] ^ (crc >>> 8);
      crc = (crc ^ 0xffffffff) >>> 0;
      function head(a) { u16(a, 20); u16(a, 0x800); u16(a, 0); u16(a, 0); u16(a, 0x21); u32(a, crc); u32(a, d.length); u32(a, d.length); u16(a, name.length); u16(a, 0); }
      u32(out, 0x04034b50); head(out);
      for (i = 0; i < name.length; i++) out.push(name[i]);
      for (i = 0; i < d.length; i++) out.push(d[i]);
      u32(dir, 0x02014b50); u16(dir, 20); head(dir); u16(dir, 0); u16(dir, 0); u16(dir, 0); u32(dir, 0); u32(dir, at0);
      for (i = 0; i < name.length; i++) dir.push(name[i]);
    });
    var start = out.length;
    for (n = 0; n < dir.length; n++) out.push(dir[n]);
    u32(out, 0x06054b50); u16(out, 0); u16(out, 0); u16(out, files.length); u16(out, files.length); u32(out, dir.length); u32(out, start); u16(out, 0);
    var b = new Uint8Array(out.length);
    for (n = 0; n < out.length; n++) b[n] = out[n];
    try { return new Blob([b], { type: 'application/epub+zip' }); } catch (e) { return b.buffer; }
  }
  // o: title ('' for none), chapters (their words), toc: what the contents point to
  function book(o) {
    var man = '', spine = '', nav = '', f = [['mimetype', 'application/epub+zip'], ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="b.opf" media-type="application/oebps-package+xml"/></rootfiles></container>']];
    U.each(o.chapters, function (w, i) {
      man += '<item id="c' + i + '" href="c' + i + '.xhtml" media-type="application/xhtml+xml"/>';
      spine += '<itemref idref="c' + i + '"/>';
      nav += '<li><a href="' + (o.toc ? o.toc(i) : 'c' + i + '.xhtml') + '">Chapter ' + (i + 1) + '</a></li>';
      f.push(['c' + i + '.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body>' + w + '</body></html>']);
    });
    f.push(['nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>' + nav + '</ol></nav></body></html>']);
    f.push(['b.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' + (o.title ? '<dc:title>' + o.title + '</dc:title>' : '') + '</metadata><manifest>' + man + '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/></manifest><spine>' + spine + '</spine></package>']);
    return f;
  }

  T('A book opened twice, its letters changed a hundred times, from its end to its beginning: the place is kept', function (t) {
    var was = null;
    K.save(t, ['library/places', 'library/look', 'library/readerHint'], ['scrollMode']);
    MF.kvDel(t, 'library', 'places');
    MF.kvDel(t, 'library', 'look');
    K.put(t, 'library', 'readerHint', true);
    U.each(['pages', 'finger'], function (how) {
      K.set(t, { scrollMode: how });
      MF.kvDel(t, 'library', 'look');
      t.launch('library');
      twice(t, 'Self-test Book', 130);
      t.until(function () { return !!reader() && reader().at().pages > 0; }, 'the book opens', 15000);
      look(t, 'tapped twice (' + how + ')', function () { return document.querySelectorAll('.rd-view').length === 1 || document.querySelectorAll('.rd-view').length + ' books are open'; });
      t.back().wait(300);
      look(t, 'one Back (' + how + ')', function () { return now() === 'library' && !document.querySelector('.rd-view') || 'still a book open'; });
      openBook(t);
      t['do']('to a place in the middle', function () { toPage(4, 2); }).wait(600)['do']('where', function () { was = reader().at(); });
      // the Text sheet's own buttons, a hundred times: 50 up and down again
      t['do']('Text', function () { KOS.reader.page.el.querySelector('.rd-view'); var b = ST['find']('Text'); if (!b) { var r = KOS.reader.page.el.getBoundingClientRect(); press(r.left + r.width / 2, r.top + 20); } }).wait(400).tap('Text').wait(300)
        .step('a hundred taps on the size', function (done) {
          var st = K.all('#overlay .stepper')[0], bs = st.querySelectorAll('button'), i = 0;
          (function go() {
            if (i >= 100) return setTimeout(done, 700);
            // five up, five down: past the smallest and the biggest now and then
            for (var k = 0; k < 5; k++, i++) bs[Math.floor(i / 25) % 2 ? 0 : 1].click();
            setTimeout(go, 60);
          })();
        })
        ['do']('the sheet goes', function () { while (ui.hasOverlay()) ui.closeTopOverlay(); });
      look(t, 'after a hundred sizes (' + how + ')', function () { var a = reader().at(); return a.part === was.part && Math.abs(a.pct - was.pct) <= 3 || 'it went from part ' + was.part + ', ' + was.pct + '% to part ' + a.part + ', ' + a.pct + '%'; });
      // from the end to the beginning and back, ten times, closed in between
      t.step('end, beginning, end …', function (done) {
        var i = 0, n = reader().at().parts;
        (function go() { if (i++ === 20) return setTimeout(done, 900); toPage(i % 2 ? n - 1 : 0, 0); setTimeout(go, 60); })();
      });
      look(t, 'the last one asked for wins (' + how + ')', function () { var a = reader().at(); return a.part === 0 && a.page === 0 || 'part ' + a.part + ', page ' + a.page; });
      t['do']('to the place', function () { toPage(4, 2); }).wait(700)['do']('where', function () { was = reader().at(); }).home();
      openBook(t).wait(400);
      look(t, 'opened again (' + how + ')', function () { var a = reader().at(); return a.part === was.part && a.page === was.page || 'part ' + a.part + ', page ' + a.page + ', it was part ' + was.part + ', page ' + was.page; });
      clean(t);
    });
    K.restore(t);
  });

  T('A book of one word, of 5,000 chapters, without a title, with contents that point nowhere: each opens and can be left', function (t) {
    var BOOKS = [
      ['OH one word', function () { return book({ title: 'OH one word', chapters: ['<p>Word</p>'] }); }, 1],
      ['OH many chapters', function () { var l = []; for (var i = 0; i < 5000; i++) l.push('<h1>Chapter ' + (i + 1) + '</h1><p>Its words.</p>'); return book({ title: 'OH many chapters', chapters: l }); }, 2],
      ['OH no title', function () { return book({ title: '', chapters: ['<p>One.</p>', '<p>Two.</p>'] }); }, 1],
      ['OH lost contents', function () { return book({ title: 'OH lost contents', chapters: ['<p>One.</p>', '<p>Two.</p>'], toc: function (i) { return i ? '../../../etc/passwd' : 'nosuch.xhtml#nowhere'; } }); }, 1],
      ['OH nothing in it', function () { return book({ title: 'OH nothing in it', chapters: ['', '<p> </p>'] }); }, 0]
    ];
    K.save(t, ['library/places', 'library/look', 'library/readerHint'], ['scrollMode']);
    MF.kvDel(t, 'library', 'places');
    K.put(t, 'library', 'readerHint', true);
    U.each(BOOKS, function (b) {
      var path = 'documents/' + b[0] + '.epub';
      MF.writeBlob(t, path, function () { return epub(b[1]()); });
      U.each(['pages', 'finger'], function (how) {
        K.set(t, { scrollMode: how });
        t.launch('library')['do']('open ' + b[0], function () { KOS.shell.launch('library', { open: { path: path, title: b[0] } }); });
        look(t, b[0] + ' (' + how + ')', function () {
          var p = KOS.reader.page, s = p && p.el.parentNode ? ST.norm(p.el.textContent) : ST.textIn();
          var wrong = /.{0,30}(undefined|NaN).{0,30}/.exec(s);
          if (wrong) return 'it shows “' + wrong[0] + '”';
          if (/didn’t open/.test(s)) return b[2] === 0 || 'it says ' + s.slice(0, 80);
          return !!p && p.reader.at().pages > 0 || 'nothing yet: ' + s.slice(0, 60);
        });
        t.wait(200)['do']('forward and back, past both ends', function () { var r = reader(); if (!r || !r.at().pages) return; for (var i = 0; i < 6; i++) r.turn(1); for (i = 0; i < 9; i++) r.turn(-1); }).wait(500);
        look(t, b[0] + ', past its ends (' + how + ')', function () { var r = reader(), a = r && r.at(); return !a || !a.pages || a.part >= 0 && a.page >= 0 && a.page < a.pages || JSON.stringify(a); });
        t.back().wait(250);
        look(t, b[0] + ', left with Back (' + how + ')', function () { return !document.querySelector('.rd-view') && now() === 'library' || 'still open'; });
      });
      if (b[2] === 2) {
        t.launch('library')['do']('open it again', function () { KOS.shell.launch('library', { open: { path: path, title: b[0] } }); }).until(function () { return !!reader() && reader().at().pages > 0; }, 'open', 15000)
          ['do']('to its last chapter', function () { toPage(reader().at().parts - 1, 0); }).wait(900);
        look(t, 'the last of 5,000 chapters', function () { return ST.norm(KOS.reader.page.el.textContent).indexOf('Chapter 5000') >= 0 || ST.norm(KOS.reader.page.el.textContent).slice(0, 80) + ' ' + JSON.stringify(reader().at()); });
      }
      clean(t);
      MF.remove(t, path);
    });
    K.restore(t);
  }, { timeout: 170000 });

  // ---- the Store's games: begun, one move, left, opened again
  var X = SK && 'com.' + SK.ids[0].split('.')[1] + '.';
  // a word of the word search found: the hint marks its first letter, its last
  // one is looked for in the eight directions
  function findWord(d) {
    d.querySelector('#tools td[data-t=hint]').click();
    var c = d.querySelectorAll('#grid td'), n = Math.round(Math.sqrt(c.length)), at0 = -1, l = d.querySelectorAll('#words *'), i, k;
    for (i = 0; i < c.length; i++) if (U.hasClass(c[i], 'pick')) at0 = i;
    for (i = 0; i < l.length && at0 >= 0; i++) {
      var w = SK.norm(l[i].textContent).toUpperCase().replace(/[^A-Z]/g, '');
      if (l[i].firstElementChild || w.length < 3) continue;
      for (k = 0; k < 9; k++) {
        var dr = Math.floor(k / 3) - 1, dc = k % 3 - 1, r = Math.floor(at0 / n), q = at0 % n, j = 0;
        while (j < w.length && (dr || dc) && r >= 0 && q >= 0 && r < n && q < n && SK.norm(c[r * n + q].textContent) === w.charAt(j)) { j++; r += dr; q += dc; }
        if (j === w.length) return c[(r - dr) * n + q - dc].click();
      }
    }
    bad.push('wordsearch: no word found from the hint');
  }
  // [name, one move]
  var GAMES = [
    ['2048', function (d) { d.querySelector('#tools td[data-t=down]').click(); }],
    ['chess', function (d) { d.querySelector('#board td[data-v="62"]').click(); setTimeout(function () { SK.doc().querySelector('#board td[data-v="45"]').click(); }, 150); }],
    ['minesweeper', function (d) { var c = d.querySelectorAll('#board td'); SK.fire(c[40], 'mousedown'); SK.fire(c[40], 'mouseup'); c[40].click(); }],
    ['nonograms', function (d) { var c = d.querySelectorAll('#board td[data-i]')[0]; SK.fire(c, 'mousedown'); SK.fire(c, 'mouseup'); }],
    ['solitaire', function (d) { var c = d.querySelector('#board .pile[data-p=stock] .cd'); c.click(); }],
    ['sudoku', function (d) { d.querySelector('#tools td[data-t=hint]').click(); }],
    ['wordsearch', findWord]
  ];
  function gamePanel(d) { var p = d.getElementById('panel'); return p && SK.visible(p) ? p : null; }
  function gameReady(d) { return d.querySelectorAll('#board td, #grid td, #board .pile').length > 5 || !!gamePanel(d); }
  // what a person sees of the game: every square, how it is drawn, what it says
  // (not which one is chosen just now)
  function gameBoard() {
    var d = SK.doc(), l = d ? d.querySelectorAll('#board td, #grid td, #board .pile, #board .t') : [], s = '';
    for (var i = 0; i < l.length; i++) s += l[i].getAttribute('class') + ':' + SK.norm(l[i].textContent) + ';';
    return s.replace(/\b(sel|pick|last|fresh|new|pop|cur|hot|on)\b/g, '').replace(/ +/g, ' ').replace(/ ([:;])/g, '$1').replace(/null/g, '');
  }
  // a new game of the smallest size (its panel can come a moment after the page)
  function gameBegin(t, id) {
    return t.seed(id, 'game', null).openApp(id, gameReady).step('begin', function (done) {
      var n = 0;
      (function go() {
        // (the first size a person can see: Chess keeps a key for the Companion there, hidden when there is none,
        // and a tap on a hidden key began nothing: 27 Dec 2026)
        var d = SK.doc(), p = d && gamePanel(d), ls = p ? p.querySelectorAll('[data-l]') : [], b = null;
        for (var li = 0; li < ls.length && !b; li++) if (SK.visible(ls[li])) b = ls[li];
        if (b) { b.click(); return setTimeout(done, 900); }
        if (n++ < 12) return setTimeout(go, 100);
        done();
      })();
    });
  }
  function gameSame(t, name, way, get) {
    // (its frame loads again when the app over it goes: a busy computer, or the
    // Kindle, takes longer than a moment)
    t.step('its board', function (done) {
      var n = 0;
      (function go() { if (gameBoard() === get() || ++n > 40) done(); else setTimeout(go, 100); })();
    });
    look(t, name + ' after ' + way, function () {
      var d = SK.doc();
      if (now() !== X + name || !d) return 'it is ' + now();
      if (gamePanel(d)) return 'it asks for a new game';
      var a = get().split(';'), b = gameBoard().split(';');
      for (var i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return 'square ' + i + ' was “' + a[i] + '”, it is “' + b[i] + '”';
      return true;
    });
  }

  if (SK) T('A game left at once after a move, by Home or Back: the move is still there', function (t) {
    SK.on(t);
    U.each(GAMES, function (g, gi) {
      var id = X + g[0], was = '';
      gameBegin(t, id)['do']('a move', function () { g[1](SK.doc()); }).wait(g[0] === 'chess' ? 2500 : 60)
        ['do']('what it looks like', function () { was = gameBoard(); if (was.length < 20) bad.push(g[0] + ': no board'); });
      if (gi % 2) t.back(); else t.home();
      t.ok(function () { return now() === 'home'; }, 'left').openApp(id, gameReady).wait(300);
      gameSame(t, g[0], 'a move and ' + (gi % 2 ? 'Back' : 'Home'), function () { return was; });
      t.home().seed(id, 'game', null);
    });
  }, { timeout: 170000 });

  if (SK) T('A game with an app over it, the lock, then closed: it goes on where it was', function (t) {
    SK.on(t);
    U.each(GAMES, function (g, gi) {
      var id = X + g[0], was = '';
      function get() { return was; }
      gameBegin(t, id)['do']('a move', function () { g[1](SK.doc()); }).wait(g[0] === 'chess' ? 3500 : 1700)
        ['do']('what it looks like', function () { was = gameBoard(); if (was.length < 20) bad.push(g[0] + ': no board'); })
        ['do']('an app over it', function () { KOS.shell.launch('clock', {}, { stack: true }); }).wait(300).back().wait(300);
      gameSame(t, g[0], 'an app over it', get);
      t['do']('the lock', function () { KOS.events.emit('power', 'lock'); }).wait(300)['do']('awake', function () { KOS.events.emit('power', 'unlock'); }).wait(200);
      gameSame(t, g[0], 'the lock', get);
      if (gi % 2) t.home(); else t.back();
      t.ok(function () { return now() === 'home'; }, 'left').openApp(id, gameReady).wait(300);
      gameSame(t, g[0], 'being closed', get);
      t.home().seed(id, 'game', null);
    });
  }, { timeout: 170000 });

  T('Calculator: by zero, 9999999999 ^ 99999, 500 signs, unclosed brackets, 1/x drawn: an answer in words, and at once', function (t) {
    var KS = ['history', 'face', 'angle', 'format', 'frac', 'mem', 'graph', 'solve', 'group'].map(function (k) { return 'calculator/' + k; }), many = '';
    for (var i = 0; i < 250; i++) many += '+1';
    var SUMS = [
      ['1÷0', /divide by 0/i], ['0÷0', /divide by 0|not defined|can.t/i], ['9999999999^99999', /too (big|large)|can.t|overflow/i], ['−9999999999^99999', /too (big|large)|can.t|overflow/i], ['9^9^9^9', /too (big|large)|can.t|overflow/i],
      ['170!', /./], ['99999!', /too (big|large)|can.t|overflow/i], ['(−5)!', /./], ['√(−1)', /./], ['ln(0)', /./], ['1' + many, /^251$|Too long/], [new Array(200).join('(') + '1', /./], ['((((', /./], ['', null], ['1÷3÷0', /divide by 0/i], ['0^0', /./], ['tan(90)', /./], ['1E999', /./], ['5%%%%', /./], ['..', /./]
    ];
    K.save(t, KS);
    U.each(KS, function (k) { if (/history/.test(k)) K.put(t, 'calculator', 'history', []); });
    K.put(t, 'calculator', 'face', 'sci');
    U.each(SUMS, function (s) {
      var name = s[0].length > 30 ? s[0].slice(0, 12) + '… (' + s[0].length + ' signs)' : s[0], t0 = 0;
      t.step(name, function (done) {
        var whole = true;
        try { KOS.maths.parse(s[0]); } catch (e) { whole = false; }
        KOS.shell.home();
        // (a sum that can be read comes the way Find opens it; the others are
        // pressed, key by key, after one try that way: the page says what is
        // missing, it doesn't “crash”)
        if (!whole) {
          KOS.shell.launch('calculator', { expr: s[0], angle: 'deg' });
          if (ui.hasOverlay() || !K.one('.cd-val')) bad.push(name + ' opened from Find: ' + ST.textIn().slice(0, 80));
          ui.closeSheets();
          KOS.shell.home();
        }
        KOS.shell.launch('calculator', whole ? { expr: s[0], angle: 'deg' } : {});
        t0 = Date.now();
        setTimeout(function () {
          var tds = K.all('table.keys td'), key = {};
          U.each(tds, function (td) { key[ST.norm(td.textContent)] = td; });
          if (!key['='] || !K.one('.cd-val')) { bad.push(name + ': the Calculator didn’t open: ' + ST.textIn().slice(0, 60)); return done(); }
          var limit = 4500, i = 0; // (the page opening is in it: 2 s until the Kindle has drawn it, 29 Dec 2026)
          if (whole) return answered();
          // (the keys by themselves, thirty in a turn: 501 of them took the Kindle 12 s, 24 ms each, and
          // its browser ends a script that runs for ten: 29 Dec 2026)
          key.C.click();
          t0 = Date.now();
          limit = 2500 + 60 * s[0].length;
          (function some() {
            for (var n = 0; n < 30 && i < s[0].length; n++, i++) {
              var k = key[s[0].charAt(i)];
              if (!k) { bad.push(name + ': no key ' + s[0].charAt(i)); return done(); }
              k.click();
            }
            if (i < s[0].length) return setTimeout(some, 0);
            key['='].click();
            answered();
          })();
          function answered() { setTimeout(function () {
            var d = Date.now() - t0, v = K.text('.cd-val') + ' | ' + K.text('.cd-expr'), r = K.one('.cd-val').getBoundingClientRect();
            if (d > limit) bad.push(name + ' took ' + d + ' ms');
            if (/NaN|undefined|Infinity|\[object/.test(v)) bad.push(name + ' shows “' + v.slice(0, 80) + '”');
            else if (s[1] && !s[1].test(K.text('.cd-val')) && !s[1].test(K.text('.cd-expr'))) bad.push(name + ' shows “' + v.slice(0, 80) + '”');
            if (r.right > window.innerWidth + 1) bad.push(name + ' runs off the page');
            done();
          }, 120); }
        }, 120);
      });
    });
    // graphs: a pole, no value anywhere, one that never ends
    U.each(['1/x', 'tan(x)', '1/0', 'sqrt(-1-x^2)', 'x^x^x', 'sin(1/x)', '9999999999^x', many.slice(1)], function (f) {
      var t0 = 0;
      t['do']('draw ' + f.slice(0, 20), function () { t0 = Date.now(); KOS.shell.launch('calculator', { plot: { fns: [f] } }); }).wait(350);
      look(t, 'the graph of ' + f.slice(0, 20), function () {
        var c = ST.layer().querySelector('canvas');
        if (Date.now() - t0 > 6000) return 'it took ' + (Date.now() - t0) + ' ms';
        return !/NaN|undefined|Infinity/.test(ST.textIn()) && (!!c || ST.textIn().length > 20) || ST.textIn().slice(0, 100);
      });
      clean(t);
    });
    // Find's sums
    U.each(['1/0', '9999999999^99999', '2+'], function (s) {
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', s).wait(250);
      look(t, 'Find “' + s + '”', function () { return !/NaN|undefined|Infinity/.test(ST.textIn()) || ST.textIn().slice(0, 100); });
      clean(t);
    });
    K.restore(t);
  });
})();

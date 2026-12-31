/*
 * KindleOS shell — shell.js
 *
 * The "OS" part of the UI: app registry, window manager (a page stack),
 * status bar, Home, Quick Settings, Find and boot.
 *
 * Writing a built-in app:
 *
 *   KOS.apps.register({
 *     id: 'notes', name: 'Notes', icon: 'notes', category: 'productivity',
 *     open: function (ctx) {
 *       var p = KOS.ui.page({ title: 'Notes' });
 *       p.body.appendChild(...);
 *       ctx.show(p);              // first page of the app
 *       // ctx.show(otherPage)    // pushes a sub-page; Back pops it
 *     }
 *   });
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // ------------------------------------------------------------ app registry

  var registry = {}, order = [];

  // The Kids profile (Settings → Kids profile, kernel/kids.go): only the apps a
  // parent picked are listed, launched, searched or in the bottom bar.
  KOS.kids = {
    // never in the profile, whatever was picked (kidsNever in kernel/kids.go):
    // Today would let a child tick off the owner's tasks and habits
    never: ['store', 'settings', 'selftest', 'today', 'wallet', 'cook', 'wall', 'web', 'news', 'koreader'],
    on: function () { return !!KOS.settings.get('kids.on', false); },
    allows: function (id) {
      if (!KOS.kids.on()) return true;
      if (KOS.kids.never.indexOf(id) >= 0) return false;
      var l = KOS.settings.get('kids.apps', []);
      return !!(l && l.indexOf && l.indexOf(id) >= 0);
    }
  };

  // App lock: apps that ask for the PIN each time they open (kernel/applock.go
  // keeps the PIN and the list, and counts wrong tries). An app already open
  // underneath (a page stacked on it) doesn't ask again.
  KOS.appLock = {
    hasPin: false,
    never: ['selftest', 'welcome'],
    apps: function () { return KOS.appLock.hasPin ? (KOS.settings.get('appLock.apps', []) || []) : []; },
    locked: function (id) { return KOS.appLock.apps().indexOf(id) >= 0; },
    refresh: function (cb) {
      KOS.get('/api/applock', function (err, st) {
        if (!err && st) KOS.appLock.hasPin = !!st.hasPin;
        if (cb) cb(err, st);
      });
    },
    // the PIN pad; then(pin) once it's right
    ask: function (title, message, then) {
      ui.pinPad({ title: title, message: message, ok: 'Unlock' }, function (pin, res) {
        KOS.post('/api/applock/check', { pin: pin }, function (err, out) {
          if (!err) {
            res.done();
            if (out && out.forgotten) { KOS.appLock.refresh(); ui.toast('The PIN is gone. Set a new one in Settings › App lock.', 4000); }
            return then(pin);
          }
          var wait = out && out.wait || 0;
          if (wait > 0) res.fail('Too many tries. Wait ' + (wait >= 60 ? Math.ceil(wait / 60) + ' min' : wait + ' s') + '. Forgot it? See Settings › Manual › App lock.', wait);
          else res.fail(out && out.error === 'wrong PIN' ? 'That\u2019s not the PIN.' : err.message, 0);
        });
      });
    }
  };

  KOS.apps = {
    register: function (app) {
      if (!registry[app.id]) order.push(app.id);
      registry[app.id] = app;
    },
    // off Home again (KOReader's tile: readers.js)
    forget: function (id) {
      if (!registry[id]) return;
      delete registry[id];
      order.splice(order.indexOf(id), 1);
    },
    get: function (id) { return registry[id]; },
    // every id, hidden ones and those the Kids profile leaves out included
    ids: function () { return order.slice(); },
    list: function (filter) {
      var out = [];
      U.each(order, function (id) {
        var a = registry[id];
        if (a.hidden || !KOS.kids.allows(id)) return;
        if (!filter || filter(a)) out.push(a);
      });
      return out;
    },
    // Store-installed apps (web apps in iframes) are added from the kernel.
    loadInstalled: function (cb) {
      KOS.get('/api/store/installed', function (err, list) {
        // forget previously registered store apps first (uninstalls)
        for (var i = order.length - 1; i >= 0; i--) {
          if (registry[order[i]].store) { delete registry[order[i]]; order.splice(i, 1); }
        }
        U.each(list || [], function (m) {
          if (m.kind === 'addon' || m.kind === 'widget' || m.kind === 'theme') return;
          KOS.apps.register({
            id: m.id, name: m.name, icon: m.icon || 'puzzle', category: m.category || (m.kind === 'game' ? 'games' : 'apps'),
            store: true, manifest: m,
            open: function (ctx) { ctx.show(webAppPage(m, ctx.params)); }
          });
        });
        if (cb) cb(list || []);
      });
    }
  };

  KOS.categories = [
    { id: 'essentials', name: 'Essentials' },
    { id: 'productivity', name: 'Productivity' },
    { id: 'ai', name: 'AI' },
    { id: 'reading', name: 'Reading' },
    { id: 'tools', name: 'Tools' },
    { id: 'games', name: 'Games' },
    { id: 'apps', name: 'Installed' },
    { id: 'system', name: 'System' }
  ];

  /* Home's categories as the user has them (settings.homeCats): the built-in
   * ones and their own, in their order. An app is in one at a time, as on the
   * Palm: where the user put it, else where it says it belongs; so deleting a
   * category sends its apps back. Stored as a list (settings merge objects,
   * and what was taken out would come back):
   * [{id, name (their own, or a built-in one renamed), apps: [put there by hand]}],
   * 'none' for the apps taken out of theirs: All alone shows those. */
  var builtCat = {};
  U.each(KOS.categories, function (c) { builtCat[c.id] = c.name; });
  KOS.cats = {
    MAX: 30, // letters in a name
    // the list made whole: a settings file edited by hand can hold anything
    raw: function () {
      var out = [], seen = { all: 1 }, l = KOS.settings.get('homeCats', []);
      U.each(l instanceof Array ? l : [], function (c) {
        if (!c || typeof c.id !== 'string' || !c.id || seen[c.id] === 1) return;
        var name = typeof c.name === 'string' ? c.name.trim() : '', apps = [];
        if (!builtCat.hasOwnProperty(c.id) && c.id !== 'none' && !name) return;
        U.each(c.apps instanceof Array ? c.apps : [], function (id) { if (typeof id === 'string' && apps.indexOf(id) < 0) apps.push(id); });
        seen[c.id] = 1;
        out.push({ id: c.id, name: name === builtCat[c.id] ? '' : name, apps: apps });
      });
      U.each(KOS.categories, function (c) { if (seen[c.id] !== 1) out.push({ id: c.id, name: '', apps: [] }); });
      return out;
    },
    list: function () {
      var out = [];
      U.each(KOS.cats.raw(), function (c) { if (c.id !== 'none') out.push({ id: c.id, name: c.name || builtCat[c.id], own: !builtCat.hasOwnProperty(c.id) }); });
      return out;
    },
    name: function (id) {
      var n = '';
      U.each(KOS.cats.list(), function (c) { if (c.id === id) { n = c.name; return false; } });
      return n;
    },
    // where the app itself says it belongs (an unknown kind: Installed)
    usual: function (a) { return builtCat.hasOwnProperty(a.category) ? a.category : 'apps'; },
    of: function (a, raw) {
      var id = '';
      U.each(raw || KOS.cats.raw(), function (c) { if (c.apps.indexOf(a.id) > -1) { id = c.id; return false; } });
      return id || KOS.cats.usual(a);
    },
    // a category's apps ('all': every one), in the order of Arrange apps, then
    // those added since (a Store install) in the usual order, so none is missing
    apps: function (id) {
      var raw = KOS.cats.raw(), l = KOS.apps.list(function (a) { return id === 'all' || KOS.cats.of(a, raw) === id; });
      var want = KOS.settings.get('homeApps'), out = [], seen = {}, by = {};
      if (!(want instanceof Array) || !want.length) return l;
      U.each(l, function (a) { by['$' + a.id] = a; });
      U.each(want, function (x) { var a = by['$' + x]; if (a && !seen['$' + x]) { seen['$' + x] = 1; out.push(a); } });
      U.each(l, function (a) { if (!seen['$' + a.id]) out.push(a); });
      return out;
    },
    save: function (raw) {
      var changed = false, plain = [];
      raw = raw.filter(function (c) { return c.id !== 'none' || c.apps.length; });
      U.each(raw, function (c, i) { plain.push(c.id); if (c.name || c.apps.length || !KOS.categories[i] || KOS.categories[i].id !== c.id) changed = true; });
      KOS.settings.set('homeCats', changed ? raw : []);
      if (plain.indexOf(KOS.settings.get('homeCategory', 'all')) < 0 && KOS.settings.get('homeCategory', 'all') !== 'all') KOS.settings.set('homeCategory', 'all');
    },
    // into a category; 'none': in All only; '': where it belongs by itself
    put: function (app, id) {
      var raw = KOS.cats.raw(), usual = KOS.cats.usual(app), home = null;
      U.each(raw, function (c) {
        var i = c.apps.indexOf(app.id);
        if (i > -1) c.apps.splice(i, 1);
        if (c.id === id) home = c;
      });
      if (id === 'none' && !home) raw.push(home = { id: 'none', name: '', apps: [] });
      if (home && id !== usual) home.apps.push(app.id);
      KOS.cats.save(raw);
    },
    // what is wrong with a name, or ''
    wrong: function (name, id) {
      var n = String(name).trim().toLowerCase(), bad = '';
      if (!n) return 'A category needs a name';
      if (n === 'all') return '\u201cAll\u201d is the one with every app';
      U.each(KOS.cats.list(), function (c) { if (c.id !== id && c.name.toLowerCase() === n) { bad = 'There is a category called ' + c.name + ' already'; return false; } });
      return bad;
    },
    add: function (name) {
      var raw = KOS.cats.raw(), n = 1, id, taken;
      do {
        id = 'own-' + n++;
        taken = false;
        U.each(raw, function (c) { if (c.id === id) taken = true; });
      } while (taken);
      raw.push({ id: id, name: String(name).trim(), apps: [] });
      KOS.cats.save(raw);
      return id;
    },
    rename: function (id, name) {
      var raw = KOS.cats.raw();
      U.each(raw, function (c) { if (c.id === id) c.name = String(name).trim() === builtCat[id] ? '' : String(name).trim(); });
      KOS.cats.save(raw);
    },
    remove: function (id) { KOS.cats.save(KOS.cats.raw().filter(function (c) { return c.id !== id || builtCat.hasOwnProperty(id); })); },
    // one place up (-1) or down (1) among those people see
    move: function (id, d) {
      var raw = KOS.cats.raw(), none = raw.filter(function (c) { return c.id === 'none'; }), at = -1;
      raw = raw.filter(function (c) { return c.id !== 'none'; });
      U.each(raw, function (c, i) { if (c.id === id) at = i; });
      if (at < 0 || at + d < 0 || at + d >= raw.length) return false;
      var c = raw[at];
      raw[at] = raw[at + d];
      raw[at + d] = c;
      KOS.cats.save(raw.concat(none));
      return true;
    },
    reset: function () { KOS.cats.save([]); },
    // asks for a new one's name, then done(id)
    ask: function (done) {
      ui.prompt('New category', { placeholder: 'Name', ok: 'Add', max: KOS.cats.MAX, check: function (v) { return KOS.cats.wrong(v); } }, function (v) {
        done(KOS.cats.add(v));
      });
    }
  };

  // App icon: built-ins use the icon set; store apps can ship an image.
  KOS.appIcon = function (app) {
    var ic = app.icon || 'puzzle';
    if (app.store && /\.(png|svg|jpg|gif)$/i.test(ic)) {
      return '<img src="' + U.esc(KOS.apiBase + '/apps/' + app.id + '/' + ic) + '" alt="">';
    }
    return KOS.icon(KOS.icons[ic] ? ic : 'puzzle');
  };

  // ------------------------------------------------------------ window manager

  var view, stack = []; // [{app, page, of: what one opening of the app has begun}]
  var shell = KOS.shell = {};

  function mount(page) {
    ui.clear(view);
    ui.moved();
    view.appendChild(page.el);
    // The keys of the page before go now when this one has no field to take them over: what fits itself
    // to the screen (the Companion's room, a drawing) was measured over keys that left a moment later,
    // and stayed half as tall (from Today's "Add" field to Pip, found in the sweep 29 Dec 2026).
    if (KOS.keyboard && KOS.keyboard.shown() && !page.el.querySelector('input, textarea')) KOS.keyboard.hide();
    if (page.begin) page.begin();
    if (page.centreTitle) page.centreTitle();
    ui.recentre(page.el);
    if (KOS.keyboard) KOS.keyboard.check(); // its field went with the old page
    if (page.refreshPager) page.refreshPager();
    if (KOS.live) KOS.live.at(page.bar ? page : null);
    if (shell.updateNav) shell.updateNav();
    setTimeout(function () { KOS.events.emit('shown'); }, 0);
  }
  // Is the page that el stands on under another one, to come back? (Off the screen a page isn't in the
  // document: whoever took that for "gone" let it go for good. The Companion's small figure under a book
  // stayed awake all evening once "Who is who" had lain over the book, 31 Dec 2026.)
  shell.holds = function (el) {
    var i;
    while (el.parentNode) el = el.parentNode;
    for (i = 0; i < stack.length; i++) if (stack[i].page.el === el) return true;
    return false;
  };

  // A page that another one opens over comes back where it was being read (off
  // the screen the browser forgets it: Back always showed the top. 2026-12-25).
  // Pages that draw themselves again when they are back, some of them after an
  // answer of the kernel, get it as soon as they are that long again; a finger
  // on the page, or another page, ends the wait.
  var comingBack = null;
  function placeOf(top) { if (top) top.at = top.page.scroller ? top.page.scroller.scrollTop : 0; }
  function backTo(top) {
    var sc = top.page.scroller, at = top.at, tries = [60, 150, 300, 600, 1000, 1500], me = {};
    comingBack = at > 0 && sc ? me : null;
    function put() {
      if (comingBack !== me || stack[stack.length - 1] !== top) return;
      var was = sc.scrollTop;
      if (was < at) sc.scrollTop = at;
      if (sc.scrollTop !== was && top.page.refreshPager) top.page.refreshPager(); // (the page buttons go with it)
      if (tries.length) setTimeout(put, tries.shift()); else comingBack = null;
    }
    if (comingBack) put();
  }
  function touched() { comingBack = null; }
  U.each(['touchstart', 'mousedown', 'mousewheel', 'wheel', 'keydown', 'click'], function (e) { document.addEventListener(e, touched, true); });

  // The page on top, for somebody whose answer comes late: null on Home.
  shell.top = function () { return stack.length ? stack[stack.length - 1].page : null; };

  // The page on top re-measures what fits (the keyboard opened or closed).
  shell.refreshTop = function () {
    var top = stack[stack.length - 1];
    if (top && top.page.refreshPager) top.page.refreshPager();
    else if (!top && homePager) homePager.update();
  };

  // What an app began for all of its pages, a listener most of all, ends when the last of them
  // has gone: ctx.onEnd(fn). A page's own onClose is no place for it where an app may open
  // straight on one thing (a task from Find, the pet's talk): the page behind is never shown
  // then, so never closed, and what it had begun held on to it for good (30 Dec 2026).
  function ended(top) {
    var me = top && top.of;
    if (!me || !me.ends.length) return;
    for (var i = 0; i < stack.length; i++) if (stack[i].of === me) return;
    var l = me.ends;
    me.ends = [];
    U.each(l, function (fn) { try { fn(); } catch (e) { if (window.console) console.log(e); } });
  }

  function makeCtx(app, params) {
    var me = { ends: [] };
    return {
      app: app,
      onEnd: function (fn) { me.ends.push(fn); },
      params: params || {},
      show: function (page) {
        placeOf(stack[stack.length - 1]);
        stack.push({ app: app, page: page, of: me });
        setSilk(!(app.fullscreen || page.fullscreen)); // a book has the whole screen, its contents page the bottom bar
        mount(page);
        KOS.screen.changed(1);
      },
      replace: function (page) {
        var top = stack.pop();
        if (top && top.page.onClose) top.page.onClose();
        stack.push({ app: app, page: page, of: me });
        ended(top);
        setSilk(!(app.fullscreen || page.fullscreen));
        mount(page);
        KOS.screen.changed(1);
      },
      back: function () { shell.back(true); }, // the app itself leaves: saved, or deleted
      // is this page the one in front? An answer that comes late (from the
      // network) opens nothing over whatever was opened meanwhile.
      front: function (page) { return !!stack.length && stack[stack.length - 1].page === page; },
      kv: KOS.kv(app.id)
    };
  }

  // Something is written on a page and not saved (page.form()): leaving it by
  // hand asks first, and go() runs when the answer is to leave. With `all`,
  // also a page under the one on top (Home, another app).
  function asks(all, go) {
    for (var i = stack.length - 1; i >= 0; i--) {
      var pg = stack[i].page;
      if (pg.unsaved && pg.unsaved()) {
        ui.confirm('Leave without saving?', 'What you wrote or changed on this page would be lost.', 'Leave', go);
        return true;
      }
      if (!all) break;
    }
    return false;
  }

  // opts.stack: open on top of the current app (Back returns to it), as
  // Today does for the apps it links to. opts.sure: nothing is asked.
  shell.launch = function (id, params, opts) {
    var app = registry[id];
    if (!app) return ui.toast('App not found: ' + id);
    if (!(opts && (opts.stack || opts.sure))) {
      if (stack.length) ui.closeSheets();
      if (asks(true, function () { shell.launch(id, params, { sure: true }); })) return;
    }
    if (!KOS.kids.allows(id)) return ui.toast(app.name + ' isn\u2019t in the Kids profile');
    if (KOS.appLock.locked(id) && !inStack(id)) {
      return KOS.appLock.ask(app.name + ' is locked', 'Enter the App lock PIN to open it.', function () { openApp(id, params, opts); });
    }
    openApp(id, params, opts);
  };
  function inStack(id) {
    for (var i = 0; i < stack.length; i++) if (stack[i].app && stack[i].app.id === id) return true;
    return false;
  }
  function openApp(id, params, opts) {
    var app = registry[id];
    if (shell.current && shell.current !== id && shell.current !== '__find' && shell.current !== 'settings') shell.before = shell.current; // (report.js)
    // a sheet or a dialog of the page before goes with it (a toast's or a
    // notification's button can be tapped over one)
    ui.closeSheets();
    if (!(opts && opts.stack && stack.length)) closeAll();
    shell.current = id;
    // Full-screen apps (first-run setup) hide the bottom bar.
    setSilk(!app.fullscreen);
    try {
      app.open(makeCtx(app, params));
      // (hide and seek: is the Companion in here? petgames.js)
      if (KOS.petgames) KOS.petgames.looked(id);
    } catch (e) {
      if (window.console) console.log(e);
      ui.alert(app.name + ' crashed', String(e && e.message || e));
      shell.home(true);
    }
    KOS.kv('system').put('lastApp', id);
    recordRecent(id);
  }

  function closeAll() {
    while (stack.length) {
      var top = stack.pop();
      if (top.page.onClose) try { top.page.onClose(); } catch (e) {}
      ended(top);
    }
  }

  // sure: nothing is asked (the app leaves the page itself)
  shell.back = function (sure) {
    if (ui.closeTopOverlay()) return;
    var on = stack[stack.length - 1];
    if (on && on.page.onBack && on.page.onBack()) return; // it has a way back of its own (Browser)
    if (sure !== true && asks(false, function () { shell.back(true); })) return;
    var top = stack.pop();
    if (top && top.page.onClose) try { top.page.onClose(); } catch (e) {}
    ended(top);
    if (!stack.length) return shell.home();
    var prev = stack[stack.length - 1];
    if (prev.app && prev.app.id) shell.current = prev.app.id;
    setSilk(!(prev.app && prev.app.fullscreen || prev.page.fullscreen));
    mount(prev.page);
    if (prev.at && prev.page.scroller) prev.page.scroller.scrollTop = prev.at; // (onShow may read it)
    if (prev.page.onShow) prev.page.onShow();
    backTo(prev);
    KOS.screen.changed(1);
  };

  shell.home = function (sure) {
    ui.closeSheets(); // nothing of the page before stays over Home
    if (sure !== true && asks(true, function () { shell.home(true); })) return;
    closeAll();
    ui.moved();
    shell.current = null;
    setSilk(true);
    renderHome();
    if (KOS.keyboard) KOS.keyboard.check(); // its field went with the app
    updateNav();
    KOS.screen.changed(1);
  };

  function recordRecent(id) {
    var r = KOS.kv('system').peek('recent', []);
    r = [id].concat(r.filter ? r.filter(function (x) { return x !== id; }) : []).slice(0, 8);
    KOS.kv('system').put('recent', r);
  }

  // ------------------------------------------------------------ store web apps

  // the look as an app's own styles know it: t-paper, t-ink, t-contrast (ui/sdk/kos-sdk.js)
  function frameTheme() { var ink = KOS.settings.get('theme') === 'ink'; return ink ? 'ink' : KOS.tone.step() === 5 ? 'contrast' : 'paper'; }

  // A Store app's last writes. It sends one at a time; a second one (a game
  // begun, a move, Home at once) waited in its frame and went with it. The app
  // names each here too, and what the kernel hasn't got as its page goes, the
  // shell writes. The app opened again at once waits for it.
  var finishing = {};
  function finish(id, left) {
    var keys = [], k;
    for (k in left) if (left.hasOwnProperty(k)) keys.push(k);
    if (!keys.length) return;
    var kv = KOS.kv(id), me = finishing[id] = { n: keys.length, then: [] };
    setTimeout(function () { // (one that is on its way from the frame arrives first)
      U.each(keys, function (key) {
        function done(err) {
          if (!err) try { localStorage.removeItem('kos.kv.' + id + '.' + key); } catch (e) {} // (the app reads the kernel's)
          if (--me.n) return;
          if (finishing[id] === me) delete finishing[id];
          U.each(me.then, function (fn) { fn(); });
        }
        if (left[key] === null) kv.del(key, done); else kv.put(key, JSON.parse(left[key]), done);
      });
    }, 150);
  }
  function stillWriting() {
    for (var k in finishing) if (finishing.hasOwnProperty(k)) return true;
    return KOS.saving();
  }

  // params: what it was opened with (a word for the Dictionary), info.params there
  function webAppPage(m, params) {
    var p = ui.page({ title: m.name, padded: false, actions: [{ icon: 'refresh', label: 'Refresh the screen', onclick: function () { KOS.screen.flash(); } }] });
    var src = KOS.apiBase + '/apps/' + m.id + '/' + (m.entry || 'index.html');
    var frame = h('iframe', { cls: 'app-frame' }), left = {};
    if (finishing[m.id]) finishing[m.id].then.push(function () { frame.src = src; }); else frame.src = src;
    p.el.removeChild(p.scroller);
    p.el.appendChild(frame);
    // An iframe doesn't stretch between top and bottom like a div: give it
    // the page's height below the bar in px (calc() is too new for the Kindle).
    function fit() {
      // measured, not offsetTop (rounded): the bar's height in rem can end
      // between pixels, and the frame must not reach under the keyboard
      var pr = p.el.getBoundingClientRect(), fr = frame.getBoundingClientRect();
      var hgt = Math.floor(pr.top + p.el.clientTop + p.el.clientHeight - fr.top);
      if (hgt > 0 && frame.style.height !== hgt + 'px') frame.style.height = hgt + 'px';
    }
    setTimeout(fit, 0);
    window.addEventListener('resize', fit, false);
    frame.addEventListener('load', function () {
      fit();
      // Hand the app its credentials over postMessage: never in the URL.
      frame.contentWindow.postMessage(JSON.stringify({
        type: 'kos-init', token: KOS.token, apiBase: KOS.apiBase, appId: m.id, dev: m.source === 'dev', params: params || {},
        theme: frameTheme(), settings: { contrast: KOS.tone.step(), clock24h: KOS.settings.get('clock24h'), units: KOS.settings.get('units'), font: KOS.settings.get('font', 'sans'), lift: ui.colonLift, scrollMode: KOS.settings.get('scrollMode', 'finger'), textScale: KOS.settings.get('textScale', 1),
          keyboard: KOS.keyboard ? KOS.keyboard.enabled() : false }
      }), '*');
    }, false);
    function onMsg(e) {
      if (e.source !== frame.contentWindow) return;
      var msg;
      try { msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
      if (!msg || msg.type !== 'kos') return;
      if (msg.action === 'save') left[String(msg.key)] = typeof msg.text === 'string' ? msg.text : null;
      else if (msg.action === 'saved') delete left[String(msg.key)];
      else if (msg.action === 'back') shell.back();
      else if (msg.action === 'home') shell.home();
      else if (msg.action === 'toast') ui.toast(String(msg.text || ''));
      else if (msg.action === 'flash') KOS.screen.clean(); // a Store app's clean-up: no black flash
      else if (msg.action === 'title') {
        // "Chess · Club": the app's name and small words after it, as on every
        // other page; without room only the name ("Minesweeper · Medi…")
        var said = String(msg.text || m.name), own = m.name + ' \u00B7 ';
        if (said.indexOf(own) === 0) p.setTitle(m.name, said.substr(own.length)); else p.setTitle(said);
      }
      else if (msg.action === 'kbd' && KOS.keyboard) KOS.keyboard.remote(frame, msg);
      else if (msg.action === 'words') ui.words.remote(frame, msg, m.name);
      // an app from kosbridge dev: its console goes to the computer
      else if (msg.action === 'log' && m.source === 'dev') KOS.post('/api/dev/log', { app: m.id, level: String(msg.level || 'log'), text: String(msg.text || '') });
    }
    window.addEventListener('message', onMsg, false);
    // a new text size reaches the app straight away (it refits on its own)
    // and the frame follows the bars when a setting resizes them
    var offScale = KOS.settings.onChange(function (ch) {
      if ('textScale' in ch || 'bigTargets' in ch || 'oneHand' in ch || 'font' in ch) setTimeout(fit, 0);
      if (!('textScale' in ch || 'keyboard' in ch || 'font' in ch || 'theme' in ch || 'contrast' in ch || 'scrollMode' in ch) || !frame.contentWindow) return;
      frame.contentWindow.postMessage(JSON.stringify({ type: 'kos-settings', theme: frameTheme(), contrast: KOS.tone.step(), font: KOS.settings.get('font', 'sans'), lift: ui.colonLift, scrollMode: KOS.settings.get('scrollMode', 'finger'), textScale: KOS.settings.get('textScale', 1),
        keyboard: KOS.keyboard ? KOS.keyboard.enabled() : false }), '*');
    });
    // the keyboard takes the bottom of the screen: the frame gets shorter
    // (the app sees a resize and keeps its field in view)
    var offKbd = KOS.keyboard.onChange(function () { fit(); });
    // kosbridge dev installed a new copy: load it again
    function onDev(d) {
      if (!d || d.id !== m.id) return;
      frame.src = src + '?v=' + encodeURIComponent(d.hash || String(Date.now()));
      ui.toast(m.name + ' reloaded');
    }
    KOS.events.on('dev', onDev);
    p.onShow = fit;
    p.onClose = function () {
      KOS.events.off('dev', onDev);
      offScale();
      offKbd();
      var kt = KOS.keyboard && KOS.keyboard.target();
      if (kt && kt.frame === frame) KOS.keyboard.hide();
      window.removeEventListener('message', onMsg, false);
      window.removeEventListener('resize', fit, false);
      finish(m.id, left);
      left = {};
    };
    return p;
  }

  // ------------------------------------------------------------ status bar

  // The bottom bar: Palm's silkscreen and hardware app buttons, our way.
  // [Home] [Find] | favourite apps | clock · wifi · battery (opens quick settings)
  var sb = {};
  // 'left' | 'right' | '' (Settings → Accessibility → One-hand mode)
  function oneHand() { var v = KOS.settings.get('oneHand', 'off'); return v === 'left' || v === 'right' ? v : ''; }

  function buildStatusBar() {
    var bar = document.getElementById('silk');
    ui.clear(bar);
    // One table row: [Home Find] | [favourites, spread evenly] | [clock wifi battery].
    // One-hand mode puts Back and page up/down in the middle instead, and for the
    // right hand mirrors the row so they and Home/Find sit by the thumb.
    // Table cells centre everything on the bar's vertical middle.
    var hand = oneHand();
    function cell(cls) { var c = h('div', { cls: cls }); bar.appendChild(c); return c; }
    function sep() { cell('sk-sep').appendChild(h('i')); }
    if (hand === 'right') {
      sb.right = cell('sk-stat mirror');
      sep();
      sb.favs = cell('sk-favs sk-nav');
      sep();
      sb.left = cell('sk-sys mirror');
    } else {
      sb.left = cell('sk-sys');
      sep();
      sb.favs = cell('sk-favs' + (hand ? ' sk-nav' : ''));
      sep();
      sb.right = cell('sk-stat');
    }
    var home = h('button', { cls: 'sk-btn', html: KOS.icon('home'), 'aria-label': 'Home' });
    var find = h('button', { cls: 'sk-btn', html: KOS.icon('search'), 'aria-label': 'Find' });
    ui.tap(home, function () { shell.home(); });
    ui.tap(find, function () { shell.openFind(); });
    if (hand === 'right') { sb.left.appendChild(find); sb.left.appendChild(home); } else { sb.left.appendChild(home); sb.left.appendChild(find); }
    // a dot by the clock: unread notifications (notify.js)
    sb.dot = h('span', { cls: 'sk-dot', 'aria-label': 'New notifications' }, [h('i')]);
    sb.dot.style.display = sb.dotOn ? '' : 'none';
    sb.clock = h('span', { cls: 'sk-clock' });
    sb.wifi = h('span', { cls: 'sk-item sk-wifi' });
    sb.batt = h('span', { cls: 'sk-item' });
    // Remote testing is on: the computer can drive this Kindle (lab.js)
    sb.lab = h('span', { cls: 'sk-item sk-lab', html: KOS.icon('remote'), 'aria-label': 'Remote testing' });
    sb.lab.style.display = sb.labOn ? '' : 'none';
    // something goes on, and the page's bar has no room to say so (live.js)
    sb.live = h('span', { cls: 'sk-item sk-live', 'aria-label': 'Something is going on' });
    if (sb.liveOn) sb.live.innerHTML = KOS.icon(sb.liveOn); else sb.live.style.display = 'none';
    sb.right.appendChild(sb.dot);
    sb.right.appendChild(sb.clock);
    sb.right.appendChild(sb.live);
    sb.right.appendChild(sb.lab);
    sb.right.appendChild(sb.wifi);
    sb.right.appendChild(sb.batt);
    // named, so it is the same control whatever the clock and battery say
    sb.right.setAttribute('aria-label', 'Quick settings');
    ui.tap(sb.right, function () { quickSettings(); });
    ui.put(sb.clock, KOS.time.clock());
    if (!sb.ticking) { // the bar can be rebuilt (one-hand mode); one timer serves every build
      sb.ticking = true;
      KOS.time.everyMinute(function () {
        tellTime();
        // Quick settings left open over a minute's turn showed the old time
        if (qsTime && document.body.contains(qsTime)) ui.put(qsTime, qsTimeText());
      });
    }
    shell.refreshFavs();
  }
  // the pager of what's on screen: the top page, or Home
  var homePager = null;
  function currentPager() {
    if (stack.length) return stack[stack.length - 1].page.pager || null;
    return shell.current ? null : homePager;
  }
  shell.pager = currentPager; // (the remote test lab turns pages with it)
  // One-hand mode: Back is greyed out where there's nothing to go back to.
  function updateNav() {
    if (sb.back) sb.back.disabled = !stack.length && !ui.hasOverlay();
    ui.placeToast(); // (another page: its buttons may stand where the message lay)
  }
  shell.updateNav = updateNav;

  // Hiding the bar (full-screen apps) and showing it again; shown, it re-fits.
  function setSilk(on) {
    var was = !U.hasClass(document.body, 'no-silk');
    U.toggleClass(document.body, 'no-silk', !on);
    if (on && !was) shell.refreshFavs();
    ui.placeToast(); // (said on a page without the bar, it lay on the bar after it)
  }

  shell.liveMark = function (icon) {
    sb.liveOn = icon;
    if (!sb.live) return;
    sb.live.innerHTML = icon ? KOS.icon(icon) : '';
    sb.live.style.display = icon ? '' : 'none';
    shell.refreshFavs();
  };

  // The bar's clock. A longer time ("9:59 AM", "10:00 AM", or the 12-hour clock
  // turned on) fits the bar again: it pushed the battery over the edge.
  function tellTime() {
    if (!sb.clock) return;
    var t = KOS.time.clock(), was = sb.clock.textContent, day = U.ymd(KOS.time.now());
    ui.put(sb.clock, t);
    // midnight, or the clock set: what shows a day looks again (Calendar,
    // Journal, To-Do, Habits, Focus, Weather)
    if (sb.day && day !== sb.day) setTimeout(function () { KOS.events.emit('day', day); }, 0);
    sb.day = day;
    if (t.length !== was.length) shell.refreshFavs();
  }

  // The kernel's time zone (a setting) can differ from the browser's: shift
  // our clock to match, then redraw the status clock.
  shell.syncClock = function () {
    KOS.get('/api/system/time', function (e, t) {
      if (e || !t) return;
      var browserOff = -new Date().getTimezoneOffset();
      KOS.time.set((t.offsetMin - browserOff) * 60000);
      tellTime();
    });
  };

  shell.refreshFavs = function () {
    if (!sb.favs) return;
    var bar = document.getElementById('silk');
    ui.clear(sb.favs);
    var row = h('div', { cls: 'sk-row' });
    sb.favs.appendChild(row);
    sb.back = null;
    var hand = oneHand(), cells = [];
    if (hand) {
      U.each([['back', 'Back', function () { shell.back(); }], ['up', 'Previous page', function () { var pg = currentPager(); if (pg) pg.go(-1); }],
        ['down', 'Next page', function () { var pg = currentPager(); if (pg) pg.go(1); }]], function (n) {
        var b = h('button', { cls: 'sk-btn', html: KOS.icon(n[0]), 'aria-label': n[1] });
        ui.tap(b, n[2]);
        if (n[0] === 'back') sb.back = b;
        cells.push(h('div', { cls: 'sk-fav' }, [b]));
      });
    } else {
      // the Kids profile's favourites are its first four apps
      var dock = KOS.kids.on() ? KOS.apps.list().map(function (a) { return a.id; }) : KOS.settings.get('dock', ['notes', 'todo', 'calendar', 'store']);
      U.each(dock.slice(0, 4), function (id) {
        var a = registry[id];
        if (!a || !KOS.kids.allows(id)) return;
        var b = h('button', { cls: 'sk-btn', html: KOS.appIcon(a), 'aria-label': a.name });
        ui.tap(b, function () { shell.launch(id); });
        cells.push(h('div', { cls: 'sk-fav' }, [b]));
      });
    }
    // Fit the middle to what's left between Home/Find and the status. With big
    // text or large tap targets that can be little: favourites that don't fit
    // are left out (they're all on Home); one-hand mode's three buttons always
    // stay, and the status gives up the battery percentage, then the Wi-Fi icon.
    U.removeClass(bar, 'tight1');
    U.removeClass(bar, 'tight2');
    U.removeClass(bar, 'tight3');
    var n = cells.length, bw;
    if (bar.offsetWidth && cells.length) {
      // a bar button's own width, from Home (a favourite in the middle shrinks
      // to fit: in a middle 1 px wide it measured 1 px, so it "fitted";
      // seen on the Kindle at 140%)
      var ref = bar.querySelector('.sk-sys .sk-btn');
      if (ref) bw = ref.offsetWidth;
      else {
        row.appendChild(cells[0]);
        bw = cells[0].firstChild.offsetWidth;
        row.removeChild(cells[0]);
      }
      // a cell needs 85% of a button: neighbours may share a sliver of padding
      var fits = function () { return Math.floor(sb.favs.clientWidth / (bw * 0.85)); };
      if (hand) {
        if (fits() < n) U.addClass(bar, 'tight1');
        if (fits() < n) U.addClass(bar, 'tight2');
        if (fits() < n) U.addClass(bar, 'tight3'); // narrower separators; the buttons fill their cells
      } else {
        n = Math.min(n, fits());
      }
    }
    U.toggleClass(bar, 'snug', !!hand && !!bw && sb.favs.clientWidth < n * bw); // (each fills its cell then)
    for (var i = 0; i < n; i++) row.appendChild(cells[i]);
    // no room for any favourite: no separators around an empty middle either
    U.toggleClass(bar, 'nofavs', !n);
    // and when even the status doesn't fit (160% text, large targets: the
    // battery went past the edge, 2026-12-21), it gives up the battery
    // percentage, then the Wi-Fi icon, as in one-hand mode
    if (!hand && bar.offsetWidth) {
      var past = function () {
        var last = sb.batt || sb.clock;
        // (the screen's edge: the bar itself grows past it)
        // with the bar's own margin after it, or the bar has grown
        return last && last.getBoundingClientRect().right > Math.min(window.innerWidth, document.documentElement.clientWidth) - (parseFloat(window.getComputedStyle(sb.right).paddingRight) || 0) + 1;
      };
      if (past()) U.addClass(bar, 'tight1');
      if (past()) U.addClass(bar, 'tight2');
    }
    sb.unfit = !bar.offsetWidth; // hidden (the keyboard is up): nothing could be measured
    updateNav();
    centreBarText();
  };
  // The bar is there again after the keyboard. Something that came meanwhile (a
  // notification's dot, a longer time) was put in unmeasured: at 140% four
  // favourites lay over one another (2026-12-24).
  shell.fitBar = function () { if (sb.unfit) shell.refreshFavs(); };
  // The rows of pixels the clock's figures are drawn in: {mid, tall}. (A text
  // begins on a whole pixel, wherever the page's sums put it.)
  function figures() {
    if (!sb.clock || !sb.clock.offsetHeight) return null;
    var cs = window.getComputedStyle(sb.clock), ink = ui.rowsOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, '0'); // (a book font's 6 is taller than the others)
    if (!ink) return null;
    var probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    sb.clock.appendChild(probe);
    var base = Math.round(probe.getBoundingClientRect().top);
    sb.clock.removeChild(probe);
    return { mid: base - (ink.up - ink.down) / 2, tall: ink.up + ink.down };
  }
  // The dot, the Wi-Fi and the battery stand on the middle of the figures as
  // they are drawn: each was centred by itself, and together they were up to
  // 1.5 px apart (24 Dec 2026).
  function levelBar() {
    var f = figures();
    if (f) U.each([[sb.dot, 'i'], [sb.lab, 'svg'], [sb.wifi, 'svg'], [sb.batt, '.sk-bat']], function (a) {
      var el = a[0] && a[0].querySelector(a[1]), move = a[1] === 'i' ? a[0] : el;
      if (!el || !a[0].offsetHeight) return;
      if (move === el) move.style.position = 'relative';
      move.style.top = '0px';
      var r = el.getBoundingClientRect();
      move.style.top = Math.round((f.mid - (r.top + r.bottom) / 2) * 100) / 100 + 'px';
    });
  }
  // The clock and the battery % centred by their ink, like the icons beside them.
  function centreBarText() {
    ui.inkCentre(sb.clock, '0');
    ui.inkCentre(sb.batt && sb.batt.firstChild, '0');
    // (the battery is drawn in the pixels of this text size)
    if (sb.batt && shell.status.battery !== undefined && sb.batt.lastChild) {
      sb.batt.removeChild(sb.batt.lastChild);
      sb.batt.insertAdjacentHTML('beforeend', batteryIcon(shell.status.battery, shell.status.charging));
    }
    levelBar();
    // and the open page's title on its tab (the size or the font changed)
    var top = stack[stack.length - 1];
    if (top) ui.recentre(top.page.el);
    if (top && top.page.centreTitle) top.page.centreTitle();
    else if (!top && shell.centreHome) shell.centreHome();
  }

  shell.status = {};
  // What this Kindle has (kernel/can.go): KOS.can('light') is its front light's
  // steps, 'warm' its warm light's, 'pen', 'buttons', 'sensor', 'bluetooth',
  // 'cellular', 'color'; 0 or false: it hasn't one, so nothing on screen may
  // offer it. Until the Kindle has said, only what every one of today's has.
  KOS.can = function (what) {
    var c = shell.status && shell.status.can;
    return c ? c[what] || 0 : what === 'light' ? 24 : 0;
  };

  function updateStatus(s) {
    if (!s) return;
    var was = shell.status;
    shell.status = s;
    if (KOS.live && (was.battery !== s.battery || was.charging !== s.charging || was.plugged !== s.plugged)) KOS.live.soon(); // (a low battery)
    KOS.drawn(drawStatus);
  }
  function drawStatus() {
    var s = shell.status;
    var w = s.online ? 'wifi' : 'wifiOff';
    var wHtml = s.wifiOn === false ? '' : KOS.icon(w);
    if (sb.wifiHtml !== wHtml || !sb.wifi.firstChild !== !wHtml) { sb.wifiHtml = wHtml; sb.wifi.innerHTML = wHtml; levelBar(); }
    var b = s.battery + (s.charging ? 'c' : '');
    if (sb.batt.getAttribute('data-v') !== b) {
      sb.batt.setAttribute('data-v', b);
      sb.batt.innerHTML = '<span class="sk-pct">' + U.esc(s.battery + '%') + '</span>' + batteryIcon(s.battery, s.charging);
      ui.inkCentre(sb.batt.firstChild, '0');
      levelBar();
    }
    // The status got wider or narrower: re-fit the middle of the bar. For the battery's figures
    // and for the Wi-Fi sign alike: asked only where the battery had changed (until 28 Dec 2026),
    // Wi-Fi switched off and on again left a favourite 69 px wide under an icon of 77 at 140 %.
    var len = String(s.battery).length + (s.wifiOn === false ? 0 : 10);
    if (len !== sb.fitLen) { sb.fitLen = len; shell.refreshFavs(); }
    qsFollow();
  }
  // A wide battery drawn for the status bar, 7/8 of a rem high, so it reads at
  // the same size as the wifi glyph and the text beside it. In whole pixels:
  // the same white above, below, left and right of the fill, and every edge
  // sharp (at 4.75 px a line, its upper edge lay over two rows and the lower
  // one over one: the fill looked off the middle, seen by the user on 24 Dec
  // 2026). A full fill has the gap on its right too.
  var BOLT = 'M14.5 3L8.7 7.8h3.5L10.5 11L16.3 6.2h-3.5z';
  function batteryIcon(pct, charging) {
    var H = Math.round(0.875 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 38));
    var f = figures(); // (as many rows as the figures beside it, or an even number more: then both have the same middle)
    if (f && (f.tall - H) % 2) H++;
    var line = Math.max(1, Math.round(H / 7)), gap = Math.max(1, Math.round(H * 0.107)), W = Math.round(H * 25 / 14), to = Math.max(2, Math.round(H / 20)); // (to: from the body to the knob)
    var room = W - 2 * line - 2 * gap, w = Math.max(gap, Math.round(room * Math.min(100, pct) / 100)), knob = Math.round(H / 2);
    if ((H - knob) % 2) knob++; // (as much above it as below)
    function box(x, y, wd, hg, r, more) { return '<rect x="' + x + '" y="' + y + '" width="' + wd + '" height="' + hg + '" rx="' + Math.round(r * H / 1.4) / 10 + '" ' + (more || 'fill="currentColor" stroke="none"') + '/>'; }
    return '<svg class="sk-bat" viewBox="0 0 ' + (W + to + line) + ' ' + H + '" style="width:' + (W + to + line) + 'px;height:' + H + 'px" fill="none">' +
      box(line / 2, line / 2, W - line, H - line, 2.5, 'stroke="currentColor" stroke-width="' + line + '"') +
      box(W + to, (H - knob) / 2, line, knob, 1) +
      box(line + gap, line + gap, w, H - 2 * line - 2 * gap, 1) +
      // the bolt: solid, with a gap round it in the bar's colour, so it reads over
      // the fill and over the empty part (a white line was lost below half full)
      (charging ? '<g transform="scale(' + H / 14 + ')"><path d="' + BOLT + '" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="' + BOLT + '" fill="currentColor" stroke="none"/></g>' : '') + '</svg>';
  }
  shell.batteryIcon = batteryIcon; // for the self-test
  shell.figures = figures;
  // Shows or hides the unread dot; the status gets wider, so the bar re-fits.
  shell.setDot = function (on) {
    on = !!on;
    if (sb.dotOn === on) return;
    sb.dotOn = on;
    KOS.drawn(drawDot);
  };
  function drawDot() { if (sb.dot) { sb.dot.style.display = sb.dotOn ? '' : 'none'; shell.refreshFavs(); levelBar(); } }
  shell.dotShown = function () { return !!sb.dotOn; };
  // Shows or hides the Remote testing mark; the status changes width, so the bar re-fits.
  shell.setLab = function (on) {
    on = !!on;
    if (sb.labOn === on) return;
    sb.labOn = on;
    KOS.drawn(drawLab);
  };
  function drawLab() { if (sb.lab) { sb.lab.style.display = sb.labOn ? '' : 'none'; shell.refreshFavs(); } }
  shell.refreshStatus = function () { KOS.get('/api/system', function (err, s) { if (!err) updateStatus(s); }); };

  // ------------------------------------------------------------ screenshot

  // Saves the screen to kindleos/user/Screenshots. The sheet that asked for it is
  // closed first, and the panel gets time to redraw, so it isn't in the shot.
  shell.screenshot = function () {
    setTimeout(function () {
      KOS.post('/api/system/screenshot', {}, function (err, res) {
        if (err) return ui.alert('No screenshot', err.message);
        ui.toast('Saved in Your files › Screenshots' + (res && res.sim ? ' (simulator image)' : ''), 3500);
      });
    }, 700);
  };

  // The page is loaded anew (an update). First everything written is kept: the
  // open pages save as when they are left (a note's last words came up to five
  // seconds later, and were gone), and what is on its way arrives. A page that
  // is half filled in is waited for, ten minutes at most.
  var loading = null;
  function halfDone() { return stack.some(function (s) { return s.page.unsaved && s.page.unsaved(); }); }
  shell.halfDone = halfDone; // (update.js)
  function leaveAll(me, go) {
    loading = me;
    (function turn() {
      if (!me.end) {
        if (halfDone() && Date.now() < me.until) return void setTimeout(turn, 2000);
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        for (var i = stack.length - 1; i >= 0; i--) if (stack[i].page.onClose) try { stack[i].page.onClose(); } catch (e) {}
        me.end = Date.now() + 3000;
      }
      if (stillWriting() && Date.now() < me.end) return void setTimeout(turn, 50);
      go();
    })();
  }
  function load() {
    var rest = location.search.replace(/^\?/, '').split('&').filter(function (q) { return q && q.indexOf('b=') !== 0; });
    location.replace(location.pathname + '?' + rest.concat('b=' + encodeURIComponent(loading.stamp)).join('&') + location.hash);
  }
  shell.loadAgain = function (stamp) {
    if (loading) { loading.stamp = stamp; if (loading.sent) load(); return; }
    leaveAll({ stamp: stamp, until: Date.now() + 600000, end: 0 }, load);
  };
  // The page fills the Kindle's memory (kernel/memwatch.go), and only a new
  // browser gives it back: everything is kept as above, then kosd may end this
  // one, and the new page opens the same app again. With something half filled
  // in the answer is no, until it must: then a minute and a half to finish it.
  shell.beginAnew = function (must) {
    if (loading || (!must && halfDone())) return;
    if (must && !locked) ui.toast(halfDone() ? 'Save this page now: KindleOS has to start again, its memory is full' : 'KindleOS starts again: its memory is full', 8000);
    leaveAll({ stamp: 'fresh-' + Date.now(), until: Date.now() + 90000, end: 0 }, function () {
      loading.sent = true;
      KOS.post('/api/system/fresh', { app: /^(home|welcome)$/.test(shell.current || 'home') ? '' : shell.current }, function (err) {
        setTimeout(load, err ? 0 : 15000); // (still here: at least a new page)
      });
    });
  };

  // The lock picture over the page. kosd draws the lock screen straight onto
  // the panel; the page under it doesn't know, and whatever it repainted
  // meanwhile (the clock, the battery) came out on top of it. With the same
  // picture over everything the page paints that picture instead. Gone at the
  // unlock, and at the first touch: a locked Kindle has none, so a touch means
  // that the unlock wasn't heard.
  // ONE picture a lock, and the page under it moved out of sight (os.css,
  // body.under-lock) so that nothing of it is repainted. Each minute's own picture
  // was loaded here before, 1.5 MB under a new address, and the Kindle's
  // browser kept every one: 327 of its 474 MB after five hours under the
  // cover, and nothing on the Kindle answered any more (24 Dec 2026).
  var locked = false, lockEl = null, lockPic = null; // lockPic: on its way, or it doesn't fit
  var NOPIC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function lockCover(at) {
    if (!locked || lockEl || lockPic) return;
    var im = lockPic = document.createElement('img');
    im.className = 'lock-cover';
    im.alt = '';
    im.onload = function () {
      // only where a point of the page is a point of the panel
      if (lockPic !== im || !locked || im.naturalWidth !== window.innerWidth || im.naturalHeight !== window.innerHeight) return;
      lockPic = null;
      lockEl = im;
      document.body.appendChild(im);
      U.addClass(document.body, 'under-lock');
    };
    im.onerror = function () { if (lockPic === im) lockPic = null; }; // the next minute's, then
    im.src = KOS.url('/api/lockscreen/shown.png?at=' + at);
  }
  function unlockCover() {
    U.each([lockPic, lockEl], function (im) {
      if (!im) return;
      im.onload = im.onerror = null;
      if (im.parentNode) im.parentNode.removeChild(im);
      im.src = NOPIC; // its 6 MB of points are free at once, not some time later
    });
    lockPic = lockEl = null;
    U.removeClass(document.body, 'under-lock');
  }
  U.each(['touchstart', 'mousedown'], function (type) {
    document.addEventListener(type, function (e) {
      if (!lockEl) return;
      e.preventDefault();
      e.stopPropagation();
      locked = false;
      unlockCover();
      KOS.screen.clean();
    }, true);
  });

  // ------------------------------------------------------------ quick settings

  var qsTime = null, qsStat = null, qsWifi = null;
  function qsTimeText() { return KOS.time.clock() + '  ·  ' + KOS.time.dateShort(); }
  function qsStatText() {
    var s = shell.status || {};
    return (s.battery !== undefined ? s.battery + '% battery' + (s.charging ? ', charging' : '') : '') + (s.ssid ? '  ·  ' + s.ssid : '');
  }
  // An open sheet follows the Kindle, as its first line follows the clock. Its second line and
  // the Wi-Fi tile's sign were written when it opened and stayed: on the charger it said 99 %
  // over a bar that said 100, and a Wi-Fi switched on again kept its crossed-out sign until
  // the sheet was opened anew (28 Dec 2026). The tile's black stays the finger's: it is the switch.
  function qsFollow() {
    if (!qsStat) return;
    if (!document.body.contains(qsStat)) { qsStat = qsWifi = null; return; }
    var s = shell.status || {}, txt = qsStatText(), ic = s.online ? 'wifi' : 'wifiOff', old, tmp;
    if (qsStat.textContent !== txt) qsStat.textContent = txt;
    if (qsWifi && qsWifi.getAttribute('data-ic') !== ic) {
      old = qsWifi.firstChild.firstChild;
      tmp = document.createElement('div');
      tmp.innerHTML = KOS.icon(ic);
      qsWifi.firstChild.replaceChild(tmp.firstChild, old);
      qsWifi.setAttribute('data-ic', ic);
    }
  }

  function quickSettings() {
    var tiles = [];
    ui.sheet(null, function (el, close) {
      U.addClass(el.parentNode, 'qs-sheet');
      var s = shell.status || {};
      var head = h('div', { style: 'display:table;width:100%;margin-bottom:0.8rem' }, [
        h('div', { style: 'display:table-cell;vertical-align:middle' }, [
          (qsTime = h('div', { cls: 'big bold', text: qsTimeText() })),
          (qsStat = h('div', { cls: 'small muted', text: qsStatText() }))
        ])
      ]);
      // the Notifications button on the right (notify.js), when there are any
      var nb = shell.quickNotices ? shell.quickNotices(close) : null;
      if (nb) head.appendChild(h('span', { cls: 'qs-nb' }, [nb]));
      el.appendChild(head);
      // and what is going on (live.js), where the time keeps its one line beside it
      var lv = KOS.live.button(close);
      if (lv) {
        var tall = head.offsetHeight, lc = head.insertBefore(h('span', { cls: 'qs-nb' }, [lv]), nb ? head.lastChild : null);
        lv.className = 'btn lv';
        if (head.offsetHeight > tall) head.removeChild(lc);
      }

      var grid = h('div', { cls: 'qs-grid' });
      function tile(icon, label, on, fn) {
        // (held, it has closed the sheet: the tap that ends the hold finds nothing to switch)
        var t = ui.tile({ icon: icon, label: label, on: on, onclick: function (me) { if (document.body.contains(me)) fn(me); } });
        grid.appendChild(t);
        tiles.push(t);
        return t;
      }
      // a tile held opens its place in Settings (a child has no Settings)
      function held(t, section) {
        if (t && !KOS.kids.on()) ui.hold(t, function () { close(); shell.launch('settings', { section: section, only: true }, { stack: true }); });
      }
      // Three even rows of four: connectivity and look, screen actions, places.
      // The Kids profile keeps the first seven and ends the second row with the
      // way out, so nothing leads to Settings or the Kindle's own UI.
      qsWifi = tile(s.online ? 'wifi' : 'wifiOff', 'Wi-Fi', s.wifiOn !== false, function (t) {
        var on = !U.hasClass(t, 'on');
        U.toggleClass(t, 'on', on);
        KOS.post('/api/system/wifi', { on: on }, function () { setTimeout(shell.refreshStatus, 3000); });
      });
      qsWifi.setAttribute('data-ic', s.online ? 'wifi' : 'wifiOff');
      held(qsWifi, 'network');
      // right of Wi-Fi, in the place the contrast's tile had (bluetooth.js); without it that place is Night light's
      var blue = KOS.bluetooth.tile(tile, close);
      held(blue, 'bluetooth');
      held(tile('leaf', 'Wi-Fi saver', !!KOS.settings.get('batterySaver.enabled'), function (t) {
        var on = !KOS.settings.get('batterySaver.enabled');
        KOS.settings.set('batterySaver.enabled', on);
        U.toggleClass(t, 'on', on);
        ui.toast(on ? 'Wi-Fi turns off after ' + (KOS.settings.get('batterySaver.idleMinutes') || 15) + ' idle minutes' : 'Wi-Fi saver is off');
      }), 'battery');
      held(tile('moon', 'Dark', KOS.settings.get('theme') === 'ink', function (t) {
        var dark = KOS.settings.get('theme') !== 'ink';
        KOS.settings.set('theme', dark ? 'ink' : 'paper');
        U.toggleClass(t, 'on', dark);
        KOS.screen.clean();
      }), 'appearance');
      // (on: from sunset to sunrise where it knows the place, else by the hours kept in Settings)
      if (!blue) held(tile('bulb', 'Night light', KOS.settings.get('nightLight.mode', 'off') !== 'off', function (t) {
        var on = KOS.settings.get('nightLight.mode', 'off') === 'off', sun = KOS.settings.get('location.lat') || KOS.settings.get('location.lon');
        KOS.settings.set('nightLight.mode', !on ? 'off' : sun ? 'sun' : 'custom');
        U.toggleClass(t, 'on', on);
        ui.toast(!on ? 'Night light is off' : sun ? 'Night light: from sunset to sunrise' : 'Night light: ' + KOS.settings.get('nightLight.from', '21:00') + ' to ' + KOS.settings.get('nightLight.to', '07:00'));
      }), 'night');
      tile('refresh', 'Refresh', false, function () { close(); KOS.screen.flash(); });
      tile('lock', 'Lock', false, function () { close(); shell.lock(); });
      tile('camera', 'Screenshot', false, function () { close(); shell.screenshot(); });
      if (KOS.kids.on()) {
        tile('unlock', 'Leave Kids', false, function () { close(); shell.leaveKids(); });
      } else {
        tile('pin', 'Stay on top', !!KOS.settings.get('sticky'), function (t) {
          var on = !KOS.settings.get('sticky');
          KOS.settings.set('sticky', on);
          U.toggleClass(t, 'on', on);
          ui.toast(on ? 'KindleOS will come back when the Kindle Home opens' : 'Stay on top is off');
        });
        tile('sun', 'Today', false, function () { close(); shell.launch('today'); });
        tile('battery', 'Battery', false, function () { close(); shell.launch('settings', { section: 'battery' }); });
        tile('settings', 'Settings', false, function () { close(); shell.launch('settings'); });
        tile('exit', 'Kindle UI', false, function () {
          close();
          var deaf = KOS.finger && KOS.finger.deaf; // (finger.js: nobody there would hear a tap)
          ui.confirm('Leave KindleOS?', deaf ? 'The Kindle’s own Home feels no touches now: its screen program has stopped taking them. Restart it first: Settings › Advanced.' : 'Go to the stock Kindle home screen. Open KindleOS again from your Library or KUAL.', 'Leave', function () {
            KOS.post('/api/system/home', {}, function (err, res) {
              if (!err && res && res.starting) shell.waitStock('Starting the Kindle’s Home');
            });
          });
        });
      }
      el.appendChild(grid);

      shell.lightLevels(el, true);
    }, { shown: function () { U.each(tiles, function (t) { (t.kosShown || t.kosCentre)(); }); } }); // (a word that moved to its place a moment later was seen to: the Kindle, 31 Dec 2026)
  }
  shell.quickSettings = quickSettings;

  // The Kindle's own light and its warmth, where it has them: Quick settings and
  // Settings › Display show the same two sliders. The light follows the finger:
  // one question at a time, and the last level always gets there. With contrast: the
  // page's own as well (tone.js), under the light.
  shell.lightLevels = function (box, contrast) {
    var s = shell.status || {}, busy = false, next = null, steps = KOS.can('light'), amber = KOS.can('warm');
    var light = steps ? ui.level('Front light', s.frontlight || 0, { max: steps }, function (v) { send({ level: v }); }) : null;
    var warm = amber ? ui.level('Warmth', s.warmth || 0, { max: amber, step: 2, icon: 'thermo' }, function (v) { send({ warmth: v }); }) : null;
    function send(what) {
      if (busy) { next = next || {}; for (var k in what) next[k] = what[k]; return; }
      busy = true;
      KOS.post('/api/system/frontlight', what, function (err, st) {
        busy = false;
        if (next) { var n = next; next = null; return send(n); }
        if (!err) return updateStatus(st);
        // it stays as it was: so do the bars
        ui.toast('The light didn’t change: ' + err.message);
        if (light) light.put(shell.status.frontlight || 0);
        if (warm) warm.put(shell.status.warmth || 0);
      });
    }
    if (light) box.appendChild(light);
    if (contrast) box.appendChild(KOS.tone.level());
    if (warm) box.appendChild(warm);
  };

  // With Free memory (Settings › Advanced › Memory) Amazon's side is stopped
  // while KindleOS is open, and has to start before its Home or its reader
  // can open. Shown until the kernel says it's done ("stockReady").
  shell.waitStock = function (title) {
    var timer, box = h('div', { cls: 'dialog' }, [
      h('h2', { text: ui.lastTwo(title) }),
      h('p', { style: 'margin-bottom:0', text: 'Amazon’s programs were stopped to free memory. Starting them again takes about a minute.' })
    ]);
    var close = ui.overlay(box, { dismissable: false });
    function ready(d) {
      clearTimeout(timer);
      KOS.events.off('stockReady', ready);
      close();
      if (d && d.error) ui.alert('Something didn’t start', d.error + '. Restarting the Kindle brings everything back (Settings › Advanced).');
    }
    KOS.events.on('stockReady', ready);
    timer = setTimeout(function () { ready({ error: 'The Kindle didn’t answer in three minutes' }); }, 180000);
  };

  // Leaving the Kids profile: the PIN, checked by the kernel (which also counts
  // wrong tries and makes them wait).
  shell.leaveKids = function () {
    ui.pinPad({ title: 'Leave the Kids profile', message: 'Enter the PIN to see every app again.', ok: 'Unlock' }, function (pin, res) {
      KOS.post('/api/kids/leave', { pin: pin }, function (err, out) {
        if (!err) {
          res.done();
          KOS.settings.apply({ kids: { on: false } });
          ui.toast('The Kids profile is off');
          return;
        }
        var wait = out && out.wait || 0;
        if (wait > 0) res.fail('Too many tries. Wait ' + (wait >= 60 ? Math.ceil(wait / 60) + ' min' : wait + ' s') + '.', wait);
        else res.fail(out && out.error === 'wrong PIN' ? 'That\u2019s not the PIN.' : err.message, 0);
      });
    });
  };

  // The alarm screen (kernel/alarm.go): over everything while an alarm's
  // sunrise rises and while it rings, until Stop or Snooze (Back stops it too).
  var alarmView = null;
  shell.showAlarm = function (st) {
    var r = st && st.active;
    shell.alarmActive = !!(r && !r['try']);
    if (!r || r['try']) {
      if (alarmView) alarmView.close();
      return;
    }
    if (alarmView) return alarmView.paint(r);
    var timeEl = h('h1'), labelEl = h('div', { cls: 'al-label' }), subEl = h('div', { cls: 'al-sub muted' });
    var snooze = h('button', { cls: 'btn', text: 'Snooze 9 min' }), stop = h('button', { cls: 'btn primary', text: 'Stop' });
    var box = h('div', { cls: 'alarm-screen', role: 'alertdialog' }, [h('div', { html: KOS.icon('sun') }), timeEl, labelEl, subEl,
      h('div', { cls: 'btn-row' }, [snooze, stop])]);
    var cur = r, ours = false, stopClock = null;
    function setTime() { ui.put(timeEl, KOS.time.clock()); ui.midInk(timeEl); }
    function paint(x) {
      var rang = cur.state !== 'ring' && x.state === 'ring';
      cur = x;
      setTime();
      var at = KOS.time.clock(new Date(x.at + KOS.time.offsetMs));
      say(x.state === 'ring' ? (x.label || 'Good morning') : 'Sunrise');
      ui.put(subEl, x.state === 'ring' ? 'Alarm at ' + at + (x.snooze ? ', snoozed' : '') : 'The light is rising for the ' + at + ' alarm');
      U.toggleClass(snooze, 'hidden', x.state !== 'ring');
      stop.textContent = x.state === 'ring' ? 'Stop' : 'Stop the sunrise';
      whole();
      if (rang) KOS.screen.clean();
    }
    function say(t) { ui.put(labelEl, ui.lastTwo(t)); }
    // Snooze and Stop are always on the screen: a very long name gives way
    // (four lines of it at the largest text pushed both out, 25 Dec 2026)
    function whole() {
      var t = cur.state === 'ring' ? String(cur.label || '') : '', room = window.innerHeight - parseFloat(window.getComputedStyle(box).paddingLeft);
      while (t.length > 12 && stop.getBoundingClientRect().bottom > room) {
        t = /\s/.test(t) ? t.replace(/\s+\S*$/, '') : t.slice(0, -4);
        say(t + '\u2026');
      }
    }
    function done(path) {
      ours = true;
      KOS.post(path, {}, function (err) { if (err) ui.toast(err.message); });
      close();
    }
    ui.tap(snooze, function () { done('/api/alarm/snooze'); ui.toast('Snoozed for 9 minutes'); });
    ui.tap(stop, function () { done('/api/alarm/stop'); });
    var close = ui.overlay(box, { dismissable: false, onclose: function () {
      alarmView = null;
      if (stopClock) stopClock();
      // closed by Back: that stops it too (the light stays on)
      if (!ours && cur && KOS.shell.alarmActive) KOS.post('/api/alarm/stop', {});
    } });
    alarmView = { paint: paint, close: function () { ours = true; close(); } };
    paint(r);
    // the clock moves; a ringing alarm flashes the screen once a minute
    stopClock = KOS.time.everyMinute(function () {
      setTime();
      if (cur.state === 'ring') KOS.screen.clean();
    }, true);
  };

  shell.lock = function () {
    if (KOS.screen.onKindle) return KOS.post('/api/system/lock', {});
    // Simulator: show what the Kindle would draw.
    var img = h('img', { src: KOS.url('/api/lockscreen/preview.png?w=' + Math.round(view.clientWidth) + '&t=' + Date.now()), style: 'width:100%;height:100%;position:absolute;left:0;top:0;background:#fff' });
    var box = h('div', { style: 'position:absolute;left:0;top:0;right:0;bottom:0;background:#fff' }, [img]);
    var close = ui.overlay(box);
    ui.tap(box, close);
  };

  // ------------------------------------------------------------ home

  // The launcher. The clock lives in the title tab (as on Palm), the category
  // picker sits on the right of the rule, then widgets and the app grid.
  function homeAgain() { if (!shell.current) KOS.drawn(homeNow); }
  function homeNow() { if (!shell.current) renderHome(); }
  function renderHome() {
    setSilk(true);
    var s = KOS.settings;
    var page = h('div', { cls: 'page home' });
    var tabT = h('span', { cls: 'bar-t' });
    var cat = s.get('homeCategory', 'all');
    var picker = h('button', { cls: 'popup-trigger' });
    var bar = h('div', { cls: 'bar' }, [h('div', { cls: 'bar-tab' }, [tabT]), h('div', { cls: 'bar-r' }, [picker])]);
    page.appendChild(bar);
    // Pinned top: date line + widgets. Only the app grid below scrolls.
    var head = h('div', { cls: 'home-top' });
    page.appendChild(head);
    var body = h('div', { cls: 'body home-apps' });
    var inner = h('div');
    body.appendChild(inner);
    page.appendChild(body);

    var dEl = h('span', { cls: 'hh-date' }), gEl = h('span', { cls: 'hh-greet' });
    head.appendChild(h('div', { cls: 'home-head' }, [dEl, gEl]));
    // the clock on its tab centred by its digits' ink, as every page's title
    // (by the line box alone it sat 5 px low at 140%: the Kindle's pixel audit; and by all ten
    // figures 4 px high in its Mono, whose 3, 4, 5, 7 and 9 hang below the line as a "g" does)
    function centreClock() { if (tabT.parentNode) { ui.inkCentre(tabT, '0', tabT.parentNode); ui.inkAcross(tabT, tabT.parentNode); } }
    // widgets that show a time of day are drawn again with the minute: Home
    // is where the Kindle rests, and the World clock stood still on it (the
    // Kindle's full run, 2026-12-22: read just before a minute turned)
    var minuteW = [], wBox = null;
    // measured on the page: before Home was on it, a long name stayed cut
    // ("Good morning, AndryTheB…") until the next minute (Kindle, 2026-12-23)
    function greet() { ui.greet(gEl, KOS.kids.on() ? 'Kids profile' : KOS.time.greeting() + (s.get('owner') ? ', ' + s.get('owner') : ''), KOS.kids.on() ? 'Kids' : ''); }
    var stopClock = KOS.time.everyMinute(function () {
      ui.put(tabT, KOS.time.clock());
      centreClock();
      U.each(minuteW, function (m) { if (document.body.contains(m.box)) { try { m.w.render(m.box); } catch (e) {} } });
      if (wBox && KOS.pet) KOS.pet.overEdge(wBox); // (the Companion looks over an edge, or no longer)
      dEl.textContent = KOS.time.dateLong();
      greet();
    });

    // Widgets: tap opens the app behind it; hold to change, move or remove.
    // (none in the Kids profile: they show the grown-up's own day)
    if (s.get('homeWidgets', true) !== false && !KOS.kids.on()) {
      var ids = widgetIds();
      // Big text: three widgets side by side left "AT…" and "Par…" at 160%
      // (seen on the Kindle, 2026-12-21). When a widget would be narrower
      // than 6rem (140% and up; at 120% its labels still fit), each widget
      // is one full-width line instead: its icon, the value, then the sub
      // line, dimmed.
      var nCols = ids.length + (ids.length < 3 ? 1 : 0);
      var wList = (window.innerWidth / remPx() - 1.5) / Math.max(1, nCols) - 0.7 < 6;
      var wRow = h('div', { cls: 'cols' });
      wBox = h('div', { cls: 'widgets' + (wList ? ' wlist' : '') }, [wRow]);
      head.appendChild(wBox);
      // (once the widgets have their words and their size; and again when it says something else)
      if (KOS.pet) KOS.pet.watch(wBox, function () { setTimeout(function () { KOS.pet.overEdge(wBox); }, 60); });
      U.each(ids, function (id, i) {
        var w = widgetDefs[id];
        var cell = h('div');
        var box = h('div', { cls: 'widget', 'data-widget': id });
        cell.appendChild(box);
        wRow.appendChild(cell);
        // a locked app's widget shows only that it's locked
        var lockedBy = null;
        U.each(w.apps || [], function (a) { if (!lockedBy && KOS.appLock.locked(a) && registry[a]) lockedBy = registry[a].name; });
        // (its small line as the other widgets': "Calendar asks for …" was cut)
        if (lockedBy) KOS.widgets.fill(box, 'lock', w.name, 'Locked', [lockedBy + ' asks for the PIN', 'Asks for the PIN', 'Needs the PIN'], [lockedBy]);
        else try { w.render(box); } catch (e) { box.textContent = w.name; }
        if (!lockedBy && w.everyMinute) minuteW.push({ w: w, box: box });
        if (w.open) ui.tap(box, w.open);
        ui.hold(box, function () { widgetMenu(i); });
      });
      // (as lines, no "Add widget": hold one, or Settings › Home screen)
      if (ids.length < 3 && !wList) {
        var add = h('div', { cls: 'widget add' }, [h('span', { html: KOS.icon('plus') }), h('div', { cls: 'w-sub', text: 'Add widget' })]);
        wRow.appendChild(h('div', {}, [add]));
        ui.tap(add, function () { pickWidget(-1); });
      }
    }
    else U.addClass(head, 'plain'); // the date alone: as far from the rule as from the bar
    head.appendChild(h('div', { cls: 'home-rule' }));

    // Apps, filtered by the category picker
    var grid = h('div');
    inner.appendChild(grid);
    var tail = h('div', { style: 'height:1rem' });
    inner.appendChild(tail);
    // Whole rows only: the grid's window is cut to the rows that fit whole
    // (the spare strip stays empty above the bottom bar), and scrolling moves
    // by rows. Before, the last row showed cut by the bar: at 160% text, the
    // first row's labels (seen on the Kindle, 2026-12-21).
    var rowPitch = 0;
    function fitRows() {
      rowPitch = 0;
      body.style.top = (head.offsetTop + head.offsetHeight) + 'px';
      body.style.bottom = '0';
      tail.style.display = '';
      var kids = [], c = grid.firstChild;
      while (c) { if (/(^| )(app|row)( |$)/.test(c.className || '')) kids.push(c); c = c.nextSibling; }
      if (!kids.length) return;
      tail.style.display = 'none';
      // every row a whole number of pixels high, in any browser (a tile of
      // 123.7 px puts rows 123 or 124 px apart, and the window can't be both)
      var i, br = body.getBoundingClientRect(), tiles = /(^| )app( |$)/.test(kids[0].className);
      for (i = 0; i < kids.length; i++) {
        kids[i].style.height = '';
        if (tiles) { kids[i].style.paddingTop = kids[i].style.paddingBottom = ''; var f0 = kids[i].querySelector('.a-ic'); if (f0) f0.style.width = f0.style.height = ''; }
      }
      // in a browser of whole pixels (the Kindle's) a frame and a pictogram an
      // odd number of pixels apart put the spare one on one side (Clock: 36
      // px above, 38 below when pressed): the frame gives that pixel up
      var frA = tiles && kids[0].querySelector('.a-ic'), icA = frA && frA.querySelector('.ic, img');
      if (icA) {
        var fA = parseFloat(window.getComputedStyle(frA).height) || 0, pA = parseFloat(window.getComputedStyle(icA).height) || 0;
        if (fA % 1 === 0 && pA % 1 === 0 && (fA - pA) % 2) {
          for (i = 0; i < kids.length; i++) { var fB = kids[i].querySelector('.a-ic'); if (fB) fB.style.width = fB.style.height = (fA - 1) + 'px'; }
        }
      }
      var H = Math.ceil(kids[0].getBoundingClientRect().height - 0.01), strip = 0, cols = 1;
      // a row taller than the window (160% text under three widget lines on
      // the Kindle: 393 px of tile, 336 of window, so every name was cut by
      // the bar): the tiles give up their air until one row fits whole.
      // First the pictogram's frame, kept square (down to the pictogram and
      // 8 px), then the padding (down to 4 px above and below); what padding
      // is left goes where it puts the pictograms as far under the rule as
      // the names are over the bar
      var top00 = Math.ceil(kids[0].getBoundingClientRect().top - br.top + body.scrollTop - 0.01), room = body.clientHeight - top00;
      // page by page, the page buttons have a strip of their own under the
      // rows: they lay over the last app of every page, which no page showed
      // whole (the pixel sweep, 2026-12-24). A little air less keeps as many
      // rows on a page as there were.
      while (cols < kids.length && kids[cols].getBoundingClientRect().top < kids[0].getBoundingClientRect().top + 1) cols++;
      var rowsFit = Math.floor(room / H);
      if (pg0.strip && Math.ceil(kids.length / cols) * H > room) {
        strip = pg0.strip();
        body.style.bottom = strip + 'px';
        room = body.clientHeight - top00;
      }
      var each = strip && rowsFit > 1 && room / rowsFit < H && room / rowsFit > H * 0.84 ? Math.floor(room / rowsFit) : room;
      var fr0 = kids[0].querySelector('.a-ic'), pic0 = kids[0].querySelector('.a-ic .ic, .a-ic img'), nm0 = kids[0].querySelector('.a-name');
      if (tiles && H > each && fr0 && pic0 && nm0) {
        var over = H - each, pad = Math.floor(parseFloat(window.getComputedStyle(kids[0]).paddingTop) || 0);
        var fs = parseFloat(window.getComputedStyle(fr0).height) || 0, ps = parseFloat(window.getComputedStyle(pic0).height) || 0;
        var side = Math.max(Math.min(fs, ps + 8), Math.floor(fs - over)), P = 2 * pad - Math.max(0, over - (fs - side));
        // (under a name at least the grid's own top padding: at rest on a later
        // row, the row above ends that far inside the window, and only its
        // padding may show)
        var low = Math.max(4, top00);
        if (P >= 4 + low) {
          var pr0 = h('span', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' });
          nm0.appendChild(pr0);
          var under = kids[0].getBoundingClientRect().bottom - pr0.getBoundingClientRect().top - pad; // the name's baseline to the tile's padding
          nm0.removeChild(pr0);
          var silk0 = document.getElementById('silk'), foot0 = !strip && silk0 && silk0.offsetHeight ? Math.max(0, Math.min(4, silk0.getBoundingClientRect().top - br.bottom)) : 0;
          var padTop = Math.round((P + under + foot0 - top00 - 2 - (side - ps) / 2 - ps / 12) / 2);
          padTop = Math.max(4, Math.min(P - low, padTop));
          for (i = 0; i < kids.length; i++) {
            kids[i].style.paddingTop = padTop + 'px';
            kids[i].style.paddingBottom = (P - padTop) + 'px';
            var fi = side < fs && kids[i].querySelector('.a-ic');
            if (fi) fi.style.width = fi.style.height = side + 'px';
          }
          H = Math.ceil(kids[0].getBoundingClientRect().height - 0.01);
        }
      }
      // (no room for even one row beside the strip: the apps come first)
      if (strip && H > room) { strip = 0; body.style.bottom = '0'; }
      for (i = 0; i < kids.length; i++) kids[i].style.height = H + 'px';
      var r0 = kids[0].getBoundingClientRect(), pitch = 0;
      for (i = 1; i < kids.length; i++) {
        var ri = kids[i].getBoundingClientRect();
        if (ri.top > r0.top + 1) { pitch = ri.top - r0.top; break; }
      }
      var lastR = kids[kids.length - 1].getBoundingClientRect(), avail = body.clientHeight;
      var top0 = Math.ceil(r0.top - br.top + body.scrollTop - 0.01);
      if (!pitch || lastR.bottom - br.top + body.scrollTop <= avail + 0.5) return; // everything fits: nothing is cut
      if (Math.abs(pitch - Math.round(pitch)) > 0.01) return; // rows this browser won't keep whole: as before
      pitch = Math.round(pitch);
      var n = Math.max(1, Math.floor((avail - top0) / pitch));
      var spare = Math.max(0, avail - top0 - n * pitch), down = 0;
      // the grid sits midway between the rule above it and the bottom bar:
      // the pictograms as far under the rule as the names are over the bar
      // (on the Kindle, all the spare strip below: 68 px above, 107 below)
      // (by what is drawn: a pictogram's strokes start a twelfth into its
      // box, a name ends on its baseline; the bar's rule is the bar's top)
      var pic = kids[0].querySelector('.a-ic .ic, .a-ic img'), nm = kids[0].querySelector('.a-name');
      if (pic && nm && spare > 1) {
        var probe = h('span', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' });
        nm.appendChild(probe);
        var baseline = probe.getBoundingClientRect().top;
        nm.removeChild(probe);
        // (the pictogram's box from its frame and its set size: the Kindle's
        // browser answers an SVG's rectangle with its drawing's, not its box's)
        var fr = pic.parentNode.getBoundingClientRect(), size = parseFloat(window.getComputedStyle(pic).height) || 0;
        var silk = document.getElementById('silk');
        var foot = !strip && silk && silk.offsetHeight ? silk.getBoundingClientRect().top - (br.top + avail) : 0;
        var above = fr.top + (fr.height - size) / 2 + size / 12 - r0.top + top0, below = r0.bottom - baseline + spare + Math.max(0, Math.min(4, foot));
        down = Math.max(0, Math.min(spare, Math.round((below - above) / 2)));
      }
      body.style.top = (head.offsetTop + head.offsetHeight + down) + 'px';
      body.style.bottom = (strip + spare - down) + 'px';
      rowPitch = pitch;
      if (body.scrollTop % pitch) body.scrollTop = Math.round(body.scrollTop / pitch) * pitch;
    }
    var pg0 = ui.pager(body, { rows: function () { return rowPitch; }, under: true });
    var pg = homePager = { update: function () { fitNames(); fitRows(); pg0.update(); }, go: pg0.go, top: pg0.top, last: pg0.last, bar: pg0.bar };

    // Every name whole under its icon, and all of one size: where the longest of them is wider than
    // its place ("Your computer" at 115 % and in the serif font, 28 Dec 2026; a Store app's), all are
    // set a little smaller, down to three quarters. Under that the longest ends in "…": five and six
    // in a row are the owner's choice. The line keeps its height, so the rows keep theirs.
    var namesFor = '';
    function fitNames() {
      var l = grid.querySelectorAll('.app .a-name'), i, worst = 1, n;
      if (!l.length || !l[0].clientWidth) return;
      var key = l.length + '|' + l[0].clientWidth + '|' + window.getComputedStyle(document.documentElement).fontSize + '|' + document.body.className + '|' + grid.textContent;
      if (key === namesFor) return;
      namesFor = key;
      for (i = 0; i < l.length; i++) { l[i].style.fontSize = ''; l[i].style.lineHeight = ''; }
      var cs = window.getComputedStyle(l[0]), size = parseFloat(cs.fontSize), least = 0.75 * size, tall = l[0].offsetHeight;
      var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      function over() { for (var j = 0; j < l.length; j++) if (l[j].scrollWidth > l[j].clientWidth) return true; return false; }
      for (i = 0; i < l.length; i++) if (l[i].scrollWidth > l[i].clientWidth) worst = Math.min(worst, (l[i].clientWidth - pad) / (l[i].scrollWidth - pad));
      if (worst >= 1 || !size) return;
      size = Math.max(least, Math.floor(size * worst * 10) / 10);
      for (n = 0; n < 6; n++) {
        for (i = 0; i < l.length; i++) { l[i].style.fontSize = size + 'px'; l[i].style.lineHeight = tall + 'px'; }
        if (size <= least || !over()) break;
        size = Math.max(least, size - 0.5);
      }
    }

    function fill() {
      namesFor = ''; // (new tiles: their names are fitted anew, also where nothing else changed)
      if (cat !== 'all' && !KOS.cats.name(cat)) cat = 'all'; // it was deleted
      picker.innerHTML = '<span class="pt-name">' + U.esc(cat === 'all' ? 'All' : KOS.cats.name(cat)) + '</span> <b class="tri"></b>';
      fitName();
      ui.clear(grid);
      var apps = KOS.cats.apps(cat);
      if (s.get('homeLayout') === 'list') {
        grid.className = 'list';
        grid.style.margin = '0 1.1rem';
        U.each(apps, function (a) {
          grid.appendChild(held(ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, sub: a.description, chevron: true, onclick: function () { shell.launch(a.id); } }), a));
        });
      } else {
        grid.className = 'apps';
        grid.style.margin = '';
        var cols = s.get('homeColumns', 4);
        U.each(apps, function (a) { grid.appendChild(held(appTile(a, cols), a)); });
      }
      placeLive();
      if (!apps.length) grid.appendChild(ui.empty('grid', 'Nothing here', KOS.kids.on() ? 'No apps of this kind in the Kids profile.' : 'No apps in this category yet. Find more in the Store.'));
      pg.update();
    }
    // what is going on (live.js), between the time and the category, where both keep their room
    var live = null, liveTold = null;
    function placeLive() {
      if (live) {
        if (live.parentNode) live.parentNode.removeChild(live);
        picker.parentNode.insertBefore(live, picker);
        if (!ui.fitPill(live, function () { return live.getBoundingClientRect().left >= tabT.parentNode.getBoundingClientRect().right + 0.6 * remPx(); })) picker.parentNode.removeChild(live);
        else {
          // (on the bar's middle, as in every app: the category beside it has a line of its own, and took it
          // 2 px down with it, 4 in the serif: 30 Dec 2026)
          var pill = live.querySelector('.btn') || live, br = picker.parentNode.getBoundingClientRect();
          live.style.position = 'relative';
          live.style.top = '0px';
          var pr = pill.getBoundingClientRect();
          live.style.top = Math.round(((br.top + br.bottom) - (pr.top + pr.bottom)) * 50) / 100 + 'px';
        }
      }
      if (liveTold) liveTold();
    }
    // a long name ends before the clock's tab (140% of the text put it behind)
    function fitName() {
      if (live && live.parentNode) live.parentNode.removeChild(live);
      var n = picker.firstChild, tab = tabT.parentNode;
      if (!n || !tab || !tab.offsetWidth) return;
      n.style.maxWidth = '';
      picker.style.position = 'relative';
      picker.style.top = '0px';
      var over = tab.getBoundingClientRect().right + 0.6 * remPx() - picker.getBoundingClientRect().left;
      if (over > 0) n.style.maxWidth = Math.floor(n.offsetWidth - over) + 'px';
      // the triangle in the middle of the name's small letters, by the line
      // they stand on (the box that ends the name has a middle of its own)
      var tri = picker.lastChild, probe = h('span', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' });
      n.insertBefore(probe, n.firstChild);
      var base = probe.getBoundingClientRect().top, x = ui.inkOf(fontOf(n), 'x');
      n.removeChild(probe);
      tri.style.top = '0px';
      var b = tri.getBoundingClientRect();
      if (x) tri.style.top = Math.round(base - x.above / 2 - (b.top + b.bottom) / 2) + 'px';
      // and both on the bar's middle by the ink of a capital: the word stood 1.5 px low, 3.5 in the serif
      // (30 Dec 2026, seen beside the Companion's pill)
      var cap = ui.inkOf(fontOf(n), 'H'), br = picker.parentNode.getBoundingClientRect();
      if (cap) picker.style.top = Math.round((br.top + br.bottom) / 2 - (base - cap.above / 2)) + 'px';
    }
    function fontOf(el) { var c = window.getComputedStyle(el); return c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily; }
    function remPx() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }
    // an app held: where it is on Home (a child has nothing to arrange)
    function held(el, a) {
      if (!KOS.kids.on()) ui.hold(el, function () { appMenu(a); });
      return el;
    }
    function appMenu(a) {
      var dock = s.get('dock', ['notes', 'todo', 'calendar', 'store']).slice(), at = dock.indexOf(a.id), c = KOS.cats.of(a);
      ui.menu(a.name, [
        { icon: 'grid', label: 'Category', sub: KOS.cats.name(c) || 'None: only in All', onclick: function () { pickCat(a, c); } },
        { icon: 'pin', label: at > -1 ? 'Take off the bottom bar' : 'Put on the bottom bar', onclick: function () {
          if (at > -1) dock.splice(at, 1);
          else if (dock.length < 4) dock.push(a.id);
          else return ui.toast('The bottom bar holds 4 favourite apps');
          s.set('dock', dock);
          shell.refreshFavs();
        } }
      ]);
    }
    function pickCat(a, now) {
      var items = [];
      function to(id) {
        KOS.cats.put(a, id);
        fill();
        KOS.screen.changed();
        ui.toast(a.name + (id === 'none' ? ' is only in All now' : ' is in ' + KOS.cats.name(id) + ' now'));
      }
      U.each(KOS.cats.list(), function (c) { items.push({ icon: c.id === now ? 'check' : null, label: c.name, onclick: function () { to(c.id); } }); });
      items.push({ icon: now === 'none' ? 'check' : null, label: 'None: only in All', onclick: function () { to('none'); } });
      items.push({ icon: 'plus', label: 'New category', onclick: function () { KOS.cats.ask(to); } });
      ui.menu('Category for ' + a.name, items);
    }
    ui.tap(picker, function () {
      var used = {}, raw = KOS.cats.raw(), items = [];
      U.each(KOS.apps.list(), function (a) { used['$' + KOS.cats.of(a, raw)] = 1; });
      U.each([{ id: 'all', name: 'All' }].concat(KOS.cats.list()), function (c) {
        if (c.id !== 'all' && !used['$' + c.id]) return;
        items.push({ label: c.name, icon: c.id === cat ? 'check' : null, onclick: function () {
          cat = c.id;
          s.set('homeCategory', cat);
          fill();
          KOS.screen.changed();
        } });
      });
      if (!KOS.kids.on()) items.push({ icon: 'edit', label: 'Edit categories', onclick: function () { shell.launch('settings', { section: 'categories', only: true }); } });
      ui.menu('Category', items);
    });

    view.innerHTML = '';
    view.appendChild(page);
    centreClock();
    greet();
    // each tile fits its words now that it can be measured, in this very turn (widgets.js)
    var tiles = page.querySelectorAll('.widget'), ti;
    for (ti = 0; ti < tiles.length; ti++) if (tiles[ti].kosFit) { try { tiles[ti].kosFit(); } catch (eFit) {} }
    shell.centreHome = centreClock;
    body.style.top = (head.offsetTop + head.offsetHeight) + 'px';
    fill();
    KOS.live.at({ setLive: function (el, told) {
      if (live && live.parentNode) live.parentNode.removeChild(live);
      live = el;
      liveTold = told;
      if (el) placeLive();
    } });
    stack = [];
    shell.home.stop && shell.home.stop();
    shell.home.stop = stopClock;
  }

  // ------------------------------------------------------------ find

  // Find searches apps, settings sections and every app that registered a
  // provider: KOS.find.register(function (term, add) { add({...}) }).
  // A provider whose data arrives later (a list fetched on the first search)
  // calls KOS.find.refresh(): an open Find searches again, and redraws only
  // if the results changed.
  var finders = [], findAgain = null;
  KOS.find = { register: function (fn) { finders.push(fn); }, list: finders, refresh: function () { if (findAgain) findAgain(); } };
  function lower(x) { return String(x || '').toLowerCase(); }
  // a day as it is said, not as it is kept: “Today”, “Sun 27 Dec”, “Mon 4 Jan 2027”
  function dayOf(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return String(ymd || '');
    var d = U.parseYmd(ymd), now = KOS.time.now(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), prev = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return ymd === U.ymd(now) ? 'Today' : ymd === U.ymd(next) ? 'Tomorrow' : ymd === U.ymd(prev) ? 'Yesterday' : KOS.time.dateShort(d) + (d.getFullYear() === now.getFullYear() ? '' : ' ' + d.getFullYear());
  }
  // an event's day, its hours by your clock, and how often: as the Calendar says it
  function whenOf(e) {
    var CU = KOS.calendarUtil;
    return dayOf(e.date) + (CU ? '  ·  ' + CU.hours(e) + (CU.often(e) ? '  ·  ' + CU.often(e) : '') : '');
  }
  // sixty letters around what was found, from a whole word on
  function around(text, term) {
    var i = lower(text).indexOf(term);
    if (i < 0) return '';
    var from = Math.max(0, i - 20), s = String(text).substr(from, 60).replace(/\s+/g, ' ');
    if (from && /\S/.test(text.charAt(from - 1))) { var gap = s.indexOf(' '); if (gap >= 0 && gap < i - from) s = s.slice(gap); }
    return (from ? '\u2026' : '') + s.replace(/^ /, '');
  }
  KOS.find.register(function (term, add) {
    U.each(KOS.apps.list(), function (a) {
      if (lower(a.name + ' ' + a.description).indexOf(term) > -1) add({ group: 'Apps', icon: a.icon, title: a.name, sub: a.description, app: a.id });
    });
  });
  // One thing as a row of Find. The finders below make them, and so does a
  // question that names a kind or a day (petask.js: "notes from last week").
  var rowOf = KOS.find.row = {
    task: function (t) { return { group: 'Tasks', icon: t.done ? 'check' : 'todo', title: t.text, sub: t.done ? 'Done' : KOS.todoUtil ? KOS.todoUtil.dueLine(t.due) : dayOf(t.due), app: 'todo', params: { id: t.id, only: true } }; },
    note: function (n, term) { return { group: 'Notes', icon: 'notes', title: n.title || 'Untitled', sub: around(n.body || '', term), app: 'notes', params: { id: n.id, only: true } }; },
    sketch: function (s) { return { group: 'Sketches', icon: 'sketch', title: s.title || 'Untitled', sub: (s.strokes || []).length + ((s.strokes || []).length === 1 ? ' stroke' : ' strokes'), app: 'sketch', params: { open: s.id, only: true } }; },
    // (day: the day it happens on, where it repeats)
    event: function (e, day) {
      var on = day && day !== e.date ? U.extend(U.extend({}, e), { date: day }) : e, from = e.feed && KOS.calendarUtil ? KOS.calendarUtil.feedName(e) : '';
      return { group: 'Events', icon: 'calendar', title: e.title, sub: whenOf(on) + (from ? '  ·  ' + from : ''), app: 'calendar', params: { event: e.id || '', date: on.date, only: true } };
    },
    journal: function (day, entry) {
      var d = /^\d{4}-\d{2}-\d{2}$/.test(day) ? U.parseYmd(day) : null;
      return { group: 'Journal', icon: 'journal', title: d ? KOS.time.dateLong(d, 'other') : day, sub: String(entry.text).replace(/\s+/g, ' ').substr(0, 60), app: 'journal', params: { date: day, only: true } };
    }
  };
  KOS.find.dayOf = dayOf;
  KOS.find.around = around;
  KOS.find.register(function (term, add) {
    U.each(KOS.kv('todo').peek('items', []), function (t) {
      if (lower(t.text + ' ' + (t.notes || '')).indexOf(term) > -1) add(rowOf.task(t));
    });
    U.each(KOS.kv('notes').peek('items', []), function (n) {
      if (lower((n.title || '') + ' ' + (n.body || '')).indexOf(term) > -1) add(rowOf.note(n, term));
    });
    U.each(KOS.kv('sketch').peek('items', []), function (s) {
      if (lower(s.title).indexOf(term) > -1) add(rowOf.sketch(s));
    });
    U.each(KOS.kv('calendar').peek('events', []), function (e) {
      if (lower(e.title + ' ' + (e.location || '') + ' ' + (e.notes || '')).indexOf(term) > -1) add(rowOf.event(e));
    });
    // subscriptions: the next time each matching event happens
    var todayYmd = U.ymd(KOS.time.now()), seenFeed = {};
    U.each(KOS.kv('calendar').peek('feedEvents', []) || [], function (e) {
      if (e.date < todayYmd || seenFeed[e.feed + '\x00' + e.title]) return;
      if (lower(e.title + ' ' + (e.location || '') + ' ' + (e.notes || '')).indexOf(term) < 0) return;
      seenFeed[e.feed + '\x00' + e.title] = true;
      add(rowOf.event(e));
    });
    var j = KOS.kv('journal').peek('entries', {}) || {};
    for (var day in j) {
      if (j.hasOwnProperty(day) && j[day] && lower(j[day].text).indexOf(term) > -1) add(rowOf.journal(day, j[day]));
    }
  });

  // A system page (Find, Notifications): not an app, but shown like one.
  // (over: on top of the page one is on, and Back leads there)
  shell.systemCtx = function (id, name, over) {
    var ctx = makeCtx({ id: id, name: name });
    if (!over || !stack.length) closeAll();
    shell.current = id;
    return ctx;
  };

  // Finding by meaning (kernel/tinyfind.go): asked once for each text, only
  // when this Kindle has a model of meanings, and never in the Kids profile.
  var NEAR = {
    note: { app: 'notes', icon: 'notes', name: 'Notes', params: function (f) { return { id: f.id }; } },
    task: { app: 'todo', icon: 'todo', name: 'To-Do', params: function (f) { return { id: f.id, only: true }; } },
    event: { app: 'calendar', icon: 'calendar', name: 'Calendar', params: function (f) { return { event: f.id, date: f.date, only: true }; } },
    highlight: { app: 'highlights', icon: 'highlight', name: 'Highlights', params: function (f) { return { book: f.title }; } }
  };
  var nearKept = {}, nearOrder = [], nearHas = null; // nearHas: null not asked, false no model
  function meaning(text, again) {
    text = lower(text).trim();
    if (nearHas === false || KOS.kids.on() || text.length < 4 || text.length > 200) return [];
    var key = '$' + text;
    if (nearKept.hasOwnProperty(key)) return nearKept[key] || [];
    nearKept[key] = null; // asked
    nearOrder.push(key);
    if (nearOrder.length > 16) delete nearKept[nearOrder.shift()];
    KOS.post('/api/tiny/find', { text: text, top: 6 }, function (err, d, status) {
      if (err) { if (status === 404) nearHas = false; return; } // (404: no model of meanings here)
      nearHas = true;
      nearKept[key] = (d && d.found) || [];
      if (nearKept[key].length) again();
    });
    return [];
  }
  // (a model was added or removed: Settings tells)
  shell.meaningChanged = function () { nearKept = {}; nearOrder = []; nearHas = null; };

  // With a pet around (KOS.pet.here('find'), Settings › Companion), the page is
  // its page: "Ask Pip". It reads a question's kind, day and people by rules
  // (petask.js), answers in one line over the results, and looks a word up in
  // the dictionaries and the Wikipedia pack of this Kindle. Without one, or
  // with it kept to its room, this is Find as ever.
  // (text: something to look for at once: the Companion passes on what it was asked, pettalk.js;
  // over: Back leads to the page it was asked on)
  shell.openFind = function (text, over) {
    var ctx = shell.systemCtx('__find', 'Find', over);
    var p = ui.page({ title: 'Find' });
    var LONG = 'Search apps, notes, tasks, events…';
    var q = ui.input('', ui.hint(LONG, 'Search everything'));
    q.setAttribute('aria-label', LONG);
    p.body.appendChild(ui.searchField(q));
    // (its words in a span of their own, on the middle of the portrait by their ink in every font: ui.mid)
    // (by: who wrote its words, when a model did: "the pages say who answered")
    var face = h('div', { cls: 'ask-face' }), words = ui.mid(''), by = h('div', { cls: 'ask-by small muted hidden' }), line = h('div', { cls: 'ask-line' }, [words, by]), says = h('div', { cls: 'ask-says hidden' }, [face, line]);
    p.body.appendChild(says);
    var results = h('div', { cls: 'find-res' });
    p.body.appendChild(results);
    // Warm the kv caches the providers read, so a search sees what the kernel
    // has even where this Kindle never cached it (a restore, another app's
    // data); a search already typed runs again once they're in.
    // (the last three: what a sentence's Do row looks at, understand.js)
    U.each(['todo/items', 'notes/items', 'sketch/items', 'calendar/events', 'calendar/feedEvents', 'calendar/feeds', 'journal/entries', 'dict/saved', 'dict/recent', 'wiki/saved', 'wiki/recent', 'calculator/rates',
      'todo/lists', 'habits/items', 'library/lastBook'], function (k) {
      var parts = k.split('/');
      KOS.kv(parts[0]).get(parts[1], function () { KOS.find.refresh(); }, null);
    });
    var pet = null, faced = '', closed = false, big = null; // the Companion here, the look its portrait was asked for, and its larger picture
    // the field's gray words: the longest of them that fits it, chosen again when its room or its
    // letters change (the page comes on the screen; another text size or font, from the panel)
    function hint() {
      var long = pet ? 'Ask ' + pet.name + ', or search everything' : LONG;
      var now = pet ? ui.hint(long, 'Ask ' + pet.name, 'Ask, or search', q) : ui.hint(long, 'Search everything', '', q);
      if (q.getAttribute('placeholder') !== now) q.setAttribute('placeholder', now);
      if (q.getAttribute('aria-label') !== long) q.setAttribute('aria-label', long);
    }
    function who() {
      var g = KOS.petask && KOS.pet ? KOS.pet.here('find') : null;
      var was = pet ? pet.name : '', key = g ? [g.name, g.kind, g.age, g.mood, g.wish, g.asleep].join('|') : '';
      pet = g;
      if ((g ? g.name : '') !== was) {
        p.setTitle(g ? 'Ask ' + g.name : 'Find');
        hint();
      }
      if (key !== faced) {
        // (two pictures a look, its line's and the empty page's; never one a letter typed)
        faced = key;
        face.innerHTML = '';
        big = null;
        if (g) {
          // (2.4rem wide, as .ask-face is: the line is hidden while it has nothing to say, and has no width then)
          portrait(2.4, function (svg, label) { if (svg) hang(face, svg, label); });
          portrait(3.27, function (svg, label) { // (as high as an empty page's icon, os.css)
            big = svg ? { svg: svg, label: label } : false;
            var e = results.querySelector('.e-pet');
            if (e) seat(e);
          });
        }
      }
    }
    // its picture, as wide as so many rem, for the look it has now
    function portrait(rem, then) {
      var key = faced, px = Math.round(rem * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16) * ui.panelRatio());
      KOS.get('/api/pet/glance?w=' + px, function (err, r) {
        if (faced !== key || closed) return;
        var ok = !err && r && r.pet && r.pet.picture;
        then(ok ? r.pet.picture : '', ok && r.pet.label || '');
      });
    }
    function hang(box, svg, label) {
      box.innerHTML = svg;
      var el = box.firstChild;
      if (!el || !el.getAttribute) return;
      el.style.width = (+el.getAttribute('width') / ui.panelRatio()) + 'px';
      el.style.height = (+el.getAttribute('height') / ui.panelRatio()) + 'px';
      if (label) box.setAttribute('aria-label', label);
    }
    // the empty page's picture: the pet itself; its place is kept until it comes (no icon first, then a picture: one draw)
    function seat(box) {
      if (big) hang(box, big.svg, big.label);
      else if (big === false) { U.removeClass(box, 'e-pet'); box.innerHTML = KOS.icon('pet'); } // (no picture to be had: the app's icon)
    }
    function say(text, who) {
      text = pet && text ? ui.said(text) : '';
      who = text && who ? ui.lastTwo(who) : ''; // ("Written by your computer’s own / model": its last word alone, Mono at 140 %)
      if (words.textContent !== text) words.textContent = text;
      if (by.textContent !== who) by.textContent = who;
      U.toggleClass(by, 'hidden', !who);
      U.toggleClass(says, 'hidden', !text);
    }
    // Its own voice (kernel/petsay.go): what its rules have no answer to, written by the
    // model its owner chose for it in Settings \u203a Companion (this Kindle's own, or the
    // computer's own; never a cloud). Only on a tap: a sentence costs this Kindle a minute.
    // One at a time, and it is dropped when the question in the box becomes another.
    var voiced = null, voiceOff = null, voiceBy = ''; // (voiceBy: the model that can write for it now, asked of the kernel once a page)
    function voiceWay() { return voiceBy && !KOS.kids.on() && KOS.settings.get('pet.voice', 'rules') === voiceBy ? { id: voiceBy } : null; }
    if (KOS.petask && KOS.pet && /^(kindle|computer)$/.test(KOS.settings.get('pet.voice', 'rules')) && !KOS.kids.on()) {
      KOS.get('/api/pet/voice', function (err, v) {
        if (closed || err || !v || !v.can || !v.can[v.voice]) return;
        voiceBy = v.voice;
        run(true);
      });
    }
    function hush() { if (voiceOff) voiceOff(); voiceOff = null; voiced = null; }
    function think(text) {
      if (voiced && voiced.busy) return;
      var mine = voiced = { q: text, busy: true, text: '', who: '' }, name = pet ? pet.name : 'It';
      // (nothing more is typed now: the keys go, and its answer has the whole page. At a large
      // text its four lines and who wrote them stood half under the keys, 27 Dec 2026)
      if (KOS.keyboard && KOS.keyboard.hide) { try { q.blur(); } catch (e) {} KOS.keyboard.hide(); }
      run(true);
      voiceOff = KOS.ask.pet(text, function (soFar) {
        if (voiced !== mine || closed) return;
        // (whole sentences at a time: a line that grew word by word would be drawn anew every second)
        soFar = soFar.replace(/[^.!?\u2026]*$/, '').replace(/\s+$/, '');
        if (soFar === mine.text) return;
        mine.text = soFar;
        run(true);
      }, function (failed, whole, first) {
        if (voiced !== mine) return;
        voiceOff = null;
        mine.busy = false;
        if (closed) return;
        if (failed || !whole) { // (no model answered, or it stopped half way: its rules have said what they could)
          voiced = null;
          ui.toast(failed || name + ' finds no words for that.');
          return run(true);
        }
        mine.text = whole;
        mine.who = first && first.by === 'kindle' ? 'Written by this Kindle\u2019s own model' : 'Written by your computer\u2019s own model';
        run(true);
      });
    }
    var shown = null; // what the results show, to skip redrawing the same
    // The first row stays in sight. Where the Companion's word and the keyboard
    // leave it no room (text at 140 %: "Shall I? One tap on it" stood over a row
    // that lay under the keys, and a suggestion's five lines in Mono over its
    // own two rows, 27 Dec 2026), the word goes under the rows it speaks of. A
    // word that is the answer itself stays on top.
    var leads = false; // its word only leads to the first row: a job, a suggestion
    function place() {
      if (closed) return;
      var under = false, row = leads && !U.hasClass(says, 'hidden') && results.querySelector('.row');
      if (row && p.scroller.offsetHeight) {
        if (says.nextSibling !== results) p.body.insertBefore(says, results); // (measured with its word on top)
        // (from the page's top: a page that was scrolled is no other page)
        under = row.getBoundingClientRect().bottom + p.scroller.scrollTop > p.scroller.getBoundingClientRect().bottom + 1;
      }
      if (under) p.body.appendChild(says);
      else if (says.nextSibling !== results) p.body.insertBefore(says, results);
      p.refreshPager();
    }
    // Its suggestion of the day (kernel/petsuggest.go): undefined, not asked
    // yet; false, being asked; null, none. Asked once a page, when it opens
    // with the Companion here and nothing typed.
    var tip;
    function tipOver(put) {
      var t = tip;
      tip = null;
      if (put) KOS.settings.set('pet.suggestKinds.' + t.kind, false);
      KOS.post('/api/pet/tip', { what: 'done', id: t.id }, function () {});
      run(true);
      return t;
    }
    function run(quiet) {
      var term = lower(q.value).trim(), P = KOS.petask;
      if (voiced && voiced.q !== q.value) hush(); // (another question: what it was thinking about is over)
      if (term.length < 2) {
        // (the page is drawn once, when the answer is here: nothing is put above an empty page already shown)
        if (pet && tip === undefined) {
          tip = false;
          KOS.post('/api/pet/tip', { what: 'show' }, function (err, r) {
            tip = !err && r && r.tip && KOS.kids.allows(r.tip.app) && !KOS.appLock.locked(r.tip.app) ? r.tip : null;
            if (!closed) run(quiet);
          });
        }
        if (pet && tip === false) return;
        var said = pet && tip ? tip : null, key = (pet ? pet.name : '') + '\x00' + (said ? said.id : '');
        results.setAttribute('data-q', q.value); // (which question the rows answer: nothing of an earlier one is taken for this one's)
        if (quiet && shown === key) return;
        shown = key;
        ui.clear(results);
        say(said ? said.line : '');
        if (said) {
          // what it noticed, and the way there; nothing is done by it. Beside it, the way to hear no more of that kind
          results.appendChild(h('div', { cls: 'caps section-title', text: 'A suggestion' }));
          results.appendChild(h('div', { cls: 'list' }, [
            ui.row({ icon: said.icon, title: said.title, sub: said.sub, wrap: true, chevron: true, onclick: function () {
              var t = tipOver(false);
              shell.launch(t.app, t.params, { stack: true }); // Back returns here
            } }),
            ui.row({ icon: 'close', title: 'Not this kind again', sub: 'Settings \u203a Companion brings it back', wrap: true, onclick: function () {
              tipOver(true);
              ui.toast('No more of that kind.');
            } })
          ]));
          leads = true;
          place();
          return;
        }
        leads = false;
        var none = pet ? ui.empty('pet', 'Ask ' + pet.name, 'Your notes, tasks, events, journal, highlights and books, by a word, a kind or a day: “notes from last week”, “what’s tomorrow”. A word’s meaning, a sum, or a small job such as “timer 10”.') : ui.empty('search', 'Find anything', 'Type at least two letters to search every app at once, or a command such as “timer 10”, “dark” or “task buy milk friday”.');
        if (pet) {
          var seatEl = none.querySelector('.e-ic');
          seatEl.innerHTML = '';
          U.addClass(seatEl, 'e-pet');
          seat(seatEl);
        }
        results.appendChild(none);
        place();
        return;
      }
      var groups = {}, order = [], count = 0, had = {};
      // (false: not for whoever holds the Kindle now. Who counts what it found must not count that)
      function add(r) {
        if (r.app && !KOS.kids.allows(r.app)) return false;
        // what's inside a locked app stays out of the results (the app itself
        // shows, and a command that only adds to it)
        if (r.app && r.group !== 'Apps' && r.group !== 'Do' && r.group !== 'Elsewhere' && KOS.appLock.locked(r.app)) return false;
        if (count >= 60) return true;
        count++;
        if (!groups[r.group]) { groups[r.group] = []; order.push(r.group); }
        groups[r.group].push(r);
        return true;
      }
      // a command first ("timer 10", "dark", "task buy milk friday"): the
      // Kids profile gets only those for its own apps
      var cmds = KOS.commands ? KOS.commands.match(q.value) : [], typed = q.value, u = null;
      // (left out before anything is made of them: the pet said "Shall I? One tap on it" over
      // a job that a child's Kindle doesn't offer, and no row stood under its line)
      var offered = function (c) { return c.app ? KOS.kids.allows(c.app) : !KOS.kids.on(); };
      cmds = cmds.filter(offered);
      var hard = cmds.length && !cmds[0].soft;
      // spoken to ("how are you"), or asked about your own things ("notes from last week")
      var talk = pet && !hard ? P.talk(typed, pet) : null, hello = '';
      if (talk && talk.ask) { hello = talk.text; talk = null; }
      var ask = pet && !hard && !talk ? P.parse(hello ? 'today' : typed, null, undefined, pet.name) : null;
      // (asked for a meaning in a command's words, "define quay": the command's row stays, and the meaning stands under it)
      var sub = pet && !talk && !ask ? P.subject(typed, pet.name) : null, answer = null;
      // what its owner told it ("What I know about you"), by a word of the question: drawn once, when the kernel has answered
      var told = pet && !talk && !hard ? P.told(typed, function () { if (shell.current === '__find' && q.value === typed) run(quiet); }) : null;
      if (told === undefined) return;
      // no command, and a sentence: what the Kindle's own model makes of it
      // (understand.js). It answers in a moment; the results are drawn again then.
      if (!talk && !hello && (!cmds.length || cmds[0].soft) && KOS.understand && KOS.understand.worth(typed)) {
        u = KOS.understand.peek(typed);
        if (u === undefined) {
          // (drawn once, when it has answered: a row that arrives a moment
          // later would push every result down)
          KOS.understand.ask(typed, function () { if (shell.current === '__find' && q.value === typed) run(quiet); });
          return;
        }
        // (a question adds nothing: of what it reads into one, only what shows or opens something is offered)
        var made = !u || (ask || sub) && /^(task|event|note|alarm|habit|agenda|tasks|find|define|wiki)$/.test(u.intent) ? null : KOS.understand.command(u, typed);
        if (made && offered(made)) cmds = [made];
        // "where is my note about the paint": the words to look for are "the paint"
        if (u && !u.ask && u.intent === 'find' && u.what && u.what.length > 1) term = lower(u.what).replace(/^(the|my|a|an|o|os|as) /, '');
      }
      if (talk) cmds = [];
      U.each(cmds, function (c) {
        add({ group: 'Do', icon: c.icon, title: c.title, sub: c.sub, app: c.app, onclick: function () {
          c.run(function (said) {
            if (!said) return;
            ui.toast(said);
            // done here: clear the box, so it isn't done twice (not what was typed since: a slow
            // answer took the next request away with it, 29 Dec 2026)
            if (shell.current === '__find' && q.value === typed) { q.value = ''; run(); }
          });
        } });
      });
      var n = {};
      U.each(told || [], function (s) { add({ group: 'You told me', icon: 'pet', title: '\u201C' + s + '\u201D', sub: 'What I know about you', wrap: true, titleWrap: true, app: 'pet', params: { page: 'knows' } }); });
      if (talk) U.each(talk.rows || [], add);
      else if (ask) n = P.look(ask, add, finders);
      else {
        if (sub) term = sub.what;
        var byWords = {};
        U.each(finders, function (fn) { try { fn(term, function (r) { if (r && r.app && r.params && (r.params.id || r.params.event)) byWords[r.app + ':' + (r.params.id || r.params.event)] = 1; add(r); }); } catch (e) {} });
        // and by what it means, where this Kindle has a model of meanings
        // (Settings › AI assistants › This Kindle): "my teeth" finds the dentist
        var near = meaning(term !== lower(typed).trim() ? term : typed, function () { if (shell.current === '__find' && q.value === typed) run(true); });
        U.each(near, function (f) {
          var to = NEAR[f.kind];
          if (!to || byWords[to.app + ':' + f.id]) return;
          // an event says its day; the rest, the words that are not its title
          var more = f.kind === 'event' && f.date ? KOS.time.dateShort(U.parseYmd(f.date)) : f.line && f.line !== f.title ? f.line : '';
          add({ group: 'By meaning', icon: to.icon, title: f.title || f.line, sub: to.name + (more ? ' · ' + more : ''), app: to.app, params: to.params(f) });
        });
        U.each(order, function (g) { n[g] = groups[g].length; });
        // a word's meaning, or who somebody was: asked for, or a word that is nowhere in your things
        if (pet && (!hard || sub)) {
          var mine = 0;
          // (a word that found an app or a setting was meant for it: no meaning is looked up beside the Weather)
          U.each(order, function (g) { if (g !== 'Do') mine += groups[g].length; });
          if (!sub && !mine && !cmds.length && /^[^\s\d]{3,30}$/.test(term)) sub = { kind: 'define', what: term, quiet: true };
          if (sub) {
            // (undefined: still asked; null: not on this Kindle)
            answer = P.answer(sub, function () { if (shell.current === '__find' && q.value === typed) run(quiet); });
            // (drawn once, when the dictionary has answered: a row that arrives a moment later would push the rest down)
            if (answer === undefined) return;
            if (answer) U.each(answer.rows, add);
            else if (!sub.quiet && !cmds.length) U.each(P.more(sub), add);
          }
        }
      }
      for (var g0 in groups) if (groups.hasOwnProperty(g0)) had[g0] = 1;
      // the web, and an assistant: only rows to tap, after everything of this Kindle
      // (not under something to do: a sentence that is a job is no question for the web)
      // (nor under a question about your own things: "what's tomorrow" is nothing to send to a search engine)
      // in its own voice, where its owner gave it one: a row to tap, before the web and the assistants
      var spoke = voiced && voiced.q === typed ? voiced : null;
      var way = pet && !spoke && !hard && !talk && !cmds.length && !ask && !answer && !(told && groups['You told me']) && !pet.asleep && /\S\s+\S/.test(typed) ? voiceWay() : null;
      if (way) {
        // (its name may be long, and Mono at 140 % cut even "What do you think, Pi…": the question is whole, on two lines if need be)
        add({ group: 'In its own words', icon: 'pet', title: 'What do you think, ' + pet.name + '?', wrap: true, titleWrap: true,
          sub: way.id === 'kindle' ? 'This Kindle\u2019s own model writes it: about a minute' : 'Local AI writes it, on your computer', onclick: function () { think(typed); } });
      }
      if (pet && !hard && !talk && !cmds.length && !ask) U.each(P.elsewhere(typed, pet.name), add);
      var word = !pet ? '' : spoke ? spoke.text || 'Hm. Let me think.' : talk ? talk.text : P.says({ q: ask, typed: typed, term: term, n: n, order: order, cmd: cmds[0], sub: sub, answer: answer, hello: hello, told: told && groups['You told me'] ? told : null });
      var who = spoke && spoke.text ? spoke.who : '';
      var sig = term + '\x00' + JSON.stringify(groups) + '\x00' + word + '\x00' + who;
      results.setAttribute('data-q', typed);
      if (quiet && sig === shown) return;
      shown = sig;
      ui.clear(results);
      say(word, who);
      if (!count && !pet) results.appendChild(ui.empty('search', 'No matches', u && u.ask
        ? 'Nothing contains “' + q.value + '”, and I’m not sure what you would like done. Say it in fewer words, such as “timer 10” or “task buy milk friday”.'
        : 'Nothing contains “' + (term !== lower(typed).trim() ? term : q.value) + '”.'));
      U.each(order, function (g) {
        results.appendChild(h('div', { cls: 'caps section-title', text: g }));
        var list = h('div', { cls: 'list' });
        U.each(groups[g], function (r) {
          // (what a tap would do is read whole: "Start 45 minutes of F…" in Mono at 140 %, 27 Dec 2026)
          list.appendChild(ui.row({ icon: r.icon, title: r.title, sub: r.sub, wrap: !!r.wrap || g === 'Do', titleWrap: g === 'Do' || !!r.titleWrap, chevron: true, onclick: function () {
            // (a job of the pet's own, "Remember: …": done here, said in a toast, and the box cleared so that it isn't done twice)
            if (r.run) return r.run(function (said, ok) { if (said) ui.toast(said); if (ok && shell.current === '__find' && q.value === typed) { q.value = ''; run(); } });
            if (r.onclick) r.onclick(); else shell.launch(r.app, r.params, { stack: true }); // Back returns to the results
          } }));
        });
        results.appendChild(list);
      });
      // (and the row that asks it in its own words: at a large text it lay under the keys, with only its heading in sight)
      leads = !!cmds.length && order[0] === 'Do' || order[0] === 'In its own words';
      place();
    }
    var runSoon = U.debounce(function () { run(false); }, 400);
    q.addEventListener('keyup', runSoon, false);
    q.addEventListener('input', runSoon, false);
    var again = U.debounce(function () { if (findAgain === again) run(true); }, 150);
    findAgain = again;
    // (the keyboard comes or goes: what is in sight is another)
    var kbOff = KOS.keyboard && KOS.keyboard.onChange ? KOS.keyboard.onChange(function () { setTimeout(place, 0); }) : null;
    var lookOff = KOS.settings.onChange(function (ch) { if ('textScale' in ch || 'font' in ch || 'bigTargets' in ch) setTimeout(function () { if (!closed) hint(); }, 0); });
    p.onClose = function () { closed = true; hush(); if (findAgain === again) findAgain = null; if (kbOff) kbOff(); if (lookOff) lookOff(); };
    if (typeof text === 'string' && text) q.value = text;
    who();
    run(false);
    ctx.show(p);
    hint(); // (now that the field has its own width)
    place();
    // the Companion comes, changes its look, or is sent to its room: the page follows
    if (KOS.pet && KOS.petask) KOS.pet.watch(p.el, function () { var was = pet ? pet.name : ''; who(); if ((pet ? pet.name : '') !== was) run(true); });
    if (!q.value) setTimeout(function () { try { q.focus(); } catch (e) {} }, 50); // (what is asked already needs no keys: the answer has the room)
  };

  function appTile(a, cols, onclick) {
    var t = h('div', { cls: 'app', style: 'width:' + (100 / cols) + '%' }, [
      h('span', { cls: 'a-ic', html: KOS.appIcon(a) }),
      h('span', { cls: 'a-name', text: a.name })
    ]);
    ui.tap(t, onclick || function () { shell.launch(a.id); });
    return t;
  }

  // ------------------------------------------------------------ widgets (home + lockscreen)

  var widgetDefs = {};
  function widgetIds() {
    var out = [];
    U.each(KOS.settings.get('homeWidgetIds', ['weather', 'agenda', 'tasks']), function (id) {
      if (widgetDefs[id] && out.indexOf(id) < 0 && out.length < 3) out.push(id);
    });
    return out;
  }
  function saveWidgets(ids) {
    KOS.settings.set('homeWidgetIds', ids);
    renderHome();
    KOS.screen.changed();
  }
  // slot -1 = add a new one at the end
  function pickWidget(slot) {
    var ids = widgetIds();
    var items = [];
    U.each(KOS.widgets.all(), function (w) {
      var at = ids.indexOf(w.id);
      if (at > -1 && at !== slot) return; // already on Home
      items.push({ icon: at === slot ? 'check' : (w.icon || 'widgets'), label: w.name, sub: w.description, onclick: function () {
        if (slot < 0) ids.push(w.id); else ids[slot] = w.id;
        saveWidgets(ids);
      } });
    });
    if (!items.length) return ui.toast('Every widget is already on Home');
    ui.menu(slot < 0 ? 'Add a widget' : 'Change widget', items);
  }
  function widgetMenu(i) {
    var ids = widgetIds();
    var w = widgetDefs[ids[i]];
    ui.menu(w ? w.name : 'Widget', [
      { icon: 'widgets', label: 'Change to another widget', onclick: function () { pickWidget(i); } },
      i > 0 ? { icon: 'back', label: 'Move left', onclick: function () { var t = ids[i - 1]; ids[i - 1] = ids[i]; ids[i] = t; saveWidgets(ids); } } : null,
      i < ids.length - 1 ? { icon: 'forward', label: 'Move right', onclick: function () { var t = ids[i + 1]; ids[i + 1] = ids[i]; ids[i] = t; saveWidgets(ids); } } : null,
      { icon: 'trash', label: 'Remove from Home', onclick: function () { ids.splice(i, 1); saveWidgets(ids); } }
    ]);
  }
  KOS.widgets = {
    register: function (w) { widgetDefs[w.id] = w; },
    get: function (id) { return widgetDefs[id]; },
    all: function () { var out = []; for (var k in widgetDefs) out.push(widgetDefs[k]); return out; }
  };

  // ------------------------------------------------------------ theme

  // (soon: only the page's classes and its letter size, which cost nothing. What is measured
  // for a font and a size, the whole-pixel shapes and the colon's place, follows with the
  // redraw in lookSoon: 2 s for a font the Kindle hasn't measured yet, and a change of the
  // look may come several times in one turn.)
  function applyTheme(soon) {
    var s = KOS.settings, body = document.body;
    var cls = KOS.tone.cls();
    var font = s.get('font', 'sans');
    if (font !== 'sans') cls += ' f-' + font;
    if (s.get('iconStyle') === 'filled') cls += ' icons-filled';
    if (s.get('bigTargets', false)) cls += ' a-big';
    if ((s.get('textScale', 1) || 1) >= 1.2) cls += ' big-text'; // texts that may wrap do (os.css)
    if (U.hasClass(body, 'kb-on')) cls += ' kb-on';
    if (oneHand()) cls += ' one-hand';
    if (U.hasClass(body, 'no-silk')) cls += ' no-silk';
    body.className = cls;
    KOS.tone.apply();
    sizeRoot(soon);
    if (!soon) ui.liftColons(); // (another font's colon stands elsewhere)
  }
  shell.applyTheme = applyTheme;

  // 1rem scales with the screen so layouts fit any Kindle panel.
  function sizeRoot(soon) {
    var w = window.innerWidth || document.documentElement.clientWidth || 1072;
    var hgt = window.innerHeight || 1448;
    var base = Math.min(w / 28, hgt / 38);
    var scale = KOS.settings.get('textScale', 1) || 1;
    var rem = Math.round(base * scale * 10) / 10;
    document.documentElement.style.fontSize = rem + 'px';
    if (!soon) ui.wholeShapes(rem);
  }

  // Settings → Home → Start with Today: before noon, Today replaces Home at
  // start-up and when the Kindle wakes up on Home.
  shell.morningToday = function () {
    return !!(KOS.settings.get('todayFirst', false) && registry.today && KOS.kids.allows('today') && KOS.time.now().getHours() < 12);
  };

  // ------------------------------------------------------------ boot

  shell.boot = function () {
    view = document.getElementById('view');
    sizeRoot();
    // begun anew for its memory (shell.beginAnew): the app that was open comes
    // again, on top of the start screen
    var begun = false, again = '';
    function openAgain() {
      if (!begun || !again || !KOS.settings.get('setupDone')) return;
      if (KOS.apps.get(again)) shell.launch(again);
      again = '';
    }
    KOS.settings.load(function (err) {
      applyTheme();
      buildStatusBar();
      KOS.kindle.setupChrome();
      if (err) {
        ui.toast('KindleOS service not running: start it from KUAL', 6000);
      }
      shell.syncClock();
      KOS.appLock.refresh();
      if (KOS.lab) KOS.lab.refresh(); // Remote testing left on: its mark (the settings are in now)
      KOS.get('/api/alarm', function (err, st) { if (!err) shell.showAlarm(st); });
      KOS.apps.loadInstalled(function () {
        shell.refreshFavs();
        if (!KOS.settings.get('setupDone') && registry.welcome) shell.launch('welcome');
        else if (shell.morningToday()) shell.launch('today');
        else shell.home();
        begun = true;
        openAgain();
        KOS.update.begun();
        setTimeout(function () { KOS.screen.clean(); }, 400);
        // a self-test run the browser's crash cut short goes on (kosd starts
        // KindleOS again after a crash; the Self-test app saves its progress)
        KOS.kv('selftest').get('progress', function (err, p) {
          if (!err && p && !p.done && Date.now() - p.at < 30 * 60000 && (!p.owner || p.owner === KOS.selftestOwner()) && registry.selftest) shell.launch('selftest', { resume: true });
        });
      });
      shell.refreshStatus();
      // (begun on a locked Kindle, after a crash under the cover: kosd draws the
      // lock screen again, and this page lies under it as the last one did)
      KOS.get('/api/lockscreen/state', function (err, d) { if (!err && d && d.locked) locked = true; });
      KOS.post('/api/system/hello', { stamp: KOS.stamp }, function (err, d) {
        again = !err && d && d.open;
        openAgain();
      });
      KOS.events.start();
      KOS.live.start();
    });

    KOS.events.on('system', updateStatus);
    // the kernel drew over the page (FBInk): repaint all of it
    KOS.events.on('screen', function (what) { if (what === 'repaint' && !KOS.readers.covered) KOS.screen.repaint(); });
    KOS.events.on('alarm', function (st) { shell.showAlarm(st); });
    KOS.events.on('settings', function (p) {
      if (p) KOS.settings.sync(p);
      if (p && p.appLock) KOS.appLock.refresh();
    });
    if (KOS.lab) KOS.lab.start();
    KOS.readers.check(); // is KOReader on this Kindle?
    KOS.events.on('apps', function () { KOS.apps.loadInstalled(function () { shell.refreshFavs(); homeAgain(); }); });
    KOS.events.on('tiles', function () { shell.refreshFavs(); homeAgain(); }); // KOReader's tile came or went
    // Battery saver: tell the kernel the Kindle is in use (at most once a
    // minute), so idle Wi-Fi only goes off when nobody is using it.
    var lastActivity = 0;
    function activity() {
      var t = Date.now();
      if (t - lastActivity < 60000) return;
      lastActivity = t;
      KOS.post('/api/system/activity', {});
    }
    document.addEventListener('click', activity, true);
    document.addEventListener('keydown', activity, true);
    // An update: the page loads itself again, with the new files (kernel/reload.go).
    KOS.events.on('reload', function (stamp) { if (String(stamp) !== KOS.stamp) shell.loadAgain(stamp); });
    KOS.events.on('fresh', function (d) { shell.beginAnew(!!(d && d.must)); });
    KOS.events.on('lockscreen', function (d) { if (d && d.at) lockCover(d.at); });
    KOS.events.on('kernel', function (st) { if (st.online && lockEl) KOS.get('/api/lockscreen/state', function (err, d) { if (!err && !d.locked) unlockCover(); }); });
    KOS.events.on('power', function (ev) {
      if (ev === 'lock') locked = true;
      if (ev === 'unlock') { locked = false; unlockCover(); }
      if (ev !== 'unlock' || KOS.readers.covered) return; // KOReader has the screen
      lastActivity = 0;
      activity();
      // Waking up on Home in the morning: show the daily page instead.
      if (!shell.current && shell.morningToday()) shell.launch('today');
      KOS.screen.clean();
    });
    KOS.events.on('kernel', function (st) { if (st.online) shell.refreshStatus(); });
    // subscriptions refreshed: Home's widgets show them
    KOS.events.on('kvChanged', function (d) { if (d.app === 'calendar' && d.key === 'feedEvents') homeAgain(); });
    // A new look is drawn once, however often it changed in one turn. Each change drew Home
    // and the bottom bar anew at once: 2.6 s for a font the Kindle hadn't measured yet, 0.5 s
    // for one it had. Four fonts and a text size set in one turn took over nine seconds, and
    // the Kindle's browser ends a script at about ten, in the middle and without a word: the
    // last change was never drawn, its callbacks never ran (its run of the Storage suite,
    // 28 Dec 2026). The page's classes and letter size are set at once, as before; what is
    // written by them follows in the same moment's next turn.
    var lookDue = null, lookPages = false, lookFavs = false;
    function lookSoon(pages, favs) {
      lookPages = lookPages || pages;
      lookFavs = lookFavs || favs;
      if (lookDue) return;
      lookDue = setTimeout(function () {
        var p = lookPages, f = lookFavs;
        lookDue = null; lookPages = lookFavs = false;
        shell.looks = (shell.looks || 0) + 1;
        if (p) {
          sizeRoot();
          ui.liftColons();
          // sizes changed: the pages on screen re-measure what fits
          if (stack.length && stack[stack.length - 1].page.refreshPager) stack[stack.length - 1].page.refreshPager();
          // (Home is written again: a widget chooses its words by its room, and
          // "16° Partly cloudy" stayed cut when Claude or a schedule changed the size)
          else if (homePager) renderHome();
        }
        if (f) shell.refreshFavs(); // (the bottom bar's own: not for a theme or an icon style alone, as before)
      }, 0);
    }
    KOS.settings.onChange(function (patch) {
      // a new time zone moves the clocks; 12/24 h redraws the status clock
      // (told before it is sent: the kernel is asked when it has the new zone)
      if ('timezone' in patch) setTimeout(function again() {
        if (KOS.settings.pending()) setTimeout(again, 150); else shell.syncClock();
      }, 0);
      else if ('clock24h' in patch) tellTime();
      if ('theme' in patch || 'contrast' in patch || 'font' in patch || 'iconStyle' in patch || 'textScale' in patch || 'bigTargets' in patch || 'oneHand' in patch) {
        applyTheme(true);
        lookSoon(true, false);
      }
      if ('oneHand' in patch) {
        buildStatusBar();
        sb.fitLen = null;
        if (shell.status.battery !== undefined) updateStatus(shell.status); // fills the status, then re-fits
      }
      else if ('dock' in patch || 'textScale' in patch || 'bigTargets' in patch || 'font' in patch) lookSoon(false, true);
      // starting or leaving the Kids profile (not editing its list): back to a
      // Home and a bottom bar that show the right apps
      if (patch.kids && typeof patch.kids === 'object' && 'on' in patch.kids) {
        shell.refreshFavs();
        shell.home(true);
      }
    });
    // The frame round the pages never scrolls. A field that takes the focus, or a page in
    // an app's frame that goes to something in it, can move it all the same: the bar ends
    // 2 px below the Kindle's screen, and everything stood 2 px too high until the shell
    // began anew (25 Dec 2026).
    window.addEventListener('scroll', function (e) {
      var el = e.target;
      if (el === document || el === window) { if (window.pageYOffset || window.pageXOffset) window.scrollTo(0, 0); }
      else if (el.id === 'os' || el.id === 'view' || el === document.body) { if (el.scrollTop) el.scrollTop = 0; if (el.scrollLeft) el.scrollLeft = 0; }
    }, true);
    window.addEventListener('resize', U.debounce(function () { sizeRoot(); shell.refreshFavs(); if (!shell.current) renderHome(); }, 300), false);

    // Keyboard shortcuts in the simulator: Esc = back, Home = home.
    document.addEventListener('keydown', function (e) {
      var t = e.target && e.target.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA') return;
      if (e.keyCode === 27) shell.back();
      if (e.keyCode === 36) shell.home();
    }, false);
  };
})(window.KOS);

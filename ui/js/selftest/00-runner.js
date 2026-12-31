/* KindleOS self-test runner. Loaded only in the self-test sandbox (the
 * kernel adds these scripts to the sandbox's page), never in the real shell.
 *
 * It drives the real shell like a person would (taps, typing, holds) against
 * disposable data, and checks what was saved on the kernel. It also proves
 * its own coverage: every control (anything tappable or holdable) that was
 * ever on screen must have been used by some test, every app, widget, Find
 * source and Claude tool must have a test, and (checked by the Self-test app
 * from the kernel's counts) every kernel route must have been called.
 *
 * Tests are queued steps (ES5, no promises on the Kindle). The state is kept
 * in this sandbox's own storage, so a test that reloads the page (restore,
 * reset, reload) resumes with the next one.
 */
(function () {
  'use strict';
  if (!window.KOS_SELFTEST) return;
  var ui = KOS.ui, U = KOS.util;
  // finding, reading and pressing what is on screen: shared with the remote
  // test lab (ui/js/drive.js), so both drive the shell the same way
  var D = KOS.drive, norm = D.norm, visible = D.visible, labelOf = D.labelOf, up = D.up, layer = D.layer,
    find = D.find, textIn = D.textIn, click = D.click, mouse = D.mouse, key = D.key, fire = D.fire;
  var ST = window.ST = { fixtures: window.KOS_SELFTEST.fixtures, tests: [], marks: {}, toasts: [], lastAction: 0 };
  // The Kindle's WebKit has click() only on form inputs: 69 tests failed on
  // the device with "'undefined' is not a function" (2026-12-18). The tests
  // may call el.click() on anything, here and in Store app frames
  // (ST.giveClick(win)); KindleOS itself never does (the lint checks that).
  ST.giveClick = function (w) {
    try {
      var P = w && w.HTMLElement && w.HTMLElement.prototype;
      if (!P || typeof P.click === 'function') return;
      P.click = function () {
        var e = this.ownerDocument.createEvent('MouseEvents');
        e.initMouseEvent('click', true, true, this.ownerDocument.defaultView, 1, 0, 0, 0, 0, false, false, false, false, 0, null);
        this.dispatchEvent(e);
      };
    } catch (x) { /* another origin's frame */ }
  };
  ST.giveClick(window);
  var SAVE = 'kos.selftest.state';

  // ------------------------------------------------------------ helpers

  // labels with numbers and times in them ("Updates (3)", "12:05") are one control
  function shape(s) {
    return norm(s).replace(/\d+([.,:]\d+)*/g, '#').slice(0, 60);
  }
  ST.labelOf = labelOf;
  ST.up = up;
  ST.norm = norm;
  // The box of a picture (an <svg>). The Kindle's old browser answers
  // getBoundingClientRect with what is drawn in it, not with its box: a cloud's
  // middle isn't its square's (seen on the Kindle, 25 Dec 2026). There a plain
  // element of the same class takes its place for a moment.
  var svgLies = null;
  // (that browser also stands everything on whole pixels: ST.near(1) is 1.6 there)
  ST.near = function (px) { return liesOf() ? px + 0.6 : px; };
  ST.icBox = function (svg) {
    if (!liesOf()) return svg.getBoundingClientRect();
    var doc = svg.ownerDocument, cs = doc.defaultView.getComputedStyle(svg), up = svg.parentNode, e = doc.createElement('svg'), r; // (a plain element of that name: the page's rules for svg, a margin auto too, hold for it)
    e.setAttribute('class', svg.getAttribute('class') || '');
    e.style.cssText = (svg.getAttribute('style') || '') + ';width:' + cs.width + ';height:' + cs.height + ';display:' + (cs.display === 'inline' ? 'inline-block' : cs.display) + ';vertical-align:' + cs.verticalAlign;
    up.replaceChild(e, svg);
    r = e.getBoundingClientRect();
    up.replaceChild(svg, e);
    return r;
  };
  function liesOf() {
    if (svgLies === null) {
      var d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden';
      d.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" style="width:24px;height:24px"><path d="M6 6h4v4z"/></svg>';
      document.body.appendChild(d);
      svgLies = Math.abs(d.firstChild.getBoundingClientRect().width - 24) > 1;
      document.body.removeChild(d);
    }
    return svgLies;
  }
  // Where the ink of a sign lies, drawn with its left end at 0 on the line 0:
  // {top, low, left, right, wide} in parts of the letter's size. (Its canvas
  // gives back 1.8 pixels for each one on the Kindle.
  // Measured once for each font and sign: it takes the Kindle a second.)
  var inks = {};
  ST.signInk = function (cs, sign) {
    var id = [cs.fontStyle, cs.fontWeight, cs.fontFamily, sign].join('|');
    return inks[id] = inks[id] || inkNow(cs, sign);
  };
  // Where the ink of an element's own words begins and ends from side to
  // side on the screen. (Words stand in the middle by their ink: a P has more
  // room at its left than a y at its right.) Drawn once more at the screen's
  // own size, where its letters are fitted to whole pixels as on the page:
  // letter by letter at a large size it was up to a pixel elsewhere.
  // What the Kindle's own pictures taught (28 Dec 2026: this said "in the middle" there while
  // "Wash" stood 59 left and 57 right in its tile): the Kindle's canvas keeps 1.8 pixels for
  // each of the screen's, so its scale is taken out first and the letters are the screen's own;
  // and a page laid out in whole pixels says a word in the middle of its block begins at the
  // pixel under its true place and paints it at the next, where an odd number is to spare.
  ST.inkSides = function (el) {
    var cs = window.getComputedStyle(el), s = norm(el.textContent), Z = ui.canvasRatio(), size = parseFloat(cs.fontSize) * Z;
    var c = document.createElement('canvas'), W = Math.ceil(size * (s.length + 2)), H = Math.ceil(size * 2.4), x0 = Math.round(size), g, id, d, x, y, l = -1, r = -1, rg, q, own, at, room, half;
    if (!s) return null;
    c.width = c.height = 10; g = c.getContext('2d');
    own = Math.sqrt(g.getImageData(0, 0, 10, 10).data.length / 400) || 1;
    c.width = Math.ceil(W / own); c.height = Math.ceil(H / own); g = c.getContext('2d');
    if (own !== 1) g.scale(1 / own, 1 / own);
    g.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + size + 'px ' + cs.fontFamily;
    g.fillText(s, x0, Math.round(size * 1.6));
    id = ui.imageData(g, 0, 0, c.width, c.height, true); d = id.data;
    for (x = 0; x < id.width; x++) for (y = 0; y < id.height; y++) if (d[(y * id.width + x) * 4 + 3] > 127) { if (l < 0) l = x; r = x; break; }
    c.width = c.height = 0;
    if (l < 0) return null;
    rg = document.createRange(); rg.selectNodeContents(el); q = rg.getBoundingClientRect(); at = q.left;
    half = document.createElement('div'); half.style.cssText = 'position:absolute;left:0;top:0;width:10.5px;height:1px;visibility:hidden';
    document.body.appendChild(half);
    if (half.getBoundingClientRect().width !== 10.5 && cs.textAlign === 'center' && cs.display !== 'inline') {
      room = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - q.width;
      if (room > 0 && Math.round(room) % 2) at += 1;
    }
    document.body.removeChild(half);
    return { left: at + (l - x0) / Z, right: at + (r + 1 - x0) / Z };
  };
  function inkNow(cs, sign) {
    // (400 real pixels high: at 200 the desk clock's figures were read 2 px out)
    var S = ui.canvasRatio() > 1.2 ? 230 : 400, c = document.createElement('canvas'), g, d, W, x, y, a = null, b = 0, l = 1e9, r = -1, R;
    c.width = c.height = 2 * S; g = c.getContext('2d');
    g.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + S + 'px ' + cs.fontFamily;
    g.fillText(sign, S / 2, 1.4 * S);
    d = g.getImageData(0, 0, 2 * S, 2 * S).data; W = Math.round(Math.sqrt(d.length / 4)); R = W / (2 * S);
    for (y = 0; y < W; y++) for (x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 100) { if (a === null) a = y; b = y + 1; if (x < l) l = x; if (x > r) r = x; }
    return a === null ? null : { top: (a / R - 1.4 * S) / S, low: (b / R - 1.4 * S) / S, left: (l / R - S / 2) / S, right: ((r + 1) / R - S / 2) / S, wide: g.measureText(sign).width / S };
  }
  // “Thursday, 24 December” as the texts of the tests have it (no no-break space)
  // the greeting with the owner's name; at a larger text what fits beside the
  // date: without the name, or none
  ST.greets = function (text, owner) {
    var g = KOS.time.greeting();
    return text === g + ', ' + owner || KOS.settings.get('textScale') > 1 && (text === g || text === '');
  };
  ST.dateLong = function (d) { return norm(KOS.time.dateLong(d)); };
  // How many pixels this frame is shorter than a Kindle's screen of its width: 0 in the simulator,
  // whose window is tall enough for the Self-test's strip and whose frame is a screen exactly
  // (apps/selftest.js); 110 and more on a Kindle that tests itself. There the letters are smaller
  // by the height that is missing, but what goes by the page's WIDTH (a square picture, the pet's
  // room) is not: such a page is taller for its frame than it is for the screen. A check of "all on
  // one screen" allows for these pixels, and so decides nothing on the Kindle: it is proved in the
  // simulator, at the Kindle's own size. (Its larder and its room at the biggest text "scrolled"
  // on the Kindle by 37 and 5 px: its runs of 27 and 28 Dec 2026.)
  ST.lack = function () { return Math.max(0, Math.round(window.innerWidth * 1448 / 1072) - window.innerHeight); };
  // The run's frame is shorter than the Kindle's screen, so its 140% is smaller
  // than the real one: what only shows at the real size is looked at in that
  // size (shell.js sizeRoot, with the height a 1072 x 1448 screen this wide
  // has). Not through the setting: that ends at 140% (kos.js LIMITS). The next
  // setting that changes puts the frame's own size back.
  ST.fullText = function () {
    var w = window.innerWidth;
    document.documentElement.style.fontSize = Math.round(14 * Math.min(w / 28, w * 1448 / 1072 / 38)) / 10 + 'px';
    KOS.shell.refreshFavs();
  };

  // ------------------------------------------------------------ coverage

  // Every element that gets a tap or a hold handler is a control. Once it has
  // been seen on screen its key (app › label) must be used by a test.
  var controls = [];
  var state = load() || { run: window.KOS_SELFTEST.run, idx: 0, results: [], seen: {}, fired: {}, started: Date.now(), marks: {} };
  ST.state = state;
  ST.marks = state.marks;

  function appNow() {
    return (KOS.shell && KOS.shell.current) || 'home';
  }
  function keyOf(c) {
    var el = c.el, scope = appNow();
    if (el.className === 'scrim') return 'any › tap outside a dialog';
    if (up(el, 'silk') || (document.getElementById('silk') && document.getElementById('silk').contains(el))) scope = 'bar';
    // the on-screen keyboard is the same whichever app it types into
    if (document.getElementById('kbd') && document.getElementById('kbd').contains(el)) scope = 'keyboard';
    // so is a book's page, opened from the Library or from Files; and it is one
    // control, whatever its text says
    var book = up(el, 'rd');
    if (book) scope = 'reader';
    // quick settings are the same sheet whichever app it was opened over
    var sheet = up(el, 'sheet');
    if (sheet && sheet.querySelector('.qs-grid')) scope = 'quick';
    var l = book && /(^| )rd-view( |$)/.test(el.className) ? 'the page' : shape(labelOf(el));
    // Store apps' Home tiles (or rows) come and go with installs: one is enough
    if (scope === 'home') {
      var apps = KOS.apps.list();
      for (var ai = 0; ai < apps.length; ai++) if (apps[ai].store && apps[ai].name === norm(labelOf(el))) l = 'a Store app tile';
    }
    // A row made from saved data (a task's text, a habit's name) is one
    // control per list: tapping one of them proves the kind.
    // (the same row is named this way in every suite, whatever its text)
    var item = scope !== '__find' ? dataItem(el, c.kind) : null;
    if (item) l = item;
    // the app says so itself: rows made by one loop, all doing the same
    if (el.getAttribute('data-kind')) l = el.getAttribute('data-kind');
    if (!l) l = '(no label: ' + (String(el.className || el.tagName.toLowerCase()).replace(/\b(on|off|sel|selected|active|disabled)\b/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '')) + ')';
    // Find: one result of each kind is enough
    if (scope === '__find' && up(el, 'row')) {
      var list = up(el, 'list'), sec = list && list.previousSibling;
      if (sec && /section-title/.test(sec.className)) l = 'a result in ' + norm(sec.textContent);
    }
    return scope + ' › ' + (c.kind === 'hold' ? 'hold ' : '') + l;
  }
  // Is this row (or the tick or switch in it) made from saved data? Its
  // title then appears as a value in an app's stored data (the shell keeps a
  // copy of each in localStorage as kos.kv.<app>.<key>).
  var NAME_FIELDS = ['title', 'text', 'name', 'expr', 'front'];
  function dataItem(el, kind) {
    var row = up(el, 'row') || up(el, 'hb-row');
    if (!row) return null;
    var t = row.querySelector('.r-title, .hb-name');
    if (!t) return null;
    // the whole title, and its first piece of text (a habit's name before its streak)
    var names = [norm(t.textContent)];
    for (var f = t.firstChild; f; f = f.firstChild) if (f.nodeType === 3) { names.push(norm(f.nodeValue)); break; }
    var found = false;
    try {
      for (var j = 0; j < names.length && !found; j++) {
        if (!names[j] || names[j].length < 2) continue;
        // only as an item's own name (title, text, name, expr), so a value
        // that is a setting elsewhere (a model id kept in a chat) never counts
        var needle = JSON.stringify(names[j]);
        for (var i = 0; i < localStorage.length && !found; i++) {
          var k = localStorage.key(i), v = k.indexOf('kos.kv.') === 0 ? String(localStorage.getItem(k)) : '';
          for (var fi = 0; fi < NAME_FIELDS.length && !found; fi++) if (v.indexOf('"' + NAME_FIELDS[fi] + '":' + needle) >= 0) found = true;
        }
      }
    } catch (e) {}
    if (!found) return null;
    var list = up(row, 'list'), sec = list && list.previousSibling;
    var where = sec && sec.nodeType === 1 && /section-title/.test(sec.className) ? norm(sec.textContent) : 'the list';
    // a heading that is a date (a day in the Calendar) is one kind of list
    if (/(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Today|Tomorrow|Yesterday|January|February|March|April|May|June|July|August|September|October|November|December)/i.test(where)) where = 'a day';
    var what = el === row ? 'an item' : /(^| )switch( |$)/.test(el.className) ? 'an item’s switch' : /(^| )check( |$)/.test(el.className) || el.getAttribute('role') === 'checkbox' ? 'an item’s tick' : 'a button on an item (' + shape(labelOf(el)) + ')';
    return what + ' in ' + where;
  }

  // data-made controls (a note's row, a day in the calendar) count as one
  var alike = [];
  ST.alike = function (app, re, name) { alike.push({ app: app, re: re, name: name }); };
  function canon(key) {
    for (var i = 0; i < alike.length; i++) {
      var a = alike[i], pre = a.app + ' › ';
      if (key.indexOf(pre) === 0 && a.re.test(key.slice(pre.length))) return pre + a.name;
    }
    return key;
  }
  function track(el, kind) {
    var c = { el: el, kind: kind, key: null };
    controls.push(c);
    return c;
  }
  function sweep() {
    for (var i = controls.length - 1; i >= 0; i--) {
      var c = controls[i];
      if (!document.body.contains(c.el)) {
        if (c.key) controls.splice(i, 1); // seen once and gone: nothing more to learn
        continue;
      }
      if (!c.key && visible(c.el)) {
        c.key = canon(keyOf(c));
        state.seen[c.key] = state.seen[c.key] || ST.current || '?';
      }
    }
  }
  ST.sweep = sweep;
  function fired(c) {
    if (!c.key) c.key = canon(keyOf(c));
    state.seen[c.key] = state.seen[c.key] || ST.current || '?';
    state.fired[c.key] = true;
  }
  var origTap = ui.tap;
  ui.tap = function (el, fn, type) {
    if ((type || 'click') !== 'click') return origTap(el, fn, type);
    var c = track(el, 'tap');
    return origTap(el, function (e) { fired(c); return fn.call(el, e); }, type);
  };
  var origHold = ui.hold;
  ui.hold = function (el, fn, when) {
    if (when) return origHold(el, fn, when); // the whole document's (text fields): not a control of a page
    var c = track(el, 'hold');
    return origHold(el, function () { fired(c); return fn.apply(el, arguments); });
  };
  var origToast = ui.toast;
  ui.toast = function (msg, ms) {
    ST.toasts.push({ text: String(msg).replace(/\u2011/g, '-'), at: Date.now() });
    return origToast.apply(ui, arguments);
  };
  setInterval(sweep, 300);

  // A control may be shown but never used, on purpose: say why (shown in the
  // report as not run).
  var exempt = [];
  ST.exempt = function (app, re, why) { exempt.push({ app: app, re: re, why: why }); };
  ST.coverage = function () {
    sweep();
    var missing = [], skipped = [];
    for (var k in state.seen) {
      if (!state.seen.hasOwnProperty(k) || state.fired[k]) continue;
      var why = null;
      for (var i = 0; i < exempt.length; i++) {
        var x = exempt[i], pre = x.app + ' › ';
        if (k.indexOf(pre) === 0 && x.re.test(k.slice(pre.length))) why = x.why;
      }
      if (why) skipped.push(k + ' (' + why + ')');
      else missing.push(k + '  [seen in: ' + state.seen[k] + ']');
    }
    missing.sort();
    return { missing: missing, skipped: skipped, seen: Object.keys(state.seen).length, used: Object.keys(state.fired).length };
  };
  ST.mark = function (what) { state.marks[what] = true; };

  // ------------------------------------------------------------ state

  function load() {
    // (only this run's own: kernel/selftest.go, injectRunner)
    try { var s = JSON.parse(localStorage.getItem(SAVE)); return s && s.run === window.KOS_SELFTEST.run ? s : null; } catch (e) { return null; }
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  ST.born = today();
  ST.nights = function () { return state.nights || 0; };
  var over = false; // the run has ended: nothing is kept any more
  function save() {
    if (over) return;
    try { localStorage.setItem(SAVE, JSON.stringify(state)); } catch (e) {}
  }
  ST.save = save;
  // taps just before a reload (restore, reset) are kept
  window.addEventListener('beforeunload', save, false);

  // ------------------------------------------------------------ talking to the Self-test app

  var waiting = {}, seq = 0;
  function tell(msg) {
    msg.st = 1;
    try { window.parent.postMessage(JSON.stringify(msg), '*'); } catch (e) {}
  }
  ST.tell = tell;
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
    if (!d || !d.st) return;
    if (d.type === 'reply' && waiting[d.rid]) {
      var fn = waiting[d.rid];
      delete waiting[d.rid];
      fn(d.res);
    }
    // while a screen is held for its picture (ST.show), the Self-test app may have this page
    // measured: the lab's own collector of what stands where, which is not part of the OS
    if (d.type === 'measure' && ST.showing) {
      var got;
      try { got = String(new Function(d.js)()); } catch (x) { got = 'error: ' + (x && x.message); }
      tell({ type: 'measured', res: got });
    }
  }, false);
  // ST.show(name, done): this screen stays as it is until the Self-test app says go (the lab
  // has taken its picture), or for two minutes. Only for the suite "On show", in a run the lab said it is watching (ST.tour).
  ST.show = function (name, done) {
    ST.showing = true;
    ST.ask('show', { name: name }, function () { ST.showing = false; done(); });
  };
  // ask the Self-test app (outside the sandbox) to call the real kernel
  ST.ask = function (what, args, cb) {
    var rid = 'r' + (++seq);
    waiting[rid] = cb;
    tell({ type: 'ask', what: what, args: args || {}, rid: rid });
  };

  // ------------------------------------------------------------ finding things on screen

  // the top layer, finding a control by its label, the visible text, and
  // events: KOS.drive (ui/js/drive.js), shared with the remote test lab
  ST.layer = layer;
  ST.find = find;
  ST.textIn = textIn;
  // ST.keep(img): hold an Image until it loads or fails. The Kindle's WebKit
  // dropped one only a local variable held, before it loaded, and then
  // neither onload nor onerror came (the Icons test waited 600 s, 2026-12-18)
  var kept = [];
  ST.keep = function (img) {
    kept.push(img);
    var ol = img.onload, oe = img.onerror;
    function drop() { for (var i = 0; i < kept.length; i++) if (kept[i] === img) { kept.splice(i, 1); break; } }
    img.onload = function () { drop(); if (ol) return ol.apply(this, arguments); };
    img.onerror = function () { drop(); if (oe) return oe.apply(this, arguments); };
    return img;
  };
  ST.mouse = mouse;
  ST.key = key;

  // ------------------------------------------------------------ a test

  ST.test = function (suite, name, fn, opts) {
    ST.tests.push({ suite: suite, name: name, fn: fn, opts: opts || {} });
  };

  function Ctx(test) {
    this.test = test;
    this.q = [];
    this.notes = [];
  }
  var C = Ctx.prototype;
  // a raw step: fn(done), done(error message or nothing)
  C.step = function (label, fn) { this.q.push({ label: label, fn: fn }); return this; };
  C['do'] = function (label, fn) {
    if (typeof label === 'function') { fn = label; label = 'step'; }
    return this.step(label, function (done) { var r = fn(); done(r === false ? 'failed: ' + label : null); });
  };
  C.wait = function (ms) { return this.step('wait ' + ms, function (done) { setTimeout(function () { done(); }, ms); }); };
  // What a check answered. true is yes. A string is no, and says what is wrong. Nothing (false,
  // 0, null, '') is no. Anything else, a number, a list, an element, an object, is no as well, and
  // is shown: a check written "n === 60 || n" answers 30 while there are thirty, and until
  // 28 Dec 2026 every answer that was no string was taken for a yes, so such a check passed
  // whatever the page showed, and an until with it never waited (the diary's test tapped a
  // button again before the first tap's answer had come). The same holds for kv, api and kernel
  // checks, which always wanted true.
  function answer(v) {
    var s;
    if (v === true) return { yes: true, why: '' };
    if (typeof v === 'string') return { yes: false, why: v };
    if (!v) return { yes: false, why: '' };
    if (typeof v === 'number') return { yes: false, why: String(v), odd: 'number' };
    if (v.nodeType) return { yes: false, why: 'an element <' + String(v.nodeName).toLowerCase() + '>, where true or a reason was wanted', odd: 'element' };
    try { s = JSON.stringify(v); } catch (e) { s = ''; }
    return { yes: false, why: (s || String(v)).slice(0, 220), odd: 'object' };
  }
  // until(cond, what, ms): cond() returns true when it's done. A string is not
  // done: it says what is wrong, and is the failure's detail if it never gets
  // done. So does any other answer that isn't true (see answer()).
  C.until = function (cond, what, ms) {
    return this.step(what, function (done) {
      var end = Date.now() + (ms || 8000), last = null;
      (function poll() {
        var a;
        try { a = answer(cond()); } catch (e) { a = { yes: false, why: e.message }; }
        if (a.why) last = a.why;
        if (a.yes) return done();
        if (Date.now() > end) return done(what + (last ? ' (' + last + ')' : ''));
        setTimeout(poll, 120);
      })();
    });
  };
  C.ok = function (cond, what) {
    return this.step(what, function (done) {
      var a;
      try { a = answer(cond()); } catch (e) { return done(what + ': ' + e.message); }
      done(a.yes ? null : a.why ? what + ': ' + a.why : what);
    });
  };
  C.note = function (text) { var self = this; return this.step('note', function (done) { self.notes.push(typeof text === 'function' ? text() : text); done(); }); };
  C.launch = function (id, params, stack) {
    return this.step('open ' + id, function (done) {
      KOS.shell.launch(id, params || null, { stack: !!stack, sure: true }); // ("Leave without saving?" is for hands: 96-odd-hands.js)
      done(KOS.shell.current === id ? null : 'couldn’t open ' + id + ' (now: ' + KOS.shell.current + ')');
    }).wait(250);
  };
  C.home = function () { return this.step('home', function (done) { KOS.shell.home(true); done(); }).wait(150); };
  C.back = function () { return this.step('back', function (done) { KOS.shell.back(); done(); }).wait(200); };
  // At a larger text the buttons of a title bar that find no room go into the
  // menu behind ⋯ (a page's own ⋯ menu is then its "More…"). A hand looks for
  // them there; so does a test, once each way. True: something was opened.
  function spilled(tried, target) {
    if (!(KOS.settings.get('textScale') > 1) || target === 'More' || target && target['in']) return false;
    var sheet = document.querySelector('#overlay .sheet'), l, i, b;
    if (sheet) {
      l = sheet.querySelectorAll('.menu-item');
      for (i = 0; i < l.length; i++) if (!tried.more && norm(l[i].textContent) === 'More\u2026') { tried.more = true; click(l[i]); return true; }
      return false;
    }
    b = !tried.bar && !document.querySelector('#overlay .dialog') && layer().querySelector('.bar [aria-label="More"]');
    if (!b || !b.offsetHeight) return false;
    tried.bar = true;
    click(b);
    return true;
  }
  // tap(target): waits for it, then taps it
  // press an element from inside a step (a tap decided while the test runs)
  ST.press = function (el) { ST.lastAction = Date.now(); click(el); };
  C.tap = function (target, what) {
    var label = what || 'tap ' + (target instanceof RegExp ? target : (target && target.text) || target);
    return this.step(label, function (done) {
      var end = Date.now() + 6000, tried = {}, look = Date.now() + 1500;
      (function poll() {
        var el = find(target);
        if (!el && Date.now() > look && spilled(tried, target)) look = Date.now() + 600;
        if (el) {
          if (el.disabled) return done(label + ': it is disabled');
          ST.lastAction = Date.now();
          click(el);
          return setTimeout(function () { done(); }, 180);
        }
        if (Date.now() > end) return done(label + ': not on screen (screen: ' + textIn().slice(0, 140) + ')');
        setTimeout(poll, 120);
      })();
    });
  };
  // tapIf: tap when it's there (for screens that may or may not show it)
  C.tapIf = function (target) {
    return this.step('tap if there ' + target, function (done) {
      var el = find(target);
      if (el && !el.disabled) { ST.lastAction = Date.now(); click(el); }
      setTimeout(function () { done(); }, 150);
    });
  };
  C.hold = function (target) {
    return this.step('hold ' + target, function (done) {
      var el = find(target);
      if (!el) return done('hold ' + target + ': not on screen');
      ST.lastAction = Date.now();
      mouse(el, 'mousedown');
      setTimeout(function () { mouse(el, 'mouseup'); click(el); setTimeout(function () { done(); }, 200); }, 700);
    });
  };
  // slide(name, level, {tap, touch, from, dy}): the finger on a slider (named by
  // its aria-label) goes to where that level is: along the bar, or by a tap
  // there; dy: it wanders up or down as well (a scroll, when it's mostly that)
  C.slide = function (name, level, opts) {
    opts = opts || {};
    return this.step((opts.tap ? 'tap ' : 'slide ') + name + ' to ' + (typeof level === 'function' ? 'a level' : level), function (done) {
      var all = ST.layer().querySelectorAll('.slider'), el = null, v = typeof level === 'function' ? level() : level;
      for (var i = 0; i < all.length; i++) if (all[i].getAttribute('aria-label') === name) el = all[i];
      if (!el || !el.offsetWidth) return done('no slider “' + name + '”');
      el.scrollIntoView(false);
      var r = el.getBoundingClientRect(), max = +el.getAttribute('aria-valuemax'), e = r.height / 5, y = r.top + r.height / 2;
      function at(l) { return r.left + e + l / max * (r.width - 2 * e); }
      var x0 = opts.tap ? at(v) : at(opts.from === undefined ? +el.getAttribute('aria-valuenow') : opts.from), x1 = at(v), y1 = y + (opts.dy || 0);
      function touch(type, x, yy, none) {
        var ev = document.createEvent('Event');
        ev.initEvent(type, true, true);
        ev.touches = none ? [] : [{ clientX: x, clientY: yy }];
        ev.changedTouches = [{ clientX: x, clientY: yy }];
        el.dispatchEvent(ev);
      }
      ST.lastAction = Date.now();
      var steps = opts.tap ? [] : [0.25, 0.5, 0.75, 1];
      if (opts.touch) {
        touch('touchstart', x0, y);
        U.each(steps, function (f) { touch('touchmove', x0 + (x1 - x0) * f, y + (y1 - y) * f); });
        touch('touchend', x1, y1, true);
      } else {
        mouse(el, 'mousedown', x0, y);
        U.each(steps, function (f) { mouse(document, 'mousemove', x0 + (x1 - x0) * f, y + (y1 - y) * f); });
        mouse(document, 'mouseup', x1, y1);
      }
      setTimeout(function () { done(); }, 60);
    });
  };
  // type(target, text, {enter, append}): into an input or textarea
  C.type = function (target, text, opts) {
    opts = opts || {};
    return this.step('type into ' + target, function (done) {
      var el = typeof target === 'string' && target.charAt(0) !== '$' ? null : find(target);
      if (!el && typeof target === 'string') {
        var ins = layer().querySelectorAll('input, textarea');
        for (var i = 0; i < ins.length; i++) {
          if (visible(ins[i]) && (ins[i].getAttribute('placeholder') === target || ins[i].getAttribute('aria-label') === target)) { el = ins[i]; break; }
        }
      }
      if (!el) return done('no field “' + target + '” (screen: ' + textIn().slice(0, 120) + ')');
      if (typeof text === 'function') text = text(); // read when the step runs
      ST.typed(el);
      ST.lastAction = Date.now();
      el.focus();
      el.value = opts.append ? el.value + text : text;
      if (el.setSelectionRange) try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
      fire(el, 'input');
      key(el, 'keyup', 65);
      fire(el, 'change');
      if (opts.enter) { key(el, 'keydown', 13); key(el, 'keyup', 13); }
      if (opts.blur) { el.blur(); fire(el, 'blur'); }
      // then the person puts the keyboard away (opts.keep: it stays, with
      // the field focused, for a test of the keyboard itself)
      if (!opts.keep && KOS.keyboard && KOS.keyboard.shown()) KOS.keyboard.hide();
      setTimeout(function () { done(); }, opts.wait || 450);
    });
  };
  // a date or time field (ui.pickField) by its label, and what it holds
  ST.pickField = function (label) {
    var l = layer().querySelectorAll('.input.pick');
    for (var i = 0; i < l.length; i++) if (visible(l[i]) && (l[i].getAttribute('aria-label') || '').indexOf(label + ':') === 0) return l[i];
    return null;
  };
  // the month or the clock that is open: taps to a day ('' takes the button
  // that clears it), as a finger does
  function taps(done, list) {
    (function next() {
      var f = list.shift();
      if (!f) return setTimeout(function () { done(); }, 300);
      var el = f();
      if (typeof el === 'string') return done(el);
      if (el) { ST.lastAction = Date.now(); click(el); }
      setTimeout(next, 90);
    })();
  }
  function cellBy(label) {
    var l = layer().querySelectorAll('.pk td');
    for (var i = 0; i < l.length; i++) if (l[i].getAttribute('aria-label') === label && !KOS.util.hasClass(l[i], 'other')) return l[i];
    return 'no “' + label + '” to tap (screen: ' + textIn().slice(0, 100) + ')';
  }
  function clearBtn() { return layer().querySelector('.pk-foot .btn'); }
  // chooseDate('2027-06-01'): in the month that is open
  C.chooseDate = function (ymd) {
    return this.step('the day ' + (typeof ymd === 'function' ? '' : ymd), function (done) {
      var v = typeof ymd === 'function' ? ymd() : ymd;
      if (!layer().querySelector('.pk-sheet .pk')) return done('no month is open');
      if (!v) return taps(done, [clearBtn]);
      var d = KOS.util.parseYmd(v), list = [function () { return layer().querySelector('.pk-said'); }];
      var shown = +/\d{4}/.exec(layer().querySelector('.pk-said').textContent)[0], n = d.getFullYear() - shown;
      for (var i = 0; i < Math.abs(n); i++) list.push(function () { return find(n > 0 ? 'Later' : 'Earlier'); });
      list.push(function () { return cellBy(KOS.time.MONTHS[d.getMonth()] + ' ' + d.getFullYear()); });
      list.push(function () { return cellBy(KOS.time.dateLong(d)); });
      taps(done, list);
    });
  };
  C.chooseTime = function (hm) {
    return this.step('the time ' + (typeof hm === 'function' ? '' : hm), function (done) {
      var v = typeof hm === 'function' ? hm() : hm;
      if (!layer().querySelector('.pk-sheet .pk')) return done('no clock is open');
      if (!v) return taps(done, [clearBtn]);
      var h = v.slice(0, 2), m = +v.slice(3), five = m - m % 5, list = [];
      if (m % 5 === 0) list = [function () { return cellBy(KOS.time.hm(h + ':00')); }, function () { return cellBy(five + ' minutes'); }];
      else {
        // the minutes first, then a minute at a time, and Set
        list = [function () { return cellBy(five + ' minutes'); }];
        for (var i = 0; i < m % 5; i++) list.push(function () { return find('A minute later'); });
        list.push(function () { return cellBy(KOS.time.hm(h + ':00')); });
        list.push(function () { return find('Set'); });
      }
      taps(done, list);
    });
  };
  // setDate('Date', '2027-06-01'), setTime('Starts', '09:30'): the field, then the taps
  function opens(label) {
    return function (done) {
      var f = ST.pickField(label);
      if (!f) return done('no field “' + label + '” (screen: ' + textIn().slice(0, 120) + ')');
      ST.lastAction = Date.now();
      click(f);
      setTimeout(function () { done(); }, 200);
    };
  }
  C.setDate = function (label, ymd) { return this.step('open ' + label, opens(label)).chooseDate(ymd); };
  C.setTime = function (label, hm) { return this.step('open ' + label, opens(label)).chooseTime(hm); };
  // the text a person would see, on the top layer
  C.see = function (text, ms) {
    var tried = {}, look = 0;
    return this.until(function () {
      var t = textIn();
      if (text instanceof RegExp ? text.test(t) : t.indexOf(text) >= 0) return true;
      look = look || Date.now() + 1500;
      if (Date.now() > look && document.querySelector('#overlay .sheet')) spilled(tried, text); // (the page's own menu behind "More…")
      return false;
    }, 'see “' + text + '”', ms);
  };
  C.notSee = function (text) {
    return this.ok(function () {
      var t = textIn();
      return text instanceof RegExp ? !text.test(t) : t.indexOf(text) < 0;
    }, 'not see “' + text + '”');
  };
  // a toast that came after the last thing this test did (tap, type, hold)
  C.toast = function (text, ms) {
    var since = 0;
    this.step('mark the time', function (done) { since = ST.lastAction - 300; done(); });
    return this.until(function () {
      var others = [];
      for (var i = ST.toasts.length - 1; i >= 0; i--) {
        var t = ST.toasts[i];
        if (t.at < since) break;
        if (text instanceof RegExp ? text.test(t.text) : t.text.indexOf(text) >= 0 || t.text.replace(/\u00a0/g, ' ').indexOf(text) >= 0) return true;
        others.push('\u201c' + t.text + '\u201d');
      }
      // (what was said instead, or that nothing was: one fell on 30 Dec 2026, and nobody could tell which)
      return others.length ? 'said instead: ' + others.join(', ') : 'nothing was said (screen: ' + textIn().slice(0, 140) + ')';
    }, 'toast “' + text + '”', ms || 6000);
  };
  C.noOverlay = function () { return this.until(function () { return !ui.hasOverlay(); }, 'the dialog closed', 4000); };
  // api(method, path, body, check(data, status) → true or a message)
  C.api = function (method, path, body, check, opts) {
    return this.step(method + ' ' + path, function (done) {
      KOS.api(method, path, typeof body === 'function' ? body() : body, function (err, data, status) {
        if (!check) return done(err ? method + ' ' + path + ': ' + err.message : null);
        var r;
        try { r = check(data, status, err); } catch (e) { r = e.message; }
        done(r === true || r === undefined ? null : method + ' ' + path + ': ' + (r || 'unexpected answer ' + status + ' ' + JSON.stringify(data).slice(0, 200)));
      }, opts);
    });
  };
  // kv(app, key, check(value)): what the kernel stored (retried while saves land)
  C.kv = function (app, k, check, ms) {
    var what = 'kv ' + app + '/' + k;
    return this.step(what, function (done) {
      var end = Date.now() + (ms || 7000), last = '';
      (function poll() {
        KOS.get('/api/kv/' + app + '/' + k, function (err, v) {
          var r;
          try { r = check(err ? undefined : v); } catch (e) { r = e.message; }
          if (r === true) return done();
          last = typeof r === 'string' ? r : JSON.stringify(v === undefined ? null : v).slice(0, 220);
          if (Date.now() > end) return done(what + ': ' + last);
          setTimeout(poll, 250);
        });
      })();
    });
  };
  C.setting = function (path, check, ms) {
    var what = 'setting ' + path;
    return this.step(what, function (done) {
      var end = Date.now() + (ms || 5000);
      (function poll() {
        KOS.get('/api/settings', function (err, all) {
          var v = all, parts = path.split('.');
          for (var i = 0; i < parts.length && v !== undefined && v !== null; i++) v = v[parts[i]];
          var r;
          try { r = check(v); } catch (e) { r = e.message; }
          if (r === true) return done();
          if (Date.now() > end) return done(what + ' is ' + JSON.stringify(v));
          setTimeout(poll, 250);
        });
      })();
    });
  };
  // kernel(id, check(result)): a kernel check, run by the Self-test app
  // args' values may be functions, read when the step runs (an address a
  // step before it learned)
  C.kernel = function (id, args, check) {
    return this.step('kernel check ' + id, function (done) {
      var a = {};
      for (var k in args || {}) if (args.hasOwnProperty(k)) a[k] = typeof args[k] === 'function' ? args[k]() : args[k];
      ST.ask('kernel', { id: id, args: a }, function (res) {
        if (!res) return done('no answer from the Self-test app');
        if (check) {
          var r;
          try { r = check(res); } catch (e) { r = e.message; }
          return done(r === true ? null : id + ': ' + (r || res.detail));
        }
        done(res.state === 'pass' ? null : id + ': ' + res.state + ': ' + res.detail);
      });
    });
  };
  C.mark = function (what) { return this['do']('mark ' + what, function () { ST.mark(what); }); };
  C.skip = function (why) { this.skipped = why; return this; };

  // ------------------------------------------------------------ fields typed into count as used

  var fields = [];
  ST.typed = function (el) { el.setAttribute('data-st-typed', '1'); };
  function sweepFields() {
    var ins = document.querySelectorAll('input, textarea');
    for (var i = 0; i < ins.length; i++) {
      var el = ins[i];
      if (el.getAttribute('data-st-field') || !visible(el) || el.type === 'hidden') continue;
      el.setAttribute('data-st-field', '1');
      fields.push(el);
    }
    for (var j = fields.length - 1; j >= 0; j--) {
      var f = fields[j];
      var k = canon(appNow() + ' › field ' + shape(f.getAttribute('placeholder') || f.getAttribute('aria-label') || f.type));
      if (!f.getAttribute('data-st-key')) {
        f.setAttribute('data-st-key', k);
        state.seen[k] = state.seen[k] || ST.current || '?';
      }
      if (f.getAttribute('data-st-typed')) state.fired[f.getAttribute('data-st-key')] = true;
      if (!document.body.contains(f)) fields.splice(j, 1);
    }
  }
  setInterval(sweepFields, 400);

  // ------------------------------------------------------------ running

  var running = false;
  // the PINs the tests set for the Kids profile
  ST.KIDS_PINS = ['2468', '135790'];
  // A test that failed with the Kids profile on would leave it on, and every
  // test after it would fail for that: leave it, with the tests' PINs.
  // (cb is told why, where it couldn't)
  function leaveKids(cb) {
    if (!KOS.settings.get('kids.on', false)) return cb();
    var tries = 0;
    (function next() {
      KOS.post('/api/kids/leave', { pin: ST.KIDS_PINS[tries % ST.KIDS_PINS.length] }, function (err, out, status) {
        tries++;
        if (!err) { KOS.settings.apply({ kids: { on: false } }); return cb(); }
        if (status === 429 && tries < 6) return setTimeout(next, ((out && out.wait) || 1) * 1000 + 300);
        if (tries < 4) return next();
        cb('couldn’t leave the Kids profile: ' + err.message);
      });
    })();
  }
  ST.leaveKids = leaveKids;
  var LOOK = { textScale: 1, bigTargets: false, font: 'sans', theme: 'paper', contrast: 2 };
  function cleanup(cb, res) {
    var n = 0;
    while (ui.hasOverlay() && n++ < 8) ui.closeTopOverlay();
    if (KOS.settings.get('scrollMode', 'finger') !== 'finger') KOS.settings.set('scrollMode', 'finger'); // a test that turned pages
    // and one that changed the look: the run goes on in the one it began with
    // (at 140% half the suites had run at 100%, after the first test that put
    // the text "back to 100%", 2026-12-24)
    var look = {}, off = false;
    for (var k in state.look || {}) if (KOS.settings.get(k, LOOK[k]) !== state.look[k]) { look[k] = state.look[k]; off = true; }
    if (off) KOS.settings.set(look);
    var go = function () {
      if (KOS.shell.current !== 'welcome' || KOS.settings.get('setupDone')) KOS.shell.home(true);
      setTimeout(cb, 250);
    };
    // and one that changed the place: the time zone and the home city are
    // those the run began with. (Weather's "Make this my home city" took the
    // clock to Kathmandu, the test put the city back and not the clock, and
    // every test after it ran 5 h 45 ahead: nobody saw it by day, and in the
    // evening, a day ahead of the kernel's fixtures, 14 tests failed: the
    // whole self-test of 26 Dec 2026.)
    var place = state.place, here = placeNow(), moved = place && KOS.settings.get('setupDone') && JSON.stringify(here) !== JSON.stringify(place);
    var then = !moved ? go : function () {
      var was = KOS.time.offsetMs, tries = 0;
      KOS.settings.set({ timezone: place.timezone, location: place.location }, function () {
        if (place.timezone === here.timezone) return go();
        KOS.shell.syncClock();
        // the clock has followed (or the two zones tell the same time now)
        (function wait() { if (KOS.time.offsetMs !== was || ++tries > 8) go(); else setTimeout(wait, 100); })();
      });
    };
    if (res && res.state === 'fail') leaveKids(function () { leftBehind(then); }); else then();
  }
  function placeNow() { return { timezone: KOS.settings.get('timezone', 'system'), location: KOS.settings.get('location', null) }; }
  // What a test that failed halfway may have left in the kernel, and that
  // the next suites trip over: the stand-in computer paired and answering
  // (the Markdown folder's "Sync now" then said something else than "Pair
  // with kosbridge first", 26 Dec 2026).
  function leftBehind(cb) {
    var gone = false, go = function () { if (!gone) { gone = true; cb(); } };
    setTimeout(go, 4000); // (a Self-test app that doesn't answer doesn't stop the run)
    ST.ask('kernel', { id: 'pc-ai', args: { how: 'none' } }, function () {
      KOS.post('/api/claude/unpair', {}, go);
    });
  }

  // Text cut off at the bottom of its box, on any screen a test shows: the
  // tail of a "g" or "y" gone (a widget's "cloudy", the Store's "Reading" and
  // "Productivity", seen on the Kindle, 2026-12-22). Worked out with the
  // Kindle's own font (Amazon Ember: ascent 0.98, descent 0.29, tails 0.2185
  // of the font size), so the simulator finds it too. The last line that
  // shows must have room for its tails, or not show at all.
  // ST.cutBy(el): so many px of its last line are cut off (0: none)
  ST.cutBy = function (el) {
    var cs = window.getComputedStyle(el);
    if (cs.overflowY !== 'hidden' || cs.textTransform === 'uppercase' || cs.visibility === 'hidden') return 0;
    var fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.27, pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    if (!fs || !lh || !el.clientHeight) return 0;
    // the lines as they stand: the Kindle's browser says 41 px and sets them 40 apart, or 30 and sets them
    // 31: six lines of a whole text counted as cut by 1.5 px, and a cut one as whole (31 Dec 2026). Only
    // that pixel: a box higher than its text says nothing about the lines
    var all = Math.round((el.scrollHeight - pt - pb) / lh), as = (el.scrollHeight - pt - pb) / all;
    if (all > 1 && Math.abs(as - lh) < 1.01) lh = as;
    var lines = Math.max(1, Math.min(Math.floor((el.clientHeight - pt) / lh + 0.9), all));
    var over = pt + (lines - 0.5) * lh + 0.5635 * fs - el.clientHeight;
    return over <= 0.03 * fs ? 0 : over;
  };
  var cutSeen = {}, cutNow = [], cutAt = 0;
  var reachSeen = {}, stepNow = '';
  function sweepCut(force) {
    if (!force && Date.now() - cutAt < 700) return;
    cutAt = Date.now();
    // what no finger can get to (00-reach.js). Seen twice, half a second or
    // more apart: a sheet is measured before it is given its way to scroll.
    // (one look and the next, not once in Mono and once in serif, each in the
    // moment before Home had chosen its words: on the Kindle, 25 Dec 2026)
    var far = window.KOS_REACH ? window.KOS_REACH() : [];
    for (var old in reachSeen) if (reachSeen[old] !== 2 && far.indexOf(old) < 0) delete reachSeen[old];
    for (var f = 0; f < far.length; f++) {
      if (reachSeen[far[f]] === 2) continue;
      if (reachSeen[far[f]] && Date.now() - reachSeen[far[f]] > 400) { reachSeen[far[f]] = 2; cutNow.push(far[f] + ' [' + KOS.settings.get('font', 'sans') + ' ' + Math.round(100 * KOS.settings.get('textScale', 1)) + '%, at: ' + stepNow + ']'); } else reachSeen[far[f]] = reachSeen[far[f]] || Date.now();
    }
    var els = document.body.getElementsByTagName('*');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], own = false;
      if (el.nodeType !== 1 || !el.firstChild || el.offsetHeight < 4) continue;
      for (var c = el.firstChild; c && !own; c = c.nextSibling) own = c.nodeType === 3 && /\S/.test(c.nodeValue);
      if (!own) continue;
      var txt = el.textContent;
      if (el.__stCut === txt.length + ':' + el.clientHeight) continue; // looked at already
      el.__stCut = txt.length + ':' + el.clientHeight;
      if (!/[gjpqy]/.test(txt)) continue;
      var over = ST.cutBy(el);
      if (!over) continue;
      var id = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).replace(/\s+/g, '.') : '') + ' in ' + String((el.parentNode && el.parentNode.className) || '?');
      if (cutSeen[id]) continue;
      cutSeen[id] = true;
      cutNow.push('“' + norm(txt).slice(0, 30) + '” is cut off by ' + over.toFixed(1) + ' px at the bottom (' + id + ')');
    }
  }

  // where an error was thrown: the file and line (the Kindle's browser gives
  // them as sourceURL and line), and the first lines of its stack where it has one
  function where(e) {
    var out = '';
    try {
      if (e.sourceURL) out += ' (' + String(e.sourceURL).replace(/^.*\//, '').replace(/\?.*/, '') + ':' + e.line + ')';
      if (e.stack) out += ' [' + String(e.stack).split('\n').slice(0, 5).join(' < ').replace(/https?:\/\/[^\/]+\//g, '').replace(/\s+/g, ' ').slice(0, 400) + ']';
    } catch (x) {}
    return out;
  }

  function runOne(t, cb) {
    var ctx = new Ctx(t);
    ST.current = t.suite + ': ' + t.name;
    var started = Date.now(), own = {}, clock = KOS.time.offsetMs;
    KOS.util.each(['api', 'get', 'post', 'put', 'del'], function (k) { own[k] = KOS[k]; });
    try { t.fn(ctx); } catch (e) {
      return cb({ suite: t.suite, name: t.name, state: 'fail', detail: 'the test itself broke: ' + e.message, ms: 0 });
    }
    if (ctx.skipped) return cb({ suite: t.suite, name: t.name, state: 'skip', detail: ctx.skipped, ms: 0 });
    var i = 0, finished = false;
    // A test that is still getting on is not one that hangs. The Kindle does the same work several
    // times slower than a computer, and 28 tests of its whole run of 28 Dec 2026 (most of them in the
    // Odd suites, which had never run there) were ended at their limit in the middle of their work, and
    // said nothing about what they test. So at its limit a test is asked whether a step of it has
    // ended since the last time: if so it gets the same time once more, four times at the most; if
    // not, it stood still, which is the failure the limit was made for. A test that passed with more
    // than its time says so in its notes.
    var allowed = t.opts.timeout || 120000, more = 0, stoodAt = 1, limit;
    function late() {
      var at = ', at: ' + (ctx.q[i - 1] ? ctx.q[i - 1].label : '?'), secs = Math.round(allowed / 100) / 10;
      if (i > stoodAt && more < 4) { stoodAt = i; more++; limit = setTimeout(late, allowed); return; }
      if (i > stoodAt) return finish('took longer than ' + secs * (more + 1) + ' s and was still getting on' + at);
      finish((more ? 'stood still for ' + secs + ' s, after ' + secs * more + ' s of work' : 'took longer than ' + secs + ' s') + at);
    }
    limit = setTimeout(late, allowed);
    function finish(err) {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      if (!err && more) ctx.notes.unshift('took ' + Math.round((Date.now() - started) / 1000) + ' s, more than its ' + Math.round(allowed / 1000) + ' s, and never stood still');
      // what stood in for the kernel goes: a test that failed halfway left it
      // there, and the ones after it failed too (25 Dec 2026)
      KOS.util.each(['api', 'get', 'post', 'put', 'del'], function (k) { if (KOS[k] !== own[k]) KOS[k] = own[k]; });
      if (err && t.suite !== 'Welcome') KOS.time.set(clock); // (and the time it had set: Receive's “open until” was hours off, on the Kindle)
      try { if (t.opts.after && !t.opts.reloads) t.opts.after(); } catch (e) { err = err || 'after it: ' + e.message; }
      // a throw here would stop the whole run (the time limit is cleared): it
      // fails this test instead
      try { sweep(); sweepFields(); sweepCut(true); } catch (e) { err = err || 'the coverage sweep broke: ' + e.message; }
      if (cutNow.length) { err = (err ? err + '; ' : '') + cutNow.join('; '); cutNow = []; }
      cb({ suite: t.suite, name: t.name, state: err ? 'fail' : 'pass', detail: err || ctx.notes.join('; '), ms: Date.now() - started });
    }
    (function next(err) {
      if (finished) return;
      if (err) return finish(err);
      if (i >= ctx.q.length) return finish(null);
      var s = ctx.q[i++];
      stepNow = s.label;
      // What every screen is asked before a step: something in it that throws
      // fails the test with where it was thrown. (On the Kindle such a throw
      // came out as the next step's own, "wait 250: 'null' is not an object",
      // with no place: three Settings tests, 27 Dec 2026.)
      var part = 'the controls';
      try { sweep(); part = 'the fields'; sweepFields(); part = 'the screen'; sweepCut(); } catch (e0) {
        var check = part === 'the screen' && window.KOS_REACH && window.KOS_REACH.part;
        return finish('looking at ' + part + (check ? ' (' + check + ')' : '') + ' before “' + s.label + '” broke: ' + e0.message + where(e0));
      }
      // A step that neither came back nor threw: the Kindle's browser ends a script after about
      // ten seconds, in the middle and without a word (no catch, no finally). Nothing else can
      // leave "inside" set when a timer runs. Said at once and by its name: it used to come out
      // as "took longer than 120 s", two minutes later (the Storage suite there, 28 Dec 2026).
      var inside = s.label, began = Date.now();
      setTimeout(function () {
        if (inside && !finished) finish('“' + inside + '” was ended by the browser in the middle, after ' + Math.round((Date.now() - began) / 100) / 10 + ' s: a script may run for about ten seconds on the Kindle');
      }, 0);
      try { s.fn(function (e) { setTimeout(function () { next(e); }, 30); }); } catch (e) { finish(s.label + ': ' + e.message + where(e)); }
      inside = null;
      // And a step that came back, but late: the next slower day ends it. Named with its time in
      // the test's notes, not a failure: over six seconds on the Kindle, and over 400 ms on a
      // computer, which does the same work some twenty times faster. (Three tests were ended in
      // the night's run of 28 Dec 2026 that nothing had named before.)
      var took = Date.now() - began;
      if (took > (ui.wholeLayout && ui.wholeLayout() ? 6000 : 400) && ctx.notes.length < 6) ctx.notes.push('“' + String(s.label).slice(0, 60) + '” ran ' + (took / 1000).toFixed(1) + ' s in one turn');
    })();
  }

  // (for the test of the time limit itself, in 53-selftest.js: one test, run inside another)
  ST.runInside = function (name, fn, opts, cb) { runOne({ suite: 'Self-test', name: name, fn: fn, opts: opts || {} }, cb); };

  // tests every part of a suite begins with: Claude's first one pairs
  ST.first = { Claude: 1 };

  ST.run = function () {
    if (running) return;
    running = true;
    var bad = (window.KOS_SELFTEST && KOS_SELFTEST.bad || []).slice();
    // "~words": the tests whose name has them (a regular expression). One that can't be read, or that
    // finds nothing, is said like a suite that isn't there (2026-12-31: half a pattern, cut at its
    // comma, threw here, and the Kindle stood at "Loading…" for seven minutes)
    var words = {};
    U.each(ST.only || [], function (o) {
      var su = o.replace(/ \d+\/\d+$/, ''), there = false;
      if (o.charAt(0) === '~') {
        try { words[o] = new RegExp(o.slice(1), 'i'); } catch (e) { bad.push('“' + o + '” can’t be read (a comma cuts it in two: write a dot)'); return; }
        U.each(ST.tests, function (x) { if (words[o].test(x.suite + ': ' + x.name)) there = true; });
        if (!there && !state.filtered) bad.push('no test has “' + o + '” in its name');
        return;
      }
      U.each(ST.tests, function (x) { if (x.suite === su) there = true; });
      if (!there) bad.push('there is no suite “' + su + '”');
    });
    if (ST.only && !state.filtered) {
      // a partial run (development): only these suites
      // ("Settings 2/3" is the second third of a suite: the parts of a long one
      // run side by side in simulators of their own)
      var keep = [], count = {}, nth = {};
      for (var c = 0; c < ST.tests.length; c++) count[ST.tests[c].suite] = (count[ST.tests[c].suite] || 0) + 1;
      for (var f = 0; f < ST.tests.length; f++) {
        var su = ST.tests[f].suite, no = nth[su] = (nth[su] || 0) + 1, wanted = ST.only.indexOf(su) >= 0;
        for (var o = 0; o < ST.only.length && !wanted; o++) {
          var pt = /^(.+) (\d+)\/(\d+)$/.exec(ST.only[o]);
          if (words[ST.only[o]] && words[ST.only[o]].test(su + ': ' + ST.tests[f].name)) wanted = true;
          else if (pt && pt[1] === su) wanted = no <= (ST.first[su] || 0) || Math.ceil(no * pt[3] / count[su]) === +pt[2];
        }
        if (wanted) keep.push(ST.tests[f]);
      }
      ST.tests = keep;
      // without the Welcome suite, start from a finished setup
      if (!KOS.settings.get('setupDone') && !/Welcome/.test(ST.only.join())) { // (also when it is asked for by a part of its name)
        KOS.settings.set({ setupDone: true, owner: 'Ada', deviceName: 'Ada\u2019s Kindle', timezone: 'Europe/Lisbon',
          location: { name: 'Lisbon', lat: 38.7167, lon: -9.1333 } });
        KOS.shell.home(true);
      }
    }
    // a file this browser refuses, a suite that isn't there: not a silent gap
    if (bad.length) ST.tests.unshift({ suite: 'Self-test', name: 'Every file of the self-test loads', fn: function (t) { t.step('they load', function (done) { done(bad.join('; ')); }); }, opts: {} });
    if (ST.skip && ST.skip.length) {
      // a run going on after the Kindle's browser crashed: these are done
      var left = [];
      for (var sk = 0; sk < ST.tests.length; sk++) if (ST.skip.indexOf(ST.tests[sk].suite + '|' + ST.tests[sk].name) < 0) left.push(ST.tests[sk]);
      ST.tests = left;
      // the sandbox is new too: what the Welcome suite had set up is gone
      // (2026-12-22, the Kindle: a time zone and two weather checks failed
      // after a crash, with no place and the zone on "system")
      if (!KOS.settings.get('setupDone')) {
        KOS.settings.set({ setupDone: true, owner: 'Ada', deviceName: 'Ada\u2019s Kindle', timezone: 'Europe/Lisbon',
          location: { name: 'Lisbon', lat: 38.7167, lon: -9.1333 } });
        KOS.shell.home(true);
      }
    }
    if (!state.look) {
      state.look = {};
      for (var lk in LOOK) state.look[lk] = KOS.settings.get(lk, LOOK[lk]);
    }
    tell({ type: 'begin', total: ST.tests.length, at: state.idx });
    (function loop() {
      if (state.idx >= ST.tests.length) {
        running = false;
        // (counted by tools/function-cover.js, which reads every 2 s: the last
        // test's page stays until it has been read)
        var said = function () { tell({ type: 'done', results: state.results, coverage: ST.coverage(), marks: state.marks, expect: ST.expect ? ST.expect() : [] }); };
        if (ST.counted) setTimeout(said, 5000); else said();
        return;
      }
      // A run that goes over midnight: the suites lay down their "today" and "tomorrow" when the page is
      // loaded, and a day later nothing of it is where the questions look (31 Dec 2026, on the Kindle:
      // four of the Companion's fell between 0:45 and 0:55). The page is loaded anew, and the run goes on.
      if (today() !== ST.born) {
        state.nights = (state.nights || 0) + 1;
        save();
        location.reload();
        return;
      }
      var t = ST.tests[state.idx];
      // the place the run goes on in (cleanup): the one its first test outside the Welcome begins with
      if (!state.place && t.suite !== 'Welcome' && KOS.settings.get('setupDone')) state.place = placeNow();
      tell({ type: 'test', i: state.idx, total: ST.tests.length, suite: t.suite, name: t.name });
      // a test that reloads the page continues from the next one
      state.idx++;
      state.pending = { suite: t.suite, name: t.name, reload: !!t.opts.reloads };
      save();
      runOne(t, function (res) {
        state.pending = null;
        if (res.state !== 'pass') res.at = Date.now(); // (by the real clock: did others fall in the same minute, and what else ran then?)
        state.results.push(res);
        save();
        tell({ type: 'result', i: state.idx - 1, total: ST.tests.length, res: res });
        try { cleanup(loop, res); } catch (e) {
          // the next test still runs; the next one's own cleanup tries again
          res.state = 'fail';
          res.detail = (res.detail ? res.detail + '; ' : '') + 'the cleanup after it broke: ' + e.message + (e.stack ? ' (' + String(e.stack).split('\n').slice(1, 4).join(' ').replace(/\s+/g, ' ').replace(/https?:\/\/[^\/]+/g, '') + ')' : '');
          save();
          setTimeout(loop, 250);
        }
      });
    })();
  };

  // A test that reloaded the page (opts.reloads): its check runs after the
  // reload, from opts.after(ctx). Any other's after() puts things back, failed or not.
  function resume() {
    var p = state.pending;
    if (!p) return ST.run();
    var t = null;
    for (var i = 0; i < ST.tests.length; i++) if (ST.tests[i].suite === p.suite && ST.tests[i].name === p.name) t = ST.tests[i];
    state.pending = null;
    if (!t || !p.reload || !t.opts.after) {
      state.results.push({ suite: p.suite, name: p.name, state: 'fail', detail: 'the page reloaded in the middle of this test' });
      save();
      return cleanup(ST.run);
    }
    runOne({ suite: t.suite, name: t.name + ' (after the reload)', fn: t.opts.after, opts: {} }, function (res) {
      res.name = t.name;
      state.results.push(res);
      save();
      tell({ type: 'result', i: state.idx - 1, total: ST.tests.length, res: res });
      cleanup(ST.run);
    });
  }

  // Start once the shell has booted (it opens Welcome on a fresh sandbox).
  ST.start = function () {
    var tries = 0;
    (function wait() {
      if (KOS.shell.current || document.querySelector('#view .page') || tries++ > 100) {
        setTimeout(resume, 600);
        return;
      }
      setTimeout(wait, 150);
    })();
  };
  window.addEventListener('load', function () {
    // the Self-test app starts it; opened on its own (for development) it
    // starts after a second
    if (window.parent === window) setTimeout(ST.start, 1000);
    else tell({ type: 'ready' });
  }, false);
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
    if (d && d.st && d.type === 'start') { ST.only = d.only || null; ST.skip = d.skip || null; ST.counted = !!d.counted; ST.tour = !!d.tour; ST.start(); }
    // the end of it: each run has an address of its own, and what it kept there would lie in the browser for good
    if (d && d.st && d.type === 'bye') { over = true; try { localStorage.clear(); } catch (x) {} }
  }, false);
})();

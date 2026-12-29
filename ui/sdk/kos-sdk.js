/*
 * KindleOS App SDK — kos-sdk.js
 *
 * Include it in a Store app:   <script src="/sdk/kos-sdk.js"></script>
 * Optionally the OS styles:    <link rel="stylesheet" href="/sdk/kos-app.css">
 *
 * Then:
 *   KOS.ready(function (info) {        // info: {appId, theme, settings}
 *     KOS.storage.get('scores', function (err, v) { ... }, []);
 *     KOS.storage.put('scores', [...]);
 *     KOS.fetch('https://example.com/feed.xml', function (err, res) { res.status, res.body });
 *     KOS.toast('Saved');  KOS.back();  KOS.flash();  KOS.setTitle('Level 2');
 *   });
 *
 * Rules (same as the OS): ES5 only, no flexbox, no animations. Apps run
 * inside an iframe served by the kernel; the session token arrives by
 * postMessage from the shell and is never in the URL.
 */
(function (window) {
  'use strict';
  var KOS = window.KOS = window.KOS || {};
  var token = '', apiBase = '', appId = '', readyFns = [], isReady = false, info = {};

  // (The Kindle's browser measures a stretch of text that has no box, a space
  // where a line ends, as null, where every other one answers a box of
  // nothing: an app that asks for its width would throw. As the shell does.)
  if (window.Range && Range.prototype && Range.prototype.getBoundingClientRect && !Range.prototype.kosBoxed) {
    (function (real) {
      var none = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      Range.prototype.getBoundingClientRect = function () { return real.call(this) || none; };
      Range.prototype.kosBoxed = true;
    })(Range.prototype.getBoundingClientRect);
  }

  function post(msg) {
    msg.type = 'kos';
    try { window.parent.postMessage(JSON.stringify(msg), '*'); } catch (e) {}
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var msg;
    try { msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (msg && msg.type === 'kos-settings') {
      if (isReady) {
        if (msg.theme) info.theme = msg.theme;
        if (msg.contrast) info.settings.contrast = msg.contrast;
        if (msg.scrollMode) info.settings.scrollMode = msg.scrollMode;
        if (msg.font) info.settings.font = msg.font;
        if (msg.lift) info.settings.lift = msg.lift;
        look();
      }
      setScale(msg.textScale);
      if ('keyboard' in msg) setKeyboard(msg.keyboard);
      return;
    }
    if (msg && msg.type === 'kos-kbd') { keyOp(msg); return; }
    if (msg && msg.type === 'kos-words') { wordsOp(msg); return; }
    if (!msg || msg.type !== 'kos-init') return;
    token = msg.token || '';
    apiBase = msg.apiBase || '';
    appId = msg.appId;
    info = { appId: appId, theme: msg.theme, settings: msg.settings || {}, params: msg.params || {}, dev: !!msg.dev };
    if (msg.dev) forwardConsole();
    look();
    setScale(info.settings.textScale);
    setKeyboard(!!info.settings.keyboard);
    isReady = true;
    for (var i = 0; i < readyFns.length; i++) readyFns[i](info);
    readyFns = [];
  }, false);

  // An app served by kosbridge dev: what it logs, and its errors, show on the
  // computer (the shell sends them on). Its own console still gets them.
  var forwarding = false;
  function forwardConsole() {
    if (forwarding) return;
    forwarding = true;
    var con = window.console || (window.console = {});
    function text(args) {
      var out = [];
      for (var i = 0; i < args.length; i++) {
        var a = args[i];
        if (typeof a === 'string') out.push(a);
        // (an error is known by what it is: one that was never thrown has no stack on the Kindle, and
        // console.warn(new Error('x')) came out as {"message":"x"}; seen there on 27 Dec 2026)
        else if (a && typeof a.message === 'string' && (a.stack || Object.prototype.toString.call(a) === '[object Error]')) out.push(a.message + (a.stack ? '\n' + a.stack : ''));
        else { try { out.push(JSON.stringify(a)); } catch (e) { out.push(String(a)); } }
      }
      return out.join(' ');
    }
    function wrap(level) {
      var orig = con[level];
      con[level] = function () {
        post({ action: 'log', level: level, text: text(arguments) });
        if (orig) try { orig.apply(con, arguments); } catch (e) {}
      };
    }
    wrap('log'); wrap('info'); wrap('warn'); wrap('error');
    window.onerror = function (message, source, line) {
      post({ action: 'log', level: 'error', text: message + (source ? ' (' + String(source).replace(/^.*\//, '') + ':' + line + ')' : '') });
    };
  }

  // --- tone: the same in ui/js/tone.js and ui/sdk/kos-sdk.js
  // words: what a colour of theirs becomes at steps 1 to 5 (0: as written). On white no step is
  // under 4.5 to 1, nor on black; all are among the 16 greys the screen has.
  var WORDS = {
    '0,0,0': ['#333', 0, 0, 0, 0], // words on white
    '255,255,255': ['#ccc', 0, 0, 0, 0], // words on black
    '68,68,68': ['#666', 0, '#333', '#000', '#000'], // the quiet ones on white
    '187,187,187': ['#999', 0, '#ddd', '#fff', '#fff'], // ... and on black
    '221,221,221': ['#bbb', 0, '#eee', '#fff', '#fff'] // ... on the black tab of a light page
  };
  var LINES = { // the thin lines, by the look they are seen in
    paper: { '119,119,119': ['#aaa', 0, '#444', '#000', '#000'] },
    ink: { '119,119,119': ['#555', 0, '#aaa', '#fff', '#fff'] }
  };
  var SIDES = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
  function rgb(v) {
    var m = /^rgb\((\d+), ?(\d+), ?(\d+)\)$/.exec(v), h;
    if (m) return m[1] + ',' + m[2] + ',' + m[3];
    if (v === 'white') return '255,255,255';
    if (v === 'black') return '0,0,0';
    m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (!m) return '';
    h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    return parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4), 16);
  }
  // the greys of one sheet: [style, property, as written, its colour, a line?]
  function greys(sheet) {
    var out = [];
    function note(st, prop, table, line) {
      var v = st.getPropertyValue(prop), c = v && rgb(v);
      if (c && table[c]) out.push([st, prop, v, c, line]);
    }
    (function walk(rules) {
      for (var i = 0; rules && i < rules.length; i++) {
        var r = rules[i], st = r.style;
        if (!st) { walk(r.cssRules); continue; }
        // (the keyboard's keys are drawn in black and white, quickly: they stay as they are)
        if (/\.kb[d-]/.test(r.selectorText || '')) continue;
        note(st, 'color', WORDS);
        note(st, 'fill', { '68,68,68': 1, '187,187,187': 1 });
        for (var k = 0; k < 4; k++) note(st, SIDES[k], LINES.paper, true);
      }
    })(sheet.cssRules);
    return out;
  }
  // tone(step, dark): every sheet of the page as that step has it. Gives how many greys it set.
  function tone(step, dark) {
    var n = 0, sheets = document.styleSheets, lines = LINES[dark ? 'ink' : 'paper'];
    for (var i = 0; i < sheets.length; i++) {
      var own = sheets[i].ownerNode, key = step + (dark ? 'i' : 'p'), l;
      if (!own || own.kosTone === key || step === 2 && !own.kosGreys) continue;
      try { l = own.kosGreys = own.kosGreys || greys(sheets[i]); } catch (e) { continue; } // (a sheet of another place can't be read)
      own.kosTone = key;
      for (var j = 0; j < l.length; j++) {
        var x = l[j], to = (x[4] ? lines : WORDS)[x[3]][step - 1] || x[2];
        x[0].setProperty(x[1], to, x[0].getPropertyPriority(x[1]));
        n++;
      }
    }
    return n;
  }
  // --- end of tone

  // The theme (t-paper, t-ink, t-contrast), the step of the contrast (c1 to c5) and the serif
  // font (f-serif) as classes on <html>; all follow Settings while the app is open.
  function look() {
    var step = Math.max(1, Math.min(5, info.settings.contrast || 2));
    tone(step, info.theme === 'ink');
    var el = document.documentElement, was = el.className;
    if (liftEl) liftEl.textContent = '.kos-tc { position: relative; top: -' + (info.settings.lift || 0.09) + 'em; }';
    var now = was.replace(/(^|\s)(t-(paper|ink|contrast)|c[1-5]|f-serif)(?=\s|$)/g, '').replace(/^\s+/, '') +
      ' t-' + (info.theme || 'paper') + ' c' + step + (info.settings.font === 'serif' ? ' f-serif' : '');
    if (now === was) return;
    el.className = now;
    if (isReady) resized(); // letters of another width: the app fits itself again
  }
  function resized() {
    var ev = document.createEvent('Event');
    ev.initEvent('resize', true, true);
    window.dispatchEvent(ev);
  }

  // Settings → Accessibility → Text size (0.8–1.4). Apps multiply their root
  // font size by it; a change arrives as a window resize event, which every
  // app already refits on.
  var scale = 1;
  function setScale(v) {
    v = Number(v);
    if (!(v >= 0.5 && v <= 2)) v = 1;
    if (v === scale) return;
    scale = v;
    var ev = document.createEvent('Event');
    ev.initEvent('resize', true, true);
    window.dispatchEvent(ev);
  }
  /** The user's text size: multiply the root font size by it. */
  KOS.textScale = function () { return scale; };

  // ------------------------------------------------------------ the keyboard
  //
  // Text fields type with KindleOS's own keyboard, which lives in the shell
  // (Settings › Keyboard). The SDK takes a field over when it's touched or
  // focused (read-only to the browser, so the Kindle's keyboard stays shut),
  // tells the shell which kind of field it is, and applies the keys the shell
  // sends with kos-field.js, firing the same keydown / input / keyup events a
  // person typing makes. Nothing to do in an app: its fields just work. A
  // field with data-kbd="off" is left alone.
  var kbdOn = false, field = null, caret = null, fieldJs = false;
  function needField(cb) {
    if (window.KOSField) return cb();
    if (!fieldJs) {
      fieldJs = true;
      var sc = document.createElement('script');
      sc.src = '/sdk/kos-field.js';
      (document.head || document.documentElement).appendChild(sc);
    }
    setTimeout(function () { needField(cb); }, 30);
  }
  function setKeyboard(on) {
    kbdOn = !!on;
    if (!kbdOn) {
      if (field) closeField(false);
      if (window.KOSField) {
        var all = document.querySelectorAll('[data-kos-kbd]');
        for (var i = 0; i < all.length; i++) window.KOSField.release(all[i]);
      }
      return;
    }
    needField(function () {});
  }
  function claimFrom(e) {
    if (kbdOn && window.KOSField && window.KOSField.editable(e.target)) window.KOSField.claim(e.target);
  }
  function drawCaret() {
    if (!field || !window.KOSField) return;
    if (!caret) {
      caret = document.createElement('div');
      caret.style.cssText = 'position:absolute;width:2px;z-index:999;pointer-events:none;display:none';
      document.body.appendChild(caret);
    }
    caret.style.background = /(^| )t-ink( |$)/.test(document.documentElement.className) ? '#fff' : '#000';
    window.KOSField.drawCaret(field, caret);
  }
  function state() {
    if (field) post({ action: 'kbd', op: 'state', before: window.KOSField.before(field) });
  }
  function openField(el) {
    var F = window.KOSField;
    F.claim(el);
    field = el;
    post({ action: 'kbd', op: 'open', kind: F.kind(el), before: F.before(el) });
    setTimeout(drawCaret, 0);
    needWords(function () {}); // its words can be held (a focus from code sends no event while the page isn't focused)
  }
  function closeField(tell) {
    var el = field;
    field = null;
    if (caret) caret.style.display = 'none';
    if (tell) post({ action: 'kbd', op: 'close' });
    if (el && document.activeElement === el) try { el.blur(); } catch (e) {}
  }
  function keyOp(m) {
    if (!field || !window.KOSField) return;
    if (m.op === 'close') { closeField(false); return; }
    window.KOSField.apply(field, m.op, m.a, m.b);
    drawCaret();
    showField();
    state();
  }
  // the frame got shorter (the keyboard opened): keep the field in sight
  function showField() {
    if (!field) return;
    var r = field.getBoundingClientRect(), H = window.innerHeight || document.documentElement.clientHeight;
    if (r.bottom > H - 8 || r.top < 0) { try { field.scrollIntoView(false); } catch (e) {} drawCaret(); }
  }
  (function () {
    var down = false;
    document.addEventListener('touchstart', function (e) { down = true; claimFrom(e); }, true);
    document.addEventListener('mousedown', function (e) { down = true; claimFrom(e); }, true);
    function released() { down = false; setTimeout(function () { if (field && document.activeElement !== field) closeField(true); }, 40); }
    document.addEventListener('touchend', released, true);
    document.addEventListener('mouseup', released, true);
    document.addEventListener('focus', function (e) {
      if (!kbdOn || !window.KOSField || !window.KOSField.editable(e.target)) return;
      openField(e.target);
    }, true);
    document.addEventListener('blur', function (e) {
      if (e.target !== field || down) return;
      setTimeout(function () { if (field && document.activeElement !== field) closeField(true); }, 0);
    }, true);
    document.addEventListener('click', function (e) { if (field && e.target === field) setTimeout(function () { drawCaret(); state(); }, 0); }, false);
    document.addEventListener('input', function (e) { if (field && e.target === field) setTimeout(drawCaret, 0); }, false);
    document.addEventListener('scroll', function () { if (field) drawCaret(); }, true);
    function hw(e) {
      if (field && e.target === field && window.KOSField.physical(field, e)) { drawCaret(); state(); }
    }
    document.addEventListener('keydown', hw, false);
    document.addEventListener('keypress', hw, false);
    window.addEventListener('resize', function () { setTimeout(showField, 0); }, false);
    // fields focused from code are taken over first
    var protos = [window.HTMLInputElement, window.HTMLTextAreaElement];
    for (var i = 0; i < protos.length; i++) {
      (function (C) {
        if (!C || !C.prototype) return;
        var orig = C.prototype.focus;
        C.prototype.focus = function () {
          var mine = kbdOn && window.KOSField && window.KOSField.editable(this);
          if (mine) window.KOSField.claim(this);
          var r = orig.apply(this, arguments);
          // no focus event comes while the page itself isn't focused
          if (mine && field !== this && document.activeElement === this) openField(this);
          return r;
        };
      })(protos[i]);
    }
  })();

  // ------------------------------------------------------------ held words
  //
  // KOS.words(el, {lang, from}): el holds text that is read. Hold a word of it
  // and the shell offers the Dictionary, Wikipedia, Find here, Copy, a note
  // and a card, as on KindleOS's own pages. lang: the text's language ('it'),
  // if it's known; from: where it is from, for a note ("Title, site"). Either
  // may be a function. Text fields have it by themselves (Copy, Cut, Paste).
  var held = null, heldField = null, heldFind = null, wordsJs = false;
  function needWords(cb) {
    if (window.KOSWords) return cb();
    if (!wordsJs) {
      wordsJs = true;
      var sc = document.createElement('script');
      sc.src = '/sdk/kos-words.js';
      (document.head || document.documentElement).appendChild(sc);
    }
    setTimeout(function () { needWords(cb); }, 30);
  }
  function plainLines() {
    var l = held.lines(), out = [];
    for (var i = 0; i < l.length; i++) out.push({ left: l[i].left, right: l[i].right, top: l[i].top, bottom: l[i].bottom });
    return out;
  }
  function wordState(op, more) {
    var m = { action: 'words', op: op, text: held.text(), wide: held.wider(), lines: plainLines(), whole: !!heldField && heldField.whole() };
    for (var k in more) if (more.hasOwnProperty(k)) m[k] = more[k];
    post(m);
  }
  function said(v) { return typeof v === 'function' ? v() : v; }
  // a press of 550 ms that doesn't move, on something ok(target) agrees to
  function onHold(el, ok, fn) {
    var timer = null, sx = 0, sy = 0;
    function start(e, x, y) {
      clearTimeout(timer);
      timer = null;
      if (!ok(e.target)) return;
      sx = x; sy = y;
      timer = setTimeout(function () { stop(); if (fn(x, y, e.target)) eatClick(); }, 550);
    }
    function move(x, y) { if (timer && (Math.abs(x - sx) > 10 || Math.abs(y - sy) > 10)) stop(); }
    function moved(e) { move(e.clientX, e.clientY); }
    function hear(on) { // the mouse, off the element too (the Kindle has no mouseleave)
      document.removeEventListener('mousemove', moved, true);
      document.removeEventListener('mouseup', stop, true);
      if (on) { document.addEventListener('mousemove', moved, true); document.addEventListener('mouseup', stop, true); }
    }
    function stop() { clearTimeout(timer); timer = null; hear(false); }
    el.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e, e.touches[0].clientX, e.touches[0].clientY); else stop(); }, false);
    el.addEventListener('touchmove', function (e) { if (e.touches.length) move(e.touches[0].clientX, e.touches[0].clientY); }, false);
    el.addEventListener('touchend', stop, false);
    el.addEventListener('touchcancel', stop, false);
    el.addEventListener('mousedown', function (e) { if (e.button !== 0) return; start(e, e.clientX, e.clientY); hear(!!timer); }, false);
    el.addEventListener('contextmenu', function (e) { if (ok(e.target)) e.preventDefault(); }, false);
  }
  // the click of the finger that held the word isn't a tap of the page
  function eatClick() {
    function eat(e) { e.preventDefault(); e.stopPropagation(); off(); }
    function off() { document.removeEventListener('click', eat, true); document.removeEventListener('touchstart', off, true); document.removeEventListener('mousedown', off, true); }
    document.addEventListener('click', eat, true);
    document.addEventListener('touchstart', off, true);
    document.addEventListener('mousedown', off, true);
  }
  function holdWord(s, f, x, y, opts) {
    held = s; heldField = f; heldFind = null;
    wordState('open', { near: s.near ? { text: s.near.text, at: s.near.at } : null, lang: said(opts.lang) || '', from: said(opts.from) || '', field: !!f, empty: !!f && f.empty });
    window.KOSWords.follow(s, { x: x, y: y }, function () { wordState('state'); }, function () { post({ action: 'words', op: 'lift' }); });
    return true;
  }
  function wordsOp(m) {
    if (!held) return;
    if (m.op === 'close') { if (heldField) heldField.done(); return; } // it stays for a Paste or Cut on its way
    if (m.op === 'move') { if (held.move(m.end, m.x, m.y)) wordState('state'); return; }
    if (m.op === 'pick') held.pick(m.a, m.b);
    else if (m.op === 'grow') held.grow();
    else if (m.op === 'all') { if (heldField) heldField.all(); }
    else if (m.op === 'put') { if (heldField) heldField.put(m.text); return; }
    else if (m.op === 'find') {
      if (!heldFind) heldFind = window.KOSWords.finder(held);
      if (m.d) heldFind.go(m.d, m.foot);
      return wordState('state', { n: heldFind.n, at: heldFind.at });
    } else return;
    wordState('state');
  }
  KOS.words = function (el, opts) {
    opts = opts || {};
    needWords(function () {
      onHold(el, function (t) { return !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName); }, function (x, y) {
        var s = window.KOSWords.stretch(el);
        return s.word(x, y) && holdWord(s, null, x, y, opts);
      });
    });
  };
  document.addEventListener('focus', function (e) { if (window.KOSField && window.KOSField.editable(e.target)) needWords(function () {}); }, true);
  onHold(document, function (t) { return !!window.KOSWords && window.KOSWords.isField(t); }, function (x, y, t) {
    var f = window.KOSWords.field(t, x, y, true);
    return f && holdWord(f.s, f, x, y, {});
  });

  /**
   * A list longer than its place. The Kindle's browser moves no box inside a
   * page by itself (overflow: auto is a wall there): this does, with the
   * finger or a screen at a swipe, as Settings › Display says. Call it again
   * whenever what is in the box changes.
   *   sheet: the dialog the list stands in: the list gives up what the dialog
   *          is too tall for the screen (the old browser knows no vh either)
   *   end:   begin at the end (a list of moves)
   */
  KOS.scroll = function (el, opts) {
    var bar = el.kosBar || scroller(el), sheet = opts && opts.sheet;
    if (bar.parentNode !== el) el.appendChild(bar);
    barAt(bar, 0, 0);
    el.style.maxHeight = 'none';
    if (sheet) {
      var r = sheet.getBoundingClientRect(), over = Math.ceil(r.bottom + r.top - window.innerHeight);
      if (over > 0) el.style.maxHeight = Math.max(60, el.offsetHeight - over) + 'px';
    }
    el.scrollTop = opts && opts.end ? el.scrollHeight : 0;
    el.kosBarMove();
  };
  /**
   * A sheet over the app (a panel that fills the screen, with a box .sheet in
   * it: a game's sizes, its end). Call it when the panel is shown: at a large
   * text its lines move closer together, and what still finds no room is
   * reached with the finger. (Chess's and Word Search's "Continue" ran under
   * the bottom bar at 140%, 2026-12-24.) A new text size fits it again.
   */
  KOS.sheet = function (panel) {
    var s = panel.querySelector('.sheet');
    if (!s) return;
    function fit() {
      if (!panel.offsetHeight) return;
      panel.className = panel.className.replace(/ *\bclose\b/, '');
      s.style.maxHeight = 'none';
      function over(k) { var r = s.getBoundingClientRect(); return r.bottom + r.top * k - window.innerHeight; }
      if (over(0.4) > 0) panel.className += ' close';
      if (over(0.4) > 0 || s.kosBar) KOS.scroll(s, { sheet: s });
    }
    if (!panel.kosSheet) window.addEventListener('resize', function () { setTimeout(fit, 0); }, false);
    panel.kosSheet = true;
    fit();
  };
  // The Kindle's browser forgets how high a scrolling box is as soon as
  // something placed in it changes (its bar, whether moved by its "top", its
  // height or a transform): the box's own white under its last line is left
  // out of what can be scrolled to, and the last line of a long sheet stood
  // right on the sheet's edge (found there by its own run, 27 Dec 2026). A
  // change of the box's own size, however small, has it counted anew: the
  // shell's cure (ui.wholeFoot), 8 ms there with a thousand lines. Nothing is
  // done in a browser that doesn't forget. (So a box given to KOS.scroll has
  // no min-height of its own.)
  var forgets = null;
  KOS.forgetsFoot = function () {
    if (forgets === null && document.body) {
      var b = document.createElement('div');
      b.style.cssText = 'position:absolute;left:0;top:0;width:50px;height:20px;padding-bottom:30px;overflow:hidden;visibility:hidden';
      b.innerHTML = '<div style="height:100px"></div><div style="position:absolute;left:0;top:0;width:1px;height:1px"></div>';
      document.body.appendChild(b);
      var full = b.scrollHeight;
      b.lastChild.style.top = '2px';
      forgets = b.scrollHeight < full;
      document.body.removeChild(b);
    }
    return !!forgets;
  };
  function wholeFoot(el) {
    if (KOS.forgetsFoot()) el.style.minHeight = el.style.minHeight === '1px' ? '0px' : '1px';
  }
  // The bar stays at the box's top and is moved by a transform: ask its rect
  // for its place, not its offsetTop.
  function barAt(bar, y, len) {
    var t = y ? 'translate(0,' + y + 'px)' : 'none';
    bar.style.top = '0px';
    bar.style.height = len + 'px';
    bar.style.webkitTransform = t;
    bar.style.transform = t;
  }
  function scroller(el) {
    var bar = el.kosBar = document.createElement('div'), from = null, top0 = 0, drag = false, last = 0;
    bar.className = 'kos-bar';
    bar.style.position = 'absolute'; // (also in an app without kos-app.css: as a line of the list it made the list longer by itself)
    el.style.overflow = 'hidden';
    el.style.position = 'relative';
    function room() { return el.scrollHeight - el.clientHeight; }
    el.kosBarMove = function () {
      barAt(bar, 0, 0); // out of the way while measuring
      wholeFoot(el);
      var h = el.clientHeight, all = el.scrollHeight;
      if (all - h <= 4) return;
      var len = Math.max(28, Math.round(h * h / all));
      barAt(bar, Math.round(el.scrollTop + (h - len) * Math.min(1, el.scrollTop / (all - h))), len);
      wholeFoot(el); // (or the next move ends before the box's foot)
    };
    function to(y) {
      var was = el.scrollTop;
      el.scrollTop = Math.max(0, Math.min(room(), y));
      if (el.scrollTop !== was) el.kosBarMove();
    }
    // a screen on: the row that was cut comes first, whole
    function page(dir) {
      var l = el.querySelectorAll('tr, li, p, .row'), h = el.clientHeight, at = el.scrollTop, edge = el.getBoundingClientRect().top - at, y = at + dir * h;
      if (y <= 0) return to(0); // (its first row began below the edge: the way back ended there)
      for (var i = 0; i < l.length; i++) {
        var r = l[i].getBoundingClientRect(), t = r.top - edge, b = r.bottom - edge;
        if (dir > 0 ? b > at + h + 1 && t > at : t >= at - h - 1) { y = t; break; }
      }
      to(Math.round(y));
    }
    function down(y) { from = y; top0 = el.scrollTop; drag = false; }
    function move(y, e) {
      if (from === null) return;
      if (!drag && (Math.abs(y - from) < 10 || room() <= 4)) return;
      drag = true;
      if (info.settings && info.settings.scrollMode !== 'pages') to(top0 + from - y);
      if (e) e.preventDefault();
    }
    function up(y) {
      if (from === null) return;
      if (drag) {
        last = Date.now();
        if (info.settings && info.settings.scrollMode === 'pages' && Math.abs(y - from) > 30) page(y < from ? 1 : -1);
      }
      from = null;
    }
    el.addEventListener('mousedown', function (e) { down(e.clientY); }, false);
    document.addEventListener('mousemove', function (e) { move(e.clientY, e); }, false);
    document.addEventListener('mouseup', function (e) { up(e.clientY); }, false);
    el.addEventListener('mousewheel', function (e) { to(el.scrollTop - (e.wheelDelta || 0)); e.preventDefault(); }, false);
    // the end of a drag is no tap on what is under the finger
    el.addEventListener('click', function (e) { if (Date.now() - last < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
    return bar;
  }

  /** Runs fn once the OS has handed over the session. */
  KOS.ready = function (fn) { if (isReady) fn(info); else readyFns.push(fn); };

  /**
   * <body class="wait">: nothing of the app shows until it says KOS.shown(),
   * when its saved state is read and drawn. Without it a game's buttons stood
   * alone at the top for a moment, and E-Ink drew everything twice. After two
   * seconds it shows in any case.
   */
  KOS.shown = function () {
    var b = document.body;
    if (b && /(^| )wait( |$)/.test(b.className)) b.className = b.className.replace(/(^| )wait( |$)/, ' ').replace(/^ +| +$/g, '');
  };
  setTimeout(KOS.shown, 2000);

  // What an app sends arrives letter for letter: the Kindle's browser rewrites a request's
  // body (an accent written as a sign of its own leaves as one letter), so what it would
  // rewrite goes as JSON's own \uXXXX. The same as the shell's KOS.exact (ui/js/kos.js).
  var REWRITTEN = /[\u0300-\u036f\u0374\u037e\u0387\u0483-\u0489\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0700-\u1dff\u1f00-\u1fff\u2000\u2001\u20d0-\u20ff\u2126\u212a\u212b\u2329\u232a\u2adc\u2cef-\u2cf1\u2d7f\u2de0-\u2dff\u302a-\u302f\u3099\u309a\ua66f-\ua67d\ua69e-\ua6f1\ua800-\uabff\ud800-\udfff\uf900-\ufaff\ufb1d-\ufb4e\ufe20-\ufe2f]/g;
  KOS.exact = function (json) {
    return json.replace(REWRITTEN, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); });
  };
  KOS.api = function (method, path, body, cb, raw) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, apiBase + path, true);
    if (token) xhr.setRequestHeader('X-KOS-Token', token);
    if (body !== null && body !== undefined) xhr.setRequestHeader('Content-Type', raw ? 'text/plain' : 'application/json');
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      var data = null;
      try { data = JSON.parse(xhr.responseText); } catch (e) { data = xhr.responseText; }
      var err = xhr.status === 0 ? new Error('KindleOS service not running')
        : xhr.status >= 400 ? new Error((data && data.error) || 'HTTP ' + xhr.status) : null;
      if (cb) cb(err, data, xhr.status);
    };
    xhr.send(body === null || body === undefined ? null : (raw ? body : KOS.exact(JSON.stringify(body))));
  };

  // One write per key at a time: on the Kindle quick ones can arrive out of
  // order, and an older value would win. The ones made while one is on its way
  // fold into the newest. The shell hears of each: what isn't written when the
  // app is closed, it writes itself (shell.js, finish).
  var writes = {};
  function write(key, text, cb) {
    var w = writes[key] || (writes[key] = { on: false, next: null });
    if (!w.next) w.next = { cbs: [] };
    w.next.text = text; // as it is now
    if (cb) w.next.cbs.push(cb);
    if (text === null || text.length < 200000) post({ action: 'save', key: key, text: text });
    if (!w.on) send(key, w);
  }
  function send(key, w) {
    var job = w.next;
    w.next = null; w.on = true; w.job = job;
    KOS.api(job.text === null ? 'DELETE' : 'PUT', '/api/kv/' + appId + '/' + key, job.text, function (err, data, status) {
      // the service is away for a moment (a restart, USB): again until it is back
      job.tries = (job.tries || 0) + 1;
      if (err && !status && job.tries < 60) return setTimeout(function () {
        if (!w.next) w.next = job;
        else { w.next.cbs = job.cbs.concat(w.next.cbs); w.next.tries = job.tries; } // a newer one counts
        send(key, w);
      }, 1000);
      w.on = false;
      if (w.next) send(key, w); else post({ action: 'saved', key: key });
      for (var i = 0; i < job.cbs.length; i++) job.cbs[i](err, data);
    }, true);
  }

  /** Per-app storage (kept on the Kindle, removed on uninstall unless the user keeps it). */
  KOS.storage = {
    get: function (key, cb, def) {
      // written a moment ago and still on its way: that is what it holds (the
      // kernel might answer from before it)
      var w = writes[key], text = w && w.on ? (w.next || w.job).text : undefined;
      if (text !== undefined) return void setTimeout(function () { var v = text === null ? null : JSON.parse(text); cb(null, v === null ? def : v); }, 0);
      KOS.api('GET', '/api/kv/' + appId + '/' + key, null, function (err, v) {
        cb(err, v === null || v === undefined ? def : v);
      });
    },
    // null is sent as JSON text (an empty body would be refused), so put(key, null) clears a value
    put: function (key, value, cb) { write(key, value === undefined || value === null ? 'null' : JSON.stringify(value), cb); },
    del: function (key, cb) { write(key, null, cb); }
  };

  /** HTTP(S) request through the kernel (no CORS limits). cb(err, {status, headers, body}) */
  KOS.fetch = function (url, cb, opts) {
    opts = opts || {};
    KOS.api('POST', '/api/net/fetch', { url: url, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body || '' }, cb);
  };

  KOS.weather = function (cb) { KOS.api('GET', '/api/weather', null, cb); };
  KOS.system = function (cb) { KOS.api('GET', '/api/system', null, cb); };
  // Chess rules and engine in kosd: {start?, moves[], level 1-4, think?, hint?} (see store/README.md)
  KOS.chess = function (req, cb) { KOS.api('POST', '/api/chess/play', req, cb); };

  /** The Companion (the pet of this Kindle), beside its owner in a game.
   *  KOS.pet.who(cb(who)): who is null while there is none (or it is still in
   *    its egg); else {name, kind, age, level, busy}: level is how well it
   *    plays, 0 (a baby) to 4 (wise), and busy says why it cannot play just
   *    now ("Pip is asleep."), '' when it can.
   *  KOS.pet.played(game, {result, score}, cb(err, r)): a game is over. game is
   *    'chess', '2048' or 'sudoku'; result 'won', 'lost' or 'draw' as its owner
   *    sees it (leave it out where nobody wins); score for a game with points.
   *    r.say is what it says about it, r.bestWord the best so far in words.
   *  An older KindleOS has no KOS.pet: ask `if (KOS.pet)` first. */
  KOS.pet = {
    who: function (cb) {
      KOS.api('GET', '/api/pet/games', null, function (err, v) {
        cb(err || !v || !v.name || !v.age || v.age === 'egg' ? null : { name: v.name, kind: v.kind, age: v.age, level: v.level || 0, busy: v.can || '' });
      });
    },
    played: function (game, how, cb) {
      KOS.api('POST', '/api/pet/games', { game: game, result: how && how.result || '', score: how && how.score || 0 }, cb || function () {});
    }
  };

  KOS.toast = function (text) { post({ action: 'toast', text: String(text) }); };
  KOS.back = function () { post({ action: 'back' }); };
  KOS.home = function () { post({ action: 'home' }); };
  KOS.flash = function () { post({ action: 'flash' }); };          // clean the whole screen (no black flash)
  KOS.setTitle = function (text) { post({ action: 'title', text: String(text) }); };

  KOS.esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  /** A text as HTML, with the colon of a time on the middle of its figures
   *  ("Solved in 4:25"), as everywhere in KindleOS. */
  var liftEl = null;
  KOS.times = function (s) {
    if (!liftEl) {
      liftEl = document.createElement('style');
      document.getElementsByTagName('head')[0].appendChild(liftEl);
      liftEl.textContent = '.kos-tc { position: relative; top: -' + (info && info.settings.lift || 0.09) + 'em; }';
    }
    return KOS.esc(s).replace(/(\d):(?=\d\d(?!\d))/g, '$1<span class="kos-tc">:</span>');
  };

  /** A text in the middle of its box by its drawn ink, whatever the font:
   *  KOS.middle('#board td.user', 'bold 40px Georgia, serif', '8') gives those
   *  boxes the padding that moves the line there. (A line is centred by its
   *  own height, and each font puts its figures elsewhere in it: Sudoku's own
   *  serif figures stood 3 px lower than the given ones, Word Search's letters
   *  2.5 px too high; found on 24 Dec 2026.) For boxes with a height of their
   *  own and room to spare; call it again when the size changes. Returns the
   *  px the ink stood below the middle. */
  var midEl = null, midRules = {}, lows = {}, lateFont = false, ownScale = 0;
  // how many pixels the browser's canvas keeps for each one asked for (1.8 on the Kindle, 1 in most others)
  function canvasScale() {
    if (!ownScale) {
      try {
        var c = document.createElement('canvas');
        c.width = c.height = 10;
        ownScale = Math.sqrt(c.getContext('2d').getImageData(0, 0, 10, 10).data.length / 400) || 1;
        c.width = c.height = 0;
      } catch (e) { return 1; }
    }
    return ownScale;
  }
  function lowOf(font, sample) {
    var key = font + '|' + sample, size = parseFloat((/(\d+(\.\d+)?)px/.exec(font) || [])[1]);
    if (lows[key] !== undefined || !size || !document.body) return lows[key] || 0;
    // where the line's baseline is
    var line = document.createElement('div'), foot = document.createElement('span'), box, base;
    line.style.font = font;
    line.style.lineHeight = 'inherit';
    line.style.position = 'absolute';
    line.style.visibility = 'hidden';
    line.style.whiteSpace = 'nowrap';
    line.appendChild(document.createTextNode(sample));
    foot.style.display = 'inline-block';
    foot.style.width = '1px';
    foot.style.height = '0';
    line.appendChild(foot);
    document.body.appendChild(line);
    box = line.getBoundingClientRect();
    base = foot.getBoundingClientRect().bottom - (box.top + box.bottom) / 2;
    document.body.removeChild(line);
    // the ink above and below it, on a copy as large as 700 000 of the
    // canvas's own pixels allow (four times the size at most) and no wider
    // than its words. The Kindle's canvas keeps 1.8 pixels for each one asked
    // for, and answers with them: only shares count. Not larger: a copy four
    // times the size of a 110 px figure was 15 MB of pixels and a quarter of a
    // second on the Kindle, and the tenth of them in a row was refused, so
    // that 2048's board stopped being drawn in its middle (27 Dec 2026). Not
    // smaller: at the letter's own size a pointed figure (a 4) was found half
    // a px off. A measure that fails is no reason not to draw: 0 then, and
    // asked again the next time.
    var cv = document.createElement('canvas'), own = canvasScale(), k, big, bigFont, tw, w, h, g, d, top = -1, end = -1, x, y, n, rows, low = null;
    try {
      g = cv.getContext('2d');
      g.font = font;
      tw = g.measureText(sample).width + size;
      k = Math.max(1, Math.min(4, Math.floor(Math.sqrt(700000 / (tw * 2 * size * own * own)))));
      big = size * k;
      bigFont = font.replace(/\d+(\.\d+)?px/, big + 'px');
      w = Math.ceil(tw * k);
      h = Math.ceil(big * 2);
      cv.width = w; cv.height = h;
      g = cv.getContext('2d');
      g.font = bigFont;
      g.textBaseline = 'alphabetic';
      g.fillText(sample, big / 2, big * 1.5);
      d = g.getImageData(0, 0, w, h).data;
      n = Math.round(Math.sqrt(d.length / 4 / w / h) * w);
      rows = Math.floor(d.length / 4 / n);
      for (y = 0; y < rows; y++) for (x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 127) { if (top < 0) top = y; end = y + 1; break; }
      low = top < 0 ? 0 : base + ((top + end) / 2 / rows * h - big * 1.5) / k;
    } catch (e) { low = null; }
    cv.width = cv.height = 0; // (gives its memory back)
    if (low === null) return 0;
    lows[key] = low;
    // (a newer browser fetches a font when it is first asked for, and draws
    // with another until then: measured again once it is there)
    var f = document.fonts;
    if (f && f.status === 'loading' && !lateFont) {
      lateFont = true;
      f.ready.then(function () { lateFont = false; lows = {}; resized(); });
    }
    return lows[key];
  }
  /** How many px the ink of a line in this font stands below the line's middle
   *  (above it: less than 0): KOS.low('bold 96px Georgia, serif', '8'). For an
   *  app that places the line itself, as 2048 does with the line height of a
   *  tile (its numbers stood 5 px low in the serif font: 27 Dec 2026). */
  KOS.low = function (font, sample) { return lowOf(font, sample || '8'); };
  KOS.middle = function (sel, font, sample) {
    var low = lowOf(font, sample || '8'), pad = Math.round(Math.abs(low) * 2), css = '', k;
    midRules[sel] = pad ? sel + ' { padding-' + (low > 0 ? 'bottom' : 'top') + ': ' + pad + 'px; }\n' : '';
    if (!midEl) { midEl = document.createElement('style'); document.getElementsByTagName('head')[0].appendChild(midEl); }
    for (k in midRules) css += midRules[k];
    if (midEl.textContent !== css) midEl.textContent = css;
    return low;
  };
})(window);

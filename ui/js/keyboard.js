/*
 * KindleOS on-screen keyboard — keyboard.js
 *
 * One keyboard for every text field: the shell's inputs and text areas,
 * ui.prompt dialogs, Find, Notes' [[ picker, and Store apps' fields through
 * the SDK (which forwards its field over postMessage). Fields it looks after
 * are read-only to the browser (see ui/sdk/kos-field.js), which keeps the
 * Kindle's own keyboard from opening as well.
 *
 * Built for E-Ink:
 *  - no animation; a pressed key inverts, and only it and the field change
 *  - every key is placed in whole pixels, so gaps are equal everywhere
 *  - on the Kindle each press asks the kernel for a fast (DU) refresh of
 *    just the key and the field (setting keyboard.fast)
 *
 * While it shows, the page above shrinks to the space that's left (the
 * bottom bar hides), the focused field scrolls into view, dialogs move up,
 * and toasts sit above it.
 *
 * KOS.keyboard: enabled(), shown(), show(el), hide(), check(), onChange(fn),
 * remote(frame, msg) (a Store app's field), suggest(word, kind), learn(word),
 * forget(), learnedCount(), layoutNames.
 * Settings (all under keyboard.*): on, layout (qwerty | qwertz | azerty),
 * suggest, autoCaps, size (compact | normal | tall), fast.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, F = window.KOSField;
  var kb = KOS.keyboard = {};
  var S = KOS.settings;
  function conf(k, d) { var v = S.get('keyboard.' + k, d); return v === undefined || v === null ? d : v; }
  kb.enabled = function () { return conf('on', true) !== false; };

  // ------------------------------------------------------------ layouts

  var LETTERS = {
    qwerty: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    qwertz: ['qwertzuiop', 'asdfghjkl', 'yxcvbnm'],
    azerty: ['azertyuiop', 'qsdfghjklm', 'wxcvbn\'']
  };
  kb.layoutNames = { qwerty: 'QWERTY', qwertz: 'QWERTZ', azerty: 'AZERTY' };
  var NUM = ['1234567890', '-/:;()$&@"', '.,?!\''];
  var SYM = ['[]{}#%^*+=', '_\\|~<>€£¥•', '.,?!\''];
  // held keys offer these (in this order)
  var ALTS = {
    a: 'àáâäæãåā', c: 'çćč', e: 'èéêëēėę',
    i: 'îïíīįì', l: 'ł', n: 'ñń', o: 'ôöòóœøōõ',
    s: 'ßśš', u: 'ûüùúū', y: 'ÿ', z: 'žźż', g: 'ğ', d: 'ð', t: 'þ',
    '-': '–—·', '\'': '‘’‚`', '"': '“”„«»', '.': '…', '?': '¿', '!': '¡',
    '$': '€£¥¢', '0': '°', '%': '‰', '&': '§', '/': '\\', '1': '¹½¼', '2': '²', '3': '³¾',
    ',': ';'
  };
  kb.alts = function (ch) {
    var lower = ch.toLowerCase(), list = ALTS[lower] || '';
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var c = list.charAt(i);
      if (ch !== lower) { var up = c.toUpperCase(); if (up.length !== 1) continue; c = up; }
      out.push(c);
    }
    return out;
  };

  // ------------------------------------------------------------ words

  var RANK = {}, WORDS = [];
  (function () {
    var list = KOS.keyboardWords || [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (!w) continue;
      var k = w.toLowerCase();
      if (RANK.hasOwnProperty(k)) continue;
      RANK[k] = WORDS.length;
      WORDS.push(w);
    }
  })();
  var FOLD = { 'à': 'a', 'á': 'a', 'â': 'a', 'ä': 'a', 'ã': 'a', 'å': 'a', 'ā': 'a', 'ç': 'c', 'ć': 'c', 'č': 'c',
    'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ē': 'e', 'ė': 'e', 'ę': 'e', 'î': 'i', 'ï': 'i', 'í': 'i',
    'ī': 'i', 'ì': 'i', 'ñ': 'n', 'ń': 'n', 'ô': 'o', 'ö': 'o', 'ò': 'o', 'ó': 'o', 'ø': 'o', 'ō': 'o',
    'õ': 'o', 'û': 'u', 'ü': 'u', 'ù': 'u', 'ú': 'u', 'ū': 'u', 'ÿ': 'y', 'ž': 'z', 'ź': 'z', 'ż': 'z',
    'ś': 's', 'š': 's', 'ł': 'l', 'ğ': 'g', '’': '\'' };
  function fold(s) {
    s = s.toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = s.charAt(i); out += FOLD[c] || c; }
    return out;
  }
  var learned = null, saveLearned = U.debounce(function () { if (learned) KOS.kv('keyboard').put('learned', learned); }, 4000);
  function loadLearned() {
    if (learned) return;
    var mine = learned = {};
    function take(got) { // word: how often; whatever else is there is left out
      if (got && typeof got === 'object') for (var k in got) if (got.hasOwnProperty(k) && got[k] > 0 && !mine[k]) mine[k] = +got[k];
    }
    take(KOS.kv('keyboard').peek('learned', null));
    KOS.kv('keyboard').get('learned', function (err, got) { if (!err && mine === learned) take(got); }, null);
  }
  // changed elsewhere (a backup put back): read again
  KOS.events.on('kvChanged', function (d) { if (d && d.app === 'keyboard') learned = null; });
  var WORD_END = /([A-Za-zÀ-ɏ'’]+)$/;
  function wordBefore(text) {
    var m = WORD_END.exec(text || '');
    return m ? m[1].replace(/^['’]+/, '') : '';
  }
  kb.wordBefore = wordBefore;
  /** Remembers a word typed in full (2–24 letters). */
  kb.learn = function (w) {
    w = String(w || '').replace(/['’]+$/, '');
    if (w.length < 2 || w.length > 24 || !/^[A-Za-zÀ-ɏ'’]+$/.test(w)) return;
    loadLearned();
    var k = w.toLowerCase().replace(/’/g, '\'');
    // keep its own capitals (names); plain words are stored in lower case
    var key = w.charAt(0) !== w.charAt(0).toLowerCase() && !RANK.hasOwnProperty(k) ? w : k;
    if (key !== k && learned[k]) key = k;
    learned[key] = (learned[key] || 0) + 1;
    var keys = [];
    for (var x in learned) if (learned.hasOwnProperty(x)) keys.push(x);
    if (keys.length > 3000) {
      keys.sort(function (a, b) { return learned[b] - learned[a]; });
      for (var i = 2000; i < keys.length; i++) delete learned[keys[i]];
    }
    saveLearned();
  };
  kb.learnedCount = function () {
    loadLearned();
    var n = 0;
    for (var k in learned) if (learned.hasOwnProperty(k)) n++;
    return n;
  };
  kb.forget = function () {
    learned = {};
    KOS.kv('keyboard').put('learned', {});
  };
  function fitCase(w, typed) {
    if (typed.length > 1 && typed === typed.toUpperCase() && typed !== typed.toLowerCase()) return w.toUpperCase();
    if (typed.charAt(0) !== typed.charAt(0).toLowerCase()) return w.charAt(0).toUpperCase() + w.slice(1);
    return w;
  }
  /** Up to three words that complete `typed`: the owner's own first, by use. */
  kb.suggest = function (typed) {
    if (!typed) return [];
    loadLearned();
    var p = fold(typed), out = [], seen = {};
    function add(w) {
      var f = fold(w);
      if (seen[f] || f === p || f.indexOf(p) !== 0) return;
      seen[f] = true;
      out.push(fitCase(w, typed));
    }
    var own = [];
    for (var k in learned) if (learned.hasOwnProperty(k) && fold(k).indexOf(p) === 0) own.push(k);
    own.sort(function (a, b) {
      return (learned[b] - learned[a]) || ((RANK.hasOwnProperty(a.toLowerCase()) ? RANK[a.toLowerCase()] : 1e6) - (RANK.hasOwnProperty(b.toLowerCase()) ? RANK[b.toLowerCase()] : 1e6)) || (a < b ? -1 : 1);
    });
    for (var i = 0; i < own.length && out.length < 3; i++) add(own[i]);
    for (var j = 0; j < WORDS.length && out.length < 3; j++) add(WORDS[j]);
    return out;
  };

  // ------------------------------------------------------------ targets

  // A target is the field being typed into: one in the shell (local) or in a
  // Store app's frame (remote). Both answer the same few calls.
  function localTarget(el) {
    return {
      el: el,
      kind: F.kind(el),
      op: function (op, a, b) { return F.apply(el, op, a, b); },
      before: function () { return F.before(el); },
      rect: function () { return el.getBoundingClientRect(); },
      alive: function () { return document.body.contains(el) && el.offsetWidth > 0 && document.activeElement === el; },
      blur: function () { try { el.blur(); } catch (e) {} }
    };
  }
  function remoteTarget(frame, msg) {
    var t = {
      frame: frame,
      kind: msg.kind || { type: 'text', multiline: false, autocap: true, suggest: true },
      text: String(msg.before || ''),
      op: function (op, a, b) {
        send(frame, { op: op, a: a, b: b });
        // what the app will have: the suggestions don't wait for its answer
        if (op === 'insert') t.text += a;
        else if (op === 'back') t.text = t.text.slice(0, -1);
        else if (op === 'word') t.text = t.text.replace(/(\S+\s*|\s+)$/, '');
        else if (op === 'replace') t.text = t.text.slice(0, Math.max(0, t.text.length - a)) + b;
        else if (op === 'enter' && t.kind.multiline) t.text += '\n';
        t.text = t.text.slice(-60);
        return true;
      },
      before: function () { return t.text; },
      rect: function () { return frame.getBoundingClientRect(); },
      alive: function () { return document.body.contains(frame) && frame.offsetWidth > 0; },
      blur: function () { send(frame, { op: 'close' }); }
    };
    return t;
  }
  function send(frame, m) {
    m.type = 'kos-kbd';
    try { frame.contentWindow.postMessage(JSON.stringify(m), '*'); } catch (e) {}
  }

  // ------------------------------------------------------------ state

  var root = null, sugBar = null, keysBox = null, caretEl = null, popup = null;
  var target = null, shown = false, page = 'abc', shift = 0, lastShiftTap = 0;
  var letterCells = [], shiftCell = null, sugCells = [], sugWords = [];
  var geo = null; // the measured layout
  var listeners = [];
  kb.shown = function () { return shown; };
  kb.target = function () { return target; };
  kb.page = function () { return page; };
  kb.shiftState = function () { return shift; };
  kb.onChange = function (fn) {
    listeners.push(fn);
    return function () { for (var i = 0; i < listeners.length; i++) if (listeners[i] === fn) listeners.splice(i, 1); };
  };
  function changed() { var l = listeners.slice(); for (var i = 0; i < l.length; i++) try { l[i](shown); } catch (e) {} }

  // ------------------------------------------------------------ geometry

  function px(v) { return Math.round(v) + 'px'; }
  function measure() {
    var rem = parseFloat(window.getComputedStyle(document.documentElement, null).fontSize) || 16;
    var W = (document.getElementById('os') || document.body).clientWidth || window.innerWidth;
    var H = (document.getElementById('os') || document.body).clientHeight || window.innerHeight;
    var big = U.hasClass(document.body, 'a-big');
    var scale = S.get('textScale', 1) || 1;
    var keyH = ({ compact: 2.45, normal: 2.75, tall: 3.1 }[conf('size', 'normal')] || 2.75) * rem * (big ? 1.12 : 1);
    var sugH = (big ? 3.1 : 2.6) * rem;
    var g = Math.max(4, Math.round(0.3 * rem));
    // the outer margins are whole pixels and the same on both sides
    if ((W - 9 * g) % 2) g += 1;
    var u = Math.floor((W - 11 * g) / 10);
    if ((u + g) % 2) u -= 1;
    var M = (W - 10 * u - 9 * g) / 2;
    // it fits in 46% of the screen: shorter keys first, then tighter gaps,
    // smaller text only as a last resort
    var cap = Math.round(H * 0.46);
    function total() { return 2 + sugH + 2 * M + 4 * keyH + 3 * g; }
    // keys and the suggestion bar shrink together (never below the 100%-text
    // key height), so the bar is never taller than a key
    var floor = 2.2 * rem / scale;
    if (total() > cap) {
      var f = (cap - 2 - 2 * M - 3 * g) / (sugH + 4 * keyH);
      keyH = Math.max(floor, keyH * f);
      sugH = Math.max(floor, Math.min(keyH, sugH * f));
    }
    if (total() > cap) { g = Math.max(4, g - 2); M = (W - 10 * u - 9 * g) / 2; }
    keyH = Math.round(keyH); sugH = Math.round(sugH);
    // rounding may have added a pixel or two: take them back, keys first
    var low = Math.ceil(floor);
    while (Math.round(total()) > cap && (keyH > low || sugH > low)) {
      if (keyH > low && keyH >= sugH) keyH -= 1; else sugH -= 1;
    }
    var font = Math.min(1.15 * rem, keyH / 1.9);
    return { rem: rem, W: W, H: H, g: g, u: u, M: M, keyH: keyH, sugH: sugH, font: font, height: Math.round(total()) };
  }

  // ------------------------------------------------------------ building

  function build() {
    root = h('div', { id: 'kbd', cls: 'kbd hidden', 'aria-label': 'Keyboard' });
    sugBar = h('div', { cls: 'kb-sug' });
    keysBox = h('div', { cls: 'kb-keys' });
    root.appendChild(sugBar);
    root.appendChild(keysBox);
    caretEl = h('div', { cls: 'kb-caret' });
    caretEl.style.display = 'none';
    document.body.appendChild(caretEl);
    (document.getElementById('os') || document.body).appendChild(root);
    // presses: on the way down the key inverts (and the field keeps focus),
    // on the way up it types; held, it offers accents (⌫ deletes words).
    // The mouse's moves and its lift are heard on the whole page (hear): the
    // Kindle sends mouse events only and its web engine has no mouseleave, so
    // a finger that slid off ⌫ left it deleting word after word with nobody
    // touching it, off Shift the capitals locked, off a letter its accents
    // open (seen on the Kindle, 2026-12-23).
    root.addEventListener('touchstart', function (e) { down(e, e.touches[0]); }, false);
    root.addEventListener('touchmove', function (e) { moveOff(e.touches[0]); }, false);
    root.addEventListener('touchend', function (e) { up(e, e.changedTouches && e.changedTouches[0]); }, false);
    root.addEventListener('touchcancel', function () { cancel(); }, false);
    root.addEventListener('mousedown', function (e) { if (e.button === 0) { hear(true); down(e, e); } }, false);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); }, false);
  }

  function keyOf(node) {
    for (var n = node; n && n !== root; n = n.parentNode) if (n.kbKey) return n;
    return null;
  }

  // A key: {t: 'char'|'shift'|'back'|'page'|'space'|'enter'|'left'|'right'|'hide'|'sug', v}
  // flat: no border (the suggestion bar), so the text centres on the full height
  function makeKey(k, x, y, w, hgt, cls, label, aria, flat) {
    var el = h('div', { cls: 'kb-k' + (cls ? ' ' + cls : ''), role: 'button', 'aria-label': aria });
    el.style.left = px(x); el.style.top = px(y); el.style.width = px(w); el.style.height = px(hgt);
    // Bookerly sits low in its line (os.css, .f-serif): the room goes below
    // (Mono stands high in it: how much, its font says)
    var low = !geo ? 0 : U.hasClass(document.body, 'f-serif') ? Math.round(0.12 * geo.rem) : U.hasClass(document.body, 'f-mono') ? monoLow(cls || '', flat ? hgt : hgt - 4) : 0;
    el.style.lineHeight = px((flat ? hgt : hgt - 4) - low);
    if (label && label.charAt(0) === '<') el.innerHTML = label; else el.textContent = label || '';
    el.kbKey = k;
    // a tap that comes on its own (no press before it: the Self-test, an
    // accessibility tool) still types
    ui.tap(el, function () { if (Date.now() - lastPointer > 500) activate(el); });
    return el;
  }

  // each kind of key has letters of its own size (os.css)
  function monoLow(cls, line) {
    var size = /\bspace\b/.test(cls) ? 0.8 : /\bword\b/.test(cls) ? 0.85 : /\bkb-w\b/.test(cls) ? 1 : geo.font / geo.rem;
    return Math.round(2 * KOS.ui.lowPx(geo.rem, size, /\b(space|kb-w)\b/.test(cls) ? 400 : 700, line));
  }

  function renderSug() {
    ui.clear(sugBar);
    sugBar.style.height = px(geo.sugH);
    sugCells = [];
    var M = geo.M, bw = Math.round(2.5 * geo.rem), hgt = geo.sugH;
    var icon = function (n) { return KOS.icon(n); };
    sugBar.appendChild(makeKey({ t: 'left' }, M, 0, bw, hgt, 'kb-ic', icon('back'), 'Move left', true));
    sugBar.appendChild(makeKey({ t: 'right' }, M + bw, 0, bw, hgt, 'kb-ic', icon('forward'), 'Move right', true));
    sugBar.appendChild(makeKey({ t: 'hide' }, geo.W - M - bw, 0, bw, hgt, 'kb-ic', icon('kbd-hide'), 'Hide the keyboard', true));
    // three equal word cells between the arrows and Hide
    var x0 = M + 2 * bw, x1 = geo.W - M - bw, cw = Math.floor((x1 - x0) / 3), pad = Math.round((x1 - x0 - 3 * cw) / 2);
    for (var i = 0; i < 3; i++) {
      var c = makeKey({ t: 'sug', i: i }, x0 + pad + i * cw, 0, cw, hgt, 'kb-w' + (i ? '' : ' first'), '', 'Suggestion ' + (i + 1), true);
      sugCells.push(c);
      sugBar.appendChild(c);
    }
    paintSug(true);
  }

  function renderKeys() {
    ui.clear(keysBox);
    closePopup();
    letterCells = []; shiftCell = null;
    var chars = [], g = geo.g, M = geo.M, kh = geo.keyH, u = geo.u;
    keysBox.style.height = px(2 * M + 4 * kh + 3 * g);
    var rows = page === 'abc' ? (LETTERS[conf('layout', 'qwerty')] || LETTERS.qwerty) : page === '123' ? NUM : SYM;
    var kind = target ? target.kind : { type: 'text' };
    function y(r) { return M + r * (kh + g); }
    function charKey(ch, x, r, w) {
      var label = page === 'abc' && shift ? ch.toUpperCase() : ch;
      var el = makeKey({ t: 'char', v: ch }, x, y(r), w, kh, '', label, ch === ' ' ? 'Space' : 'Key ' + ch);
      el.style.fontSize = px(geo.font);
      if (page === 'abc' && /[a-z]/.test(ch)) letterCells.push(el);
      chars.push(el);
      keysBox.appendChild(el);
    }
    function fnKey(k, x, r, w, cls, label, aria) {
      var el = makeKey(k, x, y(r), w, kh, 'fn' + (cls ? ' ' + cls : ''), label, aria);
      keysBox.appendChild(el);
      return el;
    }
    // rows 1 and 2: letters (row 2 of QWERTY is set in by half a key)
    for (var r = 0; r < 2; r++) {
      var row = rows[r], x = M + (row.length === 9 ? (u + g) / 2 : 0);
      for (var i = 0; i < row.length; i++) { charKey(row.charAt(i), x, r, u); x += u + g; }
    }
    // row 3: Shift (or #+= / 123) · keys · ⌫
    var side = (3 * u + g) / 2, row3 = rows[2], n3 = row3.length;
    var kwid = n3 === 7 ? u : Math.round(1.4 * u + 0.4 * g);
    if (n3 !== 7 && (kwid - g) % 2) kwid -= 1;
    var mid = n3 * kwid + (n3 - 1) * g, left = (10 * u + 9 * g - mid - 2 * g) / 2;
    var lw = Math.ceil(left), rw = Math.floor(left);
    if (page === 'abc') {
      shiftCell = fnKey({ t: 'shift' }, M, 2, lw, '', '', 'Shift');
      paintShift();
    } else {
      fnKey({ t: 'page', v: page === '123' ? 'sym' : '123' }, M, 2, lw, 'word', page === '123' ? '#+=' : '123', page === '123' ? 'More symbols' : 'Numbers');
    }
    var x3 = M + lw + g;
    for (var j = 0; j < n3; j++) { charKey(row3.charAt(j), x3, 2, kwid); x3 += kwid + g; }
    fnKey({ t: 'back' }, x3, 2, rw, 'kb-ic', KOS.icon('backspace'), 'Delete');
    // row 4: 123/ABC · , (or @, /) · space · . · Enter; the number pages
    // have . and , in row 3, so their space bar takes the room
    var fw = side, x4 = M;
    fnKey({ t: 'page', v: page === 'abc' ? '123' : 'abc' }, x4, 3, fw, 'word', page === 'abc' ? '123' : 'ABC', page === 'abc' ? 'Numbers and symbols' : 'Letters');
    x4 += fw + g;
    var spw = 7 * u + 6 * g;
    if (page === 'abc') {
      var second = kind.type === 'email' ? '@' : kind.type === 'url' ? '/' : ',';
      charKey(second, x4, 3, u); x4 += u + g;
      spw = 5 * u + 4 * g;
    }
    var sp = makeKey({ t: 'space' }, x4, y(3), spw, kh, 'space', 'space', 'Space');
    keysBox.appendChild(sp);
    x4 += spw + g;
    if (page === 'abc') { charKey('.', x4, 3, u); x4 += u + g; }
    fnKey({ t: 'enter' }, x4, 3, fw, 'op kb-ic', KOS.icon('enter'), kind.multiline ? 'New line' : 'Enter');
    centreKeys(chars);
  }

  // Each character in the middle of its key by its ink: an r, f, k or l leaves
  // more room on its left and stood 2 px to the right at 140% (measured on the
  // Kindle, 2026-12-22). A centred line moves by half its indent. Brackets and
  // the @ hang below the line: they go up until they stand as the digits do.
  function centreKeys(cells) {
    if (!cells.length) return;
    var cs = window.getComputedStyle(cells[0]);
    if (!cs.fontSize) return; // not on the page yet
    var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    U.each(cells, function (c) { var m = c.textContent === ' ' ? 0 : ui.inkShift(font, c.textContent); c.style.textIndent = m ? 2 * m + 'px' : '';
      if (c.kbLine === undefined) c.kbLine = parseFloat(c.style.lineHeight);
      c.style.lineHeight = px(Math.round(c.kbLine - (/^[()\[\]{}@$|\\\/\u00A3\u20AC\u00A7]$/.test(c.textContent) ? 2 * ui.inkLift(font, c.textContent) : 0)));
    });
    ui.saveInk();
  }

  function render() {
    if (!root) build();
    geo = measure();
    root.style.height = px(geo.height);
    renderSug();
    renderKeys();
  }

  function paintShift() {
    if (!shiftCell) return;
    shiftCell.innerHTML = KOS.icon(shift === 2 ? 'shift-lock' : 'shift');
    shiftCell.className = 'kb-k fn kb-ic' + (shift ? ' on' : '');
    shiftCell.setAttribute('aria-label', shift === 2 ? 'Caps lock' : 'Shift');
  }
  function setShift(v) {
    if (v === shift) return;
    var was = shift;
    shift = v;
    paintShift();
    // only the letters' case changes: rewrite their text, nothing else
    if (!!was !== !!v) { U.each(letterCells, function (c) { c.textContent = v ? c.kbKey.v.toUpperCase() : c.kbKey.v; }); centreKeys(letterCells); }
  }

  // ------------------------------------------------------------ suggestions

  var SMALLER = [0.9, 0.8, 0.72, 0.65];
  function paintSug(force) {
    var words = [];
    if (target && target.kind.suggest && conf('suggest', true)) words = kb.suggest(wordBefore(target.before()));
    if (!force && words.join('\n') === sugWords.join('\n')) return;
    sugWords = words;
    U.each(sugCells, function (c, i) {
      c.textContent = words[i] || '';
      c.style.fontSize = '';
      U.toggleClass(c, 'kb-none', !words[i]);
      c.setAttribute('aria-label', words[i] ? 'Suggestion ' + words[i] : 'Suggestion ' + (i + 1));
    });
    // a word too long for its third of the bar ("weekend" at the largest text): smaller
    // letters before it is cut (an ellipsis in a suggestion hides what a tap would write),
    // and all three in the same ones, so that the bar stays one line of one size
    function cut(c) { return c.scrollWidth > c.clientWidth; }
    function size(rem) { U.each(sugCells, function (c) { c.style.fontSize = rem; }); }
    for (var s = 0; s < SMALLER.length && sugCells.some(cut); s++) size(SMALLER[s] + 'rem');
  }

  function autoCaps() {
    if (!target || page !== 'abc' || shift === 2) return;
    var want = target.kind.autocap && conf('autoCaps', true) && /(^|[.!?]\s+|\n\s*)$/.test(target.before());
    setShift(want ? 1 : 0);
  }

  // ------------------------------------------------------------ pressing

  var pressed = null, held = false, slid = false, holdTimer = null, repeatTimer = null, lastPointer = 0, sx = 0, sy = 0;
  var typedAt = 0, SLIP = 300; // ms after a letter in which Hide or an arrow, just above the top row, is a slip
  function mouseMoved(e) { moveOff(e); }
  function mouseUp(e) { hear(false); up(e, e); }
  function hear(on) {
    document.removeEventListener('mousemove', mouseMoved, true);
    document.removeEventListener('mouseup', mouseUp, true);
    if (!on) return;
    document.addEventListener('mousemove', mouseMoved, true);
    document.addEventListener('mouseup', mouseUp, true);
  }
  function down(e, pt) {
    e.preventDefault(); // the field keeps focus (and the Kindle no scrolling)
    lastPointer = Date.now();
    if (pt && ui.secondTap(pt)) return; // a field tapped twice: the keys came under the finger
    var el = keyOf(e.target);
    if (popup && (!el || el.parentNode !== popup)) { closePopup(); pressed = null; return; }
    if (!el) return;
    if (/^(hide|left|right)$/.test(el.kbKey.t) && lastPointer - typedAt < SLIP) return;
    pressed = el; held = slid = false;
    sx = pt ? pt.clientX : 0; sy = pt ? pt.clientY : 0;
    U.addClass(el, 'down');
    clearTimeout(holdTimer);
    holdTimer = setTimeout(onHold, 450);
  }
  function moveOff(pt) {
    if (!pressed || !pt) return;
    if (slid || Math.abs(pt.clientX - sx) <= 24 && Math.abs(pt.clientY - sy) <= 24) return;
    slid = true; // no accents, no more words deleted
    clearTimeout(holdTimer); clearInterval(repeatTimer);
  }
  // A thumb in a hurry slides as it lifts: a letter or the space bar still
  // types if it lifts over the keyboard, any other key only over itself.
  function counts(el, pt) {
    if (!slid) return true;
    if (!pt) return false;
    var r = (/^(char|space)$/.test(el.kbKey.t) && el.parentNode !== popup ? root : el).getBoundingClientRect();
    return pt.clientX >= r.left && pt.clientX <= r.right && pt.clientY >= r.top && pt.clientY <= r.bottom;
  }
  function cancel() {
    clearTimeout(holdTimer); clearInterval(repeatTimer);
    if (pressed) U.removeClass(pressed, 'down');
    pressed = null;
    hear(false);
  }
  function up(e, pt) {
    e.preventDefault();
    lastPointer = Date.now();
    clearTimeout(holdTimer); clearInterval(repeatTimer);
    var el = pressed;
    pressed = null;
    if (!el) return;
    U.removeClass(el, 'down');
    if (!held && counts(el, pt)) activate(el);
    // The click the browser makes after a press is that press's for half a second (makeKey), counted
    // from when the key's own work is done, not from the lift: a field that searches as it is typed in
    // can take a Kindle longer than that, and the letter would be typed twice (found by reading the
    // guard after the Kindle's double taps, 28 Dec 2026; "the same with a letter whose own work takes
    // the page longer" in the Fingers suite).
    lastPointer = Date.now();
  }
  function onHold() {
    var el = pressed;
    if (!el) return;
    var k = el.kbKey;
    if (k.t === 'back') {
      held = true;
      act({ t: 'word' }, el);
      repeatTimer = setInterval(function () { act({ t: 'word' }, el); }, 350);
    } else if (k.t === 'shift') {
      held = true;
      setShift(2);
    } else if (k.t === 'char' && kb.alts(label(k)).length) {
      held = true;
      U.removeClass(el, 'down');
      pressed = null;
      openPopup(el);
    }
  }
  function label(k) { return page === 'abc' && shift ? k.v.toUpperCase() : k.v; }

  function openPopup(el) {
    closePopup();
    var alts = kb.alts(label(el.kbKey));
    var g = geo.g, w = geo.u, n = alts.length, kh = geo.keyH;
    var width = n * w + (n - 1) * g + 2 * g;
    var left = el.offsetLeft + el.offsetWidth / 2 - width / 2;
    left = Math.max(geo.M - g, Math.min(geo.W - geo.M + g - width, left));
    var top = el.offsetTop + keysBox.offsetTop - kh - 2 * g;
    popup = h('div', { cls: 'kb-pop' });
    popup.style.left = px(left); popup.style.top = px(Math.max(0, top));
    popup.style.width = px(width); popup.style.height = px(kh + 2 * g);
    U.each(alts, function (c, i) {
      var k = makeKey({ t: 'char', v: c, raw: true }, g + i * (w + g) - 2, g - 2, w, kh, '', c, 'Key ' + c);
      k.style.fontSize = px(geo.font);
      popup.appendChild(k);
    });
    root.appendChild(popup);
    centreKeys(popup.childNodes);
  }
  function closePopup() {
    if (popup && popup.parentNode) popup.parentNode.removeChild(popup);
    popup = null;
  }

  function activate(el) {
    var k = el.kbKey;
    if (popup && el.parentNode === popup) { closePopup(); type(k.v); return; }
    closePopup();
    act(k, el);
  }

  // what a key does
  function act(k, el) {
    if (!target) return;
    if (!target.alive()) { kb.hide(); return; }
    var t = k.t;
    if (t === 'char') return type(k.raw ? k.v : label(k), el);
    if (t === 'space') return type(' ', el);
    if (t === 'back' || t === 'word') edit(t === 'word' ? 'word' : 'back', null, null, el);
    else if (t === 'enter') {
      if (target.kind.multiline) learnBefore();
      edit('enter', null, null, el);
    } else if (t === 'left' || t === 'right') edit('move', t === 'left' ? -1 : 1, null, el);
    else if (t === 'hide') { kb.hide(); return; }
    else if (t === 'shift') {
      var now = Date.now();
      setShift(shift ? (shift === 1 && now - lastShiftTap < 400 ? 2 : 0) : 1);
      lastShiftTap = now;
      return;
    } else if (t === 'page') {
      page = k.v;
      shift = 0;
      renderKeys();
      if (page === 'abc') autoCaps();
      KOS.screen.changed(0.2);
      return;
    } else if (t === 'sug') {
      var w = sugWords[k.i];
      if (!w) return;
      var typed = wordBefore(target.before());
      edit('replace', typed.length, w + ' ', el);
      kb.learn(w);
    }
    after(el);
  }
  function learnBefore() {
    if (target && target.kind.suggest && conf('suggest', true)) kb.learn(wordBefore(target.before()));
  }
  function type(ch, el) {
    typedAt = Date.now();
    // a word ends: remember it
    if (!/[A-Za-zÀ-ɏ'’]/.test(ch)) learnBefore();
    edit('insert', ch, null, el);
    if (shift === 1 && page === 'abc') setShift(0);
    after(el);
  }
  function edit(op, a, b, el) {
    target.op(op, a, b);
    if (target.el) { drawCaret(); keepInView(); }
    fastRefresh(el);
  }
  function after() {
    autoCaps();
    paintSug();
  }

  // ------------------------------------------------------------ E-Ink refresh

  // On the Kindle, each press asks for a fast black-and-white (DU) refresh of
  // just the key, the suggestions and the field: one rectangle, in CSS px;
  // the kernel scales it to the panel.
  var pending = null, inFlight = false;
  kb.forceFast = false; // the Self-test checks the request in the simulator
  function fastRefresh(el) {
    if (!conf('fast', true) || !(KOS.screen.onKindle || kb.forceFast)) return;
    var rs = [];
    if (el && el.getBoundingClientRect) rs.push(el.getBoundingClientRect());
    if (sugBar) rs.push(sugBar.getBoundingClientRect());
    if (target) rs.push(target.rect());
    var x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    U.each(rs, function (r) { if (!r || !r.width) return; x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); });
    if (x1 < 0) return;
    if (pending) { x0 = Math.min(x0, pending.x); y0 = Math.min(y0, pending.y); x1 = Math.max(x1, pending.x + pending.w); y1 = Math.max(y1, pending.y + pending.h); }
    pending = { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0) };
    if (!inFlight) setTimeout(flushRefresh, 0); // after the browser has painted the change
  }
  function flushRefresh() {
    if (!pending || inFlight) return;
    var r = pending;
    pending = null;
    inFlight = true;
    KOS.post('/api/system/refresh', { mode: 'fast', x: r.x, y: r.y, w: r.w, h: r.h, vw: window.innerWidth, vh: window.innerHeight }, function () {
      inFlight = false;
      if (pending) flushRefresh();
    });
  }

  // ------------------------------------------------------------ the caret and the view

  var caretRel = null, drawnAt = '', scrolledTo = 0;
  // An app writes in the field too (Find empties its own after “wifi off”, a
  // checklist's Enter begins the next line): the caret stood where it had been
  function place() { try { return target.el.value.length + ' ' + target.el.selectionStart; } catch (e) { return ''; } }
  function followText() {
    if (!shown || !target || !target.el || place() === drawnAt) return;
    drawCaret(); paintSug(); autoCaps();
  }
  function drawCaret(still) {
    if (!target || !target.el || !caretEl) { if (caretEl) caretEl.style.display = 'none'; caretRel = null; return; }
    var box = F.drawCaret(target.el, caretEl, still);
    caretRel = null;
    drawnAt = place();
    if (!box) return;
    var r = target.el.getBoundingClientRect();
    caretRel = { x: box.left - r.left, y: box.top - r.top, h: box.height };
    clipCaret();
  }
  // the caret follows the page while it scrolls, without measuring again
  function followCaret() {
    if (!caretRel || !target || !target.el) return;
    var r = target.el.getBoundingClientRect();
    caretEl.style.left = px(r.left + caretRel.x);
    caretEl.style.top = px(r.top + caretRel.y);
    caretEl.style.display = 'block';
    clipCaret();
  }
  // The page has changed (ui.page's refreshPager): something above the field came or went, and the
  // field moved with nothing scrolled. The caret stood 88 px over "Pairing code" when "Look again"
  // came into the list above it (29 Dec 2026). A field pushed out of sight so comes back into view;
  // one that was scrolled away by hand stays there.
  kb.moved = function () {
    if (!shown || !caretRel || !target || !target.el || !document.body.contains(target.el)) return;
    var was = caretEl.style.display !== 'none', sc = scrollerOf(target.el), still = !sc || sc.scrollTop === scrolledTo;
    followCaret();
    if (was && still && caretEl.style.display === 'none') keepInView();
  };
  // hidden where the field is scrolled out of its page or under the keyboard
  function clipCaret() {
    var sc = scrollerOf(target.el), top = parseFloat(caretEl.style.top), bottom = top + caretRel.h;
    var vis = sc ? sc.getBoundingClientRect() : null;
    scrolledTo = sc ? sc.scrollTop : 0;
    var limit = root && shown ? root.getBoundingClientRect().top : 1e9;
    if ((vis && (bottom <= vis.top || top >= vis.bottom)) || top >= limit) caretEl.style.display = 'none';
  }
  function scrollerOf(el) {
    for (var n = el.parentNode; n && n !== document.body; n = n.parentNode) {
      if (n.nodeType !== 1) continue;
      var cs = window.getComputedStyle(n, null);
      if ((cs.overflowY === 'hidden' || cs.overflowY === 'auto' || cs.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
      if (n.id === 'view' || n.id === 'overlay') return null;
    }
    return null;
  }
  var spare = null;
  function noSpare() { if (spare) { spare.style.marginBottom = ''; spare = null; } }
  // the focused field (for a text area: the caret's line) stays in view
  function keepInView() {
    if (!target || !target.el) return;
    var el = target.el, sc = scrollerOf(el);
    if (!sc) return;
    var vis = sc.getBoundingClientRect(), r = el.getBoundingClientRect();
    var gap = Math.round(0.6 * (geo ? geo.rem : 16));
    var top = r.top, bottom = r.bottom;
    if (el.tagName === 'TEXTAREA' && caretRel && r.height > vis.height / 2) {
      top = r.top + caretRel.y - gap; bottom = r.top + caretRel.y + caretRel.h + gap;
    }
    var d = 0;
    if (bottom > vis.bottom - gap) d = bottom - (vis.bottom - gap);
    if (top - d < vis.top + gap) d = top - (vis.top + gap);
    var all = r.top - (vis.top + gap);
    if (el.tagName === 'TEXTAREA' && caretRel && r.height > vis.height / 2 && (Math.abs(d) >= 1 || all < -1)) {
      // a long text: from its beginning, where the caret's line is in view so
      // too; else from a line's own top (the title bar sliced the line above
      // the caret's in two, with the room below it empty; 2026-12-24)
      var pitch = el.kosRows ? el.kosRows.pitch : parseFloat(window.getComputedStyle(el, null).lineHeight) || 0;
      if (bottom - all <= vis.bottom - gap) d = all;
      else if (pitch > 4) {
        var line = caretRel.y + caretRel.h / 2 - pitch / 2, first = el.kosRows ? el.kosRows.top : 0;
        if (first) line = first + Math.round((line - first) / pitch) * pitch; // (exactly: the caret isn't quite in the middle of its line)
        var mid = r.top + line - d - vis.top; // the caret's line, from the page's top
        var over = mid - Math.floor(mid / pitch) * pitch; // what the top edge leaves of the line it cuts
        if (over > 2 && over < pitch - 2) d += d < 0 ? over - pitch : over; // up: the line above it whole; down: gone
      }
    }
    if (Math.abs(d) < 1) return;
    var to = Math.max(0, sc.scrollTop + Math.round(d)), most = sc.scrollHeight - sc.clientHeight;
    // (at the end of the page, for as long as the keys are up, the box has as
    // much more under it as brings a line's own top under the bar)
    if (el.kosRows && to > most) { spare = spare || el; el.style.marginBottom = px((parseFloat(el.style.marginBottom) || 0) + to - most); }
    sc.scrollTop = to;
    if (KOS.shell && KOS.shell.refreshTop) KOS.shell.refreshTop();
    followCaret();
  }

  // dialogs move up so they end above the keyboard (and come back after)
  function fitDialogs(on) {
    var ov = document.getElementById('overlay');
    if (!ov) return;
    var ds = ov.querySelectorAll('.dialog');
    var edge = Math.round(0.9 * (geo ? geo.rem : 16));
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      if (!on) {
        if (d.getAttribute('data-kb-rows')) { d.querySelector('textarea').rows = +d.getAttribute('data-kb-rows'); d.removeAttribute('data-kb-rows'); }
        if (d.getAttribute('data-kb-top') !== null) { d.style.top = d.getAttribute('data-kb-top'); d.style.bottom = d.getAttribute('data-kb-bottom'); d.removeAttribute('data-kb-top'); d.style.maxHeight = ''; d.scrollTop = 0; U.removeClass(d, 'tight'); U.removeClass(d, 'tighter'); }
        continue;
      }
      var H = ov.clientHeight;
      if (d.offsetTop >= edge && d.offsetTop + d.offsetHeight <= H - edge) continue;
      if (d.getAttribute('data-kb-top') === null) { d.setAttribute('data-kb-top', d.style.top); d.setAttribute('data-kb-bottom', d.style.bottom); }
      d.style.bottom = 'auto';
      // too tall: a field of several lines gives up lines first (it scrolls)
      var ta = d.querySelector('textarea');
      if (ta && !d.getAttribute('data-kb-rows') && d.offsetHeight > H - 2 * edge) {
        d.setAttribute('data-kb-rows', ta.rows);
        while (ta.rows > 2 && d.offsetHeight > H - 2 * edge) ta.rows--;
      }
      if (d.offsetHeight > H - 2 * edge) {
        U.addClass(d, 'tight');
        // still too tall: its end (the field and the buttons) is what is needed now
        edge = Math.round(edge * 0.4);
        if (d.offsetHeight > H - 2 * edge) U.addClass(d, 'tighter'); // no title: half a title is worse
        while (ta && ta.rows < +d.getAttribute('data-kb-rows')) { ta.rows++; if (d.offsetHeight > H - 2 * edge) { ta.rows--; break; } }
        if (d.offsetHeight > H - 2 * edge) { d.style.maxHeight = px(H - 2 * edge); d.scrollTop = d.scrollHeight; }
      }
      d.style.top = px(Math.max(edge, Math.min(d.offsetTop, H - d.offsetHeight - edge)));
    }
  }

  // a dialog has grown (ui.prompt says what is wrong)
  // (the field has moved with its dialog, and the caret with it)
  kb.fit = function () { if (shown) { fitDialogs(true); drawCaret(); } };

  function setGeometry(on) {
    var hpx = on ? root.offsetHeight : 0;
    var view = document.getElementById('view'), ov = document.getElementById('overlay');
    U.toggleClass(document.body, 'kb-on', on);
    if (view) { view.style.bottom = on ? px(hpx) : ''; ui.fitBoxes(view); }
    if (ov) ov.style.bottom = on ? px(hpx) : '';
    if (!on && KOS.shell && KOS.shell.fitBar) KOS.shell.fitBar(); // the bottom bar shows again
    setTimeout(function () { if (KOS.ui && KOS.ui.placeToast) KOS.ui.placeToast(); }, 0); // a message on show moves too
  }

  // ------------------------------------------------------------ showing

  function attach(t) {
    var same = target && t.el && target.el === t.el;
    if (!same) noSpare();
    target = t;
    if (!shown) {
      page = /^(number|tel|date)$/.test(t.kind.type) ? '123' : 'abc';
      shift = 0;
      render();
      U.removeClass(root, 'hidden');
      shown = true;
      ui.moved();
      setGeometry(true);
      if (KOS.shell && KOS.shell.refreshTop) KOS.shell.refreshTop();
      fitDialogs(true);
      changed();
      KOS.screen.changed(0.5);
    } else if (!same) {
      // another field: its own layout row and page
      var want = /^(number|tel|date)$/.test(t.kind.type) ? '123' : 'abc';
      page = want; shift = 0;
      renderKeys();
      fitDialogs(true);
    }
    autoCaps();
    paintSug();
    // after the app's own focus code has run (Notes sets the caret then). The capital and the
    // suggestions are looked at again there: on the Kindle a writing box that was given its text has
    // its cursor at 0 when the focus comes, so a note one goes on writing got a capital on its keys
    // until the next look at the field, up to 0.4 s later (28 Dec 2026)
    setTimeout(function () { if (target === t) { drawCaret(); keepInView(); autoCaps(); paintSug(); } }, 0);
  }

  /** Opens the keyboard on a field (the focus listener does this). */
  kb.show = function (el) {
    if (!kb.enabled() || !F.editable(el)) return;
    F.claim(el);
    attach(localTarget(el));
  };

  // Somebody is typing and the keys go (a dialog's OK, its page closed): the
  // next press or two were meant for keys, and the bottom bar is there now,
  // Home in it. For a moment presses where the keys were do nothing.
  var rest = null, REST = 500, eating = false;
  kb.resting = function (y) { return !shown && !!rest && Date.now() < rest.until && y >= rest.top; };
  function eat(e) {
    var pt = e.touches && e.touches.length ? e.touches[0] : e;
    if (e.type === 'mousedown' || e.type === 'touchstart') eating = kb.resting(pt.clientY || 0);
    if (!eating) return;
    e.preventDefault(); e.stopPropagation();
    if (e.type === 'click') eating = false;
  }
  U.each(['touchstart', 'touchend', 'mousedown', 'mouseup', 'click'], function (n) { document.addEventListener(n, eat, true); });

  /** Closes it; the field loses focus. */
  kb.hide = function () {
    clearTimeout(hideTimer); hideTimer = null;
    if (!shown) return;
    var t = target, now = Date.now();
    cancel();
    if (now - typedAt < 1500) rest = { until: now + REST, top: root.getBoundingClientRect().top };
    shown = false;
    target = null;
    closePopup();
    U.addClass(root, 'hidden');
    caretEl.style.display = 'none';
    caretRel = null;
    fitDialogs(false);
    noSpare();
    setGeometry(false);
    if (t) t.blur();
    if (KOS.shell && KOS.shell.refreshTop) KOS.shell.refreshTop();
    if (learned) KOS.kv('keyboard').put('learned', learned);
    changed();
    KOS.screen.changed(0.5);
  };

  /** Closes it when its field went away or lost focus. Moving from one
   *  field to another (Notes' [[ picker, a dialog's field) has a moment to
   *  land first, so the keyboard doesn't close and open again: two E-Ink
   *  redraws for nothing. */
  var hideTimer = null;
  kb.check = function () {
    if (!shown || !target) return;
    // A dialog opened over the page: the page's field is behind it, so the
    // keys go now. Before the waiting below: a tap on a date field takes the
    // focus off the title first, and the calendar was then measured in the
    // room above keys that were on their way out.
    if (target.el) {
      var ov = document.getElementById('overlay'), top = ov && ov.lastChild, in_ = document.activeElement;
      if (top && top.nodeType === 1 && !top.contains(target.el)) {
        if (in_ && top.contains(in_) && kb.enabled() && F.editable(in_)) kb.show(in_);
        else if (top.querySelector('input, textarea')) settle(); // it has a field of its own, which gets the focus in a moment
        else kb.hide();
        return;
      }
    }
    if (!target.alive()) return settle();
    drawCaret(true);
  };
  function settle() {
    if (hideTimer) return;
    hideTimer = setTimeout(function () {
      hideTimer = null;
      if (!shown || !target) return;
      var a = document.activeElement, ov = document.getElementById('overlay'), top = ov && ov.lastChild;
      if (a && a !== target.el && kb.enabled() && F.editable(a)) kb.show(a);
      else if (!target.alive() || target.el && top && top.nodeType === 1 && !top.contains(target.el)) kb.hide();
    }, 160);
  }

  // ------------------------------------------------------------ Store apps

  /** A message from a Store app's SDK: {op: 'open'|'state'|'close', kind, before}. */
  kb.remote = function (frame, msg) {
    if (!kb.enabled()) return;
    if (msg.op === 'open') {
      attach(remoteTarget(frame, msg));
    } else if (msg.op === 'state') {
      if (target && target.frame === frame) {
        target.text = String(msg.before || '');
        autoCaps();
        paintSug();
      }
    } else if (msg.op === 'close') {
      if (target && target.frame === frame) kb.hide();
    }
  };

  // ------------------------------------------------------------ watching the fields

  // how far a finger moves on a field before it is a swipe and no tap (2 mm)
  kb.SWIPE = 24;
  var pointerDown = false;
  function claimFrom(e) {
    var t = e.target;
    if (kb.enabled() && F.editable(t)) F.claim(t);
  }
  function init() {
    // every field made with ui.h is taken over as it's made, so the Kindle's
    // keyboard never gets a chance to open
    var origH = ui.h;
    ui.h = function (tag, attrs, children) {
      var el = origH(tag, attrs, children);
      if ((tag === 'input' || tag === 'textarea') && kb.enabled()) F.claim(el);
      return el;
    };
    h = ui.h;
    // fields focused from code
    U.each([window.HTMLInputElement, window.HTMLTextAreaElement], function (C) {
      if (!C || !C.prototype) return;
      var orig = C.prototype.focus;
      C.prototype.focus = function () {
        var mine = kb.enabled() && F.editable(this);
        if (mine) F.claim(this);
        var r = orig.apply(this, arguments);
        // no focus event comes while the window itself isn't focused
        if (mine && document.activeElement === this && (!target || target.el !== this)) kb.show(this);
        return r;
      };
    });
    var downAt = null, downOn = null, downInKb = false;
    // A finger that moves over a field scrolls, it doesn't write: the press gave
    // the field the focus, the keys came up and the page stood still (a swipe
    // over a journal entry, 2026-12-24). The page follows the finger by itself
    // (ui.pager); a box of its own with more lines than it shows (a chat's, a
    // dialog's) is moved here.
    var press = null, swipedAt = 0;
    function hold(t, pt) {
      var ta = t && t.tagName === 'TEXTAREA';
      press = !kb.enabled() || !F.editable(t) ? null : { el: t, from: document.activeElement, caret: F.caret(t), x: pt.clientX || 0, y: pt.clientY || 0, own: ta && t.scrollHeight > t.clientHeight + 4, top: t.scrollTop, dy: 0 };
    }
    function moving(e) {
      if (!press) return;
      var pt = e.touches && e.touches.length ? e.touches[0] : e, dy = (pt.clientY || 0) - press.y, dx = Math.abs((pt.clientX || 0) - press.x);
      if (!press.swiped && Math.abs(dy) <= dx && dx >= kb.SWIPE) { press.marks = true; return; } // along the line: marks its text
      // (a tap that slips marks nothing: the next letter would have replaced it)
      e.preventDefault();
      if (!press.swiped && Math.abs(dy) < kb.SWIPE) return;
      press.swiped = true;
      press.dy = dy;
      if (!press.own) return;
      e.stopPropagation();
      if (S.get('scrollMode', 'finger') !== 'pages') { press.el.scrollTop = press.top - dy; if (caretEl) caretEl.style.display = 'none'; }
    }
    function swiped(p) {
      swipedAt = Date.now();
      if (p.own) { // onto a whole line; page by page, on by as many as it shows
        var cs = window.getComputedStyle(p.el, null), lh = parseFloat(cs.lineHeight) || 20, y = p.el.scrollTop;
        if (S.get('scrollMode', 'finger') === 'pages') y += (p.dy < 0 ? 1 : -1) * Math.max(1, Math.floor((p.el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 2) / lh)) * lh;
        p.el.scrollTop = Math.round(y / lh) * lh;
      }
      // the cursor and the focus stay where they were
      try { if (typeof p.el.selectionStart === 'number') p.el.setSelectionRange(p.caret.s, p.caret.e); } catch (x) {}
      if (p.from === p.el) drawCaret(true);
      else if (p.from && F.editable(p.from) && document.body.contains(p.from)) p.from.focus();
      else p.el.blur();
    }
    function pressed(e) {
      pointerDown = true;
      claimFrom(e);
      var pt = e.touches && e.touches.length ? e.touches[0] : e;
      hold(e.target, pt);
      downAt = { x: pt.clientX || 0, y: pt.clientY || 0 };
      downOn = e.target;
      // decided now: Shift redraws its icon and 123 / ABC redraw every key,
      // so by the time the finger lifts the node it touched is gone from the
      // keyboard (on the real touchscreen that hid the keyboard)
      downInKb = !!(root && downOn && root.contains(downOn));
    }
    document.addEventListener('touchstart', pressed, true);
    document.addEventListener('mousedown', pressed, true);
    document.addEventListener('touchmove', moving, true);
    document.addEventListener('mousemove', moving, true);
    // (the Kindle's browser adds a turn of the wheel to every swipe)
    U.each(['mousewheel', 'wheel'], function (n) {
      document.addEventListener(n, function (e) {
        var t = e.target;
        if (t && t.tagName === 'TEXTAREA' && t.scrollHeight > t.clientHeight + 4 && (press || Date.now() - swipedAt < 600)) { e.preventDefault(); e.stopPropagation(); }
      }, true);
    });
    // the click that ends a swipe (on a field's label it would bring the keys)
    document.addEventListener('click', function (e) {
      if (Date.now() - swipedAt < 350) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    function released(e) {
      pointerDown = false;
      var held = press, one = held && !held.swiped && !held.marks && e.detail === 1 ? F.caret(held.el).s : -1;
      press = null;
      if (held && held.swiped) swiped(held);
      else if (held && kb.enabled() && document.activeElement === held.el && (!target || target.el !== held.el)) kb.show(held.el);
      var pt = e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e;
      var moved = !downAt || Math.abs((pt.clientX || 0) - downAt.x) > 10 || Math.abs((pt.clientY || 0) - downAt.y) > 10;
      var on = downOn, inKb = downInKb;
      downAt = downOn = null; downInKb = false;
      // after the tap has done its work: did a field get the focus, or was
      // it a tap somewhere else (not a drag to scroll)? Touch WebKit may
      // leave the field focused then, so the keyboard lets it go itself.
      setTimeout(function () {
        var a = document.activeElement;
        // (the page moved up for the keys, under the finger: that marked the text between)
        if (one >= 0 && a === held.el && F.caret(a).e > F.caret(a).s) { F.setCaret(a, one); drawCaret(); }
        if (kb.enabled() && a && F.editable(a) && (!target || target.el !== a)) { kb.show(a); return; }
        var outside = shown && target && on && !moved && !inKb && !(root && root.contains(on)) && on !== target.el && !(caretEl && on === caretEl);
        if (outside && target.el && a === target.el && !F.editable(on)) { try { target.el.blur(); } catch (x) {} }
        else if (outside && target.frame && on !== target.frame) { kb.hide(); return; }
        kb.check();
        followText();
      }, 40);
    }
    setInterval(followText, 400);
    document.addEventListener('touchend', released, true);
    document.addEventListener('mouseup', released, true);
    document.addEventListener('focus', function (e) {
      var t = e.target;
      if (!kb.enabled() || !t || !F.editable(t) || press && press.el === t) return; // (a press: a tap or a swipe? its end tells)
      kb.show(t);
    }, true);
    document.addEventListener('blur', function (e) {
      if (!target || e.target !== target.el || pointerDown) return;
      setTimeout(function () { kb.check(); }, 0);
    }, true);
    // the caret follows scrolling and taps inside the field
    document.addEventListener('scroll', function () { if (shown) followCaret(); }, true);
    document.addEventListener('click', function (e) {
      if (target && target.el && e.target === target.el) setTimeout(function () { drawCaret(); paintSug(); autoCaps(); }, 0);
    }, false);
    // another part of the app changed the text (an app clearing the field)
    document.addEventListener('input', function (e) {
      if (target && e.target === target.el) setTimeout(function () { if (target) { drawCaret(); paintSug(); } }, 0);
    }, false);
    // a hardware keyboard (the computer, in the simulator) types as well
    function hw(e) {
      if (!target || !target.el || e.target !== target.el) return;
      if (F.physical(target.el, e)) { drawCaret(); keepInView(); autoCaps(); paintSug(); }
    }
    document.addEventListener('keydown', hw, false);
    document.addEventListener('keypress', hw, false);
    window.addEventListener('resize', U.debounce(function () { if (shown) { render(); setGeometry(true); fitDialogs(true); drawCaret(); } }, 350), false);
    S.onChange(function (ch) {
      if ('keyboard' in ch || 'textScale' in ch || 'bigTargets' in ch || 'theme' in ch || 'font' in ch) {
        if (!kb.enabled()) {
          kb.hide();
          U.each(document.querySelectorAll('[data-kos-kbd]'), function (el) { F.release(el); });
        } else if (shown) {
          // once the shell has put the new size and font on the page: its own
          // listener comes after this one
          setTimeout(function () { if (shown) { render(); setGeometry(true); drawCaret(); } }, 0);
        }
      }
    });
  }
  init();
})(window.KOS);

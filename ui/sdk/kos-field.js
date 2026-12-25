/*
 * KindleOS text fields for the on-screen keyboard — kos-field.js
 *
 * Shared by the shell (ui/js/keyboard.js) and Store apps (the SDK loads it),
 * so a field edits the same way everywhere. A field the keyboard looks after
 * is made read-only (data-kos-kbd="1"): read-only fields never open the
 * Kindle's own keyboard, but they still take focus, a caret position and
 * key events. Since the browser draws no caret in them, this file draws one.
 *
 * KOSField.editable(el)          a text field the keyboard can type into
 * KOSField.claim(el) / release   take it over (read-only) / give it back
 * KOSField.kind(el)              {type, multiline, autocap, suggest}
 * KOSField.apply(el, op, a, b)   one edit, with the key events a person makes:
 *                                'insert' text | 'back' | 'del' | 'word' (delete
 *                                the word before the caret) | 'enter' |
 *                                'move' ±1 | 'home' | 'end' | 'replace' n text
 * KOSField.before(el)            the text just before the caret
 * KOSField.drawCaret(el, caret)  places the caret element (2px bar) on the
 *                                field, scrolling the field to show it
 * KOSField.physical(el, e)       a hardware key (keydown / keypress) typed
 *                                into a claimed field; true when handled
 *
 * ES5 only: the Kindle's browser is old WebKit.
 */
(function (window) {
  'use strict';
  if (window.KOSField) return;
  var F = window.KOSField = {};

  // types the keyboard types into; email, number and date can't report a
  // caret (selectionStart throws), so a claimed one becomes a text field and
  // remembers what it was for the keyboard's layout
  var TYPES = { text: 1, search: 1, url: 1, email: 1, password: 1, tel: 1, number: 1, date: 1 };
  var AS_TEXT = { email: 1, number: 1, date: 1 };

  function typeOf(el) {
    return (el.getAttribute('data-kos-type') || el.getAttribute('type') || 'text').toLowerCase();
  }

  F.editable = function (el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'INPUT') { if (!TYPES[typeOf(el)]) return false; }
    else if (el.tagName !== 'TEXTAREA') return false;
    if (el.disabled || el.getAttribute('data-kbd') === 'off') return false;
    // read-only on purpose (not ours) stays read-only
    if (el.readOnly && !el.getAttribute('data-kos-kbd')) return false;
    return true;
  };

  F.claimed = function (el) { return !!(el && el.getAttribute && el.getAttribute('data-kos-kbd')); };

  F.claim = function (el) {
    if (!F.editable(el) || F.claimed(el)) return;
    el.setAttribute('data-kos-kbd', '1');
    var t = typeOf(el);
    if (el.tagName === 'INPUT' && AS_TEXT[t]) {
      var v = el.value;
      el.setAttribute('data-kos-type', t);
      try { el.type = 'text'; } catch (e) {}
      el.value = v;
    }
    el.readOnly = true;
  };

  F.release = function (el) {
    if (!F.claimed(el)) return;
    el.removeAttribute('data-kos-kbd');
    el.readOnly = false;
    var t = el.getAttribute('data-kos-type');
    if (t) {
      var v = el.value;
      el.removeAttribute('data-kos-type');
      try { el.type = t; } catch (e) {}
      el.value = v;
    }
  };

  /** What the keyboard should offer for this field. */
  F.kind = function (el) {
    var t = typeOf(el), multi = el.tagName === 'TEXTAREA';
    if (multi) t = 'text';
    var capAttr = (el.getAttribute('autocapitalize') || '').toLowerCase();
    // a search box (type search, or the OS's .search wrapper) starts in lower case
    var box = el.parentNode && el.parentNode.className;
    if (t === 'text' && typeof box === 'string' && /(^| )search( |$)/.test(box)) t = 'search';
    var plain = t === 'text' || t === 'search';
    return {
      type: t,
      multiline: multi,
      autocap: t === 'text' && capAttr !== 'off' && capAttr !== 'none',
      suggest: plain && el.getAttribute('data-kbd-suggest') !== 'off'
    };
  };

  // ------------------------------------------------------------ the caret

  function hasSel(el) {
    try { return typeof el.selectionStart === 'number'; } catch (e) { return false; }
  }
  F.caret = function (el) {
    var n = el.value.length;
    if (hasSel(el)) {
      try {
        var s = Math.min(el.selectionStart, n), e = Math.min(el.selectionEnd, n);
        return { s: Math.min(s, e), e: Math.max(s, e) };
      } catch (x) {}
    }
    var c = typeof el._kosCaret === 'number' ? Math.min(el._kosCaret, n) : n;
    return { s: c, e: c };
  };
  F.setCaret = function (el, s) {
    s = Math.max(0, Math.min(el.value.length, s));
    el._kosCaret = s;
    if (hasSel(el)) try { el.setSelectionRange(s, s); } catch (e) {}
  };

  F.before = function (el) {
    var c = F.caret(el);
    return el.value.slice(Math.max(0, c.s - 60), c.s);
  };

  // ------------------------------------------------------------ editing

  function fire(el, type) {
    var e = el.ownerDocument.createEvent('HTMLEvents');
    e.initEvent(type, true, true);
    el.dispatchEvent(e);
    return e;
  }
  // A plain event carrying keyCode/which/key: what old WebKit lets us make,
  // and what the apps read (keydown 13 = Enter).
  function key(el, type, code, ch) {
    var e = el.ownerDocument.createEvent('Events');
    e.initEvent(type, true, true);
    e.keyCode = code; e.which = code; e.key = ch || '';
    e.kosKeyboard = true;
    el.dispatchEvent(e);
    return e;
  }
  function codeOf(text) {
    if (text.length !== 1) return 0;
    var c = text.toUpperCase().charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 32 ? c : 0;
  }
  function maxLen(el) {
    var m = el.maxLength;
    return typeof m === 'number' && m >= 0 && m < 524288 ? m : -1;
  }
  function isLow(c) { return c >= 0xdc00 && c <= 0xdfff; }

  // the edit itself: returns false when it changed nothing
  var edits = {
    insert: function (el, text) {
      if (el.tagName === 'INPUT') text = String(text).replace(/[\r\n]+/g, ' ');
      var c = F.caret(el), v = el.value, ml = maxLen(el);
      if (ml >= 0) text = text.slice(0, Math.max(0, ml - (v.length - (c.e - c.s))));
      if (!text && c.s === c.e) return false;
      el.value = v.slice(0, c.s) + text + v.slice(c.e);
      F.setCaret(el, c.s + text.length);
      return true;
    },
    back: function (el) {
      var c = F.caret(el), v = el.value;
      if (c.s !== c.e) { el.value = v.slice(0, c.s) + v.slice(c.e); F.setCaret(el, c.s); return true; }
      if (!c.s) return false;
      var n = c.s > 1 && isLow(v.charCodeAt(c.s - 1)) ? 2 : 1;
      el.value = v.slice(0, c.s - n) + v.slice(c.s);
      F.setCaret(el, c.s - n);
      return true;
    },
    del: function (el) {
      var c = F.caret(el), v = el.value;
      if (c.s !== c.e) return edits.back(el);
      if (c.s >= v.length) return false;
      var n = isLow(v.charCodeAt(c.s + 1)) ? 2 : 1;
      el.value = v.slice(0, c.s) + v.slice(c.s + n);
      F.setCaret(el, c.s);
      return true;
    },
    // the word before the caret, and the spaces after it
    word: function (el) {
      var c = F.caret(el), v = el.value;
      if (c.s !== c.e) return edits.back(el);
      if (!c.s) return false;
      var m = /(\S+\s*|\s+)$/.exec(v.slice(0, c.s));
      var n = m ? m[0].length : 1;
      el.value = v.slice(0, c.s - n) + v.slice(c.s);
      F.setCaret(el, c.s - n);
      return true;
    },
    replace: function (el, n, text) {
      var c = F.caret(el), v = el.value;
      n = Math.max(0, Math.min(n || 0, c.s));
      var ml = maxLen(el); // a suggested word stays inside the field's limit too
      if (ml >= 0) text = text.slice(0, Math.max(0, ml - (v.length - n - (c.e - c.s))));
      el.value = v.slice(0, c.s - n) + text + v.slice(c.e);
      F.setCaret(el, c.s - n + text.length);
      return true;
    },
    move: function (el, d) {
      var c = F.caret(el), v = el.value, to = d < 0 ? (c.s !== c.e ? c.s : c.s - 1) : (c.s !== c.e ? c.e : c.s + 1);
      if (d < 0 && to > 0 && isLow(v.charCodeAt(to))) to--;
      if (d > 0 && isLow(v.charCodeAt(to))) to++;
      to = Math.max(0, Math.min(v.length, to));
      if (to === c.s && c.s === c.e) return false;
      F.setCaret(el, to);
      return 'caret';
    },
    home: function (el) {
      var c = F.caret(el), i = el.tagName === 'TEXTAREA' ? el.value.lastIndexOf('\n', c.s - 1) + 1 : 0;
      F.setCaret(el, i); return 'caret';
    },
    end: function (el) {
      var c = F.caret(el), v = el.value, i = el.tagName === 'TEXTAREA' ? v.indexOf('\n', c.e) : -1;
      F.setCaret(el, i < 0 ? v.length : i); return 'caret';
    }
  };

  var CODES = { back: 8, del: 46, word: 8, move: 0, home: 36, end: 35, enter: 13 };

  /**
   * One edit as a person makes it: keydown (an app may cancel it), the change,
   * input, keyup. Enter in a one-line field is only the key events (apps
   * listen for keydown 13); in a text area it adds a line.
   */
  F.apply = function (el, op, a, b) {
    var code, ch = '';
    if (op === 'insert') { code = codeOf(a); ch = a; }
    else if (op === 'replace') { code = 0; }
    else if (op === 'move') code = a < 0 ? 37 : 39;
    else code = CODES[op] || 0;
    var down = key(el, 'keydown', code, op === 'enter' ? 'Enter' : ch);
    var changed = false;
    if (!down.defaultPrevented && down.returnValue !== false) {
      if (op === 'enter') changed = el.tagName === 'TEXTAREA' ? edits.insert(el, '\n') : false;
      else if (edits[op]) changed = edits[op](el, a, b);
    }
    if (changed === true) fire(el, 'input');
    key(el, 'keyup', code, op === 'enter' ? 'Enter' : ch);
    return changed;
  };

  /** A key from a hardware keyboard (or the computer, in the simulator). */
  F.physical = function (el, e) {
    if (e.kosKeyboard || e.isTrusted === false || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.type === 'keypress') {
      var cc = e.charCode || e.which || 0;
      if (cc < 32 || cc === 127) return false;
      if (edits.insert(el, String.fromCharCode(cc))) fire(el, 'input');
      e.preventDefault();
      return true;
    }
    if (e.type !== 'keydown' || e.defaultPrevented) return false;
    var ops = { 8: 'back', 46: 'del', 37: -1, 39: 1, 36: 'home', 35: 'end' };
    var op = ops[e.keyCode];
    if (e.keyCode === 13) {
      if (el.tagName !== 'TEXTAREA') return false;
      if (edits.insert(el, '\n')) fire(el, 'input');
      e.preventDefault();
      return true;
    }
    if (!op) return false;
    var r = typeof op === 'number' ? edits.move(el, op) : edits[op](el);
    if (r === true) fire(el, 'input');
    e.preventDefault();
    return true;
  };

  // ------------------------------------------------------------ drawing the caret

  var COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'letterSpacing', 'wordSpacing',
    'lineHeight', 'textTransform', 'textIndent', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'];

  /** Where the caret sits inside the field, before scrolling: {x, y, h} in px. */
  F.caretAt = function (el, pos) {
    var doc = el.ownerDocument, cs = doc.defaultView.getComputedStyle(el, null);
    var m = doc.createElement('div'), st = m.style, ta = el.tagName === 'TEXTAREA';
    for (var i = 0; i < COPY.length; i++) st[COPY[i]] = cs[COPY[i]];
    st.position = 'absolute'; st.visibility = 'hidden'; st.left = '-9999px'; st.top = '0';
    st.borderStyle = 'solid'; st.overflow = 'hidden'; st.height = 'auto';
    st.webkitBoxSizing = st.boxSizing = 'border-box';
    if (ta) {
      st.whiteSpace = 'pre-wrap'; st.wordWrap = 'break-word';
      var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
      st.width = (el.clientWidth + bl + br) + 'px';
    } else {
      st.whiteSpace = 'pre'; st.width = 'auto';
    }
    var v = el.value;
    if (typeOf(el) === 'password') v = v.replace(/[\s\S]/g, '•');
    m.appendChild(doc.createTextNode(v.slice(0, pos)));
    var mk = doc.createElement('span');
    // the rest of the text keeps the wrapping true; an empty end still needs a box
    mk.appendChild(doc.createTextNode(v.slice(pos, pos + 1) === '\n' || pos >= v.length ? '​' : v.slice(pos)));
    m.appendChild(mk);
    doc.body.appendChild(m);
    var out = { x: mk.offsetLeft, y: mk.offsetTop, h: 0, end: mk.offsetLeft + mk.offsetWidth };
    // the line's height: one line of the field's font
    var probe = doc.createElement('span');
    probe.appendChild(doc.createTextNode('Ag'));
    m.appendChild(probe);
    out.h = probe.offsetHeight || parseFloat(cs.fontSize) * 1.2;
    if (mk.offsetHeight && mk.offsetHeight < out.h * 1.5) out.h = mk.offsetHeight;
    doc.body.removeChild(m);
    return out;
  };

  /**
   * Puts the caret (an absolutely positioned element in the field's document,
   * whose offset parent is the body) on the field, scrolling a long field so
   * the caret shows. Returns its box {left, top, height} or null when the
   * field isn't on screen.
   */
  // still: where it is now, without bringing it into view (the text was moved)
  F.drawCaret = function (el, caret, still) {
    var doc = el.ownerDocument, win = doc.defaultView;
    if (!doc.body.contains(el) || !el.offsetWidth) { caret.style.display = 'none'; return null; }
    var c = F.caret(el), at = F.caretAt(el, c.e);
    var cs = win.getComputedStyle(el, null);
    var pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
    var pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    var bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
    if (el.tagName === 'TEXTAREA') {
      if (!still && at.y + at.h > el.scrollTop + el.clientHeight - pb + bt) el.scrollTop = at.y + at.h - el.clientHeight + pb - bt;
      if (!still && at.y < el.scrollTop + pt + bt) el.scrollTop = Math.max(0, at.y - pt - bt);
    } else {
      var right = el.clientWidth - pr + bl;
      // a number on the right of its line: the text starts further in
      var room = right - at.end;
      if (room > 0 && /right|end|center/.test(cs.textAlign)) at.x += /center/.test(cs.textAlign) ? room / 2 : room;
      if (at.x - el.scrollLeft > right - 2) el.scrollLeft = at.x - right + 2;
      if (at.x - el.scrollLeft < pl + bl) el.scrollLeft = Math.max(0, at.x - pl - bl);
    }
    var r = el.getBoundingClientRect();
    var sx = win.pageXOffset || 0, sy = win.pageYOffset || 0;
    var left = Math.round(r.left + at.x - el.scrollLeft + sx - 1);
    var top = Math.round(r.top + at.y - el.scrollTop + sy);
    var hgt = Math.round(at.h);
    // outside the field's visible box (scrolled away): don't draw it
    if (top + hgt < r.top + sy || top > r.bottom + sy) { caret.style.display = 'none'; return null; }
    caret.style.left = left + 'px';
    caret.style.top = top + 'px';
    caret.style.height = hgt + 'px';
    caret.style.display = 'block';
    return { left: left - sx, top: top - sy, height: hgt };
  };
})(window);

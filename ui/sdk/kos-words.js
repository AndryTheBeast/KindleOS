/*
 * KindleOS held words — kos-words.js
 *
 * Finding, marking and stretching words in a text: shared by the shell
 * (ui.words in ui/js/ui.js) and Store apps (the SDK loads it), so holding a
 * word does the same everywhere. It draws nothing: the shell draws the marks,
 * the handles and the panel over the page, or over the app's frame.
 *
 * KOSWords.at(s, i)              the word of s at place i, [from, to] or null
 * KOSWords.stretch(root)         a stretch of root's text:
 *   .word(x, y)                  sets it to the word at a point; false beside the text
 *   .move('a' | 'b', x, y)       one end to the word at a point; true when it moved
 *   .text()                      what it says (no hidden hyphens, a line per paragraph)
 *   .lines()                     where it's drawn: [{left, right, top, bottom}], one a line
 *   .near, .pick(from, to)       in scripts without spaces .word() takes one letter;
 *                                near.text is what's around it and near.at its place
 *                                there, pick() takes a part of near.text
 *   .wider()                     what .grow() would mark next: 'sentence', 'paragraph', 'word'
 *                                (the one first held, once there is nothing wider) or ''
 *   .grow()                      marks it: the sentence the marked words stand in, then
 *                                its paragraph, then the first word again
 *   .set(node, from, node, to)   and .range, the DOM range itself
 * KOSWords.follow(s, from, moved, done)
 *                                the finger that held the word draws it further
 *                                until it lifts
 * KOSWords.finder(s)             the same words elsewhere in root: {n, at, go(±1, foot)}
 * KOSWords.field(el, x, y)       a text field's words, or null: {s, empty, whole(),
 *                                all(), put(text), lay(), done()}
 *
 * ES5 only: the Kindle's browser is old WebKit.
 */
(function (window) {
  'use strict';
  if (window.KOSWords) return;
  var document = window.document, W = window.KOSWords = { over: null }; // over: what lies over the page and lets a question through

  // letters, digits and marks of any script are a word; spaces and punctuation aren't
  var NOT_WORD = /[\u0000-\u0026\u0028-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u00A9\u00AB\u00AC\u00AE-\u00B1\u00B4\u00B6-\u00B8\u00BB\u00BF\u00D7\u00F7\u0387\u0589\u05BE\u05C0\u05C3\u060C\u061B\u061F\u066A-\u066D\u06D4\u0964\u0965\u1361-\u1368\u2000-\u200B\u200E-\u2064\u2070-\u2BFF\u2E00-\u2E7F\u3000-\u3004\u3008-\u3020\u3030\u303D-\u303F\u30FB\uD800-\uDFFF\uFE10-\uFE6F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65\uFFE0-\uFFFF]/;
  /** Scripts written without spaces between the words. */
  W.noSpaces = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/;
  function letter(s, i) { var ch = s.charAt(i); return !!ch && ch !== '\'' && !NOT_WORD.test(ch); }
  function inWord(s, i) {
    var ch = s.charAt(i);
    if (/['\u2019\u2010\u2011-]/.test(ch)) return letter(s, i - 1) && letter(s, i + 1); // don't, well-known
    return letter(s, i);
  }
  W.at = function (s, i) {
    var a = i, b = i;
    while (a > 0 && inWord(s, a - 1)) a--;
    while (inWord(s, b)) b++;
    return a === b ? null : [a, b];
  };

  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }
  function css(el) { return window.getComputedStyle(el); }
  function shown(n) { return n.parentNode.offsetWidth || n.parentNode.getClientRects().length; }

  // The place in root's text at a point of the screen: {n: the piece of text,
  // o: how far into it}, or null. The Kindle's WebKit has no caret in text
  // that can't be selected (null, seen there 2026-12-23), so it can be for the
  // length of the question.
  function caretAt(root, x, y) {
    if (!document.caretRangeFromPoint) return null;
    var over = W.over && W.over(), was = root.style.webkitUserSelect;
    root.style.webkitUserSelect = 'text';
    if (over) over.style.pointerEvents = 'none';
    var c = document.caretRangeFromPoint(x, y), n = c && c.startContainer;
    root.style.webkitUserSelect = was;
    if (over) over.style.pointerEvents = '';
    // its element: contains() says no to any piece of text on the Kindle
    return n && n.nodeType === 3 && root.contains(n.parentNode) ? { n: n, o: c.startOffset } : null;
  }
  // the part of the screen el shows in: itself, cut by whatever clips it
  function seen(el) {
    var b = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    for (var n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentNode) {
      if (n !== el && !/(auto|hidden|scroll)/.test(css(n).overflowY)) continue;
      var q = n.getBoundingClientRect();
      b.left = Math.max(b.left, q.left); b.top = Math.max(b.top, q.top);
      b.right = Math.min(b.right, q.right); b.bottom = Math.min(b.bottom, q.bottom);
    }
    return b;
  }
  // a range's boxes, one a line
  function linesOf(all, see) {
    var out = [], ok = [], i, b, l, mid;
    for (i = 0; i < all.length; i++) {
      b = all[i]; l = out[out.length - 1]; mid = (b.top + b.bottom) / 2;
      if (l && mid > l.top && mid < l.bottom) {
        l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right);
        l.top = Math.min(l.top, b.top); l.bottom = Math.max(l.bottom, b.bottom);
      } else out.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom });
    }
    for (i = 0; i < out.length; i++) if (out[i].bottom > see.top + 2 && out[i].top < see.bottom - 2) ok.push(out[i]);
    return ok;
  }

  // ---- sentences

  var ENDS = '.!?\u2026\u061F\u06D4\u0964\u0965\u1362\u3002\uFF01\uFF1F\uFF0E', WIDE = /[\u3002\uFF01\uFF1F\uFF0E]/;
  var SHUTS = '"\'\u2019\u201D\u00BB\u203A)]}\u300D\u300F\uFF09\u201C', OPENS = '"\'\u2018\u201C\u201E\u00AB\u2039([{\u00BF\u00A1\u300C\u300E\u2014\u2013-\u2022*_';
  // what ends with a dot and goes on: always, or before a number
  var SHORT = /^(mr|mrs|ms|dr|prof|st|sr|sra|jr|dra|srta|vs|cf|approx|dept|capt|lt|sgt|messrs|mme|mlle|bzw|bl|hr|fr|sig|pe)$/i, NUMBER = /^(no|nr|n|fig|figs|vol|vols|ch|chap|p|pp|art|cap|op|pt|sec|bk|c|ca|p\u00E1g|n\u00FAm|v)$/i;
  function has(set, ch) { return !!ch && set.indexOf(ch) >= 0; }
  // Does a sentence end with the mark at k? Then where the next one may begin, or 0.
  function endOf(t, k, stop) {
    var ch = t.charAt(k), e = k + 1, n, next, w, m;
    if (!has(ENDS, ch)) return 0;
    while (e < stop && (has(ENDS, t.charAt(e)) || has(SHUTS, t.charAt(e)))) e++;
    if (WIDE.test(ch)) return e; // no space needed
    // a note's number right behind it: [12], or a small 12
    m = /^((\[[^\]\s]{1,5}\])+|\d{1,3})(?=\s|$)/.exec(t.substr(e, 24));
    if (m && !/\d/.test(t.charAt(k - 1))) e += m[0].length;
    if (e >= stop) return stop;
    if (!/\s/.test(t.charAt(e))) return 0;
    for (n = e; n < stop && (/\s/.test(t.charAt(n)) || has(OPENS, t.charAt(n))); n++);
    next = t.charAt(n);
    if (n >= stop) return e;
    if (next.toLowerCase() === next && next.toUpperCase() !== next) return 0; // it goes on
    if (ch === '.' && !has(ENDS, t.charAt(k - 1))) {
      w = /([^\s([{"'\u2018\u201C\u201E\u00AB\u2014]*)$/.exec(t.slice(Math.max(0, k - 14), k))[1];
      if (/^[ap]\.m$/i.test(w)) return e;
      if (SHORT.test(w) || (/^\d/.test(next) && NUMBER.test(w))) return 0;
      if (/(^|\.)[^\s\d.]$/.test(w) && w.toUpperCase() !== w.toLowerCase() && !(w === 'I')) return 0; // J. R. R. Tolkien, U.S. ships, e.g. Rome
    }
    return e;
  }
  function trimmed(t, a, b) {
    var gone = /[\s\u00AD\u200B\uFEFF]/;
    while (a < b && gone.test(t.charAt(a))) a++;
    while (b > a && gone.test(t.charAt(b - 1))) b--;
    return { a: a, b: b };
  }
  // the sentence in t[a, b) that holds the letter at i
  function sentenceAt(t, a, b, i) {
    var from = a, to = b, k, e;
    for (k = i; k > a && has(SHUTS, t.charAt(k)); k--); // its closing quote is still the sentence's
    if (!has(ENDS, t.charAt(k))) k = i;
    for (; k < b; k++) if ((e = endOf(t, k, b)) && e > i) { to = e; break; }
    for (k = i - 1; k >= a; k--) if ((e = endOf(t, k, b)) && e <= i) { from = e; break; }
    return trimmed(t, from, to);
  }
  W.sentenceAt = function (t, i) { return sentenceAt(t, 0, t.length, i); };

  W.stretch = function (root) {
    var r = document.createRange(), me = { root: root, range: r }, first = null;
    me.set = function (n, a, m, b) { r.setStart(n, a); r.setEnd(m, b); };
    // the pieces of text it covers
    function pieces() {
      var a = r.startContainer, b = r.endContainer, out = [], n = a;
      if (a === b) return [{ n: a, a: r.startOffset, b: r.endOffset }];
      var w = document.createTreeWalker(root, 4, null, false); // 4: pieces of text
      w.currentNode = a;
      while (n) {
        if (shown(n)) out.push({ n: n, a: n === a ? r.startOffset : 0, b: n === b ? r.endOffset : n.nodeValue.length });
        if (n === b) break;
        n = w.nextNode();
      }
      return out;
    }
    function block(n) {
      n = n.parentNode;
      // (data-piece: words set one by one over the picture of a page; their lines are no paragraphs)
      while (n && n !== root && (/^inline/.test(css(n).display) || n.getAttribute('data-piece') !== null)) n = n.parentNode;
      return n;
    }
    // The words of the block n stands in, with n's own place among them: {t,
    // parts: [{n, i}]}. A blank line in t is a paragraph's end where the block
    // itself isn't one: two line breaks, the plain text of a file, the lines
    // of a page that is a picture.
    function around(n) {
      var b = block(n), w = document.createTreeWalker(b, 5, null, false), parts = [], t = '', mine = false, last = null, m, v, at;
      while ((m = w.nextNode())) {
        if (m.nodeType === 1) { if (m.nodeName === 'BR') t += '\n'; continue; }
        if (!shown(m)) continue;
        if (block(m) !== b) { // a list in a paragraph, a heading between loose words
          if (/\S/.test(m.nodeValue)) { if (mine) break; parts = []; t = ''; }
          continue;
        }
        at = m.parentNode.getAttribute('data-b');
        if (at) {
          at = at.split(' ');
          at = { x: +at[0], end: +at[0] + (+at[1]), y: +at[2], h: +at[3] || 1 };
          if (last && at.y - last.y > 0.4 * at.h) {
            last.left = last.next;
            last.next = at.x;
            // further down than a line, set in, another size: a new paragraph
            if (at.y - last.y > 2 * at.h || at.x - last.left > at.h && at.x - last.left < 6 * at.h || Math.abs(at.h - last.h) > 0.25 * at.h) t += '\n\n';
          } else if (last) at.x = last.x;
          at.left = last ? last.left : at.x;
          at.next = last && at.y - last.y <= 0.4 * at.h ? last.next : at.x;
          last = at;
        }
        v = m.nodeValue;
        parts.push({ n: m, i: t.length });
        t += /^pre/.test(css(m.parentNode).whiteSpace) ? v : v.replace(/\s/g, ' ');
        if (m === n) mine = true;
      }
      return { b: b, t: t, parts: parts };
    }
    function placeOf(p, n, o) { for (var i = 0; i < p.parts.length; i++) if (p.parts[i].n === n) return p.parts[i].i + o; return 0; }
    function nodeAt(p, i) { // the piece of text with the letter at i
      for (var k = p.parts.length - 1; k > 0 && p.parts[k].i > i; k--);
      return { n: p.parts[k].n, o: i - p.parts[k].i };
    }
    // the paragraph, or its sentence, around the letter at i
    function reach(p, i, what) {
      var re = me.lineEnds ? /\n+/g : /\n[ \t\u00A0]*\n\s*/g, a = 0, m;
      while ((m = re.exec(p.t)) && m.index < i) a = re.lastIndex;
      var b = m ? m.index : p.t.length;
      return what === 'sentence' ? sentenceAt(p.t, a, b, i) : trimmed(p.t, a, b);
    }
    function wider(set) {
      if (r.collapsed) return '';
      var pa = around(r.startContainer), pb = block(r.endContainer) === pa.b ? pa : around(r.endContainer), what = ['sentence', 'paragraph'], i, x, y, p, q;
      var a = placeOf(pa, r.startContainer, r.startOffset), b = placeOf(pb, r.endContainer, r.endOffset);
      for (i = 0; i < 2 && pa.parts.length && pb.parts.length; i++) {
        x = reach(pa, a, what[i]);
        y = reach(pb, b - 1, what[i]);
        if (x.a >= a && y.b <= b || x.b <= x.a || y.b <= y.a) continue;
        if (!set) return what[i];
        p = nodeAt(pa, Math.min(x.a, a));
        q = nodeAt(pb, Math.max(y.b, b) - 1);
        me.set(p.n, p.o, q.n, q.o + 1);
        return what[i];
      }
      if (!first || first[0] === r.startContainer && first[1] === r.startOffset && first[2] === r.endContainer && first[3] === r.endOffset) return '';
      if (set) me.set(first[0], first[1], first[2], first[3]);
      return 'word';
    }
    me.wider = function () { return wider(false); };
    me.grow = function () { return wider(true); };
    me.text = function () {
      var out = '', last = null, ps = pieces();
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i], b = block(p.n), s = p.n.nodeValue.slice(p.a, p.b).replace(/\u00AD/g, '').replace(/\u2011/g, '-');
        if (!/^pre/.test(css(p.n.parentNode).whiteSpace)) s = s.replace(/\s+/g, ' ');
        if (last && (b !== last || (p.n.previousSibling && p.n.previousSibling.nodeName === 'BR'))) out = out.replace(/ +$/, '') + '\n';
        out += s;
        last = b;
      }
      return out.replace(/\n +/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');
    };
    me.lines = function () {
      var all = [], q = document.createRange(), ps = pieces();
      for (var i = 0; i < ps.length; i++) {
        if (ps[i].a >= ps[i].b) continue;
        q.setStart(ps[i].n, ps[i].a);
        q.setEnd(ps[i].n, ps[i].b);
        var rs = q.getClientRects();
        for (var j = 0; j < rs.length; j++) if (rs[j].width > 0.5 && rs[j].height > 1) all.push(rs[j]);
      }
      return linesOf(all, seen(root));
    };
    me.word = function (x, y) {
      var c = caretAt(root, x, y), w = c && W.at(c.n.nodeValue, c.o), pad = 0.6 * rem();
      if (!w) return false;
      me.set(c.n, w[0], c.n, w[1]);
      me.near = null;
      if (W.noSpaces.test(c.n.nodeValue.charAt(Math.min(c.o, w[1] - 1)))) {
        // no telling where the word ends: one letter, and what is around it, for the dictionaries
        var o = Math.min(c.o, w[1] - 1), a = Math.max(w[0], o - 8);
        me.near = { n: c.n, a: a, at: o - a, text: c.n.nodeValue.slice(a, Math.min(w[1], o + 10)) };
        me.set(c.n, o, c.n, o + 1);
      }
      if (!r.toString().replace(/\u00AD/g, '')) return false;
      var l = me.lines();
      first = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
      for (var i = 0; i < l.length; i++) if (x > l[i].left - pad && x < l[i].right + pad && y > l[i].top - pad && y < l[i].bottom + pad) return c;
      return false;
    };
    // from..to of what .near says
    me.pick = function (from, to) {
      if (!me.near) return;
      first = [me.near.n, me.near.a + from, me.near.n, me.near.a + to];
      me.set(first[0], first[1], first[2], first[3]);
    };
    me.move = function (end, x, y) {
      var c = caretAt(root, x, y), t = document.createRange();
      if (!c) return false;
      var w = W.at(c.n.nodeValue, c.o) || [c.o, c.o];
      if (W.noSpaces.test(c.n.nodeValue.charAt(c.o))) w = [c.o, c.o + 1]; // a letter at a time
      var a = end === 'a' ? { n: c.n, o: w[0] } : { n: r.startContainer, o: r.startOffset };
      var b = end === 'b' ? { n: c.n, o: w[1] } : { n: r.endContainer, o: r.endOffset };
      if (r.startContainer === a.n && r.startOffset === a.o && r.endContainer === b.n && r.endOffset === b.o) return false;
      t.setStart(a.n, a.o);
      t.setEnd(b.n, b.o); // an end before the start takes the start along: then nothing moves
      if (t.collapsed || t.startContainer !== a.n || t.startOffset !== a.o) return false;
      me.set(a.n, a.o, b.n, b.o);
      return true;
    };
    return me;
  };

  // The finger that holds the word may stay down and draw the mark further.
  W.follow = function (s, from, moved, done) {
    var TYPES = ['touchmove', 'mousemove', 'touchend', 'touchcancel', 'mouseup'], far = false, last = 0, i;
    function off() { for (i = 0; i < TYPES.length; i++) document.removeEventListener(TYPES[i], held, true); }
    function held(e) {
      var t = e.changedTouches ? e.changedTouches[0] : e;
      if (!/move$/.test(e.type)) {
        off();
        if (far && e.type === 'touchend') e.stopPropagation(); // not a swipe of the page
        return done(far);
      }
      if (Math.abs(t.clientX - from.x) > 10 || Math.abs(t.clientY - from.y) > 10) far = true;
      if (!far) return;
      e.preventDefault(); e.stopPropagation();
      if (Date.now() - last < 70) return; // the panel can't follow faster
      last = Date.now();
      var l = s.lines(), b = l[0], z = l[l.length - 1];
      if (!b) return;
      var up = t.clientY < b.top || (t.clientY < b.bottom && t.clientY < z.bottom && t.clientX < from.x);
      if (s.move(up ? 'a' : 'b', t.clientX, t.clientY)) moved();
    }
    for (i = 0; i < TYPES.length; i++) document.addEventListener(TYPES[i], held, true);
    return off;
  };

  // The same words elsewhere in this text, one place after the other.
  W.finder = function (s) {
    var root = s.root, what = s.range.toString().replace(/\u00AD/g, '').replace(/\s+/g, ' ').toLowerCase();
    var places = [], w = document.createTreeWalker(root, 4, null, false), n, me = { n: 0, at: 0 };
    while (what && (n = w.nextNode())) {
      if (!shown(n)) continue;
      // hidden hyphens left out, and where each letter was
      var t = '', map = [], v = n.nodeValue, i, p = -1;
      for (i = 0; i < v.length; i++) if (v.charAt(i) !== '\u00AD') { t += /\s/.test(v.charAt(i)) ? ' ' : v.charAt(i); map.push(i); }
      t = t.toLowerCase();
      while ((p = t.indexOf(what, p + 1)) >= 0 && places.length < 500) {
        if (n === s.range.startContainer && map[p] === s.range.startOffset) me.at = places.length;
        places.push([n, map[p], map[p + what.length - 1] + 1]);
      }
    }
    me.n = places.length;
    var sc = root;
    while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|hidden|scroll)/.test(css(sc).overflowY))) sc = sc.parentNode;
    if (sc === document.body) sc = null;
    // foot: where the panel over the page begins
    me.go = function (d, foot) {
      if (!places.length) return;
      me.at = (me.at + d + places.length) % places.length;
      var p = places[me.at];
      s.set(p[0], p[1], p[0], p[2]);
      if (!sc) return;
      var b = s.range.getBoundingClientRect(), v = sc.getBoundingClientRect(), room = Math.min(v.bottom, foot || v.bottom) - v.top;
      if (b.top < v.top + 4 || b.bottom > v.top + room - 4) sc.scrollTop = Math.max(0, sc.scrollTop + b.top - v.top - room / 3);
    };
    return me;
  };

  // A text field: a copy of its text laid over it, unseen, has places to ask for.
  var LIKE = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'textIndent', 'textAlign', 'textTransform', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'];
  W.isField = function (t) {
    var F = window.KOSField;
    return !!t && /^(INPUT|TEXTAREA)$/.test(t.tagName) && !!F && (F.editable(t) || F.claimed(t)) && t.type !== 'password' && t.getAttribute('data-kos-type') !== 'password';
  };
  W.field = function (el, x, y, canPaste) {
    var F = window.KOSField, cs = css(el), many = el.tagName === 'TEXTAREA', m = document.createElement('div'), focused = document.activeElement === el, f = {};
    m.style.cssText = 'position:absolute;z-index:49;overflow:hidden;color:transparent;border:0 solid transparent;word-wrap:break-word;-webkit-box-sizing:border-box;box-sizing:border-box';
    for (var i = 0; i < LIKE.length; i++) m.style[LIKE[i]] = cs[LIKE[i]];
    m.style.whiteSpace = many ? 'pre-wrap' : 'pre';
    m.appendChild(document.createTextNode(el.value));
    document.body.appendChild(m);
    f.lay = function () {
      if (gone) return;
      var r = el.getBoundingClientRect(), side = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
      // (where it is on the page, not in the window: with the page scrolled the copy stood that much too
      // high, the finger found no word under it, and a hold marked nothing; on the Kindle, 27 Dec 2026)
      m.style.left = (r.left + (window.pageXOffset || 0)) + 'px'; m.style.top = (r.top + (window.pageYOffset || 0)) + 'px';
      m.style.width = (many ? el.clientWidth + side : r.width) + 'px'; // its own scroll bar takes room from its lines
      m.style.height = r.height + 'px';
      m.style.lineHeight = many ? cs.lineHeight : (el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0)) + 'px';
      m.scrollTop = el.scrollTop; m.scrollLeft = el.scrollLeft;
    };
    f.lay();
    var s = f.s = W.stretch(m), n = m.firstChild, at = s.word(x, y);
    s.lineEnds = true; // what is written there has a line for each paragraph
    f.empty = !at;
    if (!at && !canPaste) { document.body.removeChild(m); return null; }
    if (!at) { var c = F.caret(el); s.set(n, c.s, n, c.s); }
    // the range forgets its place once the copy is gone (done)
    var from = 0, to = 0, gone = false;
    function mark() { if (!gone) { from = s.range.startOffset; to = s.range.endOffset; } }
    f.put = function (t) {
      mark();
      try { el.setSelectionRange(from, to); } catch (e) {}
      if (t) F.apply(el, 'insert', t);
      else if (to > from) F.apply(el, 'back');
      f.changed = true;
    };
    f.whole = function () { return !el.value || (s.range.startOffset === 0 && s.range.endOffset === n.nodeValue.length); };
    f.all = function () { f.empty = !el.value; s.set(n, 0, n, n.nodeValue.length); };
    // gone, and the field has the caret again if it had it (after the marked words)
    f.done = function (free) {
      if (gone) return;
      mark();
      gone = true;
      document.body.removeChild(m);
      if (focused) setTimeout(function () {
        if (!document.body.contains(el) || (free && !free())) return;
        try { el.focus(); if (!f.changed) el.setSelectionRange(to, to); } catch (e) {}
      }, 0);
    };
    return f;
  };
})(window);

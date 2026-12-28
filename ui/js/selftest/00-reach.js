/* Is anything out of reach? Looked at after every step of the self-test, and
 * on every screen tools/page-sweep.js and tools/scene.js see (they load this
 * file into the page).
 *
 * The user found it by hand on 2026-12-23: Wikipedia's Contents, longer than
 * the screen, could not be scrolled. Nothing had failed: each row was in the
 * page, and the ones past the edge were never asked for. Here a control or a
 * line of text past the edge of a box that hides it, with no way to scroll
 * there, is a fault. So is a dialog that stands past the screen.
 *
 * A box that shows only part of something on purpose says why:
 * data-cut="the reason".
 */
(function () {
  'use strict';
  var hintPen = null; // the one canvas that measures a field's hint
  function isScroller(el) {
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && /(^|\s)(scroll-ind|pager)(\s|$)/.test(c.className || '')) return true;
    }
    // (Home's page buttons stand under its apps, not over them)
    var p = /(^|\s)home-apps(\s|$)/.test(el.className || '') && el.parentNode.querySelector('.pager');
    return !!p || /auto|scroll/.test(window.getComputedStyle(el).overflowY);
  }
  function words(el) { return String(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || '').replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 40); }
  function own(el) {
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return true;
    return false;
  }
  window.KOS_REACH = function () {
    var out = [], all = document.body.getElementsByTagName('*'), H = window.innerHeight, W = window.innerWidth, i, el, r;
    var ov = document.getElementById('overlay'), top = ov && ov.lastChild;
    window.KOS_REACH.part = 'what lies past an edge';
    for (i = 0; i < all.length; i++) {
      el = all[i];
      if (!(el.scrollHeight > el.clientHeight + 6) || el.clientHeight < 8 || !el.firstChild) continue;
      if (top && top.nodeType === 1 && !top.contains(el)) continue; // under a dialog
      if (/^(TEXTAREA|INPUT|SELECT|svg|HTML|BODY)$/.test(el.tagName)) continue;
      var cs = window.getComputedStyle(el);
      if (!/hidden/.test(cs.overflowY) || cs.visibility === 'hidden' || isScroller(el)) continue;
      r = el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) continue;
      for (var p = el, why = null; p && p.getAttribute && !why; p = p.parentNode) why = p.getAttribute('data-cut');
      if (why) continue;
      var kids = el.getElementsByTagName('*');
      for (var k = 0; k < kids.length; k++) {
        var e = kids[k], b;
        if (!(/^(BUTTON|INPUT|TEXTAREA)$/.test(e.tagName) || /(^|\s)(row|menu-item|btn|chip)(\s|$)/.test(typeof e.className === 'string' ? e.className : '') || own(e))) continue;
        b = e.getBoundingClientRect();
        if (b.width < 2 || b.height < 2 || (b.top + b.bottom) / 2 < r.bottom + 2) continue;
        if (window.getComputedStyle(e).visibility === 'hidden') continue;
        // a scroller in between brings it into view
        for (var q = e.parentNode, ok = false; q && q !== el; q = q.parentNode) if (isScroller(q)) ok = true;
        if (ok) continue;
        out.push('“' + words(e) + '” is ' + Math.round(b.bottom - r.bottom) + ' px past the edge of ' + el.tagName.toLowerCase() + '.' + String(el.className).replace(/\s+/g, '.') + ', and nothing scrolls there');
        break;
      }
    }
    if (top && top.nodeType === 1) {
      var boxes = top.querySelectorAll('.sheet, .dialog');
      for (i = 0; i < boxes.length; i++) {
        r = boxes[i].getBoundingClientRect();
        if (r.height > 0 && (r.top < -1 || r.bottom > H + 1 || r.left < -1 || r.right > W + 1)) out.push('the dialog “' + words(boxes[i]) + '” stands past the screen (' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' of ' + H + ' px)');
      }
    }
    // (which of them is at work: the Kindle's errors carry no line and no stack,
    // so a look that throws there says at least which check it was in)
    var at = window.KOS_REACH;
    at.part = 'the dots'; dots(document.body, out);
    at.part = 'words broken in two'; split(document.body, out);
    at.part = 'icons in their buttons'; squeezed(out);
    at.part = 'the system’s own words'; ownWords(out);
    at.part = 'spaced letters'; spaced(out);
    at.part = 'letters cut off'; shorn(document.body, window, out);
    at.part = 'the empty pages'; alike(out);
    at.part = 'sums gone wrong'; rubbish(out);
    at.part = 'the message'; stands(out);
    at.part = 'an app’s own page';
    var f = document.getElementsByTagName('iframe');
    for (i = 0; i < f.length; i++) if (f[i].offsetHeight > 100) frame(f[i], out);
    at.part = '';
    return out;
  };
  // An icon wider than the button it is in lies over what stands beside it (the
  // bottom bar's favourites, put in while the keyboard hid the bar, 2026-12-24).
  // The system's own short words, cut or past the box they stand in: "Nothing
  // scheduled …", "Used in 24 h" over its card, "essentials:" over the Store's
  // (Mono at 140%, all three on the Kindle, 25 Dec 2026).
  function ownWords(out) {
    var l = document.querySelectorAll('.row.quiet .r-title, .stat .caps, .stat b, .st-hero h2'), said = 0;
    for (var i = 0; i < l.length && said < 3; i++) {
      var r = l[i].getBoundingClientRect();
      if (r.width < 2 || r.bottom <= 0 || r.top >= window.innerHeight || l[i].scrollWidth <= l[i].clientWidth + 2 || !l[i].clientWidth) continue;
      said++;
      out.push('“' + words(l[i]) + '” is ' + l[i].scrollWidth + ' px wide in a place of ' + l[i].clientWidth);
    }
    // and the hint of an empty field: "Type here to try the keyboa"
    // (one canvas for the whole run, not a new one at every look. That was not
    // why the look threw "'null' is not an object" on the Kindle, as I first
    // took it: a space where a line ends measures as null there, kos.js)
    l = document.querySelectorAll('input.input[placeholder]');
    for (i = 0; i < l.length && said < 3; i++) {
      if (l[i].value || l[i].offsetWidth < 2) continue;
      hintPen = hintPen || document.createElement('canvas').getContext('2d');
      if (!hintPen) break; // (no canvas to be had: nothing is measured, and nothing thrown)
      var c = window.getComputedStyle(l[i]), g = hintPen, h = l[i].getAttribute('placeholder'), w, has;
      g.font = c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily;
      w = g.measureText(h).width;
      has = l[i].clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
      if (w <= has + 1) continue;
      said++;
      out.push('the hint “' + h + '” is ' + Math.round(w) + ' px wide, its field has ' + Math.round(has));
    }
  }
  // Spaced letters have white after the last one too: centred with it, the word
  // stands to the left ("FEELS", 2 px, on the Kindle 25 Dec 2026).
  function spaced(out) {
    var l = document.querySelectorAll('.caps, .rc-pin, .wl-num'), said = 0;
    for (var i = 0; i < l.length && said < 3; i++) {
      var r = l[i].getBoundingClientRect();
      if (r.width < 2 || r.bottom <= 0 || r.top >= window.innerHeight || !words(l[i]) || l[i].firstChild.nodeType !== 3) continue;
      var c = window.getComputedStyle(l[i]), gap = parseFloat(c.letterSpacing) || 0;
      if (c.textAlign !== 'center' || Math.abs(gap) < 0.5 || l[i].style.textIndent) continue; // (ui.midInk: measured with it)
      if (Math.abs((parseFloat(c.marginRight) || 0) + gap) < 0.6 || Math.abs((parseFloat(c.textIndent) || 0) - gap) < 0.6) continue;
      said++;
      out.push('“' + words(l[i]) + '” is centred with the ' + gap.toFixed(1) + ' px after its last letter');
    }
  }
  function squeezed(out) {
    var l = document.querySelectorAll('button svg'), said = 0;
    for (var i = 0; i < l.length && said < 3; i++) {
      var b = l[i].parentNode;
      while (b && b.tagName !== 'BUTTON') b = b.parentNode;
      var r = l[i].getBoundingClientRect(), q = b.getBoundingClientRect();
      if (r.width < 2 || window.getComputedStyle(b).visibility === 'hidden') continue;
      if (r.width > q.width + 2 || r.height > q.height + 2) { said++; out.push('the icon of “' + words(b) + '” is ' + Math.round(r.width) + ' × ' + Math.round(r.height) + ' px, its button only ' + Math.round(q.width) + ' × ' + Math.round(q.height)); }
    }
  }
  // A Store app: nothing below the end of its screen, and no box that only a
  // newer browser scrolls (overflow: auto without KOS.scroll's bar). Chess's
  // list of moves was one, with its way back under the edge (2026-12-24).
  function frame(f, out) {
    var d, w;
    try { d = f.contentDocument; w = f.contentWindow; if (!d || !d.body) return; } catch (e) { return; }
    shorn(d.body, w, out);
    var l = d.body.getElementsByTagName('*'), H = w.innerHeight, said = 0;
    for (var i = 0; i < l.length && said < 3; i++) {
      var e = l[i], r;
      if (/^(TEXTAREA|INPUT|SELECT|svg)$/.test(e.tagName) || e.ownerSVGElement) continue;
      if (e.scrollHeight > e.clientHeight + 6 && e.clientHeight > 8) {
        var c = w.getComputedStyle(e);
        if (/auto|scroll/.test(c.overflowY) && c.visibility !== 'hidden') { said++; out.push('the app’s box ' + e.tagName.toLowerCase() + '.' + e.className + '#' + e.id + ' is longer than its place, and the Kindle’s browser doesn’t scroll it (KOS.scroll does)'); continue; }
      }
      if (!own(e) || !e.offsetHeight) continue;
      r = e.getBoundingClientRect();
      if (r.height < 2 || r.width < 2 || (r.top + r.bottom) / 2 < H + 2) continue;
      for (var p = e.parentNode, ok = false; p && p.nodeType === 1 && !ok; p = p.parentNode) {
        if (p.getAttribute('data-cut') || p.kosBar || /hidden/.test(w.getComputedStyle(p).overflowY) && p !== d.body && p !== d.documentElement) ok = true; // its own way to page
      }
      if (ok || w.getComputedStyle(e).visibility === 'hidden') continue;
      said++;
      out.push('the app’s “' + words(e) + '” is ' + Math.round(r.bottom - H) + ' px below the end of its screen');
    }
  }
  // Letters without their foot or their head: "kg" had lost the tail of its g
  // in the units' boxes at the largest size, by 4 px (2026-12-24). Every letter's
  // own ink against the box that cuts it. (The Kindle's browser doesn't say how
  // far a letter reaches: there it is looked for in the pictures.)
  var pen = null;
  function shorn(root, win, out) {
    var d = root.ownerDocument, H = win.innerHeight, said = 0;
    if (!d.createTreeWalker || !d.createRange) return;
    pen = pen || document.createElement('canvas').getContext('2d');
    if (!pen || pen.measureText('x').fontBoundingBoxAscent === undefined) return;
    var w = d.createTreeWalker(root, 4, null, false), g = d.createRange(), n, e, u, i, b, c, m, k;
    while (said < 3 && (n = w.nextNode())) {
      e = n.parentNode;
      if (!/\S/.test(n.nodeValue) || /^(SCRIPT|STYLE|OPTION|TEXTAREA)$/.test(e.tagName) || e.ownerSVGElement) continue;
      b = e.getBoundingClientRect();
      if (!b.width || b.bottom <= 0 || b.top >= H) continue;
      var top = -1e9, end = 1e9, why = null;
      for (u = e, i = 0; u && u !== d.body && u.nodeType === 1 && i < 6; u = u.parentNode, i++) {
        why = why || u.getAttribute('data-cut');
        var us = win.getComputedStyle(u).overflowY;
        if (us === 'visible') continue;
        if (us !== 'hidden' || isScroller(u) || u.clientHeight > 150 && u.scrollHeight > u.clientHeight + 20) break;
        b = u.getBoundingClientRect();
        top = Math.max(top, b.top + u.clientTop);
        end = Math.min(end, b.top + u.clientTop + u.clientHeight);
      }
      if (why || end > 1e8 || end - top < 8) continue;
      g.selectNodeContents(n);
      var q = g.getClientRects(), cs = null, found = '';
      for (i = 0; i < q.length && i < 40 && !found; i++) {
        if (q[i].top >= top && q[i].bottom <= end || q[i].bottom <= top || q[i].top >= end) continue;
        if (!cs) {
          cs = win.getComputedStyle(e);
          if (cs.visibility === 'hidden') break;
          pen.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          k = pen.measureText('x');
        }
        var base = q[i].top + (q[i].height - k.fontBoundingBoxAscent - k.fontBoundingBoxDescent) / 2 + k.fontBoundingBoxAscent;
        for (c = 0; c < n.nodeValue.length && c < 400 && !found; c++) {
          var s = n.nodeValue.charAt(c);
          if (!/\S/.test(s)) continue;
          g.setStart(n, c); g.setEnd(n, c + 1);
          b = g.getBoundingClientRect();
          if (!b.width || Math.abs(b.top - q[i].top) > 2) continue;
          if (cs.textTransform === 'uppercase') s = s.toUpperCase();
          m = pen.measureText(s);
          var up = base - m.actualBoundingBoxAscent, dn = base + m.actualBoundingBoxDescent;
          if (dn > end + 0.6 && up < end - 0.6) found = 'the foot of “' + s + '” is cut by ' + (dn - end).toFixed(1) + ' px';
          else if (up < top - 0.6 && dn > top + 0.6) found = 'the head of “' + s + '” is cut by ' + (top - up).toFixed(1) + ' px';
        }
      }
      if (found) { said++; out.push('“' + words(e) + '”: ' + found); }
    }
  }
  // A sum that went wrong, or a name nobody filled in, as a reader would meet
  // it: a highlight stood at "NaN%" (2026-12-24). The Self-test's own pages may
  // quote such words from a script's error.
  function rubbish(out) {
    if (!document.createTreeWalker || !window.KOS || !KOS.shell || KOS.shell.current === 'selftest') return;
    var w = document.createTreeWalker(document.body, 4, null, false), n;
    while ((n = w.nextNode())) {
      if (!/\bNaN\b|\bundefined\b|\[object |Invalid Date/.test(n.nodeValue) || !n.parentNode || /^(SCRIPT|STYLE)$/.test(n.parentNode.tagName)) continue;
      if (n.parentNode.getBoundingClientRect().width) return void out.push('it says “' + words(n.parentNode) + '”');
    }
  }
  // A message stands on the bar, the keyboard or a page's own buttons, never on
  // top of them (it lay over a chat's writing box, 2026-12-24).
  function stands(out) {
    var m = document.getElementById('toast'), a = m && m.getBoundingClientRect(), l, i, b;
    if (!a || !a.height || !a.width) return;
    l = document.querySelectorAll('#silk, .kbd, #view .foot, #view .composer');
    for (i = 0; i < l.length; i++) {
      b = l[i].getBoundingClientRect();
      if (b.height && b.width && b.right > 0 && b.top < a.bottom - 2 && b.bottom > a.top + 2 && b.top > window.innerHeight * 0.25 && window.getComputedStyle(l[i]).visibility !== 'hidden') {
        out.push('the message “' + words(m) + '” lies ' + Math.round(a.bottom - b.top) + ' px over ' + (l[i].id || l[i].className));
        break;
      }
    }
  }
  // What stands in for a page that has nothing to show looks the same in every
  // app (Wikipedia's took the size of its articles).
  function alike(out) {
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), l = document.querySelectorAll('.empty');
    for (var i = 0; i < l.length; i++) {
      if (!l[i].getBoundingClientRect().width) continue;
      var t = l[i].querySelector('h3'), a = parseFloat(window.getComputedStyle(l[i]).fontSize) / rem, b = t ? parseFloat(window.getComputedStyle(t).fontSize) / rem : 1.15;
      if (Math.abs(a - 1) > 0.03 || Math.abs(b - 1.15) > 0.03) out.push('“' + words(l[i]) + '”: its letters are ' + a.toFixed(2) + ' and ' + b.toFixed(2) + ' rem, not 1 and 1.15 as on the other pages');
    }
  }
  // A word that goes on in the next line: "in the Kindle’s reade / r" (Mono at
  // 140%, seen on the Kindle, 25 Dec 2026: three words kept together that were
  // longer than their line). Long ones may: a name of 300 letters has to.
  function split(root, out) {
    if (!document.createTreeWalker || !document.createRange) return;
    var w = document.createTreeWalker(root, 4, null, false), n, range = document.createRange(), said = 0, looked = 0;
    while (said < 3 && looked < 80 && (n = w.nextNode())) {
      var s = n.nodeValue, p = n.parentNode;
      if (s.length < 6 || s.length > 300 || !p.offsetWidth || /^(STYLE|SCRIPT|CODE|PRE|TEXTAREA|OPTION)$/.test(p.tagName)) continue;
      var box = p.getBoundingClientRect(), cs;
      if (box.bottom <= 0 || box.top >= window.innerHeight) continue;
      range.selectNodeContents(n);
      if (range.getClientRects().length < 2) continue;
      cs = window.getComputedStyle(p);
      if (cs.wordBreak === 'break-all' || cs.visibility === 'hidden') continue;
      if (cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap') continue; // (one line, cut: the Kindle answers for letters behind the “…”)
      looked++;
      for (var re = /[A-Za-z\u00C0-\u024F]{2,12}/g, m; (m = re.exec(s));) {
        // (part of something longer without a space: an address, a file's name)
        if (/[^\s\u00A0(\u201C"\u2018\u2019-]/.test(s.charAt(m.index - 1)) || !/^([\s\u00A0-]|[),.;:!?\u2026\u201D"\u2019]+([\s\u00A0]|$)|$)/.test(s.slice(re.lastIndex, re.lastIndex + 4))) continue;
        range.setStart(n, m.index); range.setEnd(n, m.index + 1);
        var a = range.getBoundingClientRect();
        range.setStart(n, re.lastIndex - 1); range.setEnd(n, re.lastIndex);
        var z = range.getBoundingClientRect();
        if (!a.width || !z.width || Math.abs(a.top - z.top) < a.height / 2) continue;
        // an article or a book parts words with a hyphen, and means to: "pa-per"
        // (never one letter alone, as in "reade / r": that is a word broken)
        if ((cs.hyphens || cs.webkitHyphens) === 'auto' && m[0].length > 3) {
          range.setStart(n, m.index + 1); range.setEnd(n, m.index + 2);
          var a2 = range.getBoundingClientRect();
          range.setStart(n, re.lastIndex - 2); range.setEnd(n, re.lastIndex - 1);
          var z2 = range.getBoundingClientRect();
          if (Math.abs(a2.top - a.top) < a.height / 2 && Math.abs(z2.top - z.top) < a.height / 2) continue;
        }
        said++;
        out.push('the word “' + m[0] + '” is broken in two: “' + s.replace(/\s+/g, ' ').slice(Math.max(0, m.index - 20), re.lastIndex + 12) + '” (' + (p.className || p.tagName) + ' in ' + ((p.parentNode && p.parentNode.className) || '?') + ')');
        break;
      }
    }
  }
  // "Weekdays · Sunrise · Work": as much room before a dot as after it (it was
  // twice as wide before it, on every list, and no eye had seen it: 2026-12-24)
  function dots(root, out) {
    if (!document.createTreeWalker || !document.createRange) return;
    var w = document.createTreeWalker(root, 4, null, false), n, range = document.createRange(), said = 0; // 4: the texts
    while (said < 3 && (n = w.nextNode())) {
      var s = n.nodeValue, at = s.indexOf('\u00B7', 1);
      if (at < 0) continue;
      var box = n.parentNode.getBoundingClientRect();
      if (!box.width || box.bottom <= 0 || box.top >= window.innerHeight) continue;
      for (; at > 0 && said < 3; at = s.indexOf('\u00B7', at + 1)) {
        var a = at, z = at + 1;
        while (a > 0 && /\s/.test(s.charAt(a - 1))) a--;
        while (z < s.length && /\s/.test(s.charAt(z))) z++;
        if (a === at || z === at + 1 || a === 0 || z === s.length) continue;
        range.setStart(n, a); range.setEnd(n, at);
        var l = range.getBoundingClientRect();
        range.setStart(n, at + 1); range.setEnd(n, z);
        var r = range.getBoundingClientRect();
        // (one of them at the end of a line has no width of its own)
        // (and a space before an A or a T is drawn a little closer: the font's own kerning)
        if (!l.width || !r.width || Math.abs(l.top - r.top) > 2 || Math.abs(l.width - r.width) <= (/[AJTVWY]/.test(s.charAt(z)) ? 2.5 : 1)) continue;
        said++;
        out.push('“' + s.replace(/\s+/g, ' ').slice(Math.max(0, at - 20), at + 20) + '”: ' + l.width.toFixed(1) + ' px before the dot, ' + r.width.toFixed(1) + ' after it');
      }
    }
  }
})();

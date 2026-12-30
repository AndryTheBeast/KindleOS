/*
 * KOS.drive: finding, reading and pressing what is on screen, the way a
 * person would. The self-test runner (js/selftest/00-runner.js) and the
 * remote test lab (js/lab.js) both use it, so a control the lab taps by its
 * label is found exactly as a self-test finds it.
 *
 * A control's label is its aria-label, a row's title, a switch's row ("switch
 * Wi-Fi"), a tick box's row ("tick Milk") or its text.
 */
(function (KOS) {
  'use strict';

  function norm(s) {
    // (an accent as a sign of its own is one letter with the one before it, as ui.dots writes it)
    s = String(s || '');
    return (KOS.ui && KOS.ui.composed ? KOS.ui.composed(s) : s).replace(/\u2011/g, '-').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }
  function visible(el) {
    if (!el || !document.body.contains(el)) return false;
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
    for (var n = el; n && n !== document.body; n = n.parentNode) {
      var cs = window.getComputedStyle(n);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    }
    return true;
  }
  function labelOf(el) {
    var a = el.getAttribute('aria-label');
    if (a) return a;
    if (el.getAttribute('data-widget')) return 'widget ' + el.getAttribute('data-widget');
    if (/(^| )(switch|check)( |$)/.test(el.className) || el.getAttribute('role') === 'switch') {
      // a switch or a tick box is named by its row
      var row = up(el, 'row');
      var t = row && row.querySelector('.r-title');
      return (/switch/.test(el.className) ? 'switch ' : 'tick ') + (t ? t.textContent : norm(row ? row.textContent : ''));
    }
    var t = el.querySelector && el.querySelector('.r-title');
    if (t) return t.textContent;
    if (el.getAttribute('title')) return el.getAttribute('title');
    return el.textContent;
  }
  function up(el, cls) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) if ((' ' + n.className + ' ').indexOf(' ' + cls + ' ') >= 0) return n;
    return null;
  }
  // the layer a person would be looking at: the top dialog, or the top page
  function layer() {
    var ov = document.querySelectorAll('#overlay > *');
    for (var i = ov.length - 1; i >= 0; i--) if (visible(ov[i])) return ov[i];
    var pages = document.querySelectorAll('#view > .page');
    for (var j = pages.length - 1; j >= 0; j--) if (visible(pages[j])) return pages[j];
    return document.getElementById('view');
  }
  function matches(el, want) {
    var l = norm(labelOf(el));
    if (want instanceof RegExp) return want.test(l);
    return l === want;
  }
  var CLICKABLE = '.kb-k, button, .row.tap, .menu-item, .chip, td, .app, .widget, .card.tap, .card.action.tap, .qs-tile, .switch, .check, .seg button, [role=checkbox], [role=switch], .tap, a, span[data-w], .sk-sw, .bar-tab, .popup-trigger, .hb-row, .hl-item, .td-hit, .nts-wl, .nts-ck, .sto-tile, .sto-row, .st-hero, label';
  // find(target): a selector string starting with '$', an element, a label
  // (exact, or a RegExp), or {text, in: element|selector, all: true}
  function find(target, scope) {
    if (target && target.nodeType === 1) return visible(target) ? target : null;
    var within = scope || layer();
    var want = target;
    if (target && typeof target === 'object' && !(target instanceof RegExp)) {
      want = target.text;
      if (target['in']) within = typeof target['in'] === 'string' ? document.querySelector(target['in']) : target['in'];
      if (target.anywhere) within = document.body;
    }
    if (!within) return null;
    if (typeof want === 'string' && want.charAt(0) === '$') {
      var all = within.querySelectorAll(want.slice(1));
      for (var i = 0; i < all.length; i++) if (visible(all[i])) return all[i];
      return null;
    }
    if (typeof want === 'string') want = norm(want); // (as the labels are read: “Wi‑Fi” with either hyphen)
    var cands = within.querySelectorAll(CLICKABLE);
    var best = null;
    for (var j = 0; j < cands.length; j++) {
      var el = cands[j];
      if (!visible(el) || !matches(el, want)) continue;
      // the innermost match (a button inside a row beats the row)
      if (!best || best.contains(el)) best = el;
    }
    return best;
  }
  // the text that can be seen, as written (hidden elements left out; not
  // innerText, which would turn headings styled in capitals into capitals)
  function textIn(el) {
    var out = [];
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) out.push(c.nodeValue);
        else if (c.nodeType === 1 && c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE') {
          var cs = window.getComputedStyle(c);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          if (c.tagName === 'INPUT' || c.tagName === 'TEXTAREA') continue;
          if (c.tagName === 'WBR') continue; // (where a long address may end its line: still one word)
          if (/^(kos-)?tc$/.test(c.className)) { out.push(c.textContent); continue; } // (a time's colon: one word with its figures)
          out.push(' ');
          walk(c);
          out.push(' ');
        }
      }
    })(el || layer());
    return norm(out.join(''));
  }
  function click(el) {
    if (typeof el.click === 'function') el.click();
    else {
      var e = document.createEvent('MouseEvents');
      e.initMouseEvent('click', true, true, window, 1, 0, 0, 0, 0, false, false, false, false, 0, null);
      el.dispatchEvent(e);
    }
  }
  function mouse(el, type, x, y) {
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 }; // (the document)
    var e = document.createEvent('MouseEvents');
    var cx = x === undefined ? r.left + r.width / 2 : x, cy = y === undefined ? r.top + r.height / 2 : y;
    e.initMouseEvent(type, true, true, window, 1, cx, cy, cx, cy, false, false, false, false, 0, null);
    // (finger.js: a press of ours is none of the Kindle's)
    var was = KOS.drive.playing;
    KOS.drive.playing = true;
    try { return el.dispatchEvent(e); } finally { KOS.drive.playing = was; }
  }
  function key(el, type, code, ch) {
    var e = document.createEvent('Events');
    e.initEvent(type, true, true);
    e.keyCode = code; e.which = code;
    if (ch) e.key = ch;
    el.dispatchEvent(e);
  }
  function fire(el, type) {
    var e = document.createEvent('HTMLEvents');
    e.initEvent(type, true, true);
    el.dispatchEvent(e);
  }

  KOS.drive = { norm: norm, visible: visible, labelOf: labelOf, up: up, layer: layer, find: find, textIn: textIn,
    click: click, mouse: mouse, key: key, fire: fire };
})(KOS);

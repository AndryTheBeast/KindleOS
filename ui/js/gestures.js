/*
 * KindleOS gestures: swipes from the edges, so they never fight a page's own
 * scrolling, page turns or drawing.
 *
 *   up from the bottom bar          → Home
 *   down from the top edge          → Quick settings
 *   in from the left edge           → Back
 *
 * Only on the shell's own screens: not over a dialog (the alarm, standby, a
 * sheet), not from a text field, a canvas (Sketch) or the keyboard (nor where
 * it stood a moment ago: quick typing goes on after it closes), and not
 * inside a Store app (its frame keeps its own touches). Settings ›
 * Accessibility › Swipe gestures turns them off (setting "gestures").
 *
 * KOS.gestures: { judge(x0, y0, x1, y1, target) → 'home'|'quick'|'back'|null,
 * run(name), lateDown } — judge is pure, for the self-test.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui;

  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }
  function on() { return KOS.settings.get('gestures', true) !== false; }
  function silk() { var s = document.getElementById('silk'); return s && s.offsetHeight > 0 && !/(^| )hidden( |$)/.test(s.className) ? s : null; }
  // a place a swipe means something of its own
  function own(el) {
    for (; el && el !== document.body; el = el.parentNode) {
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'CANVAS' || tag === 'IFRAME' || tag === 'SELECT') return true;
      if (el.id === 'kbd' || (el.getAttribute && el.getAttribute('data-nogesture'))) return true;
    }
    return false;
  }

  // a book's page: there a swipe from the edge turns back a page, not out of the book
  function noBack(el) {
    for (; el && el !== document.body; el = el.parentNode) if (el.getAttribute && el.getAttribute('data-noback')) return true;
    return false;
  }

  function judge(x0, y0, x1, y1, target) {
    if (!on() || ui.hasOverlay() || own(target)) return null;
    var dx = x1 - x0, dy = y1 - y0, r = rem(), far = 3 * r;
    var s = silk();
    if (s && y0 >= s.getBoundingClientRect().top - 2 && -dy > far && -dy > 1.5 * Math.abs(dx)) return 'home';
    if (y0 <= 1.6 * r && dy > far && dy > 1.5 * Math.abs(dx)) return 'quick';
    if (x0 <= 1.1 * r + G.lateDown && dx > far && dx > 1.5 * Math.abs(dy) && !noBack(target)) return 'back';
    return null;
  }
  function run(name) {
    if (name === 'home') { if (KOS.shell.current) KOS.shell.home(); }
    else if (name === 'quick') KOS.shell.quickSettings();
    else if (name === 'back') { if (KOS.shell.current) KOS.shell.back(); }
  }
  // The Kindle's web engine holds back the press of a sideways swipe until
  // the finger has moved about 40 px, then reports it there (a swipe in from
  // x = 3 pressed at x = 44; up, down and taps are reported where they start:
  // measured on the Kindle 11th gen, FW 5.17). So on the Kindle the Back edge
  // reaches that much further in. lateDown is in CSS pixels.
  var G = KOS.gestures = { judge: judge, run: run, lateDown: KOS.kindle && KOS.kindle.available ? 48 : 0 };

  // one finger (or the mouse, in the simulator), start to end
  // A swipe's own click (it can come late on the Kindle's WebKit) is
  // swallowed for 400 ms, unless a new press starts first: a quick tap after
  // a swipe still counts. The mouse events WebKit makes up after a touch
  // aren't a new press (lastTouch).
  var start = null, swallowUntil = 0, lastTouch = 0;
  // Whose place it is counts from the press: a key that is drawn anew under the
  // finger (Shift, 123) is no longer in the keyboard when the finger lifts.
  function begin(x, y, target) {
    start = own(target) || KOS.keyboard && KOS.keyboard.resting(y) ? null : { x: x, y: y, target: target, noBack: noBack(target) };
  }
  function finish(x, y) {
    if (!start) return;
    var g = judge(start.x, start.y, x, y, start.target);
    if (g === 'back' && start.noBack) g = null;
    start = null;
    if (!g) return;
    swallowUntil = Date.now() + 400; // the tap the swipe ends with is not a tap
    run(g);
  }
  document.addEventListener('touchstart', function (e) {
    swallowUntil = 0;
    if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target); else start = null;
  }, true);
  document.addEventListener('touchend', function (e) {
    lastTouch = Date.now();
    if (e.changedTouches.length) finish(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
  }, true);
  document.addEventListener('touchcancel', function () { start = null; }, true);
  document.addEventListener('mousedown', function (e) {
    if (Date.now() - lastTouch > 800) swallowUntil = 0;
    begin(e.clientX, e.clientY, e.target);
  }, true);
  document.addEventListener('mouseup', function (e) { finish(e.clientX, e.clientY); }, true);
  document.addEventListener('click', function (e) {
    if (Date.now() < swallowUntil) { e.stopPropagation(); e.preventDefault(); }
  }, true);
})(window.KOS);

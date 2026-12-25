/* Gestures (gestures.js): what counts as a swipe and from where (judge); a
 * real swipe up from the bottom bar goes Home, down from the top opens Quick
 * settings, in from the left edge goes back; none of them over a dialog, from
 * a text field or with the setting off.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var T = function (name, fn, o) { ST.test('Gestures', name, fn, o); };

  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }
  function silkTop() { return document.getElementById('silk').getBoundingClientRect().top; }
  // a mouse drag from (x0, y0) to (x1, y1), as the simulator's mouse makes one
  function mouse(type, x, y, target) {
    var e = document.createEvent('MouseEvents');
    e.initMouseEvent(type, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null);
    (target || document.elementFromPoint(x, y) || document.body).dispatchEvent(e);
  }
  function swipe(t, what, x0, y0, x1, y1) {
    return t['do'](what, function () {
      var target = document.elementFromPoint(x0(), y0());
      mouse('mousedown', x0(), y0(), target);
      mouse('mouseup', x1(), y1(), target);
    });
  }
  function W() { return window.innerWidth; }
  function H() { return window.innerHeight; }
  function sheetOpen() { return !!document.querySelector('#overlay .sheet'); }

  // On the Kindle a hold also ran the element's tap action (the widgets opened
  // their app behind the hold menu): its WebKit runs an element's own
  // listeners in the order they were added, so the hold's capture listener
  // came too late. Here the tap is added first, as the widgets do.
  T('Press and hold: the hold runs, the tap under it doesn’t; a later tap works', function (t) {
    var el, taps = 0, holds = 0;
    t['do']('a button with a tap and then a hold', function () {
      el = document.createElement('button');
      el.style.cssText = 'position:absolute;left:40px;top:200px;width:120px;height:60px;z-index:9999';
      document.body.appendChild(el);
      KOS.ui.tap(el, function () { taps++; });
      KOS.ui.hold(el, function () { holds++; });
      mouse('mousedown', 60, 220, el);
    })
      .wait(700)
      .ok(function () { return holds === 1 || 'holds: ' + holds; }, 'held 700 ms: the hold ran')
      .ok(function () { return KOS.ui.swallowingClick() || 'nothing waits for the click'; }, 'the click that ends it will be swallowed')
      ['do']('let go: mouseup and its click', function () { mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .ok(function () { return taps === 0 || 'the tap ran ' + taps + '×'; }, 'the tap didn’t run')
      .ok(function () { return !KOS.ui.swallowingClick(); }, 'and nothing is swallowed any more')
      ['do']('a plain tap', function () { mouse('mousedown', 60, 220, el); mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .ok(function () { return taps === 1 && holds === 1 || 'taps ' + taps + ', holds ' + holds; }, 'a short tap runs the tap')
      // a finger kept down well after the hold (it outlasted a 1.5 s swallow)
      ['do']('a long hold, 2.5 s', function () { mouse('mousedown', 60, 220, el); })
      .wait(2500)
      ['do']('let go: mouseup and its click', function () { mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .ok(function () { return taps === 1 && holds === 2 || 'taps ' + taps + ', holds ' + holds; }, 'the hold ran, the tap didn’t')
      ['do']('a hold let go off the button, then a tap', function () { mouse('mousedown', 60, 220, el); })
      .wait(700)
      ['do']('let go off the button (no click)', function () { mouse('mouseup', 300, 600, document.body); })
      .wait(300)
      ['do']('tap', function () { mouse('mousedown', 60, 220, el); mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .ok(function () { return taps === 2 && holds === 3 || 'taps ' + taps + ', holds ' + holds; }, 'the next press ended the swallow: the tap ran')
      ['do']('a hold, then a click somewhere else, then a click on the button (no presses: as the runner taps)', function () {
        mouse('mousedown', 60, 220, el);
      })
      .wait(700)
      ['do']('the two clicks', function () { mouse('click', 300, 600, document.body); mouse('click', 60, 220, el); })
      .ok(function () { return taps === 3 && holds === 4 || 'taps ' + taps + ', holds ' + holds; }, 'a click elsewhere ended the swallow: the second click tapped')
      ['do']('clean up', function () { el.parentNode.removeChild(el); });
  });

  T('What counts: up from the bar, down from the top, in from the left; not short, slanted, from a field, over a dialog or switched off', function (t) {
    var G = KOS.gestures, r, field;
    t['do']('home first', function () { KOS.shell.home(); r = rem(); })
      .ok(function () { return G.judge(200, silkTop() + 10, 200, silkTop() - 5 * r, document.body) === 'home'; }, 'up from the bar: Home')
      .ok(function () { return G.judge(200, 5, 200, 6 * r, document.body) === 'quick'; }, 'down from the top: Quick settings')
      .ok(function () { return G.judge(4, 300, 6 * r, 300, document.body) === 'back'; }, 'in from the left edge: back')
      .ok(function () { return G.judge(200, silkTop() + 10, 200, silkTop() - 1 * r, document.body) === null; }, 'too short: nothing')
      .ok(function () { return G.judge(200, silkTop() + 10, 200 + 6 * r, silkTop() - 4 * r, document.body) === null; }, 'more sideways than up: nothing')
      .ok(function () { return G.judge(200, 300, 200, 300 + 6 * r, document.body) === null; }, 'down from the middle: nothing (that is scrolling)')
      .ok(function () { return G.judge(5 * r, 300, 12 * r, 300, document.body) === null; }, 'right from the middle: nothing')
      .ok(function () {
        var was = G.lateDown;
        G.lateDown = 48;
        var late = G.judge(44, 300, 400, 300, document.body), far = G.judge(1.1 * r + 60, 300, 1.1 * r + 60 + 8 * r, 300, document.body);
        G.lateDown = was;
        return late === 'back' && far === null || 'pressed at 44: ' + late + ', further in: ' + far;
      }, 'on the Kindle, a swipe in from the edge counts when its press comes 40 px late (and no further in)')
      ['do']('a text field', function () { field = document.createElement('input'); })
      .ok(function () { return G.judge(4, 300, 6 * r, 300, field) === null; }, 'from a text field: nothing')
      .ok(function () { return G.judge(4, 300, 6 * r, 300, document.createElement('canvas')) === null; }, 'from a drawing: nothing')
      ['do']('a dialog', function () { KOS.ui.alert('ST dialog', 'Over everything'); })
      .ok(function () { return G.judge(4, 300, 6 * r, 300, document.body) === null; }, 'over a dialog: nothing')
      .tap('OK')
      ['do']('gestures off', function () { KOS.settings.apply({ gestures: false }); })
      .ok(function () { return G.judge(4, 300, 6 * r, 300, document.body) === null; }, 'switched off: nothing')
      ['do']('gestures on', function () { KOS.settings.apply({ gestures: true }); });
  });

  T('Real swipes: Home from an app, Quick settings, back; off in Settings, on again', function (t) {
    t.launch('clock');
    swipe(t, 'swipe up from the bottom bar', function () { return W() / 2; }, function () { return silkTop() + 8; }, function () { return W() / 2; }, function () { return silkTop() - 6 * rem(); })
      .until(function () { return KOS.shell.current === null; }, 'Home');
    swipe(t, 'swipe down from the top', function () { return W() / 2; }, function () { return 4; }, function () { return W() / 2; }, function () { return 8 * rem(); })
      .until(sheetOpen, 'Quick settings')
      .back()
      .until(function () { return !sheetOpen(); }, 'closed');
    t.launch('settings').tap('Accessibility');
    swipe(t, 'swipe in from the left edge', function () { return 3; }, function () { return H() / 2; }, function () { return 8 * rem(); }, function () { return H() / 2; })
      .until(function () { return KOS.shell.current === 'settings' && ST.norm(ST.layer().querySelector('.bar-t').textContent).indexOf('Settings') === 0; }, 'back on the Settings list')
      // the runner's taps are clicks without a press: past the swipe's own
      .wait(450)
      .tap('Accessibility')
      .tap('switch Swipe gestures')
      .setting('gestures', function (v) { return v === false; });
    swipe(t, 'swipe in from the left edge, switched off', function () { return 3; }, function () { return H() / 2; }, function () { return 8 * rem(); }, function () { return H() / 2; })
      .wait(400)
      .ok(function () { return ST.norm(ST.layer().querySelector('.bar-t').textContent).indexOf('Accessibility') === 0; }, 'still on Accessibility')
      .tap('switch Swipe gestures')
      .setting('gestures', function (v) { return v === true; });
    // the swipe's own click is not a tap, but a new press straight after is
    swipe(t, 'swipe in from the left edge', function () { return 3; }, function () { return H() / 2; }, function () { return 8 * rem(); }, function () { return H() / 2; })
      ['do']('press and tap Accessibility at once', function () {
        var row = ST.find('Accessibility'), b = row.getBoundingClientRect();
        mouse('mousedown', b.left + 20, b.top + b.height / 2, row);
        mouse('mouseup', b.left + 20, b.top + b.height / 2, row);
        row.click();
      })
      .until(function () { return ST.norm(ST.layer().querySelector('.bar-t').textContent).indexOf('Accessibility') === 0; }, 'it opens: the tap counted')
      .home();
  });
})();

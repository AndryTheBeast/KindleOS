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

  // ---- the screen goes deaf (js/finger.js, kernel/finger.go)
  //
  // On 30 December 2026 the Kindle's own screen server stopped taking touches: the panel
  // sent every tap, no page ever got one, and KindleOS looked frozen. Here the panel is
  // played (POST /api/system/finger {glass}), and the page gets nothing else.
  function k() { var can = (KOS.shell.status || {}).can; return can && can.width ? W() / can.width : 1; }
  function px(x, y) { return [Math.round(x / k()), Math.round(y / k())]; }
  function mid(el) { var r = el.getBoundingClientRect(); return px(r.left + r.width / 2, r.top + r.height / 2); }
  function onGlass(t, what, points) {
    return t.step('on the glass: ' + what, function (done) {
      var p;
      try { p = points(); } catch (e) { return done('not there: ' + e.message); }
      KOS.post('/api/system/finger', { glass: p }, function (err) { done(err ? err.message : null); });
    });
  }
  function tapGlass(t, what, find) {
    return onGlass(t, 'a tap on ' + what, function () { var c = mid(find()); return [['d', c[0], c[1]], ['u', c[0], c[1]]]; });
  }
  function stat() { return document.querySelector('#silk .sk-stat'); }
  function deafen(t) {
    t.home().api('POST', '/api/system/finger', { again: true }, function (d) { return d.deaf === false || JSON.stringify(d); }).wait(500);
    tapGlass(t, 'the control center’s corner', stat).wait(300);
    tapGlass(t, 'the same once more', stat)
      .ok(function () { return !sheetOpen(); }, 'nothing opens: the screen server took none of them');
    return t.until(function () { return KOS.finger.deaf && /stopped feeling touches/.test(ST.textIn(ST.layer())); }, 'KindleOS noticed, and says what happened', 9000);
  }

  T('The Kindle’s screen takes no touches any more: KindleOS notices and reads the glass itself', function (t) {
    var row, at0, was, holds = 0, el;
    t['do']('it wasn’t told before', function () { try { localStorage.removeItem('kos.fingerTold'); } catch (e) { /* then it is */ } });
    deafen(t);
    tapGlass(t, 'Later', function () { return ST.find('Later'); })
      .until(function () { return !KOS.ui.hasOverlay(); }, 'a tap that came from the glass closed it');
    tapGlass(t, 'the control center’s corner', stat)
      .until(sheetOpen, 'the control center opens');
    onGlass(t, 'a tap beside it', function () { var c = px(W() / 2, 6); return [['d', c[0], c[1]], ['u', c[0], c[1]]]; })
      .until(function () { return !sheetOpen(); }, 'and closes');
    t.launch('settings');
    onGlass(t, 'a drag up the list', function () {
      row = ST.layer().querySelector('.body'); at0 = row.scrollTop; was = KOS.settings.get('scrollMode', 'finger');
      var a = px(W() / 2, H() * 0.7), i, l = [['d', a[0], a[1]]];
      for (i = 1; i <= 6; i++) l.push(['m', a[0], a[1] - Math.round(i * H() * 0.07 / k())]);
      l.push(['u', a[0], a[1] - Math.round(6 * H() * 0.07 / k())]);
      return l;
    })
      .until(function () { return row.scrollTop > at0 || 'scrolled to ' + row.scrollTop + ' (' + was + ')'; }, 'the list moves')
      .wait(500)
      .ok(function () { return ST.norm(ST.layer().querySelector('.bar-t').textContent).indexOf('Settings') === 0; }, 'and no row under the finger opened');
    t.launch('notes').tap('New note').until(function () { return !!ST.layer().querySelector('textarea'); }, 'a new note');
    tapGlass(t, 'the note’s text', function () { return ST.layer().querySelector('textarea'); })
      .until(function () { return KOS.keyboard.shown() || 'no keys'; }, 'the keyboard comes');
    KOS.util.each(['h', 'i'], function (c) {
      tapGlass(t, 'the key ' + c, function () { return ST['find']({ text: 'Key ' + c, 'in': '#kbd' }); }).wait(250);
    });
    t.until(function () { var v = ST.layer().querySelector('textarea').value; return /hi$/i.test(v) || 'it reads “' + v + '”'; }, 'both letters are written')
      .home();
    t['do']('something that can be held', function () {
      el = document.createElement('button');
      el.style.cssText = 'position:absolute;left:40px;top:200px;width:120px;height:60px;z-index:9999';
      document.body.appendChild(el);
      KOS.ui.hold(el, function () { holds++; });
    });
    onGlass(t, 'press it', function () { var c = mid(el); return [['d', c[0], c[1]]]; }).wait(1100);
    onGlass(t, 'and let go', function () { var c = mid(el); return [['u', c[0], c[1]]]; })
      .ok(function () { return holds === 1 || 'holds: ' + holds; }, 'a hold is a hold')
      ['do']('take it away', function () { document.body.removeChild(el); });
    // leaving KindleOS now would leave a person where nothing hears them
    t['do']('Quick settings', function () { KOS.shell.quickSettings(); }).until(sheetOpen, 'open').tap('Kindle UI')
      .until(function () { return /feels no touches now/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'Leave says that the Kindle’s Home wouldn’t hear')
      .tap('Cancel');
    // the server takes one again
    t.wait(800)['do']('a touch comes the ordinary way', function () { mouse('mousedown', W() / 2, 6); mouse('mouseup', W() / 2, 6); })
      .until(function () { return !KOS.finger.deaf; }, 'the page plays none any more')
      .api('GET', '/api/system/finger', null, function (d) { return d.deaf === false || JSON.stringify(d); });
    tapGlass(t, 'the control center’s corner', stat).wait(600)
      .ok(function () { return !sheetOpen(); }, 'the glass alone opens nothing now')
      .home();
  });

  T('A deaf screen is told once, also to a page that begins anew; Restart asks for one', function (t) {
    var said = 0;
    t['do']('it wasn’t told before', function () { try { localStorage.removeItem('kos.fingerTold'); } catch (e) { /* then it is */ } });
    deafen(t);
    tapGlass(t, 'Later', function () { return ST.find('Later'); }).until(function () { return !KOS.ui.hasOverlay(); }, 'closed')
      ['do']('the page hears it once more, as a new one does', function () { said = KOS.finger.played; KOS.events.emit('finger', { deaf: false }); KOS.events.emit('finger', { deaf: true }); })
      .wait(900)
      .ok(function () { return KOS.finger.deaf && !KOS.ui.hasOverlay(); }, 'it plays the glass, and says nothing a second time');
    tapGlass(t, 'the control center’s corner', stat).until(sheetOpen, 'and it does play it')
      .ok(function () { return KOS.finger.played === said + 1 || KOS.finger.played - said + ' presses for one'; }, 'each press once')
      .back();
    t.wait(800)['do']('a touch comes the ordinary way', function () { mouse('mousedown', W() / 2, 6); mouse('mouseup', W() / 2, 6); })
      .until(function () { return !KOS.finger.deaf; }, 'over')
      ['do']('it wasn’t told before', function () { localStorage.removeItem('kos.fingerTold'); });
    deafen(t);
    tapGlass(t, 'Restart', function () { return ST.find('Restart'); })
      .step('the Kindle was asked to restart', function (done) {
        var end = Date.now() + 5000;
        (function look() {
          ST.ask('kernel', { id: 'device-log', args: {} }, function (res) {
            var c = (res && res.data) || [];
            if (c.indexOf('reboot') >= 0) return done(null);
            if (Date.now() > end) return done('it was asked: ' + JSON.stringify(c).slice(0, 200));
            setTimeout(look, 200);
          });
        })();
      })
      .wait(800)['do']('a touch comes the ordinary way', function () { mouse('mousedown', W() / 2, 6); mouse('mouseup', W() / 2, 6); })
      .until(function () { return !KOS.finger.deaf; }, 'over')
      .home();
  });

  T('A press that both the Kindle and the glass bring counts once', function (t) {
    var n = 0, el;
    t['do']('it was told before', function () { localStorage.removeItem('kos.fingerTold'); });
    deafen(t);
    tapGlass(t, 'Later', function () { return ST.find('Later'); }).until(function () { return !KOS.ui.hasOverlay(); }, 'closed')
      ['do']('a button that counts', function () {
        el = document.createElement('button');
        el.style.cssText = 'position:absolute;left:40px;top:200px;width:120px;height:60px;z-index:9999';
        document.body.appendChild(el);
        el.addEventListener('click', function () { n++; }, false);
      });
    tapGlass(t, 'it', function () { return el; }).until(function () { return n === 1 || 'counted ' + n; }, 'the glass brought it')
      ['do']('and the Kindle brings the same one', function () { mouse('mousedown', 60, 220, el); mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .wait(200)
      .ok(function () { return n === 1 || 'counted ' + n + ' times'; }, 'once')
      .ok(function () { return !KOS.finger.deaf; }, 'and the glass is left alone from here on')
      ['do']('the next one, the ordinary way', function () { mouse('mousedown', 60, 220, el); mouse('mouseup', 60, 220, el); mouse('click', 60, 220, el); })
      .ok(function () { return n === 2 || 'counted ' + n; }, 'counts')
      ['do']('take it away', function () { document.body.removeChild(el); })
      .home();
  });
})();

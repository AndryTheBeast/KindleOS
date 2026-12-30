/*
 * KOS.finger: the page's half of kernel/finger.go.
 *
 * The Kindle's own screen server can stop taking touches while everything else
 * goes on (30 December 2026: the panel sent 42 taps, none reached the page).
 * kosd listens to the panel as well. When presses reach nobody it asks this
 * page ("fingerAsk"), and if the page had none either, it hands over what the
 * finger does ("finger": {deaf: true}). Then the presses, moves and lifts are
 * played here as the mouse events that the Kindle's browser makes of a finger.
 * The first real press that comes the ordinary way ends it.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, D = KOS.drive, STALE = 1500, TOLD = 'kos.fingerTold';
  var real = 0, line = 0, on = null, playedAt = 0, twice = false;
  var F = KOS.finger = { deaf: false, played: 0 };

  // Every press this page gets, whoever is asked first about it (readers.js eats
  // them while a still page shows): the mouse is all that the Kindle's browser sends.
  U.each(['mousedown', 'mouseup', 'click'], function (type) {
    window.addEventListener(type, function (e) {
      if (D.playing) return;
      if (type === 'mousedown') {
        real = Date.now();
        // The server is back. A press that both of them brought counts once: its lift and
        // its click go the same way as the press.
        twice = F.deaf && real - playedAt < 700;
        if (F.deaf) { stop(); KOS.post('/api/system/finger', { again: true }); }
      }
      if (!twice) return;
      if (type === 'click') twice = false;
      e.preventDefault(); e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }, true);
  });

  // the panel's points are the screen's pixels; the page may count in others
  function scale() {
    var can = (KOS.shell && KOS.shell.status || {}).can;
    return can && can.width ? window.innerWidth / can.width : 1;
  }
  function at(x, y) { return document.elementFromPoint(x, y) || document.body; }

  function play(p) {
    var k = scale(), x = Math.min(window.innerWidth - 1, p.x * k), y = Math.min(window.innerHeight - 1, p.y * k), el, both;
    if (p['do'] === 'd') {
      if (Date.now() - p.at > STALE) { on = null; return; } // (the page was busy: a tap from before is a tap on what isn't there any more)
      on = at(x, y);
      playedAt = Date.now();
      F.played++;
      if (D.mouse(on, 'mousedown', x, y) && window.KOSField.editable(on) && document.activeElement !== on) {
        try { on.focus(); } catch (e) { /* gone meanwhile */ }
      }
      return;
    }
    if (!on) return;
    playedAt = Date.now();
    el = at(x, y);
    if (p['do'] === 'm') { D.mouse(el, 'mousemove', x, y); return; }
    D.mouse(el, 'mouseup', x, y);
    both = on === el || el.contains(on) ? el : on.contains(el) ? on : null;
    on = null;
    // (as the browser does: a click where it was pressed and let go on the same thing)
    if (both && both !== document.body && both !== document.documentElement) D.mouse(both, 'click', x, y);
  }

  function listen(mine, last) {
    if (mine !== line || !F.deaf) return;
    KOS.get('/api/system/finger?after=' + last, function (err, d) {
      if (mine !== line || !F.deaf) return;
      if (err || !d) { setTimeout(function () { listen(mine, last); }, 1000); return; }
      if (!d.deaf) { stop(); return; }
      // the next question is on its way before anything is done with this answer (kos.js, KOS.events)
      setTimeout(function () { listen(mine, d.last || last); }, 0);
      U.each(d.points || [], function (p) { play(p); });
    }, { timeout: 40000 });
  }
  function begin() {
    if (F.deaf) return;
    F.deaf = true;
    line++;
    on = null;
    var mine = line;
    KOS.get('/api/system/finger', function (err, d) {
      if (mine !== line) return;
      listen(mine, d && d.last || 0);
      tell(d && d.since || 1);
    });
  }
  function stop() { F.deaf = false; on = null; line++; }

  // Said once each time it happens, not to every page that starts meanwhile.
  function tell(since) {
    var was = null;
    try { was = localStorage.getItem(TOLD); localStorage.setItem(TOLD, String(since)); } catch (e) { /* then it is said again */ }
    if (was === String(since)) return;
    KOS.ui.confirm('The Kindle stopped feeling touches', 'Its own screen program takes none any more, so KindleOS reads the glass itself. Everything here works as before, only the Kindle’s own pages would not hear you. Restarting the Kindle mends it, and takes about a minute.', 'Restart', function () {
      KOS.post('/api/system/reboot', {});
    }, false, 'Later');
  }

  KOS.events.on('fingerAsk', function () { KOS.post('/api/system/finger', { heard: real }); });
  KOS.events.on('finger', function (d) { if (d && d.deaf) begin(); else stop(); });
})(KOS);

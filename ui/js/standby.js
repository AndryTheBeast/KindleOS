/*
 * KindleOS standby: a desk clock while the Kindle charges.
 *
 * With Settings › Display › Standby on, a Kindle on the charger stays awake
 * (kernel/standby.go) and, after a few minutes untouched, shows a big clock,
 * the date, the next event, the weather and the charge. A tap leaves it;
 * unplugging closes it. At night (the night light's night or wind-down, or the
 * Ink theme) it is white on black, so the room stays dark.
 *
 * With standby.show = "wall" it opens the Wall instead (on top of what was
 * open, so unplugging goes back to it); taps work the Wall's tiles, and its
 * menu's "Leave the wall" leaves. When the Wall can't open (App lock) it is
 * the desk clock. Standby never covers a Wall already showing.
 *
 * KOS.standby: { shown(), show(), hide(), tick(), touched() } — tick() is what
 * the minute timer runs, so the self-test can call it after moving lastTouch.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, h = KOS.ui.h, ui = KOS.ui;
  var view = null;

  // on its charger (a full Kindle says it isn't charging, with the cable still in)
  function charging() { var s = KOS.shell.status; return !!(s && (s.charging || s.plugged)); }
  function on() { return !!KOS.settings.get('standby.on', false); }
  function after() { return Math.max(1, +KOS.settings.get('standby.after', 2) || 2) * 60000; }
  // the Wall instead of the desk clock, when it's chosen and can open
  function wallMode() { return KOS.settings.get('standby.show', 'clock') === 'wall' && !!KOS.apps.get('wall') && !KOS.appLock.locked('wall'); }

  function nextEvent() {
    var CU = KOS.calendarUtil;
    var n = CU ? CU.upcoming(CU.all(), 1)[0] : null;
    if (!n || KOS.appLock.locked('calendar')) return null;
    var ev = n.event;
    return n.when + (ev.allDay || !ev.time ? '' : ', ' + KOS.time.clock(new Date(n.date.getFullYear(), n.date.getMonth(), n.date.getDate(), +ev.time.split(':')[0], +ev.time.split(':')[1]))) + ' · ' + (ev.title || 'Untitled');
  }
  function weather() {
    var f = KOS.forecast.now();
    if (!f) return null;
    return KOS.util.deg(f.temp) + ' ' + (f.text || '') + (f.place ? ' · ' + f.place : '');
  }

  var S = KOS.standby = {
    lastTouch: Date.now(),
    wall: false, // standby opened the Wall
    shown: function () { return !!view || (S.wall && KOS.shell.current === 'wall'); },
    touched: function () { S.lastTouch = Date.now(); },
    show: function () {
      if (S.shown()) return;
      if (wallMode()) {
        S.wall = true;
        KOS.shell.launch('wall', null, { stack: true });
        KOS.screen.clean();
        return;
      }
      var dark = KOS.settings.get('theme') === 'ink';
      var timeEl = h('div', { cls: 'sb-time' }), dateEl = h('div', { cls: 'sb-date' });
      var lines = h('div', { cls: 'sb-lines' });
      var box = h('div', { cls: 'standby' + (dark ? ' dark' : ''), role: 'dialog', 'aria-label': 'Standby' }, [dateEl, timeEl, lines,
        h('div', { cls: 'sb-hint', text: 'Tap to leave' })]);
      var flashes = 0;
      function line(icon, text) { if (text) lines.appendChild(h('div', { cls: 'sb-line' }, [ui.icon(icon), h('span', { text: text })])); }
      function paint() {
        var now = KOS.time.now();
        // the 12-hour clock's AM/PM small after the digits, and the time no
        // wider than the screen at any text size
        var c = KOS.time.clock(now), m = /^(.*?)\s*([AP]M)$/.exec(c);
        function put(t) {
          ui.put(timeEl, t);
          if (m) timeEl.appendChild(h('span', { cls: 'sb-ampm', text: m[2] }));
        }
        // the size is chosen with the widest time and room for the largest
        // shift that centres one: with the last minute's own it went from 256
        // to 240 px of height a minute later (on the Kindle, 25 Dec 2026)
        put('00:00');
        timeEl.style.fontSize = '';
        timeEl.style.textIndent = '0.15em';
        for (var i = 0; i < 12 && timeEl.scrollWidth > timeEl.clientWidth; i++) timeEl.style.fontSize = (7 - (i + 1) * 0.4) + 'rem';
        put(m ? m[1] : c);
        ui.midInk(timeEl); // (its ink on the screen's middle: 4 px to the right with a 4 at the end, 13 with AM in Mono)
        dateEl.textContent = KOS.time.dateLong(now);
        ui.clear(lines);
        line('calendar', nextEvent());
        line('cloud', weather());
        var st = KOS.shell.status || {};
        line('battery', (st.charging ? 'Charging' : st.plugged ? 'On the charger' : 'On battery') + (st.battery !== undefined ? ' · ' + st.battery + '%' : ''));
      }
      var close = ui.overlay(box, { dismissable: false, onclose: function () {
        view = null;
        if (stop) stop();
        S.touched();
        KOS.screen.clean();
      } });
      // painted once it is on the page: before, nothing could be measured, and
      // at the largest text the time was cut on the right until the next minute
      paint();
      KOS.forecast.watch(box, function () { paint(); });
      ui.tap(box, function () { close(); });
      // a minute's change is a small redraw; a flash every half hour cleans the ghosts
      var stop = KOS.time.everyMinute(function () {
        paint();
        if (++flashes % 30 === 0) KOS.screen.clean();
      });
      view = { close: close, box: box };
      // white on black at night
      KOS.get('/api/nightlight', function (err, st) {
        if (view && st && st.phase !== 'day') U.addClass(box, 'dark');
      });
      KOS.screen.clean();
    },
    hide: function () {
      if (view) return view.close();
      if (S.wall) {
        S.wall = false;
        if (KOS.shell.current === 'wall') KOS.shell.back();
      }
    },
    // shown when it should be: on, charging, untouched long enough, nothing else over the screen
    tick: function () {
      if (view) { if (!charging() || !on()) S.hide(); return; }
      if (S.wall && KOS.shell.current !== 'wall') S.wall = false; // left the Wall
      if (S.wall) { if (!charging() || !on()) S.hide(); return; }
      if (!on() || !charging() || KOS.kids.on() || KOS.shell.alarmActive || KOS.readers.covered) return;
      if (KOS.shell.current === 'wall') return; // the Wall is a standby screen already
      if (Date.now() - S.lastTouch < after()) return;
      if (ui.hasOverlay()) return; // a dialog is open: leave it be
      S.show();
    }
  };

  document.addEventListener('touchstart', S.touched, true);
  document.addEventListener('mousedown', S.touched, true);
  document.addEventListener('keydown', S.touched, true);
  setInterval(S.tick, 30000);
  KOS.events.on('system', function () { setTimeout(S.tick, 50); });
})(window.KOS);

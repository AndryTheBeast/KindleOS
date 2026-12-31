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
 * With standby.show = "pet" (or "Beside the clock" in the Companion's room) the
 * time stands over the pet's own day: its room, its garden, your shelves, as it
 * goes about them by the clock (kernel/petlife.go, /api/pet/company). The
 * picture changes twice an hour at the most, with a minute that is drawn
 * anyway. A tap on it is a talk with it; anywhere else a tap leaves.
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

  // the Companion, when it is chosen, out of its egg and may show itself
  function petMode() { return KOS.settings.get('standby.show', 'clock') === 'pet' && petThere(); }
  function petThere() { var g = KOS.pet && KOS.pet.peek(); return !!g && !g.egg && KOS.pet.around(); }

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
    // how: 'pet' when its owner asked for it in its room (then it stays till a tap, also off the charger)
    show: function (how) {
      if (S.shown()) return;
      if (how === 'pet' || petMode()) return besidePet(how === 'pet');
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
      if (view) { if (!view.asked && (!charging() || !on())) S.hide(); return; }
      if (S.wall && KOS.shell.current !== 'wall') S.wall = false; // left the Wall
      if (S.wall) { if (!charging() || !on()) S.hide(); return; }
      if (!on() || !charging() || KOS.kids.on() || KOS.shell.alarmActive || KOS.readers.covered) return;
      if (KOS.shell.current === 'wall') return; // the Wall is a standby screen already
      if (Date.now() - S.lastTouch < after()) return;
      if (ui.hasOverlay()) return; // a dialog is open: leave it be
      S.show();
    }
  };

  // ------------------------------------------------- the pet beside the clock
  function besidePet(asked) {
    var dark = KOS.settings.get('theme') === 'ink';
    var dateEl = h('div', { cls: 'sb-date' }), timeEl = h('div', { cls: 'sb-time' }), pic = h('div', { cls: 'sb-pic', role: 'button', 'data-kind': 'the pet beside the clock' });
    var line = h('div', { cls: 'sb-says' }), hint = h('div', { cls: 'sb-hint' });
    var box = h('div', { cls: 'standby sb-pet' + (dark ? ' dark' : ''), role: 'dialog', 'aria-label': 'Beside the clock' }, [dateEl, timeEl, pic, line, hint]);
    var due = 0, turns = 0, gone = false, name = '', toTalk = false;
    function clock() {
      var now = KOS.time.now(), c = KOS.time.clock(now), m = /^(.*?)\s*([AP]M)$/.exec(c);
      ui.put(timeEl, m ? m[1] : c);
      if (m) timeEl.appendChild(h('span', { cls: 'sb-ampm', text: m[2] }));
      ui.midInk(timeEl);
      dateEl.textContent = KOS.time.dateLong(now);
    }
    // its picture is as high as the room between the time and its line
    function room() {
      var w = pic.clientWidth, top = pic.getBoundingClientRect().top, rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
      var foot = box.getBoundingClientRect().bottom - hint.offsetHeight - 1.3 * rem - 3.4 * rem - 1.6 * rem;
      var high = Math.floor(Math.max(0.45 * w, Math.min(1.05 * w, foot - top)));
      pic.style.height = high + 'px';
      return { w: w, h: pic.clientHeight }; // (what its frame leaves inside: the picture's foot was cut by the frame's 4 px)
    }
    function look() {
      var at = room(), k = ui.panelRatio();
      due = Date.now() + 30 * 60000;
      KOS.get('/api/pet/company?w=' + Math.round(at.w * k) + '&h=' + Math.round(at.h * k), function (err, r) {
        if (gone) return;
        if (err && /no companion/.test(err.message || '')) { KOS.pet.changed(); return close(); } // (it has moved away meanwhile: the desk clock comes in its own time)
        if (err || !r || !r.picture) { if (!pic.firstChild) line.textContent = ui.said(err && err.message || 'No answer'); return; }
        name = r.name;
        due = Date.now() + Math.max(60000, r.next || 0);
        var key = [at.w, at.h, r.picture.length, r.line].join('|');
        if (pic.getAttribute('data-pic') !== key) {
          pic.setAttribute('data-pic', key);
          pic.innerHTML = r.picture;
          var svg = pic.firstChild;
          svg.style.width = at.w + 'px';
          svg.style.height = at.h + 'px';
          svg.style.display = 'block';
          ui.line(line, ui.counts(r.line)); // (“Pip plays by itself for a / while.” in the largest Mono, on the Kindle: no last word alone)
          KOS.screen.changed(0.6);
        }
        // on one line, clear of the edges: a long name and the widest letters say less
        U.each(['Tap ' + name + ' to talk, anywhere else to leave', 'Tap it to talk, anywhere else to leave', 'Tap ' + name + ' to talk', 'Tap it to talk'], function (says) {
          if (hint.getAttribute('data-one')) return;
          hint.textContent = says;
          if (hint.offsetHeight <= 1.8 * parseFloat(window.getComputedStyle(hint).fontSize)) hint.setAttribute('data-one', '1');
        });
        hint.removeAttribute('data-one');
      });
    }
    hint.textContent = 'Tap to leave';
    var stop = null, close = ui.overlay(box, { dismissable: false, onclose: function () {
      gone = true;
      view = null;
      if (stop) stop();
      S.touched();
      KOS.screen.clean();
      if (toTalk && KOS.pettalk) KOS.pettalk.go();
    } });
    clock();
    look();
    ui.tap(pic, function (e) { toTalk = !!name; if (e && e.stopPropagation) e.stopPropagation(); close(); });
    ui.tap(box, function () { close(); });
    stop = KOS.time.everyMinute(function () {
      clock();
      if (Date.now() >= due) look();
      if (++turns % 30 === 0) KOS.screen.clean();
    });
    view = { close: close, box: box, asked: asked, look: look };
    KOS.get('/api/nightlight', function (err, st) { if (view && !gone && st && st.phase !== 'day') U.addClass(box, 'dark'); });
    KOS.screen.clean();
  }
  S.pet = function () { return !!view && U.hasClass(view.box, 'sb-pet'); }; // (for the self-test)

  document.addEventListener('touchstart', S.touched, true);
  document.addEventListener('mousedown', S.touched, true);
  document.addEventListener('keydown', S.touched, true);
  setInterval(S.tick, 30000);
  KOS.events.on('system', function () { setTimeout(S.tick, 50); });
})(window.KOS);

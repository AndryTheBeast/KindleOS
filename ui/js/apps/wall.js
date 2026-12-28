/*
 * Wall: a full-screen dashboard for a Kindle on the wall or the fridge.
 *
 * The time and the date, the weather, today's events, the tasks that are due,
 * and tiles from Home Assistant (kernel/homeassistant.go talks to it, so the
 * token never reaches the page). A tile shows a sensor's value, or a light's,
 * switch's or fan's on and off; tapping one of those works it, and a scene or
 * a script runs. Locks, alarms and covers are only shown. A number sensor's
 * tile draws its last 24 hours as a line (GET /api/ha/history, a canvas drawn
 * once the tile is on the page); a thermostat (climate) is a full-width tile
 * with − and + for its target (POST /api/ha/climate, sent once the taps stop).
 * Tiles keep one height when any has a graph, so the two columns stay even;
 * a full-width tile waits for the half-width row before it to fill.
 *
 * The screen stays on while the Wall shows (POST /api/wall/awake, renewed
 * every 5 minutes; the kernel lets go 15 minutes after the last one). The
 * minute changes only the time; the tiles are read again every 5 minutes, and
 * a full refresh every hour clears the E-Ink ghosting.
 *
 * Storage: kv wall/config { tiles: [entity ids], weather, events, tasks: bool }
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var db = KOS.kv('wall');

  function injectCss() {
    if (document.getElementById('wall-css')) return;
    var s = document.createElement('style');
    s.id = 'wall-css';
    s.textContent = [
      '.wall { padding: 1.1rem 1.1rem 0; }',
      '.wall-head { display: table; width: 100%; table-layout: fixed; margin-bottom: 0.4rem; }',
      '.wall-head > div { display: table-cell; vertical-align: middle; }',
      '.wall-now { width: 62%; }',
      '.wall-time { font-size: 4rem; font-weight: bold; line-height: 1.3; margin: -0.15em 0; white-space: nowrap; overflow: hidden; }', // the line taller than its digits: a book font's 3 and 4 hang below it,
      '.wall-time small { font-size: 0.3em; margin-left: 0.15em; }',
      '.wall-date { font-size: 1.15rem; margin-top: 0.5rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-wx { text-align: right; }',
      '.wall-wx .ic { width: 2.6rem; height: 2.6rem; }',
      '.wall-wx b { display: block; font-size: 1.6rem; line-height: 1.2; }',
      '.wall-wx span { display: block; font-size: 0.9rem; color: #444; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-wx .wx-sky { font-size: 1.1rem; color: #000; }',
      '.wall .section-title { margin-top: 1.1rem; position: relative; }',
      '.wall-n { position: absolute; right: 0; }', // each is first in a box of its own, where the shell leaves no room above
      '.wall-line { padding: 0.55rem 0; border-bottom: 1px dotted #777; font-size: 1.1rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-line:last-child { border-bottom: 0; }',
      '.wall-line b { display: inline-block; min-width: 5.4rem; }', // "Overdue" and "10:30 AM" inside it, so the words line up
      '.wall-line.done { color: #767676; }',
      '.wall-line.done span { text-decoration: line-through; }', // the words, not the gap before them
      '.wall-none { padding: 0.55rem 0; font-size: 1.1rem; color: #444; }',
      '.wall-tiles { margin: 0 -0.4rem; }',
      '.wall-tiles:after { content: ""; display: table; clear: both; }',
      '.wall-tile { float: left; width: 50%; padding: 0 0.4rem 0.8rem; box-sizing: border-box; }',
      '.wall-tile > div { border: 2px solid #000; border-radius: 0.55rem; padding: 0.7rem 0.8rem; min-height: 5.2rem; box-sizing: border-box; position: relative; }',
      '.wall-tile.on > div { background: #000; color: #fff; }',
      '.wall-tile .ic { position: absolute; top: 0.7rem; right: 0.8rem; width: 1.5rem; height: 1.5rem; }',
      // line heights set, so a tile's height is known: 1.4 padding + 1.08 name
      // + 0.4 + 2.04 value (+ 0.4 + 1.6 graph, or 0.2 + 1.08 a line) + 4px border
      '.wall-tile .wt-name { font-size: 0.9rem; line-height: 1.2; padding: 0 2rem 0.12rem 0; margin-bottom: -0.12rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-tile .wt-val { font-size: 1.7rem; line-height: 1.3; font-weight: bold; margin: 0.315rem 0 -0.085rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-tile .wt-val small { font-size: 0.55em; font-weight: normal; margin-left: 0.15em; }',
      '.wall-tile.off .wt-val, .wall-tile.na .wt-val { font-weight: normal; }',
      // a sensor's last 24 hours; tiles of one height when a graph is on the wall
      '.wall-tile canvas { display: block; width: 100%; height: 1.6rem; margin-top: 0.4rem; }',
      '.wall-tiles.g .wall-tile > div { min-height: 7.4rem; }',
      // a thermostat: the whole width, its icon where every tile has it, − and + below it
      '.wall-tile.wide { width: 100%; }',
      // the name and value where every tile has them; the line (mode, the room
      // now) at the bottom, level with the buttons. A block, not a table: the
      // Kindle's WebKit ignores min-height on a table (CSS 2.1), so the tile
      // came out shorter than the others there
      '.wall-tile.wide .wt-main { padding-right: 6.2rem; }', // the buttons' width, as the table's column was
      '.wall-tile.wide .wt-btns { position: absolute; right: 0.8rem; bottom: 0.7rem; }',
      '.wall-tile.wide .wt-sub { position: absolute; left: 0.8rem; right: 7.6rem; bottom: 0.7rem; }',
      '.wall-tile .wt-sub { font-size: 0.9rem; line-height: 1.2; color: #444; margin-top: 0.2rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.wall-tile.on .wt-sub { color: #ddd; }',
      '.wall-tile .wt-btns { width: 6.2rem; text-align: right; white-space: nowrap; }',
      '.wall-tile .wt-btns .btn-ic { width: 2.6rem; height: 2.6rem; line-height: 2.6rem; border: 2px solid #000; border-radius: 0.55rem; }',
      '.wall-tile .wt-btns .btn-ic + .btn-ic { margin-left: 0.6rem; }',
      '.wall-tile .wt-btns .ic { top: 0; right: 0; }', // in the middle of its button: only the tile's own icon stands in a corner
      'body.f-mono .wall-tile .wt-name { font-size: 0.8rem; line-height: 1.35; }', // “Front door lock” whole, the tile as tall as before
      // large text: the time and the tiles' names and states whole
      'body.big-text .wall-time { font-size: 3.4rem; }',
      'body.big-text .wall-date { font-size: 1rem; white-space: normal; }',
      'body.big-text .wall-wx .wx-sky { font-size: 1rem; line-height: 1.2; white-space: normal; padding-left: 0.5rem; }', // “Partly clo…” (25 Dec 2026)
      'body.big-text .wall-tile .wt-name { font-size: 0.8rem; white-space: normal; word-wrap: break-word; line-height: 1.2; height: 2.04rem; }', // two lines and their tails
      // a name of three (“Front door lock” in Mono): all the tiles are that much taller
      'body.big-text .wall-tiles.n3 .wt-name { height: 3rem; }',
      'body.big-text .wall-tiles.n3 .wall-tile > div { min-height: 6.4rem; }',
      'body.big-text .wall-tiles.n3.g .wall-tile > div { min-height: 8.4rem; }',
      'body.big-text .wall-tile .wt-val { font-size: 1.3rem; }',
      'body.big-text .wall-tile.wide .wt-name { height: auto; }', // one line of the whole width: the room goes to the last line, which was cut ("now 2…")
      'body.big-text .wall-tile.wide .wt-sub { font-size: 0.8rem; white-space: normal; }',
      '.wall-foot { display: table; width: 100%; padding-bottom: 0.6rem; }',
      '.wall-foot > * { display: table-cell; vertical-align: middle; }',
      '.wall-foot > :first-child { font-size: 0.85rem; color: #444; }',
      '.wall-foot .btn-ic { margin-right: -0.45rem; }',
      'body.t-ink .wall-tile > div, body.t-ink .wall-tile .wt-btns .btn-ic { border-color: #fff; }',
      'body.t-ink .wall-tile .wt-sub { color: #bbb; }',
      'body.t-ink .wall-tile.on > div { background: #fff; color: #000; }',
      'body.t-ink .wall-tile.on .wt-sub { color: #444; }',
      'body.t-ink .wall-wx span, body.t-ink .wall-none, body.t-ink .wall-foot span { color: #bbb; }',
      'body.t-ink .wall-wx .wx-sky { color: #fff; }'
    ].join('\n');
    document.head.appendChild(s);
  }

  function config() {
    var c = db.peek('config', null) || {};
    return { tiles: c.tiles || [], weather: c.weather !== false, events: c.events !== false, tasks: c.tasks !== false };
  }
  function saveConfig(c) { db.put('config', c); }

  // what a tile shows
  var ON_WORDS = { on: 'On', off: 'Off', open: 'Open', closed: 'Closed', locked: 'Locked', unlocked: 'Unlocked', home: 'Home',
    not_home: 'Away', unavailable: 'Not there', unknown: 'Unknown', playing: 'Playing', paused: 'Paused', idle: 'Idle',
    armed_home: 'Armed', armed_away: 'Armed', disarmed: 'Off', opening: 'Opening', closing: 'Closing' };
  // a door or window sensor says open or closed, a motion sensor moving or still
  function stateWords(e) {
    if (e.domain === 'binary_sensor') {
      var on = e.state === 'on';
      if (/door|window|opening|garage/.test(e['class'] || '')) return on ? 'Open' : 'Closed';
      if (/motion|occupancy|presence/.test(e['class'] || '')) return on ? 'Moving' : 'Still';
    }
    if (e.domain === 'scene' || e.domain === 'script') return 'Run';
    return ON_WORDS[e.state] || e.state;
  }
  function tileIcon(e) {
    var c = e['class'] || '';
    if (e.domain === 'light') return 'bulb';
    if (e.domain === 'switch' || e.domain === 'input_boolean' || e.domain === 'fan') return 'toggle';
    if (e.domain === 'lock') return e.state === 'unlocked' ? 'unlock' : 'lock';
    if (e.domain === 'scene' || e.domain === 'script') return 'play';
    if (c === 'temperature' || e.domain === 'climate') return 'thermo';
    if (c === 'humidity' || c === 'moisture') return 'drop';
    if (/door|window|opening|garage/.test(c)) return 'door';
    if (c === 'battery') return 'battery';
    if (/motion|occupancy|presence/.test(c)) return 'user';
    return 'dot';
  }
  function isNumber(s) { return /^-?\d+(\.\d+)?$/.test(String(s)); }
  // a sensor with a number draws its day; a thermostat has − and +
  function graphed(e) { return e.domain === 'sensor' && isNumber(e.state); }
  function isClimate(e) { return e.domain === 'climate'; }
  var MODES = { heat: 'Heating', cool: 'Cooling', heat_cool: 'Auto', auto: 'Auto', dry: 'Drying', fan_only: 'Fan', off: 'Off' };
  function degrees(v) { return String(Math.round(v * 10) / 10); }
  // a canvas keeps the colour it was drawn in: the Wall on screen draws its
  // graphs again when the theme, font or text size changes
  var redrawGraphs = null;
  KOS.settings.onChange(function (p) {
    if (redrawGraphs && ('theme' in p || 'textScale' in p || 'font' in p || 'bigTargets' in p)) setTimeout(function () { if (redrawGraphs) redrawGraphs(); }, 50);
  });
  function tileValue(e) {
    if (isNumber(e.state)) {
      var n = +e.state, v = Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
      return { text: v, unit: e.unit || '' };
    }
    return { text: stateWords(e), unit: '' };
  }

  KOS.apps.register({
    id: 'wall', name: 'Wall', icon: 'wall', category: 'tools', fullscreen: true,
    open: function (ctx) {
      injectCss();
      var cfg = config();
      var states = {}, haErr = null, demo = false, updated = null;
      var p = ui.page({ noBar: true });
      var root = h('div', { cls: 'wall' });
      p.body.appendChild(root);
      var timeEl, dateEl, tilesEl, footEl;

      // ---------------------------------------------------------------- paint

      function paintTime() {
        if (!timeEl) return;
        var now = KOS.time.now(), c = KOS.time.clock(now), m = /^(.*?)\s*([AP]M)$/.exec(c);
        function say(clock) {
          ui.put(timeEl, clock);
          if (m) timeEl.appendChild(h('small', { text: m[2] }));
        }
        // no wider than its place at any text size, and the same size all day:
        // measured with the widest time, not with 9:59 (in Mono at 140% the
        // last digit of 15:32 was cut: the page wasn't on the screen yet when
        // it was measured)
        say('00:00');
        timeEl.style.fontSize = timeEl.style.textIndent = '';
        for (var s = 3.7; s > 1 && timeEl.scrollWidth > timeEl.clientWidth; s -= 0.2) timeEl.style.fontSize = s.toFixed(1) + 'rem';
        say(m ? m[1] : c);
        dateEl.textContent = KOS.time.dateLong(now);
        ui.leftInk(timeEl, dateEl); // (at 16:22 the 1 stood in from the day under it)
      }

      function weatherBox() {
        var el = h('div', { cls: 'wall-wx' });
        // (it hangs there for days: it asks for a new forecast by itself)
        if (cfg.weather) KOS.forecast.watch(el, function (f) { fillWeather(ui.clear(el), f); });
        return el;
      }
      function fillWeather(el, f) {
        if (!f) return;
        var d0 = f.daily && f.daily[0];
        var hiLo = d0 ? U.deg(d0.max) + ' / ' + U.deg(d0.min) : (f.place || '');
        // the temperature big; the sky and the high and low each on a line
        // of their own (at the largest text a sky of two words takes two lines, and the longest word its short one)
        // (the picture ends where the words do: each leaves other white at its side)
        var sky = KOS.sky(f), pic = h('div', { html: KOS.icon(sky) });
        pic.firstChild.style.marginRight = '-' + ({ moon: 0.38, fog: 0.33, sun: 0.16 }[sky] || 0.14) + 'rem';
        el.appendChild(pic);
        el.appendChild(h('b', { text: U.deg(f.temp) }));
        if (f.text) el.appendChild(h('span', { cls: 'wx-sky', text: f.text === 'Thunderstorm' && U.hasClass(document.body, 'big-text') ? 'Storm' : f.text }));
        el.appendChild(h('span', { text: hiLo }));
      }

      // the wall has room for four of each: how many there are stands at the end of the line
      function head(name, all, shown) {
        return h('div', { cls: 'caps section-title' }, [h('span', { text: name }), all.length > shown.length ? h('span', { cls: 'wall-n', text: shown.length + ' of ' + all.length }) : null]);
      }

      function eventsBox() {
        var CU = KOS.calendarUtil;
        if (!cfg.events || !CU || KOS.appLock.locked('calendar')) return null;
        var all = CU.eventsOn(CU.all(), KOS.time.now()), list = all.slice(0, 4);
        var box = h('div', null, [head('Today', all, list)]);
        if (!list.length) box.appendChild(h('div', { cls: 'wall-none', text: 'Nothing on the calendar' }));
        U.each(list, function (ev) {
          var p2 = (ev.time || '').split(':');
          var when = ev.allDay || !ev.time ? 'All day' : KOS.time.clock(new Date(2000, 0, 1, +p2[0] || 0, +p2[1] || 0));
          box.appendChild(h('div', { cls: 'wall-line' }, [h('b', { text: when }), ' ', h('span', { text: ev.title || 'Untitled' })]));
        });
        return box;
      }

      function tasksBox() {
        if (!cfg.tasks || !KOS.todayUtil || KOS.appLock.locked('todo')) return null;
        var t = U.ymd(KOS.time.now());
        var list = KOS.todayUtil.tasksToday().filter(function (it) { return it.due && it.due <= t; }), all = list;
        list = all.slice(0, 4);
        var box = h('div', null, [head('Tasks', all, list)]);
        if (!list.length) box.appendChild(h('div', { cls: 'wall-none', text: 'Nothing due today' }));
        U.each(list, function (it) {
          var line = h('div', { cls: 'wall-line' + (it.done ? ' done' : ''), role: 'checkbox', 'aria-checked': it.done ? 'true' : 'false' },
            [h('b', { text: it.due < t ? 'Overdue' : 'Today' }), ' ', h('span', { text: it.text })]);
          // tick it off from the wall (a repeating task adds its next one)
          ui.tap(line, function () {
            var before = KOS.kv('todo').peek('items', []) || [];
            var r = KOS.todoUtil.tick(before, it.id, !it.done, t);
            if (!r) return ui.toast('That task was removed');
            KOS.kv('todo').put('items', r.items);
            KOS.todoUtil.ticked(before, r, function () { if (KOS.shell.current === 'wall') render(); });
            it.done = !it.done;
            U.toggleClass(line, 'done', it.done);
            line.setAttribute('aria-checked', it.done ? 'true' : 'false');
          });
          box.appendChild(line);
        });
        return box;
      }

      // a thermostat: its target, the mode and the room now; − and + step
      // the target at once on the screen and send it once the taps stop
      var sendTarget = {};
      // (wanted: tapped and not answered yet; a Wall drawn again in that second
      // showed the old degrees, and the next tap counted from them)
      var wanted = {};
      function climateEl(id, e) {
        var step = e.step || 0.5, target = wanted.hasOwnProperty(id) ? wanted[id] : e.target;
        var valText = document.createTextNode(target !== undefined && target !== null ? degrees(target) : '–');
        var val = h('div', { cls: 'wt-val' }, [valText]);
        if (target !== undefined && target !== null) val.appendChild(h('small', { text: e.unit || '°' }));
        var sub = (MODES[e.state] || stateWords(e)) + (e.current !== undefined && e.current !== null ? ' · now\u00A0' + degrees(e.current) + (e.unit || '°') : '');
        var el = h('div', { cls: 'wall-tile wide' + (e.state === 'off' ? ' off' : '') + (e.state === 'unavailable' || e.state === 'unknown' ? ' na' : ''), 'aria-label': e.name + ': ' + valText.nodeValue + (e.unit || '°') }, [
          h('div', null, [
            h('div', { html: KOS.icon('thermo') }),
            h('div', { cls: 'wt-main' }, [h('div', { cls: 'wt-name', text: e.name }), val, h('div', { cls: 'wt-sub', text: sub })]),
            h('div', { cls: 'wt-btns' }, [
              h('button', { cls: 'btn-ic', 'aria-label': 'Lower ' + e.name, html: KOS.icon('minus'), onclick: function () { nudge(-1); } }),
              h('button', { cls: 'btn-ic', 'aria-label': 'Raise ' + e.name, html: KOS.icon('plus'), onclick: function () { nudge(1); } })
            ])
          ])
        ]);
        function nudge(d) {
          if (target === undefined || target === null) return ui.toast('Home Assistant gave no temperature for ' + e.name);
          var v = Math.round((target + d * step) / step) * step;
          if (e.max > e.min) v = Math.max(e.min, Math.min(e.max, v));
          v = Math.round(v * 100) / 100;
          if (v === target) return ui.toast(d > 0 ? 'That’s as warm as it goes' : 'That’s as cool as it goes');
          target = wanted[id] = v;
          valText.nodeValue = degrees(v);
          el.setAttribute('aria-label', e.name + ': ' + degrees(v) + (e.unit || '°'));
          KOS.screen.changed(0);
          clearTimeout(sendTarget[id]);
          sendTarget[id] = setTimeout(function () {
            acts++;
            KOS.post('/api/ha/climate', { id: id, target: v }, function (err, ne) {
              acts++;
              if (wanted[id] !== v) { if (!err) states[id] = ne; return; } // (tapped again meanwhile: that answer is on its way)
              delete wanted[id];
              if (err) ui.toast(err.message); // and the degrees it really has
              else states[id] = ne;
              if (el.offsetWidth) el.parentNode.replaceChild(climateEl(id, states[id] || e), el);
              else fillTiles();
            });
          }, 900);
        }
        return el;
      }

      // a sensor's last 24 hours, drawn when the tile is on the page
      var hist = {};
      function drawGraphs() {
        U.each(root.querySelectorAll('canvas[data-id]'), function (cv) {
          var d = hist[cv.getAttribute('data-id')];
          if (!d || !d.points || d.points.length < 2 || !cv.offsetWidth) return;
          var r = KOS.ui.canvasRatio(), W = cv.offsetWidth, H = cv.offsetHeight;
          cv.width = Math.round(W * r);
          cv.height = Math.round(H * r);
          var g = cv.getContext('2d');
          g.scale(r, r);
          var col = window.getComputedStyle(cv.parentNode, null).color;
          var t0 = d.points[0].t, t1 = d.points[d.points.length - 1].t, span = Math.max(1, t1 - t0);
          var lo = d.min, hi = d.max;
          if (hi - lo < 1) { lo -= (1 - (hi - lo)) / 2; hi = lo + 1; } // a flat day stays near the middle
          var pad = 2;
          function x(p) { return pad + (W - 2 * pad) * (p.t - t0) / span; }
          function y(p) { return pad + (H - 2 * pad) * (1 - (p.v - lo) / (hi - lo)); }
          g.strokeStyle = col;
          g.fillStyle = col;
          g.lineWidth = 2;
          g.lineJoin = 'round';
          g.lineCap = 'round';
          g.beginPath();
          U.each(d.points, function (p, i) { if (i) g.lineTo(x(p), y(p)); else g.moveTo(x(p), y(p)); });
          g.stroke();
          // now: a dot at the end
          var last = d.points[d.points.length - 1];
          g.beginPath();
          g.arc(x(last), y(last), 2.5, 0, 2 * Math.PI);
          g.fill();
        });
      }

      function plainId(id) { var s = id.slice(id.indexOf('.') + 1).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
      function tileEl(id) {
        // (before Home Assistant has answered: “Living room temperature”, not its sensor.living_room_temperature)
        var e = states[id] || { id: id, name: plainId(id), state: 'unknown', domain: id.split('.')[0] };
        if (isClimate(e)) return climateEl(id, e);
        var v = tileValue(e), on = e.toggle && e.state === 'on';
        var val = h('div', { cls: 'wt-val' }, [document.createTextNode(v.text)]);
        if (v.unit) val.appendChild(h('small', { text: v.unit }));
        var cls = 'wall-tile' + (on ? ' on' : '') + (e.state === 'off' ? ' off' : '') + (e.state === 'unavailable' || e.state === 'unknown' ? ' na' : '');
        var inner = h('div', null, [h('div', { html: KOS.icon(tileIcon(e)) }), h('div', { cls: 'wt-name', text: e.name }), val]);
        if (graphed(e)) {
          var d = hist[id];
          inner.appendChild(h('canvas', { 'data-id': id, 'aria-label': d ? 'Last 24 hours: ' + degrees(d.min) + ' to ' + degrees(d.max) + (e.unit ? ' ' + e.unit : '') : 'Last 24 hours' }));
        }
        var el = h('div', { cls: cls, 'aria-label': e.name + ': ' + v.text + (v.unit ? ' ' + v.unit : '') }, [inner]);
        if (e.toggle) {
          el.setAttribute('role', 'button');
          ui.tap(el, function () {
            acts++;
            KOS.post('/api/ha/toggle', { id: id }, function (err, ne) {
              acts++;
              if (err) return ui.toast(err.message);
              states[id] = ne;
              if (ne.domain === 'scene' || ne.domain === 'script') ui.toast(ne.name + ': done');
              var fresh = tileEl(id);
              if (el.parentNode) el.parentNode.replaceChild(fresh, el);
              fitNames();
            });
          });
        }
        return el;
      }

      function tilesBox() {
        tilesEl = h('div');
        fillTiles();
        return tilesEl;
      }
      function fillTiles() {
        if (!tilesEl) return;
        ui.clear(tilesEl);
        if (!cfg.tiles.length) {
          tilesEl.appendChild(h('div', { cls: 'caps section-title', text: 'Home' }));
          tilesEl.appendChild(h('div', { cls: 'wall-none', text: ui.lastTwo('Add tiles from Home Assistant: ⋯ › Edit the wall') }));
          return;
        }
        tilesEl.appendChild(h('div', { cls: 'caps section-title', text: 'Home' + (demo ? ' (a sample home)' : '') }));
        if (haErr) tilesEl.appendChild(h('div', { cls: 'wall-none', text: haErr }));
        var grid = h('div', { cls: 'wall-tiles' }), half = 0, waiting = [], any = false;
        // a full-width tile after an odd half-width one waits for the next
        // half-width tile, so no row is left half empty
        U.each(cfg.tiles, function (id) {
          var e = states[id] || { domain: id.split('.')[0] };
          if (graphed(e)) any = true;
          if (isClimate(e)) {
            if (half % 2) return waiting.push(id);
            grid.appendChild(tileEl(id));
            return;
          }
          grid.appendChild(tileEl(id));
          half++;
          if (!(half % 2)) while (waiting.length) grid.appendChild(tileEl(waiting.shift()));
        });
        while (waiting.length) grid.appendChild(tileEl(waiting.shift()));
        if (any) U.addClass(grid, 'g');
        tilesEl.appendChild(grid);
        fitNames();
        setTimeout(drawGraphs, 0);
      }
      // With large text a name goes over two lines; its third was hidden, with
      // no sign of it (25 Dec 2026). Now it is there, and a longer one ends in “…”.
      function fitNames() {
        var grid = tilesEl && tilesEl.querySelector('.wall-tiles');
        if (!grid || !grid.offsetWidth || !U.hasClass(document.body, 'big-text')) return;
        var names = grid.querySelectorAll('.wall-tile:not(.wide) .wt-name');
        var over = KOS.ui.hidesLine;
        U.each(names, function (n) { if (over(n)) U.addClass(grid, 'n3'); });
        U.each(names, function (n) {
          var t = n.textContent;
          while (over(n) && t.length > 1) {
            t = t.slice(0, -1);
            n.textContent = t.replace(/[\s,.\-]+$/, '') + '…';
          }
        });
      }

      function paintFoot() {
        if (footEl) ui.put(footEl, updated ? 'Updated ' + KOS.time.clock(updated) : '');
      }

      function render() {
        cfg = config();
        ui.clear(root);
        timeEl = h('div', { cls: 'wall-time' });
        dateEl = h('div', { cls: 'wall-date' });
        root.appendChild(h('div', { cls: 'wall-head' }, [h('div', { cls: 'wall-now' }, [timeEl, dateEl]), weatherBox()]));
        var ev = eventsBox(), tk = tasksBox();
        if (ev) root.appendChild(ev);
        if (tk) root.appendChild(tk);
        root.appendChild(tilesBox());
        fitNames(); // (measured once it is on the page)
        setTimeout(fitNames, 0);
        footEl = h('span', { cls: 'mid' });
        var more = h('button', { cls: 'btn-ic', 'aria-label': 'More', html: KOS.icon('more') });
        ui.tap(more, menu);
        root.appendChild(h('div', { cls: 'wall-foot' }, [h('div', null, footEl), h('div', { style: 'text-align:right;width:2.6rem' }, more)]));
        paintTime();
        paintFoot();
        // (its tiles came later: page by page it said “1 / 2”, then “2 / 3”)
        p.refreshPager();
      }

      function menu() {
        ui.menu('Wall', [
          { icon: 'edit', label: 'Edit the wall', onclick: edit },
          { icon: 'refresh', label: 'Refresh the screen', onclick: function () { load(); KOS.screen.flash(); } },
          { icon: 'exit', label: 'Leave the wall', onclick: function () { KOS.shell.home(); } }
        ]);
      }

      // ---------------------------------------------------------------- data

      // A look and a tap can be on their way together: the wall asks for its
      // tiles every five minutes, and that takes Home Assistant a moment. A
      // tile tapped meanwhile was answered first; then the older look arrived
      // and the light that had just been switched on stood there as off, until
      // the next look (the class of the Companion's late look, 27 Dec 2026).
      // A look during which something was switched is not kept: it asks again.
      var acts = 0;
      function load(cb) {
        if (!cfg.tiles.length) { updated = KOS.time.now(); paintFoot(); return cb && cb(); }
        var was = acts;
        KOS.get('/api/ha/config', function (e0, c) {
          demo = !!(c && c.demo);
          KOS.get('/api/ha/states?ids=' + encodeURIComponent(cfg.tiles.join(',')), function (err, list) {
            if (was !== acts) return load(cb);
            haErr = err ? err.message : null;
            if (!err) U.each(list || [], function (e) { states[e.id] = e; });
            // then each number sensor's day (the kernel keeps it 10 minutes)
            var want = [];
            if (!err) U.each(list || [], function (e) { if (graphed(e)) want.push(e.id); });
            var left = want.length;
            function done() {
              updated = KOS.time.now();
              fillTiles();
              paintFoot();
              if (cb) cb();
            }
            if (!left) return done();
            U.each(want, function (id) {
              KOS.get('/api/ha/history?id=' + encodeURIComponent(id), function (e2, d) {
                if (!e2 && d) hist[id] = d; else delete hist[id];
                if (!--left) done();
              });
            });
          });
        });
      }

      // ---------------------------------------------------------------- timers

      var stopClock = null, poll = null, awake = null, hour = '';
      // (the hour with its day: a wall that slept a whole day woke at the same hour, and kept yesterday's lists; as Weather, 28 Dec 2026)
      function hourNow() { var n = KOS.time.now(); return U.ymd(n) + 'T' + n.getHours(); }
      function keepAwake(on) { KOS.post('/api/wall/awake', { on: on }); }
      function start() {
        stop();
        keepAwake(true);
        awake = setInterval(function () { keepAwake(true); }, 5 * 60000);
        poll = setInterval(function () { load(); }, 5 * 60000);
        hour = hourNow();
        stopClock = KOS.time.everyMinute(function () {
          if (hourNow() !== hour) {
            // the day's lists may have changed, and the hour's full refresh
            hour = hourNow();
            render();
            load();
            KOS.screen.clean();
            return;
          }
          paintTime();
        });
      }
      function stop() {
        if (stopClock) { stopClock(); stopClock = null; }
        if (poll) { clearInterval(poll); poll = null; }
        if (awake) { clearInterval(awake); awake = null; }
      }

      // (a new size or font: the time and the names are fitted again too)
      function afresh() { if (p.el && !p.el.offsetWidth) drawGraphs(); else render(); }
      p.onShow = function () { redrawGraphs = afresh; render(); load(); start(); };
      p.onClose = function () { redrawGraphs = null; stop(); keepAwake(false); };
      redrawGraphs = afresh;

      // ---------------------------------------------------------------- edit

      function edit() {
        var ep = ui.page({ title: 'Edit the wall' });
        var setup = null;
        function paint() {
          var b = ui.clear(ep.body);
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Show' }));
          var shows = h('div', { cls: 'list boxed' });
          U.each([['weather', 'The weather'], ['events', 'Today’s events'], ['tasks', 'Tasks due today']], function (s) {
            shows.appendChild(ui.row({ title: s[1], end: ui.switchEl(cfg[s[0]], function (v) { cfg[s[0]] = v; saveConfig(cfg); }), endCls: 'narrow' }));
          });
          b.appendChild(shows);

          b.appendChild(h('div', { cls: 'caps section-title', text: 'Home Assistant' }));
          var conn = h('div', { cls: 'list boxed' });
          conn.appendChild(ui.row({
            title: setup && setup.url ? setup.url.replace(/^https?:\/\//, '') : 'Not connected',
            sub: !setup ? '' : setup.demo ? 'The simulator shows a sample home' : setup.hasToken ? 'Connected with a token' : 'Needs a token',
            chevron: true, onclick: connect
          }));
          b.appendChild(conn);

          b.appendChild(h('div', { cls: 'caps section-title', text: 'Tiles' }));
          var list = h('div', { cls: 'list boxed' });
          U.each(cfg.tiles, function (id, i) {
            var e = states[id] || { name: id };
            list.appendChild(ui.row({ icon: e.domain ? tileIcon(e) : 'dot', title: e.name, sub: id, chevron: true, onclick: function () { tileMenu(id, i, e.name); } }));
          });
          list.appendChild(ui.row({ icon: 'plus', title: 'Add a tile', onclick: addTile }));
          b.appendChild(list);
          b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'A light, switch or fan tile turns it on and off; a scene or script tile runs it; a thermostat has −\u00A0and\u00A0+. A sensor with a number draws its last 24 hours. Locks and alarms are only shown, never worked from the wall.' }));
          ep.refreshPager();
        }
        function tileMenu(id, i, name) {
          ui.menu(name, [
            i > 0 && { icon: 'up', label: 'Move up', onclick: function () { move(i, -1); } },
            i < cfg.tiles.length - 1 && { icon: 'down', label: 'Move down', onclick: function () { move(i, 1); } },
            { icon: 'trash', label: 'Remove the tile', onclick: function () { cfg.tiles.splice(i, 1); saveConfig(cfg); paint(); } }
          ]);
        }
        function move(i, d) {
          var t = cfg.tiles[i];
          cfg.tiles[i] = cfg.tiles[i + d];
          cfg.tiles[i + d] = t;
          saveConfig(cfg);
          paint();
        }
        function refreshSetup() { KOS.get('/api/ha/config', function (err, c) { if (!err) { setup = c; paint(); } }); }

        function connect() {
          var cp = ui.page({ title: 'Home Assistant' });
          var url = ui.input(setup && setup.url || '', ui.hint('http://homeassistant.local:8123', 'homeassistant.local:8123'));
          url.setAttribute('aria-label', 'Address');
          var tok = ui.input('', setup && setup.hasToken ? 'Keep the token you gave' : 'Long-lived access token');
          cp.body.appendChild(ui.field('Address', url));
          cp.body.appendChild(ui.field('Token', tok));
          cp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'In Home Assistant: your profile › Security › Long-lived access tokens › Create token. The token stays on the Kindle and is never shown again.' }));
          cp.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: 'Save', onclick: function () {
            KOS.post('/api/ha/config', { url: url.value, token: tok.value }, function (err, c) {
              if (err) return ui.toast(err.message);
              setup = c;
              ui.toast(c.url ? 'Saved' : 'Not connected');
              ctx.back();
              paint();
            });
          } }));
          if (setup && setup.hasToken) {
            cp.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', text: 'Forget the token', onclick: function () {
              KOS.post('/api/ha/config', { url: url.value, token: '-' }, function (err, c) {
                if (err) return ui.toast(err.message);
                setup = c;
                ui.toast('Token forgotten');
                ctx.back();
                paint();
              });
            } }));
          }
          ctx.show(cp.form());
        }

        function addTile() {
          var ap = ui.page({ title: 'Add a tile' });
          ap.body.appendChild(h('div', { cls: 'wall-none', text: 'Asking Home Assistant…' }));
          ctx.show(ap);
          KOS.get('/api/ha/states', function (err, list) {
            var b = ui.clear(ap.body);
            if (err) {
              b.appendChild(ui.empty('wall', 'Can’t reach Home Assistant', ui.whole(err.message)));
              return ap.refreshPager();
            }
            var have = {};
            U.each(cfg.tiles, function (id) { have[id] = true; });
            var find = ui.input('', 'Find a light, a switch…');
            b.appendChild(find);
            var box = h('div', { cls: 'list bare', style: 'margin-top:0.8rem' });
            b.appendChild(box);
            function fill() {
              ui.clear(box);
              var q = find.value.toLowerCase(), n = 0;
              U.each(list, function (e) {
                if (have[e.id] || (q && (e.name + ' ' + e.id).toLowerCase().indexOf(q) < 0) || n >= 60) return;
                n++;
                var v = tileValue(e);
                box.appendChild(ui.row({ icon: tileIcon(e), title: e.name, sub: v.text + (v.unit ? ' ' + v.unit : '') + '  ·  ' + e.id, onclick: function () {
                  states[e.id] = e;
                  cfg.tiles.push(e.id);
                  saveConfig(cfg);
                  ui.toast('Added ' + e.name);
                  KOS.shell.back();
                  paint();
                } }));
              });
              if (!n) box.appendChild(h('div', { cls: 'wall-none', text: q ? 'Nothing called that' : 'Every entity is on the wall' }));
              ap.refreshPager();
            }
            find.oninput = fill;
            fill();
          });
        }

        ep.onShow = paint;
        paint();
        refreshSetup();
        ctx.show(ep);
      }

      render();
      ctx.show(p);
      paintTime(); // on the screen now: its clock can be measured
      load();
      start();
      if (ctx.params && ctx.params.edit) edit();
    }
  });

  KOS.find.register(function (term, add) {
    if (!/^(wall|dash|dashboard|fridge|home ?assistant|smart)/.test(term)) return;
    add({ group: 'Apps', icon: 'wall', title: 'Wall', sub: 'A dashboard for the wall: time, weather, today and Home Assistant', app: 'wall' });
  });
})(window.KOS);

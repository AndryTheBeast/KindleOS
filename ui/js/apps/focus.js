/*
 * Focus — a Pomodoro timer built for E-Ink: the big number changes once a
 * minute (every 10 s in the last minute), never every second.
 *
 * kv focus:
 *   prefs   { work, short, long (minutes), every (long break after N focus sessions) }
 *   state   { mode, running, endAt, remaining, length, cycle }   survives closing the app
 *   log     [{ date: 'YYYY-MM-DD', minutes }]                     completed focus sessions
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var LABELS = { work: 'Focus', 'short': 'Short break', 'long': 'Long break' };
  var KEEP_DAYS = 120;

  function injectCss() {
    if (document.getElementById('fo-css')) return;
    var css =
      '.fo-mode{text-align:center;margin-top:0.6rem}' +
      '.fo-mode .chip{margin-right:0}' +
      '.fo-big{text-align:center;font-size:8rem;font-weight:bold;line-height:1;letter-spacing:-0.04em;text-indent:-0.04em;margin-top:0.6rem}' +
      '.fo-unit{text-align:center;font-size:1.15rem;font-weight:bold;color:#444}' +
      '.fo-dots{text-align:center;font-size:0;margin:1rem 0 0.2rem}' +
      '.fo-dots i{display:inline-block;width:0.9rem;height:0.9rem;border:2px solid #000;border-radius:50%;margin:0 0.25rem}' +
      '.fo-dots i.on{background:#000}' +
      '.fo-ctl{margin-top:1.2rem}' +
      'body.big-text .fo-mode{margin-top:0.2rem}' + // the three buttons whole over the bar
      'body.big-text .fo-ctl{margin-top:0.9rem}' +
      'body.big-text .btn-row.fo-ctl > .btn.btn{width:29%}' +
      'body.big-text .btn-row.fo-ctl > .btn.primary.primary{width:38%}' + // Resume touched its border
      '.fo-chart{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center}' +
      '.fo-chart td{vertical-align:bottom;padding:0 0.3rem;font-size:0.72rem}' +
      '.fo-col{position:relative;height:6rem;border-bottom:2px solid #000}' +
      '.fo-none .fo-col{height:0.6rem}' +
      '.fo-col i{position:absolute;left:12%;right:12%;bottom:0;background:#000;border-radius:0.2rem 0.2rem 0 0}' +
      '.fo-col i.fo-today{background:#777}' +
      '.fo-chart .fo-v,.fo-chart .fo-d{padding-left:0;padding-right:0}' + // “Today” at 140% was wider than its place, and stood 3 px to the right
      '.fo-chart .fo-v{font-weight:bold;height:1.1rem}' +
      '.fo-chart .fo-d{font-weight:bold;color:#444;padding-top:0.3rem}' +
      '.fo-calm{position:absolute;left:0;top:0;right:0;bottom:0;background:#fff;color:#000;text-align:center}' +
      '.fo-calm .fo-cbig{position:absolute;left:0;right:0;top:32%;font-size:8rem;font-weight:bold;line-height:1;letter-spacing:-0.05em;text-indent:-0.05em}' +
      '.fo-calm .fo-cunit{position:absolute;left:0;right:0;top:32%;margin-top:9.6rem;font-size:1.4rem;color:#444}' +
      '.fo-calm .fo-chint{position:absolute;left:0;right:0;bottom:2.5rem;font-size:0.8rem;color:#767676}' +
      'body.t-ink .fo-unit,body.t-ink .fo-chart .fo-d{color:#bbb}' +
      'body.t-ink .fo-dots i,body.t-ink .fo-col{border-color:#fff}' +
      'body.t-ink .fo-dots i.on,body.t-ink .fo-col i{background:#fff}' +
      'body.t-ink .fo-col i.fo-today{background:#777}' +
      'body.t-ink .fo-calm{background:#000;color:#fff}' +
      'body.t-ink .fo-calm .fo-cunit{color:#bbb}';
    var s = document.createElement('style');
    s.id = 'fo-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'focus', name: 'Focus', icon: 'focus', category: 'productivity',
    description: 'Pomodoro timer and focus log',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var prefs = U.extend({ work: 25, 'short': 5, 'long': 15, every: 4 }, db.peek('prefs', {}));
      var log = db.peek('log', []);
      if (!(log instanceof Array)) log = [];
      var state = db.peek('state', null);
      var timer = null, calm = null, logTouched = false;

      function now() { return Date.now(); }
      function lenMs(mode) { return (prefs[mode] || 25) * 60000; }
      function fresh(mode) { return { mode: mode, running: false, endAt: 0, remaining: lenMs(mode), length: lenMs(mode), cycle: state ? state.cycle || 0 : 0 }; }
      if (!state || !LABELS[state.mode]) state = fresh('work');

      function saveState() { db.put('state', state); }
      function remaining() { return state.running ? Math.max(0, state.endAt - now()) : state.remaining; }
      function todayKey() { return U.ymd(KOS.time.now()); }

      // ------------------------------------------------------------ page

      var p = ui.page({
        title: 'Focus',
        actions: [
          { icon: 'moon', label: 'Do not disturb', onclick: openCalm },
          { icon: 'sliders', label: 'Timer lengths', onclick: settings }
        ]
      });
      var modeEl = h('div', { cls: 'fo-mode' }, h('span', { cls: 'chip on' }));
      var bigEl = h('div', { cls: 'fo-big' });
      var unitEl = h('div', { cls: 'fo-unit' });
      var dotsEl = h('div', { cls: 'fo-dots' });
      var startBtn = h('button', { cls: 'btn primary', onclick: toggle });
      var todayEl = h('div', { cls: 'muted' });
      var petEl = h('div', { cls: 'muted fo-pet' }); // the pet works beside you (KOS.pet): one line, only where there is one
      var chartEl = h('div');

      p.body.appendChild(modeEl);
      p.body.appendChild(bigEl);
      p.body.appendChild(unitEl);
      p.body.appendChild(dotsEl);
      p.body.appendChild(h('div', { cls: 'btn-row fo-ctl' }, [
        startBtn,
        h('button', { cls: 'btn', html: KOS.icon('forward') + 'Skip', onclick: skip }),
        h('button', { cls: 'btn', html: KOS.icon('refresh') + 'Reset', onclick: reset })
      ]));
      p.body.appendChild(h('div', { cls: 'caps section-title', style: 'margin-top:2rem', text: 'Today' }));
      p.body.appendChild(todayEl);
      p.body.appendChild(petEl);
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Last 7 days (minutes)' }));
      p.body.appendChild(chartEl);

      // Big number: minutes, or seconds (10 s steps) in the last minute.
      function timeParts(ms) {
        if (ms > 60000) { var m = Math.ceil(ms / 60000); return [String(m), m === 1 ? 'minute left' : 'minutes left']; }
        if (ms <= 0) return ['0', 'done'];
        return [String(Math.ceil(ms / 10000) * 10), 'seconds left'];
      }
      function setText(el, t) { if (el.textContent !== t) el.textContent = t; }

      function renderTime() {
        var parts = timeParts(remaining());
        // running, paused or not started yet: the calm view says the same
        var u = state.running ? parts[1] : (state.remaining < state.length ? 'paused  ·  ' + parts[1] : parts[1].replace(' left', ''));
        setText(bigEl, parts[0]);
        ui.midInk(bigEl);
        setText(unitEl, u);
        if (calm) {
          setText(calm.big, parts[0]);
          ui.midInk(calm.big);
          setText(calm.unit, LABELS[state.mode] + '  ·  ' + u);
          ui.midInk(calm.unit);
        }
      }
      function renderControls() {
        setText(modeEl.firstChild, LABELS[state.mode]);
        var label = state.running ? 'Pause' : (state.remaining < state.length ? 'Resume' : 'Start');
        var html = KOS.icon(state.running ? 'pause' : 'play') + U.esc(label);
        if (startBtn.innerHTML !== html) startBtn.innerHTML = html;
        // cycle dots: focus sessions done in this set
        var every = prefs.every, done = (state.cycle || 0) % every;
        if (dotsEl.getAttribute('data-v') !== done + '/' + every) {
          dotsEl.setAttribute('data-v', done + '/' + every);
          ui.clear(dotsEl);
          for (var i = 0; i < every; i++) dotsEl.appendChild(h('i', { cls: i < done ? 'on' : '' }));
        }
        p.setTitle('Focus', 'Session ' + (done + 1) + ' of ' + every + '  ·  ' + (state.cycle || 0) + ' completed');
        renderPet();
      }
      // What the pet does meanwhile. Nothing of it when it is not wanted here.
      function renderPet() {
        var g = KOS.pet.here('focus');
        var t = g ? KOS.pet.words.focus(g, { mode: state.mode, running: state.running, begun: state.remaining < state.length }) : '';
        setText(petEl, t);
        petEl.style.display = t ? '' : 'none';
      }
      function renderStats() {
        var t = todayKey(), mins = 0, n = 0, byDay = {};
        U.each(log, function (e) {
          byDay[e.date] = (byDay[e.date] || 0) + (e.minutes || 0);
          if (e.date === t) { mins += e.minutes || 0; n++; }
        });
        todayEl.textContent = n ? ui.lastTwo(mins + ' minutes of focus in ' + n + (n === 1 ? ' session' : ' sessions')) : 'No focus sessions yet today.';
        var base = KOS.time.now(), days = [], max = 0;
        for (var i = 6; i >= 0; i--) {
          var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
          var v = byDay[U.ymd(d)] || 0;
          days.push({ d: d, v: v, today: i === 0 });
          if (v > max) max = v;
        }
        ui.clear(chartEl);
        var tbl = h('table', { cls: 'fo-chart' + (max ? '' : ' fo-none') }); // an empty week: a low chart, its days in sight
        var rv = h('tr'), rb = h('tr'), rd = h('tr');
        U.each(days, function (x) {
          var pct = max ? Math.max(x.v ? 3 : 0, Math.round(x.v / max * 100)) : 0;
          rv.appendChild(h('td', { cls: 'fo-v', text: x.v ? String(x.v) : '' }));
          rb.appendChild(h('td', null, h('div', { cls: 'fo-col' }, pct ? h('i', { cls: x.today ? 'fo-today' : '', style: 'height:' + pct + '%' }) : null)));
          rd.appendChild(h('td', { cls: 'fo-d', text: x.today ? 'Today' : KOS.time.DAYS[x.d.getDay()].slice(0, 3) }));
        });
        tbl.appendChild(h('tbody', null, [rv, rb, rd]));
        chartEl.appendChild(tbl);
        p.refreshPager();
      }

      // ------------------------------------------------------------ timer

      function schedule() {
        clearTimeout(timer);
        timer = null;
        if (!state.running) return;
        var rem = remaining();
        if (rem <= 0) return finish(false);
        var delay = rem > 60000
          ? rem - (Math.ceil(rem / 60000) - 1) * 60000
          : rem - (Math.ceil(rem / 10000) - 1) * 10000;
        timer = setTimeout(function () { renderTime(); schedule(); }, Math.max(200, delay + 40));
      }

      function toggle() {
        if (state.running) {
          state.remaining = remaining();
          state.running = false;
          clearTimeout(timer);
        } else {
          if (state.remaining <= 0) state.remaining = state.length = lenMs(state.mode);
          state.running = true;
          state.endAt = now() + state.remaining;
        }
        saveState();
        renderControls();
        renderTime();
        schedule();
      }

      function reset() {
        clearTimeout(timer);
        var cycle = state.cycle;
        state = fresh(state.mode);
        state.cycle = cycle;
        saveState();
        renderControls();
        renderTime();
      }

      function nextMode(completedWork) {
        if (state.mode !== 'work') return 'work';
        return completedWork && state.cycle % prefs.every === 0 ? 'long' : 'short';
      }

      function goTo(mode) {
        var cycle = state.cycle || 0;
        state = fresh(mode);
        state.cycle = cycle;
      }

      function skip() {
        clearTimeout(timer);
        goTo(nextMode(false));
        saveState();
        renderControls();
        renderTime(); // (the page says "Short break": a message too lay over Start at the largest text)
      }

      // away: the session ended while the app was closed (no dialog/flash).
      function finish(away) {
        clearTimeout(timer);
        var wasWork = state.mode === 'work';
        var minutes = Math.max(1, Math.round((state.length || lenMs('work')) / 60000));
        if (wasWork) {
          state.cycle = (state.cycle || 0) + 1;
          var day = away && state.endAt ? U.ymd(new Date(state.endAt + KOS.time.offsetMs)) : todayKey();
          log.push({ date: day, minutes: minutes });
          var cutoff = U.ymd(new Date(KOS.time.now().getTime() - KEEP_DAYS * 86400000));
          log = log.filter(function (e) { return e.date >= cutoff; });
          db.put('log', log);
          logTouched = true;
        }
        var next = nextMode(wasWork);
        goTo(next);
        saveState();
        renderControls();
        renderTime();
        renderStats();
        if (away) {
          ui.toast(wasWork ? 'A focus session finished while you were away' : 'Your break ended while you were away', 4000);
          return;
        }
        KOS.bluetooth.bell(); // (through headphones, when some are connected)
        if (calm) calm.close(); // closing the calm view flashes the screen
        else KOS.screen.clean();
        var title = wasWork ? 'Focus session done' : 'Break is over';
        var msg = wasWork
          ? minutes + ' minutes of focus. Time for a ' + (next === 'long' ? 'long break (' + prefs['long'] + ' min)' : 'short break (' + prefs['short'] + ' min)') + '.' +
            (KOS.pet.here('focus') ? ' ' + KOS.pet.words.proud(KOS.pet.here('focus')) : '') // (in the dialog that comes anyway: never one of its own)
          : 'Ready for the next ' + prefs.work + '-minute focus session?';
        ui.confirm(title, msg, next === 'work' ? 'Start focus' : 'Start break', function () { if (!state.running) toggle(); });
      }

      // ------------------------------------------------------------ do not disturb

      function openCalm() {
        if (calm) return;
        var big = h('div', { cls: 'fo-cbig' });
        var unit = h('div', { cls: 'fo-cunit' });
        var box = h('div', { cls: 'fo-calm' }, [big, unit, h('div', { cls: 'fo-chint' }, [state.running ? null : h('div', { text: 'The timer is not running' }), h('div', { text: 'Tap anywhere to return' })])]); // (said there: a toast lay over the words under the minutes)
        var close = ui.overlay(box, { dismissable: false, onclose: function () { calm = null; KOS.screen.clean(); } });
        calm = { big: big, unit: unit, close: close };
        ui.tap(box, function () { close(); });
        renderTime();
        KOS.screen.clean();
      }

      // ------------------------------------------------------------ settings

      function settings() {
        ui.sheet('Timer lengths', function (el) {
          function stepper(label, key, min, max, step, fmt) {
            el.appendChild(h('div', { cls: 'caps section-title', text: label }));
            el.appendChild(ui.stepper(prefs[key], { min: min, max: max, step: step, format: fmt || function (v) { return v + ' min'; } }, function (v) {
              prefs[key] = v;
              db.put('prefs', prefs);
              // Apply to the current timer if it has not been started yet.
              if (!state.running && state.remaining === state.length && (key === state.mode)) {
                state.remaining = state.length = lenMs(state.mode);
                saveState();
                renderTime();
              }
              renderControls();
            }));
          }
          stepper('Focus', 'work', 5, 90, 5);
          stepper('Short break', 'short', 1, 30, 1);
          stepper('Long break', 'long', 5, 45, 5);
          stepper('Long break after', 'every', 2, 8, 1, function (v) { return v + ' sessions'; });
          el.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.2rem', html: KOS.icon('refresh') + 'Reset session count', onclick: function () {
            state.cycle = 0;
            saveState();
            renderControls();
            ui.toast('Session count reset');
          } }));
        });
      }

      // ------------------------------------------------------------ start

      KOS.events.on('day', renderStats);
      p.onClose = function () {
        KOS.events.off('day', renderStats);
        clearTimeout(timer);
        timer = null;
        if (calm) { var c = calm; calm = null; c.close(); }
        saveState();
      };

      renderControls();
      renderTime();
      renderStats();
      KOS.pet.watch(petEl, function () { renderPet(); p.refreshPager(); });
      ctx.show(p);
      var endedAway = state.running && state.endAt <= now();
      if (!endedAway) schedule();
      db.get('log', function (err, v) {
        // Local changes made since opening win over the (possibly older) kernel copy.
        if (!logTouched && v instanceof Array && JSON.stringify(v) !== JSON.stringify(log)) { log = v; renderStats(); }
        // A session that ended while the app was closed is logged once the log is loaded.
        if (endedAway && state.running) finish(true);
      }, []);
    }
  });
})(window.KOS);

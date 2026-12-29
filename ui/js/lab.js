/*
 * Remote testing, the shell's half (the kernel's is kernel/lab.go). While
 * Remote testing is on, the kernel passes some of the computer's commands to
 * the shell as "lab" events {rid, op, …}; this does them on screen with
 * KOS.drive (the self-test runner's way of finding and pressing controls)
 * and answers POST /api/lab/reply {rid, ok, data, error}.
 *
 * It also shows the bar's mark (a small antenna by the clock) while Remote
 * testing is on, so the person always knows the computer can drive the Kindle.
 *
 * Ops: where, text, launch {app, params}, home, back, tap {label | match |
 * sel | x, y}, hold {label | match | sel}, type {text, field, enter}, theme {value}, textscale {value},
 * page {dir}, touch {points, ms, screen} (the simulator's stand-in for a real
 * touch), pace {id, step} (how fast an everyday thing is: pace.js), eval {js}.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, U = KOS.util, D = KOS.drive, findEl = D.find; // (a bare name: the ES5 check reads .find() as Array's)

  KOS.lab = {};

  function reply(rid, err, data) {
    KOS.post('/api/lab/reply', { rid: rid, ok: !err, data: data === undefined ? null : data, error: err || '' }, function () {});
  }

  // what to find: label (exact), match (a regular expression, any case) or
  // sel (a CSS selector)
  function target(a) {
    if (a.match) return new RegExp(a.match, 'i');
    var l = a.label || a.sel && '$' + a.sel || '';
    var m = /^\/(.*)\/([i]*)$/.exec(l);
    return m ? new RegExp(m[1], m[2]) : l;
  }
  function onScreen() { return D.textIn().slice(0, 160); }

  function where() {
    var top = document.querySelectorAll('#view > .page');
    var page = top.length ? top[top.length - 1] : null;
    var t = page && page.querySelector('.bar-t');
    return { app: KOS.shell.current || 'home', title: t ? D.textIn(t) : '', overlay: ui.hasOverlay(),
      theme: KOS.settings.get('theme') || 'paper', textScale: KOS.settings.get('textScale', 1),
      width: window.innerWidth, height: window.innerHeight };
  }

  // a touch as mouse events at the CSS pixels under screen pixels (the
  // simulator: its "screen" is the stand-in screenshot's size)
  function play(a, done) {
    var pts = a.points || [], scr = a.screen || [window.innerWidth, window.innerHeight];
    var k = window.innerWidth / scr[0];
    var p = [];
    U.each(pts, function (q) { p.push([q[0] * k, q[1] * k]); });
    var el = document.elementFromPoint(p[0][0], p[0][1]);
    if (!el) return done('nothing at ' + Math.round(p[0][0]) + ',' + Math.round(p[0][1]));
    var ms = a.ms || 60, steps = p.length > 1 ? Math.max(2, Math.round(ms / 16)) : 0, i = 0, down = Date.now();
    D.mouse(el, 'mousedown', p[0][0], p[0][1]);
    function end() {
      var last = p[p.length - 1], up = Date.now();
      D.mouse(el, 'mouseup', last[0], last[1]);
      if (p.length === 1 || Math.abs(last[0] - p[0][0]) < 10 && Math.abs(last[1] - p[0][1]) < 10) D.click(el);
      done(null, { at: [Math.round(p[0][0]), Math.round(p[0][1])], on: D.norm(D.labelOf(el)).slice(0, 60), down: down, up: up });
    }
    if (!steps) return setTimeout(end, ms);
    (function move() {
      i++;
      var t = i / steps, x = p[0][0] + (p[1][0] - p[0][0]) * t, y = p[0][1] + (p[1][1] - p[0][1]) * t;
      D.mouse(document.elementFromPoint(x, y) || el, 'mousemove', x, y);
      if (i < steps) setTimeout(move, ms / steps); else end();
    })();
  }

  var ops = {
    where: function (a, done) { done(null, where()); },
    text: function (a, done) { var w = where(); w.text = D.textIn(); done(null, w); },
    launch: function (a, done) {
      if (!KOS.apps.get(a.app)) return done('no app ' + a.app);
      // A run over a running one is refused by the kernel, and the app says so in a dialog: the
      // computer heard nothing and waited, and the owner found a message on the Kindle that they
      // had not asked for (29 Dec 2026). Said to the computer, and nothing comes on the screen.
      if (a.app === 'selftest' && a.params && KOS.selftestOn) return done('a self-test is already running on the Kindle: wait for it, or tap its Stop (lab shell op=tap label=Stop)');
      KOS.shell.launch(a.app, a.params || null, { sure: true });
      setTimeout(function () { done(null, where()); }, 300);
    },
    home: function (a, done) { KOS.shell.home(true); setTimeout(function () { done(null, where()); }, 200); },
    back: function (a, done) { KOS.shell.back(); setTimeout(function () { done(null, where()); }, 200); },
    tap: function (a, done) {
      var el;
      if (typeof a.x === 'number' && typeof a.y === 'number') el = document.elementFromPoint(a.x, a.y);
      else el = findEl(target(a)) || findEl({ text: target(a), anywhere: true }); // the page, then the bar
      if (!el) return done('no “' + (a.label || a.match || a.sel || a.x + ',' + a.y) + '” on screen (' + onScreen() + ')');
      var label = D.norm(D.labelOf(el)).slice(0, 60);
      D.click(el);
      setTimeout(function () { done(null, { tapped: label, now: where() }); }, a.wait || 300);
    },
    hold: function (a, done) {
      var el = findEl(target(a)) || findEl({ text: target(a), anywhere: true });
      if (!el) return done('no “' + (a.label || a.match || a.sel) + '” on screen (' + onScreen() + ')');
      D.mouse(el, 'mousedown');
      setTimeout(function () { D.mouse(el, 'mouseup'); D.click(el); setTimeout(function () { done(null, where()); }, 200); }, 700);
    },
    type: function (a, done) {
      var el = null, all = D.layer().querySelectorAll('input, textarea');
      for (var i = 0; i < all.length && !el; i++) {
        var f = all[i];
        if (!D.visible(f)) continue;
        if (!a.field || f.getAttribute('placeholder') === a.field || f.getAttribute('aria-label') === a.field) el = f;
      }
      if (!el && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) el = document.activeElement;
      if (!el) return done('no text field' + (a.field ? ' “' + a.field + '”' : '') + ' on screen');
      el.focus();
      el.value = a.append ? el.value + (a.text || '') : a.text || '';
      D.fire(el, 'input');
      D.key(el, 'keyup', 65);
      D.fire(el, 'change');
      if (a.enter) { D.key(el, 'keydown', 13); D.key(el, 'keyup', 13); }
      setTimeout(function () { done(null, { value: el.value }); }, 200);
    },
    theme: function (a, done) {
      if (!/^(paper|ink|contrast)$/.test(a.value)) return done('theme is paper, ink or contrast');
      KOS.settings.set(a.value === 'contrast' ? { theme: 'paper', contrast: 5 } : { theme: a.value, contrast: 2 }, function () { done(null, where()); });
    },
    contrast: function (a, done) {
      var v = +a.value;
      if (!(v >= 1 && v <= 5 && v === Math.round(v))) return done('contrast is a whole number from 1 (low) to 5 (high)');
      KOS.settings.set('contrast', v, function () { done(null, where()); });
    },
    textscale: function (a, done) {
      var v = +a.value;
      if (!(v >= 0.8 && v <= 1.4)) return done('text size is between 0.8 and 1.4');
      KOS.settings.set('textScale', v, function () { done(null, where()); });
    },
    page: function (a, done) {
      var pg = KOS.shell.pager();
      if (!pg) return done('this screen has no pages');
      pg.go(a.dir < 0 ? -1 : 1);
      setTimeout(function () { done(null, where()); }, 200);
    },
    touch: play,
    // the way to an everyday thing, and the place to touch for it (kernel/pace.go does the rest);
    // its half of the shell is fetched the first time it is asked for
    pace: function (a, done) {
      function go() {
        if (a.step === 'list') return done(null, { names: KOS.pace.names() });
        if (a.step === 'done') return KOS.pace.done(done);
        KOS.pace.ready(String(a.id || ''), done);
      }
      if (KOS.pace) return go();
      var s = document.createElement('script');
      s.src = 'js/pace.js';
      s.onload = go;
      s.onerror = function () { done('js/pace.js did not load'); };
      document.getElementsByTagName('head')[0].appendChild(s);
    },
    // anything else the computer needs to read or do; only the paired bridge
    // can send it, and only while Remote testing is on
    eval: function (a, done) {
      var v = (new Function(String(a.js || '')))();
      done(null, v === undefined ? null : v);
    }
  };

  function onLab(ev) {
    if (!ev || !ev.rid) return;
    var fn = ops[ev.op];
    if (!fn) return reply(ev.rid, 'no such shell op: ' + ev.op);
    var answered = false;
    function done(err, data) {
      if (answered) return;
      answered = true;
      reply(ev.rid, err, data);
    }
    try { fn(ev, done); } catch (e) { done(String(e && e.message || e)); }
  }

  // the bar's mark: on while the kernel says so (it turns off by itself)
  function on() {
    var until = +KOS.settings.get('lab.until', 0);
    return !!KOS.settings.get('lab.on', false) && until > Date.now() && !KOS.kids.on();
  }
  KOS.lab.on = on;
  KOS.lab.pace = function (a, done) { ops.pace(a, done); }; // (for the self-test)
  KOS.lab.refresh = function () { KOS.shell.setLab(on()); };

  KOS.lab.start = function () {
    KOS.events.on('lab', onLab);
    KOS.settings.onChange(function (patch) { if ('lab' in patch || 'kids' in patch) KOS.lab.refresh(); });
    KOS.lab.refresh();
    // it runs out with nobody touching the setting: look again each minute
    KOS.time.everyMinute(KOS.lab.refresh);
  };
})(KOS);

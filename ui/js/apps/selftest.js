/*
 * Self-test — checks every part of KindleOS.
 *
 * Two halves:
 *  - KindleOS: the kernel starts a throwaway copy of itself (a sandbox with
 *    its own empty data, a fake Kindle and fake outside services, see
 *    kernel/selftest*.go). The real shell runs inside it, in a frame, and the
 *    runner (js/selftest/*.js) uses every app, widget, setting and control
 *    like a person would. Nothing of yours is read or changed. At the end the
 *    runner proves its coverage: every control that appeared was used, every
 *    app, widget, Find source, quick tile and Claude tool had a test, and
 *    every kernel route was called. Anything missing is a failure.
 *  - This Kindle: checks that need the real device (FBInk, the front light,
 *    Wi‑Fi, sleep, the Kindle's own apps...). In the simulator they are
 *    skipped and say so; they never count as passed.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  function injectCss() {
    if (document.getElementById('stt-css')) return;
    var css =
      '.stt-run{position:absolute;left:0;top:0;right:0;bottom:0;background:#fff}' +
      'body.t-ink .stt-run{background:#000}' +
      '.stt-run .page{position:absolute;left:0;top:0;right:0;bottom:0}' +
      '.stt-frame{display:block;width:100%;border:0;background:#fff}' +
      'body.t-ink .stt-frame{background:#000}' + // no white page before the test's own is there
      '.stt-stat{display:table;width:100%;table-layout:fixed;margin:0.2rem 0 0}' +
      '.stt-stat>div{display:table-cell;text-align:center;vertical-align:top}' +
      '.stt-n{font-size:1.6rem;font-weight:bold;line-height:1.15}' +
      '.stt-fail .r-title{font-weight:bold}';
    var s = document.createElement('style');
    s.id = 'stt-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  var STATE_ICON = { pass: 'check', fail: 'close', skip: 'minus', pending: 'clock', notrun: 'minus' };
  var STATE_WORD = { pass: 'Passed', fail: 'Failed', skip: 'Skipped', pending: 'Waiting', notrun: 'Not run' };
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function when(ms) { var d = new Date(ms + KOS.time.offsetMs); return KOS.time.dateShort ? KOS.time.dateShort(d) + ', ' + KOS.time.clock(d) : d.toLocaleString(); }
  function mins(ms) { var m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : plural(m, 'minute', 'minutes'); }

  // how long a test took: "0.4 s", "19 s", "1 min 12 s"
  function secs(ms) {
    if (ms < 950) return (Math.max(1, Math.round(ms / 100)) / 10) + ' s';
    var s = Math.round(ms / 1000);
    return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
  }
  // the run's ten slowest tests, slowest first (the timing report: where a
  // run's minutes go, and the first place to look when one takes too long)
  function slowest(rep) {
    var timed = [];
    U.each(rep.tests || [], function (t) { if (t.ms > 0) timed.push(t); });
    timed.sort(function (a, b) { return b.ms - a.ms; });
    return timed.slice(0, 10);
  }

  // ------------------------------------------------------------ the report

  // A run's report: {at, ms, version, sim, tests: [{suite, name, state,
  // detail}], device: {id: result}, coverage}. Everything not proven is a
  // failure or "not run", never a pass.
  function count(rep) {
    var c = { pass: 0, fail: 0, skip: 0, notrun: rep.left || 0 };
    U.each(rep.tests || [], function (t) { c[t.state === 'pending' ? 'notrun' : t.state] = (c[t.state === 'pending' ? 'notrun' : t.state] || 0) + 1; });
    return c;
  }

  // The coverage checks become tests of their own, so a gap shows up as a
  // failure with the list of what was missed.
  function coverageTests(cov, routes, expect) {
    var out = [];
    function add(name, missing, what) {
      out.push({ suite: 'Coverage', name: name, state: missing.length ? 'fail' : 'pass',
        detail: missing.length ? plural(missing.length, what, what + 's') + ' never tested: ' + missing.join(', ') : '' });
    }
    if (!cov) {
      out.push({ suite: 'Coverage', name: 'The run finished', state: 'fail', detail: 'the run stopped before the end, so nothing about coverage is known' });
      return out;
    }
    add('Every control on every screen was used', cov.missing || [], 'control');
    if (cov.skipped && cov.skipped.length) {
      out.push({ suite: 'Coverage', name: 'Controls left alone on purpose', state: 'skip', detail: cov.skipped.join('; ') });
    }
    var m = [];
    if (routes) {
      U.each(routes.routes || [], function (r) { if (r !== '/' && r !== '/token.js' && !(routes.hits || {})[r]) m.push(r); });
      add('Every kernel route was called', m, 'route');
      m = [];
      U.each(routes.dropRoutes || [], function (r) { if (!(routes.dropHits || {})[r]) m.push(r); });
      add('Every route of Receive’s phone page was called', m, 'route');
    } else {
      out.push({ suite: 'Coverage', name: 'Every kernel route was called', state: 'fail', detail: 'the kernel’s counts couldn’t be read' });
    }
    U.each(expect || [], function (e) { add(e.name, e.missing, e.what); });
    return out;
  }

  function reportText(rep) {
    var c = count(rep);
    var lines = ['# Self-test, ' + when(rep.at), '',
      'KindleOS ' + rep.version + (rep.sim ? ' in the simulator' : ' on the Kindle') + '. ' +
      c.pass + ' passed, ' + c.fail + ' failed, ' + c.skip + ' skipped, ' + c.notrun + ' not run.', ''];
    var by = {};
    U.each(rep.tests, function (t) { (by[t.state] = by[t.state] || []).push(t); });
    U.each(['fail', 'pending', 'notrun', 'skip', 'pass'], function (st) {
      if (!by[st]) return;
      lines.push('## ' + STATE_WORD[st] + ' (' + by[st].length + ')', '');
      U.each(by[st], function (t) { lines.push('- ' + t.suite + ': ' + t.name + (t.detail ? ' — ' + t.detail : '')); });
      lines.push('');
    });
    var slow = slowest(rep);
    if (slow.length) {
      lines.push('## Slowest tests', '');
      U.each(slow, function (t) { lines.push('- ' + secs(t.ms) + ' · ' + t.suite + ': ' + t.name); });
      lines.push('');
    }
    return lines.join('\n');
  }

  // ------------------------------------------------------------ the app

  var CAP = 20; // rows of a long list drawn at first

  KOS.apps.register({
    id: 'selftest', name: 'Self-test', icon: 'selftest', category: 'system',
    description: 'Checks every part of KindleOS',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var p = ui.page({ title: 'Self-test', subtitle: 'Checks everything', actions: [
        { icon: 'notes', label: 'Save as note', onclick: saveNote }
      ] });
      var closed = false;
      var report = db.peek('last', null);
      var devList = null;

      // the first rows of a long list, then "Show all": a cut-short run listed
      // hundreds of tests not run, and the Kindle crawled drawing them
      function capped(list, items, row) {
        var n = Math.min(items.length, CAP), i;
        for (i = 0; i < n; i++) list.appendChild(row(items[i]));
        if (items.length <= CAP) return;
        var more = ui.row({ icon: 'more', title: 'Show all ' + items.length, chevron: true, onclick: function () {
          list.removeChild(more);
          for (var j = CAP; j < items.length; j++) list.appendChild(row(items[j]));
          p.refreshPager();
        } });
        list.appendChild(more);
      }

      // turning Remote testing on asks first; done() runs after either answer.
      // hours: 4, or 8 or 12 for a long evening or a night of tests (the kernel takes no other number)
      function labSet(want, done, hours) {
        KOS.post('/api/lab', want ? { on: true, hours: hours || 4 } : { on: false }, function (err, s) {
          if (err) ui.toast(err.message);
          else KOS.settings.sync({ lab: { on: s.on, until: s.until, hours: s.hours } });
          if (done) done(err, s);
        });
      }
      // The question, with how long in it: four hours as it always was, or eight, or twelve for a night
      // (an evening's four hours ended in the middle of a night's tests, and "add an option for 8 hours
      // too": the owner, 28 Dec 2026). It is four each time it opens: more hours awake are asked for,
      // not kept from the last time.
      // Whichever way it closes without a yes, Cancel, Back or a tap beside it, done() puts the
      // switch back (Back left it standing on while nothing was on).
      function needPc(then, no) {
        KOS.computer.need({ what: 'Remote testing', asleep: true, no: no, icon: 'remote', line: 'kosbridge, a small program there, passes Claude’s tests on to this Kindle, and its pictures back.' }, then);
      }
      // (no computer yet: it is connected first, and then the question comes)
      function labAsk(done) { needPc(function () { labHours(done); }, done); }
      function labHours(done) {
        var hours = 4, yes = false;
        var box = h('div', { cls: 'dialog' }, [
          h('h2', { text: ui.lastTwo('Turn on remote testing?') }),
          h('p', { text: ui.said('Your computer can then use this Kindle: open apps, tap, read what’s on screen and install new versions of KindleOS. It turns itself off after:') }),
          ui.seg([{ value: 4, label: '4 hours' }, { value: 8, label: '8 hours' }, { value: 12, label: '12 hours' }], 4, function (v) { hours = v; })
        ]);
        var close = ui.overlay(box, { onclose: function () { if (!yes && done) done(); } });
        box.appendChild(h('div', { cls: 'btn-row' }, [
          h('button', { cls: 'btn', text: 'Cancel', onclick: function () { close(); } }),
          h('button', { cls: 'btn primary', text: 'Turn on', onclick: function () { yes = true; close(); labSet(true, done, hours); } })
        ]));
        ui.fitButtons(box.lastChild);
        ui.fitDialog(box);
      }

      // Remote testing ends after four hours with nobody near, and its row
      // was drawn once: the switch stayed on, so the first tap turned off what
      // was off already and only the second asked (the owner, 26 Dec 2026).
      // The row follows by itself: when the kernel says so, and each minute
      // (the end passes before the kernel's word, or the Kindle slept on it).
      // Only what changed is redrawn, in place: a list scrolled down stays put.
      var labRow = null;
      function labOn() { return !!(KOS.lab && KOS.lab.on()); }
      function labLine(on) { return on ? 'On until ' + KOS.time.clock(KOS.time.of(+KOS.settings.get('lab.until', 0))) : 'Claude tests this Kindle from your computer'; }
      function labFollow() {
        if (closed || !labRow) return;
        var on = labOn(), line = labLine(on);
        if (on === labRow.on && line === labRow.line) return;
        labRow.on = on;
        labRow.line = line;
        labRow.sw.setOn(on);
        var sub = labRow.row.querySelector('.r-sub');
        if (sub) ui.line(sub, line);
        p.refreshPager();
      }
      var labHeard = KOS.settings.onChange(function (patch) { if ('lab' in patch || 'kids' in patch) labFollow(); });
      var labMinute = KOS.time.everyMinute(labFollow);

      function section(title) { p.body.appendChild(h('div', { cls: 'caps section-title', text: title })); }

      function paint() {
        if (closed) return;
        ui.clear(p.body);
        var c = report ? count(report) : null;
        p.body.appendChild(ui.action({
          eyebrow: report ? 'Last run · ' + when(report.at) : 'Not run yet',
          title: report ? (c.fail ? plural(c.fail, 'failure', 'failures') : 'Everything passed') : 'Test everything',
          sub: report ? c.pass + ' passed · ' + c.skip + ' skipped · ' + c.notrun + ' not run · ' + mins(report.ms)
            : (KOS.sim ? 'About 15 minutes.' : 'Over 2½ hours: leave the Kindle on its charger.') + ' Uses a throwaway copy: your data is never touched.',
          icon: 'play', onclick: function () { run(); }
        }));
        // Remote testing first, one tap away: below a long run it was hard to
        // reach on the Kindle (the owner asked for a shortcut, 2026-12-19)
        var rl = h('div', { cls: 'list' });
        var on = labOn(), line = labLine(on);
        var sw = ui.switchEl(on, function (want) { if (want) labAsk(paint); else labSet(false, paint); });
        var row = ui.row({ icon: 'remote', title: 'Remote testing', sub: line, end: sw, endCls: 'narrow', wrap: true, onclick: openRemote });
        labRow = { on: on, line: line, sw: sw, row: row };
        rl.appendChild(row);
        p.body.appendChild(rl);
        if (report) {
          var by = {};
          U.each(report.tests, function (t) { (by[t.state] = by[t.state] || []).push(t); });
          if (by.fail) {
            section('Failed');
            var fl = h('div', { cls: 'list' });
            capped(fl, by.fail, function (t) { var r = testRow(t); r.className += ' stt-fail'; return r; });
            p.body.appendChild(fl);
            p.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', html: KOS.icon('send') + 'Report what failed', onclick: function () {
              var lines = [];
              U.each(by.fail.slice(0, 15), function (t) { lines.push('- ' + t.suite + ': ' + t.name + (t.detail ? ' (' + String(t.detail).slice(0, 160) + ')' : '')); });
              if (by.fail.length > 15) lines.push('- and ' + (by.fail.length - 15) + ' more');
              KOS.report.form(ctx, { kind: 'bug', part: 'Self-test', title: 'Self-test: ' + plural(by.fail.length, 'test', 'tests') + ' failed', what: lines.join('\n'), fresh: true });
            } }));
          }
          var quiet = (by.skip || []).concat(by.notrun || [], by.pending || []);
          if (quiet.length) {
            section('Skipped or not run');
            var ql = h('div', { cls: 'list' });
            capped(ql, quiet, testRow);
            p.body.appendChild(ql);
          }
          var slow = slowest(report);
          if (slow.length) {
            section('Slowest tests');
            var wl = h('div', { cls: 'list' });
            U.each(slow, function (t) {
              wl.appendChild(ui.row({ icon: 'clock', title: t.name, sub: (t.suite ? t.suite + ' · ' : '') + secs(t.ms), wrap: true, titleWrap: true }));
            });
            p.body.appendChild(wl);
          }
          section('All tests');
          var suites = [], seen = {};
          U.each(report.tests, function (t) {
            if (!seen[t.suite]) { seen[t.suite] = { name: t.suite, tests: [] }; suites.push(seen[t.suite]); }
            seen[t.suite].tests.push(t);
          });
          var sl = h('div', { cls: 'list' });
          U.each(suites, function (s) {
            var sc = count({ tests: s.tests });
            sl.appendChild(ui.row({ icon: sc.fail ? 'close' : sc.pass === s.tests.length ? 'check' : 'minus', title: s.name,
              sub: sc.fail ? plural(sc.fail, 'failure', 'failures') + ' of ' + s.tests.length : plural(sc.pass, 'test', 'tests') + ' passed' + (sc.skip + sc.notrun ? ', ' + (sc.skip + sc.notrun) + ' not run' : ''),
              chevron: true, onclick: function () { suitePage(s); } }));
          });
          p.body.appendChild(sl);
        }
        deviceSection();
        p.refreshPager();
      }

      // ---------------------------------------------------------- remote testing

      // The computer paired through kosbridge runs the tests here, takes
      // pictures of the E-Ink screen and installs new builds (kernel/lab.go).
      function openRemote() {
        var rp = ui.page({ title: 'Remote testing', subtitle: 'Self-test' });
        var st = null, gone = false;
        // on only until its end: the kernel's word may come a moment later
        function isOn() { return !!(st && st.on && st.until > Date.now()); }
        // what the page shows of it: drawn again only when that changed (two
        // answers saying the same are one redraw on E-Ink, not two)
        var drawn = '';
        function shows() {
          var on = isOn();
          return st ? JSON.stringify([on, on && st.until, st.paired, st.bridge, st.error, on && [st.count, st.last, st.at]]) : 'loading';
        }
        function draw(again) {
          if (gone) return;
          var now = shows();
          if (now === drawn && again !== true) return;
          drawn = now;
          var b = ui.clear(rp.body);
          var on = isOn();
          b.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'Let Claude test this Kindle from your computer: it runs the self-test here, takes pictures of the screen and installs new builds, so you don’t have to. Only the computer paired through kosbridge can.' }));
          var l1 = h('div', { cls: 'list boxed' });
          l1.appendChild(ui.row({ icon: 'remote', title: 'Remote testing',
            sub: on ? 'On until ' + KOS.time.clock(KOS.time.of(st.until)) : 'Turns itself off after 4, 8 or 12 hours',
            end: ui.switchEl(on, function (want) { if (want) ask(); else set(false); }), endCls: 'narrow' }));
          b.appendChild(l1);
          b.appendChild(h('div', { cls: 'caps section-title', text: 'From kosbridge' }));
          var l2 = h('div', { cls: 'list boxed' });
          if (!st) l2.appendChild(ui.row({ icon: 'clock', title: 'Loading…' }));
          else if (!st.paired) l2.appendChild(ui.row({ icon: 'laptop', title: 'No computer connected', sub: 'Connect yours to test from there', wrap: true, chevron: true, onclick: function () { needPc(refresh); } }));
          else {
            l2.appendChild(ui.row({ icon: 'link', title: st.bridge.replace(/^https?:\/\//, ''),
              sub: st.error ? st.error : !on ? 'Connected' : st.count ? plural(st.count, 'command', 'commands') + ' · the last, ' + st.last + ', at ' + KOS.time.clock(KOS.time.of(st.at)) : 'Waiting for the computer', wrap: true }));
          }
          b.appendChild(l2);
          b.appendChild(h('div', { cls: 'caps section-title', text: 'While it is on' }));
          b.appendChild(h('p', { cls: 'small muted', text: 'The Kindle stays awake and keeps its Wi‑Fi on, and the antenna by the clock shows it. Every command is written to kosd.log. Not in the Kids profile.' }));
          b.appendChild(h('div', { cls: 'caps section-title', text: 'On the computer' }));
          b.appendChild(h('pre', { cls: 'small', style: 'white-space:pre-wrap', text: 'kosbridge lab status\nkosbridge lab screenshot name=home' }));
          rp.refreshPager();
        }
        function refresh() { KOS.get('/api/lab', function (err, s) { if (!err) { st = s; draw(); } }); }
        // after a tap on the switch: drawn again whatever came of it (the
        // switch moved under the finger; "Cancel" and a refusal put it back)
        function after(err, s) { if (s) st = s; draw(true); }
        function set(want) { labSet(want, after); }
        function ask() { labAsk(after); }
        function onLab() { refresh(); }
        KOS.events.on('lab', onLab);
        // it ends by itself (four hours, the Kids profile): the page asks the
        // kernel again when it says so, and each minute it looks at the end it
        // was told (the switch stayed on here too, 26 Dec 2026)
        var heard = KOS.settings.onChange(function (patch) { if ('lab' in patch || 'kids' in patch) refresh(); });
        var minute = KOS.time.everyMinute(function () { if (st) draw(); });
        rp.onClose = function () { gone = true; KOS.events.off('lab', onLab); heard(); minute(); };
        rp.onShow = refresh;
        ctx.show(rp);
        draw();
        refresh();
      }

      // a detail as long as four screens (every control nobody tested) is cut: the report has it all
      function short(d) { return d && d.length > 260 ? d.slice(0, 240).replace(/\s+\S*$/, '') + '\u2026 (the report has it all)' : d; }
      function testRow(t) {
        return ui.row({ icon: STATE_ICON[t.state] || 'minus', title: ui.said(t.name), sub: t.suite ? t.suite + ' · ' + (short(t.detail) || STATE_WORD[t.state]) : ui.said(short(t.detail) || STATE_WORD[t.state]), wrap: true, titleWrap: true });
      }

      function suitePage(s) {
        var sp = ui.page({ title: s.name, subtitle: 'Self-test' });
        // the heading says how the suite went, as on the main page
        var n = {};
        U.each(s.tests, function (t) { n[t.state] = (n[t.state] || 0) + 1; });
        var head = [];
        U.each(['fail', 'pass', 'skip', 'notrun'], function (st) { if (n[st]) head.push(n[st] + ' ' + STATE_WORD[st].toLowerCase()); });
        sp.body.appendChild(h('div', { cls: 'caps section-title', text: plural(s.tests.length, 'test', 'tests') + (head.length ? ' · ' + head.join(' · ') : '') }));
        var l = h('div', { cls: 'list' });
        U.each(s.tests, function (t) {
          l.appendChild(ui.row({ icon: STATE_ICON[t.state] || 'minus', title: ui.said(t.name), sub: ui.said(short(t.detail) || STATE_WORD[t.state]), wrap: true, titleWrap: true }));
        });
        sp.body.appendChild(l);
        ctx.show(sp);
        sp.refreshPager();
      }

      // ---------------------------------------------------------- on this Kindle

      function deviceSection() {
        section('On this Kindle');
        var l = h('div', { cls: 'list' });
        p.body.appendChild(l);
        if (!devList) {
          l.appendChild(ui.row({ icon: 'clock', title: 'Loading…' }));
          return;
        }
        if (devList.sim) {
          l.appendChild(ui.row({ icon: 'info', title: 'Runs on the Kindle only', sub: 'The simulator has no Kindle hardware: these ' + devList.checks.length + ' checks are skipped here.', wrap: true }));
        }
        U.each(devList.checks, function (c) {
          var r = devList.results[c.id] || (devList.sim ? { state: 'skip', detail: 'Simulator' } : null);
          l.appendChild(ui.row({ icon: r ? STATE_ICON[r.state] : 'minus', title: ui.said(c.name),
            sub: r ? ui.said(r.detail || STATE_WORD[r.state]) : (c.kind === 'auto' ? 'Not run yet' : c.note), wrap: true, titleWrap: true,
            chevron: !devList.sim, onclick: devList.sim ? null : function () { runDevice(c, true); } }));
        });
        if (!devList.sim) {
          p.body.appendChild(h('div', { cls: 'sp' }));
          p.body.appendChild(h('button', { cls: 'btn block', text: 'Run the automatic Kindle checks', onclick: runDeviceAll }));
        }
      }
      function loadDevice() {
        KOS.get('/api/selftest/device', function (err, d) {
          if (closed) return;
          devList = err ? { sim: KOS.sim, checks: [], results: {} } : d;
          paint();
        });
      }

      // one Kindle check; "ask" ones ask what you saw, "person" ones need you
      // to do something, "leave" ones finish when KindleOS comes back
      function runDevice(c, single, cb) {
        function post(args, then) {
          KOS.post('/api/selftest/device/' + c.id, args || {}, function (err, r) {
            r = err ? { id: c.id, state: 'fail', detail: err.message } : r;
            devList.results[c.id] = r;
            then(r);
          }, { timeout: 120000 });
        }
        function done() { paint(); if (cb) cb(); }
        if (c.kind === 'auto') return post({}, done);
        if (c.kind === 'ask') {
          return post({}, function (r) {
            if (r.state !== 'pass') return done();
            ui.confirm(c.name, 'Did you see it? ' + c.note, 'Yes, I saw it', function () { done(); }, false);
            // "Cancel" means it wasn't seen
            var dlg = document.querySelector('#overlay .dialog');
            var no = dlg && dlg.querySelector('.btn:not(.primary)');
            if (no) {
              no.textContent = 'No';
              ui.tap(no, function () { devList.results[c.id] = { id: c.id, state: 'fail', detail: 'You didn’t see it' }; done(); });
            }
          });
        }
        if (!single) { devList.results[c.id] = devList.results[c.id] || { id: c.id, state: 'notrun', detail: 'Needs you: tap it to run it' }; return done(); }
        ui.confirm(c.name, c.note, c.kind === 'leave' ? 'Go' : 'Start', function () {
          var since = Date.now();
          post({ step: 'start' }, function (r) {
            if (c.kind !== 'person' || r.state !== 'pending') return done();
            // locked: when the Kindle is unlocked the shell shows again
            var wait = setInterval(function () {
              if (KOS.screen && KOS.screen.locked) return;
              clearInterval(wait);
              post({ since: since }, done);
            }, 2000);
          });
        });
      }
      function runDeviceAll() {
        var list = devList.checks.slice(), i = 0;
        (function next() {
          if (closed || i >= list.length) return paint();
          var c = list[i++];
          if (c.kind === 'person' || c.kind === 'leave') return runDevice(c, false, next);
          runDevice(c, false, next);
        })();
      }

      // ---------------------------------------------------------- running the sandbox

      // The sandbox starts first; only then does the run take the screen. If
      // it can't start (inside a sandbox, which can't start another one, or
      // with no room on the Kindle) the app says why and keeps the last report.
      var starting = false;
      function run(only, resumed) {
        if (starting) return;
        starting = true;
        var said = ui.toast('Starting the self-test\u2026', 60000);
        // going on after a crash: the sandbox from before is still there
        if (resumed && !resumed.stopped) {
          resumed.stopped = true;
          starting = false;
          return KOS.post('/api/selftest/stop', {}, function () { said(); run(only, resumed); });
        }
        KOS.post('/api/selftest/start', {}, function (err, s) {
          starting = false;
          said(); // it lay under the answer
          if (closed) { if (!err) KOS.post('/api/selftest/stop', {}, function () {}); return; }
          if (err) {
            var why = String(err.message || err);
            // a development run (only some suites) reports it where it's read
            if (only) window.KOS_SELFTEST_LAST = { at: Date.now(), only: only, tests: [{ suite: 'Self-test', name: 'The run finished', state: 'fail', detail: 'The sandbox didn’t start: ' + why }] };
            ui.alert('The self-test didn\u2019t start', why.charAt(0).toUpperCase() + why.slice(1) + '. Your last report is kept.');
            return;
          }
          begin(s, only, resumed);
        }, { timeout: 60000 });
      }

      // resumed: the progress a run saved before the Kindle's browser crashed
      // ({started, only, results, current}); the tests it finished are skipped
      function begin(s, only, resumed) {
        var started = Date.now(), results = [], begun = {}, frame = null, stopped = false, info = s, current = null, skip = null, togo = 0;
        KOS.selftestOn = true; // (js/lab.js: the computer starts no second run over this one)
        if (resumed) {
          started = resumed.started || started;
          results = (resumed.results || []).slice();
          var cur = resumed.current, done = false;
          for (var r = 0; r < results.length; r++) if (cur && results[r].suite === cur.suite && results[r].name === cur.name) done = true;
          results.push(cur && !done ?
            { suite: cur.suite, name: cur.name, state: 'fail', detail: 'The Kindle’s browser crashed during this test; KindleOS came back and the run went on' } :
            { suite: 'Self-test', name: 'The run went on after the Kindle’s browser crashed', state: 'fail', detail: 'it crashed between two tests' });
          skip = [];
          for (r = 0; r < results.length; r++) skip.push(results[r].suite + '|' + results[r].name);
        }
        // owner: the browser that runs it (KOS.selftestOwner, kept in its own
        // storage). Only that browser goes on with the run after a crash: a
        // second page on the same kernel (the simulator open in another
        // window while the headless runner works) took the run over as
        // "crashed" and both ran at once (2026-12-21).
        function progress() {
          db.put('progress', { started: started, only: only || null, results: results, current: current, at: Date.now(), owner: KOS.selftestOwner() });
        }
        var rp = ui.page({ title: 'Self-test', subtitle: 'Starting…', back: false,
          actions: [{ icon: 'stop', label: 'Stop', onclick: function () { finish('stopped'); } }], padded: false });
        var layer = h('div', { cls: 'stt-run' }, [rp.el]);
        var close = ui.overlay(layer, { dismissable: false });
        rp.el.style.position = 'absolute';
        function status(t) { rp.setTitle('Self-test', t); }
        function onMsg(e) {
          if (!frame || e.source !== frame.contentWindow) return;
          var d = e.data;
          if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
          if (!d || !d.st) return;
          if (d.type === 'ready') frame.contentWindow.postMessage(JSON.stringify({ st: 1, type: 'start', only: only || null, skip: skip, counted: !!window.KOS_COUNTED, tour: !!window.KOS_TOUR }), '*');
          else if (d.type === 'test') { begun[d.suite + '|' + d.name] = 1; togo = d.total - d.i; current = { suite: d.suite, name: d.name }; progress(); status('Test ' + (d.i + 1) + ' of ' + d.total + ' · ' + d.suite); }
          else if (d.type === 'result') { results.push(d.res); current = null; togo--; progress(); }
          else if (d.type === 'ask') answer(d);
          else if (d.type === 'measured') { if (window.KOS_SHOW) window.KOS_SHOW.items = placed(d.res); }
          else if (d.type === 'done') finish(null, d);
        }
        // (what the lab's collector found in the sandbox's page, moved to where that page is on the screen)
        function placed(res) {
          var o, r = frame.getBoundingClientRect();
          try { o = JSON.parse(res); } catch (x) { return String(res); }
          U.each(o.items || [], function (i) { i.x += r.left; i.y += r.top; if (i.ic) { i.ic.x += r.left; i.ic.y += r.top; } if (i.end) i.end += r.left; if (i.first) i.first += r.top; if (i.pair) { i.pair[0][0] += r.left; i.pair[1][0] += r.left; i.pair[2] += r.top; i.pair[3] += r.top; } }); // (every place the collector gives as the window's: a tile's sign stood 63 px over its tile without the last, 27 Dec 2026)
          o.w = window.innerWidth; o.h = window.innerHeight;
          return JSON.stringify(o);
        }
        function answer(d) {
          function reply(res) { if (frame) frame.contentWindow.postMessage(JSON.stringify({ st: 1, type: 'reply', rid: d.rid, res: res }), '*'); }
          // a screen held for its picture (suite "On show", for the lab, which sets window.KOS_TOUR before the run):
          // window.KOS_SHOW says which, .measure(js) has the sandbox's page measured (the answer comes into .items),
          // .go() lets the run go on
          if (d.what === 'show') {
            if (!window.KOS_TOUR) return reply({ state: 'pass' }); // (nobody is there to take a picture)
            var held = { name: String(d.args.name || ''), items: '' };
            var limit = setTimeout(function () { held.go(); }, 120000);
            held.measure = function (js) { held.items = ''; if (frame) frame.contentWindow.postMessage(JSON.stringify({ st: 1, type: 'measure', js: String(js) }), '*'); };
            held.go = function () { clearTimeout(limit); if (window.KOS_SHOW === held) window.KOS_SHOW = null; reply({ state: 'pass' }); };
            window.KOS_SHOW = held;
            return;
          }
          if (d.what === 'kernel') {
            return KOS.post('/api/selftest/kernel/' + d.args.id, d.args.args || {}, function (err, r) {
              reply(err ? { state: 'fail', detail: err.message } : r);
            }, { timeout: 170000 }); // the lock screen's 102 drawings take ~90 s on the Kindle (the test allows 180)
          }
          if (d.what === 'coverage') {
            return KOS.get('/api/selftest/coverage', function (err, r) { reply(err ? null : r); });
          }
          reply({ state: 'fail', detail: 'unknown question: ' + d.what });
        }
        window.addEventListener('message', onMsg, false);
        var keepAlive = setInterval(function () { KOS.get('/api/selftest/coverage', function () {}); }, 5 * 60000);
        status('Loading…');
        var bodyH = rp.scroller.clientHeight || (window.innerHeight - 60);
        // Never taller than a Kindle's own screen of this width. The simulator's window is 200 px
        // taller than the Kindle's so that this strip does not make the page under test smaller;
        // but the frame then came out 1538 high, 90 more than any Kindle has, and whatever was
        // "on one screen" in the tests had 90 px to spare that are not there: the pet's larder
        // and its room at the biggest text scrolled on the Kindle and nowhere else (28 Dec 2026).
        bodyH = Math.min(bodyH, Math.round(window.innerWidth * 1448 / 1072));
        frame = h('iframe', { cls: 'stt-frame', src: s.url, style: 'height:' + bodyH + 'px' });
        rp.body.appendChild(frame);

        function finish(why, d) {
          if (stopped) return;
          stopped = true;
          KOS.selftestOn = false;
          clearInterval(keepAlive);
          window.removeEventListener('message', onMsg, false);
          // (a result of a test that never began here is no result: 31 Dec 2026, a run took an older one's for its own)
          var strange = [];
          U.each(d && d.results || [], function (r) { if (!begun[r.suite + '|' + r.name]) strange.push(r.suite + ': ' + r.name); });
          if (frame && frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify({ st: 1, type: 'bye' }), '*');
          if (d && d.results) results = (resumed ? results.slice(0, results.length - d.results.length) : []).concat(d.results);
          db.put('progress', { done: true, at: Date.now() });
          KOS.get('/api/selftest/coverage', function (e2, routes) {
            var tests = results.slice();
            // (a stopped run said "0 not run" with 21 tests to go: 25 Dec 2026)
            var left = why ? Math.max(0, togo) : 0;
            if (strange.length) tests.push({ suite: 'Self-test', name: 'Every result is of this run', state: 'fail', detail: plural(strange.length, 'test', 'tests') + ' with a result never began: ' + strange.slice(0, 3).join('; ') });
            if (why) tests.push({ suite: 'Self-test', name: 'The run finished', state: 'fail', detail: (why === 'stopped' ? 'You stopped it' : why) + (left ? '; ' + plural(left, 'test wasn\u2019t run', 'tests weren\u2019t run') : '') });
            // after a crash the counts of what was used began again (the
            // runner's page and the sandbox are new): coverage isn't known,
            // and six failures listing half the OS would hide the real ones
            if (!only && resumed && !why) tests.push({ suite: 'Coverage', name: 'Coverage isn’t known for this run', state: 'skip', detail: 'The Kindle’s browser crashed during the run, and what had been used until then was lost with it. Run it again for the coverage.' });
            else if (!only) tests = tests.concat(coverageTests(d && d.coverage, e2 ? null : routes, d && d.expect));
            report = { at: started, ms: Date.now() - started, version: (info && info.version) || KOS.version || '', sim: info ? !!info.sim : !!(devList && devList.sim),
              only: only || null, tests: tests, left: left };
            // the raw coverage too (a partial run checks its own part with it)
            if (only) report.raw = { controls: d && d.coverage, expect: d && d.expect, routes: e2 ? null : routes };
            window.KOS_SELFTEST_LAST = report;
            db.put(only ? 'lastPartial' : 'last', report); // a partial run (development) never replaces the last full one
            KOS.post('/api/selftest/stop', {}, function () {});
            if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
            frame = null;
            close();
            paint();
          });
        }
      }
      // for development: run only some suites (KOS.shell.launch('selftest', {only: ['Notes']}));
      // the remote test lab starts a full run with {run: true}
      if (ctx.params && (ctx.params.only || ctx.params.run)) setTimeout(function () { run(ctx.params.only || null); }, 0);
      // KindleOS came back after the browser crashed in a run: it goes on
      if (ctx.params && ctx.params.resume) {
        db.get('progress', function (err, p) { if (!err && p && !p.done && p.started) run(p.only || null, p); });
      }

      function saveNote() {
        if (!report) return ui.toast('Run the self-test first');
        var notes = KOS.kv('notes');
        notes.get('items', function (err, items) {
          items = items || [];
          var now = Date.now();
          items.unshift({ id: U.uid(), title: 'Self-test, ' + when(report.at), body: reportText(report), pinned: false, tags: ['selftest'], created: now, updated: now });
          notes.put('items', items, function (e) { ui.toast(e ? 'Couldn’t save the note' : 'Saved in Notes'); });
        }, []);
      }

      p.onClose = function () { closed = true; labHeard(); labMinute(); };
      p.onShow = function () { paint(); }; // back from Remote testing: its row says on or off
      ctx.show(p);
      paint();
      loadDevice();
      // the kernel's copy: this browser's cache may not have it (another
      // browser, a restore, a cleared cache)
      db.get('last', function (e, v) {
        if (closed || !v || !v.tests || (report && report.at === v.at)) return;
        report = v;
        paint();
      }, null);
    }
  });
})(KOS);

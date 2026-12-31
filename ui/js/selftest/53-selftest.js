/* The Self-test app, inside the sandbox: it opens, shows the start card and
 * the Kindle-only checks (skipped in the simulator), refuses to start a run
 * here (a sandbox can't start another sandbox) and says so, shows a saved
 * report (failures, skipped, every suite and its page) and saves it as a
 * note. Uses ST.ex (50-settings.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.ex) return;
  var X = ST.ex, seek = X.seek, U = KOS.util;
  // the page's big button is one control whatever the last run was; a suite's
  // row is one control whatever the suite
  ST.alike('selftest', /^(Not run yet|Last run · )/, 'the run button');
  ST.alike('selftest', /^(Alpha|Beta|Gamma|Delta)$/, 'a suite');
  var T = function (name, fn, o) { ST.test('Self-test', name, fn, o); };
  var REFUSED = 'A sandbox can’t start another sandbox. Your last report is kept.';
  var REFUSED_ASCII = "A sandbox can't start another sandbox. Your last report is kept.";

  function card() { return ST.layer().querySelector('.card.action'); }
  function forget(t) {
    return t.step('no saved report', function (done) {
      KOS.kv('selftest').del('last', function (e) { done(e ? e.message : null); });
    });
  }
  // the refusal, said in a dialog, and nothing recorded
  function refused(t) {
    return t.see('The self-test didn’t start', 10000)
      .ok(function () { var x = ST.textIn(); return x.indexOf(REFUSED) > -1 || x.indexOf(REFUSED_ASCII) > -1; }, 'it says why')
      .tap('OK')
      .noOverlay();
  }

  T('It opens: the start card and the Kindle-only checks, skipped here', function (t) {
    var dev = null;
    forget(t)
      .api('GET', '/api/selftest/device', null, function (d) { dev = d; return d && d.sim === true && d.checks.length > 0 || JSON.stringify(d).slice(0, 100); })
      .launch('selftest')
      .see('Not run yet')
      .see('Test everything')
      .see('Uses a throwaway copy: your data is never touched.')
      .see('On this Kindle')
      .see('Runs on the Kindle only')
      .until(function () { return ST.textIn().indexOf('these ' + dev.checks.length + ' checks are skipped here') > -1; }, 'it says how many are skipped')
      .do('every Kindle check is listed, skipped', function () {
        for (var i = 0; i < dev.checks.length; i++) {
          var sub = X.rowSub(KOS.ui.said(dev.checks[i].name));
          if (sub !== 'Simulator') throw new Error(dev.checks[i].name + ': ' + sub);
        }
      })
      .ok(function () { return !seek('Run the automatic Kindle checks'); }, 'no Kindle checks to run in the simulator')
      .tap('Save as note')
      .toast('Run the self-test first');
  });

  T('Starting a run inside the sandbox is refused, and the app says so', function (t) {
    forget(t)
      .launch('selftest')
      .see('Not run yet');
    X.tapEl(t, 'tap Test everything', card)
      .toast('Starting the self-test…');
    refused(t)
      .see('Not run yet')
      .ok(function () { return !document.querySelector('.stt-run'); }, 'no run on screen')
      .kv('selftest', 'last', function (v) { return v === null || v === undefined || 'a report was saved: ' + JSON.stringify(v).slice(0, 120); })
      // a run of some suites only, from a launch, is refused the same way
      .launch('selftest', { only: ['Notes'] });
    refused(t)
      .see('Not run yet');
  });

  // After the Kindle's browser crashed in a run (kosd starts KindleOS again),
  // Self-test opened with resume picks up the saved progress and starts
  // again (refused here, as any start in the sandbox); a finished run's
  // progress, or none, starts nothing.
  T('A run cut short by a crash goes on: its saved progress starts it again; a finished one doesn’t', function (t) {
    var P = { started: Date.now() - 60000, only: ['Notes'], at: Date.now(),
      results: [{ suite: 'Notes', name: 'One', state: 'pass', detail: '' }], current: { suite: 'Notes', name: 'Two' } };
    forget(t)
      .step('a finished run’s progress', function (done) { KOS.kv('selftest').put('progress', { done: true, at: Date.now() }, function (e) { done(e ? e.message : null); }); })
      .step('mark', function (done) { P.mark = Date.now(); done(); })
      .launch('selftest', { resume: true })
      .see('Not run yet')
      .wait(1500)
      .ok(function () {
        for (var i = 0; i < ST.toasts.length; i++) if (ST.toasts[i].at >= P.mark && /Starting the self-test/.test(ST.toasts[i].text)) return 'it started';
        return !document.querySelector('#overlay .dialog') || 'a dialog';
      }, 'nothing started')
      .step('a run cut short', function (done) { KOS.kv('selftest').put('progress', P, function (e) { done(e ? e.message : null); }); })
      .launch('selftest', { resume: true })
      .toast('Starting the self-test…');
    refused(t)
      .see('Not run yet')
      .kv('selftest', 'last', function (v) { return v === null || v === undefined || 'a report was saved'; })
      .step('no progress left behind', function (done) { KOS.kv('selftest').del('progress', function (e) { done(e ? e.message : null); }); });
  });

  T('A saved report: failures, skipped, every suite and its page, Save as note', function (t) {
    var at = Date.now() - 3600000, before = null;
    // (left: it was stopped with 21 tests to go, and said “0 not run”: 25 Dec 2026)
    var rep = { at: at, ms: 125000, version: KOS.version, sim: true, left: 21, tests: [
      { suite: 'Alpha', name: 'One works', state: 'pass', detail: '', ms: 400 },
      { suite: 'Alpha', name: 'Two breaks', state: 'fail', detail: 'it broke', ms: 72300 },
      { suite: 'Beta', name: 'Three waits', state: 'skip', detail: 'a reason', ms: 0 },
      { suite: 'Beta', name: 'Four never ran', state: 'notrun', detail: '' }
    ] };
    // the rows under a section title, as "title = sub", in order
    function under(title) {
      var out = [], el = null, hs = ST.layer().querySelectorAll('.section-title');
      for (var i = 0; i < hs.length; i++) if (ST.norm(hs[i].textContent) === title) el = hs[i].nextSibling;
      var rows = el ? el.querySelectorAll('.row') : [];
      for (var j = 0; j < rows.length; j++) out.push(ST.norm(rows[j].querySelector('.r-title').textContent) + ' = ' + ST.norm(rows[j].querySelector('.r-sub').textContent));
      return out.join(' | ');
    }
    // only on the kernel: the app must read it from there, not just its cache
    forget(t)
      .api('PUT', '/api/kv/selftest/last', rep, function () { return true; })
      .step('the notes as they are', function (done) { KOS.get('/api/kv/notes/items', function (e, v) { before = v || []; done(); }); })
      .launch('selftest')
      .see('1 failure')
      .see('Last run')
      .see('1 passed · 1 skipped · 22 not run · 2 minutes')
      .see('Failed')
      .ok(function () { return X.rowSub('Two breaks') === 'Alpha · it broke'; }, 'the failure, with its suite and why')
      .see('Skipped or not run')
      .ok(function () { return X.rowSub('Three waits') === 'Beta · a reason' && X.rowSub('Four never ran') === 'Beta · Not run'; }, 'what didn’t run, and why')
      .see('Slowest tests')
      .ok(function () { var u = under('Slowest tests'); return u === 'Two breaks = Alpha · 1 min 12 s | One works = Alpha · 0.4 s' || u; }, 'the timed tests, slowest first, with how long each took (the untimed ones left out)')
      .see('All tests')
      .ok(function () { return X.rowSub('Alpha') === '1 failure of 2' && X.rowSub('Beta') === '0 tests passed, 2 not run'; }, 'each suite, counted')
      .tap('Alpha')
      .until(function () { return X.title() === 'Alpha'; }, 'a suite opens its page')
      .ok(function () { return X.rowSub('One works') === 'Passed' && X.rowSub('Two breaks') === 'It broke'; }, 'its tests')
      .tap('Back')
      .tap('Beta')
      .until(function () { return X.title() === 'Beta' && X.rowSub('Three waits') === 'A reason'; }, 'the other suite')
      .back();
    // a new run is refused here too, and the report stays
    X.tapEl(t, 'tap the card to run again', card);
    refused(t)
      .see('1 failure')
      .kv('selftest', 'last', function (v) { return !!(v && v.at === at); })
      // Save as note: the report as a note in Notes
      .tap('Save as note')
      .toast('Saved in Notes')
      .kv('notes', 'items', function (v) {
        var n = v && v[0];
        if (!n || !/^Self-test, /.test(n.title) || n.tags.join() !== 'selftest') return 'no note: ' + JSON.stringify(n).slice(0, 160);
        if (n.body.indexOf('# Self-test, ') !== 0) return 'the note has no title line';
        if (n.body.indexOf('1 passed, 1 failed, 1 skipped, 22 not run.') < 0) return 'the note has no counts';
        if (n.body.indexOf('- Alpha: Two breaks — it broke') < 0 || n.body.indexOf('## Failed (1)') < 0) return 'the note has no failures';
        if (n.body.indexOf('## Slowest tests\n\n- 1 min 12 s · Alpha: Two breaks\n- 0.4 s · Alpha: One works\n') < 0) return 'the note has no timing report';
        return true;
      })
      .step('take the note away again', function (done) {
        KOS.kv('notes').put('items', before, function (e) { done(e ? e.message : null); });
      });
    forget(t);
  });

  // ------------------------------------------------------------ remote testing

  // a command from the stand-in kosbridge ("lab-job"), done by the sandbox's
  // own lab loop, and its result as the bridge got it
  function labJob(t, cmd, args, check) {
    var id = null;
    return t.kernel('lab-job', { cmd: cmd, args: args || {} }, function (r) { id = r.data; return !!id || 'no job id'; })
      .step('the result of ' + cmd + ' reaches kosbridge', function (done) {
        var end = Date.now() + 20000;
        (function poll() {
          ST.ask('kernel', { id: 'fixtures-log', args: {} }, function (res) {
            var got = null;
            U.each(res && res.data || [], function (e) { if (e.kind === 'lab-result' && e.id === id) got = e; });
            if (got) {
              var r;
              try { r = check(got, got.data ? JSON.parse(got.data) : null); } catch (e) { r = e.message; }
              return done(r === true ? null : cmd + ': ' + (r || JSON.stringify(got).slice(0, 200)));
            }
            if (Date.now() > end) return done(cmd + ': no result after 20 s');
            setTimeout(poll, 400);
          });
        })();
      });
  }
  function mark() { var m = document.querySelector('#silk .sk-lab'); return !!(m && m.style.display !== 'none' && m.offsetWidth > 0); }

  // the question before Remote testing is turned on
  function askBox() { return document.querySelector('#overlay .dialog'); }
  function askSeg() { var d = askBox(), out = []; U.each(d ? d.querySelectorAll('.seg > button') : [], function (b) { out.push(ST.norm(b.textContent) + (U.hasClass(b, 'on') ? '*' : '')); }); return out.join(' | '); }
  function asks() {
    var d = askBox(), x = d ? ST.norm(ST.textIn(d)) : '';
    if (!/Your computer can then use this Kindle: open apps, tap, read what’s on screen and install new versions of KindleOS\. It turns itself off after:/.test(x)) return 'the question says: ' + x;
    return askSeg() === '4 hours* | 8 hours | 12 hours' ? true : 'the choice: ' + askSeg();
  }
  // (rule 15: a choice inside a question is a new place for a control; its gaps are measured where it is)
  function askGaps() {
    var d = askBox(), p = d.querySelector('p'), seg = d.querySelector('.seg'), row = d.querySelector('.btn-row');
    var a = p.getBoundingClientRect(), b = seg.getBoundingClientRect(), c = row.getBoundingClientRect(), r = document.createRange(), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    var over = Math.round((b.top - a.bottom) * 10) / 10, under = Math.round((c.top - b.bottom) * 10) / 10;
    if (Math.abs(over - under) > 1) return over + ' px over the choice, ' + under + ' px under it';
    if (Math.abs(over - 1.1 * rem) > 1.5) return 'the choice stands ' + over + ' px under the words, not the dialog’s ' + Math.round(1.1 * rem * 10) / 10;
    if (Math.abs(b.left - c.left) > 1 || Math.abs(b.right - c.right) > 1) return 'the choice runs from ' + Math.round(b.left) + ' to ' + Math.round(b.right) + ', the buttons from ' + Math.round(c.left) + ' to ' + Math.round(c.right);
    // each of its three in the middle of its third, and none cut. Its third is what shows of it, between
    // the lines that part the choices: the line at its left is the button's own border, and counted with
    // it the middle one's words stood 2 px off (1 px of the line, 1 px by which a choice moves its words
    // so that their ink is in the middle; the ink itself is measured in tools/scenes/remote.js).
    var bad = '';
    U.each(seg.querySelectorAll('button'), function (k) {
      r.selectNodeContents(k);
      var w = r.getBoundingClientRect(), box = k.getBoundingClientRect(), cs = window.getComputedStyle(k);
      var mid = (box.left + (parseFloat(cs.borderLeftWidth) || 0) + box.right - (parseFloat(cs.borderRightWidth) || 0)) / 2, off = Math.round(((w.left + w.right) / 2 - mid) * 10) / 10;
      if (k.scrollWidth > k.clientWidth + 1) bad = bad || '“' + k.textContent + '” is cut';
      if (Math.abs(off) > 1.5) bad = bad || '“' + k.textContent + '” stands ' + off + ' px off the middle of its third';
    });
    return bad || true;
  }

  // How fast an everyday thing is (kernel/pace.go): the shell goes to where each begins and says
  // where to touch. What it does with the finger is the Kindle's; the way there is tried here.
  function pace(args, check, name) {
    return function (t) { return t.step('the way to “' + (name || args.id || args.step) + '”', function (done) { KOS.lab.pace(args, function (err, d) { var r; try { r = check(err, d); } catch (e) { r = String(e.message || e); } done(r === true ? null : String(r)); }); }); };
  }
  T('How fast things are: the way to each, a place on the screen to touch, and nothing left behind', function (t) {
    var lib = KOS.kv('library'), sys = KOS.kv('system'), names = null, before = null;
    pace({ step: 'list' }, function (err, d) { names = d && d.names; return names && names.length > 18 ? true : 'the list: ' + JSON.stringify(err || d); }, 'the list')(t);
    ST.kit.set(t, { keyboard: { on: true } });
    t.do('what stands in the stores', function () { before = JSON.stringify([lib.peek('places', {}) || {}, lib.peek('pace', null), sys.peek('recent', []), sys.peek('lastApp', ''), lib.peek('lastBook', null)]); });
    // (the page needs the book that kosd makes on the Kindle: here it says that it didn't open)
    U.each(['home', 'back', 'section', 'quick', 'quick-close', 'find', 'letter', 'find-letter', 'key', 'scroll', 'open-today', 'open-settings', 'open-pet'], function (id) {
      pace({ id: id, step: 'ready' }, function (err, d) {
        if (err || d.none) return id + ': ' + (err || d.none);
        if (!(d.x > 0 && d.x < window.innerWidth && d.y > 0 && d.y < window.innerHeight && d.w === window.innerWidth)) return id + ' is touched at ' + JSON.stringify(d);
        var el = document.elementFromPoint(d.x, d.y), l = ST.norm(KOS.drive.labelOf(el) || '');
        if (id === 'scroll') return d.to.length === 2 && d.to[1] < d.y ? true : 'a drag: ' + JSON.stringify(d);
        if (id === 'quick-close') return document.querySelectorAll('#overlay .sheet').length === 1 ? true : 'no sheet to close';
        return el ? true : 'nothing under ' + JSON.stringify(d) + l;
      })(t);
      t.ok(function () { return names.indexOf(id) >= 0 ? true : id + ' is not in the list'; }, id + ' is in the list');
    });
    pace({ id: 'open-nothing', step: 'ready' }, function (err) { return /^no such thing to measure/.test(err) ? true : String(err); }, 'a thing nobody knows')(t);
    pace({ id: 'page', step: 'ready' }, function (err) { return err === 'the book did not open' ? true : 'without its book: ' + err; }, 'a page without its book')(t);
    pace({ step: 'done' }, function (err) { return !err ? true : String(err); }, 'the end')(t);
    t.until(function () {
      var now = JSON.stringify([lib.peek('places', {}) || {}, lib.peek('pace', null), sys.peek('recent', []), sys.peek('lastApp', ''), lib.peek('lastBook', null)]);
      return now === before ? true : 'left behind: ' + now + ' (it was ' + before + ')';
    }, 'the stores are as they were').noOverlay()
      .ok(function () { return !KOS.apps.get('pace') && !KOS.shell.current; }, 'on Home, and its hidden app is gone');
  }, { timeout: 240000 });

  T('Remote testing: only when paired, asks first, the antenna by the clock, the computer’s commands, off', function (t) {
    var bridge = KOS.settings.get('claude.bridge', '');
    t.api('POST', '/api/claude/unpair', {})
      .api('POST', '/api/lab', { on: false })
      .launch('selftest')
      .ok(function () {
        // right under the run's card, before any list of tests
        var card = ST.layer().querySelector('.action'), lists = ST.layer().querySelectorAll('.list');
        var first = lists[0] && lists[0].querySelector('.r-title');
        return card && first && first.textContent === 'Remote testing' && lists[0].compareDocumentPosition(card) === 2 || 'not first';
      }, 'the row is first, under the card')
      .ok(function () { return X.rowSub('Remote testing') === 'Claude tests this Kindle from your computer'; }, 'the row says what it is')
      .tap('Remote testing')
      .until(function () { return X.title() === 'Remote testing'; }, 'its page opens')
      .see('No computer connected')
      .see('Turns itself off after 4, 8 or 12 hours')
      // none connected: that first (the way on from there: 63-yourpc.js)
      .tap('switch Remote testing')
      .see('Pairing code', 9000)
      .tap('Back')
      .until(function () { return X.title() === 'Remote testing' && !X.swOn('Remote testing'); }, 'left again: still off')
      .api('POST', '/api/lab', { on: true }, function (d, st) { return st >= 400 && /Settings › Your computer/.test(JSON.stringify(d)) || st + ' ' + JSON.stringify(d); })
      .ok(function () { return !mark(); }, 'no antenna by the clock')
      // paired with the stand-in kosbridge
      .api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, st) { return st === 200 || st; })
      ['do']('the shell knows the bridge', function () { KOS.settings.apply({ claude: { bridge: ST.fixtures } }); })
      .back()
      .tap('Remote testing')
      .until(function () { return X.rowSub(ST.fixtures.replace(/^https?:\/\//, '')) === 'Connected'; }, 'the bridge, paired')
      // Cancel leaves it off
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .ok(asks, 'the question says what the computer may do, and offers four hours, eight or twelve, four chosen')
      .ok(askGaps, 'the choice stands between the words and the buttons, as far from each, and as wide as the buttons')
      .tap('Cancel')
      .noOverlay()
      .ok(function () { return X.rowSub('Remote testing') === 'Turns itself off after 4, 8 or 12 hours'; }, 'still off')
      .api('GET', '/api/lab', null, function (d) { return d.on === false || 'on: ' + JSON.stringify(d); })
      // on: for four hours, and the bar shows it
      .tap('switch Remote testing')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || ''); }, 'on until a time')
      .until(mark, 'the antenna by the clock')
      .api('GET', '/api/lab', null, function (d) {
        var h = (d.until - Date.now()) / 3600000;
        return d.on === true && d.hours === 4 && h > 3.9 && h <= 4 || 'until ' + JSON.stringify(d);
      });
    // the computer's commands: read the screen, a picture of it, the facts
    labJob(t, 'shell', { op: 'where' }, function (e, d) { return e.ok && d.app === 'selftest' && d.title === 'Remote testing Self-test' || JSON.stringify(d); });
    labJob(t, 'shell', { op: 'tap', label: 'Back' }, function (e, d) { return e.ok && d.tapped === 'Back' || e.error; });
    t.until(function () { return X.title() !== 'Remote testing'; }, 'the lab went back');
    labJob(t, 'shell', { op: 'tap', label: 'Remote testing' }, function (e) { return e.ok || e.error; });
    labJob(t, 'shell', { op: 'tap', label: 'Nothing like this' }, function (e) { return !e.ok && /^no “Nothing like this” on screen/.test(e.error) || e.error; });
    labJob(t, 'screenshot', {}, function (e, d) { return e.ok && e.file > 1000 && d.app === 'selftest' || JSON.stringify(e).slice(0, 160); });
    labJob(t, 'facts', {}, function (e, d) { return e.ok && d.sim === true && d.awake.join() === 'lab' || JSON.stringify(d).slice(0, 160); });
    t.until(function () { return /^6 commands · the last, facts, at /.test(X.rowSub(ST.fixtures.replace(/^https?:\/\//, '')) || ''); }, 'the page counts them', 8000)
      .api('POST', '/api/lab/reply', { rid: 'nobody', ok: true }, function (d) { return d.ok === false || 'a reply nobody asked for was taken'; });
    // the rest of what it can do on the screen, and what it answers when it can't
    var theme = KOS.settings.get('theme', 'paper'), scale = KOS.settings.get('textScale', 1);
    function sh(args, check) { return labJob(t, 'shell', args, check); }
    // a run asked for while one is going: said to the computer, and no dialog on the Kindle (the owner found one, 29 Dec 2026)
    t.do('as if a run were going', function () { KOS.selftestOn = true; });
    sh({ op: 'launch', app: 'selftest', params: { only: ['Notes'] } }, function (e) { return !e.ok && /^a self-test is already running on the Kindle: wait for it, or tap its Stop/.test(e.error) ? true : JSON.stringify(e).slice(0, 160); });
    t.noOverlay().do('as if it had ended', function () { KOS.selftestOn = false; });
    sh({ op: 'text' }, function (e, d) { return e.ok && /Turns itself off after 4, 8 or 12 hours|On until/.test(d.text) || JSON.stringify(d); });
    sh({ op: 'launch', app: 'nothing' }, function (e) { return !e.ok && e.error === 'no app nothing' || JSON.stringify(e); });
    sh({ op: 'launch', app: 'settings', params: { section: 'keyboard' } }, function (e, d) { return e.ok && d.app === 'settings' || JSON.stringify(d); });
    sh({ op: 'type', field: 'Nowhere', text: 'x' }, function (e) { return !e.ok && /^no text field “Nowhere”/.test(e.error) || JSON.stringify(e); });
    sh({ op: 'type', field: 'Try the keyboard here', text: 'ab' }, function (e, d) { return e.ok && d.value === 'ab' || JSON.stringify(d); });
    sh({ op: 'type', text: 'c', append: true, enter: true }, function (e, d) { return e.ok && d.value === 'abc' || JSON.stringify(d); });
    sh({ op: 'eval', js: 'KOS.keyboard.hide(); return 6 * 7;' }, function (e, d) { return e.ok && d === 42 || JSON.stringify(d); });
    sh({ op: 'eval', js: 'nonsense(' }, function (e) { return !e.ok && !!e.error || JSON.stringify(e); });
    sh({ op: 'theme', value: 'pink' }, function (e) { return !e.ok && /paper, ink or contrast/.test(e.error); });
    sh({ op: 'theme', value: 'ink' }, function (e, d) { return e.ok && d.theme === 'ink' || JSON.stringify(d); });
    sh({ op: 'theme', value: theme }, function (e, d) { return e.ok && d.theme === theme; });
    sh({ op: 'textscale', value: 3 }, function (e) { return !e.ok && /between 0.8 and 1.4/.test(e.error); });
    sh({ op: 'textscale', value: 1.2 }, function (e, d) { return e.ok && d.textScale === 1.2 || JSON.stringify(d); });
    sh({ op: 'textscale', value: scale }, function (e, d) { return e.ok && d.textScale === scale; });
    sh({ op: 'page', dir: 1 }, function (e) { return e.ok || e.error === 'this screen has no pages' || JSON.stringify(e); });
    sh({ op: 'home' }, function (e, d) { return e.ok && d.app === 'home' || JSON.stringify(d); });
    sh({ op: 'page', dir: 1 }, function (e) { return e.ok || e.error === 'this screen has no pages' || JSON.stringify(e); });
    sh({ op: 'hold', label: 'Nothing like this' }, function (e) { return !e.ok && /^no “Nothing like this”/.test(e.error); });
    sh({ op: 'hold', label: 'Clock' }, function (e, d) { return e.ok && d.overlay === true || JSON.stringify(d); });
    sh({ op: 'back' }, function (e, d) { return e.ok && d.overlay === false || JSON.stringify(d); });
    sh({ op: 'touch', points: [[5, 5], [300, 300]], screen: [window.innerWidth, window.innerHeight], ms: 80 }, function (e, d) { return e.ok && d.at.join() === '5,5' || JSON.stringify(d); });
    sh({ op: 'touch', points: [[-50, -50]] }, function (e) { return !e.ok && /^nothing at/.test(e.error) || JSON.stringify(e); });
    sh({ op: 'dance' }, function (e) { return !e.ok && e.error === 'no such shell op: dance'; });
    t['do']('nothing left open', function () { KOS.ui.closeTopOverlay(); KOS.keyboard.hide(); KOS.shell.home(); })
      .launch('selftest').tap('Remote testing').until(function () { return X.title() === 'Remote testing'; }, 'its page again')
      // off
      .tap('switch Remote testing')
      .until(function () { return X.rowSub('Remote testing') === 'Turns itself off after 4, 8 or 12 hours'; }, 'off')
      .until(function () { return !mark(); }, 'the antenna went')
      .back()
      .ok(function () { return X.rowSub('Remote testing') === 'Claude tests this Kindle from your computer'; }, 'the Self-test page says it is off')
      // the switch on the Self-test page itself: asks, on, off
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .tap('Cancel')
      .noOverlay()
      .api('GET', '/api/lab', null, function (d) { return d.on === false || 'Cancel turned it on'; })
      .ok(function () { return X.title() === 'Self-test'; }, 'the switch didn’t open the Remote testing page')
      .tap('switch Remote testing')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || ''); }, 'on, from the Self-test page')
      .until(mark, 'the antenna by the clock')
      .tap('switch Remote testing')
      .until(function () { return X.rowSub('Remote testing') === 'Claude tests this Kindle from your computer'; }, 'off again, no question asked')
      .api('GET', '/api/lab', null, function (d) { return d.on === false || 'still on'; })
      .api('POST', '/api/claude/unpair', {})
      ['do']('the bridge as it was', function () { KOS.settings.apply({ claude: { bridge: bridge } }); })
      .api('POST', '/api/settings', { claude: { bridge: bridge } }, function () { return true; });
  }, { timeout: 180000 });

  // The owner, 28 Dec 2026: four hours ended in the middle of a night's tests ("We might have to up
  // the time from 4 hours"), and then "add an option for 8 hours too". Four stays what it is when
  // nothing is chosen; a long evening is eight, a night is twelve.
  T('Remote testing for longer: twelve hours or eight chosen in the question, and the row says until when; off and on again it is four; Back on the question leaves it off and puts the switch back; the kernel takes no other number of hours', function (t) {
    var bridge = KOS.settings.get('claude.bridge', '');
    function sw() { return ST.find('switch Remote testing'); }
    function swOn() { var s = sw(); return !!(s && U.hasClass(s, 'on')); }
    function hoursLeft(d) { return (d.until - Date.now()) / 3600000; }
    t.api('POST', '/api/lab', { on: false })
      .api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, st) { return st === 200 || st; })
      ['do']('the shell knows the bridge', function () { KOS.settings.apply({ claude: { bridge: ST.fixtures } }); })
      .launch('selftest').tap('Remote testing')
      .until(function () { return X.title() === 'Remote testing' && X.rowSub(ST.fixtures.replace(/^https?:\/\//, '')) === 'Connected' ? true : X.title(); }, 'its page, paired')
      // twelve hours
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .tap('12 hours')
      .ok(function () { return askSeg() === '4 hours | 8 hours | 12 hours*' ? true : askSeg(); }, 'twelve is chosen, four is not')
      .ok(askGaps, 'the choice still stands as it did')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || '') ? true : X.rowSub('Remote testing'); }, 'on until a time')
      .api('GET', '/api/lab', null, function (d) { var left = hoursLeft(d); return d.on === true && d.hours === 12 && left > 11.9 && left <= 12 ? true : JSON.stringify(d); })
      .ok(function () {
        var want = 'On until ' + KOS.time.clock(KOS.time.of(+KOS.settings.get('lab.until', 0)));
        return X.rowSub('Remote testing') === want && Math.abs(+KOS.settings.get('lab.until', 0) - Date.now() - 12 * 3600000) < 60000 ? true : X.rowSub('Remote testing') + ', wanted ' + want;
      }, 'the row says the hour twelve hours from now, and the shell knows it')
      // off, and on again: four hours, as always when nothing is chosen
      .tap('switch Remote testing')
      .until(function () { return X.rowSub('Remote testing') === 'Turns itself off after 4, 8 or 12 hours' ? true : X.rowSub('Remote testing'); }, 'off')
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .ok(function () { return askSeg() === '4 hours* | 8 hours | 12 hours' ? true : askSeg(); }, 'the question offers four again: twelve was not kept')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || '') ? true : X.rowSub('Remote testing'); }, 'on again')
      .api('GET', '/api/lab', null, function (d) { var left = hoursLeft(d); return d.on === true && d.hours === 4 && left > 3.9 && left <= 4 ? true : JSON.stringify(d); })
      .tap('switch Remote testing')
      .until(function () { return X.rowSub('Remote testing') === 'Turns itself off after 4, 8 or 12 hours' ? true : X.rowSub('Remote testing'); }, 'off again')
      // eight hours, the one in the middle
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .tap('8 hours')
      .ok(function () { return askSeg() === '4 hours | 8 hours* | 12 hours' ? true : askSeg(); }, 'eight is chosen, and only eight')
      .ok(askGaps, 'the choice stands as it did, with the middle one on')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || '') ? true : X.rowSub('Remote testing'); }, 'on for eight hours')
      .api('GET', '/api/lab', null, function (d) { var left = hoursLeft(d); return d.on === true && d.hours === 8 && left > 7.9 && left <= 8 ? true : JSON.stringify(d); })
      .ok(function () {
        var want = 'On until ' + KOS.time.clock(KOS.time.of(+KOS.settings.get('lab.until', 0)));
        return X.rowSub('Remote testing') === want && Math.abs(+KOS.settings.get('lab.until', 0) - Date.now() - 8 * 3600000) < 60000 ? true : X.rowSub('Remote testing') + ', wanted ' + want;
      }, 'the row says the hour eight hours from now, and the shell knows it')
      .tap('switch Remote testing')
      .until(function () { return X.rowSub('Remote testing') === 'Turns itself off after 4, 8 or 12 hours' ? true : X.rowSub('Remote testing'); }, 'off after the eight')
      // Back on the question is a no: nothing is on, and the switch does not stand on
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .tap('12 hours')
      .back()
      .noOverlay()
      .wait(400)
      .ok(function () { return X.title() === 'Remote testing' ? true : 'Back left the page: ' + X.title(); }, 'Back closed the question, not the page')
      .ok(function () { return !swOn() ? true : 'the switch stands on while nothing is on'; }, 'the switch is put back')
      .api('GET', '/api/lab', null, function (d) { return d.on === false ? true : 'Back turned it on: ' + JSON.stringify(d); })
      // the same on the Self-test page's own switch
      .back()
      .until(function () { return X.title() === 'Self-test' ? true : X.title(); }, 'the Self-test page')
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .back()
      .noOverlay()
      .wait(400)
      .ok(function () { return !swOn() && X.title() === 'Self-test' ? true : X.title() + ', switch on: ' + swOn(); }, 'there too: Back is a no, and the switch says so')
      // twelve from there, and the row says until when
      .tap('switch Remote testing')
      .tap('12 hours')
      .tap('Turn on')
      .until(function () { return /^On until \d/.test(X.rowSub('Remote testing') || '') ? true : X.rowSub('Remote testing'); }, 'on for a night, from the Self-test page')
      .api('GET', '/api/lab', null, function (d) { return d.on === true && d.hours === 12 ? true : JSON.stringify(d); })
      .api('POST', '/api/lab', { on: false }, function (d) { return d.on === false && d.hours === 4 ? true : JSON.stringify(d); })
      // the kernel takes four, eight or twelve, and nothing else
      .api('POST', '/api/lab', { on: true, hours: 24 }, function (d, st, err) { return st === 409 && /4, 8 or 12 hours/.test(err && err.message || '') ? true : st + ' ' + JSON.stringify(d); })
      .api('POST', '/api/lab', { on: true, hours: 5 }, function (d, st) { return st === 409 ? true : st + ' ' + JSON.stringify(d); })
      .api('POST', '/api/lab', { on: true, hours: 9 }, function (d, st) { return st === 409 ? true : st + ' ' + JSON.stringify(d); })
      .api('GET', '/api/lab', null, function (d) { return d.on === false ? true : 'a refused number of hours turned it on'; })
      .api('POST', '/api/claude/unpair', {})
      ['do']('the bridge as it was', function () { KOS.settings.apply({ claude: { bridge: bridge } }); })
      .api('POST', '/api/settings', { claude: { bridge: bridge } }, function () { return true; });
  }, { timeout: 120000 });

  // The four hours end with nobody near. Both pages were drawn once and never
  // looked again: the switch stayed on, so the first tap "turned off" what was
  // off already and only the second asked (the owner, 26 Dec 2026: "I have to
  // turn it off and on each time").
  T('Remote testing ends by itself: the row and its switch go off untouched, on both pages, and one tap asks again', function (t) {
    var bridge = KOS.settings.get('claude.bridge', '');
    var OFF = 'Claude tests this Kindle from your computer', OFF2 = 'Turns itself off after 4, 8 or 12 hours';
    function sub() { return X.rowSub('Remote testing') || ''; }
    function isOn() { return /^On until \d/.test(sub()) && X.swOn('Remote testing'); }
    function turnOn(why) {
      return t.tap('switch Remote testing')
        .see('Turn on remote testing?')
        .tap('Turn on')
        .until(isOn, why)
        .until(mark, 'the antenna by the clock');
    }
    function ends() { return t.kernel('lab-ends', { 'in': 300 }); }
    t.api('POST', '/api/lab', { on: false })
      .api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, st) { return st === 200 || st; })
      ['do']('the shell knows the bridge', function () { KOS.settings.apply({ claude: { bridge: ST.fixtures } }); })
      .launch('selftest')
      .ok(function () { return sub() === OFF && !X.swOn('Remote testing'); }, 'off to begin with');
    // on the Self-test page
    turnOn('on, from the Self-test page');
    ends()
      .until(function () { return sub() === OFF; }, 'the row says it is off, untouched', 9000)
      .ok(function () { return !X.swOn('Remote testing'); }, 'its switch went off by itself')
      .until(function () { return !mark(); }, 'the antenna went')
      .api('GET', '/api/lab', null, function (d) { return d.on === false && d.until === 0 || JSON.stringify(d); })
      .ok(function () { return X.title() === 'Self-test' && !KOS.ui.hasOverlay(); }, 'nothing else moved');
    // ONE tap asks: before, it only turned the stale switch off
    turnOn('one tap asked, and it is on again');
    // the Kindle slept through the kernel's word: the page's own copy runs
    // out, and the minute brings it
    t['do']('the page’s copy ends in a moment, with no word from the kernel', function () { KOS.settings.apply({ lab: { on: true, until: Date.now() + 300 } }); })
      .ok(isOn, 'still on: it has not ended yet')
      .wait(500)
      ['do']('the minute comes round', function () { var o = KOS.time.offsetMs; KOS.time.set(o + 60000); KOS.time.set(o); })
      .until(function () { return sub() === OFF && !X.swOn('Remote testing'); }, 'off at the next minute, untouched')
      .until(function () { return !mark(); }, 'the antenna went too');
    turnOn('one tap asked again');
    // a second "on" while it is on moves the end: the line follows
    t['do']('its end moves', function () { KOS.settings.apply({ lab: { on: true, until: new Date(2031, 0, 1, 7, 5).getTime() - KOS.time.offsetMs } }); })
      .until(function () { return sub() === 'On until ' + KOS.time.clock(new Date(2031, 0, 1, 7, 5)); }, 'the row shows the new end')
      // (and the kernel's own word puts the true end back)
      .api('POST', '/api/lab', { on: true }, function (d) { return d.on === true || JSON.stringify(d); })
      .until(function () { return sub() === 'On until ' + KOS.time.clock(KOS.time.of(+KOS.settings.get('lab.until', 0))) && +KOS.settings.get('lab.until', 0) < Date.now() + 4 * 3600000 + 1000; }, 'the true end again')
      // on the Remote testing page
      .tap('Remote testing')
      .until(function () { return X.title() === 'Remote testing'; }, 'its page opens')
      .until(isOn, 'on, on its own page');
    ends()
      .until(function () { return sub() === OFF2; }, 'the row says it is off, untouched', 9000)
      .ok(function () { return !X.swOn('Remote testing'); }, 'its switch went off by itself')
      .until(function () { return X.rowSub(ST.fixtures.replace(/^https?:\/\//, '')) === 'Connected'; }, 'the bridge: paired, no longer waiting')
      .until(function () { return !mark(); }, 'the antenna went');
    turnOn('one tap asked, on its own page');
    // back on the Self-test page while it ends: that page was under the other
    ends()
      .until(function () { return sub() === OFF2 && !X.swOn('Remote testing'); }, 'off again, untouched', 9000)
      .back()
      .until(function () { return X.title() === 'Self-test'; }, 'back')
      .ok(function () { return sub() === OFF && !X.swOn('Remote testing'); }, 'the Self-test page says it is off')
      // closed, it listens no more (nothing left behind by the page)
      ['do']('home', function () { KOS.shell.home(); })
      .api('POST', '/api/lab', { on: false })
      .api('POST', '/api/claude/unpair', {})
      ['do']('the bridge as it was', function () { KOS.settings.apply({ claude: { bridge: bridge } }); })
      .api('POST', '/api/settings', { claude: { bridge: bridge } }, function () { return true; });
  }, { timeout: 120000 });
  // (the two belong together: the first makes the page a day old, the runner loads it anew before the second)
  T('A run begins with nothing of another one: what an old run left at the same address is thrown away, its own place is kept', function (t) {
    function store(state) {
      var m = { 'kos.kv.pet.state': '1' }, cleared = 0;
      if (state !== null) m['kos.selftest.state'] = state;
      return { getItem: function (k) { return m.hasOwnProperty(k) ? m[k] : null; }, clear: function () { m = {}; cleared++; }, cleared: function () { return cleared; } };
    }
    function after(state) { var s = store(state); window.KOS_SELFTEST.fresh(s, 'run-now'); return s.cleared() + ' ' + s.getItem('kos.kv.pet.state'); }
    t.ok(function () { return after(JSON.stringify({ run: 'run-old', idx: 36, results: [1, 2] })) === '1 null'; }, 'another run\u2019s place, and all it kept, is gone')
      .ok(function () { return after(JSON.stringify({ idx: 36, results: [] })) === '1 null'; }, 'one without a name too')
      .ok(function () { return after(null) === '1 null'; }, 'nothing of a run, but other things: gone')
      .ok(function () { return after('{') === '1 null'; }, 'a broken one')
      .ok(function () { return after(JSON.stringify({ run: 'run-now', idx: 3, results: [] })) === '0 1'; }, 'this run\u2019s own is kept, over a new page')
      .ok(function () { return /^run-\w+$/.test(window.KOS_SELFTEST.run) || window.KOS_SELFTEST.run; }, 'this run has a name')
      .ok(function () { return ST.state.run === window.KOS_SELFTEST.run && JSON.parse(localStorage.getItem('kos.selftest.state')).run === window.KOS_SELFTEST.run; }, 'and its place is kept under it');
  });

  T('A run that goes over midnight: the page grows a day old', function (t) {
    t['do']('it was loaded yesterday', function () {
      window.KOS_BEFORE_MIDNIGHT = true;
      localStorage.setItem('kos.selftest.nights', String(ST.nights()));
      ST.born = '2000-1-1';
    });
  });
  T('And the next test begins on a new page, with nothing lost of the run', function (t) {
    t.ok(function () {
      var was = localStorage.getItem('kos.selftest.nights');
      if (was === null) return true; // (run alone: there was no night)
      localStorage.removeItem('kos.selftest.nights');
      if (window.KOS_BEFORE_MIDNIGHT) return 'the page is the old one';
      if (ST.born === '2000-1-1') return 'it is a day old still';
      return ST.nights() === +was + 1 || ST.nights() + ' nights, ' + was + ' before it';
    }, 'a new page');
  });

  T('A long run: each list shows its first 20 tests, then “Show all”', function (t) {
    var tests = [], i, at = Date.now() - 60000;
    for (i = 1; i <= 23; i++) tests.push({ suite: 'Gamma', name: 'Broken ' + i, state: 'fail', detail: i === 2 ? new Array(400).join('never tested, ') : 'no ' + i });
    for (i = 1; i <= 45; i++) tests.push({ suite: 'Delta', name: 'Waiting ' + i, state: 'notrun', detail: '' });
    tests.push({ suite: 'Delta', name: 'Fine', state: 'pass', detail: '' });
    function rows(title) {
      var sec = null, all = ST.layer().querySelectorAll('.section-title'), j;
      for (j = 0; j < all.length; j++) if (all[j].textContent === title) sec = all[j];
      var l = sec && sec.nextSibling;
      return l ? l.querySelectorAll('.row') : [];
    }
    forget(t)
      .api('PUT', '/api/kv/selftest/last', { at: at, ms: 60000, version: KOS.version, sim: true, tests: tests }, function () { return true; })
      .launch('selftest')
      .see('23 failures')
      .ok(function () { var r = rows('Failed'); return r.length === 21 && X.rowSub('Broken 20') === 'Gamma · no 20' && X.rowSub('Broken 21') === null || r.length + ' rows'; }, 'Failed: 20 tests and a Show all row')
      .ok(function () { var s = X.rowSub('Broken 2'); return s.length < 300 && / never\u2026 \(the report has it all\)$| tested,\u2026 \(the report has it all\)$/.test(s) || s.length + ': ' + s.slice(-60); }, 'a detail as long as four screens is cut, at a word')
      .ok(function () { return rows('Skipped or not run').length === 21 || rows('Skipped or not run').length + ' rows'; }, 'not run: 20 and a Show all row')
      .see('Show all 23')
      .see('Show all 45')
      .tap('Show all 23')
      .ok(function () { return rows('Failed').length === 23 && X.rowSub('Broken 23') !== null || rows('Failed').length + ' rows'; }, 'all 23 failures, the Show all row gone')
      .ok(function () { return rows('Skipped or not run').length === 21; }, 'the other list still short')
      .tap('Show all 45')
      .ok(function () { return rows('Skipped or not run').length === 45; }, 'all 45 not run')
      .back();
    forget(t);
  });
  // (The Kindle's errors carry no line and no stack. Its browser measured a space at a
  // line's end as null, the look at a screen threw at it, and nothing said in which of
  // its checks: two evenings, 27 Dec 2026. The fault itself is mended in kos.js.)
  T('The look at a screen that throws says which of its checks was at work: played with the Kindle’s own null for a space where a line ends', function (t) {
    var real = Range.prototype.getBoundingClientRect, thrown = '', part = '';
    // one look at a line that breaks at its dot; the line is taken away again whatever happens
    function look(asKindle) {
      var box = document.createElement('div');
      box.style.cssText = 'position:absolute;left:0;top:40px;width:60px;font-size:16px';
      box.innerHTML = '<span>aaaaaaaa \u00B7 bbbbbbbbbbbb</span>';
      document.body.appendChild(box);
      thrown = '';
      if (asKindle) Range.prototype.getBoundingClientRect = function () { var b = real.call(this); return b && b.width ? b : null; };
      try { window.KOS_REACH(); } catch (e) { thrown = e.message || String(e); } finally {
        Range.prototype.getBoundingClientRect = real;
        document.body.removeChild(box);
      }
      part = window.KOS_REACH.part;
    }
    t.home()
      ['do']('a line that breaks at its dot, in a browser that measures as the Kindle’s did', function () { look(true); })
      .ok(function () { return !!thrown || 'the look did not throw: this test no longer plays the fault'; }, 'such a browser makes the look throw')
      .ok(function () { return part === 'the dots' || 'it says “' + part + '”'; }, 'and it says it was looking at the dots')
      ['do']('the same line as KindleOS measures it', function () { look(false); })
      .ok(function () { return !thrown || thrown; }, 'with the mend it throws nothing')
      .ok(function () { return part === '' || 'it still says “' + part + '”'; }, 'and no check is named after a look that ended');
  });
  // (31 Dec 2026: "OK" of one dialog and "Cancel" of the one over it "stood -90 px apart", when a look
  // happened to fall while three were open.)
  T('The look at a screen: two keys with no room between them are found, also in a dialog; those of two dialogs one over another are no such pair', function (t) {
    function said() { return window.KOS_REACH().filter(function (x) { return /px apart$/.test(x); }).join(' '); }
    var a = null, b = null;
    t.home()
      ['do']('two dialogs, one over another', function () { KOS.ui.confirm('ST one', 'x', 'OK', function () {}); KOS.ui.confirm('ST two', 'y', 'OK', function () {}); })
      .ok(function () { return document.querySelectorAll('#overlay .dialog').length === 2; }, 'both are there')
      .ok(function () { return said() === '' || said(); }, 'and nothing is said about their keys')
      ['do']('a key on the frame of another, in the upper one', function () {
        var row = document.querySelector('#overlay').lastChild.querySelector('.btn-row');
        a = document.createElement('div');
        a.innerHTML = '<button class="btn block">ST above</button>';
        b = document.createElement('div');
        b.innerHTML = '<button class="btn block">ST below</button>';
        row.parentNode.insertBefore(a, row);
        row.parentNode.insertBefore(b, row);
        a.firstChild.style.margin = b.firstChild.style.margin = '0';
      })
      .ok(function () { return /ST above.*ST below/.test(said()) || 'it says “' + said() + '”'; }, 'they are found')
      ['do']('they go', function () { a.parentNode.removeChild(a); b.parentNode.removeChild(b); })
      .ok(function () { return said() === '' || said(); }, 'nothing left to say')
      .back().back();
  });

  // Off the screen's left, in one turn, so that the look itself doesn't find them
  T('The look at a screen: a text cut in its last line is found, at every size; a whole one of one to nine lines is not', function (t) {
    t.home().step('texts of many sizes, whole and cut', function (done) {
      var d = document.createElement('div'), wrong = [], many = 0, n, f, whole;
      d.style.cssText = 'position:absolute;left:-3000px;top:0;width:300px;overflow:hidden;white-space:nowrap;line-height:1.35';
      document.body.appendChild(d);
      for (f = 21; f < 60; f += 1.7) for (n = 1; n < 10; n++) {
        d.style.fontSize = f + 'px';
        d.style.height = 'auto';
        d.innerHTML = new Array(n + 1).join('a gypsy<br>').slice(0, -4);
        whole = d.clientHeight;
        if (ST.cutBy(d)) wrong.push(n + ' whole lines of ' + f.toFixed(1) + ' px: ' + ST.cutBy(d).toFixed(1));
        d.style.height = Math.round(whole - 0.3 * f) + 'px';
        if (!ST.cutBy(d)) wrong.push(n + ' lines of ' + f.toFixed(1) + ' px, the last one cut: not found');
        many++;
      }
      document.body.removeChild(d);
      done(wrong.length ? wrong.length + ' of ' + many + ' are judged wrongly: ' + wrong.slice(0, 5).join('; ') : null);
    });
  });

  // The Kindle's whole run of 28 Dec 2026: 28 tests were ended at their limit in the middle of their
  // work. Four tests are run inside this one. Their times are long enough for the Kindle, where a step
  // costs a second and more of looking at the screen before it begins (with limits of 400 ms this
  // very test fell there the first time: not one step had ended when the limit came).
  // Found 28 Dec 2026: a check written "n === 60 || n" answered 30, the runner took every answer
  // that was no string for a yes, and the check passed whatever the page showed. An until with it
  // never waited: a test of the diary tapped a button a second time before the first tap's answer.
  T('What a check answers: true is yes, a string says what is wrong, and anything else (a number, a list, an element, an object) is no and is shown; an until waits while it gets one', function (t) {
    var r = {}, n = 30;
    function play(name, fn) {
      return t.step('a test whose check answers ' + name, function (done) { ST.runInside(name, fn, { timeout: 8000 }, function (x) { r[name] = x; done(); }); });
    }
    function got(name, state, detail) {
      return function () {
        var x = r[name];
        return x.state === state && (detail instanceof RegExp ? detail.test(x.detail) : x.detail === detail) ? true : x.state + ': ' + x.detail;
      };
    }
    play('true', function (x) { x.ok(function () { return true; }, 'yes').until(function () { return true; }, 'yes at once'); });
    play('a number', function (x) { x.ok(function () { return n === 60 || n; }, 'sixty cards'); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('a list', function (x) { x.ok(function () { return [].length === 2 || ['Notes']; }, 'two tiles'); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('an element', function (x) { x.ok(function () { return document.body; }, 'the body'); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('an object', function (x) { x.ok(function () { return { n: 1 }; }, 'an object'); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('nothing', function (x) { x.ok(function () { return 0; }, 'zero'); });
    play('a string', function (x) { x.ok(function () { return 'only thirty'; }, 'sixty cards'); });
    t['do']('thirty now, sixty in 0.7 s', function () { n = 30; setTimeout(function () { n = 60; }, 700); });
    play('a number, then true', function (x) { x.until(function () { return n === 60 || n; }, 'sixty cards', 4000); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('a number for ever', function (x) { x.until(function () { return 30; }, 'sixty cards', 600); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    play('a list for ever', function (x) { x.until(function () { return ['Notes']; }, 'two tiles', 600); }); // selftest-lint: ok (what the runner makes of such an answer is what is tested)
    t.ok(got('true', 'pass', ''), 'true passes')
      .ok(got('a number', 'fail', 'sixty cards: 30'), 'a number is no, and is shown')
      .ok(got('a list', 'fail', 'two tiles: ["Notes"]'), 'a list is no, and is shown')
      .ok(got('an element', 'fail', 'the body: an element <body>, where true or a reason was wanted'), 'an element is no')
      .ok(got('an object', 'fail', 'an object: {"n":1}'), 'an object is no, and is shown')
      .ok(got('nothing', 'fail', 'zero'), 'nothing is no, as it was')
      .ok(got('a string', 'fail', 'sixty cards: only thirty'), 'a string says what is wrong, as it did')
      .ok(got('a number, then true', 'pass', ''), 'an until with a number goes on when true comes')
      .ok(function () { return r['a number, then true'].ms >= 600 ? true : 'it went on after ' + r['a number, then true'].ms + ' ms, while the number was still thirty'; }, 'and not before')
      .ok(got('a number for ever', 'fail', 'sixty cards (30)'), 'an until that only ever gets a number fails, with the number')
      .ok(got('a list for ever', 'fail', 'two tiles (["Notes"])'), 'and one that only ever gets a list, with the list');
  });

  T('A test’s time limit: one that is slow but getting on is given more, one that stands still fails, and none goes on for ever', function (t) {
    var slow = null, stuck = null, hung = null, endless = null;
    function steps(n, ms) { return function (x) { for (var i = 0; i < n; i++) x.wait(ms); }; }
    t.step('six steps of a second, with four seconds to do them in', function (done) {
      ST.runInside('slow', steps(6, 1000), { timeout: 4000 }, function (r) { slow = r; done(); });
    }).ok(function () { return slow.state === 'pass' || slow.state + ': ' + slow.detail; }, 'it is not ended in the middle')
      .ok(function () { return /^took \d+ s, more than its 4 s, and never stood still/.test(slow.detail) || slow.detail || 'no note'; }, 'and its notes say that it needed more')
      .step('one that does a little and then waits for something that never comes', function (done) {
        ST.runInside('stuck', function (x) { x.wait(50).wait(50).step('the step that never ends', function () {}); }, { timeout: 4000 }, function (r) { stuck = r; done(); });
      })
      .ok(function () { return stuck.state === 'fail' && /^stood still for 4 s, after 4 s of work, at: the step that never ends/.test(stuck.detail) || stuck.state + ': ' + stuck.detail; }, 'it fails, with the step it stood at')
      .ok(function () { return stuck.ms < 13000 || stuck.ms + ' ms'; }, 'one more look later, not five')
      .step('one that never moves at all', function (done) {
        ST.runInside('hung', function (x) { x.step('the first step, which never ends', function () {}); }, { timeout: 1000 }, function (r) { hung = r; done(); });
      })
      .ok(function () { return hung.state === 'fail' && /^took longer than 1 s, at: the first step, which never ends/.test(hung.detail) && hung.ms < 5000 || hung.state + ': ' + hung.detail + ' (' + hung.ms + ' ms)'; }, 'it fails at its limit, as it always did')
      .step('and one that gets on for ever', function (done) {
        ST.runInside('endless', steps(300, 100), { timeout: 2000 }, function (r) { endless = r; done(); });
      })
      .ok(function () { return endless.state === 'fail' && /^took longer than 10 s and was still getting on, at: wait 100/.test(endless.detail) || endless.state + ': ' + endless.detail; }, 'five times its limit is the end');
  });

  // ------------------------------------------------------------ on show
  // The question before Remote testing, with eight hours chosen, held as it is for the Kindle's
  // own picture (rule 14). 98-onshow.js makes the tests of it, in three looks, and only in a run
  // the lab is watching: [how to get there, what follows the picture].
  ST.shows = ST.shows || {};
  ST.shows.labAsk = [function (t) {
    ST.shows.labBridge = KOS.settings.get('claude.bridge', '');
    return t.api('POST', '/api/lab', { on: false })
      .api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, st) { return st === 200 || st; })
      ['do']('the shell knows the bridge', function () { KOS.settings.apply({ claude: { bridge: ST.fixtures } }); })
      .launch('selftest').tap('Remote testing')
      .until(function () { return X.title() === 'Remote testing' ? true : X.title(); }, 'its page')
      .tap('switch Remote testing')
      .see('Turn on remote testing?')
      .tap('8 hours')
      .ok(function () { return askSeg() === '4 hours | 8 hours* | 12 hours' ? true : askSeg(); }, 'eight is chosen');
  }, function (t) {
    var bridge = ST.shows.labBridge;
    return t.tap('Cancel')
      .noOverlay()
      .api('GET', '/api/lab', null, function (d) { return d.on === false ? true : 'Cancel turned it on: ' + JSON.stringify(d); })
      .api('POST', '/api/claude/unpair', {})
      ['do']('the bridge as it was', function () { KOS.settings.apply({ claude: { bridge: bridge } }); })
      .api('POST', '/api/settings', { claude: { bridge: bridge } }, function () { return true; });
  }];
})();

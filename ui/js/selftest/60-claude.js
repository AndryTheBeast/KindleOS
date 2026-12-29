/* Claude: pairing with kosbridge, the chat, sessions, approvals, tasks for a
 * project, and every KindleOS tool Claude can call (claudetools.js), each
 * driven through the real path: a chat message makes the fake kosbridge call
 * the tool, the Kindle answers it (asking first for a change), and the test
 * checks what was saved and what the bridge was told.
 *
 * The fake kosbridge (kernel/selftest_fixtures.go): pair code 246810; "task"
 * in a message calls list_tasks then add_task; "calls: [...]" calls exactly
 * those tools; approvals a1 (then a2 after Allow); delegated tasks finish
 * after 700 ms.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var B = '/api/claude/b';
  var CODE = '246810';
  var T = function (name, fn, o) { ST.test('Claude', name, fn, o); };
  var S = { t0: 0, ai: 0, snap: null, flashes: 0, black: 0 };

  // every full refresh the app asks for (a new approval, a confirm dialog):
  // a clean one, without the black flash (KOS.screen.clean, 2026-12-21);
  // black counts the flashes, which only the person asks for
  var clean = KOS.screen.clean, flash = KOS.screen.flash;
  KOS.screen.clean = function () { S.flashes++; return clean.apply(this, arguments); };
  KOS.screen.flash = function () { S.black++; return flash.apply(this, arguments); };

  // ------------------------------------------------------------ helpers

  // a control on screen (ST.find; spelled so the ES5 check doesn't take it for Array#find)
  function el(target) { return ST['find'](target); }

  function now() { return KOS.time.now(); }
  // (from one day all through a test: a run goes over midnight now and then)
  function ymd(n) { var d = S.day || now(); return U.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + (n || 0))); }
  function dayWords(n) {
    return ST.dateLong(U.parseYmd(ymd(n))) + (n === 0 ? ' (today)' : n === 1 ? ' (tomorrow)' : '');
  }
  function hm(s) { var p = s.split(':'); return KOS.time.clock(new Date(2000, 0, 1, +p[0], +p[1])); }
  function rep(ch, n) { var s = ''; while (s.length < n) s += ch; return s; }

  function sendBtn() { return document.querySelector('#view .composer .c-send button'); }
  // an icon as the browser writes it back (innerHTML), to compare with a button's
  function iconHtml(name) { var d = document.createElement('div'); d.innerHTML = KOS.icon(name); return d.innerHTML; }
  function busyIcon() { var b = sendBtn(); return !!b && b.innerHTML === iconHtml('stop'); }
  function subtitle() { var s = document.querySelector('#view .page .bar-t small'); return s ? s.textContent : ''; }
  function chatMsgs(cls) {
    var out = [], all = document.querySelectorAll('#view .cl-pane .msg' + (cls ? '.' + cls : ''));
    for (var i = 0; i < all.length; i++) if (!/(^| )hidden( |$)/.test(all[i].className)) out.push(all[i]);
    return out;
  }
  function partial() {
    var all = document.querySelectorAll('#view .cl-pane .msg.ai');
    var last = all[all.length - 1];
    return last && !/hidden/.test(last.className) && last.querySelector('.cl-typing') ? last : null;
  }
  function lastAi() { var l = chatMsgs('ai'); return l[l.length - 1] || null; }
  // the text of each piece, apart (textContent runs "You" into the message;
  // innerText would add the CSS capitals)
  function words(el) {
    var out = [];
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) out.push(c.nodeValue);
        else if (c.nodeType === 1) walk(c);
      }
    })(el || document.createElement('div'));
    return ST.norm(out.join(' '));
  }
  function dialogRows() {
    var out = {}, box = document.querySelector('#overlay .cl-ask');
    if (!box) return null;
    var tr = box.querySelectorAll('tr');
    for (var i = 0; i < tr.length; i++) out[ST.norm(tr[i].firstChild.textContent)] = ST.norm(tr[i].lastChild.textContent);
    var pv = box.querySelector('.cl-prev');
    out._preview = pv ? pv.textContent : null;
    out._title = ST.norm(box.querySelector('h2').textContent);
    return out;
  }
  function toastSince(re, since) {
    for (var i = ST.toasts.length - 1; i >= 0; i--) {
      if (ST.toasts[i].at < since) break;
      if (re.test(ST.toasts[i].text)) return true;
    }
    return false;
  }
  function find(list, fn) { for (var i = 0; i < list.length; i++) if (fn(list[i])) return list[i]; return null; }
  function itemsHave(list, fn) { return list instanceof Array && !!find(list, fn); }

  // pairing without the Connect page (tests that aren't about pairing)
  function paired(t) {
    return t.step('paired with the fake kosbridge', function (done) {
      KOS.get('/api/claude/status', function (err, st) {
        if (!err && st && st.paired && st.bridge === ST.fixtures) return done();
        KOS.post('/api/claude/pair', { address: ST.fixtures, code: CODE }, function (e) { done(e ? 'pairing: ' + e.message : null); });
      });
    });
  }
  // the bridge as the computer would leave it: nothing running, an empty chat,
  // and Claude allowed to use the KindleOS tools (Away has its own test)
  function fresh(t) {
    S.day = now();
    return paired(t).step('a fresh chat on the bridge', function (done) {
      KOS.post(B + '/chat/stop', {}, function () {
        KOS.post(B + '/chat/new', {}, function (e) {
          S.ai = 0;
          if (KOS.settings.get('claude.tools') === false) KOS.settings.set('claude.tools', true);
          done(e ? 'new chat: ' + e.message : null);
        });
      });
    });
  }
  function open(t, params) {
    return t.launch('claude', params).until(function () { return /^selftest-pc/.test(subtitle()); }, 'Claude shows the computer (selftest-pc)', 10000);
  }
  // types a message and sends it with the Send button
  function say(t, text) {
    return t['do']('remember the time and the answers so far', function () { S.t0 = Date.now() - 20; S.ai = chatMsgs('ai').length; S.flashes = 0; S.black = 0; })
      .type('Message Claude…', text)
      .tap('Send');
  }
  function calls(t, list) { return say(t, 'calls: ' + JSON.stringify(list)); }
  // waits for Claude's next answer (and the end of "thinking")
  function reply(t, re) {
    return t.step('Claude answers ' + re, function (done) {
      var end = Date.now() + 20000;
      (function poll() {
        var m = lastAi();
        if (chatMsgs('ai').length > S.ai && !busyIcon() && !/thinking/.test(subtitle()) && m && re.test(words(m))) return done();
        if (Date.now() > end) return done('Claude answers ' + re + ' (the last answer: ' + (m ? JSON.stringify(words(m)) : 'none') + ')');
        setTimeout(poll, 120);
      })();
    });
  }
  // the answers the fake bridge got from the Kindle since the message was
  // sent, by the call's number (1, 2, ...): check(answers) → true or a message
  function answers(t, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var by = {}, n = 0;
      U.each(r.data || [], function (e) {
        if (e.kind !== 'answer' || e.at < S.t0) return;
        var m = /-(\d+)$/.exec(e.id || '');
        if (m) { by[m[1]] = e; n++; }
      });
      by.count = n;
      return check(by);
    });
  }
  function logSince(t, kind, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = [];
      U.each(r.data || [], function (e) { if (e.kind === kind && e.at >= S.t0) l.push(e); });
      return check(l);
    });
  }
  function ans(a, ok, re) {
    if (!a) return 'no answer';
    if (a.ok !== ok) return 'ok is ' + a.ok + ': ' + a.text;
    if (re && !re.test(a.text)) return 'unexpected answer: ' + a.text;
    return true;
  }
  // every answer is checked: specs = {1: [ok, /text/], 2: ...}
  function allAnswers(t, specs) {
    return answers(t, function (by) {
      var want = 0;
      for (var k in specs) {
        if (!specs.hasOwnProperty(k)) continue;
        want++;
        var r = ans(by[k], specs[k][0], specs[k][1]);
        if (r !== true) return 'call ' + k + ': ' + r;
        if (specs[k][2] !== undefined && by[k].done !== specs[k][2]) return 'call ' + k + ': its line for the chat is ' + JSON.stringify(by[k].done);
      }
      return by.count === want ? true : by.count + ' answers, expected ' + want;
    });
  }
  function noDialog(t) { return t.ok(function () { return !document.querySelector('#overlay .cl-ask'); }, 'nothing was asked on the Kindle'); }
  function dialog(t, title, rows, preview) {
    return t.until(function () { var d = dialogRows(); return d && d._title === title; }, 'the Kindle asks “' + title + '”', 10000)
      .ok(function () {
        var d = dialogRows();
        for (var k in rows) if (rows.hasOwnProperty(k) && d[k] !== rows[k]) throw new Error(k + ' shows ' + JSON.stringify(d[k]) + ', expected ' + JSON.stringify(rows[k]));
        var n = 0;
        for (var j in d) if (d.hasOwnProperty(j) && j.charAt(0) !== '_') n++;
        var m = 0;
        for (var x in rows) if (rows.hasOwnProperty(x)) m++;
        if (n !== m) throw new Error(n + ' rows, expected ' + m + ': ' + JSON.stringify(d));
        if (preview !== undefined && d._preview !== preview) throw new Error('the preview shows ' + JSON.stringify(d._preview));
        return true;
      }, 'the dialog shows exactly what will change');
  }

  // the data Claude's tools read (kept as it was before this suite, put back at the end)
  var KEYS = [['todo', 'items'], ['todo', 'lists'], ['notes', 'items'], ['calendar', 'events']];
  function base() {
    var ms = Date.now();
    return {
      'todo/items': [
        { id: 'st-t1', text: 'Water the plants', done: false, due: ymd(0), priority: 2, list: 'Personal', notes: 'The ferns\ntwice', created: ms },
        { id: 'st-t2', text: 'File the taxes', done: false, due: ymd(-2), priority: 0, list: 'Work', notes: '', created: ms },
        { id: 'st-t3', text: 'Old chore', done: true, doneAt: ymd(-1), due: '', priority: 0, list: 'Work', notes: '', created: ms }
      ],
      'todo/lists': ['Personal', 'Work'],
      'notes/items': [
        { id: 'st-n1', title: 'Recipes', body: 'Pancakes\nFlour, eggs, milk', pinned: true, tags: [], created: ms - 86400000, updated: ms - 3600000 },
        { id: 'st-n2', title: 'Ideas', body: 'Cook from [[Recipes]] on Sunday', pinned: false, tags: [], created: ms, updated: ms },
        { id: 'st-n3', title: 'Empty page', body: '', pinned: false, tags: [], created: ms - 7200000, updated: ms - 7200000 }
      ],
      'calendar/events': [
        { id: 'st-e1', title: 'Dentist', date: ymd(1), time: '09:00', end: '10:00', allDay: false, repeat: 'none', location: 'Clinic', notes: '' },
        { id: 'st-e2', title: 'Gym', date: ymd(0), time: '', end: '', allDay: true, repeat: 'weekly', location: '', notes: '' }
      ]
    };
  }
  function putAll(values, done) {
    var left = KEYS.length, errs = [];
    U.each(KEYS, function (k) {
      var v = values[k[0] + '/' + k[1]], db = KOS.kv(k[0]);
      var cb = function (e) { if (e) errs.push(k.join('/') + ': ' + e.message); if (--left === 0) done(errs.length ? errs.join('; ') : null); };
      if (v === null || v === undefined) db.del(k[1], cb); else db.put(k[1], v, cb);
    });
  }
  function seed(t, change) {
    return t.step('the tasks, notes and events Claude will see', function (done) {
      function go() { var b = base(); if (change) change(b); putAll(b, done); }
      if (S.snap) return go();
      // the first time: keep what was there, to put it back at the end
      var snap = {}, left = KEYS.length;
      U.each(KEYS, function (k) {
        KOS.get('/api/kv/' + k[0] + '/' + k[1], function (err, v) {
          snap[k[0] + '/' + k[1]] = err ? null : v;
          if (--left === 0) { S.snap = snap; go(); }
        });
      });
    });
  }
  function byId(list, id) { return find(list || [], function (x) { return x.id === id; }); }

  // ------------------------------------------------------------ pairing

  // how many computers have kosbridge open on the stand-in Wi-Fi
  function computers(t, o) { return t.kernel('computers', o, function () { return true; }); }
  function pcs() { return document.querySelectorAll('#view .check.round'); }

  T('Connect: the computer is found by itself, a wrong code, then the right one', function (t) {
    // (nobody near yet: how to get kosbridge goes away as soon as a computer shows its code)
    computers(t, { n: 0 }).api('POST', '/api/claude/unpair', {})
      .api('GET', '/api/claude/status', null, function (d) { return d && d.paired === false; })
      .launch('claude')
      .see('Claude runs on your computer')
      .see('download kosbridge', 8000)
      // each step's number in the middle of its row (it sat 2.5 px low on the
      // Kindle, 2026-12-22)
      .ok(function () {
        var rs = ST.layer().querySelectorAll('.pc-step');
        for (var i = 0; i < rs.length; i++) {
          var r = rs[i].getBoundingClientRect(), q = rs[i].querySelector('.badge').getBoundingClientRect(), d = (q.top - r.top) - (r.bottom - q.bottom);
          if (Math.abs(d) > 2.01) return 'step ' + (i + 1) + '’s number: ' + (q.top - r.top).toFixed(1) + ' px above, ' + (r.bottom - q.bottom).toFixed(1) + ' below';
        }
        return rs.length === 2 || rs.length + ' steps';
      }, 'each step’s number is in the middle of its row')
      .tap('Back')
      .until(function () { return KOS.shell.current === null; }, 'Back leaves for Home');
    computers(t, { n: 1 })
      .launch('claude')
      .see('selftest-pc', 15000)
      .ok(function () { return pcs().length === 1 && / on/.test(pcs()[0].className) || pcs().length + ' computers'; }, 'the only one is chosen already')
      .until(function () { return ST.layer().textContent.indexOf('Look again') > 0; }, 'the search ends', 9000)
      // no code
      .tap('Connect').toast(/^Enter the 6.digit code kosbridge shows/)
      .ok(function () { return document.activeElement && document.activeElement.placeholder === '123456'; }, 'and that field is the one to type in')
      .type('123456', '111111')
      .step('Connect shows it is working', function (done) {
        var go = el('Connect');
        if (!go) return done('no Connect button');
        go.click();
        done(go.disabled && /Connecting…/.test(go.textContent) ? null : 'the button didn’t show Connecting… (' + go.textContent + ')');
      })
      .see('Wrong or expired pairing code', 12000)
      .tap('OK')
      .ok(function () { var b = el('Connect'); return b && !b.disabled; }, 'Connect can be tapped again')
      .api('GET', '/api/claude/status', null, function (d) { return d.paired === false || 'paired after a wrong code'; })
      // the right code
      .type('123456', CODE)
      .tap('Connect')
      .toast('Connected to your computer', 12000)
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'the chat opens, connected to selftest-pc', 10000)
      .api('GET', '/api/claude/status', null, function (d) { return d.paired === true && d.bridge === ST.fixtures || JSON.stringify(d); })
      .setting('claude.bridge', function (v) { return v === ST.fixtures; })
      // the bridge token is a secret: it can be checked, never read back
      .api('GET', '/api/secrets/claudeBridge', null, function (d) {
        if (!d || d.set !== true) return 'the token isn’t stored';
        return JSON.stringify(d).indexOf('selftest-bridge-token') < 0 || 'the kernel sent the token back';
      })
      .kernel('fixtures-log', {}, function (r) {
        var p = [];
        U.each(r.data || [], function (e) { if (e.kind === 'pair') p.push(e); });
        var last = p[p.length - 1], wrong = p[p.length - 2];
        if (!last || last.code !== CODE) return 'the bridge didn’t get the right code (asked at ' + ST.fixtures + ': ' + (r.data || []).slice(-6).map(function (e) { return e.kind; }).join(', ') + ')';
        if (!wrong || wrong.code !== '111111') return 'the bridge didn’t get the wrong code first';
        return last.device === KOS.settings.get('deviceName') || 'the device name sent was ' + last.device;
      })
      // pairing survives leaving and reopening
      .home()
      .launch('claude')
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'reopened: straight to the chat', 10000)
      .notSee('Pairing code');
  });

  T('Connect by its address: none, not one, nobody there, then the right one', function (t) {
    computers(t, { n: 0 }).api('POST', '/api/claude/unpair', {}).launch('claude')
      .see('No computer found', 9000)
      .tap('Connect').toast(/^No computer found yet/)
      .tap('Type the address')
      .type('192.168.1.20:8018', '')
      .type('123456', CODE)
      .tap('Connect').toast('Enter the address kosbridge shows')
      .ok(function () { return document.activeElement && document.activeElement.placeholder === '192.168.1.20:8018'; }, 'and that field is the one to type in')
      // not an address
      .type('192.168.1.20:8018', 'http://')
      .tap('Connect')
      .see('That doesn’t look like an address')
      .tap('OK')
      // nothing listens there
      .type('192.168.1.20:8018', '127.0.0.1:1')
      .tap('Connect')
      .see(/Can’t reach the computer at http:\/\/127\.0\.0\.1:1/, 15000)
      .tap('OK');
    // the search again, in place of the field, and back
    computers(t, { n: 1 })
      .tap('Look on the Wi‑Fi')
      .see('selftest-pc', 9000)
      .tap('Type the address')
      .type('192.168.1.20:8018', ST.fixtures)
      .ok(function () { var f = document.querySelectorAll('#view input'); return f[f.length - 1].value === CODE || 'the code is gone'; }, 'the code typed before is still there')
      .tap('Connect')
      .toast('Connected to your computer', 12000)
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'the chat opens', 10000);
  });

  T('Connect with many computers, a slow one, one without a code yet', function (t) {
    computers(t, { n: 5 }).api('POST', '/api/claude/unpair', {}).launch('claude')
      .until(function () { return pcs().length === 5 || pcs().length + ' computers'; }, 'all five are in the list', 9000)
      .ok(function () { return / on/.test(pcs()[0].className) && !/ on/.test(pcs()[1].className) && /selftest-pc/.test(ST.layer().textContent); }, 'the one that shows a code stands first and is chosen')
      .see('no code yet').see('computer-4').see('A computer')
      .tap('computer-4')
      .ok(function () { var on = 0; U.each(pcs(), function (c) { if (/ on/.test(c.className)) on++; }); return on === 1 && !/ on/.test(pcs()[0].className); }, 'another can be chosen, one at a time');
    // one that shows no code: chosen all the same, and it says so
    computers(t, { n: 1, shut: true }).tap('Look again')
      .until(function () { return pcs().length === 1 && / on/.test(pcs()[0].className); }, 'the only one', 9000)
      .see('A computer').see('no code yet');
    // several without a code: the person has to choose
    computers(t, { n: 3, shut: true }).tap('Look again')
      .until(function () { return pcs().length === 3; }, 'three', 9000)
      .until(function () { return ST.layer().textContent.indexOf('Look again') > 0; }, 'the search ends', 9000)
      .type('123456', CODE).tap('Connect').toast('Choose your computer first');
    // the page closed while it looks, opened again: one search, one list
    computers(t, { n: 1, slow: true }).home().launch('claude').see('Looking on your Wi', 3000)
      .tap('Connect').toast('Still looking for your computer')
      .home().launch('claude').see('selftest-pc', 12000)
      .ok(function () { return pcs().length === 1 || pcs().length + ' computers'; }, 'once');
    computers(t, { n: 1 });
    paired(t);
  });

  // ------------------------------------------------------------ status, sessions

  T('Sessions: every session with its state, its sheet, and the week of tool calls', function (t) {
    fresh(t);
    open(t)
      .ok(function () { return document.querySelector('#view .composer') && !/hidden/.test(document.querySelector('#view .composer').className); }, 'the chat has its composer')
      .tap('Sessions')
      .ok(function () { return /hidden/.test(document.querySelector('#view .composer').className); }, 'no composer outside the chat')
      .see('garden-site').see('Editing index.html').see('Working')
      .see('budget').see('Needs you')
      .see('Idle').see('Ended')
      .see('Tool calls, last 7 days')
      .ok(function () {
        var bars = document.querySelectorAll('#view .cl-bars > div');
        if (bars.length !== 7) throw new Error(bars.length + ' days');
        var today = KOS.time.DAYS[new Date().getDay()].slice(0, 2); // the bridge's own day
        return ST.textIn(bars[6]) === today || 'the last bar is ' + ST.textIn(bars[6]);
      }, 'seven days of tool calls, ending today')
      .ok(function () {
        // the fake bridge's week: (i*3)%7 calls i days ago → 4,1,5,2,6,3,0
        var want = [4, 1, 5, 2, 6, 3, 0], bars = document.querySelectorAll('#view .cl-bars i'), hs = [];
        for (var i = 0; i < bars.length; i++) hs.push(bars[i].offsetHeight);
        for (var a = 0; a < 7; a++) for (var b = 0; b < 7; b++) {
          if (want[a] > want[b] && !(hs[a] > hs[b])) return 'a day with ' + want[a] + ' calls isn’t taller than one with ' + want[b] + ' (heights ' + hs.join(',') + ')';
        }
        // (a sliver: 0.15rem, 3 px in the simulator and 7 on the Kindle, against 3.6rem for the busiest day)
        return hs[6] > 0 && hs[6] * 10 < hs[4] || 'a day without calls is ' + hs[6] + ' px tall (the busiest: ' + hs[4] + ')';
      }, 'bar heights follow the counts (a day without calls is a sliver)')
      .tap('garden-site')
      .see('C:/code/garden-site').see('Last prompt').see('Make the header sticky').see('Last step').see('Editing index.html')
      .tap('$.scrim').noOverlay()
      .tap('budget').see('Fix the totals').see('Bash: npm test').see('Needs you').tap('$.scrim').noOverlay()
      .tap('notes').see('Tidy the README').see('Idle').tap('$.scrim').noOverlay()
      .tap('old').see('C:/code/old').see('Ended').notSee('Last prompt').tap('$.scrim').noOverlay()
      .tap('Chat')
      .see('Ask Claude anything')
      .see('garden-site, budget');
  });

  T('Opening Claude on a tab (Tasks, Sessions, Approve)', function (t) {
    fresh(t);
    open(t, { tab: 'tasks' })
      .see('New task for a project')
      .ok(function () { var on = document.querySelector('#view .seg button.on'); return on && on.textContent === 'Tasks'; }, 'the Tasks tab is selected');
    open(t, { tab: 'sessions' }).see('Tool calls, last 7 days');
    open(t, { tab: 'approvals' }).see(/Nothing to approve|Run the tests/);
  });

  // ------------------------------------------------------------ away and approvals

  T('Away: the title button, the menu and the approvals note turn it on and off', function (t) {
    fresh(t);
    t.api('POST', B + '/away', { on: false });
    open(t)
      .ok(function () { return !!el('Away is off'); }, 'the title button says Away is off')
      .tap(/^Approve/)
      .see('Away is off').see('Turn Away on')
      .tap('Turn Away on')
      .toast('Away: permission requests will come to the Kindle')
      .until(function () { return /(^| )away/.test(subtitle()); }, 'the title says away')
      .until(function () { return !el('Turn Away on'); }, 'the note is gone')
      .tap('Away is on')
      .toast('At the desk: Claude Code asks on the computer')
      .until(function () { return !/away/.test(subtitle()) && !!el('Away is off'); }, 'Away is off again')
      .see('Turn Away on')
      .tap('More').tap('I’m away (send approvals here)')
      .until(function () { return /(^| )away/.test(subtitle()); }, 'the menu turned Away on')
      .tap('More').tap('I’m at the desk (Away off)')
      .until(function () { return !/away/.test(subtitle()); }, 'the menu turned Away off')
      // and the title button itself, both ways
      .tap('Away is off')
      .until(function () { return /(^| )away/.test(subtitle()) && !!el('Away is on'); }, 'the title button turned Away on')
      .tap('Away is on')
      .until(function () { return !/away/.test(subtitle()) && !!el('Away is off'); }, 'and off')
      .kernel('fixtures-log', {}, function (r) {
        var seq = [];
        U.each(r.data || [], function (e) { if (e.kind === 'away') seq.push(e.on); });
        return /true,false,true,false,true,false$/.test(seq.join(',')) || 'the bridge saw ' + seq.join(',');
      });
  });

  T('Approvals: Allow, a new request flashes, Deny, then nothing to approve', function (t) {
    fresh(t);
    open(t)
      .tap('Approve (1)')
      .see('Bash · budget').see('Run the tests').see('npm test').see(/Asked (just now|\d+ (min|h|d) ago)/)
      // the bridge can't be reached: the answer isn't lost, the buttons come back
      .api('POST', '/api/settings', { claude: { bridge: 'http://127.0.0.1:1' } })
      .tap('Allow')
      .toast(/^Your computer doesn.t answer: is it awake, with kosbridge open/, 12000)
      .until(function () { var a = el('Allow'), d = el('Deny'); return a && d && !a.disabled && !d.disabled; }, 'Allow and Deny can be tapped again')
      .see('Bash · budget')
      .api('POST', '/api/settings', { claude: { bridge: ST.fixtures } })
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'the bridge is back', 15000)
      .do('count refreshes', function () { S.flashes = 0; S.black = 0; S.t0 = Date.now(); })
      .tap('Allow')
      .toast('Allowed')
      .see('Edit · garden-site')
      .notSee('Bash · budget')
      .ok(function () { return S.flashes > 0 && !S.black || S.flashes + ' cleans, ' + S.black + ' flashes'; }, 'the new request cleaned the screen, without a black flash')
      .tap('Deny')
      .toast('Denied')
      .see('Nothing to approve')
      .ok(function () { return !!el('Approve'); }, 'the tab says Approve, with no count')
      .tap('Approve')
      .see('Nothing to approve')
      .tap('Chat')
      .kernel('fixtures-log', {}, function (r) {
        var a = [];
        U.each(r.data || [], function (e) { if (e.kind === 'approve' && e.at >= S.t0) a.push(e.id + ':' + e.decision); });
        return a.join(',') === 'a1:allow,a2:deny' || 'the bridge got ' + a.join(',');
      })
      .api('POST', B + '/approve', { id: 'a1', decision: 'allow' }, function (d, status) { return status === 404 || 'a gone request answered ' + status; });
  });

  // ------------------------------------------------------------ chat

  T('Chat: an empty message isn’t sent; a message gets a Markdown answer that stays', function (t) {
    fresh(t);
    open(t)
      .see('Ask Claude anything')
      .do('remember', function () { S.t0 = Date.now() - 20; })
      .type('Message Claude…', '   ')
      .tap('Send')
      .wait(600);
    logSince(t, 'chat', function (l) { return l.length === 0 || 'an empty message was sent'; });
    say(t, 'Hello Claude');
    t.until(function () { return busyIcon(); }, 'Send turns into Stop while Claude answers', 5000)
      .until(function () { return /thinking/.test(subtitle()); }, 'the title says thinking', 5000)
      .ok(function () { return document.querySelector('#view .composer textarea').value === ''; }, 'the box is emptied');
    reply(t, /Hello from the self-test bridge/)
      .ok(function () {
        var m = lastAi(), b = m.querySelector('.m-body');
        if (!b.querySelector('b, strong') || b.querySelector('b, strong').textContent !== 'Bold') throw new Error('no bold: ' + b.innerHTML);
        if (b.querySelectorAll('li').length !== 2) throw new Error('no list: ' + b.innerHTML);
        return words(m.querySelector('.m-who')) === 'Claude';
      }, 'the answer is Markdown, from Claude')
      .ok(function () { var u = chatMsgs('user'); return u.length === 1 && words(u[0]) === 'You Hello Claude'; }, 'my message shows as mine')
      .ok(function () { return sendBtn().innerHTML === iconHtml('send'); }, 'Stop turns back into Send')
      .notSee('Ask Claude anything');
    logSince(t, 'chat', function (l) { return l.length === 1 && l[0].text === 'Hello Claude' || JSON.stringify(l); });
    t.home();
    open(t)
      .see('Hello Claude').see('Hello from the self-test bridge');
  });

  T('Chat: what Claude is doing shows while it waits for the Kindle; the computer withdraws it', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [{ tool: 'add_note', args: { title: 'Withdrawn note', body: 'x' }, write: true }]);
    dialog(t, 'Add a note?', { Title: 'Withdrawn note' }, 'x')
      .until(function () {
        var p = partial();
        return p && /Thinking about it/.test(ST.textIn(p)) && /Using add_note…/.test(ST.textIn(p));
      }, 'the answer so far and “Using add_note…” show under the dialog', 6000)
      .ok(function () { return S.flashes > 0 && !S.black || S.flashes + ' cleans, ' + S.black + ' flashes'; }, 'the dialog cleaned the screen, without a black flash')
      // the computer stops the answer: the request goes away on the Kindle
      .api('POST', B + '/chat/stop', {})
      .toast('Claude withdrew the request', 8000)
      .noOverlay()
      .until(function () { return !partial() && !!document.querySelector('#view .cl-pane .cl-note'); }, 'the chat shows that it stopped')
      .ok(function () { return ST.textIn(document.querySelector('#view .cl-pane .cl-note')) === 'Stopped.'; }, 'the error line says Stopped.')
      .kv('notes', 'items', function (v) { return !itemsHave(v, function (n) { return n.title === 'Withdrawn note'; }); });
    answers(t, function (by) { return by.count === 0 || 'a withdrawn request was answered'; });
  });

  T('Chat: Stop ends an answer; New chat waits for it, then clears the chat', function (t) {
    fresh(t);
    seed(t);
    open(t)
      .do('remember', function () { S.t0 = Date.now() - 20; })
      .type('Message Claude…', 'calls: ' + JSON.stringify([{ tool: 'add_note', args: { title: 'Stopped note', body: 'x' }, write: true }]))
      .step('Send, then New chat while Claude is answering', function (done) {
        sendBtn().click();
        var end = Date.now() + 5000;
        (function w() {
          if (busyIcon()) {
            var more = el('More');
            if (!more) return done('no More button');
            more.click();
            var item = el('New chat');
            if (!item) return done('no New chat in the menu');
            item.click();
            return done();
          }
          if (Date.now() > end) return done('Claude never got busy');
          setTimeout(w, 30);
        })();
      })
      .toast('Wait for the answer, or stop it first')
      .see('Stopped note')     // the change it asks for is still there
      .tap('Don’t')
      .noOverlay()
      .until(function () { return !busyIcon(); }, 'Claude finished', 10000);
    logSince(t, 'chatNew', function (l) { return l.length === 0 || 'New chat was sent while busy'; });
    // Stop with the Send button, before the change is asked
    t.do('remember', function () { S.t0 = Date.now() - 20; })
      .type('Message Claude…', 'calls: ' + JSON.stringify([{ tool: 'add_note', args: { title: 'Never asked', body: 'x' }, write: true }]))
      .step('Send, then Stop', function (done) {
        sendBtn().click();
        var end = Date.now() + 5000;
        (function w() {
          if (busyIcon()) { sendBtn().click(); return done(); }
          if (Date.now() > end) return done('Claude never got busy');
          setTimeout(w, 30);
        })();
      })
      .until(function () { return !busyIcon() && !/thinking/.test(subtitle()); }, 'the answer stopped', 8000)
      .until(function () { var n = document.querySelector('#view .cl-pane .cl-note'); return n && ST.textIn(n) === 'Stopped.'; }, 'the chat says Stopped.')
      .noOverlay();
    logSince(t, 'chatStop', function (l) { return l.length === 1 || l.length + ' stops'; });
    t.kv('notes', 'items', function (v) { return !itemsHave(v, function (n) { return n.title === 'Never asked' || n.title === 'Stopped note'; }); })
      .see('Never asked')
      .do('remember', function () { S.t0 = Date.now() - 20; })
      .tap('More').tap('New chat')
      .until(function () { return chatMsgs().length === 0; }, 'the messages are gone')
      .see('Ask Claude anything');
    logSince(t, 'chatNew', function (l) { return l.length === 1 || l.length + ' new chats'; });
  });

  T('Chat: a message while Claude is still answering is refused (busy) and kept', function (t) {
    fresh(t);
    open(t)
      .step('Send while the computer is already answering', function (done) {
        var tries = 0;
        function attempt() {
          tries++;
          var since = Date.now(), ta = document.querySelector('#view .composer textarea');
          // the computer starts an answer; the Kindle doesn't know yet
          KOS.post(B + '/chat', { text: 'Hello from the computer' }, function () {});
          ta.value = 'Refused while busy';
          ST.typed(ta);
          sendBtn().click();
          ta.value = 'and this'; // (typed on while it was on its way)
          ST.typed(ta);
          var end = Date.now() + 5000;
          (function check() {
            if (toastSince(/^Claude is still answering$/, since)) {
              return done(ta.value === 'Refused while busy\nand this' ? null : 'the refused message wasn’t put back before what was typed since (' + ta.value + ')');
            }
            if (Date.now() > end) {
              if (tries >= 4) return done('the bridge never answered busy');
              return setTimeout(attempt, 2500); // the Kindle's message went first: try again when idle
            }
            setTimeout(check, 80);
          })();
        }
        attempt();
      });
    reply(t, /Hello from the self-test bridge/);
  });

  T('Chat: the computer going away shows, and the chat comes back', function (t) {
    fresh(t);
    open(t)
      .api('POST', '/api/settings', { claude: { bridge: 'http://127.0.0.1:1' } })
      .until(function () { return subtitle() === 'your computer doesn’t answer' || subtitle(); }, 'the title says that the computer doesn’t answer', 10000)
      .api('POST', '/api/settings', { claude: { bridge: ST.fixtures } })
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'back online by itself', 15000)
      .see('Ask Claude anything');
  });

  T('Asleep from the start: the page says so and leads to Settings › Your computer; the chat opens by itself when it answers', function (t) {
    fresh(t);
    computers(t, { n: 1, asleep: true }).launch('claude')
      .see('Your computer doesn’t answer', 9000).ok(function () { return subtitle() === 'your computer doesn’t answer' && !/Pairing code/.test(ST.layer().textContent) || subtitle(); }, 'and no code is asked for')
      .tap('All about your computer').until(function () { return /^Your computer/.test(ST.norm(ST.layer().querySelector('.bar-t').textContent)); }, 'the page about it', 6000).back()
      .see('Your computer doesn’t answer');
    computers(t, { n: 1 }).until(function () { return /^selftest-pc/.test(subtitle()) || subtitle(); }, 'awake: the chat opens by itself', 15000)
      .see('Ask Claude anything');
  });

  T('Disconnected while open: the page that connects comes at once, keeps the address, and the chat is back', function (t) {
    fresh(t);
    open(t)
      .api('POST', '/api/claude/unpair', {})
      .see('Claude runs on your computer', 8000).noOverlay()
      .tap('Type the address')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && 'http://' + i.value === ST.fixtures || i && i.value; }, 'its address is filled in')
      .type('123456', CODE)
      .tap('Connect')
      .toast('Connected to your computer', 12000)
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'the chat is back', 10000)
      // the bridge no longer knows this Kindle's token (it was reset on the computer)
      .api('PUT', '/api/secrets/claudeBridge', { value: 'a-token-the-bridge-forgot' })
      .see('no longer knows this Kindle. A new code connects it again.', 8000).noOverlay()
      .see('Claude runs on your computer')
      // (what Claude heard, every page knows; and this one, seen again, doesn't take it for connected)
      .api('GET', '/api/computer', null, function (d) { return d.paired === true && d.state === 'forgot' || JSON.stringify(d); })
      .type('123456', '12')['do']('the clock comes over it', function () { KOS.shell.launch('clock', null, { stack: true }); })
      .until(function () { return KOS.shell.current === 'clock'; }, 'the clock').wait(300).back()
      .until(function () { return KOS.shell.current === 'claude'; }, 'Claude again').wait(900)
      .ok(function () { var i = ST.layer().querySelector('input[placeholder="123456"]'); return !!i && i.value === '12' || 'the code: ' + (i && i.value); }, 'the page for a new code is still there, with what was typed')
      .type('123456', CODE)
      .tap('Connect')
      .toast('Connected to your computer', 12000)
      .until(function () { return /^selftest-pc/.test(subtitle()); }, 'paired again', 10000);
  });

  T('More: How this works', function (t) {
    fresh(t);
    open(t)
      .tap('More').tap('How this works')
      .see('Claude via your computer').see('selftest-pc').see('every change waits for you to confirm it here')
      .tap('OK').noOverlay();
  });

  // ------------------------------------------------------------ tasks for a project

  T('Tasks: a finished task’s result, a new task for a project (Cancel, then Start) and its result', function (t) {
    var startedAt = 0;
    fresh(t);
    open(t)
      .tap('Tasks')
      .see('New task for a project')
      .see('Fix the footer links').see(/garden-site · done (just now|\d+ (min|h|d) ago)/)
      .tap('Fix the footer links')
      .see('Task').see('Result')
      .ok(function () { var s = ST.layer().querySelector('.md b, .md strong'); return s && s.textContent === '3'; }, 'the result is Markdown (Fixed **3** links)')
      .ok(function () { return /garden-site/.test(ST.textIn(ST.layer().querySelector('.bar'))) && /done/.test(ST.textIn(ST.layer().querySelector('.bar'))); }, 'the title is the project and its state')
      .tap('Back')
      .see('New task for a project')
      .do('remember', function () { S.t0 = Date.now() - 20; })
      .tap('New task for a project')
      .see('Which project?')
      .tap('budget')
      .see('Task for budget')
      .type('What should Claude Code do?', 'Never started')
      .tap('Cancel')
      .noOverlay()
      .tap('New task for a project')
      .tap('garden-site')
      .type('What should Claude Code do?', '')
      .tap('Start')
      .noOverlay()
      .wait(500);
    logSince(t, 'delegate', function (l) { return l.length === 0 || 'a cancelled or empty task was sent'; });
    t.tap('New task for a project')
      .tap('garden-site')
      .see('Task for garden-site')
      .type('What should Claude Code do?', 'Write the self-test changelog')
      .tap('Start')
      .do('remember when Start was tapped', function () { startedAt = ST.lastAction; })
      .step('it runs on the computer: its row, then its page while it works', function (done) {
        var end = Date.now() + 3000;
        (function w() {
          var r = el('Write the self-test changelog');
          if (r && /garden-site · running for under a minute/.test(ST.textIn(r))) { r.click(); return done(); }
          if (Date.now() > end) return done('never saw it running (' + (r ? ST.textIn(r) : 'no row') + ')');
          setTimeout(w, 25);
        })();
      })
      .see('Still working. Permission requests appear under Approve while Away is on.')
      .ok(function () { return /running/.test(ST.textIn(ST.layer().querySelector('.bar'))); }, 'the page says running')
      .tap('Back')
      .ok(function () {
        for (var i = 0; i < ST.toasts.length; i++) if (ST.toasts[i].at >= startedAt - 300 && ST.toasts[i].text === 'Started in garden-site') return true;
        return false;
      }, 'Start said “Started in garden-site”')
      .see('Write the self-test changelog')
      .until(function () { return /garden-site · done/.test(ST.textIn(el('Write the self-test changelog'))); }, 'the task finishes on the computer', 10000)
      .tap('Write the self-test changelog')
      .see('Finished').see('The self-test task is done.')
      .back()
      .tap('Chat');
    logSince(t, 'delegate', function (l) {
      return l.length === 1 && l[0].project === 'garden-site' && l[0].task === 'Write the self-test changelog' || JSON.stringify(l);
    });
  });

  // ------------------------------------------------------------ the KindleOS tools: reads

  T('Tools: Claude asks about a task (list_tasks, then add_task) and it is added', function (t) {
    fresh(t);
    seed(t);
    open(t);
    say(t, 'Please add a task for me');
    dialog(t, 'Add a task?', { Task: 'Buy milk (self-test)', Due: dayWords(0), List: 'Personal', Priority: 'High' })
      .tap('Add task')
      .toast('Added the task “Buy milk (self-test)”');
    reply(t, /^Claude Added the task “Buy milk \(self-test\)” Done: I read your tasks and added one\.$/)
      .kv('todo', 'items', function (v) {
        var it = find(v || [], function (x) { return x.text === 'Buy milk (self-test)'; });
        return it && it.due === ymd(0) && it.priority === 1 && it.list === 'Personal' && it.done === false || JSON.stringify(it);
      });
    allAnswers(t, { 1: [true, /Water the plants/, ''], 2: [true, /^Added the task “Buy milk \(self-test\)” \(id [^)]+\)\.$/, 'Added the task “Buy milk (self-test)”'] });
  });

  T('Tools: list_tasks, list_events, list_notes, read_note answer at once, without asking', function (t) {
    fresh(t);
    seed(t);
    // a subscribed calendar, so list_events shows a read-only event
    t.api('POST', '/api/calendar/feeds', { url: ST.fixtures + '/feed.ics', name: 'Self-test Feed' }, function (d) { S.feed = d && d.id; return !!S.feed || JSON.stringify(d); })
      .kv('calendar', 'feedEvents', function (v) { return v instanceof Array && v.length > 0; }, 15000)
      .kv('calendar', 'feeds', function (v) { return v instanceof Array && v.length > 0; });
    open(t);
    calls(t, [
      { tool: 'list_tasks', args: {} },
      { tool: 'list_tasks', args: { show_done: true } },
      { tool: 'list_events', args: {} },
      { tool: 'list_events', args: { from: ymd(30), days: 1 } },
      { tool: 'list_notes', args: {} },
      { tool: 'list_notes', args: { query: 'PANCAKES' } },
      { tool: 'list_notes', args: { query: 'zebra' } },
      { tool: 'read_note', args: { id: 'st-n1' } },
      { tool: 'read_note', args: { title: 'ideas' } }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    answers(t, function (by) {
      if (by.count !== 9) return by.count + ' answers';
      var a = by[1].text, lines = a.split('\n');
      if (lines[0] !== 'Today is ' + ymd(0) + '. Lists: Personal, Work.') return 'list_tasks starts: ' + lines[0];
      if (lines[1] !== '- [ ] File the taxes (due ' + ymd(-2) + ', overdue, list Work, id st-t2)') return 'list_tasks line 2: ' + lines[1];
      if (lines[2] !== '- [ ] Water the plants (due ' + ymd(0) + ', list Personal, priority urgent, id st-t1)') return 'list_tasks line 3: ' + lines[2];
      if (lines[3] !== '  Notes: The ferns twice') return 'list_tasks notes: ' + lines[3];
      if (/Old chore/.test(a)) return 'list_tasks shows a done task';
      if (!/- \[x\] Old chore \(list Work, done [\d-]+, id st-t3\)/.test(by[2].text)) return 'show_done: ' + by[2].text;
      var ev = by[3].text;
      if (ev.indexOf('Events from ' + ymd(0) + ' to ' + ymd(6) + ' (times are the Kindle\'s local time):') !== 0) return 'list_events: ' + ev.split('\n')[0];
      if (ev.indexOf('- all day Gym (repeats weekly, id st-e2)') < 0) return 'list_events, Gym: ' + ev;
      if (ev.indexOf('- 09:00-10:00 Dentist (at Clinic, id st-e1)') < 0) return 'list_events, Dentist: ' + ev;
      if (ev.indexOf('- 12:00-13:00 Feed lunch (at Cafe, from the subscribed calendar “Self-test Feed”, read-only)') < 0) return 'list_events, the feed: ' + ev;
      if (ev.indexOf(KOS.time.DAYS[now().getDay()] + ' ' + ymd(0) + ':') < 0) return 'list_events has no day header for today';
      if (by[4].text !== 'No events from ' + ymd(30) + ' to ' + ymd(30) + '.') return 'an empty day: ' + by[4].text;
      var n = by[5].text.split('\n');
      if (n.length !== 3 || !/^- Ideas \(id st-n2, edited [\d-]+\): Cook from \[\[Recipes\]\] on Sunday$/.test(n[0]) ||
        !/^- Recipes \(id st-n1, edited [\d-]+, pinned\): Pancakes$/.test(n[1]) || !/^- Empty page \(id st-n3, edited [\d-]+\)$/.test(n[2])) return 'list_notes: ' + by[5].text;
      if (!/^- Recipes /.test(by[6].text) || by[6].text.split('\n').length !== 1) return 'list_notes with a query: ' + by[6].text;
      if (by[7].text !== 'No notes contain “zebra”.') return 'no match: ' + by[7].text;
      var r = by[8].text;
      if (!/^# Recipes\n\(id st-n1, edited [\d-]+\)\n\nPancakes\nFlour, eggs, milk\n\nLinked from: Ideas$/.test(r)) return 'read_note by id: ' + r;
      if (!/^# Ideas\n/.test(by[9].text)) return 'read_note by title: ' + by[9].text;
      for (var i = 1; i <= 9; i++) if (by[i].ok !== true || by[i].done !== '') return 'call ' + i + ' ok=' + by[i].ok + ' done=' + by[i].done;
      return true;
    });
    t.step('remove the subscribed calendar', function (done) {
      if (!S.feed) return done();
      KOS.api('DELETE', '/api/calendar/feeds/' + S.feed, null, function (e) { done(e ? e.message : null); });
    });
  });

  T('Tools: reads with nothing saved, and reads that refuse bad arguments', function (t) {
    fresh(t);
    seed(t, function (b) { b['todo/items'] = []; b['todo/lists'] = null; b['notes/items'] = []; b['calendar/events'] = []; });
    open(t);
    calls(t, [
      { tool: 'list_tasks', args: {} },
      { tool: 'list_tasks', args: { show_done: true } },
      { tool: 'list_notes', args: {} },
      { tool: 'list_events', args: { from: ymd(400), days: 60 } },
      { tool: 'list_events', args: { from: '2026-02-30' } },
      { tool: 'list_events', args: { days: 0 } },
      { tool: 'list_events', args: { days: 61 } },
      { tool: 'list_events', args: { days: 1.5 } },
      { tool: 'list_events', args: { days: '7' } },
      { tool: 'read_note', args: {} },
      { tool: 'read_note', args: { id: 'nope' } },
      { tool: 'read_note', args: { title: 'Nope' } },
      { tool: 'delete_everything', args: {} }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [true, /^Today is [\d-]+\. Lists: Personal, Work\.\nThere are no open tasks\.$/], 2: [true, /\nThere are no tasks\.$/], 3: [true, /^There are no notes\.$/],
      4: [true, /^No events from /],
      5: [false, /^from must be a date written YYYY-MM-DD\.$/],
      6: [false, /^days must be a whole number from 1 to 60\.$/], 7: [false, /^days must be/], 8: [false, /^days must be/], 9: [false, /^days must be/],
      10: [false, /^Give the note's id or title\.$/],
      11: [false, /^There is no note with the id nope\. list_notes shows them all\.$/],
      12: [false, /^There is no note called “Nope”\./],
      13: [false, /^KindleOS has no tool called delete_everything\.$/]
    });
  });

  T('Tools: list_notes shows 50 at most and cuts long first lines; notes without a title; an empty note', function (t) {
    fresh(t);
    seed(t, function (b) {
      var ms = Date.now(), l = [];
      l.push({ id: 'st-long', title: 'Long line', body: '\n  \n' + rep('a', 150) + '\nsecond', pinned: false, tags: [], created: ms, updated: ms });
      l.push({ id: 'st-untitled', title: '', body: 'Untitled thoughts\nmore', pinned: false, tags: [], created: ms, updated: ms - 1000 });
      l.push({ id: 'st-blank', title: '', body: '', pinned: false, tags: [], created: ms, updated: ms - 2000 });
      for (var i = 0; i < 49; i++) l.push({ id: 'st-many-' + i, title: 'Many ' + i, body: 'x', pinned: false, tags: [], created: ms, updated: ms - 10000 - i * 1000 });
      b['notes/items'] = l;
    });
    open(t);
    calls(t, [
      { tool: 'list_notes', args: {} },
      { tool: 'read_note', args: { id: 'st-blank' } },
      { tool: 'read_note', args: { title: 'untitled THOUGHTS' } }
    ]);
    reply(t, /Hello from the self-test bridge/);
    answers(t, function (by) {
      if (by.count !== 3) return by.count + ' answers';
      var l = by[1].text.split('\n'), d = U.ymd(new Date());
      if (l.length !== 51) return l.length + ' lines';
      if (l[0] !== '- Long line (id st-long, edited ' + d + '): ' + rep('a', 99) + '…') return 'a long line: ' + l[0];
      if (l[1] !== '- Untitled thoughts (id st-untitled, edited ' + d + '): Untitled thoughts') return 'no title: ' + l[1];
      if (l[2] !== '- Untitled (id st-blank, edited ' + d + ')') return 'nothing at all: ' + l[2];
      if (l[50] !== '(2 more; narrow it down with query)') return 'the end: ' + l[50];
      if (by[2].text !== '# Untitled\n(id st-blank, edited ' + d + ')\n\n(empty)') return 'an empty note: ' + by[2].text;
      return /^# Untitled thoughts\n\(id st-untitled, /.test(by[3].text) || 'by its first line: ' + by[3].text;
    });
  });

  // ------------------------------------------------------------ the KindleOS tools: changes

  T('Tools: add_task — Add task saves it (a new list, priority, notes), Don’t saves nothing', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_task', args: { text: '  Call the plumber ', due: ymd(1), list: 'Home', priority: 1, notes: 'Before noon' }, write: true },
      { tool: 'add_task', args: { text: 'Should not exist' }, write: true }
    ]);
    dialog(t, 'Add a task?', { Task: 'Call the plumber', Due: dayWords(1), List: 'Home (a new list)', Priority: 'High' }, 'Before noon')
      .ok(function () { return /Claude wants to add this to your To-Do\./.test(ST.textIn()); }, 'it says what Claude wants')
      .ok(function () { return document.querySelectorAll('#overlay .cl-ask').length === 1; }, 'one question at a time')
      .tap('Add task')
      .toast('Added the task “Call the plumber”');
    dialog(t, 'Add a task?', { Task: 'Should not exist', Due: 'No date', List: 'Personal' }, null)
      .tap('Don’t')
      .noOverlay();
    reply(t, /^Claude Added the task “Call the plumber” Done: Added the task “Call the plumber”\.$/)
      .ok(function () { var d = lastAi().querySelectorAll('.cl-did div'); return d.length === 1 && words(d[0]) === 'Added the task “Call the plumber”' && !!d[0].querySelector('svg'); }, 'the answer shows what was done on the Kindle, with a tick')
      .kv('todo', 'items', function (v) {
        var it = find(v || [], function (x) { return x.text === 'Call the plumber'; });
        if (!it) return 'not saved';
        if (itemsHave(v, function (x) { return x.text === 'Should not exist'; })) return 'the refused task was saved';
        return it.due === ymd(1) && it.list === 'Home' && it.priority === 1 && it.notes === 'Before noon' && it.done === false && !!it.id && v.length === 4 || JSON.stringify(it);
      })
      .kv('todo', 'lists', function (v) { return v && v.join(',') === 'Personal,Work,Home' || JSON.stringify(v); });
    allAnswers(t, {
      1: [true, /^Added the task “Call the plumber” \(id [^)]+\)\.$/, 'Added the task “Call the plumber”'],
      2: [false, /^The user declined on the Kindle, so nothing was changed\./, '']
    });
  });

  // (seen 26 Dec 2026: Back closed the question and nobody was told; Claude
  // waited for an answer that never came, and the next call never got its turn)
  T('Tools: Back on a question is a no: Claude is told, nothing is saved, the next call gets its turn', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_task', args: { text: 'Put away with Back' }, write: true },
      { tool: 'add_note', args: { title: 'After Back', body: 'The next one' }, write: true }
    ]);
    dialog(t, 'Add a task?', { Task: 'Put away with Back', Due: 'No date', List: 'Personal' }, null)
      .back();
    dialog(t, 'Add a note?', { Title: 'After Back' }, 'The next one')
      .tap('Add note')
      .toast('Added the note “After Back”');
    reply(t, /Added the note “After Back”/)
      .kv('todo', 'items', function (v) { return !itemsHave(v, function (x) { return x.text === 'Put away with Back'; }) || 'the task was saved'; });
    allAnswers(t, {
      1: [false, /^The user declined on the Kindle, so nothing was changed\./, ''],
      2: [true, /^Added the note “After Back”/, 'Added the note “After Back”']
    });
  });

  T('Tools: add_task with bad arguments is refused without asking', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_task', args: { text: '   ' }, write: true },
      { tool: 'add_task', args: { text: rep('x', 301) }, write: true },
      { tool: 'add_task', args: { text: 'x', due: '2026-02-30' }, write: true },
      { tool: 'add_task', args: { text: 'x', due: 'tomorrow' }, write: true },
      { tool: 'add_task', args: { text: 'x', list: rep('l', 41) }, write: true },
      { tool: 'add_task', args: { text: 'x', priority: 3 }, write: true },
      { tool: 'add_task', args: { text: 'x', priority: '1' }, write: true },
      { tool: 'add_task', args: { text: 'x', notes: rep('n', 4001) }, write: true }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [false, /^The task needs text\.$/], 2: [false, /^The task text is too long/], 3: [false, /^due must be a date written YYYY-MM-DD\.$/],
      4: [false, /^due must be/], 5: [false, /^That list name is too long\.$/], 6: [false, /^priority must be 0, 1 or 2\.$/],
      7: [false, /^priority must be/], 8: [false, /^The notes are too long/]
    });
    t.kv('todo', 'items', function (v) { return v && v.length === 3 || 'something was saved: ' + (v && v.length); });
  });

  T('Tools: complete_task — Mark done ticks it off, Don’t leaves it, bad ids are refused', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'complete_task', args: { id: 'st-t1' }, write: true },
      { tool: 'complete_task', args: { id: 'st-t2' }, write: true },
      { tool: 'complete_task', args: { id: 'nope' }, write: true },
      { tool: 'complete_task', args: { id: 'st-t3' }, write: true }
    ]);
    dialog(t, 'Tick off a task?', { Task: 'Water the plants', Due: dayWords(0), List: 'Personal' })
      .tap('Mark done')
      .toast('Ticked off “Water the plants”');
    dialog(t, 'Tick off a task?', { Task: 'File the taxes', Due: ST.dateLong(U.parseYmd(ymd(-2))), List: 'Work' })
      .tap('Don’t');
    reply(t, /Done: Ticked off “Water the plants”\.$/)
      .kv('todo', 'items', function (v) {
        var a = byId(v, 'st-t1'), b = byId(v, 'st-t2');
        return a && a.done === true && a.doneAt === ymd(0) && b && b.done === false || JSON.stringify([a, b]);
      });
    allAnswers(t, {
      1: [true, /^Marked “Water the plants” as done\.$/, 'Ticked off “Water the plants”'],
      2: [false, /declined/],
      3: [false, /^There is no task with the id nope\. list_tasks shows the ids\.$/],
      4: [false, /^That task is already done\.$/]
    });
  });

  T('Tools: repeating tasks — add_task with repeat (bad ones refused), complete_task adds the next one, list_tasks says it repeats', function (t) {
    fresh(t);
    seed(t);
    t.step('a repeating task', function (done) {
      var l = KOS.kv('todo').peek('items', []).slice();
      l.push({ id: 'st-rp', text: 'Take the bins out', done: false, due: ymd(0), priority: 0, list: 'Personal', repeat: 'weekly', created: Date.now() });
      KOS.kv('todo').put('items', l, function () { done(); });
    });
    open(t);
    calls(t, [
      { tool: 'add_task', args: { text: 'Pay the rent', repeat: 'monthly' }, write: true },
      { tool: 'add_task', args: { text: 'x', repeat: 'fortnightly' }, write: true },
      { tool: 'add_task', args: { text: 'x', repeat: 'after:0' }, write: true },
      { tool: 'complete_task', args: { id: 'st-rp' }, write: true },
      { tool: 'list_tasks', args: {} }
    ]);
    dialog(t, 'Add a task?', { Task: 'Pay the rent', Due: dayWords(0), List: 'Personal', Repeats: 'Every month' }, null)
      .tap('Add task');
    dialog(t, 'Tick off a task?', { Task: 'Take the bins out', Due: dayWords(0), List: 'Personal' })
      .tap('Mark done');
    reply(t, /Done: Added the task “Pay the rent”, Ticked off “Take the bins out”\.$/)
      .kv('todo', 'items', function (v) {
        var rent = find(v || [], function (x) { return x.text === 'Pay the rent'; });
        if (!rent || rent.repeat !== 'monthly' || rent.due !== ymd(0) || rent.rday !== U.parseYmd(ymd(0)).getDate()) return 'rent: ' + JSON.stringify(rent);
        var bins = (v || []).filter(function (x) { return x.text === 'Take the bins out'; });
        if (bins.length !== 2) return 'bins: ' + JSON.stringify(bins);
        return bins[0].done && bins[0].next === bins[1].id && !bins[1].done && bins[1].due === ymd(7) || JSON.stringify(bins);
      });
    allAnswers(t, {
      1: [true, /^Added the task “Pay the rent” \(id [^)]+\)\.$/, 'Added the task “Pay the rent”'],
      2: [false, /^repeat must be daily, weekdays, weekly, biweekly, monthly, yearly or after:N with N from 1 to 365\.$/],
      3: [false, /^repeat must be/],
      4: [true, new RegExp('^Marked “Take the bins out” as done\\. It repeats \\(every week\\): the next one is due ' + ymd(7) + ', id [^.]+\\.$'), 'Ticked off “Take the bins out”'],
      5: [true, /Take the bins out \(due [0-9-]+, list Personal, repeats every week, id /]
    });
  });

  T('Tools: add_event — timed, weekly, with a place; all day; the end of the day; Don’t', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_event', args: { title: 'Team lunch', date: ymd(2), time: '12:30', location: 'Cafe', notes: 'Bring the slides', repeat: 'weekly' }, write: true },
      { tool: 'add_event', args: { title: 'Holiday', date: ymd(3) }, write: true },
      { tool: 'add_event', args: { title: 'Late show', date: ymd(0), time: '23:30' }, write: true }
    ]);
    dialog(t, 'Add an event?', { Event: 'Team lunch', Day: dayWords(2), Time: hm('12:30') + ' – ' + hm('13:30'), Repeats: 'Weekly', Where: 'Cafe' }, 'Bring the slides')
      .ok(function () { return /Claude wants to add this to your Calendar\./.test(ST.textIn()); }, 'it says what Claude wants')
      .tap('Add event')
      .toast('Added the event “Team lunch”');
    dialog(t, 'Add an event?', { Event: 'Holiday', Day: dayWords(3), Time: 'All day' }, null)
      .tap('Add event');
    dialog(t, 'Add an event?', { Event: 'Late show', Day: dayWords(0), Time: hm('23:30') + ' – ' + hm('23:59') })
      .tap('Don’t');
    reply(t, /Done: Added the event “Team lunch”, Added the event “Holiday”\.$/)
      .kv('calendar', 'events', function (v) {
        var a = find(v || [], function (e) { return e.title === 'Team lunch'; }), b = find(v || [], function (e) { return e.title === 'Holiday'; });
        if (itemsHave(v, function (e) { return e.title === 'Late show'; })) return 'the refused event was saved';
        if (!a || a.date !== ymd(2) || a.time !== '12:30' || a.end !== '13:30' || a.allDay !== false || a.repeat !== 'weekly' || a.location !== 'Cafe' || a.notes !== 'Bring the slides') return 'Team lunch: ' + JSON.stringify(a);
        return b && b.date === ymd(3) && b.allDay === true && b.time === '' && b.repeat === 'none' || 'Holiday: ' + JSON.stringify(b);
      });
    allAnswers(t, {
      1: [true, new RegExp('^Added “Team lunch” on ' + ymd(2) + ' at 12:30 \\(id [^)]+\\)\\.$'), 'Added the event “Team lunch”'],
      2: [true, new RegExp('^Added “Holiday” on ' + ymd(3) + ' \\(all day\\) \\(id [^)]+\\)\\.$'), 'Added the event “Holiday”'],
      3: [false, /declined/]
    });
  });

  T('Tools: add_event with bad arguments is refused without asking', function (t) {
    fresh(t);
    seed(t);
    open(t);
    var d = ymd(1);
    calls(t, [
      { tool: 'add_event', args: { date: d }, write: true },
      { tool: 'add_event', args: { title: rep('t', 201), date: d }, write: true },
      { tool: 'add_event', args: { title: 'x', date: '2026-1-5' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, time: '24:00' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, time: '09:00', end: '9:30' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, end: '10:00' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, time: '10:00', end: '10:00' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, repeat: 'hourly' }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, location: rep('l', 201) }, write: true },
      { tool: 'add_event', args: { title: 'x', date: d, notes: rep('n', 4001) }, write: true }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [false, /^The event needs a title\.$/], 2: [false, /^The title is too long/], 3: [false, /^date must be a date written YYYY-MM-DD\.$/],
      4: [false, /^time must be HH:MM, 24-hour\.$/], 5: [false, /^end must be HH:MM, 24-hour\.$/], 6: [false, /^An end time needs a start time\.$/],
      7: [false, /^end must be after time/], 8: [false, /^repeat must be none, daily, weekly, monthly or yearly\.$/],
      9: [false, /^The location or notes are too long\.$/], 10: [false, /^The location or notes are too long\.$/]
    });
    t.kv('calendar', 'events', function (v) { return v && v.length === 2 || 'something was saved'; });
  });

  T('Tools: add_note — Add note saves it, the next one waits its turn, Don’t saves nothing', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_note', args: { title: 'Packing list', body: 'Socks\nCharger' }, write: true },
      { tool: 'add_note', args: { title: 'Not wanted' }, write: true }
    ]);
    dialog(t, 'Add a note?', { Title: 'Packing list' }, 'Socks\nCharger')
      .ok(function () { return /Claude wants to add this to your Notes\./.test(ST.textIn()) && !/Not wanted/.test(ST.textIn()); }, 'only the first note is asked')
      .tap('Add note')
      .toast('Added the note “Packing list”');
    dialog(t, 'Add a note?', { Title: 'Not wanted' }, '(empty)')
      .tap('Don’t').noOverlay();
    reply(t, /Done: Added the note “Packing list”\.$/)
      .kv('notes', 'items', function (v) {
        var n = find(v || [], function (x) { return x.title === 'Packing list'; });
        if (itemsHave(v, function (x) { return x.title === 'Not wanted'; })) return 'the refused note was saved';
        return n && n.body === 'Socks\nCharger' && n.pinned === false && n.tags instanceof Array && n.created > 0 && n.updated === n.created || JSON.stringify(n);
      });
    allAnswers(t, { 1: [true, /^Added the note “Packing list” \(id [^)]+\)\.$/, 'Added the note “Packing list”'], 2: [false, /declined/] });
  });

  T('Tools: add_note with bad arguments (or a title already used) is refused without asking', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_note', args: { title: 'recipes', body: 'again' }, write: true },
      { tool: 'add_note', args: { body: 'no title' }, write: true },
      { tool: 'add_note', args: { title: rep('t', 121) }, write: true },
      { tool: 'add_note', args: { title: 'Huge', body: rep('b', 20001) }, write: true }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [false, /^A note called “Recipes” already exists \(id st-n1\)\. Use append_to_note/],
      2: [false, /^The note needs a title\.$/], 3: [false, /^The title is too long/], 4: [false, /^The text is too long/]
    });
    t.kv('notes', 'items', function (v) { return v && v.length === 3 || 'something was saved'; });
  });

  T('Tools: append_to_note — Add to note appends (to a note with text, to an empty one), Don’t, bad arguments', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'append_to_note', args: { id: 'st-n1', text: 'Waffles' }, write: true },
      { tool: 'append_to_note', args: { id: 'st-n3', text: 'First line' }, write: true },
      { tool: 'append_to_note', args: { id: 'st-n2', text: 'Not this' }, write: true },
      { tool: 'append_to_note', args: { id: 'nope', text: 'x' }, write: true },
      { tool: 'append_to_note', args: { id: 'st-n1', text: '  ' }, write: true },
      { tool: 'append_to_note', args: { id: 'st-n1', text: rep('w', 20001) }, write: true }
    ]);
    dialog(t, 'Add to a note?', { Note: 'Recipes' }, 'Waffles')
      .ok(function () { return /Claude wants to add this to the end of a note\./.test(ST.textIn()); }, 'it says what Claude wants')
      .tap('Add to note')
      .toast('Added to the note “Recipes”');
    dialog(t, 'Add to a note?', { Note: 'Empty page' }, 'First line').tap('Add to note');
    dialog(t, 'Add to a note?', { Note: 'Ideas' }, 'Not this').tap('Don’t');
    reply(t, /Done: Added to the note “Recipes”, Added to the note “Empty page”\.$/)
      .kv('notes', 'items', function (v) {
        var a = byId(v, 'st-n1'), b = byId(v, 'st-n3'), c = byId(v, 'st-n2');
        if (!a || a.body !== 'Pancakes\nFlour, eggs, milk\n\nWaffles' || !(a.updated > Date.now() - 60000)) return 'Recipes: ' + JSON.stringify(a);
        if (!b || b.body !== 'First line') return 'Empty page: ' + JSON.stringify(b);
        return c && c.body === 'Cook from [[Recipes]] on Sunday' || 'Ideas changed: ' + JSON.stringify(c);
      });
    allAnswers(t, {
      1: [true, /^Added the text to “Recipes”\.$/, 'Added to the note “Recipes”'],
      2: [true, /^Added the text to “Empty page”\.$/, 'Added to the note “Empty page”'],
      3: [false, /declined/],
      4: [false, /^There is no note with the id nope\. list_notes shows the ids\.$/],
      5: [false, /^There is no text to add\.$/],
      6: [false, /^The text is too long/]
    });
  });

  // Claude draws an SVG; the Kindle draws it and shows it before it is kept
  // (kernel/backgrounds.go, backgrounds.js: the same preview as Gemini's)
  T('Tools: make_background — the drawing is shown first; Use it makes it the lock screen, Keep keeps it, Don’t throws it away; what can’t be drawn is refused', function (t) {
    var SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1072 1448"><rect width="1072" height="1448" fill="#fff"/>' +
      '<circle cx="536" cy="724" r="300" fill="none" stroke="#000" stroke-width="40"/><circle cx="536" cy="724" r="120" fill="#777"/></svg>';
    function bgs(t2, check) { return t2.api('GET', '/api/backgrounds?drafts=1', null, function (d) { return check(d.items || [], d); }); }
    function shown(t2, name) {
      return t2.until(function () {
        var b = document.querySelector('#overlay .bg-review'), i = b && b.querySelector('img');
        return !!i && i.complete && i.naturalWidth > 0 && ST.norm(b.querySelector('.bg-rname').textContent) === name;
      }, 'the Kindle shows the drawing “' + name + '”', 15000)
        .ok(function () { return ST.norm(document.querySelector('#overlay .bg-review p').textContent) === 'Claude drew this for your lock screen.'; }, 'it says Claude drew it');
    }
    fresh(t);
    seed(t);
    t.step('no backgrounds, the Tab lock screen', function (done) {
      KOS.get('/api/backgrounds?drafts=1', function (err, d) {
        var l = (d && d.items) || [], left = l.length + 1;
        function one() { if (--left === 0) KOS.settings.set({ lockscreen: { style: 'tab', picture: '' } }, function () { done(); }); }
        U.each(l, function (x) { KOS.api('DELETE', '/api/backgrounds/' + x.id, null, one); });
        one();
      });
    });
    open(t);
    calls(t, [
      { tool: 'make_background', args: { svg: '<p>not a drawing</p>', name: 'Nothing' }, write: true },
      { tool: 'make_background', args: { svg: SVG }, write: true },
      { tool: 'make_background', args: { svg: SVG, name: rep('n', 61) }, write: true },
      { tool: 'make_background', args: { svg: '<svg viewBox="0 0 1 1"><!DOCTYPE x></svg>'.replace('<svg', '<!DOCTYPE svg><svg'), name: 'Typed' }, write: true },
      { tool: 'make_background', args: { svg: SVG, name: '  Rings ' }, write: true },
      { tool: 'make_background', args: { svg: SVG, name: 'Rings again' }, write: true },
      { tool: 'make_background', args: { svg: SVG, name: 'Rings once more' }, write: true }
    ]);
    shown(t, 'Rings');
    bgs(t, function (l) { return l.length === 1 && l[0].draft === true && l[0].maker === 'claude' && l[0].kind === 'drawing' || JSON.stringify(l); });
    t.ok(function () { return S.flashes > 0 && !S.black || S.flashes + ' cleans, ' + S.black + ' flashes'; }, 'the preview cleaned the screen, without a black flash')
      .tap('Use it')
      .toast('On your lock screen');
    shown(t, 'Rings again').tap('Keep').toast('Kept in Backgrounds');
    shown(t, 'Rings once more').tap('Don’t').noOverlay();
    reply(t, /Done: Made “Rings” the lock screen, Kept the drawing “Rings again”\./);
    allAnswers(t, {
      1: [false, /^svg must be a whole SVG document/], 2: [false, /^The drawing needs a short name\.$/], 3: [false, /^The name is too long/],
      4: [false, /^The Kindle couldn't draw it: This drawing declares a document type.* Only shapes are drawn: rect, circle/],
      5: [true, /^The user made the drawing “Rings” their lock screen\.$/, 'Made “Rings” the lock screen'],
      6: [true, /^The user kept the drawing “Rings again” in their Backgrounds, but did not make it the lock screen\.$/, 'Kept the drawing “Rings again”'],
      7: [false, /^The user looked at the drawing on the Kindle and didn't keep it\./]
    });
    bgs(t, function (l, d) {
      if (l.length !== 2 || l[0].draft || l[1].draft) return JSON.stringify(l);
      return l[1].name === 'Rings' && d.current === l[1].id || 'the lock screen’s picture is ' + d.current;
    });
    t.setting('lockscreen.style', function (v) { return v === 'picture'; })
      // the ring is on the lock screen: white corners, a black ring, a gray middle
      .kernel('lock-pixels', {}, function (r) { var p = r.data; return p.picture !== '' && p.only16 && p.top > 250 && p.bottom > 250 || JSON.stringify(p); })
      .step('the backgrounds are put away', function (done) {
        KOS.get('/api/backgrounds?drafts=1', function (err, d) {
          var l = (d && d.items) || [], left = l.length;
          if (!left) return done();
          U.each(l, function (x) { KOS.api('DELETE', '/api/backgrounds/' + x.id, null, function () { if (--left === 0) done(); }); });
        });
      })
      .setting('lockscreen.style', function (v) { return v === 'tab'; });
  });

  T('Tools: a change made elsewhere while the Kindle asks is caught when confirming', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'complete_task', args: { id: 'st-t1' }, write: true },
      { tool: 'append_to_note', args: { id: 'st-n2', text: 'Gone' }, write: true },
      { tool: 'add_note', args: { title: 'Made twice', body: 'x' }, write: true }
    ]);
    dialog(t, 'Tick off a task?', { Task: 'Water the plants', Due: dayWords(0), List: 'Personal' })
      // the task is deleted on the kernel (another app, a restore) before Mark done
      .step('the task is deleted meanwhile', function (done) {
        KOS.get('/api/kv/todo/items', function (e, v) {
          KOS.api('PUT', '/api/kv/todo/items', (v || []).filter(function (x) { return x.id !== 'st-t1'; }), function (e2) { done(e2 ? e2.message : null); });
        });
      })
      .tap('Mark done');
    dialog(t, 'Add to a note?', { Note: 'Ideas' }, 'Gone')
      .step('the note is deleted meanwhile', function (done) {
        KOS.get('/api/kv/notes/items', function (e, v) {
          KOS.api('PUT', '/api/kv/notes/items', (v || []).filter(function (x) { return x.id !== 'st-n2'; }), function (e2) { done(e2 ? e2.message : null); });
        });
      })
      .tap('Add to note');
    dialog(t, 'Add a note?', { Title: 'Made twice' }, 'x')
      .step('a note with that title is made meanwhile', function (done) {
        KOS.get('/api/kv/notes/items', function (e, v) {
          var l = (v || []).slice(0);
          l.push({ id: 'st-n9', title: 'Made twice', body: 'first', pinned: false, tags: [], created: Date.now(), updated: Date.now() });
          KOS.api('PUT', '/api/kv/notes/items', l, function (e2) { done(e2 ? e2.message : null); });
        });
      })
      .tap('Add note');
    reply(t, /Hello from the self-test bridge/);
    allAnswers(t, {
      1: [false, /^The task was deleted in the meantime\.$/],
      2: [false, /^The note was deleted in the meantime\.$/],
      3: [false, /^A note with that title was made in the meantime; nothing was added\.$/]
    });
    t.kv('notes', 'items', function (v) {
      var l = (v || []).filter(function (x) { return x.title === 'Made twice'; });
      return l.length === 1 && l[0].body === 'first' && !byId(v, 'st-n2') || JSON.stringify(v);
    }).kv('todo', 'items', function (v) { return !byId(v, 'st-t1') || 'the deleted task came back'; });
  });

  T('Tools: Stop Claude using my tasks, events and notes — Claude is told, nothing is read or asked; Let Claude… turns it back on', function (t) {
    fresh(t);
    seed(t);
    open(t)
      .tap('More').tap('Stop Claude using my tasks, events and notes')
      .toast('Claude can no longer see your tasks, events and notes')
      .setting('claude.tools', function (v) { return v === false; });
    calls(t, [{ tool: 'list_tasks', args: {} }, { tool: 'add_note', args: { title: 'Off limits' }, write: true }]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [false, /^The user has turned off Claude’s access to their KindleOS tasks, events and notes/],
      2: [false, /^The user has turned off Claude’s access/]
    });
    t.kv('notes', 'items', function (v) { return !itemsHave(v, function (n) { return n.title === 'Off limits'; }); })
      .tap('More').tap('Let Claude use my tasks, events and notes')
      .toast('Claude can read your tasks, events and notes, and asks before changing them')
      .setting('claude.tools', function (v) { return v === true; });
    calls(t, [{ tool: 'list_tasks', args: {} }]);
    reply(t, /Hello from the self-test bridge/);
    allAnswers(t, { 1: [true, /Water the plants/] });
  });

  T('Tools: leaving Claude while it asks tells Claude nothing was changed', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'add_note', args: { title: 'Left open', body: 'x' }, write: true },
      { tool: 'add_task', args: { text: 'Queued behind it' }, write: true }
    ]);
    dialog(t, 'Add a note?', { Title: 'Left open' }, 'x')
      .home()
      .noOverlay();
    allAnswers(t, {
      1: [false, /^The user closed the Claude app on the Kindle before answering, so nothing was changed\.$/],
      2: [false, /^The user closed the Claude app/]
    });
    t.kv('notes', 'items', function (v) { return !itemsHave(v, function (n) { return n.title === 'Left open'; }); })
      .kv('todo', 'items', function (v) { return !itemsHave(v, function (n) { return n.text === 'Queued behind it'; }); });
  });

  // Left while Claude answers: the answer goes on, on the computer, and the top bar says so. (The page is
  // left in the turn in which it has heard that Claude is at it, before anything is asked of the Kindle.)
  T('Left while Claude answers: the top bar says Writing, then Answered; what it reads is answered meanwhile; a change waits for its page; its button opens Claude', function (t) {
    var get = KOS.get, kinds = KOS.settings.get('live', {});
    function pill() { var p = document.querySelectorAll('#view > .page'); p = p[p.length - 1]; p = p && p.querySelector('.bar .lv'); return p ? ST.norm(p.textContent) : 'nothing'; }
    function bar(want, what) { return t.until(function () { return pill() === want || 'the bar says ' + pill(); }, what, 15000); }
    function leave() {
      return t['do']('left as soon as it is at it', function () {
        KOS.get = function (path, cb, o) {
          if (String(path).indexOf(B + '/state') !== 0) return get.apply(KOS, arguments);
          return get.call(KOS, path, function (e, d) {
            cb.apply(null, arguments);
            if (!e && d && d.busy && KOS.shell.current === 'claude') { KOS.get = get; KOS.shell.home(); }
          }, o);
        };
      });
    }
    fresh(t);
    seed(t);
    t['do']('only the answers in the top bar', function () { KOS.settings.apply({ live: { timer: false, cook: false, stopwatch: false, focus: false, alarm: false, event: false, download: false, battery: false, ai: true, pet: false } }); });
    open(t);
    leave();
    calls(t, [{ tool: 'list_tasks', args: {} }]);
    t.until(function () { return KOS.shell.current === null; }, 'on Home', 8000);
    bar('Answered', 'it has answered');
    allAnswers(t, { 1: [true, /Water the plants/] });
    t.noOverlay().tap('$#view > .page .bar .lv', 'its button').until(function () { return KOS.shell.current === 'claude' && !!lastAi() && /Hello from the self-test bridge/.test(words(lastAi())); }, 'Claude, with its answer', 10000).home();
    bar('nothing', 'read, it is said no more');
    // a change: asked in Claude's own page and nowhere else
    open(t);
    leave();
    calls(t, [{ tool: 'add_note', args: { title: 'From afar', body: 'x' }, write: true }]);
    t.until(function () { return KOS.shell.current === null; }, 'on Home', 8000);
    bar('Asks you', 'it waits for a yes');
    noDialog(t);
    t.tap('$#view > .page .bar .lv', 'its button');
    dialog(t, 'Add a note?', { Title: 'From afar' }, 'x').tap('Add note');
    t.kv('notes', 'items', function (v) { return itemsHave(v, function (n) { return n.title === 'From afar'; }); })
      .until(function () { return !busyIcon(); }, 'and it is done', 10000).home();
    bar('nothing', 'nothing is left to say');
    t['do']('the top bar as it was', function () { KOS.get = get; KOS.settings.apply({ live: kinds }); });
  }, { timeout: 120000 });

  // ------------------------------------------------------------ the end

  // (the page asks the computer all the time: when it heard “not connected” before
  // the answer to Disconnect had come, its alert took the way Home. 26 Dec 2026)
  T('Disconnect in Settings › Your computer, over the chat, which hears of it before the answer comes: nothing jumps, and Back finds the page that connects', function (t) {
    var post = null;
    fresh(t);
    open(t)['do']('the answer comes two seconds late', function () {
      post = KOS.post;
      KOS.post = function (path, body, cb) {
        if (path !== '/api/claude/unpair') return post.apply(KOS, arguments);
        return post.call(KOS, path, body, function (e, d) { setTimeout(function () { cb(e, d); }, 2000); });
      };
    })
      .tap('More').tap('Your computer').see('The connection', 8000).tap('Disconnect this Kindle').tap('Disconnect').wait(1500)
      ['do']('as before', function () { KOS.post = post; })
      .ok(function () { return KOS.shell.current === 'settings' && /Disconnect this Kindle/.test(ST.layer().textContent) || KOS.shell.current; }, 'the page is still there')
      .see('Let your computer help', 6000).noOverlay()
      .back().see('Claude runs on your computer', 6000).ok(function () { return KOS.shell.current === 'claude'; }, 'in Claude').noOverlay();
  });

  T('Disconnected: the bridge isn’t reached any more, its address is offered again; the data Claude used is put back', function (t) {
    fresh(t);
    open(t).tap('More').tap('Your computer').see('The connection', 8000)
      .tap('Disconnect this Kindle').tap('Disconnect').see('Let your computer help', 6000)
      .api('GET', '/api/claude/status', null, function (d) { return d.paired === false || 'still paired'; })
      .api('GET', '/api/secrets/claudeBridge', null, function (d) { return d.set === false || 'the token is still stored'; })
      .api('GET', B + '/state', null, function (d, status) { return status === 409 || 'the bridge is still reachable: ' + status; })
      .launch('claude')
      .see('Claude runs on your computer')
      .tap('Type the address')
      .until(function () { var i = ST.layer().querySelector('input'); return i && 'http://' + i.value === ST.fixtures || i && i.value; }, 'its last address is offered again')
      .step('put back the tasks, notes and events', function (done) {
        if (!S.snap) return done();
        putAll(S.snap, done);
      });
  });

  // On 25 Dec 2026 the question showed five lines of a note and nothing said there were more.
  T('Tools: a long note is shown to its end before you agree; the buttons stay on the screen', function (t) {
    var lines = [], i, was;
    for (i = 1; i <= 60; i++) lines.push('Line ' + i + ' of a long packing list for the mountains');
    function pre() { return document.querySelector('#overlay .cl-ask .cl-prev'); }
    function shown(s) { // the line stands between the title and the buttons
      var n = pre().firstChild.firstChild, at = n.nodeValue.indexOf(s), r = document.createRange(), box = document.querySelector('#overlay .cl-ask');
      if (at < 0) return s + ' isn’t there';
      r.setStart(n, at); r.setEnd(n, at + s.length);
      var b = r.getBoundingClientRect(), top = box.querySelector('h2').getBoundingClientRect().bottom, low = box.lastChild.getBoundingClientRect().top;
      return b.top >= top - 2 && b.bottom <= low + 2 || s + ' at ' + Math.round(b.top) + ', the room is ' + Math.round(top) + ' to ' + Math.round(low);
    }
    fresh(t);
    t.do('Claude asks', function () { was = null; KOS.claudeTools.change('add_note', { title: 'Long note', body: lines.join('\n') }, function (r) { was = r; }, function () {}); })
      .until(function () { return !!pre(); }, 'the question')
      .ok(function () { return shown('Line 1 of'); }, 'its first line')
      .ok(function () { var b = document.querySelector('#overlay .cl-ask').getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight || 'the dialog is ' + Math.round(b.top) + ' to ' + Math.round(b.bottom); }, 'the dialog on the screen')
      .do('to its end', function () { var m = document.querySelector('#overlay .cl-ask .dialog-body'); m.scrollTop = m.scrollHeight; })
      .ok(function () { return shown('Line 60 of'); }, 'its last line can be read')
      .tap('Don’t').until(function () { return was && was.ok === false; }, 'and nothing was added').noOverlay();
  });

  T('Tools: calculate and plot answer without asking; what can’t be read is refused', function (t) {
    fresh(t);
    seed(t);
    open(t);
    calls(t, [
      { tool: 'calculate', args: { expression: '1/3 + 1/6' } },
      { tool: 'calculate', args: { expression: 'x^2 - 3x + 2 = 0' } },
      { tool: 'calculate', args: { expression: 'sin(30)', degrees: true } },
      { tool: 'calculate', args: { expression: 'x + 1' } },
      { tool: 'calculate', args: { expression: 'alert(1)' } },
      { tool: 'calculate', args: {} },
      { tool: 'plot', args: { functions: ['x^2 - 4', 'x'], from: -5, to: 5 } },
      { tool: 'plot', args: { functions: [] } },
      { tool: 'plot', args: { functions: ['x', 'x', 'x', 'x', 'x'] } },
      { tool: 'plot', args: { functions: ['x'], from: 5, to: 1 } },
      { tool: 'plot', args: { functions: ['hello(x)'] } },
      { tool: 'calculate', args: { expression: '10 km in miles' } },
      { tool: 'calculate', args: { expression: '200 + 10%' } }
    ]);
    reply(t, /Hello from the self-test bridge/);
    noDialog(t);
    allAnswers(t, {
      1: [true, /^1\/3 \+ 1\/6 = 0\.5 \(exactly 1\/2\)$/], 2: [true, /Answer: x = 1 or x = 2\n[\s\S]*Steps:\n- /], 3: [true, /^sin\(30\) = 0\.5 \(angles in degrees\)$/],
      4: [false, /^There is an x in it\./], 5: [false, /^The Calculator can't read that/], 6: [false, /^expression is empty\.$/],
      7: [true, /```graph\nx\^2 - 4\nx\nx: -5 to 5\n```[\s\S]*Lowest nearby \(0, −4\)/], 8: [false, /^functions must be a list of 1 to 4/], 9: [false, /^functions must be a list of 1 to 4/],
      10: [false, /^from and to must both be numbers/], 11: [false, /^That can't be drawn/],
      12: [true, /^10 km = 6\.2137119 mi$/], 13: [true, /^200 \+ 10% = 220$/]
    });
  });
})();

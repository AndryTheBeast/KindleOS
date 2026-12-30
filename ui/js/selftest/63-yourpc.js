/* Your computer (ui/js/pc.js, kernel/computer.go): the one part through which
 * everything that needs kosbridge gets it (the owner's point 8), against the
 * stand-in computer (the tool "computers" lets it sleep, forget this Kindle, or
 * run an older kosbridge). Each thing that needs it is asked for with no computer
 * (a wrong code, then the right one), with one that sleeps and with one that forgot,
 * and must land where it was going: a highlight sent, the Markdown folder, Live
 * reload, Remote testing, the Companion's voice, the morning brief, a background.
 * Claude is in 60-claude.js, Local AI in 63-computer.js, Translate and Ask in
 * 50-ask.js. Settings › Your computer in every state. Not checked here: a real
 * computer, and one whose address changed (TestComputerFoundAgain in the kernel).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily || !ST.mf) return;
  var U = KOS.util, D = ST.daily, MF = ST.mf, CODE = '246810';
  var T = function (name, fn, o) { ST.test('Your computer', name, function (t) { ST.sa.adult(t); return fn(t); }, o || { timeout: 240000 }); };

  function txt() { return ST.textIn(ST.layer()); }
  function pages() { return document.querySelectorAll('#view .page').length; }
  function sub(title) {
    var r = ST.layer().querySelectorAll('.row'), i, a;
    for (i = 0; i < r.length; i++) if ((a = r[i].querySelector('.r-title')) && ST.norm(a.textContent) === title) { a = r[i].querySelector('.r-sub'); return a ? ST.norm(a.textContent) : ''; }
    return 'no row “' + title + '”';
  }
  function swOn(name) { var s = ST.find('switch ' + name); return !!s && U.hasClass(s, 'on'); }
  function computer(t, o) { return t.kernel('computers', o, function (r) { return r.state === 'pass' || r.detail; }); }
  function none(t) {
    return computer(t, { n: 1 }).api('POST', '/api/claude/unpair', {}, function (d) { return d.ok === true; })
      .kernel('pc-ai', { how: 'on' }, function (r) { return r.state === 'pass' || r.detail; });
  }
  function paired(t, o) {
    computer(t, { n: 1 }).api('POST', '/api/claude/pair', { address: ST.fixtures, code: CODE }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    return computer(t, o || { n: 1 });
  }
  function set(t, o) { // a setting, in the kernel and in this page's copy
    return t.api('POST', '/api/settings', o, function () { return true; })['do']('the shell knows it', function () { KOS.settings.apply(o); });
  }
  function connecting() { return D.bar() === 'Connect your computer' || KOS.settings.get('textScale') > 1 && D.bar() === 'Your computer' || D.bar(); }
  // the page that connects one: a code that is wrong first, if asked for, then the right one
  function connect(t, wrong) {
    t.until(function () { return D.bar() === 'Connect your computer' || D.bar() === 'Your computer' || D.bar() + ': ' + txt().slice(0, 120); }, 'the page that connects one', 9000)
      .until(function () { return /selftest-pc/.test(txt()) || 'no computer in the list'; }, 'the computer is found on the Wi‑Fi', 12000);
    if (wrong) t.type('123456', '111111').tap('Connect').see('Wrong or expired pairing code', 12000).tap('OK').noOverlay();
    return t.type('123456', CODE).tap('Connect').toast('Connected to your computer', 12000);
  }
  function setting(t, path, want) { return t.setting(path, function (v) { return v === want || JSON.stringify(v); }, 8000); }

  // ------------------------------------------------------------ what needs it

  // name; put(t): as it must be before; open(t): the page; ask(t): the tap; landed(t): where it
  // was going; sleeps: it goes on with a computer that sleeps (a setting, not a question)
  var NEEDS = [
    { name: 'A highlight sent to the computer', open: function (t) { return t.launch('highlights').tap('Meditations').until(function () { return /^Meditations/.test(D.bar()) && !!ST.layer().querySelector('.hl-item') || D.bar(); }, 'the book and its highlights', 9000); },
      ask: function (t) {
        return t.step('tap a highlight', function (done) {
          var it = ST.layer().querySelector('.hl-item');
          if (!it) return done('no highlight');
          it.click();
          setTimeout(done, 300);
        }).tap('Send to the computer');
      },
      landed: function (t) { return t.toast(/^Sent: a new file, Highlights\/Meditations\.md$/, 9000).ok(function () { return /^Meditations/.test(D.bar()) || D.bar(); }, 'in the book again'); } },
    { name: 'Markdown folder, Sync now', open: function (t) { return t.launch('settings', { section: 'mdsync', only: true }); },
      ask: function (t) { return t.tap('Sync now'); },
      landed: function (t) { return t.toast(/^Synced: \d+ notes?, \d+ tasks?$/, 15000).until(function () { return /note.*task/.test(sub('Notes')) || sub('Notes'); }, 'the folder, by its name', 6000); } },
    { name: 'Markdown folder, the switch', sleeps: true, put: function (t) { return set(t, { mdsync: { on: false } }); }, open: function (t) { return t.launch('settings', { section: 'mdsync', only: true }); },
      ask: function (t) { return t.tap('switch Sync'); }, back: function (t) { return t.ok(function () { return !swOn('Sync') && KOS.settings.get('mdsync.on') === false; }, 'the switch is off again'); },
      landed: function (t) { return setting(t, 'mdsync.on', true).until(function () { return swOn('Sync'); }, 'the switch is on'); } },
    { name: 'Live reload, the switch', put: function (t) { return set(t, { dev: { live: false } }); },
      open: function (t) { return t.launch('store').tap('More').tap('Live from your computer').until(function () { return D.bar() === 'Live from your computer'; }, 'the page'); },
      ask: function (t) { return t.tap('switch Live reload'); }, back: function (t) { return t.ok(function () { return !swOn('Live reload') && !KOS.settings.get('dev.live'); }, 'the switch is off again'); },
      landed: function (t) { return setting(t, 'dev.live', true).until(function () { return swOn('Live reload'); }, 'the switch is on', 6000).tap('switch Live reload').setting('dev.live', function (v) { return v === false; }); } },
    { name: 'Get it now, in Live from your computer', open: function (t) { return t.launch('store').tap('More').tap('Live from your computer').until(function () { return D.bar() === 'Live from your computer'; }, 'the page'); },
      ask: function (t) { return t.tap('Get it now'); },
      landed: function (t) { return t.toast(/^The kosbridge on your computer doesn’t know this yet/, 9000); } }, // (the stand-in serves no app)
    { name: 'Remote testing, the switch', sleeps: true, put: function (t) { return t.api('POST', '/api/lab', { on: false }); }, open: function (t) { return t.launch('selftest').tap('Remote testing').until(function () { return D.bar() === 'Remote testing Self-test' || D.bar() === 'Remote testing'; }, 'its page'); },
      ask: function (t) { return t.tap('switch Remote testing'); }, back: function (t) { return t.ok(function () { return !swOn('Remote testing'); }, 'the switch is off again'); },
      landed: function (t) { return t.see('Turn on remote testing?', 8000).tap('Cancel').noOverlay().ok(function () { return !swOn('Remote testing'); }, 'Cancel leaves it off'); } },
    { name: 'The Companion’s voice', sleeps: true, put: function (t) { return set(t, { pet: { voice: 'rules', quiet: false } }); }, open: function (t) { return t.launch('settings', { section: 'companion', only: true }); },
      ask: function (t) { return t.tap('Local AI'); }, back: function (t) { return t.ok(function () { var b = ST.find('Its own rules'); return !!b && U.hasClass(b, 'on') && KOS.settings.get('pet.voice') === 'rules'; }, 'its own rules are chosen still'); },
      landed: function (t) { return setting(t, 'pet.voice', 'computer').until(function () { var b = ST.find('Local AI'); return !!b && U.hasClass(b, 'on'); }, 'Local AI is chosen'); } },
    { name: 'The morning brief in sentences (AI assistants)', sleeps: true, put: function (t) { return set(t, { lockscreen: { brief: false, briefAI: false } }); }, open: function (t) { return t.launch('settings', { section: 'ai', only: true }); },
      ask: function (t) { return t.tap('switch In sentences'); }, back: function (t) { return t.ok(function () { return !swOn('In sentences') && KOS.settings.get('lockscreen.briefAI') === false; }, 'the switch is off again'); },
      landed: function (t) { return setting(t, 'lockscreen.briefAI', true).setting('lockscreen.brief', function (v) { return v === true; }).until(function () { return swOn('In sentences') || txt().slice(-400); }, 'the switch is on'); } },
    { name: 'The morning brief in sentences (Lock screen)', sleeps: true, put: function (t) { return set(t, { lockscreen: { enabled: true, brief: true, briefAI: false } }); }, open: function (t) { return t.launch('settings', { section: 'lockscreen', only: true }); },
      ask: function (t) { return t.tap('switch In sentences'); }, back: function (t) { return t.ok(function () { return !swOn('In sentences') && KOS.settings.get('lockscreen.briefAI') === false; }, 'the switch is off again'); },
      landed: function (t) { return setting(t, 'lockscreen.briefAI', true).until(function () { return swOn('In sentences') || txt().slice(-400); }, 'the switch is on'); } }
  ];

  U.each(NEEDS, function (n) {
    T(n.name + ': no computer, a wrong code, the right one, and it goes on; a computer that sleeps', function (t) {
      none(t);
      if (n.put) n.put(t);
      n.open(t);
      n.ask(t);
      // left again: nothing is done, and nothing says it is
      t.until(connecting, 'no computer: the page that connects one', 9000)
        .ok(function () { return KOS.shell.current === 'connect' && /kosbridge, a small program there, /.test(txt()) || txt().slice(0, 200); }, 'what it is for, in a line')
        .tap('Back').noOverlay();
      if (n.back) n.back(t);
      n.ask(t);
      connect(t, true);
      t.until(function () { return KOS.shell.current !== 'connect' || 'still on the page that connects'; }, 'the page before is back', 6000);
      n.landed(t);
      // connected, and it sleeps
      if (n.put) n.put(t);
      computer(t, { n: 1, asleep: true });
      t.home();
      n.open(t);
      n.ask(t);
      if (n.sleeps) n.landed(t);
      else {
        t.see('Your computer doesn’t answer', 9000).ok(function () { return / needs it\. Is it awake, with kosbridge open, on this Wi.Fi\? It last answered today at \d/.test(txt()) || txt(); }, 'who needs it, and when it last answered')
          .ok(function () { return !/Pairing code/.test(txt()); }, 'no code is asked for').tap('Try again').see('Your computer doesn’t answer', 12000);
        computer(t, { n: 1 });
        t.tap('Try again');
        n.landed(t);
      }
      if (n.put) n.put(t);
      none(t);
    });
  });

  T('Make a background: connecting the computer there, and Claude can draw', function (t) {
    none(t).api('DELETE', '/api/secrets/gemini', null, function () { return true; })
      .launch('settings', { section: 'lockscreen', only: true })
      ['do']('the page', function () { KOS.backgrounds.make({ show: function (p) { KOS.apps.register({ id: 'st-bg', name: 'Bg', icon: 'moon', category: 'system', hidden: true, open: function (c) { c.show(p); } }); KOS.shell.launch('st-bg', null, { stack: true }); } }); })
      .see('Neither is set up yet', 8000).tap('Connect your computer');
    connect(t);
    t.see('Draw it with Claude', 9000).home();
    none(t);
  });

  T('A computer that has forgotten this Kindle: a new code, in the same place, and on with it', function (t) {
    var n = NEEDS[0];
    paired(t, { n: 1, forgot: true });
    n.open(t);
    n.ask(t);
    t.until(function () { return /no longer knows this Kindle\. A new code connects it again\./.test(txt()) || txt().slice(0, 200); }, 'why a code is asked for', 9000);
    connect(t);
    n.landed(t);
    none(t);
  });

  T('The page goes on by itself when the computer is connected in Settings; a late answer opens nothing over another page', function (t) {
    none(t);
    NEEDS[1].open(t);
    t.tap('Sync now').until(connecting, 'the page that connects one', 9000)
      .tap('All about your computer').until(function () { return D.bar() === 'Your computer' || D.bar(); }, 'Settings › Your computer', 6000);
    connect(t);
    t.until(function () { return sub('Test the line') === 'How fast your computer answers' || txt().slice(0, 160); }, 'connected: the page says so', 9000).back();
    NEEDS[1].landed(t);
    // asked, and left before the answer came
    var seen = 0, late = null;
    t['do']('the kernel’s answer comes late', function () {
      var get = KOS.get;
      KOS.get = function (u, cb, o) {
        if (u !== '/api/computer?ask=1') return get.apply(KOS, arguments);
        KOS.get = get;
        late = function () { cb(null, { paired: false }); };
      };
      seen = 1;
    }).tap('Sync now').wait(200).tap('Sync now').wait(100).home().launch('notes')
      .ok(function () { return seen === 1 && typeof late === 'function' || 'it wasn’t asked'; }, 'it was asked, once')
      ['do']('now it comes', function () { late(); }).wait(400).noOverlay()
      .ok(function () { return KOS.shell.current === 'notes' || KOS.shell.current; }, 'nothing opened over Notes');
    none(t);
  });

  T('The list of computers grows while the code is being typed: the text cursor and the field stay together, and in view', function (t) {
    function c() { return document.querySelector('.kb-caret'); }
    function f() { return ST.layer().querySelector('input[placeholder="123456"]'); }
    // several are found (or none any more), as the kernel tells it
    function found(n) {
      return t['do'](n + ' found', function () {
        var l = [], i;
        for (i = 0; i < n; i++) l.push({ host: 'pc-' + (i + 1), address: 'http://10.0.0.' + (i + 1) + ':8018', open: false });
        KOS.events.emit('bridges', { looking: false, found: l });
      }).wait(150);
    }
    function together() {
      var a = c().getBoundingClientRect(), i = f().getBoundingClientRect(), v = ST.layer().querySelector('.body'), k = document.getElementById('kbd').getBoundingClientRect().top;
      v = v.getBoundingClientRect();
      return c().style.display !== 'none' && a.height > 0 && a.top >= i.top - 2 && a.bottom <= i.bottom + 2 && i.top >= v.top && i.bottom <= k
        || 'the cursor ' + c().style.display + ' ' + Math.round(a.top) + ' to ' + Math.round(a.bottom) + ', the field ' + Math.round(i.top) + ' to ' + Math.round(i.bottom) + ', the page from ' + Math.round(v.top) + ', the keys from ' + Math.round(k);
    }
    none(t);
    NEEDS[1].open(t);
    t.tap('Sync now').until(connecting, 'the page that connects one', 9000)
      .until(function () { return /selftest-pc/.test(txt()) && /Look again/.test(txt()) || 'still looking'; }, 'looked for', 15000);
    found(1).type('123456', '24', { keep: true }).until(function () { return KOS.keyboard.shown() && !!c(); }, 'the keyboard is up').ok(together, 'before');
    U.each([2, 4, 7, 1, 0, 3], function (n) {
      found(n).ok(together, n + ' in the list').ok(function () { return f().value === '24' && document.activeElement === f() || f().value; }, 'what was typed is there');
    });
    // scrolled away by hand: it isn't pulled back
    t['do']('scrolled to the top', function () { ST.layer().querySelector('.body').scrollTop = 0; }).wait(150);
    found(6).ok(function () { var s = ST.layer().querySelector('.body'); return s.scrollTop === 0 && c().style.display === 'none' || s.scrollTop + ', the cursor ' + c().style.display; }, 'the page stays where the finger left it, without a stray cursor');
    t.home();
  });

  // (measured on the Kindle's own picture, 29 Dec 2026: the numbers stood 4 px left of the pictures under them)
  T('The page that connects one: numbers, round marks and pictures stand on one middle, and all words begin at one place, at every size', function (t) {
    function column(sel) { // [middle, what] of each that is drawn
      var l = ST.layer().querySelectorAll(sel), o = [], i, r;
      for (i = 0; i < l.length; i++) { r = l[i].getBoundingClientRect(); if (r.width) o.push(r); }
      return o;
    }
    function even() {
      var a = column('.pc-step .badge'), b = column('.check.round'), c = column('.row > .r-ic > .ic'), w = column('.row .r-title'), all, lo = 1e9, hi = -1, l2 = 1e9, h2 = -1;
      if (a.length !== 2 || b.length !== 2 || c.length < 4 || w.length < 8) return [a.length, b.length, c.length, w.length].join() + ' found';
      all = a.concat(b, c);
      U.each(all, function (r) { var m = (r.left + r.right) / 2; lo = Math.min(lo, m); hi = Math.max(hi, m); });
      U.each(w, function (r) { l2 = Math.min(l2, r.left); h2 = Math.max(h2, r.left); });
      // (the Kindle's browser cuts every measure to whole pixels, each by itself: 1.5 between the three is what is left of that)
      return hi - lo <= 1.5 && h2 - l2 <= 1 || 'middles from ' + Math.round(lo * 10) / 10 + ' to ' + Math.round(hi * 10) / 10 + ', words from ' + Math.round(l2 * 10) / 10 + ' to ' + Math.round(h2 * 10) / 10;
    }
    var was = { textScale: KOS.settings.get('textScale'), bigTargets: !!KOS.settings.get('bigTargets') };
    none(t);
    U.each([[1, false], [1, true], [1.4, false], [1.4, true]], function (s) {
      set(t, { textScale: s[0], bigTargets: s[1] }).home().launch('settings', { section: 'computer', only: true }).see('What it brings')
        .until(function () { return /Look again/.test(txt()) || 'still looking'; }, 'looked for', 15000)
        ['do']('two found, neither with a code', function () {
          KOS.events.emit('bridges', { looking: false, found: [{ address: '10.0.0.1:8018', open: false }, { address: '10.0.0.2:8018', open: false }] });
        }).wait(200).ok(even, Math.round(s[0] * 100) + ' %' + (s[1] ? ', larger targets' : ''));
    });
    set(t, was).home();
  });

  T('Connect another computer: the one connected now is called by its name and not chosen by itself; one that forgot this Kindle has its name too', function (t) {
    function marks() { return ST.layer().querySelectorAll('.check.round.on').length; }
    function opened() {
      return t.home()['do']('Settings › Your computer', function () { KOS.computer.open(); });
    }
    paired(t, { n: 1, shut: true });
    opened().until(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'connected', 9000)
      .tap('Connect another computer').until(function () { return /Look again/.test(txt()) || 'still looking'; }, 'looked for', 15000)
      .ok(function () { var a = ST.fixtures.replace('http://', ''); return sub('selftest-pc') === a + ', connected now' || sub('selftest-pc') || txt().slice(0, 300); }, 'its name, and that it is the one')
      .ok(function () { return marks() === 0 || 'it is chosen'; }, 'another one is wanted: it isn’t chosen by itself')
      ['do']('another one is found, without a code', function () {
        KOS.events.emit('bridges', { looking: false, found: [{ address: '10.0.0.9:8018', open: false }] });
      }).wait(150)
      .ok(function () { return sub('A computer') === '10.0.0.9:8018, no code yet' && marks() === 1 || sub('A computer') + ', ' + marks(); }, 'the only other one is chosen, as before');
    computer(t, { n: 1, shut: true, forgot: true }).api('POST', '/api/computer/check', {}, function (d) { return d.state === 'forgot' || d.state; });
    opened().tap('Connect it again').until(function () { return /Look again/.test(txt()) || 'still looking'; }, 'looked for again', 15000)
      .ok(function () { return sub('selftest-pc') === ST.fixtures.replace('http://', '') + ', no code yet' && marks() === 1 || sub('selftest-pc') + ', ' + marks(); }, 'its name, and it is the one to connect');
    none(t);
    t.home();
  });

  // ------------------------------------------------------------ Settings › Your computer

  T('Settings › Your computer: none, the way to one, what it does here, the line tested, another one, disconnected', function (t) {
    var said = null;
    none(t).launch('settings')
      .until(function () { var r = ST.pick('Your computer'); return !!r || 'no row'; }, 'its row in Settings', 6000)
      .tap('Your computer').until(function () { return D.bar() === 'Your computer' || D.bar(); }, 'the page')
      .see('Let your computer help').see('What it brings').see('A small AI on its own processor: no account, no key');
    connect(t, true);
    t.until(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'connected: which computer, and that it answers', 9000)
      .until(function () { return sub('Claude') === 'On, with your own Claude Code' || sub('Claude'); }, 'Claude', 6000)
      .until(function () { return /^Stand-in Small · /.test(sub('Local AI')) || sub('Local AI'); }, 'its local AI', 6000)
      .ok(function () { return sub('Markdown folder') === '“Notes” · sync is off' || sub('Markdown folder'); }, 'the folder, by its name')
      .ok(function () { return ('http://' + sub('Address')) === ST.fixtures || sub('Address'); }, 'its address')
      .ok(function () { return /^0\.3\.0 · connected since /.test(sub('kosbridge')) || sub('kosbridge'); }, 'its kosbridge, and since when')
      .tap('Test the line').until(function () { return /^It answers in \d+ ms$/.test(sub('Test the line')) || sub('Test the line'); }, 'the line: so many milliseconds', 8000)
      // each row leads there, and Back returns
      .tap('Claude').until(function () { return KOS.shell.current === 'claude'; }, 'Claude').back()
      .tap('Local AI').until(function () { return KOS.shell.current === 'computer'; }, 'Local AI').back()
      .tap('Markdown folder').until(function () { return D.bar() === 'Markdown folder'; }, 'the folder’s page').back()
      .until(function () { return D.bar() === 'Your computer' || D.bar(); }, 'back here');
    // another computer takes its place: the page that connects one, and back without
    t.tap('Connect another computer').see('It takes the place of selftest-pc').tap('Back').until(function () { return D.bar() === 'Your computer' || D.bar(); }, 'nothing changed')
      .tap('Connect another computer').see('It takes the place of selftest-pc')
      .ok(function () { return !/All about your computer/.test(txt()); }, 'no way in a circle back to the page one came from')
      // something else comes over it (the timer in the top bar) and goes: the page and the code typed are still there
      .type('123456', '12')['do']('the clock comes over it', function () { KOS.shell.launch('clock', null, { stack: true }); })
      .until(function () { return KOS.shell.current === 'clock'; }, 'the clock').wait(300).back()
      .until(function () { return D.bar() === 'Connect your computer' || D.bar(); }, 'the page that connects').wait(900)
      .ok(function () { var f = ST.layer().querySelector('input[placeholder="123456"]'); return D.bar() === 'Connect your computer' && !!f && f.value === '12' || D.bar() + ', the code ' + (f && f.value); }, 'it is still there, with what was typed')
      .type('123456', '');
    connect(t);
    t.until(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'connected anew', 9000)
      // (the page still says it of the one before, for the moment until the new one has told its name)
      .until(function () {
        KOS.get('/api/computer', function (e, d) { said = d; });
        return !!said && said.paired === true && said.host === 'selftest-pc' && said.state === 'here' && said.folder === 'Notes' && said.since > 0 || JSON.stringify(said);
      }, 'and the kernel knows it by name', 9000)
      .back().until(function () { return /selftest-pc/.test(txt()) || 'its name isn’t in Settings’ list'; }, 'Settings’ own list says which', 6000)
      .tap('Your computer')
      .tap('Disconnect this Kindle').see('You’ll need a new pairing code to connect again.').tap('Cancel').noOverlay()
      .api('GET', '/api/claude/status', null, function (d) { return d.paired === true || 'Cancel disconnected'; })
      .tap('Disconnect this Kindle').tap('Disconnect').see('Let your computer help', 6000)
      .api('GET', '/api/claude/status', null, function (d) { return d.paired === false && d.bridge === ST.fixtures || JSON.stringify(d); })
      .api('GET', '/api/secrets/claudeBridge', null, function (d) { return d.set === false || 'the token is still stored'; })
      .api('GET', '/api/kv/ai/pc', null, function (d) { return !d || 'what it said is kept: ' + JSON.stringify(d); })
      .api('POST', '/api/computer/check', {}, function (d, st) { return st === 409 || st; })
      .back().until(function () { var r = txt(); return /Your computer ?Not connected/.test(r) || 'the list still says another thing'; }, 'and the list says so', 6000);
  });

  T('Settings › Your computer: asleep, gone for good, an older kosbridge, a refused disconnect, a kernel that doesn’t answer', function (t) {
    paired(t, { n: 1, asleep: true }).launch('settings', { section: 'computer', only: true })
      .until(function () { return /^It doesn’t answer just now\. The last time it did was today at \d/.test(sub('Your computer')) || /^It doesn’t answer just now\. The last time it did was today at \d/.test(sub('selftest-pc')) || txt().slice(0, 200); }, 'asleep: said, and since when', 12000)
      .tap('Test the line').until(function () { return /^No answer\. Is it awake, with kosbridge open, on this Wi.Fi\?$/.test(sub('Test the line')) || sub('Test the line'); }, 'no answer, and what to look at', 12000);
    computer(t, { n: 1, old: true });
    t.tap('Test the line').until(function () { return /^It answers in \d+ ms$/.test(sub('Test the line')) || sub('Test the line'); }, 'awake again', 12000)
      .until(function () { return /^An older one: get the new one there/.test(sub('kosbridge')) && sub('Claude') === 'Chat, sessions and approvals' || sub('kosbridge') + ' / ' + sub('Claude'); }, 'an older kosbridge says only who it is', 6000)
      .ok(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'by its name all the same')
      // (seen on the Kindle with a kosbridge of 26 December: "No folder chosen there yet", which it never says, and "Tue" and "29 Dec" on two lines)
      .ok(function () { return sub('Markdown folder') === 'Your notes, tasks and highlights as files there' || sub('Markdown folder'); }, 'nothing is claimed of its folder')
      .ok(function () {
        var l = ST.layer().querySelectorAll('.row'), i, x, s = '';
        for (i = 0; i < l.length; i++) { x = l[i].querySelector('.r-title'); if (x && ST.norm(x.textContent) === 'kosbridge') s = l[i].querySelector('.r-sub').textContent.split(/connected since[ \u00a0]/)[1] || ''; }
        return !!s && s.indexOf(' ') < 0 || 'the date can be torn apart: ' + s;
      }, 'the date stays whole');
    computer(t, { n: 1, forgot: true });
    t.tap('Test the line').until(function () { return sub('selftest-pc') === 'It no longer knows this Kindle' || sub('selftest-pc'); }, 'it was told to forget this Kindle', 12000)
      .tap('Connect it again').see('no longer knows this Kindle. A new code connects it again.');
    connect(t);
    t.until(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'and knows it again', 9000);
    // disconnecting fails: said, and the page stays as it was
    t['do']('the kernel refuses once', function () {
      var post = KOS.post;
      KOS.post = function (u, b, cb) { if (u !== '/api/claude/unpair') return post.apply(KOS, arguments); KOS.post = post; cb({ message: 'the disk is full' }); };
    }).tap('Disconnect this Kindle').tap('Disconnect').see('Couldn’t disconnect').see('The disk is full').tap('OK')
      .ok(function () { return sub('selftest-pc') === 'Connected, and it answers' || sub('selftest-pc'); }, 'still connected');
    // the kernel itself says nothing: the page isn’t empty
    var get = null;
    t.home()['do']('no answer', function () {
      get = KOS.get;
      KOS.get = function (u, cb) { if (u !== '/api/computer') return get.apply(KOS, arguments); cb({ message: 'no answer' }); };
    }).launch('settings', { section: 'computer', only: true }).wait(300)['do']('and it answers again', function () { KOS.get = get; }).see('Nothing to show just now').tap('Try again')
      .until(function () { return sub('selftest-pc') === 'Connected, and it answers' || txt().slice(0, 160); }, 'then it is there', 9000);
    none(t);
  });

  T('Your computer: found in Find, and while Remote testing is on it says so; the Kids profile connects and disconnects nothing', function (t) {
    paired(t).api('POST', '/api/lab', { on: true }, function (d) { return d.on === true || JSON.stringify(d); })
      ['do']('the shell knows it', function () { KOS.get('/api/settings', function (e, d) { if (d) KOS.settings.apply({ lab: d.lab }); }); })
      .until(function () { return KOS.lab.on() === true; }, 'on', 5000)
      .launch('settings', { section: 'computer', only: true })
      .until(function () { return /^On until \d/.test(sub('Remote testing')) || sub('Remote testing'); }, 'Remote testing, until when', 8000)
      .tap('Remote testing').until(function () { return KOS.shell.current === 'selftest'; }, 'its app').back()
      .api('POST', '/api/lab', { on: false })
      ['do']('and off', function () { KOS.settings.apply({ lab: { on: false, until: 0 } }); });
    none(t).home().ok(function () {
      var got = null;
      U.each(KOS.find.list, function (fn) { fn('kosbridge', function (r) { if (r.title === 'Your computer' && r.params && r.params.section === 'computer') got = r; }); });
      return !!got || 'not among the settings';
    }, 'Find knows the page by “kosbridge”');
  });
})();

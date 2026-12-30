/*
 * Your computer (KOS.computer): everything that needs kosbridge there, Claude,
 * Local AI, the Markdown folder, "Send to the computer", Remote testing, asks
 * this one part for it (the owner's point 8). Its home is Settings › Your
 * computer; whoever needs the computer shows the same few lines right where
 * they are, and then goes on with what was asked for.
 *
 *   need(o, then)      the one door. A computer that answers: then(state) at
 *                      once. None is connected (or it forgot this Kindle): the
 *                      page that connects it, and then(state) once it is. It
 *                      sleeps: that is said, with "Try again"; no code is asked
 *                      for. Nothing opens over a page opened meanwhile.
 *                      o: what    who needs it, at the head of a sentence ("Local AI")
 *                         head, line   the page's own words, when none is connected
 *                         icon    on its Connect button
 *                         asleep  true: one that sleeps now will do (a setting, not a question)
 *                         no()    it doesn't go on at once: a switch moves back until it does
 *   page(ctx, o, done) the page that connects one (o.why: said in place of o.line; o.since: another
 *                      than the one connected since then, asked for in Settings › Your computer)
 *   form(p, box, o, done)  its lines in any page; returns stop()
 *   about(ctx)         Settings › Your computer
 *   open()             that page, from anywhere; Back returns
 *   state(cb, ask)     what is known (kernel/computer.go); ask: it is asked first, 3 s at most
 *   aiLine(pc)         what its local AI does just now, in a line (pc: /api/ai's "computer")
 *   summary()          its name for Settings' own list; known(cb) reads it again: cb(state, changed)
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var C = KOS.computer = {};
  var GET_IT = 'github.com/AndryTheBeast/KindleOS/releases';

  C.state = function (cb, ask) {
    KOS.get('/api/computer' + (ask ? '?ask=1' : ''), function (err, d) { cb(err || !d ? null : d); }, { timeout: 12000 });
  };
  // (asked now; where nothing answers the kernel looks for it at another address: some seconds)
  function check(cb) { KOS.post('/api/computer/check', {}, function (err, d) { cb(err || !d ? null : d, err); }, { timeout: 60000 }); }
  C.open = function () { KOS.shell.launch('settings', { section: 'computer', only: true }, { stack: true }); };

  function day(d) { return KOS.time.dateShort(d).replace(/ /g, '\u00a0'); } // (never torn apart at a line's end)
  // "today at 14:05", "on 12 December"
  function when(ms) {
    var d = KOS.time.of(ms), days = Math.round((U.parseYmd(U.ymd(KOS.time.now())) - U.parseYmd(U.ymd(d))) / 86400000);
    return days <= 0 ? 'today at ' + KOS.time.clock(d) : days === 1 ? 'yesterday at ' + KOS.time.clock(d) : 'on ' + day(d);
  }

  var last = null; // {paired, host}, for Settings' own list
  C.summary = function () { return !last ? '' : last.paired ? last.host || 'Connected' : 'Not connected'; };
  C.known = function (cb) {
    C.state(function (d) {
      var was = C.summary();
      if (d) last = { paired: d.paired, host: d.host || '' };
      if (cb) cb(d, C.summary() !== was);
    });
  };

  // ------------------------------------------------------------ the one door

  var asking = null;
  C.need = function (o, then) {
    function no() { if (o.no) o.no(); }
    if (KOS.kids.on()) { no(); return ui.toast('That is for the Kindle\u2019s owner'); }
    if (asking) return no(); // (a second tap while the first is being answered)
    var me = asking = {}, on = KOS.shell.top(), slow = setTimeout(function () { ui.toast('Asking your computer\u2026'); }, 900);
    C.state(function (d) {
      clearTimeout(slow);
      if (asking === me) asking = null;
      if (KOS.shell.top() !== on) return; // (somewhere else by now)
      if (!d || !d.paired || d.state === 'forgot' || !o.asleep && d.state !== 'here') no();
      if (!d) return ui.toast('KindleOS didn\u2019t answer. Try again in a moment.');
      answered(o, d, then);
    }, !o.asleep);
  };
  function answered(o, d, then) {
    if (!d.paired || d.state === 'forgot') {
      return KOS.shell.launch('connect', { o: o, then: then, why: d.paired ? forgot(d) : '', now: d.paired ? d : null }, { stack: true });
    }
    if (!o.asleep && (d.state === 'away' || d.state === 'strange')) return away(o, d, then);
    then(d);
  }
  function forgot(d) { return 'kosbridge on ' + (d.host || 'your computer') + ' no longer knows this Kindle. A new code connects it again.'; }

  function away(o, d, then) {
    var box = h('div', { cls: 'dialog' }, [
      h('h2', { text: ui.lastTwo('Your computer doesn\u2019t answer') }),
      h('p', { text: ui.said(d.state === 'strange' ? o.what + ' needs it, and what answers at ' + d.address + ' isn\u2019t kosbridge. Is it open on your computer?'
        : o.what + ' needs it. Is it awake, with kosbridge open, on this Wi\u2011Fi?' + (d.seen ? ' It last answered ' + when(d.seen) + '.' : '')) }),
      h('button', { cls: 'btn block pc-all', text: 'All about your computer', onclick: function () { C.open(); } }) // (what is opened closes the dialog)
    ]);
    var close = ui.overlay(box);
    box.appendChild(h('div', { cls: 'btn-row' }, [
      h('button', { cls: 'btn', text: 'Cancel', onclick: function () { close(); } }),
      h('button', { cls: 'btn primary', text: 'Try again', onclick: function () { close(); again(o, then); } })
    ]));
    ui.fitButtons(box.lastChild);
    ui.fitDialog(box);
  }
  function again(o, then) {
    if (asking) return;
    var me = asking = {}, on = KOS.shell.top();
    var said = ui.toast('Looking for your computer\u2026', { ms: 60000 }); // (as long as check waits: it goes with the answer)
    check(function (d, err) {
      if (asking === me) asking = null;
      said(); // (also over the page one went on to; another message stays)
      if (KOS.shell.top() !== on) return;
      if (!d) return ui.toast(err ? err.message : 'KindleOS didn\u2019t answer. Try again in a moment.');
      answered(o, d, then);
    });
  }

  // ------------------------------------------------------------ connect

  // The computer is found on the Wi-Fi (kernel/bridgelook.go), so only the
  // code is typed. Its address can be typed too: Tailscale, or a network that
  // lets nobody look around. How to get kosbridge goes away once a computer
  // shows a code, unless something was begun on the page by then.
  // (o.now: the computer connected so far, as C.state says it. One without a code doesn't
  // tell its name; this one's is known.)
  function plain(a) { return String(a || '').replace(/^http:\/\//, ''); } // (as kosbridge shows it)
  C.form = function (p, box, o, done) {
    var steps = h('div', { cls: 'list boxed ticks pc-steps' }); // (ticks: larger targets widen the round marks' column, and all lists of a page with it)
    U.each([
      ['1', 'On your computer, download kosbridge from ' + GET_IT + ' and open it.'],
      ['2', 'It shows a 6\u2011digit code: type it here. Both on the same Wi\u2011Fi.']
    ], function (s) {
      var r = ui.row({ left: h('span', { cls: 'badge', text: s[0] }), title: s[1], wrap: true, cls: 'pc-step' });
      r.querySelector('.r-title').innerHTML = ui.breaks(s[1]);
      steps.appendChild(r);
    });
    box.appendChild(steps);
    box.appendChild(h('div', { cls: 'caps section-title', text: 'Computers near you' }));
    var where = box.appendChild(h('div', { cls: 'pc-where' }));
    var addr = ui.input(plain(S.get('claude.bridge', '')), '192.168.1.20:8018');
    var code = ui.input('', '123456', 'tel'); // digits only: the keyboard opens on 123
    code.setAttribute('maxlength', '6');
    var typed = false, pick = '', mine = false, st = { looking: true, found: [] }, drawn = '', gone = false;

    function known(c) { return !!o.now && plain(o.now.address) === plain(c.address); }
    function on(c) { return known(c) && o.now.state !== 'forgot'; }
    function draw() {
      // (only what changed: the list comes in while somebody types the code)
      var sig = JSON.stringify([typed, pick, st]);
      if (gone || sig === drawn) return;
      drawn = sig;
      if (!code.value && document.activeElement !== code && document.activeElement !== addr) {
        U.toggleClass(steps, 'hidden', !typed && !!st.found.length && st.found[0].open);
      }
      ui.clear(where);
      if (typed) {
        where.appendChild(ui.field('Address', addr));
        where.appendChild(h('button', { cls: 'btn block', html: KOS.icon('search') + 'Look on the Wi\u2011Fi', onclick: function () { typed = false; look(); } }));
        return p.refreshPager();
      }
      var l = h('div', { cls: 'list boxed ticks' });
      U.each(st.found, function (c) {
        l.appendChild(ui.row({ left: h('span', { cls: 'check round' + (c.address === pick ? ' on' : ''), html: KOS.icon('check'), role: 'radio' }),
          title: c.host || known(c) && o.now.host || 'A computer', titleWrap: true, sub: c.address + (on(c) ? ', connected now' : c.open ? '' : ', no code yet'), onclick: function () { pick = c.address; mine = true; draw(); } }));
      });
      if (!st.found.length) {
        l.appendChild(ui.row(st.looking ? { icon: 'wifi', title: 'Looking on your Wi\u2011Fi\u2026', sub: 'It takes a few seconds' }
          : { icon: 'wifiOff', title: 'No computer found', sub: 'Is kosbridge open on it, on the same Wi\u2011Fi?', wrap: true }));
      }
      if (!st.looking) l.appendChild(ui.row({ icon: 'refresh', title: 'Look again', onclick: look }));
      l.appendChild(ui.row({ icon: 'keyboard', title: 'Type the address', chevron: true, onclick: function () { typed = true; draw(); } }));
      where.appendChild(l);
      p.refreshPager();
    }
    function take(s) {
      if (!s || !s.found) return;
      st = s;
      var there = false;
      U.each(s.found, function (c) { if (c.address === pick) there = true; });
      // The one that shows a code; the only one in any case, once all have had
      // their time to answer (but not the one connected now: another is wanted).
      // A choice made by hand stays.
      if (!there || !mine) {
        mine = false;
        pick = s.found.length && (s.found[0].open || s.found.length === 1 && !s.looking && !on(s.found[0])) ? s.found[0].address : '';
      }
      draw();
    }
    function look() {
      st = { looking: true, found: [] };
      draw();
      KOS.post('/api/claude/find', {}, function (err, s) { take(err ? { looking: false, found: [] } : s); });
    }
    KOS.events.on('bridges', take);
    // the kernel keeps the last address (pairing saves it there, not in this
    // page's copy of the settings): offer it again after a disconnect
    KOS.get('/api/claude/status', function (err, s) {
      if (!err && s && s.bridge && !addr.value) addr.value = plain(s.bridge);
    });
    look();

    var label = KOS.icon(o.icon || 'laptop') + 'Connect';
    box.appendChild(ui.field('Pairing code', code));
    var go = box.appendChild(h('button', { cls: 'btn primary block', html: label }));
    box.appendChild(h('p', { cls: 'small muted pc-note', text: 'A code lasts 10 minutes and works once. \u201CNew code\u201D on the computer makes another.' }));
    ui.tap(go, function () {
      var to = typed ? addr.value.replace(/\s/g, '') : pick;
      if (!to && typed) return ui.need(addr, 'Enter the address kosbridge shows');
      if (!to) return ui.toast(st.found.length ? 'Choose your computer first' : st.looking ? 'Still looking for your computer' : 'No computer found yet: look again, or type its address');
      if (!code.value.replace(/\s/g, '')) return ui.need(code, 'Enter the 6\u2011digit code kosbridge shows');
      go.disabled = true;
      go.innerHTML = 'Connecting\u2026';
      KOS.post('/api/claude/pair', { address: to, code: code.value }, function (err) {
        go.disabled = false;
        go.innerHTML = label;
        if (err) return gone || ui.alert('Couldn\u2019t connect', err.message);
        if (KOS.ask) KOS.ask.look(); // (who can be asked now: Claude, its local AI)
        // (left meanwhile: it is connected all the same, and what had been asked for is not done behind somebody's back)
        ui.toast('Connected to your computer');
        if (!gone) C.state(function (d) { if (!gone) done(d || { paired: true }); });
      }, { timeout: 15000 });
    });
    return function () {
      if (gone) return;
      gone = true;
      KOS.events.off('bridges', take);
    };
  };

  C.page = function (ctx, o, done) {
    var p = ui.page({ title: o.title || 'Connect your computer', short: 'Your computer' }), b = p.body;
    b.appendChild(h('h2', { text: ui.lastTwo(o.head || o.what + ' needs your computer') }));
    b.appendChild(h('p', { cls: 'muted pc-line', text: ui.said(o.why || o.line || 'kosbridge, a small program there, does its part.') }));
    var once = false, stop = C.form(p, b, o, end);
    // (another page over this one, "All about your computer" tapped as it connected: onShow ends it)
    function end(d) { if (once || !ctx.front(p)) return; once = true; done(d); }
    if (!o.since) b.appendChild(h('button', { cls: 'btn block', html: KOS.icon('info') + 'All about your computer', onclick: C.open })); // (it came from there)
    p.onClose = function () { once = true; stop(); };
    // Connected in Settings meanwhile, by the button above. A page over this one closes too (the timer
    // in the top bar): for another computer the one connected before counts for nothing, the code
    // typed by then went away with the page.
    p.onShow = function () { C.state(function (d) { if (d && d.paired && d.state !== 'forgot' && d.since !== o.since && ctx.front(p)) end(d); }); };
    return p;
  };

  // It opens over the page that asked, as Ask does; Home doesn't show it.
  KOS.apps.register({
    id: 'connect', name: 'Your computer', icon: 'laptop', category: 'system', hidden: true,
    description: 'Connect your computer',
    open: function (ctx) {
      var a = ctx.params, o = a.o || { what: 'KindleOS' };
      ctx.show(C.page(ctx, { what: o.what, title: o.title, head: o.head, line: o.line, icon: o.icon, why: a.why, now: a.now }, function (d) {
        ctx.back();
        if (a.then) a.then(d);
      }));
    }
  });

  // ------------------------------------------------------------ Settings › Your computer

  C.aiLine = function (pc) {
    return !pc.paired ? 'Not connected yet' : pc.old ? 'Its kosbridge is an older one, without a local AI'
      : !pc.ready ? ui.said(String(pc.why || 'Its local AI isn\u2019t set up yet').replace(/\.$/, '')) : pc.away ? (pc.model ? pc.model + ' \u00B7 ' : '') + 'it doesn\u2019t answer just now'
      : (pc.model ? pc.model + ' \u00B7 ' : '') + (pc.state === 'ready' ? 'awake' : pc.state === 'starting' ? 'starting' : 'sleeps until you ask');
  };

  C.about = function (ctx) {
    var p = ui.page({ title: 'Your computer' });
    var st = null, ai = null, yours = null, stop = null, gone = false, busy = false, asked = false, line = '', rows = null;
    function sub(r, t) { var s = r && r.querySelector('.r-sub'); if (s) ui.line(s, t); }
    function heading(t) { p.body.appendChild(h('div', { cls: 'caps section-title', text: t })); }

    function stateLine() {
      return st.state === 'here' ? 'Connected, and it answers' : st.state === 'forgot' ? 'It no longer knows this Kindle'
        : st.state === 'strange' ? 'What answers at its address isn\u2019t kosbridge'
        : st.state === 'away' ? 'It doesn\u2019t answer just now' + (st.seen ? '. The last time it did was ' + when(st.seen) : '')
        : 'Connected \u00B7 asking it\u2026';
    }
    function claudeLine() {
      var c = st.claude;
      return S.get('ai.only', false) ? 'Off: only your computer is asked' : !c ? 'Chat, sessions and approvals' : !c.on ? 'Switched off in kosbridge there'
        : !c.there ? 'Claude Code isn\u2019t on your computer yet' : 'On, with your own Claude Code';
    }
    function folderLine() {
      return !st.version ? 'Your notes, tasks and highlights as files there' // (an older kosbridge doesn't tell of its folder)
        : !st.folder ? 'No folder chosen there yet' : '\u201C' + st.folder + '\u201D \u00B7 ' + (S.get('mdsync.on', false) ? 'in step with your notes and tasks' : 'sync is off');
    }
    function labLine() { return 'On until ' + KOS.time.clock(KOS.time.of(+S.get('lab.until', 0))); }
    function program() {
      return (st.version ? st.version : st.state === 'here' ? 'An older one: get the new one there' : 'Not known yet') + (st.since ? ' \u00B7 connected since ' + day(KOS.time.of(st.since)) : '');
    }
    // what stands on the page depends on this; the lines in it are put in place without a redraw
    function shape() { return !st ? 'wait' : !st.paired ? 'none' : [st.state === 'forgot', !!(KOS.lab && KOS.lab.on())].join(); }

    function draw() {
      if (gone) return;
      if (!rows || rows.shape !== shape()) build();
      if (st && st.paired) {
        var t = rows.pc.querySelector('.r-title'), name = st.host || 'Your computer';
        if (t.textContent !== name) ui.line(t, name);
        sub(rows.pc, stateLine());
        sub(rows.test, line || 'How fast your computer answers');
        sub(rows.claude, claudeLine());
        sub(rows.ai, ai ? C.aiLine(ai) : 'Checking\u2026');
        sub(rows.yours, KOS.yours.line(yours));
        sub(rows.folder, folderLine());
        if (rows.lab) sub(rows.lab, labLine());
        sub(rows.addr, st.address || '');
        sub(rows.prog, program());
      }
      p.refreshPager();
    }
    function row(list, icon, title, onclick, chevron) {
      return list.appendChild(ui.row({ icon: icon, title: title, titleWrap: true, sub: '\u2026', wrap: true, chevron: chevron, onclick: onclick }));
    }
    function build() {
      if (stop) stop();
      stop = null;
      rows = { shape: shape() };
      ui.clear(p.body);
      if (!st) return p.body.appendChild(h('div', { cls: 'list boxed' }, ui.row({ icon: 'laptop', title: 'Looking\u2026' })));
      if (!st.paired) return none();
      var l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      rows.pc = row(l, 'laptop', st.host || 'Your computer');
      if (st.state === 'forgot') l.appendChild(ui.row({ icon: 'link', title: 'Connect it again', sub: 'With a new code from kosbridge there', wrap: true, chevron: true, onclick: function () { other(forgot(st)); } }));
      else rows.test = row(l, 'gauge', 'Test the line', test);
      heading('What it does here');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      rows.claude = row(l, 'sparkle', 'Claude', function () { KOS.shell.launch('claude', null, { stack: true }); }, true);
      rows.ai = row(l, 'localai', 'Local AI', function () { KOS.shell.launch('computer', null, { stack: true }); }, true);
      rows.yours = row(l, 'folder', 'Your folder', function () { KOS.shell.launch('settings', { section: 'folder', only: true }, { stack: true }); }, true);
      rows.folder = row(l, 'refresh', 'Markdown folder', function () { KOS.shell.launch('settings', { section: 'mdsync', only: true }, { stack: true }); }, true);
      if (KOS.lab && KOS.lab.on()) rows.lab = row(l, 'remote', 'Remote testing', function () { KOS.shell.launch('selftest', null, { stack: true }); }, true);
      heading('The connection');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      rows.addr = row(l, 'wifi', 'Address');
      rows.prog = row(l, 'info', 'kosbridge');
      l.appendChild(ui.row({ icon: 'swap', title: 'Connect another computer', sub: 'It takes this one\u2019s place', wrap: true, chevron: true, onclick: function () { other(''); } }));
      p.body.appendChild(h('button', { cls: 'btn danger block', style: 'margin-top:1rem', html: KOS.icon('exit') + 'Disconnect this Kindle', onclick: disconnect }));
      p.body.appendChild(h('p', { cls: 'small muted pc-note', text: ui.said('What goes between the two stays on your own network. The Kindle keeps the token it got for the code, and nothing of your accounts.') }));
    }
    function none() {
      p.body.appendChild(h('h2', { text: ui.lastTwo('Let your computer help') }));
      p.body.appendChild(h('p', { cls: 'muted pc-line', text: ui.said('kosbridge, a small program there, lends this Kindle what a computer can do. It is connected once, and every app here uses it.') }));
      stop = C.form(p, p.body, {}, function (d) { st = d; last = { paired: true, host: d.host || '' }; load(true); });
      heading('What it brings');
      var l = p.body.appendChild(h('div', { cls: 'list boxed ticks' }));
      U.each([['sparkle', 'Claude', 'Chat, sessions and approvals, with your own Claude Code'], ['localai', 'Local AI', 'A small AI on its own processor: no account, no key'],
        ['folder', 'Your folder', 'Books, pictures and documents you put into it come here, made ready for E-Ink'], ['refresh', 'Markdown folder', 'Your notes, tasks and highlights as files there']], function (x) {
        l.appendChild(ui.row({ icon: x[0], title: x[1], sub: x[2], wrap: true }));
      });
    }
    function other(why) {
      ctx.show(C.page(ctx, { what: 'KindleOS', now: st, since: st.since || 1, head: why ? 'Connect it again' : 'Connect another computer', why: why || 'It takes the place of ' + (st.host || 'the one connected now') + ': this Kindle uses one computer at a time.' },
        function (d) { st = d; line = ''; ctx.back(); }));
    }
    function test() {
      if (busy) return;
      busy = true;
      line = 'Asking it\u2026';
      draw();
      var t0 = Date.now(), slow = setTimeout(function () { if (busy) { line = 'Nothing yet: looking for it at another address\u2026'; draw(); } }, 3600);
      check(function (d, err) {
        clearTimeout(slow);
        busy = false;
        if (d) st = d;
        line = !d ? ui.said(err ? err.message : 'KindleOS didn\u2019t answer') : d.state === 'here' ? 'It answers in ' + (d.ms || Date.now() - t0) + ' ms' + (d.moved ? ', at a new address' : '')
          : d.state === 'away' ? 'No answer. Is it awake, with kosbridge open, on this Wi\u2011Fi?' : stateLine();
        draw();
      });
    }
    function disconnect() {
      ui.confirm('Disconnect?', 'You\u2019ll need a new pairing code to connect again.', 'Disconnect', function () {
        KOS.post('/api/claude/unpair', {}, function (err) {
          if (err) return ui.alert('Couldn\u2019t disconnect', err.message);
          if (KOS.ask) KOS.ask.look();
          st = { paired: false };
          last = { paired: false, host: '' };
          line = '';
          draw();
          if (p.scroller) p.scroller.scrollTop = 0;
        });
      }, true);
    }
    function load(fresh) {
      C.state(function (d) {
        if (gone) return;
        if (d) st = d;
        else if (!st) { // (the kernel itself didn't answer)
          ui.clear(p.body).appendChild(ui.empty('laptop', 'Nothing to show just now', 'KindleOS didn\u2019t answer. Try again in a moment.', { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
          return p.refreshPager();
        }
        if (d) last = { paired: d.paired, host: d.host || '' };
        draw();
        KOS.get('/api/folder', function (err, r) { if (!gone && !err && r) { yours = r; draw(); } });
        // first what is known, at once; then the computer is asked
        if (fresh && st.paired) {
          C.state(function (e) { if (e && !gone) { st = e; draw(); } }, true);
          KOS.get('/api/ai?fresh=1', function (err, r) { if (!gone && r && r.computer) { ai = r.computer; draw(); } });
        }
      });
    }
    p.onShow = function () { if (asked) load(true); };
    p.onClose = function () { gone = true; if (stop) stop(); };
    draw();
    ctx.show(p);
    asked = true;
    load(true);
  };
})(window.KOS);

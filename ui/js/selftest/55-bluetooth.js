/* Bluetooth (ui/js/bluetooth.js, kernel/bluetooth.go), against the stand-in for Amazon's
 * service (kernel/btpretend.go), which can refuse, be silent, get stuck, or lose what was
 * connected: the tile right of Wi-Fi, Settings › Bluetooth from nothing to a paired pair of
 * headphones and back, everything that can go wrong, thirty things near by, the bell of a
 * timer and of Focus, "off by itself", and a Kindle on which it isn't allowed (yet).
 * The Self-test's kernel always has the stand-in: on a real Kindle too, nothing here
 * touches the Kindle's own Bluetooth. What that does is seen step by step, by hand.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.sa || !ST.kit) return;
  var U = KOS.util, B = KOS.bluetooth, K = ST.kit, A = ST.sa;
  var ADA = '02:00:5E:10:00:01', FAST = 0.15;
  var T = function (name, fn, o) {
    ST.test('Bluetooth', name, function (t) {
      A.adult(t);
      K.save(t, ['clock/timer', 'focus/state', 'focus/log'], ['bluetooth', 'font', 'textScale', 'bigTargets', 'scrollMode']);
      sim(t, { how: 'reset', factor: FAST });
      asked(t);
      fn(t);
      sim(t, { how: 'reset', factor: 1 });
      K.restore(t);
      asked(t);
    }, o || { timeout: 240000 });
  };
  var played = 0;
  function sim(t, o) { return t.api('POST', '/api/sim/bluetooth', o, function (d) { played = d.played; return d.ok === true; }); }
  function asked(t) { return t.step('the page asks how it stands', function (done) { B.ask(function (d) { done(d ? null : 'no answer'); }); }); }
  function state(t, what, fn, ms) { return t.until(function () { var s = B.known(); return !!s && fn(s) === true || JSON.stringify(s).slice(0, 400); }, what, ms || 15000); }
  function quiet(s) { return !s.busy; }

  function tiles() { return document.querySelectorAll('#overlay .qs-tile'); }
  function tile() { return tiles()[1]; }
  function word() { return ST.norm(tile().textContent); }
  function black() { return U.hasClass(tile(), 'on'); }
  function quick(t) { return t.tap(A.stat).until(function () { return tiles().length === 12; }, 'Quick settings, twelve tiles'); }
  function shut(t) { return t.tap('$#overlay .scrim').noOverlay(); }
  // the word stands in its tile's middle by its ink, whole or with dots of its own
  function middle() {
    var w = tile().firstChild.lastChild, k = KOS.ui.inkSpan(w), b = tile().firstChild.getBoundingClientRect(), l = k.left - b.left, r = b.right - k.right;
    return w.scrollWidth <= w.clientWidth + 1 && l > 2 && Math.abs(l - r) <= ST.near(2) || word() + ': ' + l.toFixed(1) + ' px at its left, ' + r.toFixed(1) + ' at its right';
  }
  function bar() { var b = ST.layer().querySelector('.bar .tab, .bar'); return b ? ST.norm(b.textContent) : ''; }
  function page(t) {
    return t.launch('settings', { section: 'bluetooth', only: true }).until(function () { return /^Bluetooth/.test(bar()) && !/Asking/.test(sub('Bluetooth')); }, 'Settings \u203A Bluetooth');
  }
  function rows() {
    var out = [];
    U.each(ST.layer().querySelectorAll('.row'), function (r) { var a = r.querySelector('.r-title'), s = r.querySelector('.r-sub'); out.push({ el: r, t: a ? ST.norm(a.textContent) : '', s: s ? ST.norm(s.textContent) : '' }); });
    return out;
  }
  function row(title) { return rows().filter(function (r) { return r.t === title; })[0] || null; }
  function sub(title) { var r = row(title); return r ? r.s : 'no row \u201C' + title + '\u201D among ' + rows().map(function (x) { return x.t; }).join(', '); }
  function says(t, title, want, ms) { return t.until(function () { var s = sub(title); return (want instanceof RegExp ? want.test(s) : s === want) || s + ' \u00B7 ' + JSON.stringify(B.known()).slice(0, 300); }, '\u201C' + title + '\u201D: ' + want, ms || 12000); }
  function sw() { return row('Bluetooth').el.querySelector('.switch'); }
  function flip(t) { return t.step('the switch', function (done) { var s = sw(); if (!s || U.hasClass(s, 'hidden')) return done('no switch'); s.click(); done(); }); }
  function pick(t, title) { return t.step('tap ' + title, function (done) { var r = row(title); if (!r) return done(sub(title)); r.el.click(); setTimeout(done, 250); }); }
  // on, and Ada's headphones paired
  function paired(t) {
    return t.api('POST', '/api/bluetooth', { on: true }, function (d) { return d.busy === 'on' || JSON.stringify(d); }) && state(t, 'it is on', function (s) { return s.on && quiet(s); })
      .api('POST', '/api/bluetooth', { look: true }, function (d) { return d.busy === 'look'; }) && state(t, 'it has looked', function (s) { return s.looked > 0 && quiet(s); })
      .api('POST', '/api/bluetooth', { pair: ADA }, function (d) { return d.busy === 'pair'; }) && state(t, 'paired and connected', function (s) { return quiet(s) && s.mine.length === 1 && s.mine[0].on; });
  }

  T('The tile: right of Wi\u2011Fi; a tap turns it on and off; it says what is connected, a long name cut in its middle, in every font; held, its page opens', function (t) {
    quick(t)
      .ok(function () { return ST.norm(tiles()[0].textContent) === 'Wi-Fi' && word() === 'Bluetooth' && !black() || word(); }, 'it stands right of Wi\u2011Fi, off')
      .ok(middle, 'its word in the middle')
      .step('a tap', function (done) { tile().click(); done(); })
      .ok(function () { return black() && B.known().busy === 'on' || JSON.stringify(B.known()).slice(0, 200); }, 'black at once, before the kernel has answered')
      .until(function () { var s = B.known(); return s.on && !s.busy && black() && word() === 'Bluetooth'; }, 'it is on', 9000)
      .step('another tap', function (done) { tile().click(); done(); })
      .until(function () { var s = B.known(); return !s.on && !s.busy && !black(); }, 'off again', 9000);
    shut(t);
    paired(t);
    U.each([['sans', 1, false], ['serif', 1, false], ['mono', 1, false], ['mono', 1.4, true]], function (l) {
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t.home().step(l[0] + ' ' + l[1] + ': the word stands in its place when the sheet is drawn for the first time', function (done) {
        KOS.shell.quickSettings();
        var m = middle(), s = word();
        done(m !== true ? m : /\u2026$|phones$/.test(s) ? null : s);
      });
      t.until(function () { return black() && /^Ada\u2019s hea.*(\u2026|phones)$/.test(word()) || word(); }, l[0] + ' ' + l[1] + ': whose headphones they are').until(middle, 'in the middle of the tile', 3000);
      shut(t);
    });
    K.set(t, { font: 'sans', textScale: 1, bigTargets: false });
    quick(t);
    sim(t, { how: 'leaves' }).until(function () { return word() === 'Bluetooth' && black() || word(); }, 'they went out of reach: its own name again, still on')
      .ok(middle, 'in the middle');
    sim(t, { how: 'sleep' }).until(function () { return !black() && !B.known().on || word(); }, 'the Kindle has slept, and Amazon\u2019s service has it off: the tile knows');
    t.hold('$#overlay .qs-tile:nth-child(2)').noOverlay().until(function () { return /^Bluetooth/.test(bar()) || bar(); }, 'held: Settings \u203A Bluetooth')
      .back();
  });

  T('Other tiles held open their places too: Wi\u2011Fi, the saver, Dark; and nothing is switched by it', function (t) {
    var was = '';
    U.each([[0, 'Wi-Fi'], [2, 'Battery'], [3, 'Appearance']], function (w) {
      t.home();
      quick(t)['do']('as it was', function () { was = JSON.stringify([KOS.shell.status.wifiOn, KOS.settings.get('batterySaver.enabled'), KOS.settings.get('theme')]); })
        .hold('$#overlay .qs-tile:nth-child(' + (w[0] + 1) + ')').noOverlay()
        .until(function () { return bar().indexOf(w[1]) === 0 || bar(); }, 'Settings \u203A ' + w[1])
        .ok(function () { var now = JSON.stringify([KOS.shell.status.wifiOn, KOS.settings.get('batterySaver.enabled'), KOS.settings.get('theme')]); return now === was || now + ', before ' + was; }, 'nothing was switched')
        .back();
    });
  });

  T('From nothing to headphones and back: on, it looks by itself, pair, a sound, disconnect, connect, another one takes over, forget, off', function (t) {
    page(t).ok(function () { return sub('Bluetooth') === 'Off' && sub('None yet') === 'Turn Bluetooth on to pair one' && !row('Look for devices') || rows().map(function (r) { return r.t + ': ' + r.s; }).join(' | '); }, 'off, nothing paired, nothing to look for');
    flip(t);
    says(t, 'Bluetooth', 'On, nothing connected')
      .until(function () { return !!row('Looking\u2026'); }, 'it looks by itself, for nothing is paired yet')
      .until(function () { return !!row('Ada\u2019s headphones') && !!row('Kitchen speaker') && !!row('Look again'); }, 'two are found')
      .ok(function () { return !row('Folding keyboard') && !row('No name'); }, 'what it can do nothing with isn\u2019t offered');
    pick(t, 'Ada\u2019s headphones').until(function () { return /^(Pairing|Connect)/.test(sub('Ada\u2019s headphones')) || sub('Ada\u2019s headphones'); }, 'it says that it pairs');
    says(t, 'Bluetooth', 'Connected to Ada\u2019s headphones');
    says(t, 'Ada\u2019s headphones', 'Connected').ok(function () { return rows().filter(function (r) { return r.t === 'Ada\u2019s headphones'; }).length === 1; }, 'among my devices, no longer under what is near');
    state(t, 'it is at rest', quiet);
    sim(t, {});
    var before = 0;
    t['do']('so many sounds so far', function () { before = played; });
    pick(t, 'Ada\u2019s headphones').see('Play a sound there').see('Forget').tap('Play a sound there').noOverlay();
    state(t, 'played', quiet);
    sim(t, {}).ok(function () { return played === before + 1 || played + ' after ' + before; }, 'one sound');
    pick(t, 'Ada\u2019s headphones').tap('Disconnect');
    says(t, 'Ada\u2019s headphones', /^Not connected \u00B7 last used /);
    says(t, 'Bluetooth', 'On, nothing connected');
    state(t, 'it is at rest', quiet);
    pick(t, 'Ada\u2019s headphones').tap('Connect');
    says(t, 'Ada\u2019s headphones', 'Connected');
    state(t, 'it is at rest', quiet);
    pick(t, 'Kitchen speaker');
    says(t, 'Bluetooth', 'Connected to Kitchen speaker');
    says(t, 'Ada\u2019s headphones', /^Not connected/);
    state(t, 'it is at rest', quiet);
    pick(t, 'Ada\u2019s headphones').tap('Forget').see('Forget Ada\u2019s headphones?').tap('Cancel').noOverlay().ok(function () { return !!row('Ada\u2019s headphones'); }, 'Cancel: still there');
    pick(t, 'Ada\u2019s headphones').tap('Forget').tap('Forget').noOverlay().until(function () { return B.known().mine.length === 1; }, 'forgotten');
    state(t, 'it is at rest', quiet);
    flip(t);
    says(t, 'Bluetooth', 'Off').ok(function () { return !!row('Kitchen speaker') && !row('Look again') && !row('Look for devices'); }, 'off: my own things stay, what was near is gone');
    // from here one tap brings back both
    pick(t, 'Kitchen speaker').ok(function () { return ST.textIn(document.getElementById('overlay')).indexOf('Forget') < 0; }, 'off, nothing can be forgotten').tap('Turn on and connect');
    says(t, 'Bluetooth', 'Connected to Kitchen speaker');
    t.launch('settings').until(function () { return K.row('Bluetooth') && ST.norm(K.row('Bluetooth').querySelector('.r-end').textContent) === 'Connected' || 'the row says ' + (K.row('Bluetooth') && K.row('Bluetooth').textContent); }, 'Settings\u2019 own list says that something is connected');
  });

  T('What can go wrong is said in its place, and the switch goes back: refused, stuck, silent, VoiceView on, nothing near, one that doesn\u2019t answer; from the tile it is a message', function (t) {
    page(t);
    sim(t, { how: 'no' });
    flip(t);
    says(t, 'Bluetooth', 'The Kindle\u2019s Bluetooth service said no.').ok(function () { return !U.hasClass(sw(), 'on'); }, 'the switch is back');
    sim(t, { how: 'stuck' });
    flip(t);
    says(t, 'Bluetooth', 'It didn\u2019t come on.').ok(function () { return !U.hasClass(sw(), 'on'); }, 'the switch is back');
    sim(t, { how: 'silent' });
    says(t, 'Bluetooth', 'The Kindle\u2019s Bluetooth service doesn\u2019t answer.').ok(function () { return U.hasClass(sw(), 'hidden'); }, 'nothing to switch');
    sim(t, { how: 'reader' });
    says(t, 'Bluetooth', /VoiceView.*first\.$/).ok(function () { return U.hasClass(sw(), 'hidden') && !row('Look for devices'); }, 'nothing to switch, nothing to look for');
    t.home();
    quick(t).step('the tile, tapped', function (done) { tile().click(); done(); }).noOverlay().until(function () { return /^Bluetooth/.test(bar()) || bar(); }, 'leads to the page that says why');
    sim(t, { how: 'empty' });
    says(t, 'Bluetooth', /^(Off|It didn\u2019t come on\.)$/); // (what went wrong last stands for a minute)
    flip(t);
    t.until(function () { return !!row('Nothing found') && /pairing, and near/.test(sub('Nothing found')); }, 'nothing near: it says what to do', 15000);
    sim(t, { how: '' });
    pick(t, 'Look again').until(function () { return !!row('Ada\u2019s headphones') && !!row('Look again'); }, 'found now', 15000);
    sim(t, { how: 'shy', addr: ADA });
    pick(t, 'Ada\u2019s headphones');
    says(t, 'Bluetooth', /^Ada\u2019s headphones didn\u2019t answer\. Put it into pairing/, 20000).ok(function () { return sub('Ada\u2019s headphones') === 'Tap to pair' && !!row('None yet'); }, 'it isn\u2019t among mine');
    flip(t);
    says(t, 'Bluetooth', 'Off');
    sim(t, { how: 'stuck' });
    t.home();
    quick(t).step('the tile, tapped', function (done) { tile().click(); done(); }).toast('It didn\u2019t come on.', 9000).until(function () { return !black(); }, 'white again');
    shut(t);
  });

  T('Two things at once, and the page left in the middle: the second is told to wait, and what goes on goes on', function (t) {
    sim(t, { how: 'reset', factor: 3 }); // (slow: the page is left while it still turns on, on the Kindle too)
    page(t);
    flip(t);
    says(t, 'Bluetooth', 'Turning on\u2026');
    flip(t).toast('One moment: it is still at the last thing.', 5000).ok(function () { return U.hasClass(sw(), 'on') || !B.known().busy; }, 'the switch shows what goes on');
    t.home();
    sim(t, { factor: 1 });
    state(t, 'it came on all the same', function (s) { return s.on && quiet(s); });
    page(t).until(function () { return !!row('Looking\u2026'); }, 'it looks');
    t.until(function () { return !!row('Ada\u2019s headphones') && B.known().busy === 'look'; }, 'the first is there while it still looks', 15000);
    pick(t, 'Ada\u2019s headphones').toast('Still looking: a few seconds more').until(function () { return !!row('Look again'); }, 'it has looked', 25000);
    pick(t, 'Ada\u2019s headphones');
    says(t, 'Bluetooth', 'Connected to Ada\u2019s headphones');
  });

  T('Thirty near by, with names longer than a line: the last one is reached by finger and page by page, also at the largest text in Mono', function (t) {
    function last() { var l = rows().filter(function (r) { return /number 30$/.test(r.t); })[0]; return l ? l.el : null; }
    function body() { for (var p = last(); p && p !== document.body; p = p.parentNode) if (/auto|scroll/.test(getComputedStyle(p).overflowY) || U.hasClass(p, 'body')) return p; return null; }
    function seen() { var b = body(), r = last(), x, y; if (!b || !r) return false; x = r.getBoundingClientRect(); y = b.getBoundingClientRect(); return x.top >= y.top - 2 && x.bottom <= y.bottom + 2; }
    sim(t, { how: 'many' });
    U.each([[1, false, 'sans'], [1.4, true, 'mono']], function (l) {
      K.set(t, { textScale: l[0], bigTargets: l[1], font: l[2] });
      page(t);
      t.step('on, if it isn\u2019t', function (done) { if (!B.known().on) sw().click(); done(); });
      state(t, 'it has looked', function (s) { return s.on && s.looked > 0 && quiet(s) && s.near.length === 30; }, 25000);
      t.until(function () { return !!last(); }, 'the thirtieth is in the list')
        .step('scroll to it with a finger', function (done) { var b = body(), r = last(); b.scrollTop += r.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom + 4; setTimeout(function () { done(seen() ? null : 'not on the screen'); }, 400); })
        .ok(function () { var w = last().querySelector('.r-title'); return w.scrollWidth <= w.clientWidth + 1; }, 'its long name is read whole');
      K.set(t, { scrollMode: 'pages' });
      page(t).step('page by page to it', function (done) {
        var n = 0;
        (function turn() {
          if (seen()) return done();
          var b = ST.find('Next page');
          if (!b || b.disabled || n++ > 90) return done('not reached after ' + n + ' pages');
          b.click();
          setTimeout(turn, 350);
        })();
      });
      K.set(t, { scrollMode: 'finger' });
    });
  }, { timeout: 400000 });

  T('A timer that ends rings there, once, and not with the switch off; Focus too; and it goes off by itself with nothing connected', function (t) {
    var before = 0;
    function runs(name) { return t.step(name, function (done) { KOS.kv('clock').put('timer', { state: 'run', end: KOS.time.now().getTime() - KOS.time.offsetMs + 1200, total: 60000 }, function (e) { done(e ? e.message : null); }); }); }
    function sounds(n, what) { return t.wait(4500) && sim(t, {}).ok(function () { return played - before === n || (played - before) + ' sounds'; }, what); }
    paired(t);
    sim(t, {})['do']('so many sounds so far', function () { before = played; });
    runs('a timer that ends in a second');
    sounds(1, 'it rang there, once');
    page(t).step('Ring there too, off', function (done) { row('Ring there too').el.querySelector('.switch').click(); done(); }).setting('bluetooth.bell', function (v) { return v === false; });
    runs('another one');
    sounds(1, 'no sound with the switch off');
    t.step('and on again', function (done) { row('Ring there too').el.querySelector('.switch').click(); done(); }).setting('bluetooth.bell', function (v) { return v === true; })
      .step('a focus session with two seconds left', function (done) { KOS.kv('focus').put('state', { mode: 'work', running: true, endAt: Date.now() + 2500, remaining: 2500, length: 1500000, cycle: 0 }, function (e) { done(e ? e.message : null); }); })
      .launch('focus');
    sounds(2, 'its end rings there too');
    t['do']('what it says is closed', function () { KOS.ui.closeSheets(); });
    page(t).tap('5 min').setting('bluetooth.idleMinutes', function (v) { return v === 5; }).tap('Never').setting('bluetooth.idleMinutes', function (v) { return v === 0; });
    sim(t, { how: 'leaves', minute: 40 });
    says(t, 'Bluetooth', 'On, nothing connected');
    t.wait(1200).ok(function () { return B.known().on; }, 'Never: it stays on').tap('5 min').setting('bluetooth.idleMinutes', function (v) { return v === 5; });
    asked(t);
    says(t, 'Bluetooth', 'Off', 8000);
  });

  T('Step by step: the page offers what its step allows and no more, and nothing it does by itself is refused', function (t) {
    function has(what) { return rows().some(function (r) { return r.t === what; }); }
    function shows(step, l) {
      return t.wait(700).ok(function () {
        var is = [has('Bluetooth'), has('None yet') || has('Ada\u2019s headphones') && /Connected|Not connected/.test(sub('Ada\u2019s headphones')), has('Kitchen speaker'), has('Ring there too'), /Off by itself/i.test(ST.textIn())];
        return JSON.stringify(is) === JSON.stringify(l) && !B.known().wrong && !document.querySelector('.toast') || 'step ' + step + ': ' + JSON.stringify(is) + ' ' + ((document.querySelector('.toast') || {}).textContent || '');
      }, 'step ' + step + ': what it shows, and no message');
    }
    K.set(t, { bluetooth: { step: 2 } });
    asked(t);
    page(t);
    flip(t);
    state(t, 'on', function (s) { return s.on && quiet(s) && s.step === 2; });
    shows(2, [true, false, false, false, true]).ok(function () { return !B.known().looked; }, 'it doesn\u2019t look by itself')
      .ok(function () { return /Experimental/i.test(ST.textIn()) && /it only turns on and off/.test(ST.textIn()); }, 'as it comes on a Kindle: marked, and said what it does so far');
    flip(t);
    state(t, 'off again', function (s) { return !s.on && quiet(s); });
    t.home();
    quick(t).step('the tile, tapped', function (done) { tile().click(); done(); }).toast('Experimental: Bluetooth only turns on and off so far').until(function () { return black() && B.known().on; }, 'on, and said that it is experimental');
    t.wait(5200).step('and off', function (done) { tile().click(); done(); }).until(function () { return !black() && !B.known().on && !document.querySelector('.toast') || word(); }, 'off, without a word');
    shut(t);
    K.set(t, { bluetooth: { step: 3 } });
    page(t);
    flip(t);
    state(t, 'it has looked', function (s) { return s.looked > 0 && quiet(s) && s.step === 3; });
    shows(3, [true, false, true, false, true]).ok(function () { return sub('Kitchen speaker') === 'Not paired from here yet' || sub('Kitchen speaker'); }, 'to see, not to tap');
    pick(t, 'Kitchen speaker').wait(500).ok(function () { return !B.known().busy && !B.known().mine.length; }, 'a tap does nothing');
    K.set(t, { bluetooth: { step: 4 } });
    page(t);
    says(t, 'Kitchen speaker', 'Tap to pair');
    pick(t, 'Ada\u2019s headphones');
    state(t, 'paired', function (s) { return quiet(s) && s.mine.length === 1 && s.mine[0].on; });
    shows(4, [true, true, true, false, true]);
    pick(t, 'Ada\u2019s headphones').ok(function () { return /Disconnect/.test(ST.textIn()) && !/Play a sound/.test(ST.textIn()); }, 'no sound at this step').back();
    K.set(t, { bluetooth: { step: 5 } });
    page(t).until(function () { return !!row('Ring there too'); }, 'the page has heard of the last step');
    shows(5, [true, true, true, true, true]).ok(function () { return !/Experimental/i.test(ST.textIn()); }, 'whole: no mark');
    U.each(['sans', 'serif', 'mono'], function (f) {
      K.set(t, { font: f, textScale: 1.4, bigTargets: true });
      t.launch('settings').ok(function () {
        var r = K.row('Bluetooth'), n = r && r.querySelector('.r-title');
        return !!n && n.scrollWidth <= n.clientWidth + 1 && /Connected/.test(r.querySelector('.r-end').textContent) || (r ? ST.norm(r.textContent) + ', ' + (n.scrollWidth - n.clientWidth) + ' px too long' : 'no row');
      }, 'Settings\u2019 list in ' + f + ' at the largest text: its name whole, and how it stands');
    });
  });

  T('Where it isn\u2019t allowed yet, or the Kindle has none: no tile (Night light stands there), no line in Settings, nothing in Find, and its page says so', function (t) {
    function gone(what) {
      asked(t);
      t.home();
      quick(t).ok(function () { return ST.norm(tiles()[1].textContent) === 'Wi-Fi saver' && ST.norm(tiles()[3].textContent) === 'Night light' || word(); }, what + ': no tile');
      shut(t);
      t.launch('settings').ok(function () { return !!K.row('Wi-Fi') && !K.row('Bluetooth'); }, 'no line in Settings');
      t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'earbuds').until(function () { return ST.textIn().indexOf('No matches') > -1; }, 'nothing in Find').back();
      t.launch('settings', { section: 'bluetooth', only: true });
      return says(t, 'Bluetooth', 'KindleOS doesn\u2019t use it on this Kindle yet').ok(function () { return rows().length === 1 && U.hasClass(sw(), 'hidden'); }, 'and nothing to tap');
    }
    K.set(t, { bluetooth: { step: 1 } });
    gone('not allowed yet');
    t.api('POST', '/api/bluetooth', { on: true }, function (d, code) { return /Not tried on this Kindle/.test(JSON.stringify(d)); }, { fails: true });
    K.set(t, { bluetooth: { step: 5 } });
    t.kernel('play-kindle', { id: 'basic-8' }, function (r) { return r.state === 'pass' || r.detail; })['do']('the shell asks', function () { KOS.shell.refreshStatus(); }).until(function () { return !KOS.can('bluetooth'); }, 'a Kindle without Bluetooth');
    gone('a Kindle without it');
    t.kernel('play-kindle', { id: 'basic-11' }, function (r) { return r.state === 'pass' || r.detail; })['do']('the shell asks', function () { KOS.shell.refreshStatus(); }).until(function () { return !!KOS.can('bluetooth'); }, 'this one again');
    asked(t);
    t['do']('Find', function () { KOS.shell.openFind(); }).type('$.search input', 'earbuds').tap('Bluetooth').until(function () { return /^Bluetooth/.test(bar()) || bar(); }, 'Find leads there');
  });
})();

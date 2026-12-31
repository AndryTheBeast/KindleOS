/* On show: the Companion's screens, each held as it is until its picture is
 * taken. For the remote lab (rule 14: the Kindle's own pictures are measured,
 * the simulator proves nothing about pixels): the pet lives only in the
 * self-test's sandbox, so its screens can be seen on a Kindle without giving
 * its owner a pet. In a run the lab is watching (it sets window.KOS_TOUR in the
 * shell, then asks for suites=On show, or some of it: suites=~On show: its room)
 * every screen stops: the Self-test app keeps window.KOS_SHOW = { name,
 * measure(js), items, go() } until go() is called, or for two minutes. In every
 * other run (the whole self-test, the simulators side by side, this suite asked
 * for by name without the lab) these tests do nothing at all.
 * The lab's side: _lab/helpers/show.js.
 *
 * Each screen comes in three looks: as it is, the serif at 140 % with larger
 * targets, and the widest letters (Mono) at 140 % with larger targets.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.pet || !KOS.petgames) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, A = ST.sa, G = KOS.petgames, SUITE = 'On show';
  var SET = ['pet', 'scrollMode', 'textScale', 'bigTargets', 'font', 'homeWidgets', 'homeWidgetIds', 'live'];
  var LOOKS = [
    { name: 'plain', set: { textScale: 1, bigTargets: false, font: 'sans' } },
    { name: 'serif 140', set: { textScale: 1.4, bigTargets: true, font: 'serif' } },
    { name: 'mono 140', set: { textScale: 1.4, bigTargets: true, font: 'mono' } }
  ];
  // (only in a run the lab is watching: it sets window.KOS_TOUR in the shell before it starts the run)
  function asked() { return !!ST.tour && window.parent !== window; }
  function L() { return ST.layer(); }
  function txt(el) { return el ? ST.norm(el.textContent) : ''; }
  function rowOf(id) { return L().querySelector('.row[data-game="' + id + '"]'); }
  function btn(label) { var b = L().querySelectorAll('.btn'), i; for (i = 0; i < b.length; i++) if (txt(b[i]) === label) return b[i]; return null; }
  function press(t, label) { return A.tapEl(t, 'the button \u201c' + label + '\u201d', function () { return btn(label); }); }
  function key(t, name) { return A.tapEl(t, 'the key \u201c' + name + '\u201d', function () { return L().querySelector('.keys.ptg td[aria-label="' + name + '"]'); }); }
  function cell(t, n) { return A.tapEl(t, 'key ' + (n + 1) + ' of the board', function () { return L().querySelectorAll('.keys.ptg td')[n]; }); }
  function many(v, n) { var o = []; for (var i = 0; i < n; i++) o.push(v); return o; }
  function room(t) {
    t.home().launch('pet');
    return t.until(function () { return !!document.querySelector('#view .pt-care .qs-tile[aria-label="Play"]') || D.bar(); }, 'its room', 12000);
  }
  function games(t) {
    room(t);
    A.tapEl(t, 'the tile \u201cPlay\u201d', function () { return document.querySelector('#view .pt-care .qs-tile[aria-label="Play"]'); });
    t.tap(/^Games/);
    return t.until(function () { return /^Games/.test(D.bar()) && !!rowOf('rps') || D.bar(); }, 'the games\u2019 page', 12000);
  }
  function game(t, id, title, rig) {
    games(t);
    t['do']('chance laid down', function () { G.rig(rig || []); });
    A.tapEl(t, 'the game \u201c' + title + '\u201d', function () { return rowOf(id); });
    return t.until(function () { return D.bar() === title || D.bar(); }, 'the page \u201c' + title + '\u201d', 9000);
  }
  // a grown one, awake and well, at two in the afternoon
  function grown(t) {
    P.given(t, { kind: 'fox', name: 'Pip', out: true, days: 1, at: '14:00' });
    return P.shape(t, 'out of its egg two hundred days ago', function (v, now) { P.well(v, now); v.hatched = now - 200 * P.DAY; v.egg = v.hatched - 3600000; delete v.scores; delete v.riddle; delete v.hide; });
  }
  // a button of its title bar, or its line behind "More" where the bar has no room for it
  function viaBar(t, label) {
    // (its bar gets its buttons with the first answer about the pet, a moment after its room is there)
    t.until(function () {
      if (ST.find(label) || ST.find('More')) return true;
      var seen = [], lay = L();
      U.each(lay.querySelectorAll('button'), function (x) { seen.push(x.getAttribute('aria-label') || txt(x)); });
      return 'the layer is ' + (lay.id || lay.className) + ' with ' + seen.join(' | ').slice(0, 300);
    }, '\u201c' + label + '\u201d or \u201cMore\u201d is in the bar', 9000);
    return t.step('\u201c' + label + '\u201d, in the bar or behind \u201cMore\u201d', function (done) {
      var b = ST.find(label), more = ST.find('More');
      if (b) { ST.press(b); return setTimeout(function () { done(); }, 400); }
      if (!more) return done('neither \u201c' + label + '\u201d nor \u201cMore\u201d in the bar');
      ST.press(more);
      setTimeout(function () {
        var l = document.querySelectorAll('#overlay .menu-item'), i;
        for (i = 0; i < l.length; i++) if (txt(l[i].querySelector('b') || l[i]) === label) { ST.press(l[i]); return setTimeout(function () { done(); }, 400); }
        done('no line \u201c' + label + '\u201d behind \u201cMore\u201d');
      }, 700);
    });
  }
  function sheetTitle() { var h2 = document.querySelector('#overlay .sheet h2'); return txt(h2); }
  function line(t, re) { return A.tapEl(t, 'the line ' + re, function () { var l = document.querySelectorAll('#overlay .menu-item'), i; for (i = 0; i < l.length; i++) if (re.test(txt(l[i]))) return l[i]; return null; }); }
  function kv(t, what, path, body) {
    return t.step(what, function (done) { KOS.api('PUT', '/api/kv/' + path, JSON.stringify(body), function (e) { done(e ? what + ': ' + e.message : null); }, { raw: true }); });
  }
  function ymd(ms) { return U.ymd(KOS.time.of(ms)); }
  // its book's sheet, and one of its lines
  function book(t, re, bar) {
    room(t);
    viaBar(t, 'Its book').until(function () { return /book$/.test(sheetTitle()) || sheetTitle(); }, 'its book', 8000);
    line(t, re);
    return t.until(function () { return bar.test(D.bar()) || D.bar(); }, 'the page ' + bar, 9000).wait(900);
  }
  // parts 3 to 8, 27 Dec 2026: every page of its own that a picture had not been taken of
  var MORE = [
    // (a long name, hungry: the room at its fullest. The page was 391 px too long on the Kindle there and
    // whole in the simulator, 30 Dec 2026)
    ['its room, a long name and hungry', function (t) {
      P.given(t, { kind: 'rabbit', name: 'Wilhelmina Featherstone', out: true });
      P.shape(t, 'hungry', function (v, now) { P.well(v, now); v.food = 15; });
      room(t).wait(1500);
    }],
    ['its things', function (t) {
      grown(t); P.shape(t, 'seventy-four leaves', function (v) { v.leaves = 74; v.earned = 74; });
      room(t); viaBar(t, 'Its things').until(function () { return /^Things/.test(D.bar()) || D.bar(); }, 'its things', 9000).wait(1500);
    }],
    ['its places', function (t) {
      grown(t); room(t);
      viaBar(t, 'Its places').until(function () { return /^Where to/.test(sheetTitle()) || sheetTitle(); }, 'the list of its places', 8000).wait(600);
    }],
    ['in the garden', function (t) {
      grown(t); P.clock(t, { sky: 'clear' });
      P.shape(t, 'sent to the garden', function (v) { v.where = 'garden'; });
      room(t).until(function () { return P.is('place') === 'garden' || 'it is at ' + P.is('place'); }, 'it is in the garden', 9000).wait(900);
    }],
    ['its book', function (t) {
      grown(t); room(t);
      viaBar(t, 'Its book').until(function () { return /book$/.test(sheetTitle()) || sheetTitle(); }, 'its book', 8000).wait(600);
    }],
    ['its collection', function (t) { grown(t); book(t, /^Collection/, /^Collection/); }],
    ['its diary, five days', function (t) {
      grown(t);
      t.step('a diary of five days', function (done) {
        KOS.post('/api/pet/clock', {}, function (err, c) {
          var out = [], i;
          if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
          for (i = 5; i >= 1; i--) out.push({ day: ymd(c.now - i * P.DAY), text: i === 2 ? 'We read forty pages, and I did not want you to stop.' : 'You fed me porridge and we read ' + (i + 3) + ' pages of \u201CThe Wind in the Willows\u201D together. I won at noughts and crosses, twice.' });
          KOS.api('PUT', '/api/kv/pet/diary', JSON.stringify({ pages: out }), function (e) {
            if (e) return done('writing the diary: ' + e.message);
            KOS.get('/api/pet/diary', function (e2) { done(e2 ? 'reading it: ' + e2.message : null); });
          }, { raw: true });
        });
      });
      book(t, /^Diary/, /^Diary/);
    }],
    ['what it knows about you', function (t) {
      grown(t);
      t.step('two sentences told', function (done) {
        KOS.post('/api/pet/knows', { tell: 'My sister is called Ana.' }, function (e) {
          if (e) return done('telling: ' + e.message);
          KOS.post('/api/pet/knows', { tell: 'I take my tea without sugar.' }, function (e2) { done(e2 ? 'telling: ' + e2.message : null); });
        });
      });
      room(t);
      viaBar(t, 'About').until(function () { return !!ST.find('What I know about you') || sheetTitle(); }, 'About', 8000);
      t.tap('What I know about you').until(function () { return D.bar() === 'What I know about you' || D.bar(); }, 'the page of what it knows', 9000).wait(900);
    }],
    // (stage D of 0.5.0: the talk and all of it that stands outside its room)
    ['its talk, with something to remember', function (t) {
      grown(t);
      t.step('two lines said', function (done) {
        KOS.post('/api/pet/talk', { say: 'I planted tomatoes on the balcony' }, function (e) {
          if (e) return done('saying: ' + e.message);
          KOS.post('/api/pet/talk', { say: 'My sister is called Ana' }, function (e2) { done(e2 ? 'saying: ' + e2.message : null); });
        });
      });
      t.home()['do']('the talk', function () { KOS.pettalk.go(); })
        .until(function () { return !!L().querySelector('.ptk-keep') && !!L().querySelector('.ptk-face svg') || D.bar(); }, 'it asks whether it shall remember that', 12000).wait(900);
    }],
    ['earlier talks', function (t) {
      grown(t);
      t.step('a line said', function (done) { KOS.post('/api/pet/talk', { say: 'I planted tomatoes on the balcony' }, function (e) { done(e ? 'saying: ' + e.message : null); }); });
      t.home()['do']('the talk', function () { KOS.pettalk.go(); }).until(function () { return !!L().querySelector('.ptk-face svg') || D.bar(); }, 'the talk', 12000);
      viaBar(t, 'Earlier talks').until(function () { return !!L().querySelector('.row[data-kind="a talk"]') || D.bar(); }, 'the days', 9000).wait(600);
    }],
    ['our story', function (t) {
      grown(t);
      t.home().launch('pet', { page: 'story' }).until(function () { return /^Our story/.test(D.bar()) && L().querySelectorAll('.row').length > 2 || D.bar(); }, 'the page', 12000).wait(600);
    }],
    ['what it looks at', function (t) {
      grown(t);
      t.home().launch('settings', { section: 'petlooks', only: true }).until(function () { return D.bar() === 'What it looks at' && L().querySelectorAll('.switch').length === 8 || D.bar(); }, 'the page', 12000).wait(600);
    }],
    ['beside the clock', function (t) {
      grown(t);
      t.home()['do']('beside the clock', function () { KOS.standby.show('pet'); }).until(function () { return !!document.querySelector('.standby.sb-pet .sb-pic svg') || 'no picture'; }, 'its day under the time', 12000).wait(900);
    }, function (t) { t['do']('left', function () { KOS.standby.hide(); }).until(function () { return !document.querySelector('.standby'); }, 'left', 6000); }],
    ['Home, with it in the bar and over an edge', function (t) {
      grown(t);
      P.shape(t, 'hungry', function (v) { v.food = 20; });
      K.set(t, { homeWidgets: true, homeWidgetIds: ['weather', 'agenda', 'tasks'], live: { companion: true } });
      // (asked until it is there: Home is drawn before the first answer about the pet has come)
      t.home().step('the shell asks how it is', function (done) { KOS.pet.ask(function () { done(); }); }).until(function () {
        KOS.pet.overEdge(document.querySelector('#view .page.home .widgets'), 1);
        if (!document.querySelector('#view .bar .lv-pal')) return 'nothing of it in the bar; ' + JSON.stringify(KOS.pet.here('home'));
        // (over an edge only where the widgets' words leave it room: not at 140 %)
        return !!document.querySelector('#view .page.home .w-peek svg') || KOS.settings.get('textScale') > 1 || 'no head';
      }, 'in the bar, and its head over an edge', 12000).wait(900);
    }],
    ['its friends, three postcards', function (t) {
      grown(t);
      kv(t, 'no Kindle known', 'peers/list', []);
      kv(t, 'three postcards', 'pet/cards', [
        { id: 3, day: '2027-05-16', 'with': 'Bartholomew Wilhelm', at: 'Grandmother\u2019s old Kindle in the kitchen by the window', here: false, mine: { kind: 'fox', age: 'grown', hat: 'cap' }, look: { kind: 'tortoise', age: 'wise' } },
        { id: 2, day: '2027-05-09', 'with': 'Momo', at: 'Kitchen Kindle', here: true, mine: { kind: 'fox', age: 'grown' }, look: { kind: 'owl', age: 'grown' } },
        { id: 1, day: '2027-04-30', 'with': 'Momo', at: 'Kitchen Kindle', here: false, mine: { kind: 'fox', age: 'young' }, look: { kind: 'owl', age: 'baby' } }
      ]);
      room(t);
      viaBar(t, 'Its places').until(function () { return /^Where to/.test(sheetTitle()) || sheetTitle(); }, 'the list of its places', 8000);
      line(t, /^A friend\u2019s/);
      t.until(function () { return /^Friends/.test(D.bar()) && !!L().querySelector('.section-title') || D.bar(); }, 'the page of its friends', 9000).wait(1500);
    }],
    ['Ask, before a question', function (t) {
      grown(t);
      t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.changed(); KOS.pet.ask(function () { done(); }); });
      t.home().tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find' && /^Ask /.test(D.bar()) || KOS.shell.current + ': ' + D.bar(); }, 'the page \u201cAsk Pip\u201d', 9000).wait(900);
    }],
    ['a goodbye: who waits in a friend\u2019s garden', function (t) {
      grown(t); room(t);
      viaBar(t, 'About').until(function () { return !!ST.find('Say goodbye') || sheetTitle(); }, 'About', 8000);
      t.tap('Say goodbye').see('Say goodbye to Pip?').tap('Go on').see('Really say goodbye?').tap({ text: 'Say goodbye', 'in': '#overlay .dialog' })
        .until(function () { return !!document.querySelector('#view .card[data-away]') || D.bar(); }, 'it waits in a friend\u2019s garden', 9000)
        ['do']('its message read and gone', function () { KOS.ui.untoast(); }).wait(900);
    }],
    ['Recently deleted, a companion in it', function (t) {
      grown(t);
      kv(t, 'nothing else deleted', 'bin/items', []);
      room(t);
      viaBar(t, 'About').until(function () { return !!ST.find('Say goodbye') || sheetTitle(); }, 'About', 8000);
      t.tap('Say goodbye').see('Say goodbye to Pip?').tap('Go on').see('Really say goodbye?').tap({ text: 'Say goodbye', 'in': '#overlay .dialog' })
        .until(function () { return !!document.querySelector('#view .card[data-away]') || D.bar(); }, 'it waits in a friend\u2019s garden', 9000);
      t.home().launch('settings').tap('Recently deleted')
        .until(function () { return /deleted$|^Deleted/.test(D.bar()) && !!ST.find('Pip') || D.bar(); }, 'Recently deleted, with Pip in it', 9000).wait(900);
    }]
  ];
  var SCREENS = [
    ['its room', function (t) { grown(t); room(t); }],
    ['its room, asleep at night', function (t) {
      P.given(t, { kind: 'fox', name: 'Pip', out: true, days: 1, at: '23:30' });
      P.shape(t, 'tucked in', function (v, now) { P.well(v, now); v.hatched = now - 200 * P.DAY; v.egg = v.hatched - 3600000; v.bed = now - 600000; v.tucked = true; });
      room(t);
    }],
    ['its egg', function (t) {
      P.given(t, { kind: 'owl', name: 'Mo', warm: 2 });
      t.home().launch('pet').until(function () { return !!document.querySelector('#view .pt-room') || D.bar(); }, 'the egg in its room', 12000);
    }],
    ['Play, the list', function (t) {
      grown(t); room(t);
      A.tapEl(t, 'the tile \u201cPlay\u201d', function () { return document.querySelector('#view .pt-care .qs-tile[aria-label="Play"]'); });
      t.until(function () { return document.querySelectorAll('#overlay .menu-item').length > 1; }, 'the ways to play', 6000);
    }],
    ['the games', function (t) { grown(t); games(t); }],
    ['rock paper scissors, one to you', function (t) { grown(t); game(t, 'rps', 'Rock, paper, scissors', [0]); key(t, 'Paper').wait(900); }],
    ['noughts and crosses, two moves', function (t) { grown(t); game(t, 'ttt', 'Noughts and crosses', many(0, 9)); cell(t, 4).wait(700); cell(t, 8).wait(900); }],
    ['pairs, one card', function (t) { grown(t); game(t, 'pairs', 'Pairs', many(0, 60)); cell(t, 0).wait(900); }],
    ['catch, your turn', function (t) { grown(t); game(t, 'catch', 'Catch', [0, 0.3, 0.6, 0.9]); press(t, 'Ready').wait(900); }],
    ['guess the word', function (t) { grown(t); game(t, 'word', 'Guess the word', [0.99, 0, 0]); key(t, 'the letter E').wait(700); }],
    ['fetch, a swing', function (t) { grown(t); game(t, 'fetch', 'Fetch', [0.9, 0.7]); press(t, 'Swing').wait(900); }],
    ['the riddle of the day', function (t) { grown(t); game(t, 'riddle', 'Riddle of the day'); t.wait(600); }],
    ['hide and seek, before', function (t) { grown(t); game(t, 'hide', 'Hide and seek'); t.wait(600); }]
  ];
  SCREENS = SCREENS.concat(MORE);
  // Screens of other apps, which only their own suites can set up (63-computer.js, 53-selftest.js:
  // ST.shows.NAME = [how to get there, what follows the picture])
  U.each([['Local AI, while an answer goes on', 'aiStill'], ['Local AI, a sentence of the Kindle\u2019s own', 'aiKindle'], ['Local AI, an event put right', 'aiChange'], ['the question before Remote testing, eight hours', 'labAsk']], function (o) {
    var s = ST.shows && ST.shows[o[1]];
    if (s) SCREENS.push([o[0], s[0], s[1]]);
  });
  U.each(SCREENS, function (s) {
    U.each(LOOKS, function (look) {
      var name = s[0] + ' (' + look.name + ')';
      ST.test(SUITE, name, function (t) {
        if (!asked()) return t;
        ST.sa.adult(t);
        K.save(t, ['peers/list', 'bin/items'], SET);
        K.set(t, U.extend({ pet: { quiet: false }, scrollMode: 'finger' }, look.set));
        s[1](t);
        t.wait(500).step('held for its picture: ' + name, function (done) { ST.show(name, function () { done(); }); });
        if (s[2]) s[2](t);
        t['do']('nothing stands over the page', function () { G.rig([]); KOS.ui.untoast(); KOS.ui.closeSheets(); });
        t.home();
        // (what a screen wrote for its picture: the sandbox's own, taken away again)
        kv(t, 'no postcards', 'pet/cards', []);
        kv(t, 'nothing deleted', 'bin/items', []);
        K.restore(t);
        return P.tidy(t);
      }, { timeout: 240000 });
    });
  });
})();

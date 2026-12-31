/* Companion diary (pet.js, kernel/petdiary.go, petknows.go): the diary of
 * the days together, and the page of what it knows about its owner.
 *
 * The diary is the first line of its book: a card a day, the newest first.
 * Today's card is the day as far as it has come; when the day is over the
 * kernel writes it down and it never changes again. A day nobody looked in
 * has no page. "On this day" shows the page of a week, a month and a year
 * ago; a Sunday's card ends with its letter. A tap on a card: the page can
 * be torn out, after one question; a torn day is not written again.
 *
 * "What I know about you" is in About: every line it holds about its owner,
 * each with where it has it from. A tap strikes a line out, after a question
 * that says what follows from it; what is struck out stands below and can be
 * known again. The field at the top tells it a sentence, word for word.
 * Both are its owner's: a child reads the diary and tears nothing, and the
 * page of what it knows is not a child's at all.
 *
 * With nothing, a little, and more than fits the screen (seventy days, forty
 * sentences), by finger and page by page, at the usual and the biggest text.
 * The pet's clock is the kernel's (/api/pet/clock); every test puts it back.
 * Not checked here: the wording of each kind of day (kernel/petdiary_test.go)
 * and the pixels (the scenes, the sweeps and the Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion diary', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var sheet = P.sheet, rows = P.rows, menu = P.menu, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy, back = P.back, there = P.there, post = P.post;
  var DAY = P.DAY;
  var NO = /That is for the Kindle\u2019s owner: leave the Kids profile first\./;

  function boxOf(el) { return el.getBoundingClientRect(); }
  function bodyOf(el) { var sc = el; while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode; return sc; }
  function floor() { var b = document.getElementById('silk'); return b ? boxOf(b).top : window.innerHeight; }
  function seen(el) { var b = boxOf(el); return b.top >= 0 && b.bottom <= floor() + 1; }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  function dialog() { var d = document.querySelector('#overlay .dialog'); return d ? ST.norm(d.textContent) : ''; }
  function ok200(what) { return function (d, st, err) { return st === 200 || what + ': ' + st + ' ' + (err && err.message || ''); }; }
  function ymd(ms) { return U.ymd(KOS.time.of(ms)); }
  // today by the pet's own clock (a test's is not the Kindle's: it stands at the next noon)
  var petNow = 0;
  function clockRead(t) {
    return t.step('what its clock says', function (done) {
      post('/api/pet/clock', {}, function (err, c) { if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer')); petNow = c.now; done(); });
    });
  }
  function today() { return ymd(petNow); }
  // nothing about its owner but what a test gives it (the simulator has a name in Settings, the Kindle its owner's)
  var SET = ['owner', 'notify', 'clock24h'], NOBODY = { owner: '', notify: { quiet: false }, clock24h: true,
    pet: { suggestKinds: { alarm: true, overdue: true, habit: true, book: true, journal: true, backup: true } } };
  function later(t) { clock(t, { add: 60000 }); return back(t); }
  function itsBook(t) { return t.tap('Its book').until(function () { return title() === 'Pip\u2019s book' && 'Diary' in menu() || '\u201c' + title() + '\u201d: ' + menu()._; }, 'its book, with the diary in it', 6000); }
  function about(t) { return t.tap('About').until(function () { return title() === 'Pip' && !!rows().Kind || '\u201c' + title() + '\u201d'; }, 'About', 6000); }

  // ---- the diary's page
  function cards() { return ST.layer().querySelectorAll('.pt-day[data-day]'); }
  // (how many days those cards are of: a day shown twice was loaded twice)
  function different() { var seen = {}, n = 0; U.each(cards(), function (c) { var d = c.getAttribute('data-day'); if (!seen[d]) { seen[d] = 1; n++; } }); return n; }
  function card(day) { return ST.layer().querySelector('.pt-day[data-day="' + day + '"]'); }
  function head(c) { var e = c && c.querySelector('.caps'); return e ? ST.norm(e.textContent) : ''; }
  function text(c) { var e = c && c.querySelector('.pt-daytext'); return e ? ST.norm(e.textContent) : ''; }
  function then() { return ST.layer().querySelectorAll('.pt-day[data-ago]'); }
  function diary(t, bar, n) {
    itsBook(t);
    return t.tap(/^Diary/).until(function () { return D.bar() === bar && cards().length === n || '\u201c' + D.bar() + '\u201d, ' + cards().length + ' cards'; }, '\u201c' + bar + '\u201d: ' + n + (n === 1 ? ' card' : ' cards'), 9000);
  }
  // the diary as the kernel keeps it, written by a test: n days before today, the oldest first
  function written(t, what, make) {
    return t.step(what, function (done) {
      post('/api/pet/clock', {}, function (err, c) {
        if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
        KOS.api('PUT', '/api/kv/pet/diary', JSON.stringify({ pages: make(c.now) }), function (e) {
          if (e) return done('writing the diary: ' + e.message);
          KOS.get('/api/pet/diary', function (e2) { done(e2 ? 'reading it: ' + e2.message : null); }); // (the kernel counts its pages anew)
        }, { raw: true });
      });
    });
  }
  // nothing of a card is cut, and none leaves the page's width
  function whole() {
    var l = ST.layer().querySelectorAll('.pt-day'), i, j, parts, sc = l.length ? bodyOf(l[0]) : null, w = sc ? boxOf(sc) : null;
    if (!l.length) return 'no cards';
    for (i = 0; i < l.length; i++) {
      if (boxOf(l[i]).left < w.left - 1 || boxOf(l[i]).right > w.right + 1) return 'the card of ' + l[i].getAttribute('data-day') + ' leaves the page';
      parts = l[i].querySelectorAll('.caps, .pt-daytext, .pt-letter');
      for (j = 0; j < parts.length; j++) {
        if (parts[j].scrollWidth > parts[j].clientWidth + 1) return '\u201c' + ST.norm(parts[j].textContent).slice(0, 40) + '\u201d is cut';
        if (boxOf(parts[j]).right > boxOf(l[i]).right + 1 || boxOf(parts[j]).bottom > boxOf(l[i]).bottom + 1) return '\u201c' + ST.norm(parts[j].textContent).slice(0, 40) + '\u201d runs out of its card';
      }
    }
    return true;
  }
  function toEnd(t, mode, last) {
    if (mode === 'pages') {
      return t.ok(function () { return !!ST.find('Next page') || 'no page buttons'; }, 'more than fits: page buttons, as Settings say')
        .step('page by page to the last', function (done) {
          var n = 0;
          (function turn() {
            var el = last(), b = ST.find('Next page'), r = el ? boxOf(el) : null;
            if (el && seen(el)) return done();
            if (!b || b.disabled || n++ > 90) return done('the last one can\u2019t be reached page by page: after ' + n + ' pages ' + (b ? b.disabled ? 'there is no next one' : 'there are more' : 'the buttons are gone') +
              (r ? ', and it stands from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' over a floor at ' + Math.round(floor()) : ', and it is not on the page'));
            b.click();
            setTimeout(turn, 400);
          })();
        });
    }
    return t.ok(function () { return !ST.find('Next page') || 'page buttons while the finger scrolls'; }, 'no page buttons: the finger scrolls')
      .step('scroll to the end with a finger', function (done) {
        var el = last(), sc = el && bodyOf(el);
        if (!sc || !(sc.scrollHeight > sc.clientHeight + 4)) return done('more than a screen, and the page has nothing to scroll');
        sc.scrollTop = sc.scrollHeight;
        setTimeout(function () { done(seen(el) ? null : 'scrolled to its end, the last one is not on the screen'); }, 400);
      });
  }

  // ---- the page of what it knows
  function lines() {
    var out = {}, order = [];
    U.each(ST.layer().querySelectorAll('.list.boxed .row'), function (r) {
      var a = r.querySelector('.r-title'), s = r.querySelector('.r-sub'), e = r.querySelector('.r-end'), k = r.getAttribute('data-kind') || '';
      var o = { el: r, text: a ? ST.norm(a.textContent) : '', from: s ? ST.norm(s.textContent) : '', end: e ? ST.norm(e.textContent) : '' };
      if (k === 'told') { out.told = out.told || []; out.told.push(o); } else out[k] = o;
      if (k && k !== 'forget told') order.push(k); // (the two rows at its foot, \u201cHow it learns\u201d, are no lines of what it knows)
    });
    out._ = order.join(',');
    return out;
  }
  // the sentence it was told that begins so: they stand in groups, people first
  function toldOf(begins) { return (lines().told || []).filter(function (x) { return x.text.indexOf('\u201C' + begins) === 0; }); }
  function line(id, want, from) {
    var l = lines()[id];
    if (!l) return 'no line \u201c' + id + '\u201d among ' + lines()._;
    return (want instanceof RegExp ? want.test(l.text) : l.text === want) && l.from === from || '\u201c' + l.text + '\u201d, \u201c' + l.from + '\u201d';
  }
  function knows(t, kinds) {
    about(t);
    return t.tap('What I know about you').noOverlay()
      .until(function () { return D.bar() === 'What I know about you' && (kinds === undefined || lines()._ === kinds) || '\u201c' + D.bar() + '\u201d: ' + lines()._; }, 'the page of what it knows' + (kinds ? ': ' + kinds : ''), 9000);
  }
  function field() { return ST.layer().querySelector('.adder input'); }
  function tell(t, s, by) {
    t.type('Tell Pip something', s, by === 'plus' ? {} : { enter: true });
    if (by === 'plus') t.tap('Add');
    return t;
  }
  function strike(t, id, says) {
    return t.step('tap the line \u201c' + id + '\u201d', function (done) {
      var l = lines(), el = /^told:(\d+)$/.test(id) ? (l.told || [])[+RegExp.$1] : /^told~/.test(id) ? toldOf(id.slice(5))[0] : l[id];
      if (!el) return done('no line \u201c' + id + '\u201d among ' + l._);
      ST.press(el.el);
      setTimeout(function () { done(); }, 250);
    }).until(function () { var d = dialog(); return /^Strike it out\?/.test(d) && (!says || says.test(d)) || 'the question: \u201c' + d + '\u201d'; }, 'it asks first, and says what follows', 5000);
  }
  function wholeLines() {
    var l = ST.layer().querySelectorAll('.list.boxed .row'), i, a, s, e;
    for (i = 0; i < l.length; i++) {
      a = l[i].querySelector('.r-title'); s = l[i].querySelector('.r-sub'); e = l[i].querySelector('.r-end');
      if (a && P.cut(a)) return '\u201c' + ST.norm(a.textContent).slice(0, 50) + '\u201d is cut';
      if (s && s.scrollWidth > s.clientWidth + 1) return '\u201c' + ST.norm(s.textContent) + '\u201d is cut';
      if (e && (e.scrollWidth > e.clientWidth + 1 || boxOf(e).right > boxOf(l[i]).right + 1 || a && boxOf(a).right > boxOf(e).left + 1)) return '\u201c' + ST.norm(e.textContent) + '\u201d is cut, or the line runs into it';
      if (a && boxOf(a).right > boxOf(l[i]).right + 1) return '\u201c' + ST.norm(a.textContent).slice(0, 50) + '\u201d runs out of its row';
    }
    return l.length ? true : 'no lines';
  }

  // ------------------------------------------------------------------ the diary

  T('Its diary: the first line of its book, with how many days; the day it hatched; what is done today stands in it; the day after, yesterday is a page with the same words; days nobody looked in have no page', function (t) {
    var errs = K.noErrors(t), first = '', said = '';
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clockRead(t);
    t.launch('pet');
    there(t, 'baby');
    itsBook(t).ok(function () { var m = menu(); return /^Diary,Album,/.test(m._) && m.Diary === '1 day' || m._ + ': ' + m.Diary; }, 'its book begins with the diary: 1 day');
    t.tap(/^Diary/).until(function () { return D.bar() === 'Diary 1 day' && cards().length === 1 || '\u201c' + D.bar() + '\u201d, ' + cards().length + ' cards'; }, 'the diary: one card', 9000)
      .ok(function () {
        var c = cards()[0];
        first = c.getAttribute('data-day');
        return / \u00B7 today$/i.test(head(c)) && /came out of my egg/.test(text(c)) || head(c) + ': ' + text(c);
      }, 'today: \u201cI came out of my egg\u201d')
      .ok(function () { return first === today() && head(cards()[0]).toLowerCase().indexOf(ST.norm(KOS.time.dateLong(KOS.time.of(petNow), 'other')).toLowerCase()) === 0 || first + ': ' + head(cards()[0]); }, 'under its date, written out')
      .ok(function () { return !then().length && !ST.layer().querySelector('.pt-letter') && !ST.find('Earlier days') || 'something more than a card on the first day'; }, 'no \u201cOn this day\u201d, no letter, no earlier days')
      .ok(whole, 'nothing of it is cut')
      .back();
    there(t, 'baby');
    // a day with something in it
    t.api('POST', '/api/pet/do', { what: 'feed', food: 'porridge' }, ok200('porridge'), 'a bowl of porridge')
      .api('POST', '/api/pet/games', { game: 'rps', result: 'lost' }, ok200('a round'), 'a round of rock, paper, scissors, lost')
      .api('POST', '/api/pet/games', { game: 'rps', result: 'lost' }, ok200('a round'), 'and another')
      .api('POST', '/api/pet/read', { path: '/b/willows.epub', title: 'The Wind in the Willows', pages: 12, minutes: 15, percent: 20 }, ok200('reading'), 'twelve pages read together');
    later(t);
    there(t, 'baby');
    diary(t, 'Diary 1 day', 1)
      .ok(function () {
        said = text(cards()[0]);
        return /came out of my egg/.test(said) && /12 pages/.test(said) && /\u201CThe Wind in the Willows\u201D/.test(said) && /rock, paper, scissors/.test(said) && /twice/.test(said) || said;
      }, 'today now: the egg, twelve pages of the book by its name, and two rounds it won')
      .ok(whole, 'still nothing cut')
      .back();
    // the next day
    clock(t, { add: DAY });
    back(t);
    there(t, 'baby');
    itsBook(t).ok(function () { return menu().Diary === '2 days' || menu().Diary; }, 'its book: 2 days');
    t.tap(/^Diary/).until(function () { return D.bar() === 'Diary 2 days' && cards().length === 2 || '\u201c' + D.bar() + '\u201d, ' + cards().length; }, 'two cards', 9000)
      .ok(function () {
        var c = cards();
        if (!/ \u00B7 today$/i.test(head(c[0])) || / \u00B7 today$/i.test(head(c[1]))) return 'the newest is not the first: ' + head(c[0]) + ' / ' + head(c[1]);
        return c[1].getAttribute('data-day') === first && text(c[1]) === said || 'yesterday reads \u201c' + text(c[1]) + '\u201d, it read \u201c' + said + '\u201d';
      }, 'the newest first, and yesterday word for word as it read yesterday')
      .kv('pet', 'diary', function (v) { return v && v.pages && v.pages.length === 1 && v.pages[0].day === first && v.pages[0].text.replace(/\s+/g, ' ') === said.replace(/\s+/g, ' ') || JSON.stringify(v).slice(0, 200); })
      .back();
    // four days nobody looked in: no pages for them (it has grown meanwhile, and wants something)
    clock(t, { add: 4 * DAY });
    back(t);
    t.until(function () { return !!P.is('age') && P.is('age') !== 'egg' && P.is('age') !== 'baby' || 'age ' + P.is('age'); }, 'four days later it is no baby any more', 12000);
    diary(t, 'Diary 3 days', 3)
      .ok(function () { var c = cards(); return /4 days/.test(text(c[0])) && c[2].getAttribute('data-day') === first || text(c[0]); }, 'three cards after six days, and today says how long it was')
      .back();
    errs.check();
    tidy(t);
  }, { timeout: 120000 });

  T('A long diary: seventy days, thirty at a time and \u201cEarlier days\u201d to the first; \u201cOn this day\u201d a week, a month and a year ago; a Sunday\u2019s letter line by line; by finger and page by page, at the biggest text', function (t) {
    var errs = K.noErrors(t), days = [], AGO = 'A week ago|A year ago', LETTER = 'Dear you,\nI saw you on 6 of the 7 days of this week.\nWe read 84 pages together.\nYou fed me 9 times and washed me twice.\nNext week I should like to see the garden in the rain.\nYours, Pip';
    function make(now) {
      var out = [], i, d, n = KOS.time.of(now);
      days = [];
      // (a month ago is a page too, unless that month has no such day)
      if (new Date(n.getFullYear(), n.getMonth() - 1, n.getDate()).getDate() === n.getDate()) AGO = 'A week ago|A month ago|A year ago';
      out.push({ day: ymd(new Date(new Date(now).getFullYear() - 1, new Date(now).getMonth(), new Date(now).getDate(), 12).getTime()), text: 'A year ago today you gave me my first cap.' });
      for (i = 70; i >= 1; i--) {
        d = ymd(now - i * DAY);
        days.push(d);
        out.push({ day: d, text: i === 7 ? 'A week ago we read forty pages, and I did not want you to stop.' :
          'Day ' + (71 - i) + ' of seventy. You fed me porridge and we read ' + (i + 3) + ' pages of \u201CThe Wind in the Willows\u201D together. I won at noughts and crosses, twice.',
          letter: KOS.time.of(now - i * DAY).getDay() === 0 ? LETTER : undefined });
      }
      return out;
    }
    function oldest() { var c = cards(); return c.length ? c[c.length - 1] : null; }
    function look(set, what) {
      K.set(t, set);
      back(t);
      there(t, 'baby');
      itsBook(t).ok(function () { return menu().Diary === '72 days' || menu().Diary; }, what + ': its book says 72 days');
      t.tap(/^Diary/).until(function () { return D.bar() === 'Diary 72 days' && cards().length === 30 || '\u201c' + D.bar() + '\u201d, ' + cards().length; }, what + ': thirty cards to begin with', 9000)
        .ok(function () {
          var o = then(), heads = [];
          U.each(o, function (c) { heads.push(c.getAttribute('data-ago')); });
          if (heads.join('|') !== AGO) return 'on this day: ' + heads.join('|') + ', wanted ' + AGO;
          return /^a week ago \u00B7 /i.test(head(o[0])) && /forty pages/.test(text(o[0])) && /first cap/.test(text(o[o.length - 1])) || head(o[0]) + ': ' + text(o[0]);
        }, what + ': on this day, a week, a month and a year ago')
        .ok(function () { var c = cards(); return / \u00B7 today$/i.test(head(c[0])) && c[1].getAttribute('data-day') === days[69] && c[29].getAttribute('data-day') === days[41] || c[1].getAttribute('data-day') + ' \u2026 ' + c[29].getAttribute('data-day'); }, what + ': today, then yesterday, day by day backwards')
        .ok(function () {
          var l = ST.layer().querySelectorAll('.pt-letter'), i, cs, lh;
          if (l.length < 3) return l.length + ' letters among thirty days';
          for (i = 0; i < l.length; i++) {
            cs = window.getComputedStyle(l[i]); lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
            if (cs.whiteSpace !== 'pre-line' || cs.fontStyle !== 'italic') return 'a letter set as ' + cs.whiteSpace + ', ' + cs.fontStyle;
            if (l[i].clientHeight < 6 * lh - 2) return 'a letter of six lines is ' + l[i].clientHeight + ' px high, a line ' + lh;
            if (U.parseYmd(l[i].parentNode.getAttribute('data-day')).getDay() !== 0) return 'a letter on ' + l[i].parentNode.getAttribute('data-day') + ', no Sunday';
          }
          return true;
        }, what + ': a Sunday\u2019s letter under its day, each of its six lines on a line of its own')
        .ok(whole, what + ': no card cut, none out of the page');
      t.step(what + ': \u201cEarlier days\u201d is under the thirtieth', function (done) {
        var b = ST.find('Earlier days'), c = cards();
        done(b && boxOf(b).top >= boxOf(c[c.length - 1]).bottom ? null : 'no \u201cEarlier days\u201d under the last card');
      });
      t.tap('Earlier days').until(function () { return cards().length === 60 || cards().length + ' cards'; }, what + ': sixty', 9000)
        .tap('Earlier days').until(function () { return cards().length === 72 && !ST.find('Earlier days') || cards().length + ' cards of ' + different() + ' days' + (ST.find('Earlier days') ? ', and still a button' : ''); }, what + ': all seventy-two, and no button under the oldest', 9000)
        .ok(function () { var c = cards(); return /^Day 1 of seventy/.test(text(c[70])) && c[70].getAttribute('data-day') === days[0] && /first cap/.test(text(c[71])) || text(c[70]) + ' / ' + text(c[71]); }, what + ': the first of the seventy, and under it the page of a year ago, with its year')
        // (by the page's own year: the pet's clock stands a day ahead here, so on 31 December its today is of
        // the next year, and on 1 January yesterday is of the last: this fell on 31 Dec 2026)
        .ok(function () {
          var l = cards(), y = KOS.time.now().getFullYear(), n = 0;
          for (var i = 0; i < l.length; i++) {
            var other = +l[i].getAttribute('data-day').slice(0, 4) !== y;
            if (/\d{4}/.test(head(l[i])) !== other) return head(l[i]) + ' is ' + l[i].getAttribute('data-day');
            if (other) n++;
          }
          return n > 0 && n < l.length || n + ' of another year';
        }, what + ': a day of another year says its year, one of this year does not')
        .ok(whole, what + ': still nothing cut');
      toEnd(t, set.scrollMode, oldest).back();
      there(t, 'baby');
    }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    written(t, 'a diary of seventy days, and a page of a year ago', make);
    t.launch('pet');
    there(t, 'baby');
    look({ scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' }, 'by finger');
    look({ scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' }, 'page by page');
    look({ scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' }, 'page by page at the biggest text in Mono');
    look({ scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'serif' }, 'by finger at the biggest text in a serif');
    K.restore(t);
    errs.check();
    tidy(t);
  }, { timeout: 600000 });

  // Found 28 Dec 2026 by a whole run on a busy computer: the second tap came before the first answer,
  // the same thirty days were asked for twice and stood there twice (ninety cards of sixty days).
  // A person on a slow Kindle taps a button again that shows no sign of having been tapped.
  T('“Earlier days” tapped again before the days have come: the button shows that it was taken, the days come once, and each day stands once; days that don’t come give the button back', function (t) {
    var errs = K.noErrors(t), late = null, asked = 0;
    function make(now) {
      var out = [], i;
      for (i = 70; i >= 1; i--) out.push({ day: ymd(now - i * DAY), text: 'Day ' + (71 - i) + ' of seventy. We read ' + (i + 3) + ' pages together.' });
      return out;
    }
    // the kernel's answers about earlier days are held back, and counted
    function hold(fail) {
      return t['do']('the earlier days are held back', function () {
        var get = KOS.get;
        late = null;
        asked = 0;
        function back() { if (KOS.get === held) KOS.get = get; }
        function held(p, cb, o) {
          if (!/^\/api\/pet\/diary\?before=/.test(p)) return get.call(KOS, p, cb, o);
          asked++;
          if (fail) { late = function () { back(); cb(new Error('The diary is asleep.')); }; return null; }
          return get.call(KOS, p, function (e, d, s) { late = function () { back(); cb(e, d, s); }; }, o);
        }
        KOS.get = held;
        setTimeout(back, 15000);
      });
    }
    function button() { return ST.find('Earlier days'); }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    K.set(t, { scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' });
    given(t, { kind: 'fox', name: 'Pip', out: true });
    written(t, 'a diary of seventy days', make);
    t.launch('pet');
    there(t, 'baby');
    itsBook(t);
    t.tap(/^Diary/).until(function () { return cards().length === 30 ? true : cards().length + ' cards'; }, 'thirty cards to begin with', 9000);
    hold(false);
    t.tap('Earlier days')
      .until(function () { return late ? true : 'not asked yet'; }, 'the days are asked for')
      .ok(function () { var b = button(); return b && b.disabled === true ? true : 'the button looks as before: nothing says that the tap was taken'; }, 'the button shows that it was taken')
      .step('a second and a third tap, while the days are on their way', function (done) {
        var b = button();
        if (b) { b.click(); b.click(); }
        setTimeout(done, 300);
      })
      .ok(function () { return asked === 1 ? true : 'the kernel was asked ' + asked + ' times for the same days'; }, 'asked once')
      ['do']('the days come', function () { late(); })
      .until(function () { return cards().length >= 60 ? true : cards().length + ' cards'; }, 'the days are there', 9000)
      .wait(500)
      .ok(function () { return cards().length === 60 && different() === 60 ? true : cards().length + ' cards of ' + different() + ' days'; }, 'sixty cards of sixty days')
      .ok(function () { var b = button(); return b && !b.disabled ? true : 'no “Earlier days” to go on with'; }, 'the button is there again, for the rest');
    // days that don't come: the button is given back, and nothing is doubled by the next try
    hold(true);
    t.tap('Earlier days')
      .until(function () { return late ? true : 'not asked yet'; }, 'asked again')
      ['do']('they don’t come', function () { late(); })
      .toast('The diary is asleep.')
      .ok(function () { var b = button(); return b && !b.disabled && cards().length === 60 ? true : (b ? b.disabled ? 'the button stays taken' : cards().length + ' cards' : 'no button'); }, 'the button is given back, the sixty stand')
      .tap('Earlier days')
      .until(function () { return cards().length === 71 && different() === 71 && !button() ? true : cards().length + ' cards of ' + different() + ' days' + (button() ? ', and still a button' : ''); }, 'all seventy-one (the seventy and today), each once, and no button under the oldest', 9000);
    t.back();
    K.restore(t);
    errs.check();
    tidy(t);
  }, { timeout: 120000 });

  T('A page torn out: a tap on a card asks; Cancel keeps it; torn, it is gone for good and the count goes down; today\u2019s page torn is not written again today; a child reads and tears nothing', function (t) {
    var errs = K.noErrors(t), days = [];
    function make(now) {
      var out = [], i;
      days = [];
      for (i = 3; i >= 1; i--) { days.push(ymd(now - i * DAY)); out.push({ day: ymd(now - i * DAY), text: 'Day ' + (4 - i) + ' of three.' }); }
      return out;
    }
    function tap(day) {
      return t.step('tap the card of ' + day(), function (done) {
        var c = card(day());
        if (!c) return done('no card of ' + day());
        ST.press(c);
        setTimeout(function () { done(); }, 250);
      });
    }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clockRead(t);
    written(t, 'a diary of three days', make);
    t.launch('pet');
    there(t, 'baby');
    diary(t, 'Diary 4 days', 4)
      .ok(function () { var c = cards()[1]; return c.getAttribute('role') === 'button' && /\btap\b/.test(c.className) || 'a card is no button'; }, 'a card is a button');
    // Cancel, and a tap beside the menu: the page stays
    tap(function () { return days[1]; })
      .until(function () { return !!sheet() && 'Tear this page out' in menu() && menu()['Tear this page out'] === 'It is gone for good, and this day is not written again' || title() + ': ' + menu()._; }, 'the day\u2019s menu: tear this page out', 5000)
      .ok(function () { return title().toLowerCase() === ST.norm(KOS.time.dateLong(U.parseYmd(days[1]), 'other')).toLowerCase() || title(); }, 'under the day it is about')
      .tap(/^Tear this page out/)
      .until(function () { return /^Tear this page out\?/.test(dialog()) && /gone for good/.test(dialog()) || dialog(); }, 'it asks first', 5000)
      .tap('Cancel').noOverlay()
      .ok(function () { return cards().length === 4 && !!card(days[1]) || cards().length + ' pages'; }, 'Cancel: the page is there');
    tap(function () { return days[1]; }).until(function () { return !!sheet() || 'no menu'; }, 'the menu again', 5000)
      .tap('$.scrim', 'tap outside the menu').noOverlay()
      .ok(function () { return cards().length === 4 || cards().length + ' pages'; }, 'a tap outside: the page is there');
    // torn
    tap(function () { return days[1]; }).tap(/^Tear this page out/).tap('Tear it out').toast('The page is out.')
      .until(function () { return D.bar() === 'Diary 3 days' && cards().length === 3 && !card(days[1]) && !!card(days[0]) && !!card(days[2]) || '\u201c' + D.bar() + '\u201d, ' + cards().length; }, 'the page is out, the others stay', 9000)
      .kv('pet', 'diary', function (v) { return v && v.pages.length === 2 && v.torn && v.torn.indexOf(days[1]) >= 0 || JSON.stringify(v).slice(0, 200); });
    // today's page
    tap(today).tap(/^Tear this page out/).tap('Tear it out').toast('The page is out.')
      .until(function () { return D.bar() === 'Diary 2 days' && cards().length === 2 && !card(today()) || '\u201c' + D.bar() + '\u201d, ' + cards().length; }, 'today\u2019s page is out', 9000)
      .back();
    there(t, 'baby');
    t.api('POST', '/api/pet/do', { what: 'feed', food: 'porridge' }, ok200('porridge'), 'a bowl of porridge, later that day');
    later(t);
    there(t, 'baby');
    diary(t, 'Diary 2 days', 2).ok(function () { return !card(today()) || 'today is written again: ' + text(card(today())); }, 'what is done later that day is not written down').back();
    // the day after is a day like others
    clock(t, { add: DAY });
    back(t);
    there(t, 'baby');
    diary(t, 'Diary 3 days', 3).back();
    // both torn at once by two quick fingers: one question
    there(t, 'baby');
    itsBook(t);
    t.tap(/^Diary/).until(function () { return cards().length === 3 || cards().length + ' cards'; }, 'the diary', 9000)
      .step('two fingers on one card', function (done) {
        var c = card(days[0]);
        ST.press(c); ST.press(c);
        setTimeout(function () { var n = document.querySelectorAll('#overlay .sheet').length; done(n === 1 ? null : n + ' menus'); }, 400);
      })
      .tap('$.scrim', 'tap outside the menu').noOverlay().back();
    there(t, 'baby');
    // a child reads, and tears nothing
    t.home()
      .api('POST', '/api/kids/pin', { pin: ST.sa.KIDS_PIN }, ok200('pin'))
      .api('POST', '/api/kids/start', { apps: ['clock', 'pet'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'pet'] } }); })
      .launch('pet');
    there(t, 'baby');
    diary(t, 'Diary 3 days', 3)
      .ok(function () { var c = card(days[0]); return c.getAttribute('role') !== 'button' && !/\btap\b/.test(c.className) || 'a card is a button for a child'; }, 'a child\u2019s card is no button')
      .step('a child taps a card', function (done) {
        ST.press(card(days[0]));
        setTimeout(function () { done(KOS.ui.hasOverlay() ? 'a menu opened for a child' : null); }, 400);
      })
      .step('the kernel says no as well', function (done) {
        post('/api/pet/diary', { tear: days[0] }, function (err, d, st) { done(st === 403 && NO.test(err && err.message || '') ? null : 'tearing as a child: ' + st + ' ' + (err && err.message)); });
      })
      .ok(function () { return cards().length === 3 || cards().length + ' cards'; }, 'the three pages are there')
      .home();
    ST.sa.adult(t);
    t.until(function () { return !KOS.kids.on(); }, 'the profile is left');
    errs.check();
    tidy(t);
  }, { timeout: 150000 });

  T('A diary that doesn\u2019t open, and one more try; left while it is on its way; earlier days that don\u2019t come; an egg has none, nobody has none, and goodbye takes it along', function (t) {
    var errs = K.noErrors(t);
    function make(now) { var out = [], i; for (i = 40; i >= 1; i--) out.push({ day: ymd(now - i * DAY), text: 'Day ' + (41 - i) + '.' }); return out; }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clockRead(t);
    written(t, 'a diary of forty days', make);
    t.launch('pet');
    there(t, 'baby');
    K.fake(t, '/api/pet/diary', 'The Kindle is busy');
    itsBook(t);
    t.tap(/^Diary/).see('The diary didn\u2019t open').see('The Kindle is busy')
      .ok(function () { return D.bar() === 'Diary' && !cards().length || D.bar() + ', ' + cards().length; }, 'no cards, and the bar says no number');
    K.unfake(t);
    t.tap('Try again').until(function () { return D.bar() === 'Diary 41 days' && cards().length === 30 || D.bar(); }, 'one more try: the diary', 9000);
    // the earlier days don't come: what is there stays, and it says so
    K.fake(t, '/api/pet/diary?before=', 'The Kindle is busy');
    t.tap('Earlier days').toast('The Kindle is busy')
      .ok(function () { return cards().length === 30 && !!ST.find('Earlier days') || cards().length + ' cards'; }, 'the thirty stay, and the button too');
    K.unfake(t);
    t.tap('Earlier days').until(function () { return cards().length === 41 && !ST.find('Earlier days') || cards().length + ' cards'; }, 'and then they come', 9000).back();
    there(t, 'baby');
    // an answer that is none
    K.fake(t, '/api/pet/diary', null, { name: 'Pip', pages: 'none' });
    itsBook(t);
    t.tap(/^Diary/).see('The diary didn\u2019t open').back();
    K.unfake(t);
    // left while it is on its way
    K.fake(t, '/api/pet/diary', null, undefined, 1200);
    itsBook(t);
    t.tap(/^Diary/).back().wait(1700)
      .ok(function () { return !!P.room() && !/Diary/.test(D.bar()) || D.bar(); }, 'left before it came: the room, and no diary over it');
    K.unfake(t);
    // nothing written: a pet whose every page was torn out
    t.api('PUT', '/api/kv/pet/diary', { pages: [] }, ok200('an empty diary'))
      .step('today\u2019s page out', function (done) { post('/api/pet/diary', { tear: today() }, function (err) { done(err ? err.message : null); }); });
    back(t);
    there(t, 'baby');
    itsBook(t).ok(function () { return menu().Diary === 'Nothing written yet' || menu().Diary; }, 'its book: nothing written yet');
    t.tap(/^Diary/).see('Nothing written yet').see('Pip writes a page at the end of each day you spend together.')
      .ok(function () { return D.bar() === 'Diary' && !cards().length || D.bar(); }, 'an empty diary says so')
      .back();
    // goodbye takes it along
    t.api('POST', '/api/pet/do', { what: 'goodbye', sure: true }, ok200('goodbye'))
      .kv('pet', 'diary', function (v) { return v === null || v === undefined || JSON.stringify(v).slice(0, 80); })
      .api('GET', '/api/pet/diary', null, function (d, st) { return st === 409 || 'the diary of nobody: ' + st; }, 'nobody has no diary')
      .api('POST', '/api/pet/diary', { tear: '2026-01-01' }, function (d, st) { return st === 409 || 'tearing nobody\u2019s page: ' + st; });
    // an egg has no book, and no day is written for it
    given(t, { kind: 'cat', name: 'Pip', warm: 2 });
    back(t);
    there(t, 'egg')
      .ok(function () { return !ST.find('Its book') || 'an egg has a book'; }, 'an egg has no book in its bar')
      .api('GET', '/api/pet/diary', null, function (d, st) { return st === 200 && d.pages.length === 0 && d.count === 0 || st + ' ' + JSON.stringify(d).slice(0, 120); }, 'and no day is written from inside an egg')
      .api('POST', '/api/pet/diary', { tear: 'the day before' }, function (d, st) { return st === 400 || 'a day that is none: ' + st; })
      .api('POST', '/api/pet/diary', { tear: '2020-02-02' }, function (d, st) { return st === 404 || 'a page that is not there: ' + st; });
    errs.check();
    tidy(t);
  }, { timeout: 150000 });

  // ------------------------------------------------------------------ what it knows

  T('What I know about you: in About; nothing yet; a name, quiet hours, the sky and a birthday, each with where it has it from; a tap asks and says what follows; struck out it stands below, and \u201cKnow again\u201d brings it back', function (t) {
    var errs = K.noErrors(t);
    K.save(t, [], SET);
    K.set(t, NOBODY);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby');
    about(t).ok(function () { return 'What I know about you' in rows() || JSON.stringify(rows()); }, 'About has the line');
    t.tap('What I know about you').noOverlay()
      .until(function () { return D.bar() === 'What I know about you' || D.bar(); }, 'its page', 9000)
      .see('Pip keeps this about you and nothing else, and it stays on this Kindle. Tap a line to strike it out.')
      .see('Pip knows nothing about you yet.')
      .ok(function () { return !!field() && field().getAttribute('placeholder') === 'Tell Pip something' && !ST.layer().querySelector('.list.boxed[data-rows]') || 'no field, or a list of nothing'; }, 'a field to tell it something, and no list of nothing')
      .back();
    // what Settings say, and a birthday
    K.set(t, { owner: 'Ana', notify: { quiet: true, quietFrom: '22:30', quietTo: '06:15' } });
    clock(t, { sky: 'rain' });
    t.api('POST', '/api/pet/do', { what: 'yours', day: '03-14' }, ok200('a birthday'), 'a birthday told');
    later(t);
    there(t, 'baby');
    knows(t, 'name,birthday,bedtime,sky')
      .ok(function () { return line('name', 'Your name is Ana.', 'From Settings'); }, 'the name, from Settings')
      .ok(function () { return line('birthday', 'Your birthday is on 14 March.', 'You told me'); }, 'the birthday, told')
      .ok(function () { return line('bedtime', 'Your Kindle goes quiet at 22:30. That is my bedtime too.', 'From your quiet hours'); }, 'the quiet hours')
      .ok(function () { return line('sky', /^The sky over my garden is the one (where you are|over [^.]+)\.$/, 'From Weather'); }, 'the sky: the one where its owner is (by name, where Weather has a place)')
      .ok(wholeLines, 'every line whole')
      .notSee('Struck out');
    // Cancel keeps it
    strike(t, 'name', /\u201CYour name is Ana\.\u201D Pip calls you \u201Cyou\u201D from now on\./).tap('Cancel').noOverlay()
      .ok(function () { return lines()._ === 'name,birthday,bedtime,sky' || lines()._; }, 'Cancel: nothing is struck out');
    // struck out
    strike(t, 'name').tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'birthday,bedtime,sky,back:name' || lines()._; }, 'the name is struck out, and stands below', 6000)
      .see('Struck out')
      .ok(function () { var l = lines()['back:name']; return l.text === 'Your name' && l.end === 'Know again' && window.getComputedStyle(l.el.querySelector('.r-title')).textDecoration.indexOf('line-through') >= 0 || l.text + ', ' + l.end; }, 'as \u201cYour name\u201d with a line through it, and \u201cKnow again\u201d')
      .kv('pet', 'state', function (v) { return v && v.struck && v.struck.join() === 'name' || JSON.stringify(v && v.struck); });
    strike(t, 'bedtime', /Pip keeps its own bedtime: nine in the evening\./).tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'birthday,sky,back:name,back:bedtime' || lines()._; }, 'the quiet hours too', 6000);
    strike(t, 'sky', /Its garden gets the sky of the season\./).tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'birthday,back:name,back:bedtime,back:sky' || lines()._; }, 'the sky too', 6000);
    strike(t, 'birthday', /Pip forgets the day, and keeps no cake for it\./).tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'back:name,back:bedtime,back:sky' || lines()._; }, 'the birthday is forgotten: nothing to know again, it was told', 6000)
      .see('Pip knows nothing about you yet.')
      .kv('pet', 'state', function (v) { return v && !v.yours && v.struck.length === 3 || JSON.stringify(v && [v.yours, v.struck]); })
      .ok(wholeLines, 'the struck lines whole');
    // known again
    t.tap(/^Your name/).toast('Pip may know it again.')
      .until(function () { return lines()._ === 'name,back:bedtime,back:sky' || lines()._; }, 'the name is known again', 6000)
      .ok(function () { return line('name', 'Your name is Ana.', 'From Settings'); }, 'as it was');
    t.tap(/^Your quiet hours/).until(function () { return lines()._ === 'name,bedtime,back:sky' || lines()._; }, 'the quiet hours again', 6000)
      .tap(/^The weather where you are/).until(function () { return lines()._ === 'name,bedtime,sky' || lines()._; }, 'and the sky', 6000)
      .notSee('Struck out')
      .back();
    // a 12-hour clock says the hour its way
    K.set(t, { clock24h: false });
    there(t, 'baby');
    knows(t, 'name,bedtime,sky').ok(function () { return line('bedtime', 'Your Kindle goes quiet at 10:30 pm. That is my bedtime too.', 'From your quiet hours'); }, 'by a 12-hour clock: 10:30 pm').back();
    K.restore(t);
    errs.check();
    tidy(t);
  }, { timeout: 150000 });

  T('Tell it something: Enter and the plus; an empty line adds nothing; the same twice; the longest sentence whole; struck out for good; two hundred and the field goes; reached by finger and page by page at the biggest text', function (t) {
    var errs = K.noErrors(t), LONG = 'My grandmother Wilhelmina lives in a small house by the sea and bakes an apple cake with cinnamon every single Sunday afternoon in winter';
    function last() { var l = lines().told || []; return l.length ? l[l.length - 1].el : null; }
    function fill(n) {
      return t.step('told ' + n + ' things more', function (done) {
        var i = 0;
        (function next() {
          if (i >= n) return done();
          post('/api/pet/knows', { tell: 'Thing number ' + (++i) + ' that I told my pet about myself.' }, function (err) { if (err) return done('telling: ' + err.message); next(); });
        })();
      });
    }
    function look(set, what, all) {
      K.set(t, set);
      back(t);
      there(t, 'baby');
      knows(t).ok(function () { var l = lines(), n = (l.told || []).length, more = Object.keys(l).filter(function (x) { return /^show all /.test(x) && /^Show all 1\d\d$/.test(l[x].text); }); return n >= 10 && n < 30 && more.length === 1 && !field() || n + ' told, ' + l._.slice(-60) + (field() ? ', and a field' : ''); }, what + ': the ten newest of a long group, and no field for one more')
        .ok(wholeLines, what + ': every line whole');
      toEnd(t, set.scrollMode, function () { return ST.layer().querySelector('[data-kind="forget told"]'); });
      if (!all) { t.back(); there(t, 'baby'); return; }
      t.tap(/^Show all 1\d\d$/).ok(function () { return (lines().told || []).length === 200 && !field() || (lines().told || []).length + ' told' + (field() ? ', and a field' : ''); }, what + ': two hundred sentences, and no field for one more')
        .ok(wholeLines, what + ': every sentence whole');
      toEnd(t, set.scrollMode, last).back();
      there(t, 'baby');
    }
    K.save(t, [], SET.concat(['scrollMode', 'textScale', 'bigTargets', 'font']));
    K.set(t, NOBODY);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby');
    knows(t, '');
    tell(t, 'My sister is called Ana.').toast('Pip will remember.')
      .until(function () { var l = lines().told; return l && l.length === 1 && l[0].text === '\u201CMy sister is called Ana.\u201D' && l[0].from === 'You told me' || lines()._; }, 'told with Enter: the sentence in quotes, \u201cYou told me\u201d', 6000)
      .ok(function () { return field().value === '' || 'the field keeps \u201c' + field().value + '\u201d'; }, 'the field is empty again')
      .notSee('Pip knows nothing about you yet.');
    tell(t, '  I   like tea \t more than coffee ', 'plus').toast('Pip will remember.')
      .until(function () { var l = lines().told; return l && l.length === 2 && toldOf('I like tea more than coffee\u201D').length === 1 || JSON.stringify((l || []).map(function (x) { return x.text; })); }, 'told with the plus: its blanks put right', 6000);
    // nothing, and the same again
    t.type('Tell Pip something', '   ', { enter: true }).wait(400)
      .ok(function () { return (lines().told || []).length === 2 || 'a blank line was added'; }, 'a blank line adds nothing');
    tell(t, 'my sister is called ana.').toast('Pip knows that already.')
      .ok(function () { return (lines().told || []).length === 2 || 'told twice'; }, 'the same again, in small letters: it knows that already');
    // the longest
    tell(t, LONG + ', and a good deal more that does not fit into one sentence of a hundred and forty letters').toast('Pip will remember.')
      .until(function () { var l = lines().told; var g = toldOf('My grandmother Wilhelmina')[0]; return l && l.length === 3 && !!g && g.text.length <= 142 && g.text.length > 120 || JSON.stringify(g && g.text) + ' of ' + (l || []).length; }, 'a sentence too long is kept to its first 140 letters', 6000)
      .ok(wholeLines, 'and stands whole, on as many lines as it needs');
    // struck out for good
    strike(t, 'told~My sister', /\u201CMy sister is called Ana\.\u201D Pip forgets the sentence\./).tap('Cancel').noOverlay()
      .ok(function () { return (lines().told || []).length === 3 || 'Cancel struck it out'; }, 'Cancel keeps it');
    strike(t, 'told~My sister').tap('Strike out').toast('Struck out.')
      .until(function () { var l = lines().told; return l && l.length === 2 && !toldOf('My sister').length && toldOf('I like tea').length === 1 || lines()._; }, 'the sentence is gone', 6000)
      .notSee('Struck out')
      .api('GET', '/api/pet/knows?q=who+is+ana', null, function (d) { return d.matches && d.matches.length === 0 || JSON.stringify(d.matches); }, 'and it no longer answers with it')
      .api('GET', '/api/pet/knows?q=do+i+like+tea', null, function (d) { return d.matches && d.matches.length === 1 && d.matches[0] === 'I like tea more than coffee' || JSON.stringify(d.matches); }, 'what stays is found by a word of a question')
      .back();
    there(t, 'baby');
    // two hundred
    fill(198);
    t.step('one more is refused by the kernel', function (done) {
      post('/api/pet/knows', { tell: 'One too many.' }, function (err, d, st) { done(st === 409 && /Pip can keep 200 things you tell it\. Strike one out first\./.test(err && err.message || '') ? null : st + ' ' + (err && err.message)); });
    });
    look({ scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' }, 'by finger', true);
    look({ scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' }, 'page by page at the biggest text in Mono');
    look({ scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'serif' }, 'by finger at the biggest text in a serif');
    K.restore(t);
    back(t);
    there(t, 'baby');
    // one struck out: the field is back
    knows(t).tap(/^Show all 1\d\d$/);
    strike(t, 'told:199').tap('Strike out').toast('Struck out.')
      .until(function () { return (lines().told || []).length === 199 && !!field() || (lines().told || []).length + ' told'; }, 'one struck out: a hundred and ninety-nine, and the field is back', 6000)
      .back();
    errs.check();
    tidy(t);
  }, { timeout: 600000 });

  T('What it noticed: when you read and look in, the book in hand, the words it keeps, the game played most; struck out, what it counted is thrown away and not counted again; a kind of suggestion refused is a line too', function (t) {
    var errs = K.noErrors(t);
    K.save(t, [], SET);
    K.set(t, NOBODY);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    shape(t, 'an evening reader with a book, three words and a favourite game', function (v, now) {
      well(v, now);
      v.readsAt = [0, 10, 90, 0]; v.looksAt = [14, 2, 1, 0];
      v.read = v.read || {};
      v.read.book = { path: '/b/emma.epub', title: 'Emma', percent: 42, at: now };
      v.read.words = [{ w: 'vex', g: 'to annoy', from: 'Emma', at: now }, { w: 'quay', g: 'a landing place', from: 'Emma', at: now, right: 5 }, { w: 'ell', g: 'a measure', from: 'Emma', at: now }];
      v.scores = { rps: { played: 7, won: 3 }, ttt: { played: 2 } };
    });
    K.set(t, { pet: { suggestKinds: { backup: false } } });
    t.launch('pet');
    there(t, 'baby');
    knows(t, 'book,words,reads,looks,game,tip:backup')
      .ok(function () { return line('book', 'We are reading \u201CEmma\u201D together, 42% of the way.', 'From your reader'); }, 'the book in hand')
      .ok(function () { return line('words', 'I keep 3 words you looked up; 1 of them you know for good.', 'From your books'); }, 'the words it keeps')
      .ok(function () { return line('reads', 'You read mostly in the evening.', 'I noticed'); }, 'when you read')
      .ok(function () { return line('looks', 'Most often you look in on me in the morning.', 'I noticed'); }, 'when you look in')
      .ok(function () { return line('game', 'We play rock, paper, scissors more than anything else.', 'I noticed'); }, 'the game played most')
      .ok(function () { return line('tip:backup', /^You do not want me to bring up .+\.$/, 'You told me'); }, 'a kind of suggestion refused')
      .ok(wholeLines, 'every line whole');
    strike(t, 'words', /Pip forgets the 3 words it keeps, and keeps no new ones\./).tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'book,reads,looks,game,tip:backup,back:words' || lines()._; }, 'the words are struck out', 6000);
    strike(t, 'book', /Pip still reads along, and keeps no book\u2019s name\./).tap('Strike out').toast('Struck out.');
    strike(t, 'reads', /Pip forgets what it counted, and stops counting\./).tap('Strike out').toast('Struck out.');
    strike(t, 'looks', /Pip forgets what it counted, and stops counting\./).tap('Strike out').toast('Struck out.');
    strike(t, 'game', /Pip stops saying so\./).tap('Strike out').toast('Struck out.');
    strike(t, 'tip:backup', /Pip may bring it up again\./).tap('Strike out').toast('Struck out.')
      .until(function () { return lines()._ === 'back:book,back:words,back:reads,back:looks,back:game' || lines()._; }, 'all six struck out; the refusal is simply taken back', 6000)
      .ok(function () { var l = lines(); return l['back:book'].text === 'The book in hand' && l['back:words'].text === 'The words you look up' && l['back:reads'].text === 'When you read' && l['back:looks'].text === 'When you look in' && l['back:game'].text === 'The game we play most' || JSON.stringify([l['back:book'].text, l['back:words'].text, l['back:reads'].text, l['back:looks'].text, l['back:game'].text]); }, 'each under a name of its own')
      .kv('pet', 'state', function (v) { return v && !v.readsAt && !v.looksAt && !(v.read && v.read.book) && !(v.read && v.read.words && v.read.words.length) && v.struck.length === 5 || JSON.stringify(v && [v.readsAt, v.looksAt, v.read, v.struck]).slice(0, 300); })
      .ok(function () { return KOS.settings.get('pet.suggestKinds.backup', true) !== false || 'the refusal is still set'; }, 'and that kind of suggestion is allowed again')
      .back();
    // more of the same is not counted again
    there(t, 'baby');
    t.api('POST', '/api/pet/read', { path: '/b/emma.epub', title: 'Emma', pages: 30, minutes: 200, percent: 60 }, ok200('reading'), 'two hundred minutes read')
      .api('POST', '/api/pet/words', { add: { w: 'vex', g: 'to annoy', from: 'Emma' } }, ok200('a word'), 'a word looked up')
      .kv('pet', 'state', function (v) { return v && !v.readsAt && !(v.read && v.read.book) && !(v.read && v.read.words && v.read.words.length) && v.read.pages >= 30 || JSON.stringify(v && [v.readsAt, v.read]).slice(0, 300); });
    later(t);
    there(t, 'baby');
    knows(t, 'back:book,back:words,back:reads,back:looks,back:game').see('Pip knows nothing about you yet.');
    // known again: it begins to count anew
    t.tap(/^The book in hand/).until(function () { return lines()._ === 'back:words,back:reads,back:looks,back:game' || lines()._; }, 'the book may be known again: nothing to say yet', 6000)
      .back();
    t.api('POST', '/api/pet/read', { path: '/b/emma.epub', title: 'Emma', pages: 1, minutes: 1, percent: 61 }, ok200('reading'), 'a page more');
    later(t);
    there(t, 'baby');
    knows(t, 'book,back:words,back:reads,back:looks,back:game').ok(function () { return line('book', 'We are reading \u201CEmma\u201D together, 61% of the way.', 'From your reader'); }, 'the book is back with the next page read').back();
    K.restore(t);
    errs.check();
    tidy(t);
  }, { timeout: 150000 });

  T('The page is its owner\u2019s: not in a child\u2019s About, not by its address, not from the kernel; a page that doesn\u2019t open and one more try; left while on its way; a line struck out twice; an egg and nobody have none', function (t) {
    var errs = K.noErrors(t);
    function no(what) { return function (d, st, err) { return st === 403 && NO.test(err && err.message || '') || what + ': ' + st + ' ' + (err && err.message); }; }
    K.save(t, [], SET);
    K.set(t, NOBODY);
    given(t, { kind: 'fox', name: 'Pip', out: true });
    t.api('POST', '/api/pet/knows', { tell: 'My sister is called Ana.' }, ok200('telling'), 'a sentence told');
    t.launch('pet');
    there(t, 'baby');
    // a page that doesn't open
    K.fake(t, '/api/pet/knows', 'The Kindle is busy');
    about(t);
    t.tap('What I know about you').noOverlay().see('The page didn\u2019t open').see('The Kindle is busy');
    K.unfake(t);
    t.tap('Try again').until(function () { return lines()._ === 'told' || lines()._; }, 'one more try: the page', 9000).back();
    there(t, 'baby');
    K.fake(t, '/api/pet/knows', null, { name: 'Pip', facts: 'none' });
    about(t);
    t.tap('What I know about you').noOverlay().see('The page didn\u2019t open').back();
    K.unfake(t);
    K.fake(t, '/api/pet/knows', null, undefined, 1200);
    about(t);
    t.tap('What I know about you').noOverlay().back().wait(1700)
      .ok(function () { return !!P.room() && !/What I know/.test(D.bar()) || D.bar(); }, 'left before it came: the room, and no page over it');
    K.unfake(t);
    // struck out from under the page: it says so, and nothing breaks
    there(t, 'baby');
    knows(t, 'told')
      .api('GET', '/api/pet/knows', null, function (d) { return d.told.length === 1 || 'told: ' + d.told.length; })
      .step('the sentence is struck out elsewhere', function (done) {
        KOS.get('/api/pet/knows', function (err, d) { post('/api/pet/knows', { strike: 'told:' + d.told[0].id }, function (e) { done(e ? e.message : null); }); });
      });
    strike(t, 'told:0').tap('Strike out').toast('It knows no such thing.')
      .ok(function () { return D.bar() === 'What I know about you' || D.bar(); }, 'struck out twice: \u201cIt knows no such thing.\u201d, and the page stays')
      .back();
    // straight to the page (its answer on the Ask page leads there), and Back leaves the app
    t.home()['do']('open the page by its address', function () { KOS.shell.launch('pet', { page: 'knows' }); })
      .until(function () { return D.bar() === 'What I know about you' || D.bar(); }, 'the page alone', 9000)
      .back().until(function () { return !P.room() || 'its room is under the page'; }, 'Back leaves it: no room under it', 4000);
    // a child's Kindle
    t.home()
      .api('POST', '/api/kids/pin', { pin: ST.sa.KIDS_PIN }, ok200('pin'))
      .api('POST', '/api/kids/start', { apps: ['clock', 'pet'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'pet'] } }); })
      .launch('pet');
    there(t, 'baby');
    about(t).ok(function () { return !('What I know about you' in rows()) || 'a child\u2019s About has the line'; }, 'a child\u2019s About has no such line')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay()
      .api('GET', '/api/pet/knows', null, no('reading it'), 'the kernel: not a child\u2019s to read')
      .api('GET', '/api/pet/knows?q=ana', null, no('asking it'), 'nor to ask')
      .api('POST', '/api/pet/knows', { tell: 'I am seven.' }, no('telling'), 'nor to tell')
      .api('POST', '/api/pet/knows', { strike: 'name' }, no('striking out'), 'nor to strike out')
      .home()['do']('a child opens the page by its address', function () { KOS.shell.launch('pet', { page: 'knows' }); });
    there(t, 'baby').ok(function () { return !/What I know/.test(D.bar()) || 'a child got the page'; }, 'by its address a child gets the room');
    t.home();
    ST.sa.adult(t);
    t.until(function () { return !KOS.kids.on(); }, 'the profile is left');
    // an egg, and nobody
    given(t, { kind: 'cat', name: 'Pip', warm: 2 });
    t.launch('pet');
    there(t, 'egg').tap('About')
      .until(function () { return title() === 'Pip' && !!rows().Egg || title(); }, 'About an egg', 6000)
      .ok(function () { return !('What I know about you' in rows()) || 'an egg knows something'; }, 'an egg has no such line')
      ['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay()
      .api('GET', '/api/pet/knows', null, function (d, st) { return st === 409 || 'what an egg knows: ' + st; }, 'the kernel: an egg knows nothing yet');
    given(t, null);
    t.api('GET', '/api/pet/knows', null, function (d, st) { return st === 409 || 'what nobody knows: ' + st; }, 'and nobody knows nothing')
      .api('POST', '/api/pet/knows', { tell: 'Hello.' }, function (d, st) { return st === 409 || 'telling nobody: ' + st; });
    K.restore(t);
    errs.check();
    tidy(t);
  }, { timeout: 150000 });
})();

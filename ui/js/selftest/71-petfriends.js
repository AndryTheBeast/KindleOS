/* Companion friends (pet.js, kernel/petfriends.go): a visit to a Kindle this
 * one knows, and a visitor from there.
 *
 * "A friend's" is the last of its places: the page Friends says who is
 * where, lists the known Kindles (Beam, "Remember this Kindle") and keeps
 * the postcards. A visit is asked for first; then its room is empty for an
 * hour, its page says where it is, nothing can be done for it, and it can be
 * called home. At the other Kindle it is a guest who brought leaves. It
 * comes home by its own clock with a postcard and a line in the diary, and
 * goes out once a day. The other way round a visitor is said in its line and
 * on the page, and the one who has a visitor stays at home.
 *
 * The other Kindle is the sandbox's second kernel ("Kitchen Kindle", the
 * tool "peer"), with a pet of its own and its own clock. The pets' clocks
 * are the kernels' test clocks; every test puts this one's back.
 * A goodbye is no end either: who was said goodbye to is in a friend's
 * garden for 30 days (kernel/petaway.go), stands above the ten to choose
 * from with the days it has left, and is called back with everything that
 * was its own, or let stay for good after one question.
 *
 * Not checked here: a Kindle that does not answer (it would look for it on
 * the real network: kernel/petfriends_test.go), what another Kindle may say
 * of its pet (the same), and the pixels (the scenes and the Kindle's own
 * pictures).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.pet) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion friends', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var sheet = P.sheet, menu = P.menu, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy, back = P.back, post = P.post;
  var KEYS = ['notes/items', 'peers/list', 'beam/last', 'beam/remember', 'notify/shared', 'petaway/list'];
  var SET = ['owner', 'notify', 'clock24h', 'deviceName', 'kids', 'scrollMode', 'textScale', 'bigTargets', 'font'];
  var HOME = { owner: '', clock24h: true, deviceName: 'Bedroom Kindle', notify: { quiet: false }, scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' };
  var MIN = 60000, DAY = 86400000;

  function boxOf(el) { return el.getBoundingClientRect(); }
  function bodyOf(el) { var sc = el; while (sc && !/(^| )body( |$)/.test(sc.className || '')) sc = sc.parentNode; return sc; }
  function floor() { var b = document.getElementById('silk'); return b ? boxOf(b).top : window.innerHeight; }
  function seen(el) { var b = boxOf(el); return b.top >= 0 && b.bottom <= floor() + 1; }
  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  function dialog() { var d = document.querySelector('#overlay .dialog'); return d ? ST.norm(d.textContent) : ''; }

  // ---- the other Kindle
  var kitchen = {};
  function peer(t, what, args, check, why) {
    var a = { 'do': what }, k;
    for (k in args || {}) if (args.hasOwnProperty(k)) a[k] = args[k];
    return t.kernel('peer', a, function (r) {
      if (r.state !== 'pass') return (why || what) + ': ' + (r.detail || JSON.stringify(r).slice(0, 200));
      var ok = check ? check(r.data || {}) : true;
      return ok === true || (why || what) + ': ' + (typeof ok === 'string' ? ok : JSON.stringify(r.data).slice(0, 300));
    });
  }
  // asked again until it is so (what the other Kindle is told in the background)
  function peerUntil(t, check, why) {
    return t.step(why, function (done) {
      var end = Date.now() + 8000;
      (function ask() {
        ST.ask('kernel', { id: 'peer', args: { 'do': 'petstate' } }, function (res) {
          var d = res && res.data || {};
          if (check(d) === true) return done();
          if (Date.now() > end) return done(why + ': ' + JSON.stringify(d).slice(0, 300));
          setTimeout(ask, 300);
        });
      })();
    });
  }
  // two Kindles that know each other, a pet on each: Pip the fox here, Momo the owl there
  function neighbours(t) {
    K.save(t, KEYS, SET);
    K.set(t, HOME);
    K.put(t, 'notes', 'items', [{ id: 'st-f1', title: 'ST hello', body: 'ST hello', pinned: false, tags: [], created: 1, updated: 1 }]);
    K.put(t, 'peers', 'list', []);
    peer(t, 'start', null, function (d) { kitchen = d; return !!(d.addr && d.pin); }, 'the second Kindle');
    t.step('the two are paired (a Beam with the PIN, remembered)', function (done) {
      post('/api/beam', { address: kitchen.addr, pin: kitchen.pin, kind: 'note', id: 'st-f1', remember: true }, function (err, d) {
        done(err ? 'pairing: ' + err.message : d && d.to === 'Kitchen Kindle' ? null : 'beamed to ' + JSON.stringify(d));
      });
    });
    peer(t, 'pet', { kind: 'owl', name: 'Momo' }, function (d) { kitchen.leaves = d.leaves; return d.name === 'Momo'; }, 'a pet over there');
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    return t;
  }
  function apart(t) {
    t.step('the two forget each other', function (done) {
      KOS.get('/api/peers', function (err, d) {
        var l = !err && d && d.list || [], n = l.length;
        if (!n) return done();
        U.each(l, function (k) { post('/api/peers/forget', { id: k.id }, function () { if (!--n) done(); }); });
      });
    });
    peer(t, 'close');
    t.home();
    tidy(t);
    K.unfake(t);
    return K.restore(t);
  }

  // ---- the page
  function places(t) {
    return t.tap('Its places').until(function () { return /^Where to, /.test(title()) && 'A friend\u2019s' in menu() || '\u201c' + title() + '\u201d: ' + menu()._; }, 'its places, the last of them a friend\u2019s', 6000);
  }
  function friends(t, bar) {
    places(t);
    return t.tap(/^A friend\u2019s/).until(function () { return D.bar() === (bar || 'Friends') && !!ST.layer().querySelector('.section-title') || '\u201c' + D.bar() + '\u201d'; }, 'the page \u201c' + (bar || 'Friends') + '\u201d', 9000);
  }
  function who() { var c = ST.layer().querySelector('.card[data-kind="out visiting"], .card[data-kind="a guest"]'), w = c && c.querySelector('.pt-whot'); return w ? ST.norm(w.querySelector('b').textContent) + ' | ' + ST.norm(w.querySelector('.small').textContent) : ''; }
  function face() { var f = ST.layer().querySelector('.pt-whoface'); return !!(f && f.querySelector('svg') && f.offsetHeight > 20); }
  function why() { var e = ST.layer().querySelector('.pt-why'); return e ? ST.norm(e.textContent) : ''; }
  function kindle(name) {
    var r = ST.layer().querySelectorAll('.row[data-kind="a Kindle to visit"]');
    for (var i = 0; i < r.length; i++) if (ST.norm(r[i].querySelector('.r-title').textContent) === name) return r[i];
    return null;
  }
  function tapKindle(t, name) { return ST.sa.tapEl(t, 'the row \u201c' + name + '\u201d', function () { return kindle(name); }); }
  function cards() {
    var l = ST.layer().querySelectorAll('.pt-card'), out = [];
    for (var i = 0; i < l.length; i++) out.push({ el: l[i], text: ST.norm(l[i].querySelector('.pt-daytext').textContent), day: ST.norm(l[i].querySelector('.caps').textContent), pic: !!l[i].querySelector('.pt-post svg') });
    return out;
  }
  function texts() { return cards().map(function (c) { return c.text + (c.pic ? '' : ' (no picture)'); }).join(' / '); }
  function visiting(t, want, what) {
    return t.api('GET', '/api/pet/friends', null, function (d) { return !!d.visiting === want || JSON.stringify(d).slice(0, 200); }, what);
  }
  // nothing of the page is cut, and nothing leaves its width
  function whole() {
    var l = ST.layer().querySelectorAll('.pt-card, .card[data-kind], .row[data-kind="a Kindle to visit"]'), i, j, parts, sc = l.length ? bodyOf(l[0]) : null, w = sc ? boxOf(sc) : null;
    if (!l.length) return 'nothing on the page';
    for (i = 0; i < l.length; i++) {
      if (boxOf(l[i]).left < w.left - 1 || boxOf(l[i]).right > w.right + 1) return '\u201c' + ST.norm(l[i].textContent).slice(0, 30) + '\u201d leaves the page';
      parts = l[i].querySelectorAll('.caps, .pt-daytext, .pt-whot b, .pt-whot .small, .r-title, .r-sub, .pt-post');
      for (j = 0; j < parts.length; j++) {
        if (parts[j].scrollWidth > parts[j].clientWidth + 1) return '\u201c' + ST.norm(parts[j].textContent).slice(0, 40) + '\u201d is cut';
        if (boxOf(parts[j]).right > boxOf(l[i]).right + 1 || boxOf(parts[j]).bottom > boxOf(l[i]).bottom + 1) return '\u201c' + (ST.norm(parts[j].textContent).slice(0, 40) || 'a picture') + '\u201d runs out of its card';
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
            var el = last(), b = ST.find('Next page');
            if (el && seen(el)) return done();
            if (!b || b.disabled || n++ > 90) return done('the last one can\u2019t be reached page by page, after ' + n + ' pages');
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

  // ---- those in a friend's garden, on the page that offers the ten
  function away() { return document.querySelectorAll('#view .card[data-away]'); }
  function awayText(c) { var w = c && c.querySelector('.pt-whot'); return w ? ST.norm(w.querySelector('b').textContent) + ' | ' + ST.norm(w.querySelector('.small').textContent) : ''; }
  function awayAll() { var out = []; U.each(away(), function (c) { out.push(awayText(c)); }); return out.join(' / '); }
  function awayBtns(c) { var out = []; U.each(c ? c.querySelectorAll('.btn') : [], function (b) { out.push(ST.norm(b.textContent)); }); return out.join(','); }
  function awayTap(t, i, label) {
    return ST.sa.tapEl(t, '“' + label + '” on the card', function () {
      var c = away()[i], b = c ? c.querySelectorAll('.btn') : [], j;
      for (j = 0; j < b.length; j++) if (ST.norm(b[j].textContent) === label) return b[j];
      return null;
    });
  }
  function goodbye(t, name) {
    return t.tap('About').tap('Say goodbye').see('Say goodbye to ' + name + '?').tap('Go on')
      .see('Really say goodbye?').tap({ text: 'Say goodbye', 'in': '#overlay .dialog' }).toast(name + ' has moved away');
  }
  function garden(t, n, what) {
    return t.until(function () { return P.tiles().length === 10 && !P.room() && away().length === n || P.tiles().length + ' to choose from, ' + away().length + ' in the garden: ' + awayAll(); }, what, 9000);
  }

  // ------------------------------------------------------------ tests

  T('No Kindle known: a friend\u2019s is the last of its places; the page says how two Kindles get to know each other, and that no postcard has come; a page that does not open, and opens at the second try', function (t) {
    var errs = K.noErrors(t);
    K.save(t, KEYS, SET);
    K.set(t, HOME);
    K.put(t, 'peers', 'list', []);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    back(t);
    places(t)
      .ok(function () { var m = menu(); return /,A friend\u2019s,Beside the clock$/.test(m._) && m['A friend\u2019s'] === 'Over to a Kindle you know, for an hour' || m._ + ': ' + m['A friend\u2019s']; }, 'after its own five places, with what it is');
    t.tap(/^A friend\u2019s/)
      .until(function () { return D.bar() === 'Friends' && !!ST.layer().querySelector('.card[data-kind="no Kindle known"]') || D.bar(); }, 'the page Friends', 9000)
      .see('Visit a friend')
      .see('No other Kindle is known yet. Beam something to another Kindle with KindleOS and leave \u201CRemember this Kindle\u201D on: after that, your companions can visit each other.')
      .see('Postcards')
      .see('None yet. One comes home from every visit, and one stays where a visitor was.')
      .ok(function () { return who() === '' && !kindle('Kitchen Kindle') && cards().length === 0 || who() + ' / ' + texts(); }, 'nobody is anywhere, no Kindle to visit, no postcard')
      .ok(whole, 'nothing is cut')
      .back();
    t.api('POST', '/api/pet/friends', { visit: '0123456789abcdef0123456789abcdef' }, function (d, st) { return st === 404 || st + ' ' + JSON.stringify(d); }, 'a Kindle nobody knows is no place to go');
    t.api('POST', '/api/pet/friends', {}, function (d, st) { return st === 400 || st + ' ' + JSON.stringify(d); }, 'nor is nowhere');
    // the page that does not open
    K.fake(t, '/api/pet/friends', 'The Kindle is busy');
    places(t);
    t.tap(/^A friend\u2019s/)
      .until(function () { return !!ST.find('Try again') || D.bar(); }, 'it says that it didn\u2019t open', 9000)
      .see('Its friends didn\u2019t open')
      .see('The Kindle is busy');
    K.unfake(t);
    t.tap('Try again').until(function () { return !!ST.layer().querySelector('.card[data-kind="no Kindle known"]') || 'still not there'; }, 'at the second try it is there', 9000);
    // an egg has no places, and nobody to send
    t.home();
    given(t, { kind: 'owl', name: 'Momo' });
    t.api('POST', '/api/pet/friends', { visit: '0123456789abcdef0123456789abcdef' }, function (d, st) { return st === 404 || st === 409 || st + ' ' + JSON.stringify(d); }, 'an egg goes nowhere');
    t.api('GET', '/api/pet/friends', null, function (d) { return d.why === 'There is nobody to send yet.' || JSON.stringify(d); }, 'and the page would say why');
    errs.check();
    t.home();
    tidy(t);
    return K.restore(t);
  }, { timeout: 120000 });

  T('A visit: asked first, and Cancel sends nobody; over to Momo\u2019s for an hour; its room is empty, its page says where it is, two tiles, nothing is done for it; there it is a guest who brought leaves; home by its own clock with a postcard and a line in the diary; once a day', function (t) {
    var errs = K.noErrors(t);
    neighbours(t);
    back(t);
    friends(t)
      .ok(function () { var r = kindle('Kitchen Kindle'); return !!r && ST.norm(r.querySelector('.r-sub').textContent) === 'An hour there, and a postcard home' || 'no such row'; }, 'the Kindle it knows, with what a visit is')
      .ok(function () { return why() === '' && who() === '' || why() + ' / ' + who(); }, 'nothing in the way, nobody anywhere');
    tapKindle(t, 'Kitchen Kindle')
      .until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'a tap asks first', 5000)
      .ok(function () { return /Pip walks over to \u201CKitchen Kindle\u201D for an hour, with 5 leaves as a present, and brings a postcard home\. Its room is empty until then\./.test(dialog()) || dialog(); }, 'and says what a visit is')
      .tap('Cancel');
    visiting(t, false, 'Cancel sent nobody');
    tapKindle(t, 'Kitchen Kindle')
      .until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'asked again', 5000)
      .tap('Send').toast('Pip is off to Momo\u2019s.')
      .until(function () { return who() === 'Pip is at Momo\u2019s | \u201CKitchen Kindle\u201D \u00B7 back at 13:00' || who(); }, 'the page says where it is, and until when', 8000)
      .ok(function () { return face() || 'no picture'; }, 'with the picture of the one it is with')
      .ok(function () { return !!ST.find('Call Pip home') || 'no button'; }, 'and the way to call it home')
      .ok(whole, 'nothing is cut');
    tapKindle(t, 'Kitchen Kindle').toast('Pip is out visiting already.');
    // its room
    t.back()
      .until(function () { return D.bar() === 'Pip is out visiting' && P.said() === 'At Momo\u2019s until 13:00.' || D.bar() + ': ' + P.said(); }, 'its room: the title and its line say where it is', 9000)
      .until(function () { return P.care() === 'Call home,Friends' || P.care(); }, 'two tiles: call it home, and its friends', 5000);
    t.api('POST', '/api/pet/do', { what: 'feed', food: 'apple' }, function (d, st) { return st === 409 && d.error === 'Pip is at Momo\u2019s until 13:00.' || st + ' ' + JSON.stringify(d); }, 'nothing is done for one that is not there');
    t.api('GET', '/api/pet/glance?w=96', null, function (d) { return d.pet && d.pet.word === 'Out visiting' || JSON.stringify(d).slice(0, 200); }, 'around the OS it is \u201cOut visiting\u201d');
    places(t)
      .ok(function () { return menu()['A friend\u2019s'] === 'Pip is here' || menu()['A friend\u2019s']; }, 'its places say where it is');
    t.tap(/^The garden/).toast('Pip is at Momo\u2019s until 13:00.');
    // at the other Kindle
    peer(t, 'petstate', null, function (d) {
      return d.guest && d.guest.name === 'Pip' && d.guest.at === 'Bedroom Kindle' && d.leaves === kitchen.leaves + 5 && d.cards === 1 && (d.got || []).indexOf('guest:Pip|Bedroom Kindle') >= 0 && /^Pip is here/.test(d.line);
    }, 'there it is a guest, with its present, a postcard and a line for the diary');
    // half an hour on it is still out; after the hour it is home
    clock(t, { add: 30 * MIN });
    back(t).until(function () { return D.bar() === 'Pip is out visiting' || D.bar(); }, 'half an hour on: still out', 9000);
    clock(t, { add: 31 * MIN });
    back(t)
      .until(function () { return D.bar() === 'Pip the fox' && P.said() === 'Back from Momo\u2019s! I brought a postcard.' || D.bar() + ': ' + P.said(); }, 'the hour is over: home, and it says so', 9000)
      .until(function () { return P.care() === 'Feed,Wash,Play,Heal,Sleep' || P.care(); }, 'and its five tiles are back', 5000);
    friends(t, 'Friends 1 postcard')
      .ok(function () { var c = cards(); return c.length === 1 && c[0].text === 'With Momo, at \u201CKitchen Kindle\u201D' && c[0].pic || texts(); }, 'its postcard: the two of them, and where')
      .ok(function () { return who() === '' && why() === 'Pip has been out visiting today. Tomorrow again.' || who() + ' / ' + why(); }, 'nobody is out, and why it stays in for today')
      .ok(whole, 'nothing is cut');
    tapKindle(t, 'Kitchen Kindle').toast('Pip has been out visiting today. Tomorrow again.');
    visiting(t, false, 'and it stays');
    // its diary
    t.back();
    t.tap('Its book').until(function () { return 'Diary' in menu() || menu()._; }, 'its book', 6000)
      .tap(/^Diary/)
      .until(function () { var c = ST.layer().querySelector('.pt-day[data-day] .pt-daytext'), s = c ? ST.norm(c.textContent) : ''; return /Momo/.test(s) && /\u201CKitchen Kindle\u201D/.test(s) || '\u201c' + s + '\u201d'; }, 'the day\u2019s page says whom it went to see', 9000)
      .back();
    // the guest has gone home there, too
    // (nobody looked into the room over there while Pip was in it: what waits for Momo's owner is
    // one line about the whole visit, said at the next look and not before: news waits, 28 Dec 2026)
    peer(t, 'petclock', { add: 61 * MIN }, function (d) { return !d.guest && d.line === 'Momo looks at you.' && /^Pip was here, and brought \d+ leaves\.$/.test(d.waits || ''); }, 'over there the guest has gone, and its owner will be told at the next look');
    errs.check();
    return apart(t);
  }, { timeout: 240000 });

  // The Kindle's own run of 27 Dec 2026: "its line says that the visitor went (Pip looks at you.)".
  // What a guest's coming and going say was said for six seconds from the moment it happened, and
  // two pages take the Kindle longer than that to close. News waits for the look now; and a room
  // that is being looked at is told at once.
  T('News waits for a look: who came while the room was watched is said there at once, and that it went; who came and went while another app was open is said on coming back, minutes later, and once', function (t) {
    var errs = K.noErrors(t);
    function momo(why) { return peer(t, 'petvisit', null, function (d) { return !d.error && d.visiting && d.visiting.name === 'Pip' || d.error || false; }, why); }
    function home(why) { return peer(t, 'pethome', null, function (d) { return !d.error && !d.visiting || d.error || false; }, why); }
    neighbours(t);
    back(t).until(function () { return D.bar() === 'Pip the fox' && !!P.said() && !/Momo/.test(P.said()) || D.bar() + ': ' + P.said(); }, 'its room, nobody else there', 9000);
    // the room is what is looked at: nothing is tapped from here to the next "back"
    momo('Momo walks over while the room is looked at');
    t.until(function () { return P.said() === 'Momo is here, and brought 5 leaves!' || P.said(); }, 'the room says who came, without a tap', 6000)
      .until(function () { return P.said() === 'Momo is here until 13:00.' || P.said(); }, 'and, that said, until when', 12000);
    home('Momo is called home');
    t.until(function () { return P.said() === 'Momo has gone home.' || P.said(); }, 'the room says that it went, without a tap', 6000)
      .until(function () { return !/Momo/.test(P.said()) || P.said(); }, 'said for a while, and then no more', 12000);
    // another app is open: it comes, and minutes pass
    peer(t, 'pet', { kind: 'owl', name: 'Momo' }, function (d) { return d.name === 'Momo'; }, 'another day over there (a pet goes out once a day)');
    t.launch('clock');
    momo('Momo walks over again, nobody looking');
    clock(t, { add: 10 * MIN });
    t.step('around the OS it is not news', function (done) {
      KOS.get('/api/pet/glance', function (err, d) { done(err ? err.message : d && d.pet && !/brought/.test(d.pet.line) ? null : 'the glance says \u201c' + (d && d.pet && d.pet.line) + '\u201d'); });
    });
    back(t).until(function () { return P.said() === 'Momo is here, and brought 5 leaves!' || P.said(); }, 'ten minutes later, in its room: who came, and with what', 9000);
    t.launch('clock');
    home('called home, nobody looking');
    clock(t, { add: 20 * MIN });
    back(t).until(function () { return P.said() === 'Momo has gone home.' || P.said(); }, 'twenty minutes later, in its room: that it went', 9000)
      .until(function () { return !/Momo/.test(P.said()) || P.said(); }, 'said for a while, and then no more', 12000);
    back(t).until(function () { return D.bar() === 'Pip the fox' && !!P.said() && !/Momo/.test(P.said()) || D.bar() + ': ' + P.said(); }, 'nor on coming back again', 9000);
    // it came and went and nobody saw either: one line for both, the present too
    peer(t, 'pet', { kind: 'owl', name: 'Momo' }, function (d) { return d.name === 'Momo'; }, 'a third day over there');
    t.launch('clock');
    momo('Momo walks over, nobody looking');
    home('and is called home, nobody looking');
    clock(t, { add: 3 * 60 * MIN });
    back(t).until(function () { return P.said() === 'Momo was here, and brought 5 leaves.' || P.said(); }, 'three hours later, in its room: that it was here, and with what', 9000);
    errs.check();
    return apart(t);
  }, { timeout: 300000 });

  T('A visitor: Momo comes over with leaves; its line, the page and a postcard say so; who has a visitor stays at home; called home over there, it is gone here', function (t) {
    var errs = K.noErrors(t), had = 0;
    neighbours(t);
    t.api('GET', '/api/pet', null, function (d) { had = d.pet.leaves; return true; }, 'its leaves before');
    peer(t, 'petvisit', null, function (d) { return !d.error && d.visiting && d.visiting.name === 'Pip' && d.visiting.at === 'Bedroom Kindle' || d.error || false; }, 'Momo walks over');
    back(t)
      .until(function () { return P.said() === 'Momo is here, and brought 5 leaves!' || P.said(); }, 'its line says who came, and with what', 9000)
      .ok(function () { return D.bar() === 'Pip the fox' && P.care() === 'Feed,Wash,Play,Heal,Sleep' || D.bar() + ': ' + P.care(); }, 'it is at home, and looked after as ever');
    t.api('GET', '/api/pet', null, function (d) { return d.pet.leaves === had + 5 && d.pet.guest && d.pet.guest.name === 'Momo' || d.pet.leaves + ' leaves, ' + JSON.stringify(d.pet.guest); }, 'five leaves more');
    t.kv('notify', 'shared', function (l) { return l && l[0] && l[0].title === 'Momo is visiting Pip' && l[0].body === 'From Kitchen Kindle, for an hour' || JSON.stringify((l || [])[0]); });
    friends(t, 'Friends 1 postcard')
      .ok(function () { return who() === 'Momo is here | From \u201CKitchen Kindle\u201D \u00B7 until 13:00' && face() || who(); }, 'the page: who is here, from where, until when, with its picture')
      .ok(function () { var c = cards(); return c.length === 1 && c[0].text === 'Momo came over from \u201CKitchen Kindle\u201D' && c[0].pic || texts(); }, 'a postcard of the two stays here')
      .ok(function () { return !ST.find('Call Pip home') || 'a button to call it home'; }, 'nobody to call home')
      .ok(whole, 'nothing is cut');
    tapKindle(t, 'Kitchen Kindle').toast('Pip has a visitor, and stays at home for them.');
    t.step('asked of the kernel all the same, it says the same', function (done) {
      KOS.get('/api/peers', function (err, d) {
        if (err || !d.list.length) return done('no known Kindle');
        post('/api/pet/friends', { visit: d.list[0].id }, function (e, out, st) { done(st === 409 && e && e.message === 'Pip has a visitor, and stays at home for them.' ? null : st + ' ' + (e && e.message)); });
      });
    });
    // two minutes on its line says how long
    t.back();
    clock(t, { add: 2 * MIN });
    back(t).until(function () { return P.said() === 'Momo is here until 13:00.' || P.said(); }, 'a little later: its line says until when', 9000);
    places(t).ok(function () { return menu()['A friend\u2019s'] === 'Momo is visiting' || menu()['A friend\u2019s']; }, 'and its places say so');
    t.tap(/^A friend\u2019s/).until(function () { return /^Friends/.test(D.bar()) && /^Momo is here/.test(who()) || D.bar() + ': ' + who(); }, 'the page again', 9000);
    // called home over there
    peer(t, 'pethome', null, function (d) { return !d.error && !d.visiting || d.error || false; }, 'Momo is called home');
    t.step('and is gone here', function (done) {
      var end = Date.now() + 8000;
      (function ask() {
        KOS.get('/api/pet/friends', function (err, d) {
          if (!err && d && !d.guest) return done();
          if (Date.now() > end) return done('the guest is still here: ' + JSON.stringify(d).slice(0, 200));
          setTimeout(ask, 300);
        });
      })();
    });
    t.back();
    back(t).until(function () { return P.said() === 'Momo has gone home.' || P.said(); }, 'its line says that the visitor went', 9000);
    friends(t, 'Friends 1 postcard').ok(function () { return who() === '' && cards().length === 1 || who(); }, 'nobody is here now, and the postcard stays');
    errs.check();
    return apart(t);
  }, { timeout: 240000 });

  T('It stays at home: asleep over there, asleep here; called home from the page and from its room, with a postcard each time; a child sends it too', function (t) {
    var errs = K.noErrors(t);
    neighbours(t);
    // asleep over there: said in a box, and it may try again
    peer(t, 'petclock', { at: '23:30' }, function (d) { return d.asleep === true; }, 'night over there');
    back(t);
    friends(t);
    tapKindle(t, 'Kitchen Kindle')
      .until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .tap('Send')
      .until(function () { return /^Pip stays at home/.test(dialog()) && /Momo is asleep\. Come by in the day\./.test(dialog()) || dialog(); }, 'it stays at home, and why', 9000)
      .tap('OK');
    visiting(t, false, 'nobody went');
    t.api('GET', '/api/pet/friends', null, function (d) { return !d.why || d.why; }, 'and that was no visit: it may go today');
    peer(t, 'petclock', { at: '12:00' }, function (d) { return d.asleep !== true; }, 'day over there again');
    // asleep here
    t.back();
    shape(t, 'it is night, and it sleeps', function (v, n) { well(v, n); v.seen = v.touched = n - 3 * 3600000; }, '23:40');
    back(t);
    friends(t).ok(function () { return why() === 'Pip is asleep.' || why(); }, 'the page says why not just now');
    tapKindle(t, 'Kitchen Kindle').toast('Pip is asleep.');
    visiting(t, false, 'and nobody is asked over there');
    t.back();
    shape(t, 'it is up again', function (v, n) { well(v, n); }, '12:00');
    // over, and called home from the page
    back(t);
    friends(t);
    tapKindle(t, 'Kitchen Kindle').until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .tap('Send').toast('Pip is off to Momo\u2019s.')
      .until(function () { return /^Pip is at Momo\u2019s/.test(who()) || who(); }, 'it is out', 8000)
      .tap('Call Pip home').toast('Pip is home again.')
      .until(function () { return who() === '' && cards().length === 1 && D.bar() === 'Friends 1 postcard' || who() + ', ' + cards().length + ' cards, ' + D.bar(); }, 'called home from the page: at once, and with its postcard', 9000);
    peerUntil(t, function (d) { return !d.guest; }, 'over there the guest has gone');
    t.back().until(function () { return D.bar() === 'Pip the fox' || D.bar(); }, 'its room has it again', 9000);
    // the day after, called home from its room: a question first
    clock(t, { add: DAY });
    shape(t, 'the day after, at noon', function (v, n) { well(v, n); }, '12:00');
    peer(t, 'petclock', { add: DAY }, null, 'a day on over there');
    peer(t, 'petclock', { at: '12:00' }, function (d) { return d.asleep !== true; }, 'and noon');
    back(t);
    friends(t, 'Friends 1 postcard');
    tapKindle(t, 'Kitchen Kindle').until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .tap('Send').toast('Pip is off to Momo\u2019s.')
      .back()
      .until(function () { return D.bar() === 'Pip is out visiting' && P.care() === 'Call home,Friends' || D.bar() + ': ' + P.care(); }, 'its empty room', 9000)
      .tap('Call home')
      .until(function () { return /^Call Pip home\?/.test(dialog()) && /It is at Momo\u2019s until \d\d:\d\d, and comes home at once\./.test(dialog()) || dialog(); }, 'its tile asks first', 5000)
      .tap('Cancel');
    visiting(t, true, 'Cancel leaves it there');
    t.tap('Call home').until(function () { return /^Call Pip home\?/.test(dialog()) || dialog(); }, 'asked again', 5000)
      .tap({ text: 'Call home', 'in': '#overlay' })
      .until(function () { return D.bar() === 'Pip the fox' && P.care() === 'Feed,Wash,Play,Heal,Sleep' || D.bar() + ': ' + P.care(); }, 'home at once', 9000);
    t.api('GET', '/api/pet/cards', null, function (d) { return d.cards.length === 2 || d.cards.length + ' postcards'; }, 'a second postcard');
    // a child sends it too: only to a Kindle the owner paired, and only its name and its look go there
    clock(t, { add: DAY });
    shape(t, 'another day', function (v, n) { well(v, n); }, '12:00');
    peer(t, 'petclock', { add: DAY }, null, 'a day on over there');
    peer(t, 'petclock', { at: '12:00' }, function (d) { return d.asleep !== true && !d.guest; }, 'noon, and nobody there');
    t.home()['do']('a Kids profile with the pet', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet'] } }); });
    t.launch('pet');
    friends(t, 'Friends 2 postcards').ok(function () { return !!kindle('Kitchen Kindle') || 'no Kindle on a child\u2019s page'; }, 'a child\u2019s page has the Kindle too');
    tapKindle(t, 'Kitchen Kindle').until(function () { return /^Send Pip over\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .tap('Send').toast('Pip is off to Momo\u2019s.');
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    t.step('and its owner calls it home', function (done) { post('/api/pet/friends', { home: true }, function (err) { done(err ? err.message : null); }); });
    errs.check();
    return apart(t);
  }, { timeout: 300000 });

  T('A goodbye is no end: in a friend’s garden for 30 days, with its picture and the days left; another can come meanwhile, and one lives here at a time; let stay after one question; called back with everything that was its own, well again, and its diary says so; a child calls back and lets nobody go; the last day, and the day after', function (t) {
    var errs = K.noErrors(t);
    K.save(t, KEYS, SET);
    K.set(t, HOME);
    K.put(t, 'petaway', 'list', []);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    shape(t, 'it has things of its own, is hungry and has a cold', function (v, n) { well(v, n); v.leaves = 40; v.own = ['cap']; v.on = { hat: 'cap' }; v.food = 20; v.sick = 'cold'; v.sickAt = n; v.well = n + 2 * DAY; v.found = true; });
    t.api('POST', '/api/pet/knows', { tell: 'My sister is called Ana.' }, function (d, st) { return st === 200 || st + ' ' + JSON.stringify(d); }, 'and it was told something');
    back(t);
    goodbye(t, 'Pip');
    garden(t, 1, 'the ten to choose from again, and one in a friend’s garden')
      .see('In a friend’s garden').see('Somebody new')
      .ok(function () { var c = away()[0]; return awayText(c) === 'Pip | The fox · 30 days to call it back' && !!c.querySelector('.pt-whoface svg') || awayText(c); }, 'who it is and how long still, with its picture')
      .ok(function () { return awayBtns(away()[0]) === 'Let it stay,Call back' || awayBtns(away()[0]); }, 'and the two things to do about it')
      .ok(function () { var c = away()[0], g = document.querySelector('#view .pt-grid'); return boxOf(c).bottom < boxOf(g).top || 'the card is not above the ten'; }, 'above the ten')
      .kv('pet', 'state', function (v) { return v === null || v === undefined || JSON.stringify(v).slice(0, 120); });
    // another can come meanwhile, and one lives here at a time
    t.tap('Owl').tap('Choose the owl').type('Its name', 'Ada').tap('Bring its egg').noOverlay();
    P.there(t, 'egg')
      .ok(function () { return away().length === 0 || 'the garden under an egg'; }, 'the egg’s page has no garden on it')
      .api('POST', '/api/pet/do', { what: 'callback' }, function (d, st) { return st === 409 && d.error === 'Ada lives here now, and there is room for one.' || st + ' ' + JSON.stringify(d); }, 'nobody is called back while one lives here');
    // the egg goes there too: two of them, the one who left last first
    goodbye(t, 'Ada');
    garden(t, 2, 'two in the garden')
      .ok(function () { return awayAll() === 'Ada | An egg, the owl · 30 days to call it back / Pip | The fox · 30 days to call it back' || awayAll(); }, 'the egg first, as an egg');
    // let the egg stay: asked once, and it can be left
    awayTap(t, 0, 'Let it stay')
      .until(function () { return /^Let Ada stay there\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .ok(function () { return /Ada stays in its friend’s garden for good\. What this Kindle kept of it \(its diary, its things, what it knows about you\) is deleted now, and can’t be brought back\./.test(dialog()) || dialog(); }, 'and it says what that means')
      .tap('Cancel').noOverlay();
    garden(t, 2, 'left at the question: both still there');
    awayTap(t, 0, 'Let it stay')
      .until(function () { return /^Let Ada stay there\?/.test(dialog()) || dialog(); }, 'asked again', 5000)
      .tap({ text: 'Let it stay', 'in': '#overlay .dialog' }).toast('Ada stays where it is.');
    garden(t, 1, 'only Pip is left to call')
      .api('GET', '/api/pet/away', null, function (d) { return d.list.length === 1 && d.list[0].name === 'Pip' && d.here === '' && d.days === 30 || JSON.stringify(d).slice(0, 200); }, 'and the kernel says the same');
    // ten days on it has twenty left; a child calls it back, and lets nobody go
    clock(t, { add: 10 * DAY });
    t.home()['do']('a Kids profile with the pet', function () { KOS.settings.apply({ kids: { on: true, apps: ['pet'] } }); });
    t.launch('pet');
    garden(t, 1, 'a child’s page has the garden too')
      .ok(function () { return awayText(away()[0]) === 'Pip | The fox · 20 days to call it back' || awayText(away()[0]); }, 'ten days on: twenty left')
      .ok(function () { return awayBtns(away()[0]) === 'Call back' || awayBtns(away()[0]); }, 'a child calls it back, and lets nobody go for good');
    awayTap(t, 0, 'Call back').toast('Pip is home again.')
      .until(function () { return D.bar() === 'Pip the fox' && P.said() === 'I am back! The garden was nice, but this is home.' || D.bar() + ': ' + P.said(); }, 'its room, and what it says', 9000);
    t.home()['do']('back with its owner', function () { KOS.settings.apply({ kids: { on: false } }); });
    t.kv('pet', 'state', function (v) {
      return v && v.leaves >= 40 && (v.own || []).join() === 'cap' && (v.on || {}).hat === 'cap' && !v.sick && v.food >= 79 ||
        'leaves ' + (v && v.leaves) + ', owns ' + JSON.stringify(v && v.own) + ', wears ' + JSON.stringify(v && v.on) + ', sick ' + (v && v.sick) + ', food ' + (v && v.food);
    })
      .api('GET', '/api/pet/knows', null, function (d) { return JSON.stringify(d.told).indexOf('My sister is called Ana.') >= 0 || JSON.stringify(d).slice(0, 300); }, 'what it was told came back with it')
      .api('GET', '/api/pet/away', null, function (d) { return d.list.length === 0 && d.here === 'Pip' || JSON.stringify(d).slice(0, 200); }, 'nobody is in the garden now');
    t.launch('pet').until(function () { return D.bar() === 'Pip the fox' || D.bar(); }, 'its room again', 9000);
    t.tap('Its book').until(function () { return 'Diary' in menu() || menu()._; }, 'its book', 6000)
      .tap(/^Diary/)
      .until(function () { var c = ST.layer().querySelector('.pt-day[data-day] .pt-daytext'), s = c ? ST.norm(c.textContent) : ''; return /10 days in a friend’s garden/.test(s) || '“' + s + '”'; }, 'the day’s page says how long it was away', 9000)
      .back();
    // the last day, and the day after
    goodbye(t, 'Pip');
    garden(t, 1, 'in the garden once more');
    clock(t, { add: 29 * DAY + 20 * 3600000 });
    back(t);
    garden(t, 1, 'a few hours before the end it is still there')
      .ok(function () { return awayText(away()[0]) === 'Pip | The fox · today is the last day to call it back' || awayText(away()[0]); }, 'and its card says that this is the last day');
    clock(t, { add: 5 * 3600000 });
    back(t);
    garden(t, 0, 'after the thirty days: the ten, and nobody above them')
      .notSee('In a friend’s garden').notSee('Somebody new')
      .api('GET', '/api/pet', null, function (d) { return d.pet === null && !d.away || JSON.stringify(d).slice(0, 200); }, 'nothing of it is kept any more')
      .kv('petaway', 'list', function (v) { return !v || !v.length || JSON.stringify(v).slice(0, 200); });
    errs.check();
    t.home();
    tidy(t);
    return K.restore(t);
  }, { timeout: 300000 });

  // ---- Settings › Recently deleted (ui/js/apps/settings.js, KOS.pet.garden in ui/js/petaround.js)
  var PIN = '1357';
  ST.alike('settings', /^(Pip|Companion is locked)$/, 'a companion that said goodbye');
  function binRow(title) {
    var rows = ST.layer().querySelectorAll('.row'), i, tt;
    for (i = 0; i < rows.length; i++) { tt = rows[i].querySelector('.r-title'); if (tt && ST.norm(tt.textContent) === title) return rows[i]; }
    return null;
  }
  function binSub(title) { var r = binRow(title), s = r && r.querySelector('.r-sub'); return s ? ST.norm(s.textContent) : ''; }
  function binEnd(title) { var r = binRow(title), s = r && r.querySelector('.r-end'); return s ? ST.norm(s.textContent) : ''; }
  function binHeads() { var out = []; U.each(ST.layer().querySelectorAll('.section-title'), function (e) { out.push(ST.norm(e.textContent)); }); return out.join(','); }
  function binPage(t, bar, sub, why) {
    return t.until(function () { return D.bar() === bar && binSub('Pip') === sub || '\u201c' + D.bar() + '\u201d: \u201c' + binSub('Pip') + '\u201d'; }, why, 9000);
  }
  function binMore(t) { return ST.sa.tapEl(t, '\u22ef on Pip', function () { var r = binRow('Pip'); return r && r.querySelector('.btn-ic'); }); }
  function lockOff(t) {
    return t.step('App lock is off', function (done) {
      post('/api/applock/off', { pin: PIN }, function (err) {
        function end(e) { KOS.appLock.refresh(function () { KOS.settings.apply({ appLock: { apps: [] } }); done(e ? e.message : null); }); }
        if (!err) return end();
        KOS.api('DELETE', '/api/secrets/appLockPin', null, function () { post('/api/applock/off', {}, end); });
      });
    });
  }
  function lockPet(t) {
    return t.step('the Companion behind the App lock', function (done) {
      post('/api/applock/pin', { pin: PIN }, function (err) {
        if (err) return done('pin: ' + err.message);
        post('/api/applock/apps', { pin: PIN, apps: ['pet'] }, function (e2, out) {
          if (e2) return done('apps: ' + e2.message);
          KOS.settings.apply({ appLock: { apps: out.apps } });
          KOS.appLock.refresh(function () { done(); });
        });
      });
    });
  }
  function digits(t, s) {
    return t.step('the PIN on the keypad', function (done) {
      for (var i = 0; i < s.length; i++) {
        var tds = K.all('.pin-keys td'), hit = null;
        for (var j = 0; j < tds.length; j++) if (ST.norm(tds[j].textContent) === s.charAt(i)) hit = tds[j];
        if (!hit) return done('no key ' + s.charAt(i) + ' on the keypad');
        hit.click();
      }
      setTimeout(function () { done(); }, 100);
    });
  }

  T('It waits in Settings \u203a Recently deleted too: Settings\u2019 line names it; under its own heading, since when and how long still; Empty takes the note and leaves the pet, and says so; let stay is asked there as well; not called back while another lives here; behind the App lock nobody is named before the PIN; called back from there, and the line says Empty', function (t) {
    var errs = K.noErrors(t);
    K.save(t, KEYS.concat(['bin/items']), SET.concat(['appLock']));
    K.set(t, HOME);
    lockOff(t);
    K.put(t, 'petaway', 'list', []);
    K.put(t, 'bin', 'items', []);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    back(t);
    goodbye(t, 'Pip');
    garden(t, 1, 'it is in a friend\u2019s garden');
    // Settings' own line, and the page
    t.home().launch('settings')
      .until(function () { return binEnd('Recently deleted') === 'Pip' || '\u201c' + binEnd('Recently deleted') + '\u201d'; }, 'Settings\u2019 line names who waits there', 9000)
      .tap('Recently deleted');
    binPage(t, 'Recently deleted', 'Said goodbye today \u00B7 30 days left', 'the page: since when, and how long still')
      .ok(function () { return binHeads() === 'Companion' || binHeads(); }, 'under its own heading')
      .see('Each one stays for 30 days, then goes for good.').notSee('Nothing deleted')
      .ok(function () { return !ST.find('Empty') || 'Empty is offered for a pet alone'; }, 'nothing to empty: a pet is no item')
      .ok(function () { var r = binRow('Pip'); return !!(r && r.querySelector('.r-icon svg, .ic, svg')) || 'no picture on its row'; }, 'its row has the Companion\u2019s sign');
    // a note is deleted too: Empty takes the note, leaves the pet, and says so
    t.step('a note was deleted', function (done) { KOS.bin.put('notes', { id: 'pf-n1', title: 'ST Shopping', body: 'Milk', tags: [], created: 1, updated: 2 }, 'ST Shopping', null, function (e) { done(e ? e.message : null); }); });
    t.home().launch('settings', { section: 'bin' });
    binPage(t, 'Recently deleted 1 item', 'Said goodbye today \u00B7 30 days left', 'one item, and the pet under it')
      .ok(function () { return binHeads() === 'Notes,Companion' || binHeads(); }, 'the note under Notes, then the Companion')
      .tap('Empty')
      .until(function () { return /^Empty Recently deleted\?/.test(dialog()) || dialog(); }, 'asked first', 5000)
      .ok(function () { return /This item goes for good\. This can\u2019t be undone\. Pip stays in its friend\u2019s garden\./.test(dialog()) || dialog(); }, 'and it says that Pip stays')
      .tap({ text: 'Empty', 'in': '#overlay .dialog' }).noOverlay();
    binPage(t, 'Recently deleted', 'Said goodbye today \u00B7 30 days left', 'the note is gone, the pet is there')
      .ok(function () { return !binRow('ST Shopping') && binHeads() === 'Companion' || binHeads(); }, 'only the Companion\u2019s heading is left')
      .api('GET', '/api/pet/away', null, function (d) { return d.list.length === 1 && d.list[0].name === 'Pip' || JSON.stringify(d).slice(0, 200); }, 'and the kernel still keeps it');
    // ten days on; let stay is asked, and can be left
    clock(t, { add: 10 * DAY });
    t.home().launch('settings', { section: 'bin' });
    binPage(t, 'Recently deleted', 'Said goodbye 10 days ago \u00B7 20 days left', 'ten days on: twenty left');
    ST.sa.tapEl(t, 'its row', function () { return binRow('Pip'); })
      .until(function () { return title() === 'Pip' && ST.sa.menuItems().join() === 'Call back,Let it stay' || title() + ': ' + ST.sa.menuItems().join(); }, 'its row opens the two things to do', 5000)
      .tap('Let it stay')
      .until(function () { return /^Let Pip stay there\?/.test(dialog()) || dialog(); }, 'asked first, in the words of its own page', 5000)
      .tap('Cancel').noOverlay();
    binPage(t, 'Recently deleted', 'Said goodbye 10 days ago \u00B7 20 days left', 'left at the question: still there');
    // while another lives here it is not called back, and the page says why
    t.api('POST', '/api/pet/do', { what: 'choose', kind: 'owl', name: 'Ada' }, function (d, st) { return st === 200 || st + ' ' + JSON.stringify(d).slice(0, 200); }, 'another egg has come meanwhile');
    binMore(t).tap('Call back')
      .until(function () { return /^Pip is not back/.test(dialog()) && /Ada lives here now, and there is room for one\./.test(dialog()) || dialog(); }, 'not while Ada lives here: it says so', 6000)
      .tap('OK').noOverlay()
      .ok(function () { return !!binRow('Pip') || 'its row has gone'; }, 'and it waits on')
      .api('POST', '/api/pet/do', { what: 'goodbye', sure: true }, function (d, st) { return st === 200 || st + ' ' + JSON.stringify(d).slice(0, 200); }, 'the egg leaves for good (the tests\u2019 own goodbye)');
    // behind the App lock nobody is named before the PIN
    lockPet(t);
    t.home().launch('settings')
      .until(function () { return binEnd('Recently deleted') === '1 companion' || '\u201c' + binEnd('Recently deleted') + '\u201d'; }, 'locked: Settings\u2019 line counts, and names nobody', 9000)
      .tap('Recently deleted')
      .until(function () { return !!binRow('Companion is locked') && !binRow('Pip') || 'rows: ' + K.titles(ST.layer()).join(); }, 'and the page says that the Companion is locked', 9000)
      .ok(function () { return binSub('Companion is locked') === '1 companion \u00B7 tap to enter the PIN' || binSub('Companion is locked'); }, 'how many, and what to do')
      .ok(function () { return ST.layer().textContent.indexOf('Pip') < 0 || 'its name is on the page'; }, 'its name is nowhere on the page')
      .tap('Companion is locked')
      .until(function () { return !!K.one('#overlay .pin-pad'); }, 'it asks for the PIN', 5000);
    digits(t, PIN);
    t.tap({ text: 'Unlock', 'in': '#overlay .pin-pad' })
      .until(function () { return !!binRow('Pip') || 'rows: ' + K.titles(ST.layer()).join(); }, 'the PIN shows who it is', 6000);
    lockOff(t);
    // called back from there
    binMore(t).tap('Call back').toast('Pip is home again.')
      .see('Nothing deleted')
      .api('GET', '/api/pet', null, function (d) { return d.pet && d.pet.name === 'Pip' && !d.away || JSON.stringify(d).slice(0, 200); }, 'it lives here again')
      .api('GET', '/api/pet/away', null, function (d) { return d.list.length === 0 && d.here === 'Pip' || JSON.stringify(d).slice(0, 200); }, 'and nobody is in the garden');
    t.back()
      .until(function () { return binEnd('Recently deleted') === 'Empty' || '\u201c' + binEnd('Recently deleted') + '\u201d'; }, 'Settings\u2019 line says Empty again', 9000);
    t.launch('pet').until(function () { return D.bar() === 'Pip the fox' && P.said() === 'I am back! The garden was nice, but this is home.' || D.bar() + ': ' + P.said(); }, 'its room, and what it says', 9000);
    errs.check();
    t.home();
    tidy(t);
    lockOff(t);
    return K.restore(t);
  }, { timeout: 300000 });

  T('Forty postcards, with the longest names: every one with its picture, down to the last by finger and page by page, at the usual and the biggest text; nothing cut', function (t) {
    var errs = K.noErrors(t);
    function many(t) {
      return t.step('forty postcards', function (done) {
        var l = [], i;
        for (i = 40; i >= 1; i--) {
          l.push({ id: i, day: U.ymd(new Date(2027, 0, i > 28 ? 28 : i)), 'with': i === 40 ? 'Bartholomew Wilhelm' : 'Momo', at: i === 40 ? 'Grandmother\u2019s old Kindle in the kitchen by the window' : 'Kitchen Kindle', here: i % 3 === 0,
            mine: { kind: 'fox', age: i % 2 ? 'young' : 'wise', hat: i % 5 ? '' : 'cap' }, look: { kind: ['owl', 'rabbit', 'hedgehog', 'blot', 'tortoise'][i % 5], age: ['baby', 'child', 'young', 'grown', 'wise'][i % 5] } });
        }
        KOS.api('PUT', '/api/kv/pet/cards', JSON.stringify(l), function (e) { done(e ? 'writing them: ' + e.message : null); }, { raw: true });
      });
    }
    K.save(t, KEYS, SET);
    K.set(t, HOME);
    K.put(t, 'peers', 'list', []);
    given(t, { kind: 'fox', name: 'Pip', out: true, days: 3 });
    many(t);
    function last() { var c = cards(); return c.length ? c[c.length - 1].el : null; }
    function look(set, what) {
      K.set(t, set);
      back(t);
      friends(t, 'Friends 40 postcards')
        .until(function () { var c = cards(), n = 0; U.each(c, function (x) { if (x.pic) n++; }); return c.length === 40 && n === 40 || c.length + ' cards, ' + n + ' with a picture'; }, what + ': forty, each with its picture', 12000)
        .ok(function () { var c = cards()[0]; return /^With Bartholomew Wilhelm, at \u201CGrandmother\u2019s old Kindle in the kitchen by the window\u201D$/.test(c.text) || c.text; }, 'the newest first, with the longest names in full')
        // (a picture's box by ST.icBox: the Kindle's browser answers with what is drawn in it, the two animals without the card around them)
        .ok(function () { var p = cards()[0].el.querySelector('.pt-post'), s = ST.icBox(p.querySelector('svg')); return Math.abs(s.width - (boxOf(p).width - 4)) <= ST.near(1) && Math.abs(s.height - (boxOf(p).height - 4)) <= ST.near(1) || 'a picture of ' + s.width + ' x ' + s.height + ' in a frame of ' + boxOf(p).width + ' x ' + boxOf(p).height; }, 'a picture fills its frame, dot for dot')
        .ok(whole, 'nothing is cut');
      toEnd(t, set.scrollMode, last).ok(whole, 'nor at the end').back();
    }
    look({ scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' }, 'by finger');
    look({ scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans' }, 'page by page');
    look({ scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' }, 'page by page at the biggest text in Mono');
    look({ scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'serif' }, 'by finger at the biggest text in a serif');
    errs.check();
    t.home();
    tidy(t);
    return K.restore(t);
  }, { timeout: 240000 });
})();

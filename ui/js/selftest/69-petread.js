/* Companion reading (ui/js/apps/reader.js, pet.js, ui/js/petaround.js;
 * kernel/petread.go, bookwho.go, bookquiz.go): the pet as a reading
 * companion. What is read in KindleOS's own reader is counted for it (a page
 * read from top to foot, and its minutes), ten pages at a time and when the
 * book is closed; the last page finishes the book, and it writes a note.
 * Behind its button in a book's menu: who is who up to the page reached and
 * no further, questions about the chapter from the book's own sentences, and
 * its page "Reading together" (the book in hand, days in a row with one rest
 * day forgiven, pages, time, a level, the words looked up, the books
 * finished, its idea for the next). A word looked up in a book is kept, asked
 * later with three meanings to choose from, and goes to Flashcards when
 * wanted. Under the page it sits only when Settings say so, with a word at a
 * chapter's end.
 *
 * The book is the kernel's (selftest_story.go, "Self-test People"): three
 * chapters; Elizabeth Bennet, Jane and Mr Darcy in the first, Mr and Mrs
 * Bennet from the second, Wickham in the third, and Charlotte only on its
 * last page, after a fortnight of rain that is longer than a screen.
 * The pet's clock is the kernel's test clock, put back by every test.
 * Not checked here: the portrait's pixels under the page (the scenes and the
 * Kindle's own pictures), and how long "Who is who" takes in a book of a
 * thousand pages (measured on the Kindle through the lab).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.pet) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, MF = ST.mf, W = ST.words;
  var T = function (name, fn, o) { ST.test('Companion reading', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy, there = P.there, sheet = P.sheet, menu = P.menu;
  var STORY = 'documents/.selftest/Story.epub', TITLE = 'Self-test People', GUIDE = 'documents/Selftest Read.pdf';
  var WHO = '/api/pet/who?path=' + encodeURIComponent(STORY);
  var SET = ['pet', 'scrollMode', 'textScale', 'bigTargets', 'font'];
  var ON = { quiet: false, today: true, focus: true, habits: true, journal: false, weather: true, find: true, reader: true, foot: false };
  var DAY = 86400000;

  // ------------------------------------------------------------ helpers

  function R() { return KOS.reader.page && KOS.reader.page.reader; }
  function at() { return R() ? R().at() : {}; }
  function el() { return KOS.reader.page.el; }
  function q(s) { return el().querySelector(s); }
  function foot() { return ST.norm(q('.rd-ch').textContent); }
  function seat() { return q('.rd-pet'); }
  function shown(e) { return !!e && e.offsetHeight > 0; }
  function text(e) { return e ? ST.norm(e.textContent.replace(/\u00a0/g, ' ')) : ''; }
  function fresh(t) { return t.step('what the OS knows of it, asked anew', function (done) { KOS.pet.ask(function () { done(); }); }); }
  function clean(t, how) {
    MF.scrolling(t, how || 'pages');
    t['do']('Home', function () { KOS.shell.home(); });
    MF.kvDel(t, 'library', 'places');
    MF.kvDel(t, 'library', 'look');
    return t.step('no hint', function (done) { KOS.kv('library').put('readerHint', true, function () { done(); }); });
  }
  function start(t, o, how) {
    K.save(t, ['cards/decks', 'cards/wordDeck'], SET);
    K.set(t, { pet: ON, textScale: 1, bigTargets: false, font: 'sans' });
    clean(t, how);
    given(t, o);
    return fresh(t);
  }
  var lock = null;
  function locked(t, on) {
    t['do'](on ? 'the Companion behind the PIN' : 'the Companion as it was', function () {
      if (on) { lock = lock || { pin: KOS.appLock.hasPin, apps: KOS.settings.get('appLock.apps', []) || [] }; KOS.appLock.hasPin = true; KOS.settings.apply({ appLock: { apps: ['pet'] } }); }
      else if (lock) { KOS.appLock.hasPin = lock.pin; KOS.settings.apply({ appLock: { apps: lock.apps } }); lock = null; }
    });
    return fresh(t);
  }
  function end(t) {
    t['do']('Home', function () { KOS.ui.closeSheets(); KOS.shell.home(); });
    locked(t, false);
    K.unfake(t);
    MF.kvDel(t, 'library', 'places');
    K.restore(t);
    tidy(t);
    return fresh(t);
  }
  // (a moment to look at the page: a tap in the instant a book opens is not what a reader does)
  function story(t) {
    return t.launch('library', { open: { path: STORY, title: TITLE } })
      .until(function () { return at().parts === 3 && at().pages > 0 && !!R().book() && R().book().title === TITLE || JSON.stringify(at()); }, 'the story opens', 15000)
      .wait(600);
  }
  function has(x) { var all = ST.textIn(); return x instanceof RegExp ? x.test(all) : all.indexOf(x) >= 0; }
  // (after Back from one of its pages the menu is still open: a second tap there goes to what stands in
  // the bar, on the Kindle the Companion's pill, and its talk opened instead; 31 Dec 2026)
  function openMenu(t) {
    t['do']('the menu', function () {
      if (U.hasClass(el(), 'menu')) return;
      var r = el().getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.05, on = document.elementFromPoint(x, y) || el().querySelector('.rd-view');
      if (!el().contains(on)) throw new Error('something is over the page');
      var e = document.createEvent('MouseEvents');
      e.initMouseEvent('click', true, true, window, 1, x, y, x, y, false, false, false, false, 0, null);
      on.dispatchEvent(e);
    });
    return t.until(function () { return U.hasClass(el(), 'menu'); }, 'the menu is open', 6000);
  }
  function chapter(t, n, last) {
    return t['do']('to chapter ' + (n + 1) + (last ? ', its last page' : ''), function () { R().go(n, function (f) { return last ? f.pages.length - 1 : 0; }); })
      .until(function () { var a = at(); return a.part === n && a.pages > 0 && a.page === (last ? a.pages - 1 : 0) || JSON.stringify(a); }, 'there', 8000);
  }
  function button() { return el().querySelector('.bar button[aria-label$=" reads along"]'); }
  function itsMenu(t) {
    return openMenu(t).tap('Pip reads along')
      .until(function () { return menu()._ === 'Who is who,Ask me about this chapter,Reading together,Talk with Pip' || menu()._; }, 'its four lines', 6000);
  }
  function body() { var p = document.querySelectorAll('#view .page'); p = p[p.length - 1]; return p && p.querySelector('.body'); }
  // the rows of the page on top, under their headings
  function lists() {
    var out = {}, cur = '', b = body();
    U.each(b ? b.querySelectorAll('.section-title, .pt-ch, .list') : [], function (c) {
      if (/section-title|pt-ch/.test(c.className)) { cur = ST.norm(c.textContent); out[cur] = []; }
      else if (cur) U.each(c.querySelectorAll('.row .r-title'), function (x) { out[cur].push(ST.norm(x.textContent)); });
    });
    return out;
  }
  function who(t, people, others, what) {
    return t.until(function () {
      var l = lists(), a = (l.People || []).join(','), b = (l['Places and other names'] || []).join(',');
      return a === people && b === others || 'people: ' + a + '; others: ' + b + ' (' + ST.textIn().slice(0, 80) + ')';
    }, what, 12000);
  }
  function rowEnd(title) { var r = K.row(title), e = r && r.querySelector('.r-end'); return e ? ST.norm(e.textContent) : ''; }
  function rowSub(title) { return K.sub(K.row(title)); }
  // the kernel's page about reading together, until it is as fn wants it
  function reads(t, fn, what) {
    return t.step(what, function (done) {
      var until = Date.now() + 8000, last = '';
      (function poll() {
        KOS.get('/api/pet/read', function (err, d) {
          var r;
          try { r = err ? err.message : fn(d); } catch (e) { r = 'error: ' + e.message; }
          if (r === true) return done();
          last = r || JSON.stringify(d).slice(0, 900);
          if (Date.now() > until) return done(what + ': ' + last);
          setTimeout(poll, 200);
        });
      })();
    });
  }
  function post(t, path, bodyOf, fn, what) { return t.api('POST', path, bodyOf, fn || function (d, st) { return st === 200 || st; }, what); }
  // a round of questions: the answers on screen, and one of them tapped
  function answers() { return K.all('.pq-list .row'); }
  // (an answer's text has the room up to its mark: it stood in a value's column of 8.4 rem, and a sentence broke two thirds across the box)
  function roomy() {
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), bad = '';
    U.each(answers(), function (r) {
      var m = r.querySelector('.r-main').getBoundingClientRect(), b = r.getBoundingClientRect();
      if (b.right - m.right > 3.2 * rem) bad = 'an answer\u2019s text ends ' + Math.round(b.right - m.right) + ' before the box\u2019s edge (' + (b.right - m.right) / rem + ' rem)';
    });
    return bad || true;
  }
  // (a sentence that begins with somebody speaking stood between two pairs of marks)
  function doubled() {
    var all = K.all('#view .page:last-child .r-title, #overlay .r-title, #view .page:last-child .pq-text'), bad = '';
    U.each(all, function (e) { if (/[\u201C\u201D]{2}|\u201C[^\u201D]*\u201C/.test(e.textContent)) bad = e.textContent.slice(0, 60); });
    return bad ? 'marks inside marks: ' + bad : true;
  }
  function asked() { return K.text('.pq-ask') || ''; }
  function saidOf() { return text(K.one('.pq-said')); }
  function answer(t, i, what) { return K.pick(t, what, function () { return answers()[i]; }); }
  function mark(i) { var r = answers()[i]; return r ? (r.getAttribute('data-is') || '') + (r.querySelector('.pq-mark svg') ? '+' : '') : '?'; }
  function words(t, list) {
    U.each(list, function (w) { post(t, '/api/pet/words', { add: { w: w[0], g: w[1], from: TITLE } }, function (d, st) { return st === 200 || st; }, 'it keeps \u201c' + w[0] + '\u201d'); });
    return t;
  }
  var WORDS = [['lantern', 'a lamp with a case that keeps the wind from its flame'], ['harbour', 'a place by the coast where boats lie safe'], ['quay', 'a wall by the water where boats are tied up']];
  function toReading(t) {
    return t.launch('pet').tap('Its book').tap(/^Reading together/)
      .until(function () { return /^Reading together/.test(D.bar()) && !!K.row('Days in a row') || D.bar(); }, 'its page about reading together', 8000);
  }

  // ------------------------------------------------------------ nobody

  T('Nobody, or an egg: nothing is counted and nothing kept, a book has no button for it, and each door says so', function (t) {
    var errs = K.noErrors(t);
    function nobody(what) { return function (d, st, err) { return st === 409 && !!(err && err.message) || what + ': ' + st; }; }
    start(t, null);
    t.api('GET', '/api/pet/read', null, nobody('its reading'), 'its reading: there is nobody')
      .api('POST', '/api/pet/read', { path: STORY, title: TITLE, pages: 3, minutes: 4, percent: 10 }, nobody('pages'), 'pages for nobody')
      .api('GET', '/api/pet/words', null, nobody('its words'), 'its words: nobody')
      .api('POST', '/api/pet/words', { add: { w: 'house', g: 'a building where people live' } }, nobody('a word'), 'a word for nobody')
      .api('POST', '/api/pet/who', { right: 1, of: 2 }, nobody('a round'), 'a round of questions for nobody')
      .api('GET', WHO + '&part=0&u=-1', null, function (d, st) { return st === 200 && (d.done === true || d.next > 0) || st; }, 'who is who is the book\u2019s own: it answers without a pet');
    story(t);
    openMenu(t)
      .ok(function () { return !button() && !has('reads along') || 'a button for a pet that is not there'; }, 'no button for it')
      .ok(function () { return !shown(seat()) || 'a seat under the page'; }, 'nothing under the page')
      ['do']('twelve pages read', function () { R().readWith(12, 15 * 60000); })
      .until(function () { return R().along().pages === 0 || JSON.stringify(R().along()); }, 'they are not kept for later')
      .api('GET', '/api/pet/read', null, nobody('its reading'), 'and nobody has read them');
    // an egg
    t.home();
    given(t, { kind: 'fox', name: 'Pip', warm: 2 });
    fresh(t);
    t.api('GET', '/api/pet/read', null, nobody('an egg'), 'an egg reads nothing yet')
      .api('POST', '/api/pet/words', { add: { w: 'house', g: 'a building where people live' } }, nobody('a word'), 'and keeps no words');
    story(t);
    openMenu(t)
      .ok(function () { return !button() || 'a button for an egg'; }, 'no button for an egg');
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ counting

  T('Reading is counted: a page turned after a minute is a page read, ten make a report, the book in hand is known, its last page finishes it with a note, and closing the book tells the rest', function (t) {
    var errs = K.noErrors(t), first = 0;
    start(t, { kind: 'fox', name: 'Pip', out: true });
    story(t);
    chapter(t, 2)
      .ok(function () { return at().pages >= 2 || at().pages + ' pages in the third chapter'; }, 'the third chapter is longer than a page')
      ['do']('a minute on this page', function () { R().ago(60000); })
      ['do']('turn the page', function () { R().turn(1); })
      .until(function () { var a = R().along(); first = a.pages; return a.pages > 0.5 && a.pages < 1.5 && a.ms >= 60000 && a.ms < 70000 || JSON.stringify(a); }, 'one page read with it, and its minute')
      ['do']('turn back at once', function () { R().turn(-1); })
      .wait(300)
      .ok(function () { var a = R().along(); return Math.abs(a.pages - first) < 0.01 || 'a page turned back counted: ' + JSON.stringify(a); }, 'leafing back is no reading')
      ['do']('leaf on at once', function () { R().turn(1); })
      .wait(300)
      .ok(function () { var a = R().along(); return Math.abs(a.pages - first) < 0.01 || 'a page leafed over counted: ' + JSON.stringify(a); }, 'nor is a page turned after a second')
      ['do']('nine more, in fourteen minutes', function () { R().readWith(9.6 - first + 1, 14 * 60000); })
      .until(function () { return R().along().pages === 0 || JSON.stringify(R().along()); }, 'ten pages: told, and the count starts anew');
    reads(t, function (d) {
      if (d.pages !== 11 || d.minutes !== 15) return d.pages + ' pages, ' + d.minutes + ' min';
      if (!d.now || d.now.title !== TITLE || d.now.path !== STORY || !(d.now.percent > 20 && d.now.percent < 100) || !(d.now.left >= 0)) return 'in hand: ' + JSON.stringify(d.now);
      if (d.streak.days !== 1 || d.streak.today !== true || d.streak.forgiven) return 'streak: ' + JSON.stringify(d.streak);
      return d.level.name === 'New to books' && d.level.next === 'Page-turner' && d.level.to === 9 && d.finished.length === 0 || JSON.stringify(d.level) + ' ' + d.finished.length;
    }, 'eleven pages, a quarter of an hour, the book in hand, the first day of a streak');
    t.api('GET', '/api/pet', null, function (d) { return d.pet.readPages === 11 || d.pet.readPages; }, 'its face knows the pages');
    // the last page of the book
    chapter(t, 2, true)
      .until(function () { return R().along().end === true || JSON.stringify(R().along()); }, 'the last page: it hears of it at once');
    reads(t, function (d) {
      var b = d.finished[0];
      return d.finished.length === 1 && b.title === TITLE && /finished \u201cSelf-test People\u201d by KindleOS\./.test(b.note) && !d.now || JSON.stringify(d.finished) + JSON.stringify(d.now || null);
    }, 'finished, with its note; no book in hand any more');
    // told once: the last page again is no second book
    t['do']('a page back and forth', function () { R().turn(-1); }).wait(300)['do']('again the last', function () { R().turn(1); }).wait(500);
    reads(t, function (d) { return d.finished.length === 1; }, 'still one finished book');
    // closing tells what was not told yet
    t['do']('three more pages, four minutes', function () { R().readWith(3, 4 * 60000); })
      .ok(function () { return R().along().pages === 3 || JSON.stringify(R().along()); }, 'under ten: kept for now')
      .back();
    reads(t, function (d) { return d.pages === 14 && d.minutes === 19; }, 'closing the book told the rest');
    // twenty pages: a level, said once in its room
    post(t, '/api/pet/read', { path: STORY, title: TITLE, pages: 6, minutes: 3, percent: 100 }, function (d, st) { return st === 200 && d.levelUp === true && d.level === 'Page-turner' && d.pages === 20 || JSON.stringify(d); }, 'six more: twenty pages together');
    t.home().launch('pet');
    there(t, 'baby')
      .until(function () { return P.said() === 'Pip is a Page-turner now: 20 pages together.' || P.said(); }, 'it says so in its room', 8000)
      .home();
    clock(t, { add: 20 * 60000 });
    t.launch('pet');
    there(t, 'baby')
      .ok(function () { return P.said() !== 'Pip is a Page-turner now: 20 pages together.' || 'said again'; }, 'and only once')
      .tap('Its book')
      .until(function () { return menu()['Reading together'] === '20 pages' || JSON.stringify(menu()); }, 'its book counts them', 6000)
      ['do']('shut the menu', function () { KOS.ui.closeSheets(); });
    errs.check();
    end(t);
  });

  T('What is no reading: a nonsense report is refused, a huge one is cut, a book of pages counts a page a turn, and Quiet or a locked Companion still counts', function (t) {
    var errs = K.noErrors(t);
    start(t, { kind: 'cat', name: 'Pip', out: true });
    post(t, '/api/pet/read', { path: STORY, title: TITLE, pages: -3, minutes: 2, percent: 10 }, function (d, st) { return st === 400 || st; }, 'pages below nothing: no')
      .api('POST', '/api/pet/read', { path: STORY, title: TITLE, pages: 2, minutes: 2, percent: 250 }, function (d, st) { return st === 400 || st; }, 'two and a half books: no')
      .api('POST', '/api/pet/read', { path: STORY, title: TITLE, pages: 5000, minutes: 9000, percent: 50 }, function (d, st) { return st === 200 && d.pages === 60 && d.minutes === 180 || JSON.stringify(d); }, 'five thousand pages at once are sixty, and three hours');
    // a PDF: a page is a part
    MF.write(t, GUIDE, ST.pagesPdf());
    t.launch('library', { open: { path: GUIDE, title: 'Selftest Read' } })
      .until(function () { return !!R().book() && !!R().book().pages && at().parts === 8 && R().ready(0) || JSON.stringify(at()); }, 'the guide opens', 20000)
      .wait(600)
      ['do']('half a minute on its first page', function () { R().ago(30000); })
      ['do']('the next page', function () { R().turn(1); })
      .until(function () { var a = R().along(), n = at().part === 0 ? at().pages : 1; return Math.abs(a.pages - 1 / n) < 0.02 && a.ms >= 30000 || JSON.stringify(a) + ' at ' + JSON.stringify(at()) + ' ' + JSON.stringify(R().why()); }, 'a page of a PDF read (a screen of it, where it is higher than the screen)', 12000)
      ['do']('the rest of it, slowly', function () { R().readWith(1 - R().along().pages, 20000); })
      .back();
    reads(t, function (d) { return d.pages === 61 && !!d.now && d.now.path === GUIDE; }, 'told when it closed: the guide is in hand now');
    MF.remove(t, GUIDE);
    // Quiet, and its app behind the PIN: it lives on, and reads along unseen
    K.set(t, { pet: { quiet: true } });
    fresh(t);
    story(t);
    openMenu(t)
      .ok(function () { return !button() || 'its button in Quiet'; }, 'Quiet: no button in the book')
      ['do']('ten pages', function () { R().readWith(10, 600000); });
    reads(t, function (d) { return d.pages === 71; }, 'but the pages are its own all the same');
    t.back();
    K.set(t, { pet: { quiet: false } });
    fresh(t);
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ its button

  T('Its button in a book\u2019s menu: four lines, and no pill of its own beside it; gone with its switch, in Quiet and behind the PIN, and back again; the way to its page and back to the book', function (t) {
    var errs = K.noErrors(t);
    start(t, { kind: 'fox', name: 'Pip', out: true });
    story(t);
    itsMenu(t)
      .ok(function () { var m = menu(); return m['Who is who'] === 'Up to this page, and no further' && /Questions/.test(m['Ask me about this chapter']) && /streak/.test(m['Reading together']) || JSON.stringify(m); }, 'each says what it is')
      .tap('$.scrim', 'tap outside').noOverlay();
    // (its pill beside its button was the same face twice: seen on a picture, 31 Dec 2026)
    function pill() { return el().querySelector('.bar .lv-pal'); }
    t.ok(function () { return !pill() || 'its pill stands beside its button'; }, 'one of it in the bar')
      .home().until(function () { return !!document.querySelector('#view .bar .lv-pal'); }, 'on Home it has its pill', 6000);
    story(t);
    // a talk, and back to the page
    chapter(t, 1);
    itsMenu(t).tap(/^Talk with Pip/)
      .until(function () { return D.bar() === 'Talk with Pip' || D.bar(); }, 'the talk, over the book', 9000)
      .back()
      .until(function () { var a = at(); return KOS.shell.current === 'library' && a.part === 1 && a.page === 0 && shown(q('.rd-view')) || KOS.shell.current + ' ' + JSON.stringify(a); }, 'Back is the page it was', 8000);
    // its switch
    // (first the button alone taken out of the bar, and nothing saved: whatever is saved makes the bar look again too,
    // and with that alone the simulator passed where the Kindle had no pill)
    t.wait(500)['do']('its button out of the bar, and nothing else done', function () { KOS.reader.page.setActions([{ icon: 'list', label: 'Contents', onclick: function () {} }]); })
      .until(function () { return !!pill() || 'no pill'; }, 'its pill comes by itself', 3000);
    K.set(t, { pet: { reader: false } });
    t.until(function () { return !button(); }, 'Reading along off: the button goes at once', 6000)
      .until(function () { return !!pill() || 'no pill'; }, 'and its pill is there, as in any app', 6000)
      .ok(function () { return el().querySelectorAll('.bar .btn-ic[aria-label="Contents"]').length === 1 || 'Contents is gone too'; }, 'the others stay');
    K.set(t, { pet: { reader: true } });
    t.until(function () { return !!button() && !pill() || (pill() ? 'both of it' : 'no button'); }, 'on again: it is back, and the pill gone', 6000);
    K.set(t, { pet: { quiet: true } });
    t.until(function () { return !button(); }, 'Quiet: gone', 6000);
    K.set(t, { pet: { quiet: false } });
    t.until(function () { return !!button(); }, 'and back', 6000);
    locked(t, true).until(function () { return !button(); }, 'locked: nothing of it in a book', 6000);
    locked(t, false).until(function () { return !!button(); }, 'and there again', 6000);
    // a narrow bar: large text with larger targets. Contents and the bookmark
    // stay a tap away, its lines and Text are behind the dots (its button came
    // as a fourth and pushed Contents out of the bar: seen on a picture, 27 Dec 2026)
    t.home();
    K.set(t, { textScale: 1.4, bigTargets: true });
    story(t);
    openMenu(t)
      .ok(function () {
        var b = K.all('.bar .bar-r button', el()).map(function (x) { return x.getAttribute('aria-label'); });
        if (b.length === 4) return b.join() === 'Contents,Text,Pip reads along,Bookmark this page' || b.join();
        return b.join() === 'Contents,Bookmark this page,More' || 'a narrow bar keeps ' + b.join();
      }, 'the bar keeps Contents and the bookmark')
      .ok(function () { var r = q('.bar .bar-r').getBoundingClientRect(), b = q('.bar').getBoundingClientRect(); return r.right <= b.right + 0.5 && r.left >= b.left || 'the buttons run out of the bar: ' + r.left + ' to ' + r.right; }, 'and nothing runs out of it');
    var dots = false;
    t['do']('the dots, where there are any', function () {
      var more = el().querySelector('.bar .bar-r button[aria-label="More"]');
      dots = !!more;
      if (more) more.click();
    })
      .until(function () { var m = K.all('.menu-item').map(function (x) { return ST.norm(x.textContent); }).join(); return !dots || m === 'Text,Pip reads along' || 'behind the dots: ' + m; }, 'behind them: Text, and its lines', 6000)
      ['do']('its lines', function () { var m = dots && ST.find('Pip reads along'); if (m) m.click(); else if (!dots) button().click(); });
    t.until(function () { return menu()._ === 'Who is who,Ask me about this chapter,Reading together,Talk with Pip' || menu()._; }, 'its four lines, from there too', 6000)
      ['do']('shut', function () { KOS.ui.closeSheets(); })
      .home();
    K.set(t, { textScale: 1, bigTargets: false });
    story(t);
    // its page, and back to the book
    t['do']('the menu shut', function () { R().menu(false); });
    itsMenu(t).tap(/^Reading together/)
      .until(function () { return /^Reading together/.test(D.bar()) && !!K.row('Days in a row') || D.bar(); }, 'its page about reading, over the book', 8000)
      .ok(function () { return K.row(TITLE) && /%/.test(rowSub(TITLE)) || 'the book in hand is not on it: ' + K.titles().join(','); }, 'with the book that is open')
      .back()
      .until(function () { return KOS.shell.current === 'library' && at().parts === 3 && shown(q('.rd-view')) || KOS.shell.current; }, 'Back is the book, where it was', 8000);
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ who is who

  T('Who is who: up to the page reached and no further, people before places, where each was first met and last seen, a tap goes there; further on there are more, and back at the start they are forgotten again', function (t) {
    var errs = K.noErrors(t);
    start(t, { kind: 'owl', name: 'Pip', out: true });
    story(t);
    chapter(t, 0, true)
      .ok(function () { var r = R().readTo(); return r.part === 0 && r.u === -1 || JSON.stringify(r); }, 'the last page of the first chapter: all of it is read');
    itsMenu(t).tap(/^Who is who/);
    who(t, 'Elizabeth Bennet,Jane,Mr Darcy', '', 'after chapter one: three people, nobody from later; Meryton, named twice, is not yet a name to keep')
      .see('Up to the page you are on. Nothing from later in the book.')
      .ok(function () { return rowEnd('Elizabeth Bennet') === '5 times' && /^With Jane/.test(rowSub('Elizabeth Bennet')) || rowEnd('Elizabeth Bennet') + ' | ' + rowSub('Elizabeth Bennet'); }, 'how often, and with whom')
      .tap('Mr Darcy')
      .until(function () { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 && ST.norm(h2.textContent) === 'Mr Darcy' || 'no sheet'; }, 'his sheet', 6000)
      .ok(function () {
        var r = sheet().querySelectorAll('.row'), a = r[0] && ST.norm(r[0].querySelector('.r-title').textContent), b = r[1] && ST.norm(r[1].querySelector('.r-title').textContent);
        return r.length === 2 && a === '\u201c\u2018Mr. Darcy was at the gate this morning, and he would not come in.\u2019\u201d' && /^\u201cIt was not like Mr\. Darcy to stand at a gate/.test(b) &&
          /^First met/.test(K.sub(r[0])) && /Chapter One$/.test(K.sub(r[0])) && /^Last seen/.test(K.sub(r[1])) || a + ' | ' + b + ' | ' + K.sub(r[0]);
      }, 'first met and last seen, each with its sentence and chapter; what somebody says in it between single marks')
      .ok(doubled, 'no quotation marks inside quotation marks')
      .see('Named 2 times so far.')
      .tap(/Mr\. Darcy was at the gate/)
      .until(function () { return KOS.shell.current === 'library' && !ST.layer().querySelector('.sheet') && at().part === 0 && !!q('.rd-hit') || JSON.stringify(at()); }, 'a tap goes to the sentence in the book', 8000)
      .ok(function () { return /Mr\. Darcy was at the gate/.test(q('.rd-hit').textContent) || q('.rd-hit').textContent; }, 'and marks it');
    // chapter two: the Bennets
    chapter(t, 1, true);
    itsMenu(t).tap(/^Who is who/);
    who(t, 'Elizabeth Bennet,Jane,Mr Darcy,Mrs Bennet,Mr Bennet', 'Meryton', 'after chapter two: Mr and Mrs Bennet are two people, Wickham is nobody yet')
      .back();
    // chapter three, its first page: Wickham, and not yet Charlotte
    chapter(t, 2)
      .ok(function () {
        var r = R().readTo(), f = R().flow(), n = f.el.textContent.length;
        return r.part === 2 && r.u > 300 && r.u < n - 200 || JSON.stringify(r) + ' of ' + n + '; ' + JSON.stringify(at()) + '; pages begin at lines ' + f.pages.map(function (x) { return x.line; }).join() + ' of ' + f.m.lines.length;
      }, 'the page ends inside the chapter: so many letters are read');
    itsMenu(t).tap(/^Who is who/);
    t.until(function () { var l = lists().People || []; return l.indexOf('Wickham') >= 0 && l.indexOf('Charlotte') < 0 || l.join(','); }, 'Wickham is known now; Charlotte, who comes on the last page, is not', 12000)
      .tap('Wickham')
      .until(function () { return !!sheet() && /Nobody had expected Wickham\./.test(sheet().textContent) || 'no sheet'; }, 'where he was first met', 6000)
      .tap('$.scrim', 'tap outside').noOverlay().back();
    chapter(t, 2, true)
      .ok(function () { var r = R().readTo(); return r.part === 2 && r.u === -1 || JSON.stringify(r); }, 'its last page: the chapter is read');
    itsMenu(t).tap(/^Who is who/);
    t.until(function () { var l = lists().People || []; return l.indexOf('Charlotte') >= 0 && l.indexOf('Wickham') >= 0 || l.join(','); }, 'and there is Charlotte', 12000)
      .ok(function () { return rowEnd('Charlotte') === '4 times' || rowEnd('Charlotte'); }, 'four times')
      .back();
    // back at the start: forgotten again
    chapter(t, 0, true);
    itsMenu(t).tap(/^Who is who/);
    who(t, 'Elizabeth Bennet,Jane,Mr Darcy', '', 'back in chapter one nobody from later is known')
      .back();
    errs.check();
    end(t);
  });

  T('Who is who, by finger: the place is the last whole line on the screen; and what can go wrong: a kernel that fails, one that is slow, a page closed meanwhile, a book with nobody in it', function (t) {
    var errs = K.noErrors(t);
    start(t, { kind: 'owl', name: 'Pip', out: true }, 'finger');
    story(t);
    chapter(t, 2)
      .ok(function () { return R().scrolls() === true || 'it turns pages'; }, 'the finger scrolls here')
      .ok(function () { var r = R().readTo(), n = R().flow().el.textContent.length; return r.part === 2 && r.u > 300 && r.u < n - 200 || JSON.stringify(r) + ' of ' + n; }, 'the first screen ends inside the chapter');
    itsMenu(t).tap(/^Who is who/);
    t.until(function () { var l = lists().People || []; return l.indexOf('Wickham') >= 0 && l.indexOf('Charlotte') < 0 || l.join(','); }, 'Wickham, and no Charlotte yet', 12000).back();
    t['do']('scroll to the end of the chapter', function () { R().clip.scrollTop = R().clip.scrollHeight; })
      .until(function () { return R().readTo().u === -1 || JSON.stringify(R().readTo()); }, 'all of it is read now', 6000);
    itsMenu(t).tap(/^Who is who/);
    t.until(function () { var l = lists().People || []; return l.indexOf('Charlotte') >= 0 || l.join(','); }, 'Charlotte is there', 12000).back()
      .until(function () { return R().readTo().u === -1 || 'back from the list the page lies elsewhere: ' + JSON.stringify(R().readTo()); }, 'Back leaves the page where it was', 6000);
    // the kernel fails
    K.fake(t, '/api/pet/who', 'The book is not there any more.');
    itsMenu(t).tap(/^Who is who/)
      .see('It lost its place').see('The book is not there any more.');
    K.unfake(t);
    t.tap('Try again');
    t.until(function () { var l = lists().People || []; return l.indexOf('Charlotte') >= 0 || l.join(','); }, 'Try again: there they are', 12000).back();
    // slow, and the page closed before the answer
    K.fake(t, '/api/pet/who', null, undefined, 900);
    itsMenu(t).tap(/^Who is who/)
      .see('Pip reads on to your page')
      .back()
      .wait(1200)
      .ok(function () { return KOS.shell.current === 'library' && shown(q('.rd-view')) && !has('Up to the page you are on') || 'the late answer drew something'; }, 'the late answer draws nothing over the book');
    K.unfake(t);
    // nobody in the book
    K.fake(t, '/api/pet/who', null, { done: true });
    itsMenu(t).tap(/^Who is who/)
      .see('Nobody yet').see('A name comes up here once it has been read a few times.')
      .back();
    K.unfake(t);
    // read on a little at a time: the share is said
    K.fake(t, '/api/pet/who', null, { done: false, next: 1, of: 4 });
    itsMenu(t).tap(/^Who is who/)
      .see('25% of the way')
      .back();
    K.unfake(t);
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ questions

  T('Questions about a chapter: the kernel makes them from the book\u2019s own sentences; one at a time, the right answer marked, a wrong one never scolded, \u201cRead it there\u201d goes to the sentence; the result is kept, and leaves are earned once a day', function (t) {
    var errs = K.noErrors(t), quiz = null, leaves = 0;
    var ASKS = { done: true, quiz: { asks: [
      { kind: 'who', ask: 'Who?', text: '_____ laughed.', choices: ['Jane', 'Elizabeth', 'Mr Darcy'], right: 1, where: { part: 0, at: 0, len: 9, text: 'Chapter One' } },
      { kind: 'first', ask: 'Which came first?', choices: ['The house was quiet and the rain had stopped an hour ago.', 'Jane thought of the letter again that evening.'], right: 0 }
    ] } };
    start(t, { kind: 'fox', name: 'Pip', out: true });
    // the kernel's own questions
    t.api('GET', WHO + '&part=0&u=-1&quiz=1&from=0&seed=7', null, function (d) {
      var a = d && d.quiz && d.quiz.asks || [], i, x;
      if (!d.done || a.length < 3 || a.length > 5) return 'asks: ' + a.length;
      for (i = 0; i < a.length; i++) {
        x = a[i];
        if (['who', 'word', 'first'].indexOf(x.kind) < 0 || !x.ask || !(x.choices.length >= 2) || !(x.right >= 0 && x.right < x.choices.length)) return JSON.stringify(x);
        if (x.kind !== 'first' && x.text.indexOf('_____') < 0) return 'no gap in \u201c' + x.text + '\u201d';
        if (x.kind === 'who' && /Wickham|Charlotte|Mrs/.test(x.choices.join())) return 'somebody from later is offered: ' + x.choices.join();
      }
      quiz = d.quiz;
      return true;
    }, 'three to five questions about chapter one, nobody from later among the answers')
      .api('GET', WHO + '&part=0&u=-1&quiz=1&from=0&seed=7', null, function (d) { return JSON.stringify(d.quiz) === JSON.stringify(quiz) || 'another set'; }, 'the same seed asks the same')
      .api('POST', '/api/pet/who', { right: 9, of: 2 }, function (d, st) { return st === 400 || st; }, 'nine right of two: no')
      .api('POST', '/api/pet/who', { right: 1, of: 99 }, function (d, st) { return st === 400 || st; }, 'a round of ninety-nine: no')
      .api('GET', '/api/pet/things', null, function (d) { leaves = d.leaves; return typeof leaves === 'number' || JSON.stringify(d).slice(0, 120); }, 'its leaves before');
    // the real ones on screen
    story(t);
    chapter(t, 0, true);
    itsMenu(t).tap(/^Ask me about this chapter/)
      .until(function () { return /^Questions 1 of [3-5]$/.test(D.bar()) && answers().length >= 2 || D.bar(); }, 'questions about the chapter', 12000)
      .ok(function () { return asked().length > 3 && !shown(K.one('.pq-btns')) || K.one('.pq-btns').style.visibility === 'hidden' || 'Next before an answer'; }, 'no way on before an answer')
      .ok(roomy, 'an answer has the room up to its mark')
      .ok(doubled, 'no quotation marks inside quotation marks')
      .back();
    // a given round, to know the answers
    K.fake(t, '/api/pet/who', null, ASKS);
    itsMenu(t).tap(/^Ask me about this chapter/)
      .until(function () { return D.bar() === 'Questions 1 of 2' && asked() === 'Who?' && answers().length === 3 || D.bar() + ' ' + asked(); }, 'the first of two', 8000)
      .see('\u201c_____ laughed.\u201d')
      .ok(function () { return K.one('.pq-btns').style.visibility === 'hidden' && saidOf() === '' || 'said: ' + saidOf(); }, 'nothing said yet');
    answer(t, 0, 'Jane, which is wrong')
      .until(function () { return saidOf() === 'Not this time.' && mark(0) === 'not+' && mark(1) === 'right+' && mark(2) === '' || saidOf() + ' ' + mark(0) + mark(1) + mark(2); }, 'no scolding: the right one is shown, the tapped one crossed')
      .ok(function () { var b = K.all('.pq-btns button'); return b.length === 2 && text(b[0]) === 'Read it there' && text(b[1]) === 'Next' || b.length + ' buttons'; }, 'Read it there, and Next');
    answer(t, 1, 'the right one, too late')
      .ok(function () { return mark(0) === 'not+' && saidOf() === 'Not this time.' || 'a second answer counted'; }, 'an answer is given once')
      .tap('Read it there')
      .until(function () { return KOS.shell.current === 'library' && shown(q('.rd-view')) && at().part === 0 && !!q('.rd-hit') || JSON.stringify(at()); }, 'the sentence in the book', 8000);
    itsMenu(t).tap(/^Ask me about this chapter/)
      .until(function () { return asked() === 'Who?'; }, 'again from the start', 8000);
    answer(t, 1, 'Elizabeth')
      .until(function () { return saidOf() === 'Right.' && mark(1) === 'right+' && mark(0) === '' || saidOf(); }, 'right')
      .tap('Next')
      .until(function () { return D.bar() === 'Questions 2 of 2' && asked() === 'Which came first?' && answers().length === 2 || D.bar(); }, 'the second')
      .ok(function () { return /^\u201cThe house was quiet/.test(text(answers()[0])) || text(answers()[0]); }, 'two sentences of the book, in quotes')
      .ok(function () { var b = K.all('.pq-btns .btn'); return b.length === 1 && U.hasClass(b[0], 'block') || b.length + ' buttons'; }, 'no sentence to go to: one button, as wide as the page');
    answer(t, 1, 'the later one')
      .until(function () { return saidOf() === 'Not this time.'; }, 'not this time')
      .tap('See how it went')
      .until(function () { return D.bar() === 'Questions' && has('1 of 2') || D.bar(); }, 'one of two')
      .until(function () { return has('1 of 2. Pip nods: well read. 3 new leaves.') || ST.textIn().slice(0, 200); }, 'its word, and three leaves', 8000)
      .api('GET', '/api/pet/things', null, function (d) { return d.leaves === leaves + 3 || d.leaves + ' after ' + leaves; }, 'the leaves are in its purse');
    reads(t, function (d) { return d.quizzes === 1 && d.right === 1 && d.asked === 2; }, 'the round is kept');
    t.tap('Another round')
      .until(function () { return D.bar() === 'Questions 1 of 2' && asked() === 'Who?' || D.bar(); }, 'another round', 8000);
    answer(t, 1, 'Elizabeth').tap('Next');
    answer(t, 0, 'the earlier one').tap('See how it went')
      .until(function () { return has('2 of 2. Pip knew you were listening.') && !has('new lea') || ST.textIn().slice(0, 200); }, 'all right: no leaves a second time that day', 8000)
      .tap('Back to the book')
      .until(function () { return KOS.shell.current === 'library' && shown(q('.rd-view')) && !U.hasClass(el(), 'menu') || KOS.shell.current; }, 'back in the book, its menu shut', 8000);
    K.unfake(t);
    // too little, and a failure
    K.fake(t, '/api/pet/who', null, { done: true, quiz: { asks: [] } });
    itsMenu(t).tap(/^Ask me about this chapter/).see('Too little to ask about').see('A few pages more of this chapter, and Pip has questions.').back();
    K.unfake(t);
    K.fake(t, '/api/pet/who', 'No answer.');
    itsMenu(t).tap(/^Ask me about this chapter/).see('It lost its place').back();
    K.unfake(t);
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ its words

  T('A word looked up in a book is kept with what it means and where it stood; looked up again it is one word still; with Reading along off, or a word no dictionary has, nothing is kept', function (t) {
    var errs = K.noErrors(t);
    function view() { return q('.rd-view'); }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    t.kernel('dict-pack', { id: 'en', on: true }, function (r) { return r.state === 'pass' || r.detail; });
    story(t);
    W.hold(t, view, 'house');
    W.shows(t, 'house')
      .until(function () { return /a building where people live/.test(W.meaning()) || W.meaning(); }, 'what it means', 8000)
      .api('GET', '/api/pet/words', null, function (d) { return d.words.length === 0 || 'kept while it is still being looked at'; }, 'not kept while the panel is open')
      .back();
    W.closed(t)
      .step('it has the word', function (done) {
        var until = Date.now() + 6000;
        (function poll() {
          KOS.get('/api/pet/words', function (err, d) {
            var w = d && d.words && d.words[0];
            if (w && d.words.length === 1 && w.w === 'house' && /a building where people live/.test(w.g) && w.from === TITLE && d.known === 3) return done();
            if (Date.now() > until) return done(JSON.stringify(d).slice(0, 200));
            setTimeout(poll, 200);
          });
        })();
      });
    // again: one word still
    W.hold(t, view, 'house');
    W.shows(t, 'house').until(function () { return /a building/.test(W.meaning()) || W.meaning(); }, 'its meaning again', 8000).back();
    W.closed(t).wait(500)
      .api('GET', '/api/pet/words', null, function (d) { return d.words.length === 1 || d.words.length + ' words'; }, 'looked up twice, kept once');
    // no dictionary has it
    W.hold(t, view, 'quiet');
    W.shows(t, 'quiet').until(function () { return /None of your dictionaries has it/.test(W.meaning()) || W.meaning(); }, 'no dictionary has \u201cquiet\u201d', 8000).back();
    W.closed(t).wait(500)
      .api('GET', '/api/pet/words', null, function (d) { return d.words.length === 1 || d.words.length + ' words'; }, 'a word without a meaning is not kept');
    // Reading along off
    chapter(t, 1);
    K.set(t, { pet: { reader: false } });
    W.hold(t, view, 'read');
    W.shows(t, 'read').until(function () { return /to look at written words/.test(W.meaning()) || W.meaning(); }, 'what \u201cread\u201d means', 8000).back();
    W.closed(t).wait(500)
      .api('GET', '/api/pet/words', null, function (d) { return d.words.length === 1 || d.words.length + ' words'; }, 'off: it keeps nothing');
    K.set(t, { pet: { reader: true } });
    W.hold(t, view, 'read');
    W.shows(t, 'read').until(function () { return /to look at written words/.test(W.meaning()) || W.meaning(); }, 'again, with it on', 8000).back();
    W.closed(t).wait(500)
      .api('GET', '/api/pet/words', null, function (d) { return d.words.length === 2 && d.words[0].w === 'read' || JSON.stringify(d.words).slice(0, 200); }, 'on: kept, the newest first')
      .api('POST', '/api/pet/words', { add: { w: '', g: 'x' } }, function (d, st) { return st === 400 || st; }, 'a word of no letters: no')
      .api('POST', '/api/pet/words', { add: { w: 'x', g: '' } }, function (d, st) { return st === 400 || st; }, 'a word that means nothing: no')
      .api('POST', '/api/pet/words', { forget: 'nonesuch' }, function (d, st) { return st === 404 || st; }, 'forgetting a word it never had: no');
    t.kernel('dict-pack', { id: 'en', on: false }, function (r) { return r.state === 'pass' || r.detail; });
    errs.check();
    end(t);
  });

  T('Its words: none, two (too few to ask), then a round of three with the meanings to choose from; right three times is \u201cKnown\u201d; a word\u2019s sheet, Forget with Undo, Forget all asks first', function (t) {
    var errs = K.noErrors(t);
    function wordRows() { return K.all('.row[data-kind="a word"]'); }
    function titles() { var out = []; U.each(wordRows(), function (r) { out.push(ST.norm(r.querySelector('.r-title').textContent)); }); return out.join(','); }
    function meaningOf(w) { for (var i = 0; i < WORDS.length; i++) if (WORDS[i][0] === w) return WORDS[i][1]; return ''; }
    function right() {
      var w = (/\u201c(.+)\u201d/.exec(asked()) || [])[1], g = meaningOf(w), a = answers();
      for (var i = 0; i < a.length; i++) if (text(a[i].querySelector('.r-title')) === g) return a[i];
      return null;
    }
    function round(t2, n) {
      for (var i = 0; i < n; i++) {
        K.pick(t2, 'the right meaning', right);
        t2.until(function () { return saidOf() === 'Right.' || saidOf(); }, 'right');
        t2.tap(i < n - 1 ? 'Next' : 'See how it went');
      }
      return t2;
    }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    toReading(t)
      .ok(function () { return rowSub('Words') === 'Look one up in a book: Pip keeps it' && rowEnd('Words') === '' || rowSub('Words'); }, 'no words yet, and how to get one')
      .tap('Words')
      .until(function () { return D.bar() === 'Words' && has('No words yet') || D.bar(); }, 'its words: none', 6000)
      .see('Hold a word in a book to see what it means. Pip keeps it here, and asks you later.')
      .ok(function () { return !has('Ask me') && !has('Forget all words') || 'buttons for nothing'; }, 'nothing to ask, nothing to forget');
    words(t, WORDS.slice(0, 2));
    t.back().tap('Words')
      .until(function () { return D.bar() === 'Words 2 words' && titles() === 'harbour,lantern' || D.bar() + ': ' + titles(); }, 'two words, the newest first', 6000)
      .see('With three words, Pip starts asking.')
      .ok(function () { return !has('Ask me') || 'Ask me with two words'; }, 'too few to ask')
      .ok(function () { return K.sub(wordRows()[0]) === WORDS[1][1] || K.sub(wordRows()[0]); }, 'each with what it means');
    words(t, WORDS.slice(2));
    t.back().tap('Words')
      .until(function () { return D.bar() === 'Words 3 words' && !!has('Ask me') || D.bar(); }, 'three: Ask me is there', 6000)
      .ok(function () { return !has('With three words, Pip starts asking.') || 'the note stays'; }, 'and the note is gone');
    // three rounds, all right: known
    U.each([1, 2, 3], function (n) {
      t.tap('Ask me')
        .until(function () { return D.bar() === 'Words 1 of 3' && /^What does \u201c(lantern|harbour|quay)\u201d mean\?$/.test(asked()) && answers().length === 3 || D.bar() + ' ' + asked(); }, 'round ' + n + ': a word, three meanings', 8000);
      round(t, 3)
        .until(function () { return has('3 of 3. Pip has nothing left to teach you today.') || ST.textIn().slice(0, 160); }, 'three of three', 8000)
        .tap('Done')
        .until(function () { return /^Words 3 words$/.test(D.bar()) && wordRows().length === 3 || D.bar(); }, 'back at the words', 6000);
    });
    t.until(function () { var r = wordRows(), ok = r.length === 3; U.each(r, function (x) { if (ST.norm(x.querySelector('.r-end').textContent) !== 'Known') ok = false; }); return ok || 'not all known'; }, 'right three times: each is \u201cKnown\u201d', 6000);
    reads(t, function (d) { return d.words === 3 && d.known === 3; }, 'three of three known');
    // a wrong answer: no blame, and asked again
    t.tap('Ask me').until(function () { return answers().length === 3; }, 'a fourth round', 8000);
    K.pick(t, 'a wrong meaning', function () { var a = answers(), r = right(); for (var i = 0; i < a.length; i++) if (a[i] !== r) return a[i]; return null; });
    t.until(function () { return saidOf() === 'Not this time.' || saidOf(); }, 'not this time').tap('Next');
    round(t, 2)
      .until(function () { return has('2 of 3. Pip nods: well read.') || ST.textIn().slice(0, 160); }, 'two of three', 8000)
      .tap('Another round')
      .until(function () { return D.bar() === 'Words 1 of 3' || D.bar(); }, 'another round at once', 8000)
      .back()
      .until(function () { return /^Words 3 words$/.test(D.bar()) || D.bar(); }, 'Back from a round is the list', 6000);
    // a word's sheet
    t.tap('quay')
      .until(function () { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 && ST.norm(h2.textContent) === 'quay' || 'no sheet'; }, 'its sheet', 6000)
      .see(WORDS[2][1]).see(/From \u201cSelf-test People\u201d/).see(/Asked \d times, right \d times|Asked \d times, right once/)
      // (each fact whole on its line: "… \u00b7 Not / asked yet" in Mono at 140 %; a short fact has no place to break)
      .ok(function () { var l = sheet().querySelector('.small.muted'), tx = l ? l.textContent : ''; return /\u00a0\u00a0\u00b7\u00a0\u00a0/.test(tx) === false && /\d\u00a0time|\u00a0once/.test(tx) || 'its facts: ' + JSON.stringify(tx); }, 'a number stays with what it counts, and the dot between two facts lets the line end')
      .tap('Forget it').noOverlay()
      .until(function () { return titles() === 'harbour,lantern' || titles(); }, 'forgotten', 6000)
      .tap({ text: 'Undo', 'in': '#toast' })
      .until(function () { return wordRows().length === 3 && /quay/.test(titles()) || titles(); }, 'Undo: it is back', 6000);
    // forget all: asks first
    t.tap('Forget all words')
      .see('Forget all words?').see('Pip forgets all 3 words. Your flashcards stay as they are.')
      .tap('Cancel').noOverlay()
      .ok(function () { return wordRows().length === 3 || 'gone after Cancel'; }, 'Cancel: all there')
      .tap('Forget all words').tap('Forget').noOverlay()
      .until(function () { return has('No words yet') || ST.textIn().slice(0, 120); }, 'all forgotten', 6000);
    errs.check();
    end(t);
  });

  T('A round longer than the screen (the largest text, larger targets, long meanings): after an answer what was said and the way on are on the screen, page by page and by finger; the next question begins at its top; and the end has both its buttons', function (t) {
    var errs = K.noErrors(t);
    var LONG = [['lantern', 'a lamp with a case of glass or horn that keeps the wind and the rain from its flame, carried by hand or hung from a hook'],
      ['harbour', 'a place by the coast, behind a wall or in the bend of a bay, where boats lie safe from the open sea in any weather'],
      ['quay', 'a wall of stone built along the water of a harbour or a river, where boats are tied up and their loads are carried off']];
    // wholly on the screen: inside the page's own box, and not under the page buttons
    function onScreen(e) {
      var b = body(), sb = b && b.getBoundingClientRect(), r = e && e.getBoundingClientRect(), chip = K.one('#view .page:last-child .pager'), c = chip && chip.offsetHeight ? chip.getBoundingClientRect() : null;
      if (!e || !sb || !r.height) return 'not there';
      if (r.top < sb.top - 1 || r.bottom > sb.bottom + 1) return Math.round(r.top) + ' to ' + Math.round(r.bottom) + ', the page shows ' + Math.round(sb.top) + ' to ' + Math.round(sb.bottom);
      if (c && r.bottom > c.top + 1 && r.right > c.left + 1 && r.left < c.right - 1) return 'under the page buttons';
      return true;
    }
    function tried(how) {
      MF.scrolling(t, how);
      toReading(t).tap(/^Words/)
        .until(function () { return D.bar() === 'Words 3 words' && !!has('Ask me') || D.bar(); }, how + ': its three words', 8000)
        .tap('Ask me')
        .until(function () { return D.bar() === 'Words 1 of 3' && answers().length === 3 || D.bar(); }, 'the first of three', 8000)
        .ok(function () { var b = body(); return b.scrollHeight > b.clientHeight + 40 || 'the round fits the screen, nothing was tried: ' + b.scrollHeight + ' in ' + b.clientHeight; }, 'the round is longer than the screen')
        .ok(function () { return K.one('.pq-btns').style.visibility === 'hidden' || 'a way on before an answer'; }, 'no way on yet');
      answer(t, 0, 'the first meaning')
        .until(function () { return saidOf() !== '' || 'nothing said'; }, 'answered')
        .wait(500)
        .ok(function () { return onScreen(K.one('.pq-btns .btn')); }, how + ': the way on is on the screen')
        .ok(function () { return onScreen(K.one('.pq-said')); }, 'and so is what was said')
        .tap('Next')
        .until(function () { return D.bar() === 'Words 2 of 3' || D.bar(); }, 'the second')
        .ok(function () { return body().scrollTop === 0 && onScreen(K.one('.pq-ask')) || 'it begins ' + body().scrollTop + ' down'; }, 'the next question begins at its top');
      answer(t, 0, 'a meaning')
        .until(function () { return saidOf() !== '' || 'nothing said'; }, 'answered')
        .wait(500)
        .ok(function () { return onScreen(K.one('.pq-btns .btn')); }, 'the way on again')
        .tap('Next')
        .until(function () { return D.bar() === 'Words 3 of 3' || D.bar(); }, 'the third');
      answer(t, 0, 'a meaning')
        .until(function () { return saidOf() !== '' || 'nothing said'; }, 'answered')
        .wait(500)
        .ok(function () { return onScreen(K.one('.pq-btns .btn')) && text(K.one('.pq-btns .btn')) === 'See how it went' || text(K.one('.pq-btns .btn')); }, 'the way to the end')
        .tap('See how it went')
        .until(function () { return D.bar() === 'Words' && /\d of 3/.test(text(K.one('.pq-done'))) || D.bar(); }, 'how it went', 8000)
        .wait(400)
        .ok(function () { var b = K.all('.pq-btns .btn'); return b.length === 2 && onScreen(b[0]) === true && onScreen(b[1]) === true || b.length + ' buttons: ' + onScreen(b[0]) + ', ' + onScreen(b[1]); }, 'both buttons of the end are on the screen')
        .home();
    }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    words(t, LONG);
    K.set(t, { textScale: 1.4, bigTargets: true });
    fresh(t);
    tried('pages');
    tried('finger');
    errs.check();
    end(t);
  });

  T('Its words go to Flashcards: into the deck \u201cWords\u201d, once each; more words than fit the screen scroll to the last; a kernel that fails says so', function (t) {
    var errs = K.noErrors(t), many = [];
    function wordRows() { return K.all('.row[data-kind="a word"]'); }
    for (var i = 1; i <= 40; i++) many.push(['word' + (i < 10 ? '0' : '') + i, 'the meaning of word number ' + i + ', which is long enough to need the room of a whole row and a little more than that']);
    start(t, { kind: 'fox', name: 'Pip', out: true });
    MF.kvPut(t, 'cards', 'decks', []);
    MF.kvDel(t, 'cards', 'wordDeck');
    words(t, WORDS);
    toReading(t).tap('Words')
      .until(function () { return D.bar() === 'Words 3 words' && has('To Flashcards') || D.bar(); }, 'three words, and the way to Flashcards', 6000)
      .ok(function () {
        var b = K.all('.pt-wacts .btn'), a = b[0].getBoundingClientRect(), c = b[1].getBoundingClientRect();
        return b.length === 2 && text(b[0]) === 'To Flashcards' && text(b[1]) === 'Ask me' && Math.abs(a.width - c.width) < 1 && Math.abs(a.top - c.top) < 1 || b.length + ' buttons';
      }, 'two buttons, as wide as each other')
      .tap('To Flashcards')
      .toast('3 cards added to Words')
      .step('the deck has them', function (done) {
        KOS.kv('cards').get('decks', function (err, l) {
          var d = l && l[0], c = d && d.cards || [];
          if (!d || l.length !== 1 || d.name !== 'Words' || c.length !== 3) return done(JSON.stringify(l).slice(0, 200));
          var ok = false;
          U.each(c, function (x) { if (x.front === 'quay' && x.back === WORDS[2][1] && x.id) ok = true; });
          done(ok ? null : JSON.stringify(c).slice(0, 200));
        }, []);
      })
      .until(function () { return !has('To Flashcards') && !!has('Ask me') || 'still offered'; }, 'nothing left to add: the button goes', 6000)
      .ok(function () { var b = K.all('.pt-wacts .btn'); return b.length === 1 && U.hasClass(b[0], 'block') || b.length + ' buttons'; }, 'Ask me alone, as wide as the page')
      .tap('lantern').see(/A flashcard too/).tap('Close').noOverlay();
    // a fourth word: one more card, into the same deck
    words(t, [['pier', 'a walk built out over the water']]);
    t.back().tap('Words')
      .until(function () { return D.bar() === 'Words 4 words' && has('To Flashcards') || D.bar(); }, 'a new word: Flashcards is offered again', 6000)
      .tap('To Flashcards')
      .toast('1 card added to Words')
      .step('one deck, four cards', function (done) {
        KOS.kv('cards').get('decks', function (err, l) { done(l && l.length === 1 && l[0].cards.length === 4 ? null : JSON.stringify(l).slice(0, 200)); }, []);
      });
    // forty more
    words(t, many);
    t.back().tap('Words')
      .until(function () { return D.bar() === 'Words 44 words' && wordRows().length === 44 || D.bar(); }, 'forty-four words', 8000)
      .ok(function () { var b = body(); return b.scrollHeight > b.clientHeight * 2 || b.scrollHeight + ' in ' + b.clientHeight; }, 'far more than fits')
      ['do']('to the end', function () { var b = body(); b.scrollTop = b.scrollHeight; })
      .until(function () {
        var b = K.one('.pt-wall'), y = b && b.getBoundingClientRect(), v = body().getBoundingClientRect();
        return !!b && y.bottom <= v.bottom + 1 && y.top >= v.top || 'Forget all words is not on screen';
      }, 'the last row and the button under it are reached', 6000)
      .ok(function () { var r = wordRows(), last = r[r.length - 1]; return ST.norm(last.querySelector('.r-title').textContent) === 'lantern' || 'the last is ' + last.textContent; }, 'the oldest word is the last')
      .ok(function () {
        var r = wordRows(), bad = '';
        U.each(r, function (x) { var s = x.querySelector('.r-sub'); if (s && s.scrollWidth > s.clientWidth + 1 && window.getComputedStyle(s).textOverflow !== 'ellipsis') bad = s.textContent; });
        return !bad || 'cut without its dots: ' + bad;
      }, 'a long meaning ends in dots, not at the edge');
    // the kernel fails
    K.fake(t, '/api/pet/words', 'The words are not there.');
    t.back().tap('Words').see('Its words didn\u2019t open').see('The words are not there.');
    K.unfake(t);
    t.tap('Try again')
      .until(function () { return wordRows().length === 44 || wordRows().length + ' rows'; }, 'Try again: there they are', 8000);
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ reading together

  T('Reading together: nothing yet; then days in a row, with one rest day forgiven and two not; this week, pages, time and the level; the book in hand opens; finished books with their notes; its idea for the next, and another', function (t) {
    var errs = K.noErrors(t), next = '';
    function read(pages, minutes, percent, title) { return post(t, '/api/pet/read', { path: title ? 'documents/' + title + '.epub' : STORY, title: title || TITLE, author: 'KindleOS', pages: pages, minutes: minutes, percent: percent, left: 42 }); }
    function day(n) { return clock(t, { add: n * DAY }); }
    function again() { return t.back().tap('Its book').tap(/^Reading together/).until(function () { return !!K.row('Days in a row'); }, 'its page again', 8000); }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby').tap('Its book')
      .until(function () { return menu()['Reading together'] === 'Nothing read yet' || JSON.stringify(menu()); }, 'its book: nothing read yet', 6000)
      .tap(/^Reading together/)
      .until(function () { return D.bar() === 'Reading together New to books' && !!K.row('Days in a row') || D.bar(); }, 'its page', 8000)
      .ok(function () {
        var l = lists();
        return (l['Reading now'] || []).join() === 'Nothing in progress' && (l.Together || []).join() === 'Days in a row,This week,Pages,Time,New to books' &&
          (l['Words and questions'] || []).join() === 'Words,Chapter questions' && !l['Finished together'] || JSON.stringify(l);
      }, 'three groups, nothing finished')
      .ok(function () {
        return rowEnd('Days in a row') === '0 days' && rowSub('Days in a row') === 'A few pages start one' && rowEnd('Pages') === '0' && rowEnd('Time') === '0 min' &&
          rowSub('New to books') === '20 pages to \u201cPage-turner\u201d' && rowSub('This week') === '0 days of 7' && rowSub('Nothing in progress') === 'Open a book: Pip reads along' &&
          rowSub('Chapter questions') === 'Behind Pip\u2019s button in a book\u2019s menu' || [rowEnd('Days in a row'), rowSub('Days in a row'), rowEnd('Pages'), rowEnd('Time'), rowSub('New to books'), rowSub('This week')].join(' | ');
      }, 'each row says nothing was read, and how to begin')
      .see('Counted in KindleOS\u2019s own reader, a page read from top to foot. It stays on this Kindle.');
    // three days in a row
    read(8, 12, 20); day(1); read(8, 30, 40); day(1); read(8, 25, 55);
    again()
      .ok(function () { return rowEnd('Days in a row') === '3 days' && rowSub('Days in a row') === 'Today is in' || rowEnd('Days in a row') + ' ' + rowSub('Days in a row'); }, 'three days in a row, today among them')
      .ok(function () { return rowEnd('Pages') === '24' && rowEnd('Time') === '1 h 7 min' && rowSub('This week') === '3 days of 7' && rowEnd('This week') === '1 h 7 min' || rowEnd('Pages') + ' ' + rowEnd('Time') + ' ' + rowSub('This week'); }, 'pages and time, and the week')
      .ok(function () { return D.bar() === 'Reading together Page-turner' && rowSub('Page-turner') === '76 pages to \u201cChapter-chaser\u201d' || D.bar() + ' ' + rowSub('Page-turner'); }, 'a Page-turner, and how far to the next')
      .ok(function () { return K.row(TITLE) && rowSub(TITLE) === '55% \u00b7 about 42 min left' || rowSub(TITLE); }, 'the book in hand: how far, how long still');
    // the next morning: not read yet today
    day(1);
    again().ok(function () { return rowEnd('Days in a row') === '3 days' && rowSub('Days in a row') === 'A few pages today keep it going' || rowEnd('Days in a row') + ' ' + rowSub('Days in a row'); }, 'the next day: still three, and a word about today');
    // a day off, then read: forgiven
    day(1); read(4, 10, 60);
    again().ok(function () { return rowEnd('Days in a row') === '4 days' && rowSub('Days in a row') === 'One rest day forgiven' || rowEnd('Days in a row') + ' ' + rowSub('Days in a row'); }, 'a day off between: forgiven, and it counts on');
    // two days off: a new one begins
    day(3); read(4, 10, 65);
    again().ok(function () { return rowEnd('Days in a row') === '1 day' && rowSub('Days in a row') === 'Today is in' || rowEnd('Days in a row') + ' ' + rowSub('Days in a row'); }, 'two days off: it begins again, with no word of blame');
    // the book in hand opens, and Back is this page
    t.tap(TITLE)
      .until(function () { return KOS.shell.current === 'library' && at().parts === 3 || KOS.shell.current; }, 'a tap opens the book', 15000)
      .back()
      .until(function () { return KOS.shell.current === 'pet' && /^Reading together/.test(D.bar()) || KOS.shell.current + ' ' + D.bar(); }, 'Back is its page', 8000);
    // finished: two books, the newest first; then its idea for the next
    // (the place the Library kept when the book was opened a moment ago is not where these reports say it was read to)
    MF.kvDel(t, 'library', 'places');
    read(3, 5, 100); read(2, 5, 100, 'The Other Book');
    again()
      .until(function () { var l = lists(); return (l['Finished together'] || []).join() === 'The Other Book,' + TITLE || JSON.stringify(l['Finished together']); }, 'two finished books, the newest first', 6000)
      .ok(function () { var r = K.row('The Other Book'), s = r.querySelector('.r-sub'); return /finished \u201cThe Other Book\u201d by KindleOS\./.test(K.sub(r)) && s.scrollWidth <= s.clientWidth + 1 || K.sub(r); }, 'each with its note, whole')
      .ok(function () { return (lists()['Reading now'] || []).join() === 'Nothing in progress' || JSON.stringify(lists()['Reading now']); }, 'nothing in hand now: both are read to the end')
      .until(function () { var l = lists()['What next?'] || []; next = l[0]; return l.length === 2 && l[1] === 'Another idea' && !!next && next !== TITLE || JSON.stringify(l); }, 'What next? A book from the shelf, and \u201cAnother idea\u201d', 6000)
      .ok(function () { return /^(More by |The newest on your shelf|Waiting on your shelf)/.test(rowSub(next)) || rowSub(next); }, 'with why')
      .tap('Another idea')
      .until(function () { var l = lists()['What next?'] || []; return !!l[0] && l[0] !== next || 'still ' + l[0]; }, 'another one', 6000);
    errs.check();
    end(t);
  });

  T('Reading together when things go wrong, and for a child: the page says when the kernel fails and tries again; in the Kids profile there is no way into the Library or Flashcards from it', function (t) {
    var errs = K.noErrors(t);
    start(t, { kind: 'fox', name: 'Pip', out: true });
    words(t, WORDS);
    post(t, '/api/pet/read', { path: STORY, title: TITLE, pages: 3, minutes: 6, percent: 30 });
    t.launch('pet');
    there(t, 'baby');
    K.fake(t, '/api/pet/read', 'The count is not there.');
    t.tap('Its book').tap(/^Reading together/).see('Its reading didn\u2019t open').see('The count is not there.');
    K.unfake(t);
    t.tap('Try again')
      .until(function () { return !!K.row('Days in a row') && !!K.row(TITLE) || ST.textIn().slice(0, 120); }, 'Try again: its page', 8000)
      .home();
    // a child
    t.api('POST', '/api/kids/pin', { pin: ST.sa.KIDS_PIN }, function (d, st) { return st === 200 || 'pin: ' + st; })
      .api('POST', '/api/kids/start', { apps: ['clock', 'pet'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('the Kids profile', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'pet'] } }); })
      .launch('pet');
    there(t, 'baby').tap('Its book').tap(/^Reading together/)
      .until(function () { return !!K.row('Days in a row') && !!K.row(TITLE) || ST.textIn().slice(0, 120); }, 'a child sees what was read together', 8000)
      .ok(function () { var r = K.row(TITLE); return !U.hasClass(r, 'tap') && !r.querySelector('.chev, .r-chev') || 'the book is a way into the Library'; }, 'the book in hand is no door for a child')
      .tap('Words')
      .until(function () { return D.bar() === 'Words 3 words' && !!has('Ask me') || D.bar(); }, 'its words, and Ask me', 6000)
      .ok(function () { return !has('To Flashcards') || 'Flashcards is offered to a child'; }, 'no Flashcards, which is not a child\u2019s app here')
      .home();
    ST.sa.adult(t);
    t.until(function () { return !KOS.kids.on(); }, 'the profile is left');
    errs.check();
    end(t);
  });

  // ------------------------------------------------------------ under the page

  T('Under the page, only when wanted: off there is nothing; on, its portrait sits where the chapter\u2019s name begins, which moves aside; a word at a chapter\u2019s end and at the book\u2019s; one picture for the whole book; asleep at night; gone with Reading along', function (t) {
    var errs = K.noErrors(t), asks = 0, realGet = null;
    var ENDS = /^(End of the chapter\. Pip liked this one\.|A chapter done\. One more, says Pip\.|End of the chapter: Pip turns the page with you\.|Pip marks the chapter as read\.)$/;
    start(t, { kind: 'fox', name: 'Pip', out: true });
    story(t);
    chapter(t, 2)
      .ok(function () { return !shown(seat()) && !U.hasClass(el(), 'rd-with') || 'a seat without the switch'; }, 'off: nothing under the page')
      .ok(function () { var a = q('.rd-ch').getBoundingClientRect(), l = q('.rd-line').getBoundingClientRect(); return Math.abs(a.left - l.left) < 0.6 && foot() === 'Chapter Three' || a.left + ' ' + foot(); }, 'the chapter\u2019s name where it always is');
    chapter(t, 2, true).ok(function () { return foot() === 'Chapter Three' || foot(); }, 'and no word at the chapter\u2019s end');
    chapter(t, 2);
    K.set(t, { pet: { foot: true } });
    t.until(function () { return shown(seat()) && !!seat().querySelector('svg') || 'no portrait under the page'; }, 'on: it sits under the page', 8000)
      .ok(function () {
        var s = seat(), svg = s.querySelector('svg'), k = KOS.ui.panelRatio(), w = +svg.getAttribute('width') / k, hh = +svg.getAttribute('height') / k;
        if (parseFloat(svg.style.width) !== w || parseFloat(svg.style.height) !== hh) return 'shown at ' + svg.style.width + ' x ' + svg.style.height + ', not at its own ' + w + ' x ' + hh;
        // (its seat may be a whole pixel taller than it: the Kindle's browser drops the fraction of the seat's height on
        // its own, 63 x 69 in 63 x 70 there on 27 Dec 2026. The picture itself is shown dot for dot: the line above)
        return Math.abs(w - s.clientWidth) <= 0.5 && hh <= s.clientHeight + 0.6 && s.clientHeight - hh <= 1.1 || 'a picture of ' + w + ' x ' + hh + ' in a seat of ' + s.clientWidth + ' x ' + s.clientHeight;
      }, 'at its own size: no dot of it is scaled')
      .ok(function () {
        var s = seat().getBoundingClientRect(), l = q('.rd-line').getBoundingClientRect(), c = q('.rd-ch').getBoundingClientRect(), v = R().clip.getBoundingClientRect(), p = el().getBoundingClientRect();
        if (Math.abs((s.top + s.bottom) / 2 - (l.top + l.bottom) / 2) > 0.6) return 'its middle is ' + ((s.top + s.bottom) / 2 - (l.top + l.bottom) / 2) + ' off the line\u2019s';
        if (s.top < v.bottom - 0.5) return 'it lies ' + (v.bottom - s.top) + ' over the page';
        if (s.bottom > p.bottom - 2) return 'it ends ' + (p.bottom - s.bottom) + ' from the screen\u2019s edge';
        if (Math.abs(s.left - l.left) > 0.6) return 'it begins at ' + s.left + ', the line at ' + l.left;
        var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
        return Math.abs(c.left - s.right - 0.5 * rem) < 1 || 'the name begins ' + (c.left - s.right) + ' after it, not half a rem (' + 0.5 * rem + ')';
      }, 'its middle on the line\u2019s, under the page, inside the screen, the name a gap after it')
      .ok(function () { return foot() === 'Chapter Three' || foot(); }, 'in the middle of a chapter: the chapter\u2019s name')
      ['do']('count the pictures asked for', function () {
        realGet = KOS.get;
        KOS.get = function (path, cb, o) { if (path.indexOf('/api/pet/glance?w=') === 0) asks++; return realGet(path, cb, o); };
      })
      ['do']('turn', function () { R().turn(1); }).wait(300)
      ['do']('and back', function () { R().turn(-1); }).wait(300);
    chapter(t, 2, true)
      .until(function () { return /^The end\. Pip closes the book with you\.$/.test(foot()) || foot(); }, 'the book\u2019s last page: its word', 6000);
    chapter(t, 0, true)
      .until(function () { return ENDS.test(foot()) || foot(); }, 'the last page of chapter one: a word', 6000);
    chapter(t, 1, true)
      .until(function () { return ENDS.test(foot()) || foot(); }, 'of chapter two as well', 6000);
    chapter(t, 2)
      .until(function () { return foot() === 'Chapter Three' || foot(); }, 'a first page of several: the name again', 6000)
      .ok(function () { KOS.get = realGet; return asks === 0 || asks + ' pictures asked for while leafing'; }, 'its picture is asked for once, not at every page');
    // asleep at night
    shape(t, 'night, long unseen', function (v, now) { well(v, now); v.seen = v.touched = now - 3 * 3600000; }, '23:30');
    fresh(t);
    chapter(t, 1, true)
      .until(function () { return foot() === 'Pip fell asleep a while ago.' || foot(); }, 'at night it has fallen asleep over the chapter', 8000);
    shape(t, 'day again', function (v, now) { well(v, now); }, '12:00');
    fresh(t);
    // gone with Reading along, back with it; gone in Quiet
    K.set(t, { pet: { reader: false, foot: true } });
    t.until(function () { return !shown(seat()) && foot() === 'Chapter Two' || foot(); }, 'Reading along off: nothing under the page either', 6000);
    K.set(t, { pet: { reader: true, foot: true } });
    t.until(function () { return shown(seat()) && ENDS.test(foot()) || foot(); }, 'on: there again', 6000);
    K.set(t, { pet: { quiet: true } });
    t.until(function () { return !shown(seat()) && foot() === 'Chapter Two' || foot(); }, 'Quiet: gone', 6000);
    K.set(t, { pet: { quiet: false, foot: false } });
    t.until(function () { return !shown(seat()) || 'still seated'; }, 'and off again', 6000);
    errs.check();
    end(t);
  });

  // (Seen on the first picture of it, 27 Dec 2026: "End of the chapter. Pip
  // liked this …". The line kept 9.5 rem free for the right, whatever stood
  // there, and no test had asked whether the word was whole.)
  T('Under the page, the word is never cut: the long one where it fits, a short one in a narrow line, the chapter\u2019s name where neither does; with the longest name, large text and the time left beside it; and the name has all the room the right leaves', function (t) {
    var errs = K.noErrors(t), LONG = 'Bartholomew Featherstone', seen = {};
    function line() { return q('.rd-ch'); }
    function whole() { var l = line(); return l.scrollWidth <= l.clientWidth || 'cut: \u201c' + foot() + '\u201d is ' + l.scrollWidth + ' wide in ' + l.clientWidth; }
    function gap() {
      var l = line().getBoundingClientRect(), r = q('.rd-pg').getBoundingClientRect(), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
      return Math.abs(r.left - l.right - 1.2 * rem) <= 1.5 || 'the left ends ' + (r.left - l.right) + ' before the right, not 1.2 rem (' + 1.2 * rem + ')';
    }
    function kindOf(name, n, end) {
      var g = { name: name }, f = foot();
      return f === KOS.pet.words.chapter(g, n, end) ? 'long' : f === KOS.pet.words.chapter(g, n, end, true) ? 'short' : f === 'Chapter ' + ['One', 'Two', 'Three'][n] ? 'name' : '';
    }
    function ends(name, what, want) {
      U.each([0, 1, 2], function (n) {
        chapter(t, n, true)
          .until(function () { var k = kindOf(name, n, n === 2); return !!k || 'neither its word nor the name: ' + foot(); }, what + ', chapter ' + (n + 1) + ': a word of its own, or the name', 6000)
          .ok(whole, 'and whole')
          .ok(gap, 'the left has the room up to the right')
          .ok(function () { var k = kindOf(name, n, n === 2); seen[what + k] = true; return !want || k === want || 'the ' + k + ' one: ' + foot(); }, want ? 'the ' + want + ' one' : 'whichever fits');
      });
    }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    K.set(t, { pet: { foot: true } });
    story(t);
    t.until(function () { return shown(seat()) || 'no seat'; }, 'it sits under the page', 8000);
    ends('Pip', 'Pip, plain', 'long');
    chapter(t, 2).ok(function () { return foot() === 'Chapter Three' && whole() === true && gap() === true || foot() + ' ' + whole() + ' ' + gap(); }, 'inside a chapter the name, whole, up to the right');
    // the longest name there can be
    t.home();
    P.given(t, { kind: 'fox', name: LONG, out: true });
    fresh(t);
    story(t);
    ends(LONG, 'the longest name', '');
    // large text, and the time left beside it
    t.home();
    K.set(t, { textScale: 1.4 });
    t.step('the time left under the page', function (done) { KOS.kv('library').put('look', { foot: 'time' }, function () { done(); }); });
    story(t);
    t.ok(function () { return /left/.test(q('.rd-pg').textContent) || q('.rd-pg').textContent; }, 'the time left stands on the right');
    ends(LONG, 'the longest name, large', '');
    t.home();
    P.given(t, { kind: 'fox', name: 'Pip', out: true });
    fresh(t);
    story(t);
    ends('Pip', 'Pip, large', '');
    t.ok(function () {
      return seen['the longest name, largelong'] ? 'the longest name\u2019s long word fits a narrow line: nothing was tried' : seen['Pip, largeshort'] || seen['the longest name, largeshort'] || seen['the longest nameshort'] ? true : 'no short word was ever needed: ' + JSON.stringify(seen);
    }, 'a narrow line was met, and a short word used');
    // asleep, with the longest name
    t.home();
    P.given(t, { kind: 'fox', name: LONG, out: true });
    shape(t, 'night, long unseen', function (v, now) { well(v, now); v.seen = v.touched = now - 3 * 3600000; }, '23:30');
    fresh(t);
    story(t);
    chapter(t, 1, true)
      .until(function () { var f = foot(); return f === LONG + ' fell asleep a while ago.' || f === LONG + ' is asleep.' || f === 'Chapter Two' || f; }, 'asleep: said long, short or not at all', 8000)
      .ok(whole, 'and whole');
    errs.check();
    end(t);
  });

  T('Settings \u203a Companion: \u201cReading along\u201d and \u201cUnder the page\u201d; the second only where the first is on; Find knows the way', function (t) {
    var errs = K.noErrors(t);
    function sw(title) { var r = K.row(title); return r && r.querySelector('.switch'); }
    function on(title) { var s = sw(title); return !!s && /(^| )on( |$)/.test(s.className); }
    start(t, { kind: 'fox', name: 'Pip', out: true });
    t.launch('settings', { section: 'companion', only: true })
      .until(function () { return !!K.row('Reading along') && !!K.row('Under the page') || K.titles().join(','); }, 'both switches', 8000)
      .ok(function () { return on('Reading along') && !on('Under the page') || 'as found: ' + on('Reading along') + ' ' + on('Under the page'); }, 'reading along is on, under the page is off, as these tests set it')
      .see('In your books');
    K.pick(t, 'Under the page', function () { return sw('Under the page'); });
    t.until(function () { return KOS.settings.get('pet.foot') === true && on('Under the page') || 'not on'; }, 'on', 6000);
    K.pick(t, 'Reading along', function () { return sw('Reading along'); });
    t.until(function () { return KOS.settings.get('pet.reader') === false && !K.row('Under the page') || K.titles().join(','); }, 'reading along off: the second switch goes with it', 6000)
      .ok(function () { return KOS.pet.here('foot') === null && KOS.pet.here('reader') === null || 'it is still in books'; }, 'and it is in no book');
    K.pick(t, 'Reading along', function () { return sw('Reading along'); });
    t.until(function () { return !!K.row('Under the page') && on('Under the page') || K.titles().join(','); }, 'on again: under the page as it was left', 6000)
      .ok(function () { return !!KOS.pet.here('foot') || 'not under the page'; }, 'and it sits under the page again')
      .home()
      ['do']('Find', function () { KOS.shell.openFind(); })
      .type('$#view .page:last-child .search input', 'who is who')
      .see('Settings')
      .tap({ text: 'Companion', 'in': '#view .find-res, #overlay, #view' })
      .until(function () { return KOS.shell.current === 'settings' && D.bar() === 'Companion' || KOS.shell.current + ': ' + D.bar(); }, 'Find knows \u201cwho is who\u201d, and opens its page', 8000);
    errs.check();
    end(t);
  });
})();

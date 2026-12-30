/* Self-test: KindleOS's own book reader (ui/js/apps/reader.js, kernel/bookread).
 * The book is made by the kernel for the test (selftestBook in
 * kernel/selftest.go): nine chapters and notes, the fifth cut in pieces. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, ui = KOS.ui, MF = ST.mf;
  function seek(x) { return ST['find'](x); }
  var T = function (name, fn, o) { ST.test('Reader', name, fn, o); };
  var BOOK = 'documents/Self-test Book.epub', Q = '?path=' + encodeURIComponent(BOOK);

  function R() { return KOS.reader.page && KOS.reader.page.reader; }
  function at() { return R() ? R().at() : {}; }
  function el() { return KOS.reader.page.el; }
  function q(s) { return el().querySelector(s); }
  function line() { return ST.norm(q('.rd-pg').textContent); }
  function chapterName() { return ST.norm(q('.rd-ch').textContent); }
  // the line below leads back: "‹ Back" where the large text has no room for all of it
  function leadsBack() { var s = chapterName(); return s === '‹ Back to where you were' || KOS.settings.get("textScale") > 1 && s === "‹ Back" || s; }
  function menuOn() { return U.hasClass(el(), 'menu'); }
  // a tap on the page itself, as a finger's: x and y are shares of the screen
  function tapPage(t, x, y, what) {
    return t['do'](what || 'tap the page', function () {
      var r = el().getBoundingClientRect(), px = r.left + r.width * x, py = r.top + r.height * y;
      var on = document.elementFromPoint(px, py) || q('.rd-view');
      if (!el().contains(on)) throw new Error('something is over the page');
      var e = document.createEvent('MouseEvents');
      e.initMouseEvent('click', true, true, window, 1, px, py, px, py, false, false, false, false, 0, null);
      on.dispatchEvent(e);
    });
  }
  function swipe(t, dx, dy, what) {
    return t['do'](what, function () {
      var r = el().getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      function send(n, px, py) {
        var e = document.createEvent('HTMLEvents');
        e.initEvent(n, true, true);
        e.touches = n === 'touchend' ? [] : [{ clientX: px, clientY: py }];
        e.changedTouches = [{ clientX: px, clientY: py }];
        q('.rd-view').dispatchEvent(e);
      }
      send('touchstart', x, y);
      send('touchend', x + dx * r.width, y + dy * r.height);
    });
  }
  function tapEl(t, label, get) {
    return t.until(function () { return !!get(); }, label + ': it is there')['do'](label, function () { get().click(); });
  }
  // a finger on highlighted words: at a place where they are
  function tapMark(t, label) {
    return t.until(function () { return !!q('.rd-hl'); }, label + ': it is there')['do'](label, function () {
      var v = el().getBoundingClientRect(), l = el().querySelectorAll('.rd-hl');
      for (var y = 0.2; y < 0.95; y += 0.01) for (var x = 0.32; x < 0.7; x += 0.03) {
        var px = v.left + v.width * x, py = v.top + v.height * y, on = document.elementFromPoint(px, py);
        for (var i = 0; i < l.length; i++) if (l[i].contains(on)) {
          var e = document.createEvent('MouseEvents');
          e.initMouseEvent('click', true, true, window, 1, px, py, px, py, false, false, false, false, 0, null);
          return void on.dispatchEvent(e);
        }
      }
      throw new Error('no highlighted word a finger could reach');
    });
  }
  // a Kindle that takes its time: each part of the book comes `ms` late
  var realGet = KOS.get;
  function slow(ms) {
    KOS.get = !ms ? realGet : function (p, cb, o) {
      if (!/book\/part/.test(p)) return realGet.call(KOS, p, cb, o);
      setTimeout(function () { realGet.call(KOS, p, cb, o); }, ms);
    };
  }
  function fresh(t, how) { // how it is read: pages turn, or 'finger'
    MF.scrolling(t, how || 'pages');
    // a book a failed test left open keeps its place when it closes: close it first
    t['do']('Home', function () { slow(0); KOS.shell.home(); });
    MF.kvDel(t, 'library', 'places');
    MF.kvDel(t, 'library', 'look');
    return t.step('no hint', function (done) { KOS.kv('library').put('readerHint', true, function () { done(); }); });
  }
  function openIt(t) {
    return t.launch('library')
      .tap('Self-test Book')
      .until(function () { return at().pages > 0 && !!el().parentNode; }, 'the book opens', 15000);
  }
  function where(t, part, page, what) {
    return t.until(function () { var a = at(); return a.part === part && (page === null || a.page === page) || 'part ' + a.part + ', page ' + a.page; }, what, 15000);
  }

  // Every page of a laid-out part: all its lines are on one page and only one,
  // none is cut, and the breaks are where a printer would put them.
  function breaks() {
    var f = R().flow(), L = f.m.lines, B = f.m.blocks, P = f.pages, H = R().height(), n = 0;
    for (var i = 0; i < P.length; i++) {
      var g = P[i], end = P[i + 1] ? P[i + 1].line : L.length;
      if (end === g.line) continue; // a piece of something taller than the page
      if (g.h > H) return 'page ' + (i + 1) + ' is taller than the screen';
      for (var k = g.line; k < end; k++) {
        n++;
        if (L[k].top < g.off - 1 || L[k].low > g.off + g.h + 1.5) return 'page ' + (i + 1) + ' cuts a line';
      }
      for (k = g.line + 1; k < end; k++) if (L[k].at === 0 && B[L[k].block].fresh && !B[L[k].block - 1].head) return 'a chapter begins in the middle of page ' + (i + 1);
      if (end < L.length && L[end].top < g.off + g.h - 1) return 'page ' + (i + 1) + ' shows the top of the next page’s first line';
      if (end < L.length) {
        var b = B[L[end].block];
        if (B[L[end - 1].block].head) return 'a heading is last on page ' + (i + 1);
        if (B[L[end - 1].block].keep) return 'a picture is without its caption on page ' + (i + 1);
        if (b.fresh && L[end].at > 0 && L[end].at === end - b.from && b.from === g.line && b.n < 6) return 'a title is cut on page ' + (i + 1);
        if (L[end].at === 1 && b.n > 1) return 'page ' + (i + 1) + ' ends with one line of a paragraph';
        if (L[end].at === b.n - 1 && b.n > 3) return 'page ' + (i + 2) + ' begins with the last line of a paragraph';
      }
    }
    return n === L.length || n + ' of ' + L.length + ' lines are on a page';
  }

  T('The kernel’s half: the book, its parts and its picture', function (t) {
    var book = null;
    t.api('GET', '/api/book' + Q, null, function (d) {
      book = d;
      if (d.title !== 'Self-test Book' || d.author !== 'KindleOS' || d.lang !== 'en') return JSON.stringify(d).slice(0, 200);
      if (d.parts.length < 11) return d.parts.length + ' parts';
      return d.toc.length === 12 && d.toc[0].title === 'Chapter 1' && d.toc[3].title === 'The middle' && d.toc[3].level === 1 || JSON.stringify(d.toc);
    })
      .step('every part comes, and is clean', function (done) {
        var i = 0;
        (function next() {
          if (i === book.parts.length) return done();
          KOS.get('/api/book/part' + Q + '&n=' + i, function (e, d) {
            if (e || !d.html) return done('part ' + i + ': ' + (e ? e.message : 'empty'));
            if (/<script|<style|onclick|style=/.test(d.html)) return done('part ' + i + ' isn’t clean');
            i++;
            next();
          });
        })();
      })
      .api('GET', '/api/book/part' + Q + '&n=99', null, function (d, s) { return s === 404; })
      .api('GET', '/api/book?path=' + encodeURIComponent('documents/Self-test Guide.pdf'), null, function (d, s) { return s === 423 && /locked|password/.test(d.error) || s + JSON.stringify(d); })
      .step('the picture', function (done) {
        var m = new Image();
        m.onload = function () { done(m.naturalWidth === 536 ? null : m.naturalWidth + ' wide'); };
        m.onerror = function () { done('it doesn’t come'); };
        m.src = KOS.url('/api/book/image' + Q + '&f=pic.png');
      });
  });

  T('A book opens; taps, swipes and keys turn its pages', function (t) {
    fresh(t);
    openIt(t);
    where(t, 0, 0, 'on its first page')
      .ok(function () { return document.body.className.indexOf('no-silk') >= 0 && Math.abs(el().offsetHeight - document.getElementById('os').offsetHeight) < 2; }, 'with the whole screen')
      .ok(function () { return chapterName() === 'Chapter 1' && /^1 of \d+ · 0%$/.test(line()) || chapterName() + ' | ' + line(); }, 'the line below says where')
      .ok(breaks, 'every line on one page, no bad breaks');
    tapPage(t, 0.75, 0.5, 'tap the right');
    where(t, 0, 1, 'the next page');
    tapPage(t, 0.1, 0.5, 'tap the left');
    where(t, 0, 0, 'back again');
    tapPage(t, 0.1, 0.5, 'tap the left on the first page')
      .toast('This is the first page');
    swipe(t, -0.3, 0, 'swipe left');
    where(t, 0, 1, 'the next page');
    swipe(t, 0.3, 0, 'swipe right');
    where(t, 0, 0, 'the page before');
    swipe(t, 0, -0.3, 'swipe up');
    where(t, 0, 1, 'the next page');
    swipe(t, 0, 0.3, 'swipe down');
    where(t, 0, 0, 'the page before')
      ['do']('the right arrow key', function () { var e = document.createEvent('HTMLEvents'); e.initEvent('keydown', true, true); e.keyCode = 39; document.dispatchEvent(e); });
    where(t, 0, 1, 'the next page')
      // over the end of a chapter and back
      .until(function () { return R().ready(1); }, 'the next chapter is laid out ahead of time', 8000)
      ['do']('to the last page of the chapter', function () { while (at().page < at().pages - 1) R().turn(1); });
    tapPage(t, 0.75, 0.5, 'turn over the end of the chapter');
    where(t, 1, 0, 'chapter 2 begins')
      .ok(function () { return chapterName() === 'Chapter 2' || chapterName(); }, 'and the line below says so');
    tapPage(t, 0.1, 0.5, 'and back');
    t.until(function () { var a = at(); return a.part === 0 && a.page === a.pages - 1; }, 'the last page of chapter 1');
  });

  T('Pages are cut well in every chapter, size and font', function (t) {
    fresh(t);
    openIt(t);
    t.step('every chapter to the end of the book', function (done) {
      var bad = null;
      (function next() {
        if (typeof (bad = breaks()) === 'string') return done('part ' + at().part + ': ' + bad);
        var a = at();
        if (a.part === a.parts - 1) return done();
        if (!R().ready(a.part + 1)) return setTimeout(next, 120);
        while (at().part === a.part) R().turn(1);
        setTimeout(next, 0);
      })();
    })
      ['do']('to its very end', function () { while (at().page < at().pages - 1) R().turn(1); })
      .ok(function () { return at().pct === 100 && /100%$/.test(line()) || line(); }, '100%');
    tapPage(t, 0.75, 0.5, 'one more')
      .toast('The end of the book');
    // the text's settings, on a page in the long chapter
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Chapter 5')
      .until(function () { return at().part >= 4 && !!el().parentNode && (chapterName() === 'Chapter 5' || chapterName()); }, 'chapter 5', 15000)
      ['do']('some pages in', function () { for (var i = 0; i < 6; i++) R().turn(1); });
    var place = null, pages = 0;
    t['do']('remember the place', function () { place = JSON.stringify(at().place); pages = at().pages; });
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Text')
      .see('Size').see('Font').see('Lines').see('Margins').see('Right edge');
    function same(what, more) {
      return t.until(function () { return more(at().pages) || at().pages + ' pages, were ' + pages; }, what)
        .ok(breaks, what + ': cut well')
        .ok(function () { return JSON.stringify(at().place) === place || JSON.stringify(at().place) + ' was ' + place; }, 'still at the same place');
    }
    t.tap('More');
    same('larger text, more pages', function (n) { return n > pages; });
    t.tap('Less').tap('Less');
    same('smaller text, fewer pages', function (n) { return n < pages; });
    t.tap('Ember');
    same('another font', function () { return /Ember/.test(q('.rd-flow').style.fontFamily) || /Ember/.test(R().flow().el.style.fontFamily); });
    t.tap('Palatino');
    same('and another', function () { return /Palatino/.test(R().flow().el.style.fontFamily); });
    t.tap('Bookerly').tap('Tight');
    same('lines closer', function (n) { return n < pages; });
    t.tap('Ragged')
      .until(function () { return !U.hasClass(R().flow().el, 'just'); }, 'the right edge ragged');
    same('ragged', function () { return true; });
    t.tap('Even')
      .until(function () { return U.hasClass(R().flow().el, 'just'); }, 'and even again')
      .kv('library', 'look', function (v) { return v && v.font === 'book' && v.justify === true && v.size < 1.2 || JSON.stringify(v); })
      ['do']('close the sheet', function () { ui.closeTopOverlay(); });
    MF.kvDel(t, 'library', 'look');
  }, { timeout: 240000 });

  T('The menu, the contents, chapters before and after', function (t) {
    fresh(t);
    openIt(t);
    tapPage(t, 0.5, 0.05, 'tap the top')
      .until(menuOn, 'the menu')
      .ok(function () { return ST.norm(q('.rd-ft').textContent) === 'Chapter 1' && /^Page 1 of \d+ · 0% of the book$/.test(ST.norm(q('.rd-foot .small').textContent)) || q('.rd-foot').textContent; }, 'where we are')
      .ok(function () { return !!seek('Next chapter') && !seek('Previous chapter'); }, 'only a next chapter')
      .ok(function () { // no line of the page is cut by the menu
        var r = R(), f = r.flow(), y0 = q('.rd-clip').getBoundingClientRect().top - f.pages[0].off, h = el().querySelectorAll('.rd-hide'), a = h[0].getBoundingClientRect().bottom, b = h[1].getBoundingClientRect().top;
        for (var i = 0; i < f.pages[1].line; i++) { var l = f.m.lines[i]; if ((l.top + y0 < a - 1 && l.low + y0 > a + 1) || (l.top + y0 < b - 1 && l.low + y0 > b + 1)) return 'line ' + (i + 1) + ' is cut'; }
        return true;
      }, 'no line shows by half beside the menu')
      .tap('Next chapter');
    where(t, 1, 0, 'chapter 2')
      .tap('Next chapter');
    where(t, 2, 0, 'chapter 3')
      .tap('Next chapter')
      .until(function () { return at().part === 2 && at().page > 0 && ST.norm(q('.rd-ft').textContent) === 'The middle'; }, 'the middle of chapter 3')
      .tap('Previous chapter');
    where(t, 2, 0, 'the beginning of chapter 3');
    tapPage(t, 0.5, 0.5, 'tap the page')
      .until(function () { return !menuOn(); }, 'the menu closes, and the page stays');
    where(t, 2, 0, 'the same page');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return MF.title() === 'Contents' && document.body.className.indexOf('no-silk') < 0; }, 'the contents, with the bottom bar')
      .ok(function () {
        var now = ST.layer().querySelector('.rd-now');
        return now && /^Chapter 3/.test(ST.norm(now.textContent)) || 'the chapter we are in isn’t marked';
      }, 'the chapter we are in is marked')
      .tap('Late in the long one')
      .until(function () { return el().parentNode && at().part > 4 && chapterName() === 'Late in the long one'; }, 'a heading in the last piece of a long chapter', 15000)
      .ok(function () { return !menuOn(); }, 'without the menu');
    // Notes, by the last line of the contents; then nothing after it
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents');
    tapEl(t, 'the book’s Notes, not the app', function () { var r = ST.layer().querySelectorAll('.list .row'); return MF.title() === 'Contents' && r[r.length - 1]; })
      .until(function () { return chapterName() === 'Notes'; }, 'Notes', 15000);
    tapPage(t, 0.5, 0.05, 'the menu')
      .ok(function () { return !seek('Next chapter') && !!seek('Previous chapter'); }, 'no chapter after the last')
      .tap('Back')
      .until(function () { return /^Library/.test(MF.title()) && document.body.className.indexOf('no-silk') < 0; }, 'Back is the Library, with the bottom bar');
  });

  // holding a word of the page
  var word = '';
  function hold(t, what, x, y) { // at a point of the page: a finger that stays 0.7 s
    return t.step('hold ' + what, function (done) {
      var v = q('.rd-view'), p = typeof x === 'function' ? x() : { x: x, y: y };
      function m(type) { var e = document.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, window, 1, p.x, p.y, p.x, p.y, false, false, false, false, 0, null); v.dispatchEvent(e); }
      ST.lastAction = Date.now();
      m('mousedown');
      setTimeout(function () { m('mouseup'); m('click'); setTimeout(done, 250); }, 700);
    });
  }
  // the middle of a long word on this page
  function longWord() {
    var c = q('.rd-clip').getBoundingClientRect(), w = document.createTreeWalker(R().flow().el, NodeFilter.SHOW_TEXT, null, false), n, r = document.createRange();
    while ((n = w.nextNode())) {
      var re = /\b[a-z]{6,}\b/g, m;
      while ((m = re.exec(n.nodeValue))) {
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        var b = r.getClientRects();
        if (b.length === 1 && b[0].top > c.top + 20 && b[0].bottom < c.bottom - 20) { word = m[0]; return { x: (b[0].left + b[0].right) / 2, y: (b[0].top + b[0].bottom) / 2 }; }
      }
    }
    return { x: 0, y: 0 };
  }

  // (Found with the Companion's pages, 27 Dec 2026: off the screen the browser
  // forgets how far a page was scrolled, and the book stood at the top of the
  // chapter when the page over it was closed. No test had gone Back from one.)
  T('By finger: another page over the book, and Back: the book is where it was', function (t) {
    var was = 0;
    fresh(t, 'finger');
    openIt(t)
      .until(function () { return R().scrolls() && R().ready(1) || 'not laid out yet'; }, 'it scrolls, and the next part lies under it', 15000)
      ['do']('two screens down', function () { R().clip.scrollTop = Math.round(R().height() * 2.3); })
      .wait(600)
      ['do']('where', function () { was = R().clip.scrollTop; })
      .ok(function () { return was > R().height() || 'only at ' + was; }, 'well into the chapter');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return !!seek('Chapter 5'); }, 'the contents, over the book', 8000)
      .back()
      .until(function () { return !!el().parentNode && Math.abs(R().clip.scrollTop - was) <= 1 || 'at ' + R().clip.scrollTop + ', it was at ' + was; }, 'Back: the same lines on the screen', 6000)
      .wait(700)
      .ok(function () { return Math.abs(R().clip.scrollTop - was) <= 1 || 'it moved afterwards, to ' + R().clip.scrollTop; }, 'and they stay');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Bookmarks')
      .back()
      .until(function () { return !!el().parentNode && Math.abs(R().clip.scrollTop - was) <= 1 || 'at ' + R().clip.scrollTop + ', it was at ' + was; }, 'and from another tab of it too', 6000);
    fresh(t);
  });

  // (Seen on the Kindle, 30 Dec 2026: half a second after a scroll the reader looks at the chapters
  // beside the page. With Contents over the book by then every height was 0, the next chapter's
  // place too, and back in the book it jumped on by a whole chapter.)
  T('By finger: Contents opened right after a scroll, and Back: the book is where it was', function (t) {
    var was = 0;
    fresh(t, 'finger');
    openIt(t).until(function () { return R().scrolls() && R().ready(1) || 'not laid out yet'; }, 'it scrolls, and the next part lies under it', 15000);
    tapPage(t, 0.5, 0.05, 'the menu')
      .until(function () { return !!ST.find('Contents'); }, 'the menu is open', 5000)
      ['do']('two screens down, and Contents a moment later', function () {
        var b = ST.find('Contents');
        was = R().clip.scrollTop = Math.round(R().height() * 2.3);
        setTimeout(function () { ST.press ? ST.press(b) : b.click(); }, 300);
      })
      .until(function () { return !!seek('Chapter 5'); }, 'the contents, over the book', 8000)
      .wait(1500)
      .back()
      .until(function () { return !!el().parentNode; }, 'back in the book', 6000)
      .wait(1500)
      .ok(function () { return Math.abs(R().clip.scrollTop - was) <= 1 && at().part === 0 || 'at ' + R().clip.scrollTop + ' in part ' + at().part + ', it was at ' + was; }, 'the same lines on the screen');
    fresh(t);
  });

  T('By finger: closed from Contents (Home), it opens again where it was, and the Library says how far', function (t) {
    var was = 0, saved = null;
    function place(d) { for (var k in d) if (d.hasOwnProperty(k)) return d[k]; return null; }
    fresh(t, 'finger');
    openIt(t)['do']('to the third chapter', function () { R().go(2, function () { return 0; }); })
      .until(function () { return at().part === 2 && R().ready(1) && R().ready(3) || JSON.stringify(at()); }, 'there, with the chapters beside it', 15000)
      ['do']('a screen and a half down', function () { R().clip.scrollTop += Math.round(R().height() * 1.5); })
      .wait(2600)
      ['do']('where', function () { was = R().into(); })
      .api('GET', '/api/kv/library/places', null, function (d) { saved = place(d); return !!saved && saved.p === 2 && saved.pct > 0 || JSON.stringify(d); });
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return !!seek('Chapter 5'); }, 'the contents, over the book', 8000)
      .home().wait(900)
      .api('GET', '/api/kv/library/places', null, function (d) {
        var x = place(d);
        return !!x && x.p === saved.p && x.b === saved.b && Math.abs(x.f - saved.f) < 0.01 && Math.abs(x.pct - saved.pct) <= 0.2 || JSON.stringify(x) + ', it was ' + JSON.stringify(saved);
      });
    openIt(t).until(function () { return at().part === 2 && Math.abs(R().into() - was) < 60 || 'part ' + at().part + ', ' + R().into() + ' into it; it was ' + was; }, 'opened again: the same lines', 9000);
    fresh(t);
  });

  // (Found with the Companion's pages, 27 Dec 2026: the chapter fetched ahead
  // arrived while another page lay over the book, was measured there, where
  // nothing has a size, and was one empty page afterwards.)
  T('A chapter that arrives while another page lies over the book is laid out when the book is back', function (t) {
    fresh(t);
    openIt(t);
    ST.kit.fake(t, '/api/book/part', null, undefined, 1500);
    t['do']('to the third chapter', function () { R().go(2, function () { return 0; }); })
      .until(function () { return at().part === 2 && at().pages > 0 || JSON.stringify(at()); }, 'there', 15000);
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return !!seek('Chapter 5'); }, 'the contents, over the book', 8000)
      .ok(function () { return !R().ready(3) || 'the next chapter was there already: nothing was tried'; }, 'the next chapter is still on its way')
      .wait(2600)
      .back()
      .until(function () { return !!el().parentNode && R().ready(3) || 'not laid out'; }, 'back in the book, the next chapter is laid out', 8000);
    ST.kit.unfake(t);
    t['do']('into the next chapter', function () { R().go(3, function () { return 0; }); })
      .until(function () { return at().part === 3 && at().pages > 0 || JSON.stringify(at()); }, 'there', 15000)
      .ok(function () { var f = R().flow(); return f.m.lines.length > 5 && f.pages.length >= 1 && f.el.offsetHeight > 100 || f.m.lines.length + ' lines, ' + f.el.offsetHeight + ' high'; }, 'with all its lines')
      .ok(breaks, 'and cut into pages as ever');
    fresh(t);
  });

  T('By finger: the chapters before and after arrive while another page lies over the book; back, the same lines are on the screen', function (t) {
    var was = 0;
    fresh(t, 'finger');
    openIt(t);
    ST.kit.fake(t, '/api/book/part', null, undefined, 2500);
    t['do']('to the fourth chapter', function () { R().go(3, function () { return 0; }); })
      .until(function () { return at().part === 3 && at().pages > 0 || JSON.stringify(at()); }, 'there', 15000)
      ['do']('a screen and a half down', function () { R().clip.scrollTop += Math.round(R().height() * 1.5); })
      .wait(500)
      ['do']('where', function () { was = R().into(); })
      .ok(function () { return was > R().height() && at().part === 3 || was + ' in part ' + at().part; }, 'well into it');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return !!seek('Chapter 5'); }, 'the contents, over the book', 8000)
      .ok(function () { return !R().ready(2) && !R().ready(4) || 'the chapters beside it were there already: nothing was tried'; }, 'the chapters beside it are still on their way')
      .wait(4200)
      .back()
      .until(function () { return !!el().parentNode && R().ready(2) && R().ready(4) || 'not laid out: ' + R().ready(2) + ' ' + R().ready(4); }, 'back in the book, both are laid out', 8000)
      .wait(900)
      .ok(function () { return at().part === 3 && Math.abs(R().into() - was) <= 2 || 'part ' + at().part + ', ' + R().into() + ' into it; it was ' + was; }, 'the same lines on the screen: the chapter laid above did not move the page')
      .ok(function () { var f = R().flow(); return f.y > 100 || 'the chapter before is not above this one (y ' + f.y + ')'; }, 'and the chapter before lies above it');
    ST.kit.unfake(t);
    fresh(t);
  });

  T('Following the finger: from one chapter into the next, and the place kept', function (t) {
    fresh(t, 'finger');
    openIt(t);
    function clip() { return R().clip; }
    function firstWhole() { // the first line that can be read whole: {text's place, how far from the top}
      var f = R().flow(), l = f.m.lines, y = R().into();
      for (var i = 0; i < l.length; i++) if (l[i].top >= y - 2) return { i: i, d: l[i].top - y };
      return { i: -1, d: 0 };
    }
    function drag(from, to) {
      return t.step('the finger draws the page from ' + from + ' to ' + to, function (done) {
        var v = q('.rd-view'), b = v.getBoundingClientRect(), x = b.left + b.width / 2, k = 0;
        function m(type, f) { var e = document.createEvent('MouseEvents'), y = b.top + b.height * f; e.initMouseEvent(type, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null); clip().dispatchEvent(e); }
        m('mousedown', from);
        (function next() { if (++k > 8) { m('mouseup', to); m('click', to); return setTimeout(done, 400); } m('mousemove', from + (to - from) * k / 8); setTimeout(next, 60); })();
      });
    }
    var was = 0, seenAt = null, mark = null;
    t.ok(function () { return R().scrolls() && clip().scrollTop === 0 && at().page === 0; }, 'it scrolls, from the top')
      .until(function () { return R().ready(1) && clip().scrollHeight > R().flow().el.offsetHeight + 200 || clip().scrollHeight + ' high'; }, 'the next part lies under this one', 15000);
    drag(0.8, 0.4);
    t.ok(function () { var y = R().into(), hh = q('.rd-view').offsetHeight; return Math.abs(y - hh * 0.4) < 14 || 'moved ' + y; }, 'as far as the finger')
      .ok(function () { return !menuOn() && at().part === 0; }, 'no page turned, no menu');
    tapPage(t, 0.9, 0.5, 'the right: on by a screen');
    t.ok(function () { var w = firstWhole(); return Math.abs(w.d) <= 2 || 'the first line is ' + w.d + ' px off'; }, 'a whole line at the top')
      ['do']('where', function () { was = R().into(); });
    tapPage(t, 0.1, 0.5, 'the left: back');
    t.ok(function () { return R().into() < was && Math.abs(firstWhole().d) <= 2 || R().into() + ' of ' + was; }, 'a screen back')
      // over the end of the part, seamlessly
      ['do']('to the end of the part', function () { clip().scrollTop = R().flow().el.offsetHeight - R().height() * 0.2; })
      .until(function () { return at().part === 1 || 'part ' + at().part; }, 'the next part is under way')
      ['do']('what is on the screen', function () { seenAt = R().flow().el.querySelector('h1,h2,p').getBoundingClientRect().top; })
      .until(function () { return R().ready(2) || 'part 3 isn’t laid out'; }, 'the part after it is laid out', 15000)
      .wait(700)
      .ok(function () { var y = R().flow().el.querySelector('h1,h2,p').getBoundingClientRect().top; return Math.abs(y - seenAt) < 1.5 || 'jumped ' + (y - seenAt) + ' px'; }, 'and nothing on the screen moved');
    drag(0.3, 0.9);
    t.until(function () { return at().part === 0 || 'part ' + at().part; }, 'drawn back into the part before');
    // a chapter, a bookmark, the size of the text, and the place kept
    tapPage(t, 0.5, 0.05, 'the menu');
    t.tap('Contents').tap('The middle')
      .until(function () { var f = R().flow(), a = f && f.el.querySelector('[id="b-mid"]'); return at().part === 2 && !!a && Math.abs(a.getBoundingClientRect().top - clip().getBoundingClientRect().top) < 12 || 'part ' + at().part; }, 'the heading at the top of the screen', 15000);
    MF.kvDel(t, 'library', 'marks');
    tapPage(t, 0.5, 0.05, 'the menu');
    t.tap('Bookmark this page').ok(function () { return q('.rd-mark').offsetHeight > 0; }, 'the ribbon');
    tapPage(t, 0.5, 0.5, 'close the menu');
    drag(0.9, 0.2);
    // over the chapter's end: the page goes with the finger, although the
    // chapter above is taken away meanwhile (it jumped back by 1,700 px)
    var mid = 0;
    function heading() { return document.querySelector('[id="b-mid"]').getBoundingClientRect().top; }
    function saved() { return (KOS.kv('library').peek('places', {}) || {})[BOOK] || {}; }
    function sameMark() { var s = saved(); return s.p === mark.p && s.b === mark.b; }
    t.until(function () { return R().ready(3) && clip().scrollHeight > clip().scrollTop + clip().offsetHeight * 1.8 || clip().scrollHeight + ' high'; }, 'the next chapter lies under this one', 15000)
      ['do']('where the heading is', function () { mid = heading(); });
    drag(0.9, 0.2);
    t.wait(700).ok(function () { var up = mid - heading(), hh = q('.rd-view').offsetHeight; return Math.abs(up - hh * 0.7) < 14 || 'went ' + Math.round(up) + ' of ' + Math.round(hh * 0.7) + ' px'; }, 'as far as the finger, over the chapter’s end');
    t.until(function () { return q('.rd-mark').offsetHeight === 0; }, 'scrolled away from it: no ribbon')
      // (the first line on the screen is the chapter's before, although more of the next one shows)
      // (in one move, measured, from either side: with the Kindle's wider letters the finger had already
      // gone over this edge, 29 px into the next chapter, and nothing was left above it: 29 Dec 2026)
      ['do']('to where the next chapter begins', function () {
        var l = clip().querySelectorAll('.rd-flow'), y = R().flow().el.offsetTop, next = 0;
        for (var i = 0; i < l.length; i++) if (l[i].style.visibility !== 'hidden' && l[i].offsetTop > y && (!next || l[i].offsetTop < next)) next = l[i].offsetTop;
        clip().scrollTop = (at().part === 3 ? y : next) - Math.round(clip().offsetHeight * 0.3);
      })
      .until(function () { return at().part === 3 || JSON.stringify(at()); }, 'the next chapter is under way', 15000).wait(700)
      ['do']('where', function () { mid = heading(); })
      .ok(function () { return at().part === 3 && R().into() < -40 || JSON.stringify([at(), R().into()]); }, 'the last lines of a chapter above the next one')
      .back()
      .kv('library', 'places', function (v) { mark = v && v[BOOK]; return mark && mark.p === 2 && mark.b > 0 || JSON.stringify(mark); });
    t.launch('library').tap(/^Continue reading/)
      .until(function () { return at().pages > 0 && !!document.querySelector('[id="b-mid"]') && Math.abs(heading() - mid) < 0.06 * clip().offsetHeight || JSON.stringify([at(), mark, mid]); }, 'the very same line at the top', 15000)
      .wait(700).ok(function () { return sameMark() && Math.abs(heading() - mid) < 0.06 * clip().offsetHeight || JSON.stringify([saved(), mark, mid, heading()]); }, 'and it stays there')
      .step('larger text', function (done) { KOS.kv('library').put('look', { size: 1.5 }, function () { done(); }); })
      .back()
      .launch('library').tap(/^Continue reading/)
      .until(function () { return at().pages > 0 && R().ready(2); }, 'open again', 15000).wait(900)
      .ok(function () { return sameMark() || JSON.stringify([saved(), mark, at()]); }, 'the same paragraph in larger text');
    MF.scrolling(t, 'pages');
    t.do('shown again', function () { KOS.reader.page.refreshPager(); })
      .until(function () { var a = at(); return !R().scrolls() && a.pages > 0 && a.place.b === mark.b && breaks() === true || JSON.stringify([a, breaks()]); }, 'pages turn now, at the same paragraph')
      .ok(function () { return clip().scrollTop === 0; }, 'nothing scrolled');
    MF.kvDel(t, 'library', 'marks');
  });

  T('Bookmarks: a page kept, its ribbon, the list, gone and back again', function (t) {
    fresh(t);
    MF.kvDel(t, 'library', 'marks');
    openIt(t);
    function ribbon() { return q('.rd-mark').offsetHeight > 0; }
    var kept = null;
    t.ok(function () { return !ribbon(); }, 'no ribbon');
    tapPage(t, 0.9, 0.5, 'page 2');
    where(t, 0, 1, 'page 2');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Bookmark this page')
      .toast('Bookmarked')
      .ok(function () { return menuOn() && ribbon() && !!seek('Remove the bookmark'); }, 'the ribbon, and the menu is still there')
      .kv('library', 'marks', function (v) { kept = v && v[BOOK] && v[BOOK][0]; return kept && v[BOOK].length === 1 && kept.p === 0 && kept.text.length > 10 && kept.name === 'Chapter 1' || JSON.stringify(v); });
    tapPage(t, 0.5, 0.5, 'close the menu');
    tapPage(t, 0.9, 0.5, 'page 3')
      .ok(function () { return !ribbon(); }, 'none on the next page');
    tapPage(t, 0.1, 0.5, 'back')
      .until(ribbon, 'it is there again');
    t['do']('larger text', function () { KOS.kv('library').put('look', { size: 1.8, font: 'book', line: 1.5, side: 2, justify: null }); })
      .back();
    openIt(t);
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Bookmarks')
      .until(function () { return MF.title() === 'Bookmarks'; }, 'the list');
    tapEl(t, 'the bookmark', function () { return ST.layer().querySelector('.list .row'); })
      .until(function () { return el().parentNode && ribbon() && at().part === 0; }, 'opens its page, also with larger text', 15000);
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents')
      .until(function () { return MF.title() === 'Bookmarks'; }, 'the list, where it was left')
      .tap('Remove this bookmark')
      .toast('Bookmark removed')
      .see('No bookmarks')
      .tap({ text: 'Undo', 'in': '#toast' })
      .until(function () { return !!seek('Remove this bookmark'); }, 'Undo brings it back')
      .tap('Remove this bookmark')
      .back()
      .until(function () { return el().parentNode && !ribbon(); }, 'and the page has none')
      .tap('Bookmark this page').toast('Bookmarked')
      .tap('Remove the bookmark').toast('Bookmark removed')
      .kv('library', 'marks', function (v) { return !v || !v[BOOK] || JSON.stringify(v); });
  });

  T('Highlights: words kept, a note on them, one grown over another, the list, the Highlights app and back, gone and undone', function (t) {
    fresh(t);
    MF.kvDel(t, 'library', 'highs');
    MF.kvPut(t, 'notes', 'items', []);
    openIt(t);
    var W = ST.words, one = null;
    function marks() { var l = el().querySelectorAll('.rd-hl'), out = ''; for (var i = 0; i < l.length; i++) out += l[i].textContent; return ST.norm(out); }
    function words() { return R().flow().el.textContent.replace(/\u00AD/g, ''); }
    function saved(f, what) { return t.kv('library', 'highs', function (v) { var b = v && v[BOOK]; return f(b ? b.l : [], b) || JSON.stringify(v); }, what); }
    tapPage(t, 0.9, 0.5, 'page 2');
    where(t, 0, 1, 'page 2');
    // the first words of the page, from one to the other
    var a = '', z = '', para = null;
    t.ok(function () {
      var r = el().getBoundingClientRect(), c = q('.rd-clip').getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, c.top + c.height * 0.4), l = [];
      n.textContent.replace(/[A-Za-z]{5,}/g, function (w) { if (n.textContent.split(w).length === 2) l.push(w); });
      a = l[0]; z = l[2]; para = n;
      return !!z || 'only ' + l.join();
    }, 'words to hold');
    function hold1(what, to, first) { // first: the first word (in giant letters the last one is on the next page)
      return t.step(what, function (done) {
        W.hold({ step: function (n, f) { f(done); return t; } }, function () { return para; }, to || first ? a : z, to ? { to: z } : {});
      });
    }
    hold1('hold a word')
      .until(function () { return W.head() === z || '“' + W.head() + '”, not “' + z + '”'; }, 'its panel')
      .tap('Highlight').toast('Highlighted')
      .ok(function () { return marks() === z || marks(); }, 'it is marked in the text');
    saved(function (l, b) { one = l[0]; return l.length === 1 && one.text === z && one.p === 0 && one.name === 'Chapter 1' && b.title === 'Self-test Book' && b.author === 'KindleOS'; });
    t.ok(function () { return words().length > one.u && R().flow().el.textContent.substr(one.u, one.n) === z; }, 'its place is right to the letter');
    // a longer one over it: one highlight of both
    hold1('hold a word and draw on over the other', true)
      .until(function () { return !!W.pop(); }, 'the panel')
      .tap('Highlight').toast('Highlighted')
      .tap({ text: 'Note', 'in': '#toast' })
      .ok(function () { return ST.layer().querySelector('textarea').getAttribute('placeholder') === 'Your note'; }, 'an empty box for the note')['do']('write', function () { ST.layer().querySelector('textarea').value = 'Of the self-test'; })
      .tap('Keep')
      .ok(function () { var m = marks(); return m.indexOf(a) === 0 && m.slice(-z.length) === z && m.split(z).length === 2 && !!q('.rd-hl.noted') || m; }, 'both marked as one, with the sign of a note');
    saved(function (l) { one = l[0]; return l.length === 1 && one.note === 'Of the self-test' && one.text.indexOf(a) === 0 && one.text.slice(-z.length) === z; });
    // a tap on it opens what can be done with it; so does holding a word of it
    tapMark(t, 'tap the marked words')
      .see('Change the note').see('Of the self-test')
      .back().noOverlay();
    // near the page's side the short one's menu opens too, instead of a turn
    t['do']('tap it at its very side', function () {
      var m = q('.rd-hl'), r = m.getClientRects()[0], v = el().getBoundingClientRect(), y = (r.top + r.bottom) / 2, e = document.createEvent('MouseEvents'), all = ST.layer().querySelectorAll('.rd-hl');
      // (words a quarter of the page high, at the largest text: there the sides turn, and the menu is in the middle)
      var x = v.left + v.width * (all[all.length - 1].getBoundingClientRect().bottom - r.top < v.height * 0.24 ? 0.2 : 0.5);
      e.initMouseEvent('click', true, true, window, 1, x, y, x, y, false, false, false, false, 0, null);
      m.dispatchEvent(e);
    }).tap('Change the note')
      .ok(function () { return ST.layer().querySelector('textarea').value === 'Of the self-test'; }, 'the note as it is')
      ['do']('other words', function () { ST.layer().querySelector('textarea').value = 'Of the self-test, twice'; }).tap('Keep');
    saved(function (l) { return l.length === 1 && l[0].note === 'Of the self-test, twice'; }, 'changed');
    tapMark(t, 'tap it again').tap('Change the note')['do']('as before', function () { ST.layer().querySelector('textarea').value = 'Of the self-test'; }).tap('Keep');
    hold1('hold a word inside it')
      .until(function () { return !!W.pop(); }, 'the panel')
      .tap('Highlight')
      .see('Change the note').see('Of the self-test')
      .back().noOverlay();
    saved(function (l) { return l.length === 1 && l[0].id === one.id; }, 'still the one highlight');
    // larger text, opened anew: still on the same words
    t['do']('larger text', function () { KOS.kv('library').put('look', { size: 1.8, font: 'book', line: 1.5, side: 2, justify: null }); })
      .back();
    openIt(t);
    t.until(function () { return marks() === ST.norm(one.text) || marks(); }, 'marked again');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Highlights')
      .until(function () { return MF.title() === 'Highlights'; }, 'the list').see('Of the self-test');
    tapEl(t, 'the highlight', function () { return ST.layer().querySelector('.rd-found'); })
      .until(function () { return el().parentNode && at().part === 0; }, 'its page', 15000)
      .ok(function () { var r = q('.rd-hl').getBoundingClientRect(), c = q('.rd-clip').getBoundingClientRect(); return r.top >= c.top - 2 && r.bottom <= c.bottom + 2; }, 'the words are on the screen');
    t['do']('the paragraph', function () { para = q('.rd-hl').parentNode; });
    hold1('hold a word of it', false, true)
      .until(function () { return !!W.pop(); }, 'the panel')
      .tap('Highlight')
      .see('Of the self-test').see('Change the note')
      .tap('Copy to Notes').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v && v[0].body.indexOf(one.text) === 1 && /Of the self-test/.test(v[0].body) && /— Self-test Book, KindleOS$/.test(v[0].body) || JSON.stringify(v && v[0]); });
    MF.kvPut(t, 'notes', 'items', []);
    t.back();
    // the Highlights app has it, and opens the book at it
    t.api('GET', '/api/highlights/list?book=' + encodeURIComponent('Self-test Book'), null, function (d) {
      var c = d && d[0];
      return d.length === 1 && c.text === one.text && c.note === one.note && c.author === 'KindleOS' && c.path === BOOK && c.at.u === one.u && /^Chapter 1, \d+%$/.test(c.loc) || JSON.stringify(d);
    })
      .launch('highlights', { book: 'Self-test Book' })
      .until(function () { return !!ST.layer().querySelector('.hl-item'); }, 'the Highlights app has the book')
      .see('Of the self-test');
    tapEl(t, 'the highlight', function () { return ST.layer().querySelector('.hl-item'); })
      .tap('Open in the book')
      .until(function () { return R() && at().pages > 0 && el().parentNode && at().part === 0 && !!q('.rd-hl'); }, 'the book, at it', 15000)
      .ok(function () { var r = q('.rd-hl').getBoundingClientRect(), c = q('.rd-clip').getBoundingClientRect(); return r.top >= c.top - 2 && r.bottom <= c.bottom + 2; }, 'on the screen');
    // taken away, and back
    t['do']('the paragraph', function () { para = q('.rd-hl').parentNode; });
    hold1('hold a word of it', false, true)
      .until(function () { return !!W.pop(); }, 'the panel')
      .tap('Highlight')
      .tap('Remove the highlight').toast('Highlight removed')
      .ok(function () { return marks() === '' || marks(); }, 'no mark')
      .tap({ text: 'Undo', 'in': '#toast' })
      .ok(function () { return marks() === ST.norm(one.text) || marks(); }, 'Undo marks it again');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Highlights')
      .until(function () { return MF.title() === 'Highlights'; }, 'the list')
      .tap('Options').tap('Remove the highlight')
      .see('No highlights')
      .back()
      .until(function () { return el().parentNode && marks() === ''; }, 'and the page has none');
    saved(function (l) { return !l.length; });
    fresh(t);
  });

  T('Two bookmarks, two highlights: in the book’s order, whichever was made first; a highlight’s note and its words copied', function (t) {
    fresh(t);
    MF.kvDel(t, 'library', 'marks');
    var made = [];
    t.step('three highlights, the last of the book first', function (done) {
      function h(id, p, u, text) { return { id: id, p: p, u: u, n: text.length, text: text, name: 'Chapter ' + (p + 1), at: 1 }; }
      var all = {}; all[BOOK] = { title: 'Self-test Book', author: 'KindleOS', l: [h('c', 2, 40, 'third words'), h('a', 0, 60, 'first words')] };
      KOS.kv('library').put('highs', all, function () { done(); });
    });
    openIt(t);
    tapPage(t, 0.9, 0.5, 'page 2'); where(t, 0, 1, 'page 2');
    tapPage(t, 0.5, 0.05, 'the menu').tap('Bookmark this page').toast('Bookmarked');
    tapPage(t, 0.5, 0.5, 'close the menu');
    tapPage(t, 0.1, 0.5, 'page 1'); where(t, 0, 0, 'page 1');
    tapPage(t, 0.5, 0.05, 'the menu').tap('Bookmark this page').toast('Bookmarked')
      .kv('library', 'marks', function (v) { made = v[BOOK]; return made.length === 2 && (made[0].b < made[1].b || made[0].b === made[1].b && made[0].f < made[1].f) || JSON.stringify(v); })
      .tap('Contents').tap('Highlights')
      .until(function () { return ST.layer().querySelectorAll('.rd-found').length === 2; }, 'both');
    tapEl(t, 'the options of the first', function () { return ST.layer().querySelectorAll('.list .row .btn-ic')[0]; })
      .tap('Copy').toast('Copied: hold a text field to paste it')
      .ok(function () { return KOS.clip.text === 'third words' || KOS.clip.text === 'first words' || KOS.clip.text; }, 'its words');
    tapEl(t, 'its options again', function () { return ST.layer().querySelectorAll('.list .row .btn-ic')[0]; })
      .tap('Add a note')['do']('write', function () { ST.layer().querySelector('textarea').value = 'ST why'; }).tap('Keep')
      .see('ST why')
      .kv('library', 'highs', function (v) { var l = v[BOOK].l; return l.length === 2 && l[0].p === 0 && l[1].p === 2 && (l[0].note || l[1].note) === 'ST why' || JSON.stringify(l); });
    MF.kvDel(t, 'library', 'highs');
    MF.kvDel(t, 'library', 'marks');
    fresh(t);
  });

  T('Opened where another reader had come to; a part that doesn’t come, asked for again; back a chapter by the finger', function (t) {
    fresh(t, 'finger');
    t['do']('at forty per cent', function () { KOS.shell.launch('clock'); })
      .launch('library')
      .step('open it at 40%', function (done) { var c = null; KOS.shell.launch('library', { open: { path: BOOK, title: 'Self-test Book', pct: 40 } }, { stack: true }); done(c); })
      .until(function () { return at().pages > 0 && !!el().parentNode; }, 'the book opens', 15000);
    // begun on the Kindle's own reader: the Library opens it that far
    t.home();
    ST.kit.fake(t, '/api/reading', null, { sim: true, sources: ['kindle', 'kindleos'], streak: 0, best: 0, days: [], books: [{ path: BOOK, title: 'Self-test Book', source: 'kindle', percent: 40, at: Date.now() }] });
    MF.kvDel(t, 'library', 'places');
    openIt(t);
    t.toast('Opened at 40%, as far as you were')
      .ok(function () { var p = at().pct; return p > 30 && p < 50 || p; }, 'and it is')
      .home();
    ST.kit.unfake(t);
    fresh(t, 'finger');
    openIt(t);
    t['do']('to the third chapter', function () { R().go(2, function () { return 0; }); });
    where(t, 2, null, 'chapter 3');
    t['do']('a turn back at its top', function () { q('.rd-clip').parentNode.scrollTop = 0; R().turn(-1); });
    where(t, 1, null, 'the end of chapter 2');
    t['do']('the next parts don’t come', function () { MF.fail('GET', /book\/part.*n=7/, 'no'); R().go(7, function () { return 0; }); })
      .until(function () { return /This part can’t be shown/.test(ST.norm(document.getElementById('overlay').textContent)); }, 'it says so', 15000)
      ['do']('and now they do', function () { MF.rules = []; });
    t.tap('OK').noOverlay()['do']('again', function () { R().go(7, function () { return 0; }); });
    where(t, 7, null, 'chapter 8');
    fresh(t);
  });

  T('How long it still takes: in the menu, under the page, from this reader’s own pace', function (t) {
    fresh(t);
    MF.kvDel(t, 'library', 'pace');
    openIt(t);
    function foot() { return ST.norm(q('.rd-foot').textContent); }
    function mins(s) { var m = /(?:(\d+) h)? ?(?:(\d+) min)?/.exec(s); return (+m[1] || 0) * 60 + (+m[2] || 0); }
    function left() { var m = /Left: (.+?) in this chapter · (.+?) in the book/.exec(foot()); return m ? [mins(m[1]), mins(m[2])] : null; }
    var was = null;
    tapPage(t, 0.5, 0.05, 'the menu')
      .ok(function () { was = left(); return was && was[0] >= 1 && was[1] > was[0] || foot(); }, 'of the chapter and of the book')
      ['do']('one who reads half as fast', function () { R().pace(600); R().turn(1); })
      .ok(function () { var n = left(); return n && n[1] > was[1] * 1.6 && n[1] < was[1] * 2.2 || foot() + ', was ' + was; }, 'needs about twice as long')
      .tap('Text')
      .tap('Time left in the chapter')
      .kv('library', 'look', function (v) { return v && v.foot === 'time' || JSON.stringify(v); })
      .back()
      .ok(function () { return / left · \d+%$/.test(line()) || line(); }, 'and it stands under the page');
    // reading a page takes its time: turning pages quickly says nothing about it
    // (the page that stood open while this test worked the menu is turned first, and the pace set anew: on
    // the Kindle those taps took long enough for that page to count as read, "the pace is as it was: 901.9",
    // 28 Dec 2026. What is asked is that two pages turned at once teach it nothing.)
    t['do']('the page that stood open is turned, then two pages are turned over at once', function () { R().turn(1); R().pace(600); R().turn(1); R().turn(1); })
      .ok(function () { return R().pace() === 600 || String(R().pace()); }, 'the pace is as it was')
      .back()
      .kv('library', 'pace', function (v) { return v === 600 || JSON.stringify(v); });
    MF.kvDel(t, 'library', 'pace');
    fresh(t);
  });

  T('Search: every place found is the right one; none; the way back', function (t) {
    fresh(t);
    openIt(t);
    tapPage(t, 0.9, 0.5, 'page 2');
    where(t, 0, 1, 'page 2');
    function ask(what) {
      return t.type('Search in this book', what)['do']('Enter', function () {
        var e = document.createEvent('HTMLEvents');
        e.initEvent('keyup', true, true);
        e.keyCode = 13;
        ST.layer().querySelector('.rd-search input').dispatchEvent(e);
      });
    }
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Search');
    ask('zebra crossing').see('Not in this book', 20000);
    ask('x').see('Couldn’t search').see('Type at least two letters');
    ask('the').until(function () { return ST.layer().querySelectorAll('.rd-found').length === 40; }, 'forty at a time', 20000)
      .tap('Show more').until(function () { return ST.layer().querySelectorAll('.rd-found').length > 40; }, 'and more');
    ask('CHAPTER')
      .until(function () { var r = ST.layer().querySelectorAll('.rd-found'), s = ST.layer().querySelector('.section-title'); return r.length > 5 && / places$/i.test(ST.norm(s.textContent)); }, 'all its places', 20000)
      .ok(function () { var b = ST.layer().querySelectorAll('.rd-found b'); for (var i = 0; i < b.length; i++) if (b[i].textContent.toLowerCase() !== 'chapter') return 'found “' + b[i].textContent + '”'; return true; }, 'capitals don’t matter')
      .tapIf('Show more');
    tapEl(t, 'the last on the list', function () { var r = ST.layer().querySelectorAll('.rd-found'); return r[r.length - 1]; })
      .until(function () { var s = el().parentNode && q('.rd-hit'); return s && s.textContent.toLowerCase() === 'chapter'; }, 'its page, with the word marked', 15000)
      .ok(function () { var r = q('.rd-hit').getBoundingClientRect(), c = q('.rd-clip').getBoundingClientRect(); return r.top >= c.top - 2 && r.bottom <= c.bottom + 2; }, 'and it is on the screen')
      .ok(function () { return menuOn() ? 'the menu is open' : leadsBack(); }, 'with a way back');
    tapEl(t, 'back to where we were', function () { return q('.rd-ch'); });
    where(t, 0, 1, 'page 2 again');
    tapPage(t, 0.9, 0.5, 'turn')
      .ok(function () { return !document.querySelector('.rd-hit'); }, 'the mark is gone');
    // every place the kernel gives is that word in the shell's own text
    t.step('the kernel’s places are the shell’s', function (done) {
      KOS.get('/api/book/search' + Q + '&q=' + encodeURIComponent('the') + '&from=0', function (err, d) {
        if (err) return done(err.message);
        var f = R().flow(), text = f.el.textContent, n = 0, p = at().part;
        U.each(d.hits, function (x) { if (x.part === p) { n++; if (text.substr(x.at, x.len).toLowerCase() !== 'the') n = -1e6; } });
        done(n > 0 ? null : n + ' places right in part ' + p + ' of ' + d.hits.length);
      });
    })
      .step('from a part it hasn’t', function (done) { KOS.get('/api/book/search' + Q + '&q=the&from=999', function (e, d, s) { done(s === 404 ? null : 'answered ' + s); }); });
  });

  T('Hold a word: the Dictionary and Wikipedia and back, and its places in the book', function (t) {
    fresh(t);
    openIt(t);
    tapPage(t, 0.9, 0.5, 'page 2');
    where(t, 0, 1, 'page 2');
    var W = ST.words;
    function panel() { return W.head() === word && W.markBox().length === 1 || 'word “' + word + '”, panel “' + W.head() + '”'; }
    hold(t, 'a word', longWord)
      .until(panel, 'its panel, and the word marked')
      .ok(function () { return W.actions().replace('Ask|', '') === 'Dictionary|Wikipedia|Translate|Find here|Copy|Highlight|Add card' || W.actions(); }, 'what can be done')
      .back()
      .ok(function () { return !document.querySelector('#overlay .wd') && at().page === 1; }, 'closed: no mark, the same page');
    hold(t, 'the word again', longWord)
      .until(panel, 'its panel')
      .tap('Find here')
      .until(function () { var b = ST.layer().querySelector('.rd-found b'), i = ST.layer().querySelector('.rd-search input'); return !!b && i.value === word && b.textContent.toLowerCase() === word; }, 'the word’s places in the whole book', 20000)
      .back()
      .until(function () { return el().parentNode && at().page === 1; }, 'the page again');
    function onPage() { return el().parentNode && at().page === 1 && document.body.className.indexOf('no-silk') >= 0 && !document.querySelector('#overlay .wd'); }
    hold(t, 'the word once more', longWord)
      .until(panel, 'its panel')
      .tap('Wikipedia')
      .until(function () { var i = ST.layer().querySelectorAll('input'); for (var k = 0; k < i.length; k++) if (i[k].value === word) return true; return 'on the page ' + MF.title(); }, 'Wikipedia, asked for it', 20000)
      .back()
      .until(onPage, 'Back is the page, full screen');
    hold(t, 'and again', longWord)
      .until(panel, 'its panel')
      .tap('Dictionary')
      .until(function () { return MF.title().indexOf(word) === 0; }, 'its page in the Dictionary', 20000)
      .back()
      .until(onPage, 'Back is the page, full screen');
    hold(t, 'beside the text', function () { var c = q('.rd-clip').getBoundingClientRect(); return { x: 2, y: c.top + 60 }; })
      .ok(function () { return !document.querySelector('#overlay .wd'); }, 'nothing there');
  });

  T('Links in the book, and the way back', function (t) {
    fresh(t);
    openIt(t);
    tapEl(t, 'tap a link', function () { return q('.rd-flow a.ln[data-i="mid"]'); })
      .until(function () { return at().part === 2 && at().page > 0; }, 'the middle of chapter 3', 15000)
      .ok(function () { return leadsBack(); }, 'the line below leads back');
    tapEl(t, 'tap it', function () { return q('.rd-ch'); });
    where(t, 0, 0, 'where we were')
      .ok(function () { return chapterName() === 'Chapter 1' || chapterName(); }, 'the chapter’s name again');
    tapEl(t, 'tap the note’s number', function () { return q('.rd-flow a.ln[data-i="n1"]'); })
      .until(function () { var s = ST.layer().querySelector('.rd-note'); return !!s && ST.norm(s.textContent) === '1. A lighthouse is a tower with a light.' || (s ? ST.norm(s.textContent) : 'no sheet'); }, 'the note, here, without its “Back”', 15000)
      .ok(function () { return ST.norm(ST.layer().querySelector('h2').textContent) === 'Note 1' && at().part === 0 && at().page === 0; }, 'and the page stays')
      .back()
      .until(function () { return !ST.layer().querySelector('.rd-note') && el().parentNode && at().part === 0; }, 'Back closes only the note');
    tapEl(t, 'the number again', function () { return q('.rd-flow a.ln[data-i="n1"]'); })
      .tap('Go to the note')
      .until(function () { return at().part === at().parts - 1; }, 'the note', 15000);
    tapEl(t, 'back', function () { return q('.rd-ch'); });
    where(t, 0, 0, 'where we were');
    tapEl(t, 'a note longer than a sheet', function () { return q('.rd-flow a.ln[data-i="n2"]'); })
      .until(function () { return !ST.layer().querySelector('.rd-note') && at().part === at().parts - 1 && leadsBack() === true; }, 'opens in its place', 15000);
  });

  // Lost once (2026-12-23): the chapter a jump waits for was thrown away as
  // “not beside this one”, 0.5 s after the last turn or when the page was laid
  // out again.
  T('A jump on a slow Kindle: it arrives, and the last one asked for wins', function (t) {
    fresh(t);
    openIt(t);
    t.until(function () { return R().ready(1); }, 'the next chapter is laid out', 8000)
      ['do']('each part comes 1.5 s late', function () { slow(1500); });
    tapPage(t, 0.9, 0.5, 'page 2');
    tapPage(t, 0.1, 0.5, 'page 1, just now');
    tapEl(t, 'a note’s number', function () { return q('.rd-flow a.ln[data-i="n1"]'); });
    tapPage(t, 0.9, 0.5, 'and on to page 2 before it comes');
    t.wait(1900)
      .ok(function () { return !document.querySelector('#overlay .sheet') && at().page === 1; }, 'no note over another page');
    tapPage(t, 0.1, 0.5, 'page 1 again');
    tapEl(t, 'a link two chapters on', function () { return q('.rd-flow a.ln[data-i="mid"]'); })
      .wait(700)
      ['do']('the screen gets another shape meanwhile', function () { KOS.kv('library').put('look', KOS.kv('library').peek('look', null)); var e = document.createEvent('HTMLEvents'); e.initEvent('resize', true, true); window.dispatchEvent(e); })
      .until(function () { return at().part === 2 && at().page > 0; }, 'it arrives', 8000);
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Chapter 8')
      .until(function () { return !!el().parentNode; }, 'the page again');
    tapPage(t, 0.5, 0.05, 'the menu')
      .tap('Contents').tap('Chapter 6')
      .until(function () { return chapterName() === 'Chapter 6' || chapterName(); }, 'the second one', 8000)
      .wait(1800)
      .ok(function () { return chapterName() === 'Chapter 6' || chapterName(); }, 'and it stays there')
      ['do']('as fast as before', function () { slow(0); });
  });

  T('The place is kept: in the book, Continue reading and the Reading page', function (t) {
    fresh(t);
    openIt(t);
    var place = null;
    t.until(function () { return R().ready(1); }, 'laid out ahead', 8000)
      ['do']('into chapter 2', function () { while (at().part < 1) R().turn(1); R().turn(1); place = JSON.stringify(at().place); })
      .kv('library', 'places', function (v) { return v && v[BOOK] && v[BOOK].p === 1 && v[BOOK].pct > 0 && v[BOOK].author === 'KindleOS' || JSON.stringify(v); })
      .back()
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && /Continue reading\s*Self-test Book/.test(c.textContent) && !!c.querySelector('.meter'); }, 'Continue reading has it, with its progress')
      .api('GET', '/api/reading', null, function (d) {
        var b = d.books[0];
        return b && b.path === BOOK && b.source === 'kindleos' && b.percent > 0 && d.sources.join().indexOf('kindleos') >= 0 || JSON.stringify(b);
      })
      .tap(/^Continue reading/)
      .until(function () { return at().part === 1 && !!el().parentNode; }, 'it opens again here', 15000)
      .ok(function () { return JSON.stringify(at().place) === place || JSON.stringify(at().place) + ' was ' + place; }, 'on the page it was left at')
      // the whole system's text larger: the book lays itself out again
      ['do']('chapter 2, one more page', function () { R().turn(1); place = JSON.stringify(at().place); })
      ['do']('the system’s text to 140%', function () { KOS.settings.set({ textScale: 1.4 }); })
      .until(function () { var b = breaks(); return b === true && JSON.stringify(at().place) === place || b; }, 'laid out again at the same place', 15000)
      ['do']('back to 100%', function () { KOS.settings.set({ textScale: 1 }); })
      .until(function () { return JSON.stringify(at().place) === place; }, 'and again')
      .back();
    fresh(t);
  });

  // A badly made book: every chapter in one file, the titles plain lines of
  // text; one is known by its words, one only by the contents.
  T('Chapters run together: each begins on a fresh page, with its title', function (t) {
    fresh(t);
    t.launch('library', { open: { path: 'documents/.selftest/Plain.epub', title: 'Selftest Plain' } })
      .until(function () { return at().pages > 3; }, 'the book opens', 15000)
      .ok(breaks, 'cut well, no chapter in the middle of a page')
      .ok(function () {
        var f = R().flow(), B = f.m.blocks, n = [], i, k;
        for (i = 0; i < f.pages.length; i++) { k = B[f.m.lines[f.pages[i].line].block]; if (k.head) n.push(ST.norm(k.el.textContent)); }
        return n.join('|') === 'Chapter One|The Storm|Epilogue' || n.join('|');
      }, 'three pages begin with a title');
    fresh(t);
  });

  T('A file that is no book says so', function (t) {
    MF.write(t, 'documents/Selftest Broken.epub', 'this is not a book');
    t.launch('library', { open: { path: 'documents/Selftest Broken.epub', title: 'Selftest Broken' } })
      .see('This book didn’t open').see('This isn’t a book KindleOS can read')
      .tap('Go back')
      .until(function () { return /^Library/.test(MF.title()); }, 'back in the Library')
      // from Files too
      .launch('files', { path: 'documents' })
      .tap('Self-test Book.epub')
      .until(function () { return at().pages > 0 && el().parentNode && KOS.shell.current === 'files'; }, 'Files opens a book here as well', 15000)
      .until(function () { var b = (KOS.kv('library').peek('places', {}) || {})['documents/Self-test Book.epub']; return !!b && !/\.epub|^documents/.test(b.title) && b.title === ST.norm(document.querySelector('.bar-t').textContent) || JSON.stringify(b); }, 'under its own title, not its file’s name')
      .back()
      .until(function () { return KOS.shell.current === 'files'; }, 'and Back is Files');
    MF.remove(t, 'documents/Selftest Broken.epub');
    fresh(t);
  });
})();

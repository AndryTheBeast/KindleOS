/* Self-test: books that aren't EPUBs in KindleOS's reader: a PDF as pages and
 * as text (kernel/bookread/pages.go, kernel/pdf), and the texts of other programs
 * (kernel/bookread/text.go). The files are written here, sign by sign, and go away
 * at the end. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('Pages', name, fn, o); };
  var PDF = 'documents/Selftest Pages.pdf', Q = '?path=' + encodeURIComponent(PDF), N = 8;

  // (lost: the second page is one picture, of a kind that can't be shown)
  // A PDF of N pages: a head, some lines of text and a picture on each; page 3
  // has a link to page 6; contents with two chapters.
  function pdf(lost) {
    var objs = [], out = '%PDF-1.4\n', at = [], i, j;
    function obj(n, b) { objs[n] = b; }
    var kids = [], first = 10;
    for (i = 0; i < N; i++) {
      var s = 'BT /F1 11 Tf 72 740 Td (Selftest manual) Tj ET\nBT /F1 20 Tf 72 690 Td (Chapter about page ' + (i + 1) + ') Tj ET\nBT /F1 12 Tf 72 650 Td 16 TL ';
      for (j = 0; j < 18; j++) s += '(Line ' + (j + 1) + ' of page ' + (i + 1) + ' tells of quiet lanterns and wooden boats ' + 'abcdefghij'.charAt(j % 10) + ') Tj T* ';
      s += 'ET\nq 200 0 0 100 180 200 cm 0.6 g 0 0 1 1 re f Q\nBT /F1 10 Tf 300 60 Td (' + (i + 1) + ') Tj ET\n';
      if (lost && i === 1) s = 'q 600 0 0 700 0 0 cm /I Do Q';
      obj(first + 2 * i, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>/XObject<</I 7 0 R>>>>/Contents ' + (first + 2 * i + 1) + ' 0 R' + (i === 2 ? '/Annots[<</Type/Annot/Subtype/Link/Rect[72 640 300 665]/Dest[' + (first + 10) + ' 0 R/Fit]>>]' : '') + '>>');
      obj(first + 2 * i + 1, '<</Length ' + s.length + '>>stream\n' + s + '\nendstream');
      kids.push(first + 2 * i + ' 0 R');
    }
    obj(1, '<</Type/Catalog/Pages 2 0 R/Outlines 4 0 R/Lang(en)>>');
    obj(2, '<</Type/Pages/Kids[' + kids.join(' ') + ']/Count ' + N + '>>');
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    obj(4, '<</First 5 0 R/Last 6 0 R/Count 2>>');
    obj(5, '<</Title(Beginning)/Parent 4 0 R/Next 6 0 R/Dest[' + first + ' 0 R/Fit]>>');
    obj(6, '<</Title(The second half)/Parent 4 0 R/Prev 5 0 R/Dest[' + (first + 8) + ' 0 R/Fit]>>');
    obj(7, '<</Subtype/Image/Width 40/Height 40/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/JBIG2Decode/Length 9>>stream\n123456789\nendstream');
    for (i = 1; i < objs.length; i++) if (objs[i]) { at[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
    var x = out.length;
    out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
    for (i = 1; i < objs.length; i++) out += objs[i] ? ('000000000' + at[i]).slice(-10) + ' 00000 n \n' : '0000000000 00000 f \n';
    return out + 'trailer<</Size ' + objs.length + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF\n';
  }

  ST.pagesPdf = pdf; // (the Companion's suite reads a PDF too)
  function R() { return KOS.reader.page && KOS.reader.page.reader; }
  function el() { return KOS.reader.page.el; }
  function q(s) { return el().querySelector(s); }
  function line() { return ST.norm(q('.rd-pg').textContent); }
  // the page n (from 1) is on the screen, and its picture
  function shows(n) {
    return function () {
      if (!R() || R().printed() !== n - 1) return 'at page ' + (R() ? R().printed() + 1 : '?');
      var v = q('.rd-clip').getBoundingClientRect(), l = el().querySelectorAll('.rd-pages img');
      for (var i = 0; i < l.length; i++) { var b = l[i].getBoundingClientRect(); if (l[i].complete && l[i].naturalWidth > 10 && b.bottom > v.top + 20 && b.top < v.bottom - 20 && getComputedStyle(l[i]).visibility !== 'hidden') return true; }
      return 'no picture of the page';
    };
  }
  function fresh(t, how) {
    MF.scrolling(t, how || 'pages');
    t['do']('Home', function () { KOS.shell.home(); });
    U.each(['places', 'look', 'pageLook', 'marks', 'highs'], function (k) { MF.kvDel(t, 'library', k); });
    t.step('no hint', function (done) { KOS.kv('library').put('readerHint', true, function () { done(); }); });
    MF.write(t, PDF, pdf());
  }
  function openIt(t) {
    return t.launch('library').tap('Selftest Pages').until(shows(1), 'its first page', 20000);
  }
  function menu(t) {
    return t['do']('the menu', function () { if (!U.hasClass(el(), 'menu')) R().menu(true); }).until(function () { return U.hasClass(el(), 'menu'); }, 'the menu is there');
  }
  function hold(on, x, y, done) { // a finger that stays 0.7 s
    function send(n) { var e = document.createEvent('MouseEvents'); e.initMouseEvent(n, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null); on.dispatchEvent(e); }
    send('mousedown');
    setTimeout(function () { send('mouseup'); send('click'); setTimeout(done, 300); }, 700);
  }
  function end(t) {
    MF.remove(t, PDF);
    U.each(['places', 'look', 'pageLook', 'marks', 'highs', 'lastBook'], function (k) { MF.kvDel(t, 'library', k); });
  }

  T('The kernel’s half: a PDF’s pages, their words and pictures, and the same as text', function (t) {
    MF.write(t, PDF, pdf());
    t.api('GET', '/api/book' + Q, null, function (d) { return d && d.kind === 'pdf' && d.pages === N && d.text === true && d.parts.length === N && d.toc.length === 2 && d.toc[1].part === 4 && d.lang === 'en' || JSON.stringify(d); })
      .api('GET', '/api/book/part' + Q + '&n=2', null, function (d) { return /class="pg" data-n="2"/.test(d.html) && /quiet lanterns/.test(ST.norm(d.html.replace(/<[^>]+>/g, ''))) && /class="ln pl" data-p="5"/.test(d.html) || d.html.slice(0, 300); })
      .api('GET', '/api/book' + Q + '&as=text', null, function (d) { return d && d.as === 'text' && d.pageParts && d.pageParts.length === N && d.toc.length === 2 || JSON.stringify(d); })
      .api('GET', '/api/book/search' + Q + '&q=page+7+tells', null, function (d) { return d && d.hits && d.hits.length > 5 && d.hits[0].part === 6 || JSON.stringify(d).slice(0, 300); })
      .step('a page’s picture, whole and a piece of it', function (done) {
        var want = [[600, 0, 0, 600, 776], [1200, 300, 400, 200, 100]];
        (function next() {
          var w = want.shift();
          if (!w) return done();
          var m = new Image();
          m.onload = function () { if (m.naturalWidth !== w[3] || m.naturalHeight !== w[4]) return done(m.naturalWidth + ' by ' + m.naturalHeight); next(); };
          m.onerror = function () { done('it doesn’t come'); };
          m.src = KOS.url('/api/book/page' + Q + '&n=1&k=' + w[0] + '&x=' + w[1] + '&y=' + w[2] + '&w=' + w[3] + '&h=' + w[4]);
        })();
      });
    U.each(['&n=99&k=600&x=0&y=0&w=100&h=100', '&n=1&k=600&x=0&y=0&w=0&h=100', '&n=1&k=99999&x=0&y=0&w=100&h=100', '&n=1&k=600&x=-5&y=0&w=100&h=100', '&n=1', '&n=1&k=4000&x=0&y=0&w=4000&h=4000'], function (u) {
      t.api('GET', '/api/book/page' + Q + u, null, function (d, s) { return s >= 400 && s < 500 || s; });
    });
    MF.remove(t, PDF);
  });

  T('A PDF opens as pages: they turn, go to a page, the contents, and Back to the place', function (t) {
    fresh(t);
    openIt(t)
      .ok(function () { return line() === 'Page 1 of 8 · 0%' || /^Page 1 of 8/.test(line()) || line(); }, 'the line below counts the pages')
      ['do']('on', function () { R().turn(1); }).until(function () { return R().printed() === 1 || R().at().page > 0 || R().printed(); }, 'a page on', 15000)
      ['do']('to page 5', function () { R().toPage(4); }).until(shows(5), 'page 5', 15000);
    menu(t).tap('Contents')
      .see('Go to a page').see('You are at 5 of 8').see('The second half')
      .tap('Go to a page').type('$input', '99').tap('Go').until(function () { return R().printed() === 4; }, 'there is no page 99: it stays')
      .tapIf('Cancel').noOverlay()
      .tap('Go to a page').type('$input', '7').tap('Go').until(shows(7), 'page 7', 15000)
      .back()
      .until(function () { return !KOS.reader.page || !el().parentNode; }, 'closed')
      .kv('library', 'places', function (v) { return v && v[PDF] && v[PDF].p === 6 || JSON.stringify(v); })
      .tap('Selftest Pages').until(shows(7), 'it opens where it was left', 20000)
      .back();
    end(t);
  });

  T('A finger that turns before the first picture is there turns nothing, page by page and by finger; once it is there, the next one does', function (t) {
    U.each(['pages', 'finger'], function (how) {
      var Real = window.Image, held = [], until = 0;
      fresh(t, how);
      t['do']('its pictures are held back', function () {
        // (they load, and the page isn't told; for 40 seconds at most, should this test end in between)
        until = Date.now() + 40000;
        window.Image = function () {
          var im = new Real();
          im.addEventListener('load', function (e) { if (Date.now() < until) { e.stopImmediatePropagation(); held.push(im); } });
          return im;
        };
      });
      t.launch('library').tap('Selftest Pages')
        .until(function () { return !!R() && !!R().flow() && !!R().flow().pages && held.length > 0 || 'not laid out'; }, 'the first page is laid out', 20000)
        .ok(function () { return !R().ready(0) || 'its picture is there already'; }, 'and its picture is not there yet')
        ['do']('a turn, and another', function () { R().turn(1); R().turn(1); })
        .ok(function () { return R().at().part === 0 && R().at().page === 0 && R().into() <= 1 || JSON.stringify(R().at()) + ' ' + R().into(); }, 'nothing has moved')
        ['do']('the pictures come', function () {
          until = 0;
          window.Image = Real;
          U.each(held, function (im) { if (im.onload) im.onload(); });
        })
        .until(shows(1), 'the first page, with its picture', 15000)
        .wait(500)
        .ok(function () { return R().at().page === 0 && R().into() <= 1 || JSON.stringify(R().at()) + ' ' + R().into(); }, 'from its top')
        ['do']('a turn now', function () { R().turn(1); })
        .until(function () { return R().printed() === 1 || R().at().page > 0 || R().into() > 20 || JSON.stringify(R().at()); }, 'it turns', 15000);
      end(t);
    });
  });

  T('View: larger, whole, margins, darker, the page as text and back at the same page', function (t) {
    function wide() { return R().flow().el.querySelector('.pgw').getBoundingClientRect().width; }
    function img() { var l = el().querySelectorAll('.rd-pages img'), i; for (i = 0; i < l.length; i++) if (getComputedStyle(l[i]).visibility !== 'hidden') return l[i]; return null; }
    var was = 0;
    fresh(t);
    openIt(t)['do']('page 3', function () { R().toPage(2); }).until(shows(3), 'page 3', 15000);
    menu(t)['do']('its width', function () { was = wide(); }).tap('View')
      .see('Shown as').see('At 100%').see('Margins').see('Print').see('Under the page')
      .tap('Darker').until(function () { return img() && /dark=1/.test(img().src); }, 'drawn darker', 15000)
      ['do']('the dark theme', function () { KOS.settings.set({ theme: 'ink' }); }).until(function () { return img() && /turn=1/.test(img().src) && img().naturalWidth > 10; }, 'white on black at once', 15000)
      ['do']('and back', function () { KOS.settings.set({ theme: 'paper' }); }).until(function () { return img() && !/turn=1/.test(img().src); }, 'black on white', 15000)
      ['do']('more contrast', function () { KOS.settings.set({ contrast: 4 }); }).until(function () { return img() && /tone=4/.test(img().src) && img().naturalWidth > 10; }, 'the page’s picture has it at once', 15000)
      ['do']('the usual one', function () { KOS.settings.set({ contrast: 2 }); }).until(function () { return img() && !/tone=/.test(img().src); }, 'as printed', 15000)
      .tap('As it is').until(function () { return img() && !/dark=1/.test(img().src); }, 'and not', 15000)
      .tap('As printed').until(function () { return !!q('.rd-pages.edges'); }, 'with its margins', 15000)
      .tap('Cut off').until(function () { return !q('.rd-pages.edges'); }, 'without', 15000)
      .tap('The whole page').until(function () { return R().flow().el.querySelector('.pgw').getBoundingClientRect().height <= R().height() + 1; }, 'all of it fits', 15000)
      .tap('As wide as the screen')
      .tap('Text').until(function () { return R().as() === 'text' && R().at().pages > 0 && R().printed() === 2 || R().as() + ' ' + R().printed(); }, 'as text, at the same page', 20000)
      .tap('$.scrim').noOverlay()
      .ok(function () { return !q('.rd-pages') && /quiet lanterns/.test(q('.rd-clip').textContent); }, 'its words, no picture');
    menu(t).tap('Text').see('Shown as').see('Font').tap('Pages')
      .until(shows(3), 'and page 3 again', 20000).tap('$.scrim').noOverlay()
      ['do']('twice as large', function () { R().zoom(2); }).until(function () { return Math.abs(wide() / was - 2) < 0.05 && R().at().pages > 2 || wide() + ' ' + was; }, 'twice as wide, in several screens', 15000)
      ['do']('as before', function () { R().zoom(1); }).until(function () { return Math.abs(wide() - was) < 2; }, 'as wide as before', 15000)
      .kv('library', 'pageLook', function (v) { return v && v.whole === false && v.dark === false && v.crop === true || JSON.stringify(v); })
      .back();
    end(t);
  });

  T('On the picture of a page: a word is held, highlighted, found; a link leads on and back', function (t) {
    fresh(t);
    openIt(t)['do']('page 3', function () { R().toPage(2); }).until(shows(3), 'page 3', 15000)
      // (a mark ended before the last letter: the blank after a piece was reckoned in, 26 Dec 2026)
      .ok(function () {
        var f = R().flow().el, l = f.querySelectorAll('.tw'), pg = f.querySelector('.pg'), k = pg.offsetWidth / pg.getAttribute('data-w'), r = document.createRange(), bad = [], n = 0;
        for (var i = 0; i < l.length; i++) {
          var x = l[i].firstChild, len = x ? x.nodeValue.replace(/\s+$/, '').length : 0, w = l[i].getAttribute('data-b').split(' ')[1] * k;
          if (len < 3) continue;
          r.setStart(x, 0); r.setEnd(x, len); n++;
          var is = r.getBoundingClientRect().width;
          if (Math.abs(is - w) > 2) bad.push(x.nodeValue + ': ' + Math.round(is) + ' of ' + Math.round(w));
        }
        return n > 5 && !bad.length || n + ' pieces; ' + bad.slice(0, 4).join('; ');
      }, 'the unseen words are as wide as the seen ones')
      .step('hold a word', function (done) {
        var l = R().flow().el.querySelectorAll('.tw'), i, r = document.createRange(), v = q('.rd-view').getBoundingClientRect();
        for (i = 0; i < l.length; i++) {
          var k = l[i].firstChild ? l[i].firstChild.nodeValue.indexOf('lanterns') : -1;
          if (k < 0) continue;
          r.setStart(l[i].firstChild, k); r.setEnd(l[i].firstChild, k + 8);
          var b = r.getBoundingClientRect();
          if (b.top < v.top + 60 || b.bottom > v.top + v.height * 0.45 || b.width < 8) continue;
          var x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2, on = document.elementFromPoint(x, y);
          if (!on || U.hasClass(on, 'ln')) continue; // (a link is tapped, not held)
          return hold(on, x, y, done);
        }
        done('the word isn’t there');
      })
      .see('Highlight').ok(function () { return /lanterns/.test(ST.layer().textContent); }, 'the word under the finger')
      .tap('Highlight').until(function () { return q('.rd-hl') && q('.rd-hl').textContent === 'lanterns' || (q('.rd-hl') || {}).textContent; }, 'it is marked on the picture')
      .kv('library', 'highs', function (v) { return v && v[PDF] && v[PDF].l.length === 1 && v[PDF].l[0].text === 'lanterns' && v[PDF].l[0].p === 2 || JSON.stringify(v); })
      ['do']('the link', function () { q('.rd-pages a.pl').click(); }).until(shows(6), 'leads to page 6', 15000)
      .until(function () { return /Back/.test(q('.rd-ch').textContent); }, 'with a way back');
    menu(t).tap('Contents').tap('Search').type('Search in this book', 'page 8 tells')['do']('Enter', function () {
      var f = ST.layer().querySelector('.rd-search input'), e = document.createEvent('HTMLEvents');
      e.initEvent('keyup', true, true); e.keyCode = 13;
      f.dispatchEvent(e);
    })
      .until(function () { return /page 8 tells/.test(ST.norm(ST.layer().textContent)); }, 'found by its words', 15000);
    t['do']('Home', function () { KOS.shell.home(); });
    end(t);
  });

  T('Under a finger: the pages follow one another, and what is far goes from memory', function (t) {
    fresh(t, 'finger');
    openIt(t)['do']('page 4', function () { R().toPage(3); }).until(shows(4), 'page 4', 15000)
      .until(function () { var n = el().querySelectorAll('.rd-pages img').length; return n >= 3 || n + ' pages'; }, 'the pages beside it are there', 20000)
      ['do']('down to the next', function () { var c = q('.rd-clip'); c.scrollTop += q('.rd-pages').offsetHeight + 40; })
      .until(function () { return R().printed() === 4 || R().printed(); }, 'page 5 by scrolling', 15000);
    U.each([7, 1, 8, 2], function (n) { t['do']('page ' + n, function () { R().toPage(n - 1); }).until(shows(n), 'page ' + n, 15000); });
    // (a failure says its figures: each picture's page and how far from the screen's top it stands, in screens)
    function kept() {
      var v = q('.rd-clip').getBoundingClientRect(), l = el().querySelectorAll('.rd-pages img'), out = [], i, pg;
      for (i = 0; i < l.length; i++) {
        for (pg = l[i].parentNode; pg && !(pg.getAttribute && pg.getAttribute('data-n') !== null); pg = pg.parentNode) { /* up to its page */ }
        out.push('page ' + (pg ? +pg.getAttribute('data-n') + 1 : '?') + ' at ' + Math.round((l[i].getBoundingClientRect().top - v.top) / v.height * 10) / 10);
      }
      return out;
    }
    t.ok(function () { var n = kept(); return n.length <= 6 || n.length + ' pictures in the page: ' + n.join(', '); }, 'only the pages around are kept').back();
    end(t);
  });

  T('A picture that can’t be shown is told; no other reader is offered for it', function (t) {
    var OPEN = /^\/api\/books\/open$/;
    fresh(t);
    MF.write(t, PDF, pdf(true));
    MF.mark(t, 'open', 'POST', OPEN);
    openIt(t)['do']('page 2', function () { R().toPage(1); })
      .see('This page can’t be shown').see('It is a picture of a kind KindleOS doesn’t know yet')
      .ok(function () { return !ST['find']('Open it in the Kindle’s reader') && !ST['find']('Open it there') && !/Kindle’s reader/.test(ST.textIn()) || ST.textIn().slice(0, 300); }, 'Amazon’s reader is not offered: it is never started from here')
      ['do']('page 3', function () { R().toPage(2); })
      .until(function () { return R().printed() === 2 || R().printed(); }, 'the pages after it are read as before', 15000);
    MF.noMore(t, 'open', 'POST', OPEN, 'and nothing asked for it');
    t['do']('Home', function () { KOS.shell.home(); });
    end(t);
  });

  // ------------------------------------------------------------------ the texts of other programs

  var TEXTS = {
    'Selftest Notes.md': ['# Lanterns\n\nA *quiet* word and **another**.\n\n## Boats\n\n- wood\n- water\n', 'Lanterns|Boats', /A quiet word and another/],
    'Selftest Page.html': ['<html><head><title>Selftest web page</title><script>window.stBad = 1</script></head><body><h1>Lanterns</h1><p onclick="window.stBad = 2">A quiet word.</p><h2>Boats</h2><p>More.</p></body></html>', 'Lanterns|Boats', /A quiet word\./],
    'Selftest Letter.rtf': ['{\\rtf1\\ansi{\\stylesheet{\\s1 heading 1;}}{\\info{\\title Selftest letter}}\\pard\\s1 Lanterns\\par\\pard\\plain A quiet caf\\\'e9.\\par\\pard\\s1 Boats\\par\\pard More.\\par}', 'Lanterns|Boats', /A quiet café\./],
    'Selftest Tale.fb2': ['<?xml version="1.0" encoding="utf-8"?><FictionBook><description><title-info><author><first-name>Ada</first-name><last-name>Finch</last-name></author><book-title>Selftest tale</book-title></title-info></description><body><section><title><p>Lanterns</p></title><p>A quiet word.</p></section><section><title><p>Boats</p></title><p>More.</p></section></body></FictionBook>', 'Lanterns|Boats', /A quiet word\./]
  };
  T('Markdown, a web page, RTF and FictionBook open with their contents', function (t) {
    fresh(t);
    for (var n in TEXTS) (function (name, w) {
      var P = 'documents/' + name;
      MF.write(t, P, w[0]);
      t.api('GET', '/api/book?path=' + encodeURIComponent(P), null, function (d) { return d && d.toc.map(function (l) { return l.title; }).join('|') === w[1] || JSON.stringify(d); })
        .launch('files', { path: 'documents' }).tap(name)
        .until(function () { return R() && el().parentNode && R().at().pages > 0 && w[2].test(ST.norm(q('.rd-clip').textContent)) || 'not yet'; }, name + ' opens in the reader', 15000)
        .ok(function () { return !window.stBad; }, 'nothing in it runs')
        .back();
      MF.remove(t, P);
    })(n, TEXTS[n]);
    end(t);
  });
})();

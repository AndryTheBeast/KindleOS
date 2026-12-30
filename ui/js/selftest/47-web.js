/* Browser (ui/js/apps/web.js, kernel/web.go and bookread/web.go) over a made-up
 * web (kernel/web_fixture.go): the start page, a search (results, none, a
 * failure), an address typed; a page (menus folded, links, a place in the
 * page, a table, pictures with and without a size, pictures off), Back through
 * the pages and to the start page; the article alone; a page in parts; forms
 * sent both ways, with a question before a password goes unprotected; pages of
 * scripts, files, plain text and errors; bookmarks and their menu; recent;
 * saving to the Library; the text's size; Find; clearing. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, ui = KOS.ui, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('Browser', name, function (t) { fresh(t); return fn(t); }, o); };
  var FIELD = 'Search or an address';
  function seek(x) { return ST['find'](x); }

  // results, links, pages visited and a form's choices are data
  ST.alike('web', /^(Harbour Gazette|The long page|A program|Harbour maps|Harbour notes|Sign in|Gone|Shut|The storm)(\b|$)/, 'a page');
  ST.alike('web', /^Options for /, 'a bookmark’s options');
  ST.alike('web', /^(English|Italiano)$/, 'a choice in a form');

  function fresh(t) {
    MF.kvPut(t, 'web', 'marks', []);
    MF.kvPut(t, 'web', 'recent', []);
    MF.kvDel(t, 'web', 'pics');
    return t;
  }
  function pg() { return document.querySelector('.wb-page'); } // also behind a sheet
  function q(s) { return pg() && pg().querySelector(s); }
  function words() { return pg() ? ST.norm(pg().textContent) : ''; }
  function data() { return (KOS.web.now && KOS.web.now().data) || {}; }
  function tapEl(t, label, get) {
    return t.until(function () { return !!get(); }, label + ': it is there')['do'](label, function () { get().click(); });
  }
  function link(t, text) {
    return tapEl(t, 'tap the link “' + text + '”', function () {
      var a = pg() ? pg().querySelectorAll('a.ln') : [];
      for (var i = 0; i < a.length; i++) if (ST.norm(a[i].textContent) === text) return a[i];
      return null;
    });
  }
  function search(t, what) {
    t.launch('web').type(FIELD, what);
    return enter(t, function () { return ST.layer().querySelector('.search input'); });
  }
  function enter(t, get) {
    return t['do']('Enter', function () {
      var e = document.createEvent('HTMLEvents');
      e.initEvent('keyup', true, true);
      e.keyCode = 13;
      get().dispatchEvent(e);
    });
  }
  // a page of the made-up site, through the search
  function openPage(t, name, title) {
    search(t, 'harbour').see(name).tap(name);
    return t.until(function () { return !!pg() && data().title === (title || name); }, (title || name) + ' opens', 15000);
  }

  T('Search: results, none, a failure; clearing the field brings the start page back', function (t) {
    t.launch('web')
      .see('Bookmarks').see('Keep a page with the bookmark at its top').see('Recent').see('Pages you visit show here');
    search(t, 'old harbour')
      .see('Results from DuckDuckGo').see('Harbour Gazette').see('News of the harbour, for old harbour.')
      .ok(function () { var s = ST.layer().querySelector('.wb-site'); return s && s.textContent === '127.0.0.1'; }, 'whose page it is')
      .type(FIELD, '')
      .see('Bookmarks')
      .type(FIELD, 'nothing');
    enter(t, function () { return ST.layer().querySelector('.search input'); })
      .see('Nothing found');
    search(t, 'ducks')
      .see('Couldn’t search').see('DuckDuckGo wants to check that you’re a person')
      .tap('Try again')
      .see('Couldn’t search')
      .api('GET', '/api/web/search?q=', null, function (d, s) { return s === 400; });
  });

  T('A page: folded menu, links, a place in it, pictures; Back goes through the pages', function (t) {
    openPage(t, 'Harbour Gazette')
      .ok(function () { return !/no$/.test(MF.title()) && /^Harbour Gazette/.test(MF.title()); }, 'its scripts don’t run')
      .ok(function () { var f = q('.fold'); return f && !U.hasClass(f, 'open') && ST.norm(f.querySelector('.ft').textContent) === 'Menu · 4 links' && f.querySelector('.fb').offsetHeight === 0; }, 'the menu is folded');
    tapEl(t, 'unfold it', function () { return q('.fold .ft'); })
      .ok(function () { return q('.fold .fb').offsetHeight > 40; }, 'its links show');
    tapEl(t, 'and fold it', function () { return q('.fold .ft'); })
      .ok(function () { return q('.fold .fb').offsetHeight === 0; }, 'folded again')
      .until(function () { var m = pg().querySelectorAll('img.here'); return m.length === 2 && m[0].naturalWidth > 100; }, 'both pictures come', 15000)
      .ok(function () {
        var m = pg().querySelectorAll('img'), W = pg().clientWidth, a = m[0].getBoundingClientRect(), b = m[1].getBoundingClientRect();
        if (Math.abs(a.width / a.height - 1.5) > 0.03) return 'the first is ' + a.width + 'x' + a.height;
        if (Math.abs(b.width / b.height - m[1].naturalWidth / m[1].naturalHeight) > 0.03) return 'the second is ' + b.width + 'x' + b.height;
        return a.right <= pg().getBoundingClientRect().right + 1 && b.width <= W + 1;
      }, 'with their own shape, no wider than the page')
      .ok(function () { var c = q('table td'); return c && c.textContent === 'Aurora'; }, 'the table is a table');
    link(t, 'down')
      .until(function () { var h2 = q('h2'), r = h2.getBoundingClientRect(), p = pg().parentNode.getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight * 0.8; }, 'to the place in it')
      .ok(function () { return KOS.web.now().trail === 1; }, 'and it is still the same page');
    link(t, 'the storm story')
      .until(function () { return data().title === 'The storm - Harbour Gazette'; }, 'the story opens', 15000)
      .ok(function () { return KOS.web.now().trail === 2; }, 'the second page')
      .back()
      .until(function () { return data().title === 'Harbour Gazette'; }, 'Back: the page before', 15000);
    link(t, 'its end')
      .until(function () { var e = q('h2'); return data().title === 'The storm - Harbour Gazette' && e && e.getBoundingClientRect().top < window.innerHeight * 0.8; }, 'a place in another page', 15000)
      .back()
      .until(function () { return data().title === 'Harbour Gazette'; }, 'back once', 15000)
      .back()
      .until(function () { return !pg() && KOS.shell.current === 'web' && ST.norm(ST.layer().textContent).indexOf('Results from DuckDuckGo') > -1; }, 'back twice: the search')
      .kv('web', 'recent', function (v) { return v && v.length === 2 && v[0].title === 'Harbour Gazette' && v[1].title === 'The storm - Harbour Gazette' || JSON.stringify(v); })
      .type(FIELD, '')
      .see('The storm - Harbour Gazette')
      .tap('The storm - Harbour Gazette')
      .until(function () { return data().title === 'The storm - Harbour Gazette'; }, 'a recent page opens again', 15000);
  });

  T('A page scrolls as Settings says: with the finger, or page by page', function (t) {
    ST.sa.set(t, 'scrollMode', 'finger');
    openPage(t, 'Harbour Gazette')
      .until(function () { return ST.layer().querySelector('.scroll-ind') && !ST.layer().querySelector('.pager'); }, 'Follow finger: the slim bar, no page buttons');
    ST.sa.set(t, 'scrollMode', 'pages');
    openPage(t, 'Harbour Gazette')
      .until(function () { return ST.layer().querySelector('.pager') && !ST.layer().querySelector('.scroll-ind'); }, 'Page by page: the page buttons')
      .tap('Next page')
      .until(function () { return /^2 \//.test(ST.norm(ST.layer().querySelector('.pager').textContent)); }, 'the next page')
      .tap('Previous page')
      .until(function () { return /^1 \//.test(ST.norm(ST.layer().querySelector('.pager').textContent)); }, 'and the first again');
    ST.sa.set(t, 'scrollMode', 'finger');
  });

  T('The article alone; a page in parts; loading again', function (t) {
    openPage(t, 'Harbour Gazette');
    link(t, 'the storm story')
      .until(function () { return data().article === true; }, 'the kernel sees an article', 15000)
      .ok(function () { return pg().querySelectorAll('.fold').length === 2; }, 'the menu and the foot of the page are folded')
      .tap('Show the article alone')
      .until(function () { return data().reader === true && !q('.fold'); }, 'only the article', 15000)
      .ok(function () { return ST.norm(q('h1').textContent) === 'The storm' && /End 8\./.test(words()); }, 'all of it')
      .tap('Show the whole page')
      .until(function () { return data().reader === false && !!q('.fold'); }, 'the whole page again', 15000)
      .tap('More').tap('Load again')
      .until(function () { return data().reader === false && !!q('.fold'); }, 'loaded again', 15000);
    openPage(t, 'The long page')
      .ok(function () { return data().parts > 1 && (/part 1 of \d/.test(MF.title()) || KOS.settings.get('textScale') > 1) || data().parts + ' parts, ' + MF.title(); }, 'in parts')
      .ok(function () { return !seek(/^‹ Part/); }, 'nothing before the first')
      ['do']('a link to a place that is in no part shown', function () { var a = document.createElement('a'); a.className = 'ln'; a.setAttribute('data-i', 'further'); a.textContent = 'ST further on'; pg().insertBefore(a, pg().firstChild); a.click(); })
      .toast('That is in another part of this page')
      .tap('Part 2 ›')
      .until(function () { return data().part === 1 && (/part 2 of/.test(MF.title()) || KOS.settings.get('textScale') > 1); }, 'part 2', 15000)
      .tap('‹ Part 1')
      .until(function () { return data().part === 0; }, 'part 1', 15000)
      .step('a part it hasn’t', function (done) { KOS.get('/api/web?url=' + encodeURIComponent(data().url) + '&part=99', function (e, d, s) { done(s === 404 ? null : 'answered ' + s); }); });
  });

  // (its second page began in the middle of the box to choose a language from)
  U.each([['', 'sans'], [', in serif', 'serif']], function (look) {
  T('A form page by page' + look[0] + ': no page begins inside a field, a button or a picture, and each is whole on some page', function (t) {
    ST.kit.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font', 'web.pictures']);
    ST.kit.set(t, { scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: look[1] });
    t['do']('the text as large as on the whole screen', ST.fullText);
    U.each(['Sign in', 'Harbour Gazette'], function (name) {
      openPage(t, name).wait(600)
        .step('every page of “' + name + '”', function (done) {
          var bar = ST.layer().querySelector('.pager'), sc = bar && bar.parentNode, bad = [], ok = [], n, i, was, els = [], tops = [];
          if (!bar || !bar.offsetWidth) return done('its page buttons aren’t there');
          U.each(sc.querySelectorAll('.wf .btn, .wf .input, .wf .wb-check, img'), function (e) { if (e.offsetHeight && !bar.contains(e) && e.offsetHeight < sc.clientHeight * 0.55) els.push(e); });
          if (!els.length) return done('nothing to look at');
          // and every line of the text, where it stands from the top of the page
          var lines = [], seen = [], walk = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT, null, false), node, top0 = sc.getBoundingClientRect().top - sc.scrollTop;
          while ((node = walk.nextNode())) {
            if (bar.contains(node) || !/\S/.test(node.nodeValue)) continue;
            var range = document.createRange();
            range.selectNodeContents(node);
            U.each(range.getClientRects(), function (q) { if (q.width > 2 && q.height > 2) lines.push([q.top - top0, q.bottom - top0, q.left, q.right, node.nodeValue]); });
          }
          for (n = 0; n < 40; n++) {
            var s = sc.getBoundingClientRect(), b = bar.getBoundingClientRect();
            tops.push(Math.round(sc.scrollTop));
            for (i = 0; i < els.length; i++) {
              var r = els[i].getBoundingClientRect(), what = els[i].getAttribute('aria-label') || els[i].alt || els[i].textContent || els[i].tagName;
              // (or with the line under a box alone, whose words are all on the page before)
              if (r.top < s.top - 1.5 && r.bottom > s.top + 0.6) bad.push('page ' + (n + 1) + ' begins ' + Math.round(r.bottom - s.top) + ' px before the end of “' + what + '”');
              if (r.top >= s.top - 1.5 && r.bottom <= s.bottom + 1 && !(r.right > b.left && r.bottom > b.top && r.top < b.bottom)) ok[i] = 1;
            }
            for (i = 0; i < lines.length; i++) {
              var a = lines[i][0] + s.top - sc.scrollTop, z = lines[i][1] + s.top - sc.scrollTop, mid = (z - a) * 0.12; // (a line's box is higher than its letters)
              if (a + mid >= s.top - 1 && z - mid <= s.bottom + 1 && !(lines[i][3] > b.left && z - mid > b.top && a + mid < b.bottom)) seen[i] = 1;
            }
            was = sc.scrollTop;
            bar.querySelector('[aria-label="Next page"]').click();
            if (sc.scrollTop === was) break;
          }
          for (i = 0; i < els.length; i++) if (!ok[i]) bad.push('“' + (els[i].getAttribute('aria-label') || els[i].textContent || els[i].tagName) + '” is whole on no page');
          for (i = 0; i < lines.length; i++) if (!seen[i]) bad.push('a line of “' + lines[i][4].replace(/\s+/g, ' ').slice(0, 40) + '” at ' + Math.round(lines[i][0]) + ' to ' + Math.round(lines[i][1]) + ' is whole on no page (they begin at ' + tops.join(', ') + ', and are ' + sc.clientHeight + ' high, the buttons from ' + Math.round(sc.clientHeight - bar.offsetHeight - 10) + ')');
          done(bad.length ? bad.slice(0, 4).join('; ') : null);
        })
        // (where the last page begins hangs on how much is left: the foot of
        // the round buttons stood at its top only at some lengths)
        .step('the last page of “' + name + '”, at many lengths', function (done) {
          var bar = ST.layer().querySelector('.pager'), sc = bar.parentNode, area = sc.querySelector('textarea'), bad = [], n, k, was, tops = {}, many = 0;
          if (!area) return done();
          for (k = 0; k < 36; k++) {
            area.style.height = 60 + k * 17 + 'px';
            sc.scrollTop = 0;
            for (n = 0; n < 40; n++) { was = sc.scrollTop; bar.querySelector('[aria-label="Next page"]').click(); if (sc.scrollTop === was) break; }
            if (n === 40) bad.push('with a box ' + (60 + k * 17) + ' px high “Next page” never comes to an end');
            var top = sc.getBoundingClientRect().top;
            if (!tops[sc.scrollTop]) { tops[sc.scrollTop] = 1; many++; }
            U.each(sc.querySelectorAll('.wf .btn, .wf .input, .wf .wb-check, img'), function (e) {
              var r = e.getBoundingClientRect();
              if (r.height && r.height < sc.clientHeight * 0.55 && !bar.contains(e) && r.top < top - 1.5 && r.bottom > top + 1) bad.push('with a box ' + (60 + k * 17) + ' px high it begins ' + Math.round(r.bottom - top) + ' px before the end of “' + (e.getAttribute('aria-label') || e.alt || e.textContent || e.tagName) + '”');
            });
          }
          area.style.height = '';
          done(bad.length ? bad.length + ' of them: ' + bad.slice(0, 3).join('; ') : many < 4 ? 'it began at only ' + many + ' places' : null);
        });
      t.back();
    });
    ST.kit.restore(t);
  });
  });

  T('Forms: a search in a page, and a sign-in with every kind of field', function (t) {
    openPage(t, 'Harbour Gazette')
      .type('Search the Gazette', 'boats & rope');
    tapEl(t, 'Search', function () { return q('.wf .btn'); })
      .until(function () { return data().title === 'Received' && words().indexOf('GET: q=boats & rope') > -1; }, 'the page got it', 15000)
      .back()
      .until(function () { return data().title === 'Harbour Gazette'; }, 'back', 15000);
    openPage(t, 'Sign in')
      .ok(function () { return q('input[type="password"]') && q('input[aria-label="Name"]').value === 'Ada'; }, 'its fields')
      .type('Name', 'Grace')
      .type('Password', 'not a real one')
      .tap('Language: English').tap('Italiano')
      .see('Italiano');
    // the words stood 3 px low beside their box, and closer than in any list
    t.ok(function () {
      var bad = [];
      U.each(document.querySelectorAll('.wb-check'), function (c) {
        var wf = c.parentNode, word = wf.nextSibling, i = 0, rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        while (word && word.nodeType !== 3) word = word.firstChild || word.nextSibling;
        var s = word.nodeValue, r = document.createRange(), cs = getComputedStyle(word.parentNode), probe = KOS.ui.h('span', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' });
        while (/\s/.test(s.charAt(i))) i++;
        r.setStart(word, i); r.setEnd(word, i + 1);
        var left = r.getBoundingClientRect().left, b = c.getBoundingClientRect();
        word.parentNode.insertBefore(probe, word.nextSibling && word.nextSibling.nodeType === 3 ? word.nextSibling : wf.nextSibling);
        var ink = KOS.ui.rowsOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, 'S'), mid = probe.getBoundingClientRect().top - (ink.up - ink.down) / 2;
        probe.parentNode.removeChild(probe);
        if (Math.abs(mid - b.top - b.height / 2) > 0.05 * rem || Math.abs((left - b.right) / rem - 0.8) > 0.1) bad.push(c.getAttribute('aria-label') + ': box ' + (b.top + b.height / 2) + ', words ' + mid + ', ' + (left - b.right) + ' px between');
      });
      return bad.length ? bad.join('; ') : true;
    }, 'each box on the middle of its words, as far from them as in a list');
    tapEl(t, 'keep me', function () { return q('.wb-check[aria-label="Keep me signed in"]'); });
    tapEl(t, 'Sunday', function () { return q('.wb-check[aria-label="Sunday"]'); });
    tapEl(t, 'Saturday again', function () { return q('.wb-check[aria-label="Saturday"]'); })
      .ok(function () { return U.hasClass(q('.wb-check[aria-label="Saturday"]'), 'on') && !U.hasClass(q('.wb-check[aria-label="Sunday"]'), 'on'); }, 'one of the days, the other way round');
    tapEl(t, 'Sunday', function () { return q('.wb-check[aria-label="Sunday"]'); })
      .ok(function () { return U.hasClass(q('.wb-check[aria-label="Sunday"]'), 'on') && !U.hasClass(q('.wb-check[aria-label="Saturday"]'), 'on') && U.hasClass(q('.wb-check[aria-label="Keep me signed in"]'), 'on'); }, 'one of the days, and the tick')
      .type('A note', 'two words');
    tapEl(t, 'send it', function () { return q('.wf.f-button .btn'); })
      .see('Send the password?').see('others on the same network could read it')
      .tap('Cancel').noOverlay();
    tapEl(t, 'send it', function () { return q('.wf.f-button .btn'); })
      .tap('Send')
      .until(function () { return data().title === 'Received'; }, 'sent', 15000)
      .ok(function () { return words().indexOf('POST: day=sun; go=Sign in; h=7; keep=yes; lang=it; note=two words; pw=not a real one; who=Grace') > -1 || words(); }, 'every field came through')
      .kv('web', 'recent', function (v) { return v && v[0].title === 'Sign in' || JSON.stringify(v); })
      .tap('More').tap('Load again')
      .toast('This page is the answer to a form: send the form again');
    link(t, 'Back to the Gazette')
      .until(function () { return data().title === 'Harbour Gazette'; }, 'a link on from there', 15000)
      .back()
      .until(function () { return data().title === 'Received'; }, 'back to the answer, without sending again');
  });

  T('Scripts only, a file, plain text, an error, no such site', function (t) {
    openPage(t, 'A program')
      .see('Nothing to show here').see('this browser runs none');
    search(t, 'harbour').tap('Harbour maps')
      .see('maps.zip').see('The Kindle can’t open this kind of file.')
      .ok(function () { return !seek('Save to the Library'); }, 'nothing to save');
    search(t, 'harbour').tap('Harbour notes')
      .until(function () { return !!q('pre') && q('pre').textContent.indexOf('<b>as written</b>') > -1; }, 'plain text as it is', 15000);
    search(t, 'harbour').tap('Gone')
      .until(function () { return data().status === 404 && /error 404/.test(MF.title()); }, 'the site’s own words, and that it is an error', 15000)
      .see('The Gazette has no such page.')
      .kv('web', 'recent', function (v) { return !v || !v.some(function (x) { return /gone/.test(x.url); }); });
    search(t, 'harbour').tap('Shut')
      .see('The site didn’t send the page').see('127.0.0.1 answered with error 403: it doesn’t let this browser in.');
    t.launch('web').type(FIELD, 'http://127.0.0.1:1/x');
    enter(t, function () { return ST.layer().querySelector('.search input'); })
      .see('Couldn’t open the page').see('Couldn’t reach 127.0.0.1', 15000)
      .tap('Try again')
      .see('Couldn’t open the page')
      .api('GET', '/api/web?url=file:///etc/passwd', null, function (d, s) { return s === 400; })
      .api('GET', '/api/web/image?url=javascript:1', null, function (d, s) { return s === 400; });
  });

  T('Bookmarks: keep one, rename it, remove it; Find knows them', function (t) {
    openPage(t, 'Harbour Gazette')
      .tap('Bookmark this page')
      .toast('Bookmarked')
      .kv('web', 'marks', function (v) { return v && v.length === 1 && v[0].title === 'Harbour Gazette' || JSON.stringify(v); })
      .tap('Remove the bookmark')
      .toast('Bookmark removed')
      .tap('Bookmark this page')
      .back()
      .type(FIELD, '')
      .until(function () { return !!seek('Options for Harbour Gazette'); }, 'on the start page')
      .tap('Options for Harbour Gazette').tap('Rename');
    t.type('$input', 'The Gazette')
      .tap('Save')
      .see('The Gazette')
      ['do']('Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'gazette')
      .until(function () { return !!seek('The Gazette'); }, 'Find has it')
      .tap('The Gazette')
      .until(function () { return KOS.shell.current === 'web' && data() && data().title === 'Harbour Gazette'; }, 'and opens it', 15000)
      .ok(function () {
        var c = KOS.commands.match('example.org/news')[0], w = KOS.commands.match('web e-ink paper')[0];
        return c && c.app === 'web' && c.title === 'Open example.org/news' && w && w.title === 'Search the web for “e-ink paper”' && !KOS.commands.match('3.5 mm jack').some(function (x) { return x.app === 'web'; });
      }, 'an address or “web …” typed in Find opens the Browser')
      .launch('web')
      .tap('The Gazette')
      .until(function () { return data() && data().title === 'Harbour Gazette'; }, 'a bookmark opens its page', 15000)
      .tap('Back')
      .until(function () { return !!seek('Options for The Gazette'); }, 'the start page again')
      .tap('Options for The Gazette').tap('Remove')
      .see('Keep a page with the bookmark at its top');
  });

  T('Save to the Library, the text’s size, the address', function (t) {
    openPage(t, 'Harbour Gazette');
    link(t, 'the storm story')
      .until(function () { return data().article === true; }, 'the story', 15000)
      .tap('More').tap('Save to the Library')
      .toast(/^In the Library: The storm/, 15000)
      .tap('More').tap('Address')
      .see(/\/site\/story/).tap('OK').noOverlay();
    var size = 0;
    t['do']('the size now', function () { size = parseFloat(window.getComputedStyle(pg()).fontSize); })
      .tap('More').tap('Text size')
      .tap('More')
      .until(function () { return parseFloat(window.getComputedStyle(pg()).fontSize) > size; }, 'larger')
      .tap('Less')
      .until(function () { return Math.abs(parseFloat(window.getComputedStyle(pg()).fontSize) - size) < 0.5; }, 'and as it was')
      ['do']('close it', function () { ui.closeTopOverlay(); });
    t.step('take the article away again', function (done) {
      KOS.get('/api/fs/list?path=kindleos/user/Articles', function (e, list) {
        var l = (list || []).filter(function (f) { return /^The storm/.test(f.name); });
        (function next() { var f = l.pop(); if (!f) return done(); KOS.post('/api/fs/delete', { path: f.path }, next); })();
      });
    });
  });

  T('Another address from inside a page; pictures off; clearing', function (t) {
    openPage(t, 'Harbour Gazette');
    link(t, 'the storm story')
      .until(function () { return data().article === true; }, 'the story, two pages in', 15000);
    t.tap('More').tap('Search, or another address');
    t.type('$input', 'harbour')
      .tap('Go')
      .until(function () { return !pg() && !!seek('Harbour notes'); }, 'the search, with its results', 15000)
      .launch('web')
      .tap('More').tap('Pictures in pages: on')
      .toast('Pages open without pictures');
    openPage(t, 'Harbour Gazette')
      .ok(function () { return !q('img'); }, 'no pictures')
      .launch('web')
      .tap('More').tap('Pictures in pages: off')
      .toast('Pages show their pictures')
      .tap('More').tap('Clear browsing data')
      .see('Your bookmarks stay.')
      .tap('Clear')
      .toast('Cleared')
      .see('Pages you visit show here')
      .kv('web', 'recent', function (v) { return v && v.length === 0; })
      .api('GET', '/api/web/save', null, function (d, s) { return s === 405; })
      .api('GET', '/api/web/clear', null, function (d, s) { return s === 405; });
  });

  T('From a page: follow its site in News and come back; hold a word; a picture that doesn’t come', function (t) {
    t['do']('its first picture won’t come', function () {
      var real = window.Image;
      window.Image = function () {
        var none = {};
        window.Image = real;
        setTimeout(function () { none.onerror(); }, 30);
        return none;
      };
    });
    openPage(t, 'Harbour Gazette')
      .until(function () {
        var w = pg().querySelector('.nopic-w'), all = pg().querySelectorAll('img');
        for (var n = 0; n < all.length; n++) if (all[n].getAttribute('alt') && !U.hasClass(all[n], 'here')) return 'the web engine writes “' + all[n].getAttribute('alt') + '” where a picture isn’t yet';
        return !!w && w.textContent === 'The harbour' || (w ? 'it says “' + w.textContent + '”' : 'no words in its place');
      }, 'its words stand in its place, and nothing of the web engine’s own')
      .step('a page of the shell over it, and back', function (done) { KOS.shell.launch('clock', null, { stack: true }); setTimeout(function () { KOS.shell.back(); setTimeout(done, 200); }, 300); })
      .until(function () { return KOS.shell.current === 'web' && !!pg() && data().title === 'Harbour Gazette'; }, 'the page is still there');
    link(t, 'the storm story').until(function () { return data().article === true; }, 'the story', 15000);
    var word = '';
    t['do']('a word of it', function () { word = /[a-z]{4,}/.exec(q('p').textContent)[0]; });
    t.step('hold it', function (done) { ST.words.hold({ step: function (n, f) { f(done); return t; } }, function () { return q('p'); }, word); });
    t.until(function () { return ST.words.head() === word || ST.words.head(); }, 'its panel', 8000)
      .tap('Add note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v[0].body.indexOf(word) >= 0 && /127\.0\.0\.1|Gazette/.test(v[0].body) || JSON.stringify(v[0]); })
      ['do']('take the note away', function () { KOS.kv('notes').put('items', (KOS.kv('notes').peek('items', []) || []).slice(1)); })
      .wait(300).tap('More').tap('Follow this site in News')
      .until(function () { return KOS.shell.current === 'news'; }, 'News')
      .until(function () { return /Following Harbour News|Couldn’t follow it|You follow this one/.test(ST.norm(document.body.textContent)); }, 'follows it', 20000)
      .step('no sites again', function (done) {
        KOS.get('/api/news', function (e, d) { var l = (d && d.feeds) || []; (function next() { if (!l.length) return done(); KOS.api('POST', '/api/news/remove', { id: l.pop().id }, next); })(); });
      }).home();
  });
})();

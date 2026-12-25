/* Wikipedia (ui/js/apps/wiki.js, kernel/wiki.go, the stand-in in
 * kernel/wiki_fixture.go): the helpers; the start page (the featured article,
 * Saved and Recent empty, On this day and its full list); search (results,
 * no matches, offline and Try again); an article (the kernel's clean text:
 * facts, links, a red link, a formula, headings, a quote, nested lists, no
 * references, navboxes or pictures); links open the next article and Back
 * returns; a missing article; Contents; book-like page turns (no line cut at
 * the top); text size shared with the Library; Save, the place kept, the copy
 * read offline, Remove; Random; the language (a menu, another code, the
 * Italian stand-in without a daily feed); Clear recent; Find (saved and
 * recent articles, the "wiki …" command); offline packs (the stand-in's pack
 * of four articles, "Paper" only in it: found from the menu in the Store,
 * its page there, the download, Open; the pack's page by letter and its own
 * search; its articles without a connection, links by other names, Get the
 * latest version; search and Random without a connection; Installed, a
 * download that fails, Remove); the kernel's routes and what was sent to
 * Wikipedia.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Wikipedia', name, function (t) { ST.sa.adult(t); ST.mf.scrolling(t, 'pages'); fresh(t); return fn(t); }, o); };
  // articles, events and sections are data: one control each
  ST.alike('wiki', /^(E-Ink|Electronic paper|Lisbon|Inchiostro elettronico|Paper|Gone Away)$/, 'an article');
  ST.alike('wiki', /^Letter \S+, [#\d]+ articles?$/, 'a letter of a pack');
  ST.alike('wiki', /^an item in \S+ · [#\d]+ articles?$/, 'an article');
  ST.alike('wiki', /^Wikipedia essentials: Self-test$/, 'an offline pack');
  ST.alike('store', /^Wikipedia essentials: Self-test$/, 'an offline pack');
  ST.alike('wiki', /^(Etymology|History|Geography|Culture|Economy|Transport)$/, 'a section in Contents');
  ST.alike('wiki', /^#$/, 'a day’s event');
  ST.alike('wiki', /^(English|Deutsch|Español|Français|Italiano|Português|Ελληνικά|日本語)$/, 'a language');
  ST.alike('wiki', /^FEATURED TODAY|^Featured today/i, 'the featured article');

  // every test starts from no articles read, nothing saved, English
  function fresh(t) {
    D.put(t, 'wiki', 'saved', []);
    D.put(t, 'wiki', 'recent', []);
    D.put(t, 'wiki', 'pos', {});
    D.put(t, 'wiki', 'lang', 'en');
    D.del(t, 'wiki', 'today');
    pack(t, false);
    return offline(t, false);
  }
  // the stand-in's offline pack, on or off the Kindle
  var PACK = 'wikipack.en.selftest', PACK_NAME = 'Wikipedia essentials: Self-test';
  function pack(t, on) {
    return t.kernel('wiki-pack', { on: on }, function (r) { return r.state === 'pass' || r.detail; });
  }
  function meta() { var m = art() && art().querySelector('.wk-meta'); return m ? ST.norm(m.textContent) : ''; }
  function sectionTitles() {
    var s = ST.layer().querySelectorAll('.section-title'), out = [];
    for (var i = 0; i < s.length; i++) out.push(ST.norm(s[i].textContent));
    return out.join(' / ');
  }
  function offline(t, on) {
    return t.kernel('wiki-offline', { on: on }, function (r) { return r.state === 'pass' || r.detail; });
  }
  function art() { return ST.layer().querySelector('.wk-art'); }
  function artText() { var a = art(); return a ? ST.norm(a.textContent) : ''; }
  function rowsIn(sel) {
    var out = [], r = ST.layer().querySelectorAll(sel + ' .row');
    for (var i = 0; i < r.length; i++) {
      var s = r[i].querySelector('.r-sub');
      out.push(ST.norm(r[i].querySelector('.r-title').textContent) + (s ? ' | ' + ST.norm(s.textContent) : ''));
    }
    return out;
  }
  function sectionAfter(title) {
    var s = ST.layer().querySelectorAll('.section-title');
    for (var i = 0; i < s.length; i++) if (ST.norm(s[i].textContent).toLowerCase() === title.toLowerCase()) return s[i].nextSibling;
    return null;
  }
  function rowsOf(title) {
    var l = sectionAfter(title), out = [];
    if (!l) return out;
    var r = l.querySelectorAll('.row');
    for (var i = 0; i < r.length; i++) {
      var s = r[i].querySelector('.r-sub');
      out.push(ST.norm(r[i].querySelector('.r-title').textContent) + (s ? ' | ' + ST.norm(s.textContent) : ''));
    }
    return out;
  }
  // the first line on screen is whole: the scroller's top falls between two
  // paragraphs or exactly on a line of one
  function topLineWhole() {
    var a = art(), s = a && a.parentNode;
    while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|hidden|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentNode;
    if (!s) return 'no scroller';
    var top = s.getBoundingClientRect().top, ps = a.querySelectorAll('p, h2, h3, h4');
    for (var i = 0; i < ps.length; i++) {
      var r = ps[i].getBoundingClientRect();
      if (r.top < top - 0.5 && r.bottom > top + 0.5) {
        // the lines as drawn (the Kindle draws them a whole pixel apart:
        // 55 px for a computed 55.8)
        var pt = (parseFloat(getComputedStyle(ps[i]).paddingTop) || 0) + (parseFloat(getComputedStyle(ps[i]).borderTopWidth) || 0);
        var lh = KOS.ui.linePitch(ps[i]), off = (top - r.top - pt) % lh;
        return off < 1 || lh - off < 1 || 'a line is cut at the top (' + off.toFixed(1) + ' of ' + lh.toFixed(1) + ' px)' + ' in <' + ps[i].tagName + '> ' + i + ' “' + ps[i].textContent.slice(0, 24) + '”, box ' + Math.round(r.top - top) + '…' + Math.round(r.bottom - top) + ', lines at ' + lineTops(ps[i], top) + ', scrolled ' + s.scrollTop + ' of ' + s.clientHeight + ', line-height ' + getComputedStyle(ps[i]).lineHeight + ', margin ' + getComputedStyle(ps[i]).marginTop + ' ' + getComputedStyle(ps[i]).marginBottom;
      }
    }
    return true;
  }
  // where an element's lines are drawn, from the scroller's top (said when a check fails)
  function lineTops(el, top) {
    var rg = document.createRange(), out = [], last = null;
    rg.selectNodeContents(el);
    var rs = rg.getClientRects();
    for (var i = 0; i < rs.length; i++) { var y = Math.round(rs[i].top - top); if (y !== last) { out.push(y + '/' + Math.round(rs[i].height)); last = y; } }
    return out.slice(0, 14).join(' ');
  }
  function scrollTop() {
    var a = art(), s = a && a.parentNode;
    while (s && s !== document.body && !(s.scrollHeight > s.clientHeight + 4)) s = s.parentNode;
    return s ? s.scrollTop : -1;
  }

  T('The helpers: language names, reading time, keys', function (t) {
    var W = KOS.wiki;
    t.ok(function () { return W.langName('it') === 'Italiano' && W.langName('el') === 'Ελληνικά' && W.langName('nl') === 'NL' && W.langName('simple') === 'Simple English'; }, 'names, and the code for others')
      .ok(function () { return ST.norm(W.minutes(0)) === '1 min read' && ST.norm(W.minutes(2300)) === '10 min read'; }, 'at least a minute, 230 words a minute')
      .ok(function () { return W.packTitle({ name: 'Wikipedia essentials: English', lang: 'en' }) === 'Essentials' && W.packTitle({ name: 'Wikipedia essentials: Self-test', lang: 'en' }) === 'Essentials: Self-test' && W.packTitle({ name: 'Medicine', lang: 'it' }) === 'Medicine' && W.packTitle({ name: '', lang: 'en' }) === 'Offline pack'; }, 'a pack’s title on its page: without “Wikipedia” and its language')
      .ok(function () { return W.key('en', 'E-Ink') === 'en:e-ink'; }, 'a key ignores case');
  });

  T('The start page: the featured article, Saved and Recent empty, On this day and the whole day', function (t) {
    t.launch('wiki')
      .until(function () { return /^Wikipedia English$/.test(D.bar()); }, 'Wikipedia, in English')
      .see('Featured today').see('Capital of Portugal')
      .ok(function () { return rowsOf('Saved').join() === 'Save an article to read it without Wi-Fi' && rowsOf('Recent').join() === 'Articles you read show here'; }, 'Saved and Recent: one quiet row each')
      .ok(function () {
        var q = ST.layer().querySelector('.search .input').getBoundingClientRect(), c = ST.layer().querySelector('.wk-feat').getBoundingClientRect();
        var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return Math.abs(c.top - q.bottom - 1.1 * rem) < 1 || 'gap ' + (c.top - q.bottom) + ' px, want ' + 1.1 * rem;
      }, 'the featured card is 1.1rem under the search field')
      .until(function () {
        return rowsOf('On this day').join(' / ') === '1997 | The company behind E-Ink is founded. / 1147 | The siege of Lisbon ends. / 1 more from this day';
      }, 'two events, then 1 more from this day')
      .ok(function () { var l = ST.layer().querySelectorAll('.small.muted'); return l.length && /^From Wikipedia, the free encyclopedia\. Text under CC BY-SA 4\.0\.$/.test(ST.norm(l[l.length - 1].textContent)); }, 'the licence is named, last')
      .kv('wiki', 'today', function (v) { return !!v && v.featured && v.featured.title === 'Lisbon' && v.lang === 'en' || JSON.stringify(v); })
      .tap('1 more from this day')
      .until(function () { return /^On this day/.test(D.bar()); }, 'the whole day')
      .ok(function () { return rowsIn('.wk-day').length === 3; }, 'three events')
      .ok(function () { var r = ST.layer().querySelectorAll('.wk-day .row'); return !/ tap/.test(' ' + r[2].className) && !r[2].querySelector('.r-end'); }, 'an event without an article can’t be tapped')
      .tap('1997')
      .until(function () { return /^E-Ink/.test(D.bar()); }, 'the event’s article opens')
      .back()
      .until(function () { return /^On this day/.test(D.bar()); }, 'back to the day')
      .back()
      .tap('$.wk-feat', 'tap the featured article')
      .until(function () { return /^Lisbon Page 1 of \d+/.test(D.bar()); }, 'Lisbon opens')
      .back()
      .until(function () { return rowsOf('Recent').join(' / ') === 'Lisbon | Capital and largest city of Portugal / E-Ink | Paper-like display'; }, 'Recent: newest first, with the description')
      .tap({ text: 'Lisbon', 'in': '#view' })
      .until(function () { return /^Lisbon Page 1/.test(D.bar()); }, 'a recent article opens')
      .tap('Back')
      .until(function () { return /^Wikipedia English$/.test(D.bar()); }, 'Back returns to the start page');
  });

  T('Search: results open articles; no matches; offline, then Try again', function (t) {
    t.launch('wiki')
      .type('Search Wikipedia', 'ink', { enter: true })
      .until(function () { return rowsIn('').join(' / ') === 'E-Ink | Paper-like display / Electronic paper | Display technology'; }, 'two results with their descriptions')
      .notSee('Featured today')
      .tap('E-Ink')
      .until(function () { return /^E-Ink Page 1 of \d+/.test(D.bar()) || D.bar(); }, 'the article opens')
      .back()
      .until(function () { return rowsIn('').length === 2; }, 'the results are still there')
      .type('Search Wikipedia', 'zzzz', { enter: true })
      .see('No matches').see('Wikipedia has nothing for “zzzz”. Try other words.');
    offline(t, true)
      .type('Search Wikipedia', 'paper', { enter: true })
      .see('Couldn’t search').see('Couldn’t reach Wikipedia. Is the Kindle online?');
    offline(t, false)
      .tap('Try again')
      .until(function () { return rowsIn('').join(' / ') === 'E-Ink | Paper-like display / Electronic paper | Display technology' || rowsIn('').join(' / '); }, 'found once online')
      .type('Search Wikipedia', '', {})
      .until(function () { return !!sectionAfter('Saved'); }, 'clearing the field shows the start page again');
  });

  T('A fact’s value keeps together what is read as one', function (t) {
    var N = '\u00A0', L = [
      ['4 \u00D7 100 metres relay', '4' + N + '\u00D7' + N + '100' + N + 'metres relay'], // “4 × / 100 metres” (2026-12-24)
      ['71 (2024)', '71' + N + '(2024)'], ['Rank 5.67 (2023)', 'Rank 5.67' + N + '(2023)'],
      ['120000000 (2024)', '120000000 (2024)'], ['(4 years, 3 months)', '(4' + N + 'years, 3' + N + 'months)'],
      ['9' + N + '789 km', '9' + N + '789' + N + 'km'], ['4' + N + 'December' + N + '2023', '4 December 2023'],
      ['Lisbon (Portugal)', 'Lisbon (Portugal)'], ['', '']];
    t.ok(function () {
      for (var i = 0; i < L.length; i++) { var s = KOS.wiki.fact(L[i][0]); if (s !== L[i][1]) return L[i][0] + ' became ' + JSON.stringify(s); }
      return true;
    }, 'the no-break spaces are where they belong');
    // years after a name: "(1966– / 72)" stood in two lines (2026-12-24)
    t.ok(function () {
      function nb(w) { return '<span class="nb">' + w + '</span>'; }
      var W = [['Memot' + N + '(1966\u201372)' + N + '\u00B7 Saigon', 'Memot' + N + nb('(1966\u201372)') + N + '\u00B7 Saigon'],
        ['300\u2013400 men', nb('300\u2013400') + ' men'], ['20\u00B027\u203247\u2033E', nb('20\u00B027\u203247\u2033E')], ['Vincent Otti', 'Vincent Otti'], ['', '']];
      for (var i = 0; i < W.length; i++) { var s = KOS.wiki.whole(W[i][0]); if (s !== W[i][1]) return W[i][0] + ' became ' + JSON.stringify(s); }
      return true;
    }, 'a range of years is one piece');
  });

  // two of Romania's cyclists' lists ran into each other (25 Dec 2026)
  T('The names of lists: at the margin, bold, and nearer to their own list than to the one before', function (t) {
    var B = [{ k: 'h2', r: ['Cycling'] }, { k: 'p', r: ['Six cyclists represented the country.'] }, { k: 'p', r: [['Road race', 'ST Road race']] },
      { k: 'li', r: ['ST One'] }, { k: 'li', r: ['ST Two'] }, { k: 'p', r: ['Time trial'] }, { k: 'li', r: ['ST Three'] },
      { k: 'p', r: ['A sentence after a list.'] }, { k: 'p', r: ['They came in these places:'] }, { k: 'li', r: ['ST Four'] }];
    function p(i) { return art().querySelectorAll('.wk-h, p:not(.wk-source)')[i]; }
    function gap(i) { var a = p(i).getBoundingClientRect(), b = p(i + 1).getBoundingClientRect(); return (b.top - a.bottom) / parseFloat(window.getComputedStyle(p(i)).fontSize); }
    t['do']('an article of its own', function () {
      var real = KOS.get;
      KOS.get = function (path, cb, o) {
        if (/^\/api\/wiki\/article/.test(path)) { setTimeout(function () { cb(null, { title: 'ST Games', lang: 'en', url: 'https://en.wikipedia.org/wiki/ST_Games', words: 60, facts: [], fetched: Date.now(), sections: [], blocks: B }, 200); }, 0); return; }
        return real.apply(KOS, arguments);
      };
    }).launch('wiki', { title: 'ST Games', lang: 'en', only: true })
      .until(function () { return art() && art().querySelectorAll('p.wk-li').length === 4; }, 'the article')
      .ok(function () {
        var l = art().querySelectorAll('.wk-lab');
        return l.length === 2 && ST.norm(l[0].textContent) === 'Road race' && ST.norm(l[1].textContent) === 'Time trial' || l.length + ' names';
      }, 'two names; a sentence and “They came in these places:” are none')
      .ok(function () {
        var a = window.getComputedStyle(p(2)), b = window.getComputedStyle(p(8));
        return parseFloat(a.textIndent) === 0 && /^(bold|700)$/.test(a.fontWeight) && parseFloat(b.textIndent) > 10 || a.textIndent + ' ' + a.fontWeight + ', ' + b.textIndent;
      }, 'at the margin and bold; the sentence is indented')
      .ok(function () {
        var before = gap(4), after = gap(5), item = gap(3), text = gap(6);
        return before > after * 1.8 && Math.abs(after - item) < 0.05 && Math.abs(text - 0.8) < 0.05 || [before, after, item, text].map(function (x) { return x.toFixed(2); }).join(' ');
      }, 'the room before a name, after it, between two lines, and before a paragraph');
  });

  T('An article: the kernel’s clean text, facts, links, and the source', function (t) {
    t.launch('wiki', { title: 'Electronic ink', lang: 'en', only: true })
      .until(function () { return (KOS.settings.get('font') === 'mono' ? /^E-Ink Page 1 of [23] · (50|33)%$/ : /^E-Ink Page 1 of 2 · 50%$/).test(D.bar()) || D.bar(); }, 'a redirect opens E-Ink, on two pages (three in Mono’s wide letters)')
      .ok(function () { return ST.norm(art().querySelector('h1').textContent) === 'E-Ink' && ST.norm(art().querySelector('.wk-meta').textContent) === 'Paper-like display · Wikipedia · English · 1 min read'; }, 'the title, then the description, the language and the reading time')
      .ok(function () {
        var rows = art().querySelectorAll('.wk-facts tr'), out = [];
        for (var i = 0; i < rows.length; i++) out.push(ST.norm(rows[i].cells[0].textContent) + ' ' + ST.norm(rows[i].cells[1].textContent));
        return out.join(' / ') === 'Founded 1997 / Founders Joseph Jacobson · Barrett Comiskey / Headquarters Billerica, Massachusetts' || out.join(' / ');
      }, 'the infobox as facts (no reference marks)')
      // Wikipedia joins whole dates with spaces that don't break: a narrow column broke "2023" in the middle
      .ok(function () { var f = art().querySelectorAll('.wk-facts td')[1].textContent; return f === 'Joseph\u00A0Jacobson\u00A0· Barrett\u00A0Comiskey' || f; }, 'the dot between two facts stays with the first, and each fact is whole')
      .ok(function () {
        var ls = art().querySelectorAll('a[data-t]'), out = [];
        for (var i = 0; i < ls.length; i++) out.push(ls[i].textContent + '→' + ls[i].getAttribute('data-t'));
        return out.join(', ') === 'electronic paper→Electronic paper, Media Lab→Media Lab, Electronic paper→Electronic paper' || out.join(', ');
      }, 'links to articles; the red link and the outside site are plain text')
      .ok(function () { var x = artText(); return x.indexOf('The paper tablet uses it too.') > -1 && x.indexOf('the shade follows s = k \u00b7 q\u00b2.') > -1; }, 'a red link’s text and a formula stay in the sentence')
      .ok(function () {
        var hs = art().querySelectorAll('h2, h3'), out = [];
        for (var i = 0; i < hs.length; i++) out.push(hs[i].tagName + ' ' + ST.norm(hs[i].textContent));
        return out.join(', ') === 'H2 History, H3 Patents, H2 See also' || out.join(', ');
      }, 'headings; empty Gallery, References and External links are left out')
      .ok(function () { var q = art().querySelector('p.wk-q'); return q && ST.norm(q.textContent) === 'An electronic analogue of paper.'; }, 'the quote')
      .ok(function () { var l = art().querySelectorAll('p.wk-li'); return l.length === 4 && / wk-l1/.test(' ' + l[1].className) && ST.norm(l[1].textContent) === 'Microcapsules'; }, 'list items, the nested one indented')
      .ok(function () { var x = artText(); return x.indexOf('For the ink in pens') < 0 && x.indexOf('A reader') < 0 && x.indexOf('Displays · Paper') < 0 && x.indexOf('A source.') < 0 && x.indexOf('citation needed') < 0; }, 'no hatnote, picture caption, navbox, references or [citation needed]')
      .ok(function () { return /From Wikipedia, the free encyclopedia, under CC BY-SA 4\.0\. https:\/\/en\.wikipedia\.org\/wiki\/E-Ink$/.test(ST.norm(art().querySelector('.wk-source').textContent)); }, 'the source and licence at the end')
      .ok(function () { return art().getAttribute('lang') === 'en'; }, 'the text says its language (for hyphenation)');
    D.click(t, '.wk-art a[data-t="Electronic paper"]', 'tap the link “electronic paper”')
      .until(function () { return /^Electronic paper /.test(D.bar()); }, 'the linked article opens')
      // Wikipedia's formulas were nowhere (24 Dec 2026), and 10⁴ was "104"
      .ok(function () {
        var ps = art().querySelectorAll('p'), i, f = null, w = 0;
        for (i = 0; i < ps.length; i++) if (ps[i].className === 'wk-f') f = ps[w = i];
        if (!f) return 'no formula';
        var em = parseFloat(getComputedStyle(f).fontSize), in1 = f.getBoundingClientRect().left - ps[w - 1].getBoundingClientRect().left;
        return ST.norm(f.textContent) === 'C = (L₁ + r)/L₂,' && ST.norm(ps[w - 1].textContent) === 'Its contrast is' && ST.norm(ps[w + 1].textContent) === 'at 10⁴ lux too.' &&
          Math.abs(in1 - 1.2 * em) < 1.5 || [ST.norm(ps[w - 1].textContent), ST.norm(f.textContent), ST.norm(ps[w + 1].textContent), in1, em].join(' | ');
      }, 'a formula has a line of its own, where a paragraph begins')
      .back()
      .until(function () { return /^E-Ink /.test(D.bar()); }, 'Back returns to E-Ink')
      .launch('wiki', { title: 'Nothing here', lang: 'en', only: true })
      .see('No such article').see('Wikipedia has no article called “Nothing here”.')
      .ok(function () { return /^Nothing here Not found$/.test(D.bar()); }, 'the bar says Not found');
  });

  T('A long article: Contents jumps to a section, pages turn a whole line at a time, text size', function (t) {
    var before = 0;
    D.put(t, 'library', 'prefs', { fontSize: 1.15 });
    t.launch('wiki', { title: 'Lisbon', lang: 'en', only: true })
      .until(function () { return /^Lisbon Page 1 of \d+/.test(D.bar()); }, 'Lisbon, on many pages')
      .tap('Contents')
      .until(function () { var r = rowsIn('#overlay .wk-toc'); return r.join(',') === 'Lisbon,Etymology,History,Geography,Culture,Economy,Transport' || r.join(','); }, 'the article, then its sections')
      .tap({ text: 'Economy', 'in': '#overlay' })
      .noOverlay()
      .until(function () {
        var hd = null, hs = art().querySelectorAll('h2');
        for (var i = 0; i < hs.length; i++) if (ST.norm(hs[i].textContent) === 'Economy') hd = hs[i];
        var s = hd && hd.parentNode;
        while (s && !(s.scrollHeight > s.clientHeight + 4)) s = s.parentNode;
        var d = hd.getBoundingClientRect().top - s.getBoundingClientRect().top;
        return d >= 0 && d < 8 || 'Economy is ' + d + ' px from the top';
      }, 'Economy is at the top of the screen')
      .ok(function () { var m = /Page (\d+) of (\d+)/.exec(D.bar()); return m && +m[1] > 1 && +m[1] < +m[2]; }, 'the bar says which page')
      .tap('Contents')
      .tap({ text: 'Lisbon', 'in': '#overlay' })
      .until(function () { return scrollTop() === 0; }, 'the article’s own row goes back to the top')
      ['do']('note the place', function () { before = scrollTop(); })
      .tap('Next page')
      .until(function () { return scrollTop() > before; }, 'a page on')
      .ok(topLineWhole, 'no line is cut at the top')
      .tap('Next page')
      .ok(topLineWhole, 'nor on the next page')
      .tap('Previous page')
      .ok(topLineWhole, 'nor going back')
      .ok(function () { return /^Lisbon Page 2 of /.test(D.bar()); }, 'page 2, said at once')
      .tap('Text size')
      .tap({ text: 'More', 'in': '#overlay' })
      .kv('library', 'prefs', function (v) { return !!v && v.fontSize === 1.25 || JSON.stringify(v); })
      .ok(function () { var a = document.querySelectorAll('#view .wk-art'); return a.length && a[a.length - 1].style.fontSize === '1.25rem' || 'no bigger text'; }, 'the text grows')
      .tap({ text: 'Less', 'in': '#overlay' })
      .kv('library', 'prefs', function (v) { return !!v && v.fontSize === 1.15 || JSON.stringify(v); })
      .see('Articles here and texts in the Library share this size.')
      .tap('$#overlay .scrim').noOverlay();
    // more pages: a page that ends in the gap between two paragraphs took a
    // blind step and cut the next one's first line (the Kindle, 2026-12-22)
    function turn(n) {
      t.step('turn page ' + n, function (done) {
        var m = /Page (\d+) of (\d+)/.exec(D.bar()), b = pick('Next page');
        if (!m || +m[1] >= +m[2] || !b) return done();
        ST.press(b);
        setTimeout(function () { var w = topLineWhole(); done(w === true ? null : 'turn ' + n + ' (' + D.bar() + '): ' + w); }, 400);
      });
    }
    for (var n = 1; n <= 8; n++) turn(n);
  });

  // A finger that goes from y to y2 on el, as the Kindle reports it.
  function drag(el, y, y2) {
    function send(n, py) {
      var e = document.createEvent('HTMLEvents'), at = { clientX: 300, clientY: py };
      e.initEvent(n, true, true);
      e.touches = n === 'touchend' ? [] : [at];
      e.changedTouches = [at];
      el.dispatchEvent(e);
    }
    send('touchstart', y);
    for (var i = 1; i <= 5; i++) send('touchmove', y + (y2 - y) * i / 5);
    send('touchend', y2);
  }
  function toc() { return document.querySelector('#overlay .sheet-body'); }
  function inSight(text) {
    var b = toc(), l = b ? b.querySelectorAll('.row') : [], v = b && b.getBoundingClientRect();
    for (var i = 0; i < l.length; i++) {
      var r = l[i].getBoundingClientRect();
      if (ST.norm(l[i].querySelector('.r-title').textContent) === text) return r.top >= v.top - 1 && r.bottom <= Math.min(v.bottom, window.innerHeight) + 1;
    }
    return false;
  }

  // The user, 2026-12-23: "when I open an article and click its contents i'm
  // not able to scroll them, also wikipedia is not respecting the scroll rules".
  T('Contents longer than the screen: scrolled by finger or page by page, as Settings say', function (t) {
    ST.mf.scrolling(t, 'finger');
    t.launch('wiki', { title: 'Tall ships', lang: 'en', only: true })
      .until(function () { return /^Tall ships \d+%$/.test(D.bar()) || D.bar(); }, 'the article follows the finger')
      .ok(function () { return !pick('Next page'); }, 'and has no page buttons')
      .tap('Contents')
      .until(function () { return !!toc() && rowsIn('#overlay .wk-toc').length === 49 && inSight('Era 1') && !inSight('Crews of era 12'); }, '49 rows, more than fit')
      ['do']('drag them up', function () { drag(toc(), 1200, 300); })
      .until(function () { return Math.abs(toc().scrollTop - 900) < 12 || 'they moved ' + toc().scrollTop + ' px for 900'; }, 'they follow the finger')
      ['do']('and to the end', function () { for (var i = 0; i < 5; i++) drag(toc(), 1300, 200); })
      .until(function () { return inSight('Crews of era 12'); }, 'the last section can be reached')
      .wait(700)
      .tap({ text: 'Crews of era 12', 'in': '#overlay' }).noOverlay()
      .until(function () { var hs = art().querySelectorAll('.wk-h'), d = hs[hs.length - 1].getBoundingClientRect().top; return d > 0 && d < window.innerHeight * 0.95; }, 'and opened')
      .tap('Contents')
      .until(function () { return ST.norm((document.querySelector('#overlay .wk-now') || {}).textContent || '') === 'Crews of era 12Here' && inSight('Crews of era 12'); }, 'the contents open where the reader is')
      .tap('$#overlay .scrim').noOverlay();
    ST.mf.scrolling(t, 'pages');
    t.launch('wiki', { title: 'Tall ships', lang: 'en', only: true })
      .until(function () { return /^Tall ships Page 1 of \d+/.test(D.bar()) || D.bar(); }, 'the article turns pages')
      .tap('Contents')
      .until(function () { var b = toc() && toc().querySelector('.pager'); return !!b && /^1 \/ [3-9]$/.test(ST.norm(b.textContent)) || (b ? b.textContent : 'no page buttons'); }, 'the contents have pages too')
      ['do']('to the last page', function () { for (var i = 0; i < 8; i++) toc().querySelector('[aria-label="Next page"]').click(); })
      .until(function () { return inSight('Crews of era 12') && /^(\d+) \/ \1$/.test(ST.norm(toc().querySelector('.pager').textContent)); }, 'the last section, on the last page')
      .tap('$#overlay .scrim').noOverlay();
  });

  T('A big article: its beginning at once, the rest behind it without moving a line; opened again, all of it at once', function (t) {
    var first = 0, began = 0;
    function slow(on) { return t.kernel('wiki-offline', { on: false, slow: on, forget: on }, function (r) { return r.state === 'pass' || r.detail; }); }
    function line() { return Math.round(art().querySelector('.wk-first').getBoundingClientRect().top); }
    ST.mf.scrolling(t, 'finger');
    slow(true);
    t['do']('note the time', function () { began = Date.now(); })
      .launch('wiki', { title: 'Tall ships', lang: 'en', only: true })
      .until(function () { return !!art() && !!art().querySelector('.wk-rest') && /The rest of the article is on its way/.test(artText()) || D.bar() + ' ' + (Date.now() - began) + ' ms: ' + artText().slice(0, 60) + '…' + artText().slice(-60); }, 'the beginning is there, the rest is announced')
      .ok(function () { return Date.now() - began < 2400 || 'after ' + (Date.now() - began) + ' ms'; }, 'before the whole article could be')
      .ok(function () { first = line(); return !pick('Save for reading offline') && !/Era 1/.test(artText()); }, 'only the beginning')
      .until(function () { return /Crews of era 12, paragraph 3/.test(artText()) && !art().querySelector('.wk-rest'); }, 'then the rest', 6000)
      .ok(function () { return line() === first || 'the text moved from ' + first + ' to ' + line(); }, 'nothing on the screen moved')
      .ok(function () { return art().querySelectorAll('.wk-h').length === 48 && art().querySelectorAll('p').length === 110 || art().querySelectorAll('p').length + ' paragraphs'; }, 'every part once')
      .until(function () { return !!pick('Save for reading offline') && !!pick('Contents'); }, 'now it can be saved, and has its contents')
      .ok(function () { return art().querySelectorAll('h1').length === 1 && art().querySelectorAll('.wk-meta').length === 1; }, 'once each')
      .wait(500)
      .back()
      ['do']('note the time', function () { began = Date.now(); })
      .launch('wiki', { title: 'Tall ships', lang: 'en', only: true })
      .until(function () { return /Crews of era 12, paragraph 3/.test(artText()); }, 'read before: all of it')
      .ok(function () { return Date.now() - began < 2400 || 'after ' + (Date.now() - began) + ' ms'; }, 'at once');
    slow(false);
  });

  T('A big article whose rest doesn’t come: it says so in its place, and Try again brings it; a word of it into a note', function (t) {
    var get = null;
    function slow(on) { return t.kernel('wiki-offline', { on: false, slow: on, forget: on }, function (r) { return r.state === 'pass' || r.detail; }); }
    ST.mf.scrolling(t, 'finger');
    slow(true);
    t['do']('only the beginning gets through', function () {
      get = KOS.get;
      KOS.get = function (path, cb, o) { return get.call(KOS, path, /wiki\/article/.test(path) && !/first=1/.test(path) ? function () { cb(new Error('the connection went'), null, 502); } : cb, o); };
    })
      .launch('wiki', { title: 'Tall ships', lang: 'en', only: true })
      .see('The rest of the article didn’t come.', 9000).see('Tall ships')
      ['do']('the connection is back', function () { KOS.get = get; });
    slow(false);
    t.tap('Try again').until(function () { return /Crews of era 12, paragraph 3/.test(artText()) && !art().querySelector('.wk-rest'); }, 'the rest', 9000);
    ST.words.hold(t, art, 'ships'); ST.words.shows(t, 'ships').tap('Add note').toast('Kept in Notes')
      .ok(function () { var n = (KOS.kv('notes').peek('items', []) || [])[0]; return n && /— Tall ships, Wikipedia$/.test(n.body) || JSON.stringify(n && n.body); }, 'and where it is from');
    ST.mf.dropNotes(t, function (n) { return n.title === 'ships'; });
  });

  T('Following the finger: how much is read, and a saved article’s very place', function (t) {
    function sc() { var s = art().parentNode; while (s && !(s.scrollHeight > s.clientHeight + 4)) s = s.parentNode; return s; }
    ST.mf.scrolling(t, 'finger');
    t.launch('wiki', { title: 'Lisbon', lang: 'en', only: true })
      .until(function () { return /^Lisbon [1-9]\d?%$/.test(D.bar()) || D.bar(); }, 'how much is read, no pages')
      .ok(function () { return !pick('Next page'); }, 'no page buttons')
      .tap('Save for reading offline')
      ['do']('scroll a little', function () { sc().scrollTop = 211; })
      .wait(900)
      .back()
      .launch('wiki', { title: 'Lisbon', lang: 'en', only: true })
      .until(function () { return !!art() && !!sc() && Math.abs(sc().scrollTop - 211) < 6 || D.bar(); }, 'the same place')
      .tap('Remove from Saved')
      ['do']('to the end', function () { sc().scrollTop = 1e6; })
      .until(function () { return D.bar() === 'Lisbon 100%' || D.bar(); }, 'all of it read');
  });

  T('Save: in Saved with the reading time, the place kept, read offline, Remove', function (t) {
    var pos1 = 0;
    t.launch('wiki', { title: 'Lisbon', lang: 'en' })
      .until(function () { return /^Lisbon Page 1/.test(D.bar()); }, 'Lisbon opens over the start page')
      .tap('Save for reading offline')
      .toast('Saved: it opens without Wi-Fi too')
      .ok(function () { return D.on(pick('Remove from Saved')); }, 'the bookmark is on')
      .kv('wiki', 'saved', function (v) { return v && v.length === 1 && v[0].title === 'Lisbon' && v[0].lang === 'en' && v[0].words > 200 || JSON.stringify(v); })
      .tap('Next page')
      .kv('wiki', 'pos', function (v) { if (v && v['en:lisbon'] > 0) { pos1 = v['en:lisbon']; return true; } return JSON.stringify(v); })
      // Back right after a page turn: the place is still written (it was
      // read 0.6 s later from the closed page, as 0)
      .tap('Next page')
      .back()
      .kv('wiki', 'pos', function (v) { return !!v && v['en:lisbon'] > pos1 || 'the place is ' + JSON.stringify(v) + ' after ' + pos1; })
      .wait(900)
      .kv('wiki', 'pos', function (v) { return !!v && v['en:lisbon'] > pos1 || 'a late write lost the place: ' + JSON.stringify(v); })
      .until(function () { return /^Lisbon \| Capital and largest city of Portugal · \d+ min read$/.test(rowsOf('Saved').join()) || rowsOf('Saved').join(); }, 'Saved: Lisbon, its description and reading time');
    offline(t, true)
      .tap({ text: 'Lisbon', 'in': '.list' })
      .until(function () { return art() && /Economy, paragraph 7/.test(artText()); }, 'offline, the kept copy opens')
      .until(function () { return scrollTop() > 0; }, 'where it was left')
      .ok(topLineWhole, 'and no line cut at the top')
      .back()
      .launch('wiki', { title: 'Tagus', lang: 'en', only: true })
      .see('Couldn’t open the article').see('Saved articles open without Wi-Fi.')
      .tap('Try again')
      .see('Couldn’t open the article');
    offline(t, false)
      .tap('Try again')
      .see('No such article')
      .launch('wiki', { title: 'Lisbon', lang: 'en', only: true })
      .tap('Remove from Saved')
      .toast('Removed from Saved')
      .kv('wiki', 'saved', function (v) { return !!v && v.length === 0 || JSON.stringify(v); })
      .kv('wiki', 'pos', function (v) { return !!v && v['en:lisbon'] === undefined || JSON.stringify(v); })
      .ok(function () { return !D.on(pick('Save for reading offline')); }, 'the bookmark is off');
  });

  T('Random, the language (a menu, another code, a Wikipedia without a daily feed), Clear recent', function (t) {
    t.launch('wiki')
      .tap('Random article')
      .toast('Picking an article…')
      .until(function () { return /^Electronic paper /.test(D.bar()); }, 'the stand-in’s random article')
      .back()
      .tap('More')
      .tap({ text: 'Language: English', 'in': '#overlay' })
      .until(function () { var m = ST.layer().querySelectorAll('.menu-item'); return m.length === 9 && !!m[0].querySelector('svg') && !m[1].querySelector('svg'); }, 'eight languages and Another language…, the current one ticked')
      .tap({ text: 'Italiano', 'in': '#overlay' })
      .until(function () { return D.bar() === 'Wikipedia Italiano'; }, 'Wikipedia in Italian')
      .kv('wiki', 'lang', function (v) { return v === 'it' || JSON.stringify(v); })
      .until(function () { return !ST.layer().querySelector('.wk-feat') && !sectionAfter('On this day') && !!sectionAfter('Saved'); }, 'no daily feed in this Wikipedia: no featured article, no On this day')
      .type('Search Wikipedia', 'inchiostro', { enter: true })
      .tap('Inchiostro elettronico')
      .until(function () { return art() && /Wikipedia · Italiano/.test(artText()) && artText().indexOf('Fonte.') < 0 && /Nasce nel 1997 : al MIT\./.test(artText()); }, 'the Italian article, its Note section left out, its spacing kept')
      .back()
      .type('Search Wikipedia', '', {})
      .tap('More')
      .tap({ text: 'Language: Italiano', 'in': '#overlay' })
      .tap({ text: 'Another language…', 'in': '#overlay' })
      .tap({ text: 'Cancel', 'in': '#overlay' })
      .noOverlay()
      .kv('wiki', 'lang', function (v) { return v === 'it' || JSON.stringify(v); })
      .tap('More')
      .tap({ text: 'Language: Italiano', 'in': '#overlay' })
      .tap({ text: 'Another language…', 'in': '#overlay' })
      .type('$#overlay input', 'x!')
      .tap({ text: 'Use it', 'in': '#overlay' })
      .see('That isn’t a Wikipedia code: two or three letters, such as “nl”')
      .type('$#overlay input', 'EN')
      .tap({ text: 'Use it', 'in': '#overlay' })
      .until(function () { return D.bar() === 'Wikipedia English'; }, 'back to English')
      .until(function () { return rowsOf('Recent').join(' / ') === 'Inchiostro elettronico | Tecnologia di visualizzazione · Italiano / Electronic paper | Display technology' || rowsOf('Recent').join(' / '); }, 'Recent: an article in another language says which')
      .tap('More')
      .tap({ text: 'Clear recent articles', 'in': '#overlay' })
      .toast('Recent articles cleared')
      .until(function () { return rowsOf('Recent').join() === 'Articles you read show here'; }, 'Recent is empty')
      .kv('wiki', 'recent', function (v) { return !!v && v.length === 0 || JSON.stringify(v); })
      .tap('More')
      .notSee('Clear recent articles')
      .tap('$#overlay .scrim').noOverlay();
  });

  T('Find: saved and recent articles; “wiki …” looks it up', function (t) {
    D.put(t, 'wiki', 'saved', [{ title: 'Lisbon', lang: 'en', desc: 'Capital of Portugal', words: 900, at: 2 }]);
    D.put(t, 'wiki', 'recent', [{ title: 'Lisbon', lang: 'en', desc: 'Capital of Portugal', at: 2 }, { title: 'E-Ink', lang: 'en', desc: 'Paper-like display', at: 1 }]);
    t.tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'lisb')
      .until(function () { return rowsOf('Wikipedia').join(' / ') === 'Lisbon | Saved · Capital of Portugal'; }, 'Lisbon once, as saved')
      .tap({ text: 'Lisbon', 'in': '#view' })
      .until(function () { return /^Lisbon Page/.test(D.bar()); }, 'the article opens')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'Back returns to Find')
      .type('Search apps, notes, tasks, events…', 'paper-like')
      .until(function () { return rowsOf('Wikipedia').join() === 'E-Ink | Paper-like display'; }, 'a recent article by its description')
      .type('Search apps, notes, tasks, events…', 'wiki electronic paper')
      .until(function () { return rowsOf('Do').join() === 'Look up “electronic paper” on Wikipedia | Wikipedia · English'; }, 'Do: look it up')
      .tap('Look up “electronic paper” on Wikipedia')
      .until(function () { return KOS.shell.current === 'wiki' && rowsIn('').join(' / ') === 'E-Ink | Paper-like display / Electronic paper | Display technology' || KOS.shell.current + ': ' + rowsIn('').join(' / '); }, 'Wikipedia opens with the results');
  });

  T('Offline packs: found from the menu, the Store’s page, the download, Open', function (t) {
    t.launch('wiki')
      .until(function () { return !!sectionAfter('Saved'); }, 'the start page')
      .ok(function () { return !sectionAfter('Offline packs'); }, 'no pack yet: no section for them')
      .tap('More')
      .tap({ text: 'Offline packs', 'in': '#overlay' })
      .until(function () { return KOS.shell.current === 'store' && D.bar() === 'Offline packs'; }, 'the Store opens on its packs', 15000)
      .see('A small Wikipedia that lives on your Kindle: its articles open in the Wikipedia app with Wi-Fi off.')
      .until(function () { return rowsIn('').length === 1 && /^Wikipedia essentials: Self-test \| 4 Wikipedia articles to read with Wi-Fi off\.$/.test(rowsIn('')[0]) || rowsIn('').join(' / '); }, 'one pack, with what it holds')
      .tap(PACK_NAME)
      .until(function () { return D.bar() === PACK_NAME; }, 'the pack’s page')
      .ok(function () {
        var rows = ST.layer().querySelectorAll('.sto-info tr'), out = [];
        for (var i = 0; i < rows.length; i++) out.push(ST.norm(rows[i].cells[0].textContent) + '=' + ST.norm(rows[i].cells[1].textContent));
        var s = out.join(' / ');
        return /Kind=Offline pack/.test(s) && /Articles=4/.test(s) && /Language=English/.test(s) && /Licence=CC BY-SA 4\.0, Wikipedia’s contributors/.test(s) && !/Permissions/.test(s) && /Version=2026\.12\.1/.test(s) || s;
      }, 'its kind, articles, language and licence; no permissions (it is text)')
      .see('4 articles as of December 2026')
      .tap(/^Download · /)
      .toast(PACK_NAME + ' installed: tap Open', 30000)
      .until(function () { return !!pick('Open') && !!pick('Remove from this Kindle'); }, 'the page offers Open and Remove')
      .api('GET', '/api/wiki/packs', null, function (d) { var p = d.packs; return p.length === 1 && p[0].id === PACK && p[0].articles === 4 && p[0].lang === 'en' && p[0].size > 1000 || JSON.stringify(d); })
      .api('GET', '/api/store/installed', null, function (l) { for (var i = 0; i < l.length; i++) if (l[i].id === PACK) return 'a pack was listed as an app'; return true; })
      .kernel('fixtures-log', {}, function (r) {
        var got = (r.data || []).filter(function (e) { return e.kind === 'wikipack'; });
        return got.length > 0 || 'the pack was never downloaded from the stand-in';
      })
      .tap('Open')
      .until(function () { return KOS.shell.current === 'wiki' && D.barIs('Essentials: Self-test 4 articles · English') || D.bar(); }, 'Open shows the pack in Wikipedia', 10000)
      .back()
      .until(function () { return rowsOf('Offline packs').join() === PACK_NAME + ' | 4 articles · December 2026' || rowsOf('Offline packs').join(); }, 'the start page lists it, with its month')
      .ok(function () { return /^Offline packs \/ Saved \/ Recent/i.test(sectionTitles()) || sectionTitles(); }, 'above Saved')
      .tap(PACK_NAME)
      .until(function () { return D.barIs('Essentials: Self-test 4 articles · English') || D.bar(); }, 'its row opens the pack')
      .back()
      .until(function () { return !!sectionAfter('Offline packs'); }, 'back on the start page')
      .tap('More')
      .until(function () { return !!pick({ text: 'More offline packs', 'in': '#overlay' }); }, 'the menu now says More offline packs')
      .tap({ text: 'More offline packs', 'in': '#overlay' })
      .until(function () { return KOS.shell.current === 'store' && D.bar() === 'Offline packs'; }, 'and it opens the Store’s packs too', 15000)
      .launch('wiki')
      .until(function () { return !!sectionAfter('Saved'); }, 'Wikipedia again');
    pack(t, false)
      .until(function () { return !sectionAfter('Offline packs'); }, 'a pack removed leaves the start page at once');
  });

  T('A pack’s page: its articles by letter, the letters before and after, All letters, its own search', function (t) {
    pack(t, true);
    t.launch('wiki', { pack: PACK })
      .until(function () { return D.barIs('Essentials: Self-test 4 articles · English') || D.bar(); }, 'the pack’s page opens')
      .until(function () { return sectionTitles() === 'E · 2 articles' || sectionTitles(); }, 'the first letter')
      .ok(function () { return rowsIn('').join(' / ') === 'E-Ink | Paper-like display · 1 min read / Electronic paper | Display technology · 1 min read' || rowsIn('').join(' / '); }, 'its articles, with description and reading time')
      .ok(function () { return pick('The letter before').disabled && !pick('The next letter').disabled && ST.norm(pick('The next letter').textContent) === 'L ›'; }, 'nothing before E; L is next')
      .see('As Wikipedia was in December 2026. Text under CC BY-SA 4.0.')
      .tap('The next letter')
      .until(function () { return sectionTitles() === 'L · 1 article' && /^Lisbon \| Capital and largest city of Portugal · \d+ min read$/.test(rowsIn('').join(' / ')) || sectionTitles() + ': ' + rowsIn('').join(' / '); }, 'L: Lisbon')
      .ok(function () { return ST.norm(pick('The letter before').textContent) === '‹ E' && ST.norm(pick('The next letter').textContent) === 'P ›'; }, 'E before, P after')
      .tap('All letters')
      .until(function () {
        var b = document.querySelectorAll('#overlay .wk-letters .btn'), out = [];
        for (var i = 0; i < b.length; i++) out.push(ST.norm(b[i].textContent) + (/ on/.test(' ' + b[i].className) ? '*' : ''));
        return out.join(' ') === 'E L* P' || out.join(' ');
      }, 'every letter the pack has, the one shown marked')
      .ok(function () {
        var b = document.querySelectorAll('#overlay .wk-letters .btn'), r0 = b[0].getBoundingClientRect(), r1 = b[1].getBoundingClientRect(), r2 = b[2].getBoundingClientRect();
        return Math.abs(r0.width - r1.width) < 1 && Math.abs((r1.left - r0.right) - (r2.left - r1.right)) < 1 && r0.height >= 2.4 * parseFloat(getComputedStyle(document.documentElement).fontSize) || [r0.width, r1.width, r1.left - r0.right, r2.left - r1.right, r0.height].join(' ');
      }, 'the letters are equal keys with equal gaps, tall enough to tap')
      .tap('Letter P, 1 article')
      .noOverlay()
      .until(function () { return sectionTitles() === 'P · 1 article' && pick('The next letter').disabled || sectionTitles(); }, 'P, the last letter')
      .tap('The letter before')
      .until(function () { return sectionTitles() === 'L · 1 article' || sectionTitles(); }, 'the letter before: L')
      .tap('The next letter')
      .until(function () { return sectionTitles() === 'P · 1 article' || sectionTitles(); }, 'and P again')
      .type('Search this pack', 'lisboa')
      .until(function () { return /^Lisbon \| /.test(rowsIn('').join(' / ')) && sectionTitles() === '' || rowsIn('').join(' / '); }, 'found by another name, in place of the letters')
      .type('Search this pack', 'zz')
      .see('No matches').see('This pack has nothing for “zz”.')
      .type('Search this pack', '')
      .until(function () { return sectionTitles() === 'P · 1 article' || sectionTitles(); }, 'clearing the field shows the letter again')
      .tap('Paper')
      .until(function () { return /^Paper Page 1 of 1/.test(D.bar()) || D.bar(); }, 'an article opens')
      .ok(function () { return /From your offline pack, as it was in December 2026$/.test(meta()) || meta(); }, 'and says it is from the pack')
      .back()
      .until(function () { return sectionTitles() === 'P · 1 article'; }, 'Back returns to the pack’s page');
    pack(t, false);
  });

  T('A pack’s article: without a connection, links by other names, Get the latest version', function (t) {
    pack(t, true);
    offline(t, true)
      .launch('wiki', { title: 'Paper', lang: 'en' })
      .until(function () { return /^Paper Page 1 of 1/.test(D.bar()) || D.bar(); }, 'Paper opens with no connection')
      .ok(function () { return meta() === 'Material for writing and printing · Wikipedia · English · 1 min readFrom your offline pack, as it was in December 2026' || meta(); }, 'the description, then where the copy is from');
    D.click(t, '.wk-art a[data-t="Electronic ink"]', 'tap the link “Electronic ink”')
      .until(function () { return /^E-Ink /.test(D.bar()) || D.bar(); }, 'a link by another name opens the pack’s article')
      .back()
      .tap('Get the latest version')
      .toast('Couldn’t reach Wikipedia: this is still the pack’s copy')
      .ok(function () { return /^Paper Page 1 of 1/.test(D.bar()) && artText().indexOf('thin sheet made from fibres') > -1 || D.bar(); }, 'the pack’s copy stays on screen');
    offline(t, false)
      .tap('Get the latest version')
      .toast('Wikipedia no longer has an article by this name')
      .ok(function () { return artText().indexOf('thin sheet made from fibres') > -1; }, 'an article Wikipedia has dropped stays readable')
      .back()
      .launch('wiki', { title: 'Lisbon', lang: 'en' })
      .until(function () { return /^Lisbon Page 1/.test(D.bar()); }, 'Lisbon opens')
      .tap('Get the latest version')
      .toast('This is the article as it is now')
      .until(function () { return !/offline pack|kept on this Kindle/.test(meta()) && !pick('Get the latest version') || meta(); }, 'the fresh copy says nothing about packs')
      .back()
      .launch('wiki', { title: 'Lisbon', lang: 'en' })
      .until(function () { return /A newer copy than your offline pack’s, kept on this Kindle$/.test(meta()) || meta(); }, 'next time the newer copy opens, and says so')
      .ok(function () { return !!pick('Get the latest version'); }, 'and can be refreshed again')
      .tap('Save for reading offline')
      .toast('Saved: it opens without Wi-Fi too')
      .tap('Remove from Saved')
      .toast('Removed from Saved');
    pack(t, false);
  });

  T('Without a connection: search and Random use the offline packs', function (t) {
    pack(t, true);
    t.launch('wiki')
      .until(function () { return rowsOf('Offline packs').length === 1; }, 'the pack is on the start page');
    offline(t, true)
      .type('Search Wikipedia', 'pap', { enter: true })
      .until(function () {
        var r = rowsIn('').join(' / ');
        return r === 'Paper | Material for writing and printing · 1 min read / Electronic paper | Display technology · 1 min read / E-Ink | Paper-like display · 1 min read' || r;
      }, 'the title first, then titles with the word, then descriptions')
      .see('No connection: these are from your offline packs.')
      .type('Search Wikipedia', 'zzzz', { enter: true })
      .see('No matches').see('Your offline packs have nothing for “zzzz”. With Wi-Fi on, all of Wikipedia is searched.')
      .type('Search Wikipedia', '', {})
      .until(function () { return !!sectionAfter('Saved'); }, 'the start page again')
      .tap('Random article')
      .until(function () { return /^(Paper|Lisbon|E-Ink|Electronic paper) Page 1/.test(D.bar()) || D.bar(); }, 'Random picks from the pack')
      .back();
    offline(t, false)
      .type('Search Wikipedia', 'ink', { enter: true })
      .until(function () { return rowsIn('').join(' / ') === 'E-Ink | Paper-like display / Electronic paper | Display technology' || rowsIn('').join(' / '); }, 'with a connection, Wikipedia itself answers')
      .notSee('No connection: these are from your offline packs.');
    pack(t, false);
  });

  T('An offline pack in the Store: a download that fails, Installed, Remove', function (t) {
    t.launch('store', { app: PACK })
      .until(function () { return D.bar() === PACK_NAME && !!pick(/^Download · /) || D.bar(); }, 'the pack’s page in the Store', 15000);
    offline(t, true)
      .tap(/^Download · /)
      .see('Couldn’t download').see('The pack couldn’t be downloaded (the server answered 503).')
      .tap({ text: 'OK', 'in': '#overlay' })
      .noOverlay()
      .until(function () { return !!pick(/^Download · /) && !pick(/^Download · /).disabled; }, 'the button is back')
      .api('GET', '/api/wiki/packs', null, function (d) { return d.packs.length === 0 || JSON.stringify(d); });
    offline(t, false)
      .tap(/^Download · /)
      .toast(PACK_NAME + ' installed: tap Open', 30000)
      .tap('Remove from this Kindle')
      .see('Remove this pack?').see('Its articles will need Wi-Fi again. You can download it again from the Store.')
      .tap({ text: 'Cancel', 'in': '#overlay' })
      .noOverlay()
      .api('GET', '/api/wiki/packs', null, function (d) { return d.packs.length === 1 || JSON.stringify(d); })
      .back()
      .tap('More')
      .tap({ text: 'Installed', 'in': '#overlay' })
      .until(function () {
        var rs = ST.layer().querySelectorAll('.sto-row');
        for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === PACK_NAME) return ST.norm(rs[i].querySelector('.r-sub').textContent) === 'Version 2026.12.1 · offline pack' || ST.norm(rs[i].querySelector('.r-sub').textContent);
        return 'the pack isn’t listed';
      }, 'Installed lists the pack, as an offline pack')
      .tap(PACK_NAME)
      .until(function () { return D.bar() === PACK_NAME; }, 'its row opens its page')
      .tap('Remove from this Kindle')
      .tap({ text: 'Remove', 'in': '#overlay' })
      .toast(PACK_NAME + ' removed')
      .until(function () { return !!pick(/^Download · /) && !pick('Remove from this Kindle'); }, 'the page offers the download again')
      .api('GET', '/api/wiki/packs', null, function (d) { return d.packs.length === 0 || JSON.stringify(d); })
      .api('GET', '/api/wiki/article?title=Paper&lang=en', null, function (d, status) { return status === 404 || 'Paper still opens: ' + status; });
  });

  T('A saved article that Wikipedia no longer has leaves the list from its page; too many questions is not “Offline”', function (t) {
    D.put(t, 'wiki', 'saved', [{ title: 'Gone Away', lang: 'en', desc: 'Kept long ago', words: 900, at: 2 }, { title: 'Lisbon', lang: 'en', desc: '', words: 300, at: 1 }]);
    t.launch('wiki').tap('Gone Away').see('No such article').see('Wikipedia has no article called “Gone Away”.')
      .tap('Remove from Saved').toast('Removed from Saved')
      .until(function () { return /^Wikipedia/.test(D.bar()) || D.bar(); }, 'its page closes')
      .notSee('Gone Away').see('Lisbon')
      .kv('wiki', 'saved', function (v) { return v.length === 1 && v[0].title === 'Lisbon'; });
    // one that was never saved has nothing to remove
    t['do']('opened from outside', function () { KOS.shell.launch('wiki', { title: 'Never There' }); })
      .see('No such article').notSee('Remove from Saved').home();
    var get;
    t['do']('Wikipedia has had enough', function () {
      get = KOS.get;
      KOS.get = function (path, cb, o) {
        if (!/^\/api\/wiki\/(search|article)/.test(path)) return get.call(KOS, path, cb, o);
        setTimeout(function () { var e = new Error('Wikipedia has had too many questions for now. Try again in a few minutes.'); e.refused = 429; cb(e, { error: e.message, refused: 429 }, 502); }, 30);
      };
    }).step('an article', function (done) { KOS.shell.launch('wiki', { title: 'Lisbon' }); done(); })
      .see('Not now').see('Wikipedia has had too many questions for now. Try again in a few minutes.')
      .ok(function () { return !/Offline/.test(ST.textIn()) || 'it says Offline'; }, 'nothing says Offline')
      ['do']('answered again', function () { KOS.get = get; })
      .tap('Try again').until(function () { return /^Lisbon/.test(D.bar()); }, 'the article').see('Etymology');
  });

  T('The kernel: search, articles, random, the day’s feed, a bad language; what Wikipedia was told', function (t) {
    t.api('GET', '/api/wiki/search?q=ink', null, function (d) { return d.lang === 'en' && d.results.length === 2 && d.results[0].excerpt === 'A page about E-Ink & more' || JSON.stringify(d); })
      .api('GET', '/api/wiki/article?title=Lisboa&lang=en', null, function (d) { return d.title === 'Lisbon' && d.facts.length === 2 && d.sections.length === 6 && d.words > 200 || JSON.stringify(d).slice(0, 200); })
      .api('GET', '/api/wiki/random?lang=it', null, function (d) { return d.title === 'Inchiostro elettronico' || JSON.stringify(d); })
      .api('GET', '/api/wiki/today?lang=en', null, function (d) { return d.featured && d.featured.title === 'Lisbon' && d.onthisday.length === 3 && d.onthisday[2].title === undefined || JSON.stringify(d); })
      .api('GET', '/api/wiki/search?q=x&lang=e%20n', null, function (d, status) { return status === 400 || 'status ' + status; })
      .api('GET', '/api/wiki/packs', null, function (d) { return d.packs instanceof Array && d.packs.length === 0 || JSON.stringify(d); })
      .api('GET', '/api/wiki/pack?id=nope', null, function (d, status) { return status === 404 || 'status ' + status; })
      .api('GET', '/api/wiki/search?q=ink&offline=1', null, function (d) { return d.offline === true && d.results.length === 0 || JSON.stringify(d); })
      .kernel('fixtures-log', {}, function (r) {
        var asked = (r.data || []).filter(function (e) { return e.kind === 'wikipedia'; }), owner = KOS.settings.get('owner', '');
        if (!asked.length) return 'Wikipedia was never asked';
        for (var i = 0; i < asked.length; i++) {
          if (!/^KindleOS\/.+github\.com\/AndryTheBeast\/KindleOS/.test(asked[i].ua || '')) return 'user agent: ' + asked[i].ua;
          if (owner && (asked[i].ua + asked[i].q).indexOf(owner) > -1) return 'the owner’s name went to Wikipedia';
        }
        return true;
      });
  });
})();

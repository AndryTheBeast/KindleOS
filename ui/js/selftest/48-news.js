/* News (ui/js/apps/news.js, kernel/news.go; the made-up site's feed in
 * kernel/web_fixture.go): nothing followed yet; following a site by its
 * address (its feed is found), one already followed, one without a feed;
 * suggestions and the sites of the old News Reader; the list (New, All, Kept,
 * read ones no longer bold, all marked as read and undone); an article: from
 * its page and from the feed, its picture and links, the next one, kept, the
 * Browser, the Library, the text's size, unread again; a refresh with a new
 * article, a site that doesn't answer; a site's own page, renamed, no longer
 * followed; without a connection; the options; Home's widget, Find and the
 * Kids profile. Not checked: the real sites. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('News', name, function (t) { ST.sa.adult(t); fresh(t); return fn(t); }, o); };
  var STORM = 'The storm passes the harbour & the boats are safe', YEAR = 'A year at the lighthouse', BRIDGE = 'The bridge is closed on Friday', LAMP = 'The lamp is lit again';

  // articles and sites are data: one control each
  ST.alike('news', /^(The storm passes|A year at|The bridge is|The lamp is)/, 'an article');
  ST.alike('news', /^(Options for |Follow )(?!a site)/, 'a site’s button');
  ST.alike('news', /^(Harbour News|The Gazette|BBC News|NPR|ANSA|Ars Technica|Hacker News|Quanta Magazine|Nature|NASA|Old Harbour)( |$)/, 'a site');

  function net(t, o) { return t.kernel('news-net', o || {}, function (r) { return r.state === 'pass' || r.detail; }); }
  function fresh(t) {
    net(t, {});
    t.step('no sites', function (done) {
      KOS.get('/api/news', function (e, d) {
        var l = (d && d.feeds) || [];
        (function next() { if (!l.length) return done(); KOS.api('POST', '/api/news/remove', { id: l.pop().id }, next); })();
      });
    });
    MF.kvPut(t, 'news', 'read', {});
    MF.kvPut(t, 'news', 'kept', []);
    MF.kvPut(t, 'news', 'tab', 'new');
    MF.kvDel(t, 'com.andrythebeast.rss', 'feeds');
    return t['do']('the options as new', function () { KOS.settings.set('news.hours', 3); KOS.settings.set('news.ahead', true); });
  }
  function L() { return ST.layer(); }
  function title() { return ST.norm((L().querySelector('.bar-t') || {}).textContent || ''); }
  function rows(sel) {
    var out = [], r = L().querySelectorAll('.nw-row' + (sel || ''));
    for (var i = 0; i < r.length; i++) out.push(ST.norm(r[i].querySelector('.r-title').textContent));
    return out.join('|');
  }
  function shows(t, want, why) { return t.until(function () { return rows() === want.join('|') || rows(); }, why, 15000); }
  // follows the made-up site through the page and comes back to the list
  function follow(t) {
    t.launch('news').tap('Follow a site').step('its address', function (done) { S = ST.fixtures + '/site/news'; done(); });
    typeAddress(t, function () { return S; });
    return t.toast('Following Harbour News: 3 articles').back();
  }
  var S = '';
  function keys(o) { var l = [], k; for (k in o) l.push(k); return l; }
  function field() { return L().querySelector('.adder input'); }
  function typeAddress(t, get) {
    return t.step('type an address and Add', function (done) {
      field().value = get();
      ST['find']('Add').click();
      done();
    });
  }
  function art() { return L().querySelector('.nw-art'); }
  function words() { return art() ? ST.norm(art().textContent) : ''; }
  function opens(t, name, has) { return t.tap(name).until(function () { return words().indexOf(name) === 0 && words().indexOf(has) > 0 || words().slice(0, 80); }, name + ' opens', 15000); }

  T('Nothing followed; a site by its address, again, and one without a feed; suggestions', function (t) {
    t.launch('news')
      .see('The news you choose')
      .tap(/^Follow a site$/)
      .see('Suggestions').see(/BBC News.*World news/);
    typeAddress(t, function () { return ST.fixtures + '/site/news'; });
    t.toast('Following Harbour News: 3 articles')
      .kv('news', 'feeds', function (v) { return v.length === 1 && v[0].name === 'Harbour News' && /\/site\/feed\.xml$/.test(v[0].url) && v[0].count === 3 || JSON.stringify(v); });
    typeAddress(t, function () { return ST.fixtures + '/site/feed.xml'; });
    t.see('Couldn’t follow it').see('You follow this one already.').tap('OK');
    typeAddress(t, function () { return ST.fixtures + '/wikipedia/none'; });
    t.until(function () { return /Couldn’t follow it/.test(ST.norm(L().textContent)); }, 'an address without a feed is refused', 20000)
      .tap('OK')
      .ok(function () { return field().value.indexOf('/wikipedia/none') > 0; }, 'what was typed is still there')
      .step('an empty line adds nothing', function (done) { field().value = ' '; ST['find']('Add').click(); done(); })
      .noOverlay()
      .back();
    shows(t, [STORM, YEAR, BRIDGE], 'its articles, the newest first')
      .ok(function () { return /^News3 to read · looked at \d/.test(title()) || title(); }, 'how many are to be read');
  });

  T('The sites of the old News Reader are offered', function (t) {
    t.step('it was used', function (done) { KOS.api('PUT', '/api/kv/com.andrythebeast.rss/feeds', [{ url: ST.fixtures + '/site/feed.xml', title: 'Old Harbour' }], function (e) { done(e && e.message); }); })
      .launch('news').tap('Follow a site')
      .see('From the News Reader')
      .tap('Follow Old Harbour')
      .toast('Following Old Harbour: 3 articles')
      .until(function () { return !/From the News Reader/.test(L().textContent); }, 'followed: no longer offered');
  });

  // (the page was drawn from the list as it was before: a site let go meanwhile wasn't offered again)
  T('The Follow page takes in a list that comes later', function (t) {
    follow(t);
    shows(t, [STORM, YEAR, BRIDGE], 'followed');
    t.step('it was used', function (done) { KOS.api('PUT', '/api/kv/com.andrythebeast.rss/feeds', [{ url: ST.fixtures + '/site/feed.xml', title: 'Old Harbour' }], function (e) { done(e && e.message); }); })
      .step('let go, and the page not told', function (done) { KOS.get('/api/news', function (e, d) { KOS.api('POST', '/api/news/remove', { id: d.feeds[0].id }, function (er) { done(er && er.message); }); }); }).home();
    ST.kit.fake(t, '/api/news', undefined, undefined, 1500);
    t.launch('news').tap('Follow a site')
      .see('From the News Reader').see('Old Harbour').home();
  });

  T('An article from its page and one from the feed; the next, its picture and link', function (t) {
    follow(t);
    opens(t, STORM, 'Story 14.')
      .ok(function () { return /^Harbour News(\d|Yesterday)/.test(title()) || title(); }, 'the bar says whose it is')
      .see(/Ada Finch · Harbour News/)
      .ok(function () { return !/Only how it begins/.test(words()) && !art().querySelector('script'); }, 'the whole article, cleaned')
      .kv('news', 'read', function (v) { return keys(v).length === 1 || JSON.stringify(v); })
      .tap(/^A year at the lighthouse/)
      .until(function () { return words().indexOf(YEAR) === 0 && /Year 30\./.test(words()); }, 'the next one, in the same page', 15000)
      .step('go to the picture', function (done) { L().querySelector('.nw-art img').scrollIntoView(); done(); })
      .until(function () { var m = L().querySelector('.nw-art img'); return m && m.naturalWidth > 24 || 'its picture is ' + (m && m.naturalWidth) + ' wide'; }, 'its picture', 15000)
      .step('its link', function (done) { L().querySelector('.nw-art a.ln').click(); done(); })
      .until(function () { return !!L().querySelector('.wb-page h1') && KOS.shell.current === 'web'; }, 'opens in the Browser', 15000)
      .back()
      .until(function () { return words().indexOf(YEAR) === 0; }, 'and back to the article')
      .back()
      .ok(function () { return rows() === [STORM, YEAR, BRIDGE].join('|') && rows('.seen') === [STORM, YEAR].join('|') || rows('.seen'); }, 'the read ones stay in place, no longer bold')
      .tap('All').tap('New')
      .ok(function () { return rows() === BRIDGE || rows(); }, 'and leave New when it opens again');
  });

  T('Mark all as read, undone; marked as unread; the end of New', function (t) {
    follow(t);
    shows(t, [STORM, YEAR, BRIDGE], 'the list has come');
    t.tap('More').tap('Mark all as read')
      .toast('3 articles marked as read')
      .see('All read')
      .tap({ text: 'Undo', 'in': '#toast' });
    shows(t, [STORM, YEAR, BRIDGE], 'Undo');
    opens(t, BRIDGE, 'From eight to noon.')
      .ok(function () { return !L().querySelector('.nw-end'); }, 'the last one has no next')
      .tap('More').tap('Mark as unread')
      .ok(function () { return rows('.seen') === ''; }, 'to be read again')
      .kv('news', 'read', function (v) { return keys(v).length === 0 || JSON.stringify(v); });
  });

  T('Kept: with its site gone too; into the Library; the text’s size', function (t) {
    follow(t);
    opens(t, STORM, 'Story 14.')
      .tap('Keep this article').toast('Kept')
      .kv('news', 'kept', function (v) { return v.length === 1 && v[0].title === STORM && v[0].name === 'Harbour News' || JSON.stringify(v); })
      .tap('More').tap('Text size').see('The same size as articles').back()
      .tap('More').tap('Save to the Library').toast(/^In the Library: /)
      .back()
      .tap('More').tap('Sites').see(/Harbour News.*3 articles/)
      .tap('Options for Harbour News').tap('Stop following').see('except those you kept').tap('Stop following')
      .see('No sites yet').back()
      .see('All read')
      .tap('Kept')
      .ok(function () { return rows() === STORM || rows(); }, 'the kept one is there');
    opens(t, STORM, 'Story 14.')
      .tap('Stop keeping it').toast('No longer kept').back()
      .see('The news you choose');
  });

  // (the list comes a moment after “Following”: until then Look for news opened
  // the Follow page again, as if no site were followed. 25 Dec 2026, on a busy computer)
  T('Look for news right after following, before the list has come', function (t) {
    ST.kit.fake(t, '/api/news', undefined, undefined, 3000); // the real answers, three seconds late
    follow(t);
    net(t, { more: true }).tap('Look for news').wait(300)
      .ok(function () { return /^News/.test(ST.norm(L().textContent)) || ST.norm(L().textContent).slice(0, 60); }, 'it stays on the list')
      // (also when it has looked, and only the list isn't here yet: nothing is "All read" by then)
      .ok(function () { var x = ST.norm(L().textContent); return /Looking for news…/.test(x) && !/All read|have sent nothing/.test(x) || x.slice(0, 140); }, 'and says that it looks');
    shows(t, [LAMP, STORM, YEAR, BRIDGE], 'the new one is there');
    t.until(function () { return /^News ?4 to read\s+· +looked at/.test(ST.norm(L().textContent)) || ST.norm(L().textContent).slice(0, 60); }, 'it has looked', 15000);
  });

  T('Look for news: a new article; a site that doesn’t answer; without a connection', function (t) {
    follow(t);
    net(t, { more: true }).tap('Look for news');
    shows(t, [LAMP, STORM, YEAR, BRIDGE], 'the new one is first');
    net(t, { down: true }).tap('Look for news')
      .until(function () { return /Harbour News didn’t answer/.test(ST.norm(L().textContent)); }, 'the list says so', 15000);
    shows(t, [LAMP, STORM, YEAR, BRIDGE], 'its articles are still there')
      .tap(/^Harbour News didn’t answer/).see(/^Sites/).back();
    net(t, {}).tap('Look for news')
      .until(function () { return !/didn’t answer/.test(ST.norm(L().textContent)); }, 'answered again', 15000);
  });

  T('A site’s own page; renamed; articles as it sends them; its address', function (t) {
    follow(t);
    t.tap('More').tap('Sites').tap(/^Harbour News/);
    shows(t, [STORM, YEAR, BRIDGE], 'only its articles')
      .back()
      .tap('Options for Harbour News').tap('Address').see(/\/site\/feed\.xml/).tap('OK')
      .tap('Options for Harbour News').tap('Rename').type('$input', 'The Gazette').tap('Save')
      .see(/The Gazette/)
      .tap('Options for The Gazette').tap('Whole articles: on').toast('Articles as the site sends them')
      .kv('news', 'feeds', function (v) { return v[0].name === 'The Gazette' && v[0].whole === false || JSON.stringify(v); })
      .tap('Options for The Gazette').tap('Whole articles: off').toast('Articles are fetched from their pages');
  });

  T('A long list: twenty at a time, “Show more”; the oldest read ones are forgotten', function (t) {
    follow(t);
    t.step('sixty articles', function (done) {
      var get = KOS.get;
      KOS.get = function (path, cb, o) {
        if (path.indexOf('/api/news') !== 0 || path.indexOf('/article') > 0) return get.call(KOS, path, cb, o);
        get.call(KOS, path, function (err, d, st) {
          if (d && d.items && d.items.length) {
            var one = d.items[0], l = [];
            for (var i = 0; i < 60; i++) l.push(U.extend(U.clone(one), { id: 'st' + i, title: 'The storm passes ' + i, at: one.at - i * 60000 }));
            d.items = l;
          }
          cb(err, d, st);
        }, o);
      };
      KOS.get.real = get;
      done();
    }).home().launch('news').tap('All');
    t.until(function () { var n = L().querySelectorAll('.nw-row').length; return n > 0 && n < 60 && !!L().querySelector('.nw-more') || n + ' rows'; }, 'some of them, and the way to the rest', 8000);
    for (var i = 0; i < 3; i++) t.step('Show more', function (done) { var m = L().querySelector('.nw-more'); if (m) m.click(); setTimeout(done, 200); });
    t.ok(function () { return L().querySelectorAll('.nw-row').length === 60 && !L().querySelector('.nw-more') || L().querySelectorAll('.nw-row').length + ' rows'; }, 'all sixty, once each')
      ['do']('as it was', function () { KOS.get = KOS.get.real; });
    t.step('three thousand read, long ago', function (done) {
      var m = {};
      for (var k = 0; k < 3000; k++) m['old' + k] = k + 1;
      KOS.kv('news').put('read', m, function (e) { done(e && e.message); });
    }).home().launch('news').tap('New');
    opens(t, STORM, 'Story 14.')
      .kv('news', 'read', function (v) { var k = keys(v); return k.length === 2000 && !v.old0 && !!v.old2999 || k.length + ' kept, the first ' + !!v.old0 + ', the last ' + !!v.old2999; });
  });

  T('Follow offered by a page of the Browser and by the list of ideas; the widget opens the newest; its words and size', function (t) {
    follow(t);
    t['do']('the widget', function () { U.each(KOS.widgets.all(), function (w) { if (w.id === 'news') w.open(); }); })
      .until(function () { return words().indexOf(STORM) === 0 && /Story 14\./.test(words()); }, 'the newest unread one', 15000);
    ST.words.hold(t, art, 'boats');
    ST.words.shows(t, 'boats').tap('Add note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return /boats/.test(v[0].body) && v[0].body.indexOf('Harbour News') > 0 || JSON.stringify(v[0]); })
      ['do']('take the note away', function () { KOS.kv('notes').put('items', (KOS.kv('notes').peek('items', []) || []).slice(1)); });
    var was = 0;
    t.wait(300)['do']('its size', function () { was = parseFloat(window.getComputedStyle(document.querySelector('.nw-art')).fontSize); })
      .tap('More').tap('Text size').tap('More')
      .until(function () { return parseFloat(window.getComputedStyle(document.querySelector('.nw-art')).fontSize) > was; }, 'larger')
      .tap('Less').back()
      .tap('More').tap('Open its page in the Browser')
      .until(function () { return KOS.shell.current === 'web' && !!L().querySelector('.wb-page h1'); }, 'the page itself', 15000)
      .home()
      ['do']('from a page of the Browser', function () { KOS.news.follow(ST.fixtures + '/site/news'); })
      .see('You follow this one already.', 15000).tap('OK')
      .see('Suggestions');
    t.step('tap a suggestion', function (done) {
      var api = KOS.api, r = ST['find'](/^NASA/);
      if (!r) return done('no suggestion');
      // (only News' own question is caught: a click also tells the kernel that somebody is here, see 53-koreader.js)
      KOS.api = function (method, path, b, cb) { if (!/news/.test(path)) return api.apply(KOS, arguments); KOS.api = api; done(method === 'POST' && /nasa/.test(JSON.stringify(b)) ? null : path + JSON.stringify(b)); cb(new Error('no')); };
      while (!U.hasClass(r, 'row')) r = r.parentNode;
      r.click();
    }).until(function () { return /Couldn’t follow it/.test(ST.norm(L().textContent)); }, 'it was asked for').tap('OK').back();
  });

  T('Options: how often, and reading without Wi-Fi', function (t) {
    t.launch('news').tap('More').tap('Options')
      .tap('6 h').setting('news.hours', function (v) { return v === 6; })
      .tap('switch Read without Wi-Fi').setting('news.ahead', function (v) { return v === false; });
  });

  T('Home’s widget, Find and the Browser; not in the Kids profile', function (t) {
    follow(t);
    t.step('the widget', function (done) {
      var box = document.createElement('div');
      U.each(KOS.widgets.all(), function (w) { if (w.id === 'news') w.render(box); });
      var n = 0, again = setInterval(function () { var s = ST.norm(box.textContent), ok = /Harbour News.*The storm passes.*3 to read/.test(s); if (ok || ++n > 40) { clearInterval(again); done(ok ? null : s); } }, 200);
    })
      .home()['do']('Find', function () { KOS.shell.openFind(); }).type('Search apps, notes, tasks, events…', 'lighthouse')
      .tap(/^A year at the lighthouse/)
      .until(function () { return words().indexOf(YEAR) === 0 && /Year 30\./.test(words()); }, 'Find opens the article alone', 15000)
      .home()
      .ok(function () { return KOS.kids.never.indexOf('news') >= 0; }, 'the Kids profile never has it');
  });
})();

/* Highlights: the highlights from My Clippings.txt (the simulator's samples,
 * then a file of our own), the books, the highlight of the day, a book's
 * highlights (hide from review, bring back, copy to Notes), the review with
 * its grades, and the error screens; sending one to another Kindle (the Beam
 * page) and to the computer (the stand-in kosbridge gets the Markdown). The
 * review schedule (kv highlights/cards) is put back as it was. Uses ST.mf
 * (40-library.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var MF = ST.mf, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Highlights', name, fn, o); };
  var CLIP = 'documents/My Clippings.txt';
  var kept = {};

  ST.alike('highlights', /^Review/, 'the Review card');
  ST.alike('highlights', /^Again/, 'Again');
  ST.alike('highlights', /^Good/, 'Good');
  ST.alike('highlights', /^Easy/, 'Easy');
  ST.alike('highlights', /^“/, 'a highlight');
  ST.alike('highlights', /^(?!(Back|Refresh|More|Copy to Notes|Beam to another Kindle|Send to the computer|Beam it|Hide from review|Bring back to review|Back to Highlights|Cancel|OK|Previous page|Next page|field .*|hold .*|\(no label.*)$)/, 'a book (or a note of yours)');

  // every test starts from no reviews, 5 new a day, the sample highlights
  function fresh(t) {
    MF.kvDel(t, 'highlights', 'cards');
    MF.remove(t, CLIP);
    return t.api('POST', '/api/settings', { highlights: { newPerDay: 5 } });
  }
  function itemText(re) {
    var items = ST.layer().querySelectorAll('.hl-item');
    for (var i = 0; i < items.length; i++) if (re.test(ST.norm(items[i].textContent))) return items[i];
    return null;
  }
  function tapItem(t, re) {
    return t.step('tap the highlight ' + re, function (done) {
      var end = Date.now() + 6000;
      (function poll() {
        var it = itemText(re);
        if (it) { it.click(); return setTimeout(function () { done(); }, 200); }
        if (Date.now() > end) return done('no highlight ' + re + ' (screen: ' + ST.textIn().slice(0, 120) + ')');
        setTimeout(poll, 120);
      })();
    });
  }
  function ymd(d) { return U.ymd(d); }
  function isNote(n) { return n.tags && (n.tags.indexOf('highlight') >= 0) && /Self-test|Meditations|Walden|Pride|Jane Eyre|Frankenstein/.test(n.title); }

  T('Keep the review schedule to put it back at the end', function (t) {
    MF.kvSave(t, 'highlights', 'cards', kept);
    t.api('GET', '/api/settings', null, function (d) { kept.newPerDay = d && d.highlights ? d.highlights.newPerDay : undefined; return true; });
  });

  T('The highlights, their books and the highlight of the day', function (t) {
    var s = null;
    fresh(t)
      .api('GET', '/api/highlights', null, function (d) { s = d; return d && d.sample && d.total >= 5 && d.books.length >= 3 && d.daily ? true : JSON.stringify(d).slice(0, 200); })
      .launch('highlights')
      .until(function () { return MF.titleIs('Highlights ' + s.total + ' highlights · ' + s.books.length + ' books') || MF.title(); }, 'the title counts highlights and books')
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && /^Review5 highlights5 new · about 2 minutes/.test(ST.norm(c.textContent)); }, 'the Review card: 5 new, about 2 minutes')
      .see('Highlight of the day')
      .ok(function () { var c = ST.layer().querySelector('.card.tap .hl-text'); return c && c.textContent === '“' + s.daily.text + '”'; }, 'the highlight of the day, as the kernel picked it')
      .ok(function () { var b = ST.layer().querySelector('.card.tap .hl-by'); return b && ST.norm(b.textContent) === s.daily.book + (s.daily.author ? ' · ' + s.daily.author : ''); }, 'with its book and author')
      .ok(function () {
        var want = [];
        U.each(s.books, function (b) { want.push(b.book); });
        return MF.titles().join('|') === want.join('|');
      }, 'the books, newest highlight first')
      .ok(function () { return MF.rowSub('Meditations') === 'Marcus Aurelius · 2 highlights' && MF.rowSub('Walden') === 'Henry David Thoreau · 2 highlights'; }, 'each book: its author ("Thoreau, Henry David" turned round) and count')
      .see('Simulator: sample highlights, as they’d come from My Clippings.txt.')
      .see('Up to 5 new highlights join the review each day.');
    MF.mark(t, 'sum', 'GET', /^\/api\/highlights$/);
    t.tap('Refresh');
    MF.more(t, 'sum', 'GET', /^\/api\/highlights$/, 'Refresh reads them again');
    t.tap('Back').until(function () { return !KOS.shell.current; }, 'Back goes Home');
  });

  T('The highlight of the day opens its book', function (t) {
    var s = null;
    fresh(t)
      .api('GET', '/api/highlights', null, function (d) { s = d; return !!(d && d.daily); })
      .launch('highlights')
      .see('Highlight of the day')
      .tap('$.card.tap:not(.action)')
      .until(function () { return MF.title().indexOf(s.daily.book + ' ') === 0; }, 'the book’s page')
      .ok(function () { return !!itemText(new RegExp(s.daily.text.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); }, 'it is in the list')
      .tap('Back')
      .until(function () { return /^Highlights/.test(MF.title()); }, 'back to Highlights');
  });

  T('A book’s highlights: your note, hide from review and back, copy to Notes', function (t) {
    var id = null;
    fresh(t)
      .launch('highlights')
      .tap('Meditations')
      .until(function () { return MF.title() === 'Meditations 2 highlights'; }, 'Meditations, 2 highlights (an edited one merged, the bookmark left out)')
      .ok(function () { var it = itemText(/^“Very little is needed to make a happy life; it is all within yourself, in your way of thinking\.”/); return it && ST.norm(it.querySelector('.hl-note').textContent) === 'Remember this on busy days.' && /^Location 610 · \w{3} 23 Nov/.test(ST.norm(it.querySelector('.hl-meta').textContent)); }, 'the longer version, with your note, its place and date')
      .api('GET', '/api/highlights/list?book=Meditations', null, function (d) { id = d && d[0] && d[0].id; return !!id; });
    tapItem(t, /^“Very little/);
    t.see('Copy to Notes').see('Hide from review');
    MF.markToasts(t);
    t.tap('Copy to Notes');
    MF.toast(t, 'Copied to Notes');
    t.kv('notes', 'items', function (v) {
      var n = v && v[0];
      return n && n.title === 'Meditations' && n.tags.join() === 'highlight' &&
        n.body === '“Very little is needed to make a happy life; it is all within yourself, in your way of thinking.”\n\n— Meditations, Marcus Aurelius, location 610\n\nRemember this on busy days.' ? true : JSON.stringify(n);
    });
    tapItem(t, /^“Very little/);
    t.tap('Hide from review');
    MF.toast(t, 'Hidden from review');
    t.until(function () { var it = itemText(/^“Very little/); return it && /\boff\b/.test(it.className) && /Hidden from review/.test(ST.norm(it.textContent)); }, 'the highlight is greyed and says so')
      .api('GET', '/api/highlights/list?book=Meditations', null, function (d) { return d[0].hidden === true; })
      .kv('highlights', 'cards', function (v) { return v && v[id] && v[id].hidden === true; })
      .back()
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && /^Review5 highlights/.test(ST.norm(c.textContent)); }, 'still 5 to review (another joins)')
      .tap('Meditations');
    tapItem(t, /^“Very little/);
    t.see('Bring back to review')
      .tap('Bring back to review');
    MF.toast(t, 'Back in the review');
    t.until(function () { var it = itemText(/^“Very little/); return it && !/\boff\b/.test(it.className); }, 'back to normal')
      .api('GET', '/api/highlights/list?book=Meditations', null, function (d) { return !d[0].hidden; });
    MF.dropNotes(t, isNote);
  });

  T('Send a highlight: Beam opens for it; to the computer only when paired, as Markdown in Highlights/<book>.md', function (t) {
    var bridge = null;
    fresh(t)
      .api('GET', '/api/settings', null, function (d) { bridge = (d.claude && d.claude.bridge) || ''; return true; })
      .api('POST', '/api/claude/unpair', {})
      .api('POST', '/api/settings', { claude: { bridge: '' } })
      ['do']('the shell knows', function () { KOS.settings.apply({ claude: { bridge: '' } }); })
      .launch('highlights')
      .tap('Meditations')
      .until(function () { return MF.title() === 'Meditations 2 highlights'; }, 'Meditations');
    tapItem(t, /^“Very little/);
    t.see('Beam to another Kindle')
      .ok(function () { return ST.textIn(ST.layer()).indexOf('Send to the computer') < 0; }, 'not paired: no Send to the computer')
      .tap('Beam to another Kindle')
      .until(function () { return MF.title() === 'Beam Meditations'; }, 'the Beam page, for the book')
      .see('Send this highlight to another Kindle')
      // nobody at that address: said plainly, and nothing kept
      .type('192.168.1.20:8017', '127.0.0.1:9')
      .type('6-digit PIN', '123456')
      .tap('Beam it')
      .see('Not sent', 15000)
      .tap('OK')
      .api('POST', '/api/beam', { address: '127.0.0.1:1', pin: '123456', kind: 'highlight', id: 'nope' }, function (d, st) { return (st === 400 && /isn’t there any more/.test(JSON.stringify(d))) || st; })
      .back()
      .until(function () { return MF.title() === 'Meditations 2 highlights'; }, 'back to the book')
      // paired with the stand-in kosbridge: the menu offers the computer
      .api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d, st) { return st === 200 || st; })
      .api('POST', '/api/settings', { claude: { bridge: ST.fixtures } })
      ['do']('the shell knows the bridge', function () { KOS.settings.apply({ claude: { bridge: ST.fixtures } }); });
    tapItem(t, /^“Very little/);
    MF.markToasts(t);
    t.tap('Send to the computer');
    MF.toast(t, 'Sent: a new file, Highlights/Meditations.md');
    t.kernel('fixtures-log', {}, function (r) {
      var last = null;
      U.each(r.data || [], function (e) { if (e.kind === 'sync-append') last = e; });
      if (!last) return 'the bridge got nothing';
      if (last.path !== 'Highlights/Meditations.md') return 'path ' + last.path;
      if (last.head !== '# Meditations\n\nby Marcus Aurelius') return 'head ' + JSON.stringify(last.head);
      return /^> Very little is needed to make a happy life; it is all within yourself, in your way of thinking\.\n\n— location 610 · 23 November 2026\n\nRemember this on busy days\.$/.test(last.text) || 'text ' + JSON.stringify(last.text);
    });
    // the Kids profile sends nothing (the kernel refuses it too: TestSendHighlight)
    t.api('POST', '/api/claude/unpair', {})
      .api('POST', '/api/highlights/send', { id: 'nope' }, function (d, st) { return st === 502 || st; })
      ['do']('the bridge as it was', function () { KOS.settings.apply({ claude: { bridge: bridge } }); })
      .api('POST', '/api/settings', { claude: { bridge: bridge } }, function () { return true; });
  });

  T('Review: Again, Good and Easy, hide and copy on the way; saved and counted', function (t) {
    var first = null, graded = null, tomorrow = ymd(new Date(Date.now() + 86400000));
    function pos() { return MF.title(); }
    function caps() { var c = ST.layer().querySelector('.hl-rv .caps'); return c ? c.textContent : ''; }
    function grades() { var f = ST.layer().querySelector('.hl-grades'); return f ? ST.norm(f.textContent) : ''; }
    fresh(t)
      .launch('highlights')
      .tap(/^Review/)
      .until(function () { return pos() === 'Review 1 of 5'; }, 'card 1 of 5')
      .ok(function () { return caps() === 'New' && grades() === 'AgainTomorrowGood4 daysEasy6 days'; }, 'a new card; each grade says when it comes back')
      .until(function () {
        var out = [];
        KOS.util.each(document.querySelectorAll('.hl-grades .btn'), function (b) { if (b.offsetWidth) out.push(ST.twoLines(b)); });
        return out.length === 3 && out.every(function (x) { return x === true; }) || out.join('; ');
      }, 'the grades’ two lines in the middle of their buttons')
      .ok(function () { var f = ST.layer().querySelector('.foot'); return f && f.style.visibility === ''; }, 'the grades show')
      .api('GET', '/api/highlights/review', null, function (d) { first = d.cards[0]; return d.cards.length === 5 && d.fresh === 5; })
      .ok(function () { return ST.layer().querySelector('.hl-big').textContent.indexOf(first.text) >= 0 && ST.textIn().indexOf(first.book) >= 0; }, 'the first card of the kernel’s queue, with its book')
      .tap('More')
      .see('Copy to Notes');
    MF.markToasts(t);
    t.tap('Copy to Notes');
    MF.toast(t, 'Copied to Notes');
    t.kv('notes', 'items', function (v) { return v && v[0] && v[0].title === first.book && v[0].body.indexOf(first.text) > 0; })
      .tap('More')
      .tap('Hide from review');
    MF.toast(t, 'Hidden from review');
    t.until(function () { return pos() === 'Review 1 of 4'; }, 'one less to review')
      .kv('highlights', 'cards', function (v) { return v && v[first.id] && v[first.id].hidden === true; })
      .tap(/^Again/)
      .until(function () { return pos() === 'Review 2 of 4'; }, 'Again: next card')
      .tap(/^Good/)
      .until(function () { return pos() === 'Review 3 of 4'; }, 'Good: next card')
      .tap(/^Easy/)
      .until(function () { return pos() === 'Review 4 of 4'; }, 'Easy: next card')
      .tap(/^Good/)
      .see('All done').see('You reviewed 4 highlights. More come back tomorrow.')
      .ok(function () { var f = ST.layer().querySelector('.foot'); return f.style.visibility === 'hidden' && !ST.layer().querySelector('.bar-r button'); }, 'no grades and no More when done')
      .kv('highlights', 'cards', function (v) {
        var n = 0, again = 0, good4 = 0, easy6 = 0;
        for (var k in v) {
          if (!v.hasOwnProperty(k) || v[k].hidden) continue;
          n++;
          if (v[k].due === tomorrow && v[k].lapses === 1) again++;
          if (v[k].ivl === 4) good4++;
          if (v[k].ivl === 6) easy6++;
        }
        return n === 4 && again === 1 && good4 === 2 && easy6 === 1 ? true : JSON.stringify(v);
      })
      .tap('Back to Highlights')
      // hidden cards don't count as new ones started: one more joins today
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && /^Review1 highlight1 new · about 1 minute/.test(ST.norm(c.textContent)); }, 'one more new highlight joins today')
      .tap(/^Review/)
      .until(function () { return pos() === 'Review 1 of 1'; }, 'the last one')
      .tap(/^Good/)
      .see('You reviewed 1 highlight. More come back tomorrow.')
      .tap('Back to Highlights')
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && !/\btap\b/.test(c.className) && /^ReviewAll caught upYou reviewed 5 highlights today/.test(ST.norm(c.textContent)); }, 'All caught up: 5 reviewed today')
      .api('GET', '/api/highlights/review', null, function (d) { return d.cards.length === 0 && d.reviewed === 5; })
      // the next review, today: nothing
      .launch('highlights', { review: true })
      .see('Nothing to review').see('Everything is up to date. More come back tomorrow.')
      .tap('Back to Highlights')
      .until(function () { return /^Highlights/.test(MF.title()); }, 'back to Highlights')
      // a book shows when each comes back
      .api('GET', '/api/highlights/list', null, function (d) {
        U.each(d, function (c) { if (c.due && !c.hidden && !graded) graded = c; });
        return graded ? true : 'no graded highlight';
      });
    MF.tapLater(t, function () { return graded.book; }, 'tap the book of a reviewed highlight');
    t.until(function () {
        var it = itemText(new RegExp(graded.text.slice(0, 15).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        return it && ST.norm(it.textContent).indexOf('Next ' + KOS.time.dateShort(U.parseYmd(graded.due))) >= 0;
      }, 'a reviewed highlight says when it comes back')
      .back();
    MF.dropNotes(t, isNote);
  });

  T('Your own My Clippings.txt: edits merged, notes attached, bookmarks left out', function (t) {
    var file = '\ufeffSelf-test Clippings (Lovelace, Ada)\r\n' +
      '- Your Highlight on page 3 | Location 10-12 | Added on Monday, 14 December 2026 10:00:00\r\n\r\n' +
      'The Analytical Engine weaves algebraic patterns.\r\n==========\r\n' +
      'Self-test Clippings (Lovelace, Ada)\r\n' +
      '- Your Highlight on page 3 | Location 10-14 | Added on Monday, 14 December 2026 10:01:00\r\n\r\n' +
      'The Analytical Engine weaves algebraic patterns just as the Jacquard loom weaves flowers and leaves.\r\n==========\r\n' +
      'Self-test Clippings (Lovelace, Ada)\r\n' +
      '- Your Note on page 3 | Location 13 | Added on Monday, 14 December 2026 10:02:00\r\n\r\n' +
      'A note on the loom.\r\n==========\r\n' +
      'Self-test Clippings (Lovelace, Ada)\r\n' +
      '- Your Bookmark on page 9 | Location 120 | Added on Monday, 14 December 2026 10:03:00\r\n\r\n\r\n==========\r\n' +
      'Self-test Clippings (Lovelace, Ada)\r\n' +
      '- Your Note on page 40 | Location 500 | Added on Monday, 14 December 2026 10:04:00\r\n\r\n' +
      'A note of mine on its own.\r\n==========\r\n' +
      'Second Self-test Book\r\n' +
      '- Your Highlight on page 7 | Added on Monday, December 14, 2026 9:30:00 AM\r\n\r\n' +
      'Imagination is the discovering faculty.\r\n==========\r\n';
    fresh(t);
    MF.write(t, CLIP, file);
    t.launch('highlights')
      .until(function () { return MF.titleIs('Highlights 3 highlights · 2 books') || MF.title(); }, '3 highlights in 2 books')
      .see('and from the Kindle’s reader (My Clippings.txt, changed today at')
      .ok(function () { return MF.titles().join('|') === 'Self-test Clippings|Second Self-test Book'; }, 'the books, newest first')
      .ok(function () { return MF.rowSub('Self-test Clippings') === 'Ada Lovelace · 2 highlights' && MF.rowSub('Second Self-test Book') === '1 highlight'; }, '"Lovelace, Ada" is Ada Lovelace; a book without an author')
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && /^Review3 highlights3 new/.test(ST.norm(c.textContent)); }, '3 new to review')
      .tap('Self-test Clippings')
      .until(function () { return MF.title() === 'Self-test Clippings 2 highlights'; }, 'the book’s page')
      .ok(function () { var it = itemText(/^“The Analytical Engine weaves algebraic patterns just as the Jacquard loom weaves flowers and leaves\.”/); return it && it.querySelector('.hl-note') && ST.norm(it.querySelector('.hl-note').textContent) === 'A note on the loom.' && /^Location 10 · \w{3} 14 Dec/.test(ST.norm(it.querySelector('.hl-meta').textContent)); }, 'the edited highlight replaced the first, with its note')
      .ok(function () { var it = itemText(/^A note of mine on its own\./); return it && /^Location 500/.test(ST.norm(it.querySelector('.hl-meta').textContent)); }, 'a note on its own shows as it is, without quotes');
    tapItem(t, /^A note of mine/);
    t.see('Note').tap('$.scrim').noOverlay()
      .back()
      .tap('Second Self-test Book')
      .ok(function () { var it = itemText(/^“Imagination is the discovering faculty\.”/); return it && /^Page 7 · \w{3} 14 Dec/.test(ST.norm(it.querySelector('.hl-meta').textContent)); }, 'a highlight with only a page')
      .back();
    // an empty file: nothing yet
    MF.write(t, CLIP, '');
    t.launch('highlights')
      .see('No highlights yet').see('What you highlight in the Kindle’s reader shows up here too.');
    MF.remove(t, CLIP);
    t.launch('highlights')
      .until(function () { return /^Highlights \d+ highlights( · \d+ books)?$/.test(MF.title()) && /Simulator: sample highlights/.test(ST.textIn()); }, 'without the file, the samples again');
  });

  T('Errors: a book with no highlights, the kernel not answering', function (t) {
    fresh(t)
      .launch('highlights', { book: 'No such self-test book' })
      .see('No highlights').see('This book has no highlights any more.')
      .back();
    // a book's list that doesn't load
    MF.markToasts(t);
    t['do']('the book list fails', function () { MF.fail('GET', /^\/api\/highlights\/list\?book=/); })
      .tap('Walden');
    t.see('Couldn’t load the highlights') // on the page itself, with a way on: it stood empty
      .tap('Try again')
      .see('Our life')
      .back()
      .tap('Walden');
    tapItem(t, /^“Our life/);
    t['do']('hiding fails', function () { MF.fail('POST', /^\/api\/highlights\/hide$/); })
      .tap('Hide from review');
    MF.toast(t, 'Couldn’t change it');
    t.ok(function () { var it = itemText(/^“Our life/); return it && !/\boff\b/.test(it.className); }, 'it isn’t shown as hidden');
    // the review
    t.launch('highlights', { review: true })
      .until(function () { return MF.title() === 'Review 1 of 5'; }, 'the review')
      ['do']('grading fails', function () { MF.fail('POST', /^\/api\/highlights\/review$/); })
      .tap(/^Good/);
    MF.toast(t, 'Couldn’t save that');
    t.ok(function () { return MF.title() === 'Review 1 of 5'; }, 'the card stays')
      ['do']('hiding fails', function () { MF.fail('POST', /^\/api\/highlights\/hide$/); })
      .tap('More').tap('Hide from review');
    MF.toast(t, 'Couldn’t hide it');
    t.ok(function () { return MF.title() === 'Review 1 of 5'; }, 'the card stays')
      ['do']('the review doesn’t load', function () { MF.fail('GET', /^\/api\/highlights\/review$/); })
      .launch('highlights', { review: true })
      .see('Can’t load the review').see('KindleOS didn’t answer. Try again in a moment.')
      // the summary: nothing kept and no answer
      ['do']('no summary, nothing kept', function () { try { localStorage.removeItem('kos.hlCache'); } catch (e) {} MF.fail('GET', /^\/api\/highlights$/); })
      .launch('highlights')
      .see('Can’t read your highlights')
      .home()
      .launch('highlights')
      .until(function () { return /^Highlights \d+ highlights/.test(MF.title()); }, 'it reads them again');
  });

  T('Put the review schedule back', function (t) {
    MF.remove(t, CLIP);
    MF.kvRestore(t, 'highlights', 'cards', kept);
    t.api('POST', '/api/settings', { highlights: { newPerDay: kept.newPerDay || 5 } });
  });
})();

/*
 * Library — the books on the Kindle's storage that KindleOS reads (from /api/books;
 * where it looks: kernel/bookfolders.go, and "Where I look" here), searchable and sortable. A tap opens the book in KindleOS's own reader
 * (reader.js), a text in the simple one below. What is locked, or of Amazon's own
 * kind, is not listed: one line under the list says how many there are. Nothing
 * here opens Amazon's reader (the owner's wish, 28 Dec 2026: it started Amazon's
 * programs, a minute and more, and the Kindle was slow with both). ⋯ has the rest.
 *
 * kv library:
 *   lastBook   { title, path, at }       (Home "Continue reading" widget)
 *   prefs      { sort: 'recent'|'title'|'author'|'series'|'folder', type: ''|'EPUB'|…, fontSize }
 *   pos        { <path>: fraction 0..1 } reading position in the text reader
 *   places, look, readerHint             the book reader's (reader.js)
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var TYPES = ['EPUB', 'AZW', 'MOBI', 'PDF', 'TXT', 'KFX', 'FB2', 'Word', 'RTF', 'Comic'];
  var EXT_TYPE = { epub: 'EPUB', azw: 'AZW', azw3: 'AZW', prc: 'AZW', mobi: 'MOBI', pdf: 'PDF', txt: 'TXT', kfx: 'KFX', fb2: 'FB2', fbz: 'FB2', zip: 'FB2', docx: 'Word', rtf: 'RTF', cbz: 'Comic' };

  function injectCss() {
    if (document.getElementById('lib-css')) return;
    var css =
      '.lib-reader{font-family:"Bookerly","Caecilia",Georgia,serif;line-height:1.55;-webkit-hyphens:auto;word-wrap:break-word}' +
      '.lib-reader p{margin:0 0 0.8em;text-indent:1.2em;text-align:justify}' +
      '.lib-reader p.lib-first{text-indent:0}' +
      '.lib-reader .lib-atitle{font-size:1.45em;font-weight:bold;line-height:1.25;margin:0 0 0.35em}' +
      '.lib-reader .lib-ameta{font-family:"Amazon Ember","Helvetica Neue",Helvetica,Arial,sans-serif;font-size:0.72em;color:#444;text-indent:0;text-align:left;margin:0 0 1.4em;padding-bottom:0.9em;border-bottom:1px dotted #777}' +
      'body.f-serif .lib-reader .lib-ameta{font-family:"Bookerly","Caecilia",Georgia,serif}' +
      'body.f-mono .lib-reader .lib-ameta{font-family:"Courier New",Courier,monospace}' +
      '.lib-reader .lib-ameta span{display:block;color:#767676;margin-top:0.15em}' +
      '.lib-reader .lib-ahead{font-weight:bold;text-indent:0;text-align:left;margin:1.3em 0 0.5em}' +
      'body.t-ink .lib-reader .lib-ameta{color:#bbb}' +
      'body.t-ink .lib-reader .lib-ameta span{color:#aaa}' +
      '.lib-hub{margin-bottom:0.8rem}' +
      '.lib-left{margin:0.9rem 0 0}' +
      '.lib-meter{height:0.5rem;margin-top:0.45rem}' +
      '.lib-weeks{width:100%;table-layout:fixed;border-collapse:collapse;text-align:center}' +
      '.lib-weeks th{font-size:0.72rem;font-weight:bold;color:#444;padding:0 0 0.3rem}' +
      '.lib-weeks td{padding:0.15rem 0}' +
      '.lib-weeks i{display:inline-block;width:2.2rem;height:2.2rem;line-height:2.2rem;border-radius:50%;font-style:normal;font-size:0.85rem;font-weight:bold;color:#444}' +
      '.lib-weeks i.on{background:#000;color:#fff}' +
      /* today: a ring outside the day, whether it's a reading day or not */
      '.lib-weeks i.today{color:#000;-webkit-box-shadow:0 0 0 2px #fff,0 0 0 4px #000;box-shadow:0 0 0 2px #fff,0 0 0 4px #000}' +
      '.lib-weeks i.on.today{color:#fff}' +
      'body.t-ink .lib-weeks th, body.t-ink .lib-weeks i{color:#bbb}' +
      'body.t-ink .lib-weeks i.on{background:#fff;color:#000}' +
      'body.t-ink .lib-weeks i.today{color:#fff;-webkit-box-shadow:0 0 0 2px #000,0 0 0 4px #fff;box-shadow:0 0 0 2px #000,0 0 0 4px #fff}' +
      'body.t-ink .lib-weeks i.on.today{color:#000}' +
      '.lib-about{width:100%;table-layout:fixed;border-collapse:collapse}' +
      '.lib-about td{padding:0.35rem 0;vertical-align:baseline;word-wrap:break-word}' +
      '.lib-about td.k{width:5rem;color:#444;font-weight:bold;font-size:0.8rem}' +
      'body.t-ink .lib-about td.k{color:#bbb}' +
      '.lib-chips{margin:0.8rem 0 0.4rem;white-space:normal}' +
      '.lib-chips .chip{padding:0.3rem 0.8rem;font-size:0.8rem}' +
      '.lib-chips+div>.section-title:first-child{margin-top:1.1rem}' + // (the first author's name, under the kinds)
      'body.f-serif .lib-chips .chip{padding-top:0.25rem;padding-bottom:0.35rem}';
    var s = document.createElement('style');
    s.id = 'lib-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function extOf(name) {
    var i = name.lastIndexOf('.');
    return i > -1 ? name.slice(i + 1).toLowerCase() : '';
  }
  function typeOf(name) { return EXT_TYPE[extOf(name)] || extOf(name).toUpperCase(); }

  // "The_Hobbit - J. R. R. Tolkien.epub" → { title: 'The Hobbit', author: 'J. R. R. Tolkien' }
  // Amazon ends its files' names with the book's code: "The Keeper of the Light-cdeKey_0123….pdf",
  // "A Winter Story_FEDC….kfx" (32 signs), "The Hobbit_B000000000.azw" (kernel: titleFromName)
  function cleanTitle(name) {
    var base = KOS.ui.composed(name).replace(/\.[^.]+$/, '').replace(/([-_ ]+cdeKey)?[_ ]([0-9A-F]{32}|B0[0-9A-Z]{8})$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    var author = '';
    var i = base.indexOf(' - ');
    if (i > 0) { author = base.slice(i + 3).replace(/^\s+|\s+$/g, ''); base = base.slice(0, i); }
    return { title: base || name, author: author };
  }

  // what a book is called: by itself (kernel/bookmeta.go), or by its file's name
  function named(b) {
    var c = cleanTitle(b.name);
    // ("A Winter Story - Ada Finch" is its whole title: nobody called Biography wrote it)
    return b.title ? { title: KOS.ui.composed(b.title), author: b.author || (b.title.indexOf(c.author) < 0 ? c.author : '') } : c;
  }

  // Find: books and articles by title or author, from a cached list that
  // refreshes whenever the Library loads it (and on the first search).
  var FIND = 'kos.libFind', findList = null, findBusy = false;
  try { findList = JSON.parse(localStorage.getItem(FIND) || 'null'); } catch (e) { findList = null; }
  function cacheFind(list) {
    findList = [];
    // (x: a short text, for the simple reader)
    U.each(list || [], function (b) { var c = named(b); findList.push({ t: c.title, a: c.author, p: b.path, x: b.kind && !b.opens ? 1 : undefined }); });
    try { localStorage.setItem(FIND, JSON.stringify(findList)); } catch (e) { /* full */ }
  }
  KOS.find.register(function (term, add) {
    if (!findList) {
      if (!findBusy) { findBusy = true; KOS.get('/api/books', function (err, list) {
        findBusy = false;
        if (!err) { cacheFind(list); if (KOS.find.refresh) KOS.find.refresh(); }
      }); }
      return;
    }
    U.each(findList, function (b) {
      if (b.x && !/\.txt$/i.test(b.p)) return; // (a list kept from before 28 Dec 2026: a book for Amazon's reader, which nothing opens now)
      if ((b.t + ' ' + b.a).toLowerCase().indexOf(term) < 0) return;
      var article = /^(documents|kindleos\/user)\/Articles\//.test(b.p);
      add({ group: 'Books', icon: /\.txt$/i.test(b.p) ? 'notes' : 'book', title: b.t,
        sub: article ? 'Article' : (b.a || typeOf(b.p)), app: 'library', params: { open: { path: b.p, title: b.t } } });
    });
  });

  function size(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (Math.round(n / 104857.6) / 10) + ' MB';
  }

  function ago(ms) {
    var d = KOS.time.of(ms), now = KOS.time.now();
    if (U.ymd(d) === U.ymd(now)) return 'today at ' + KOS.time.clock(d);
    var y = new Date(now.getTime() - 86400000);
    if (U.ymd(d) === U.ymd(y)) return 'yesterday';
    return 'on ' + KOS.time.dateShort(d);
  }

  // ------------------------------------------------------------ reading hub data

  // /api/reading: books in progress (from the Kindle reader's cc.db and
  // KOReader sidecars), streaks and time to finish. The last answer is kept
  // in localStorage so widgets paint at once.
  var CACHE = 'kos.readingCache';
  function cached() {
    try { return JSON.parse(localStorage.getItem(CACHE)); } catch (e) { return null; }
  }
  function fetchReading(cb) {
    KOS.get('/api/reading', function (err, rep) {
      if (!err && rep) {
        // the book to go on with isn't there any more: this page knows it at once (the store's word comes later)
        var db = KOS.kv('library'), last = rep.gone && db.peek('lastBook');
        if (last && last.path === rep.gone) db.put('lastBook', null);
        delete rep.gone;
        try { localStorage.setItem(CACHE, JSON.stringify(rep)); } catch (e) { /* full */ }
      }
      cb(err, rep || cached());
    });
  }
  function pct(b) { return Math.round(b.percent) + '%'; }
  function leftText(b) {
    if (!b.daysLeft) return '';
    return b.daysLeft === 1 ? 'about a day left' : 'about ' + b.daysLeft + ' days left';
  }
  function progressLine(b) { var l = leftText(b); return pct(b) + (l ? '  ·  ' + l : ''); }
  // for a Home tile (126px of text): no "about", and no estimate past 99 days
  function progressShort(b) {
    var d = b.daysLeft;
    return pct(b) + (d && d < 100 ? '  ·  ' + d + (d === 1 ? ' day left' : ' days left') : '');
  }
  function streakText(rep) {
    if (!rep || !rep.streak) return 'No reading streak yet';
    var s = rep.streak + '-day streak';
    return rep.readToday ? s : s + ', read today to keep it';
  }
  KOS.readingUtil = { cached: cached, fetch: fetchReading, progressLine: progressLine, progressShort: progressShort, streakText: streakText };

  KOS.apps.register({
    id: 'library', name: 'Library', icon: 'book', category: 'reading',
    description: 'Your books, sorted and searchable',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var prefs = U.extend({ sort: 'recent', type: '', fontSize: 1.15 }, db.peek('prefs', {}));
      var books = null, loadErr = null;
      var term = '';

      var p = ui.page({
        title: 'Library',
        actions: [
          { icon: 'download', label: 'Receive from your phone', onclick: function () { KOS.shell.launch('receive', null, { stack: true }); } },
          { icon: 'filter', label: 'Sort', onclick: chooseSort },
          { icon: 'folder', label: 'Where I look', yields: true, onclick: wherePage },
          { icon: 'refresh', label: 'Refresh', onclick: function () { load(true); } }
        ]
      });

      var contCard = h('div');
      var search = ui.input('', 'Search titles, authors');
      var chips = h('div', { cls: 'lib-chips' });
      var listEl = h('div');
      p.body.appendChild(contCard);
      p.body.appendChild(ui.searchField(search));
      p.body.appendChild(chips);
      p.body.appendChild(listEl);
      search.addEventListener('keyup', U.debounce(function () {
        if (search.value === term) return;
        term = search.value;
        renderList();
      }, 400), false);

      function savePrefs() { db.put('prefs', prefs); }

      // The list opens as it was found last (kept=1: at once), and then it is looked for again:
      // drawn once more only when something is different.
      var busy = false, asked = false, others = 0, foreign = {}, shown = '';
      function load(manual) {
        if (manual) asked = true; // (tapped while it looks by itself: that look answers)
        if (busy) return; // one question at a time
        busy = true;
        if (books) return look();
        ui.clear(listEl).appendChild(h('div', { cls: 'muted center', style: 'padding:2rem', text: 'Looking for books…' }));
        KOS.get('/api/books?kept=1', function (err, list) {
          if (err) { busy = asked = false; loadErr = err; return renderList(); }
          took(list);
          setTimeout(look, 0);
        });
      }
      function took(list) {
        var now = JSON.stringify(list || []);
        loadErr = null;
        if (books && now === shown) return;
        shown = now;
        books = [];
        U.each(list || [], function (b) { var c = named(b); books.push({ book: b, title: c.title, author: c.author, series: b.series || '', no: b.no || 0, find: (c.title + ' ' + c.author + ' ' + (b.series || '') + ' ' + b.name).toLowerCase() }); });
        cacheFind(list);
        renderChips();
        renderList();
      }
      function look() {
        KOS.get('/api/books', function (err, list) {
          var manual = asked;
          busy = asked = false;
          if (err) { if (manual) ui.toast(ui.whole(err.message)); } else took(list);
          if (manual && !err) ui.toast(books.length + (books.length === 1 ? ' book' : ' books'));
          // the books that lie there and KindleOS doesn't read: how many is said under the
          // list, and one of them is no book to go on with (it was, when Amazon's reader
          // still opened from here)
          KOS.get('/api/books/others', function (e2, d) {
            if (e2 || !d) return;
            var n = d.count || 0, last = db.peek('lastBook');
            foreign = {};
            U.each(d.paths || [], function (x) { foreign[x] = 1; });
            if (last && last.path && foreign[last.path]) forget(last.path);
            if (n === others) return;
            others = n;
            renderList();
          });
        });
      }

      // ------------------------------------------------------------ continue card

      // The book you were last in: the reader's own progress when there is
      // some, else the last book opened from here.
      var rep = cached();
      function renderCont() {
        ui.clear(contCard);
        var last = db.peek('lastBook');
        var cur = rep && rep.books && rep.books[0];
        if (cur && last && last.at > cur.lastRead && last.path !== cur.path) cur = null; // opened something newer here
        var title, path, line, meter = null;
        if (cur) {
          title = cur.title; path = cur.path; line = progressLine(cur);
          meter = h('div', { cls: 'meter' }, [h('i', { style: 'width:' + Math.max(2, Math.round(cur.percent)) + '%' })]);
        } else if (last && last.path) {
          title = last.title; path = last.path; line = 'Opened ' + ago(last.at || Date.now());
        }
        if (title) contCard.appendChild(ui.action({ eyebrow: 'Continue reading', title: title, extra: meter, sub: line,
          onclick: function () { openBook(path, title); } }));
        if (!title && !(rep && (rep.books.length || rep.finished.length))) return;
        var hub = h('div', { cls: 'list boxed lib-hub' });
        hub.appendChild(ui.row({ icon: 'bookmark', title: 'Reading', sub: rep ? streakText(rep) + '  ·  ' + rep.books.length + ' in progress' : 'Streaks and time to finish', chevron: true, onclick: function () { hubPage(); } }));
        contCard.appendChild(hub);
      }
      function progress() { fetchReading(function (err, r) { if (r) { rep = r; renderCont(); p.refreshPager(); } }); }
      progress();
      if (db.peek('openIn')) db.del('openIn'); // which reader each book was in, until 1.1

      // ------------------------------------------------------------ list

      function renderChips() {
        ui.clear(chips);
        if (!books || !books.length) return;
        var counts = {};
        U.each(books, function (b) { var t = typeOf(b.book.name); counts[t] = (counts[t] || 0) + 1; });
        function chip(value, label) {
          chips.appendChild(h('span', { cls: 'chip' + (prefs.type === value ? ' on' : ''), text: label, onclick: function () {
            prefs.type = value;
            savePrefs();
            renderChips();
            renderList();
          } }));
        }
        chip('', 'All ' + books.length);
        U.each(TYPES, function (t) { if (counts[t]) chip(t, t + ' ' + counts[t]); });
      }

      // what a book stands under: its author, its series, or the folder it lies in
      function under(e) {
        if (prefs.sort === 'author' || prefs.sort === 'series') return e[prefs.sort];
        if (prefs.sort !== 'folder') return '';
        var at = e.book.path.lastIndexOf('/');
        return at < 0 ? '' : e.book.path.slice(0, at);
      }
      var SORTS = { recent: 'Recent', title: 'By title', author: 'By author', series: 'By series', folder: 'By folder' };

      function visible() {
        var q = term.toLowerCase().replace(/^\s+|\s+$/g, '');
        var out = [];
        U.each(books || [], function (e) {
          if (prefs.type && typeOf(e.book.name) !== prefs.type) return;
          if (q && e.find.indexOf(q) < 0) return;
          out.push(e);
        });
        out.sort(function (a, b) {
          var x = under(a), y = under(b);
          // (without an author, or beside the folders: at the end)
          if (x !== y) return !x ? 1 : !y ? -1 : x.toLowerCase() < y.toLowerCase() ? -1 : 1;
          if (prefs.sort === 'series' && x && a.no !== b.no) return a.no - b.no;
          if (prefs.sort !== 'recent') return a.title.toLowerCase() < b.title.toLowerCase() ? -1 : 1;
          return (b.book.modified || 0) - (a.book.modified || 0);
        });
        return out;
      }

      // what the rows say of how far each is read, as they were drawn
      var drawnWith = '';
      function progressNow() { return JSON.stringify([db.peek('places', {}), db.peek('pos', {}), rep && rep.books]); }
      function renderList() {
        var top = p.scroller.scrollTop;
        drawnWith = progressNow();
        ui.clear(listEl);
        renderCont();
        if (loadErr && !books) {
          listEl.appendChild(ui.empty('wifiOff', 'Couldn’t load your books', ui.whole(loadErr.message),
            { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
          p.setTitle('Library', 'Offline');
          return p.refreshPager();
        }
        if (!books) return;
        p.setTitle('Library', books.length + (books.length === 1 ? ' book' : ' books') + '  ·  ' + (SORTS[prefs.sort] || SORTS.recent));
        if (!books.length) {
          listEl.appendChild(ui.empty('book', 'No books yet', 'Copy EPUB, PDF, MOBI, AZW3, Word, FB2, RTF, CBZ or TXT files onto the Kindle over USB, into “documents” or a folder of your own.',
            { icon: 'folder', label: 'Where I look', onclick: wherePage }));
          left();
          return p.refreshPager();
        }
        var list = visible();
        if (!list.length) {
          listEl.appendChild(ui.empty('search', 'No matches', 'Try a different search or type filter.'));
          return p.refreshPager();
        }
        var none = { author: 'No author', series: 'In no series', folder: 'In no folder' }[prefs.sort];
        ui.longList(p, listEl, list.length, function (i) {
          var e = list[i], t = typeOf(e.book.name), sub = [], far = readBy(e.book.path);
          if (e.author && prefs.sort !== 'author') sub.push(e.author);
          if (e.series && prefs.sort !== 'series') sub.push(e.series + (e.no ? ' ' + e.no : ''));
          else if (e.series && e.no) sub.push('Book ' + e.no);
          sub.push(t);
          if (far) sub.push(far);
          return ui.row({
            icon: t === 'TXT' ? 'notes' : 'book', title: e.title, sub: sub.join('  ·  '),
            end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (ev) {
              ev.stopPropagation();
              options(e);
            } }), endCls: 'narrow',
            onclick: function () { openBook(e.book.path, e.title); }
          });
        }, { top: top, head: none && function (i) { return under(list[i]) || none; } });
        left();
        p.refreshPager();
      }
      // What isn't listed: one quiet line, so that nobody looks for a book that is there.
      function left() {
        if (!others || term || prefs.type || KOS.settings.get('books.left', true) === false) return;
        var el = h('p', { cls: 'small muted lib-left' });
        ui.line(el, (others === 1 ? 'One more book here is' : others + ' more books here are') + ' locked, or of a kind KindleOS doesn\u2019t read. ' + (others === 1 ? 'It is' : 'They are') + ' in the Kindle\u2019s own Library, outside KindleOS.');
        listEl.appendChild(el);
      }

      function chooseSort() {
        ui.menu('Sort books', [
          { icon: prefs.sort === 'recent' ? 'check' : 'clock', label: 'Recently added', onclick: function () { prefs.sort = 'recent'; savePrefs(); renderList(); } },
          { icon: prefs.sort === 'title' ? 'check' : 'text', label: 'Title (A–Z)', onclick: function () { prefs.sort = 'title'; savePrefs(); renderList(); } },
          { icon: prefs.sort === 'author' ? 'check' : 'user', label: 'Author', onclick: function () { prefs.sort = 'author'; savePrefs(); renderList(); } },
          { icon: prefs.sort === 'series' ? 'check' : 'list', label: 'Series', onclick: function () { prefs.sort = 'series'; savePrefs(); renderList(); } },
          { icon: prefs.sort === 'folder' ? 'check' : 'folder', label: 'Folder', onclick: function () { prefs.sort = 'folder'; savePrefs(); renderList(); } }
        ]);
      }

      // ------------------------------------------------------------ where it looks

      // Each folder with a switch. What is switched by hand stays as it is (settings: books.folders).
      function wherePage() {
        var wp = ui.page({ title: 'Where I look' }), note = h('p', { cls: 'muted', style: 'margin-top:0' }), l = h('div', { cls: 'list boxed' }), before = '';
        ui.line(note, 'The Library shows the books in these folders. Folders of programs and of the Kindle itself are left alone.');
        wp.body.appendChild(note);
        wp.body.appendChild(l);
        wp.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', text: 'Add a folder', onclick: function () { choose(''); } }));
        wp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Under the list' }));
        wp.body.appendChild(h('div', { cls: 'list boxed' }, [ui.row({ title: 'Say what is left out', sub: 'How many books are locked, or not for KindleOS', wrap: true, endCls: 'narrow',
          end: ui.switchEl(KOS.settings.get('books.left', true) !== false, function (v) { KOS.settings.set('books.left', v, function () { renderList(); }); }) })]));
        function tick(path, on, then) {
          var f = {};
          f[path] = on;
          KOS.settings.set({ books: { folders: f } }, function (err) {
            if (err) ui.toast('Not saved: ' + err.message);
            look();
            load(false);
            if (!err && then) then();
          });
        }
        function look() {
          KOS.get('/api/books/folders', function (err, d) {
            if (err || !d) { ui.clear(l).appendChild(ui.row({ title: 'Couldn\u2019t look', sub: err ? ui.whole(err.message) : '', wrap: true })); before = ''; return wp.refreshPager(); }
            var now = JSON.stringify(d.folders);
            if (now === before) return;
            before = now;
            ui.clear(l);
            U.each(d.folders, function (f) {
              l.appendChild(ui.row({ icon: 'folder', title: f.path === KOS.yours.ROOT ? 'Your files' : f.path || 'In no folder', titleWrap: true, wrap: true, endCls: 'narrow',
                sub: f.on ? (f.books === 1 ? '1 book' : f.books + ' books') : f.why === 'program' ? 'Left out: a program\u2019s folder' : 'Left out',
                end: ui.switchEl(f.on, function (v) { tick(f.path, v); }) }));
            });
            wp.refreshPager();
          });
        }
        // a folder further down, or one that is left alone by itself: from the storage's own list
        function choose(path) {
          KOS.get('/api/fs/list?path=' + encodeURIComponent(path), function (err, list) {
            if (err) return ui.toast(err.message);
            var items = path ? [{ icon: 'check', label: 'Look in \u201C' + path.replace(/^.*\//, '') + '\u201D', onclick: function () { tick(path, true, function () { ui.toast('The Library looks there too'); }); } }] : [];
            U.each(list || [], function (f) { if (f.dir && !/\.sdr$/i.test(f.name)) items.push({ icon: 'folder', label: f.name, onclick: function () { choose(f.path); } }); });
            if (!items.length) return ui.toast('No folders here');
            ui.menu(path || 'Which folder?', items);
          });
        }
        look();
        ctx.show(wp);
        ui.soon(l, 'folder', 'Looking\u2026');
      }

      // ------------------------------------------------------------ opening

      function remember(path, title) {
        db.put('lastBook', { title: title, path: path, at: Date.now() });
      }
      // a book that isn't there any more is not the one to go on with
      function forget(path) {
        var last = db.peek('lastBook');
        if (last && last.path === path) { db.put('lastBook', null); renderCont(); p.refreshPager(); }
      }

      function isText(path) { return /\.txt$/i.test(path); }
      // does it open in KindleOS? (What doesn't is not listed, and not opened.)
      function ownBook(path) { return KOS.reader.can(known(path)) || isText(path); }
      // what the list says about a book; before it is loaded, what it said the last time
      function known(path) {
        var out = path;
        if (foreign[path]) return { path: path, kind: 'x', opens: false }; // (left out of the list: locked, or not a kind for KindleOS)
        U.each(books || [], function (e) { if (e.book.path === path) out = e.book; });
        if (out === path) U.each(findList || [], function (b) { if (b.p === path && (b.x || isText(path))) out = { path: path, kind: 'x', opens: !b.x }; });
        return out;
      }
      // how far a book is read: "34%", "Finished", or nothing
      function readBy(path) {
        var out = '';
        if (rep) {
          U.each(rep.finished || [], function (b) { if (b.path === path) out = 'Finished'; });
          U.each(rep.books || [], function (b) { if (b.path === path) out = pct(b); });
        }
        var at = db.peek('pos', {})[path];
        return out || (at > 0.005 ? Math.round(at * 100) + '%' : '');
      }

      // ⋯: what else can be done with a book, without going to Files
      function options(e) {
        var path = e.book.path, own = ownBook(path);
        ui.menu(e.title, [
          own && { icon: 'book', label: 'Read', onclick: function () { openBook(path, e.title); } },
          KOS.beam.can() && { icon: 'send', label: 'Beam to another Kindle', onclick: function () { KOS.beam(ctx, 'book', path, e.title); } },
          { icon: 'info', label: 'About this book', onclick: function () { about(e); } },
          !KOS.kids.on() && { icon: 'trash', label: 'Delete', onclick: function () { remove(e); } }
        ]);
      }
      function about(e) {
        ui.sheet(e.title, function (el) {
          var t = h('tbody');
          function line(k, v) { if (v) t.appendChild(h('tr', null, [h('td', { cls: 'k', text: k }), h('td', { text: v })])); }
          line('Author', e.author);
          line('Kind', typeOf(e.book.name));
          line('Read', readBy(e.book.path) || 'Not begun');
          line('Added', e.book.modified ? KOS.time.day(U.ymd(KOS.time.of(e.book.modified * 1000))) : '');
          line('Size', size(e.book.size));
          line('File', e.book.path.replace(/^documents\//, ''));
          line('Also in', (e.book.also || []).join(', ').replace(/(^|, )documents\//g, '$1'));
          el.appendChild(h('table', { cls: 'lib-about' }, [t]));
        });
      }
      function remove(e) {
        ui.confirm('Delete this book?', '\u201C' + e.title + '\u201D will be moved to the .trash folder in your Kindle storage. Its highlights stay.', 'Move to trash', function () {
          KOS.post('/api/fs/delete', { path: e.book.path }, function (err) {
            if (err) return ui.alert('Delete failed', err.message);
            forget(e.book.path);
            ui.toast('Moved to trash');
            load(false);
          });
        }, true);
      }

      // at: a highlight to open it at (Highlights › Open in the book)
      function openBook(path, title, at, asked) {
        // a text that just came (Receive): long as a book, or short? The list knows
        if (isText(path) && !asked && known(path) === path) return void KOS.get('/api/books', function (e, l) { if (!e) took(l); openBook(path, title, at, true); });
        if (KOS.reader.can(known(path))) {
          // begun in another reader: opened as far as it was read there
          var far = (isText(path) && db.peek('pos', {})[path] || 0) * 100;
          if (rep) U.each(rep.books || [], function (b) { if (b.path === path && b.source !== 'kindleos') far = b.percent; });
          return KOS.reader.open(ctx, path, title, { onclose: progress, at: at, pct: far, opened: function () { remember(path, title); }, failed: function () { forget(path); } });
        }
        if (isText(path)) {
          return textReader(path, title);
        }
        // Not a book KindleOS reads (a highlight of one, an old "Continue reading", a link):
        // said, and forgotten as the book to go on with. Nothing of Amazon's is started.
        forget(path);
        ui.toast('KindleOS doesn\u2019t read this book');
      }

      // ------------------------------------------------------------ reading hub

      function hubPage() {
        var hp = ui.page({ title: 'Reading', actions: [{ icon: 'refresh', label: 'Refresh', onclick: function () { load(); } }] });
        var body = hp.body;
        function stat(label, value) {
          return h('div', null, [h('div', { cls: 'card stat' }, [h('b', { text: value }), h('div', { cls: 'caps', text: label })])]);
        }
        function paint(r) {
          ui.clear(body);
          if (!r) {
            body.appendChild(ui.empty('bookmark', 'No reading data', 'Couldn’t reach KindleOS. Try again in a moment.'));
            return hp.refreshPager();
          }
          rep = r;
          hp.setTitle('Reading', streakText(r));
          // the value says the count; the unit is in the label so it fits
          body.appendChild(h('div', { cls: 'cols' }, [
            stat('Streak', String(r.streak)),
            stat('Best streak', String(r.best)),
            stat('Finished', String(r.finished.length))
          ]));

          // the last four weeks, Monday first; a filled day is a reading day
          body.appendChild(h('div', { cls: 'caps section-title', text: 'Last 4 weeks' }));
          var grid = h('table', { cls: 'lib-weeks' });
          var head = h('tr');
          // (not new Date(date + 'T12:00:00'): the Kindle's WebKit can't read that,
          // and every day slid under the wrong weekday)
          var first = U.parseYmd(r.days[0].date) || new Date();
          var lead = (first.getDay() + 6) % 7; // blank cells before the first day
          var names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
          U.each(names, function (n) { head.appendChild(h('th', { text: n })); });
          grid.appendChild(head);
          var tr = h('tr'), col = 0;
          for (var i = 0; i < lead; i++) { tr.appendChild(h('td')); col++; }
          var today = r.days[r.days.length - 1].date;
          U.each(r.days, function (d) {
            if (col === 7) { grid.appendChild(tr); tr = h('tr'); col = 0; }
            var cls = (d.gain > 0.05 ? 'on' : '') + (d.date === today ? ' today' : '');
            tr.appendChild(h('td', null, [h('i', { cls: cls }, ui.mid(String(+d.date.slice(8)), true))]));
            col++;
          });
          while (col < 7) { tr.appendChild(h('td')); col++; }
          grid.appendChild(tr);
          body.appendChild(grid);

          function bookList(title, list, finished) {
            if (!list.length) return;
            body.appendChild(h('div', { cls: 'caps section-title', text: title }));
            var l = h('div', { cls: 'list' });
            U.each(list, function (b) {
              var sub = (b.author ? b.author + '  ·  ' : '') + (finished ? 'Finished' : progressLine(b));
              var row = ui.row({ icon: finished ? 'check' : 'book', title: b.title, sub: sub, chevron: true,
                onclick: function () { openBook(b.path, b.title); } });
              if (!finished) {
                var main = row.querySelector('.r-main');
                if (main) main.appendChild(h('div', { cls: 'meter lib-meter' }, [h('i', { style: 'width:' + Math.max(2, Math.round(b.percent)) + '%' })]));
              }
              l.appendChild(row);
            });
            body.appendChild(l);
          }
          bookList('In progress', r.books, false);
          bookList('Finished', r.finished, true);
          if (!r.books.length && !r.finished.length) {
            body.appendChild(ui.empty('book', 'Nothing in progress', 'Open a book from the Library. How far you are shows here.'));
          }
          var src = r.sim ? 'Simulator: sample books and history.' :
            r.sources.length ? 'Progress from ' + r.sources.map(function (x) { return { kindle: 'the Kindle’s reader', koreader: 'KOReader', kindleos: 'KindleOS’s own reader' }[x] || x; }).join(', ').replace(/, ([^,]*)$/, ' and $1') + '.' : 'No reading progress found yet.';
          body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'A reading day is one where any book moved forward. Time left is your pace over the last two weeks. ' + src }));
          hp.refreshPager();
        }
        var busy = false;
        function load() { if (!busy) { busy = true; fetchReading(function (err, r) { busy = false; paint(r); }); } }
        paint(rep);
        load();
        ctx.show(hp);
      }

      // ------------------------------------------------------------ text reader

      function textReader(path, title) {
        var rp = ui.page({
          title: title, lines: true, // pages turn a whole line at a time; the finger scrolls it otherwise (Settings › Scrolling)
          actions: [
            { icon: 'text', label: 'Text size', onclick: textSettings }
          ]
        });
        var text = h('div', { cls: 'lib-reader', style: 'font-size:' + prefs.fontSize + 'rem' });
        ui.words(rp.body.appendChild(text), { page: rp, from: title, when: function () { if (pour) pour.all(); return ready; } });
        var sc = rp.scroller;
        var ready = false, pour = null;

        var place = ui.read(sc), fraction = place.fraction;
        function restore(frac) {
          place.go(frac);
          rp.refreshPager();
          setTimeout(updateSub, 20);
        }
        function updateSub() { rp.setTitle(title, place.text()); }
        var savePos = U.debounce(function () {
          // (a closed page has no height: Back within 0.6 s of a page turn wrote
          // the place as 0, over the one onClose had kept)
          if (!ready || !document.body.contains(sc)) return;
          var pos = db.peek('pos', {});
          pos[path] = Math.round(fraction() * 1e6) / 1e6;
          db.put('pos', pos);
          updateSub();
        }, 600);
        sc.addEventListener('scroll', savePos, false);

        ui.soon(text, 'notes');
        KOS.get('/api/fs/read?path=' + encodeURIComponent(path), function (err, data) {
          ui.clear(text);
          if (err) {
            text.appendChild(ui.empty('notes', 'This text didn’t open', ui.whole(err.message)));
            forget(path);
            return rp.refreshPager();
          }
          if (!/\S/.test(data || '')) { // nothing to read, and nothing to go on reading
            text.appendChild(ui.empty('notes', 'This file is empty', ''));
            forget(path);
            return rp.refreshPager();
          }
          remember(path, title);
          renderCont();
          var src = String(data || '').replace(/\r\n?/g, '\n');
          var MAX = 3000000;
          var cut = src.length > MAX;
          if (cut) src = src.slice(0, MAX);
          // Blank lines separate paragraphs; single newlines inside are line wraps.
          var paras = src.split(/\n\s*\n/);
          var html = [];
          // An article saved by Receive: "Title", then "Site · Byline" and
          // its address, then paragraphs; short unpunctuated ones are headings.
          var article = paras.length > 2 && /^[^\n]{1,300}$/.test(paras[0]) && /\nhttps?:\/\/\S+\s*$/.test(paras[1]);
          var first = true;
          U.each(paras, function (para, i) {
            var t = para.replace(/^\s+|\s+$/g, '');
            if (!t) return;
            if (article && i === 0) return html.push('<h1 class="lib-atitle">' + U.esc(t) + '</h1>');
            if (article && i === 1) {
              var lines = t.split('\n');
              return html.push('<p class="lib-ameta">' + U.esc(lines[0]) + '<span>' + U.esc(lines.slice(1).join(' ').replace(/^https?:\/\/(www\.)?/, '')) + '</span></p>');
            }
            if (article && i > 2 && t.length < 70 && t.indexOf('\n') < 0 && !/[.!?:;,"”’)]$/.test(t) && !/^• /.test(t)) {
              first = true;
              return html.push('<p class="lib-ahead">' + U.esc(t) + '</p>');
            }
            html.push('<p' + (first ? ' class="lib-first"' : '') + '>' + U.esc(t).replace(/\n/g, '<br>') + '</p>');
            first = false;
          });
          if (cut) html.push('<p class="lib-first faint">… The rest of this file is too long to show here.</p>');
          // opened for the first time: its first screens now, the rest behind
          // them (a whole book kept as text took the Kindle many seconds);
          // where it was left: all of it, to know where that is
          var at = db.peek('pos', {})[path] || 0;
          pour = ui.pour(text, html, function () {
            setTimeout(function () {
              if (!document.body.contains(text)) return;
              if (at) restore(at); else { rp.refreshPager(); updateSub(); }
              ready = true;
            }, 30);
          });
          if (at) pour.all();
        }, { text: true, timeout: 60000 });

        function textSettings() {
          if (pour) pour.all();
          ui.sheet('Text size', function (el) {
            el.appendChild(ui.stepper(prefs.fontSize, {
              min: 0.8, max: 2.2, step: 0.1, format: function (v) { return Math.round(v * 100) + '%'; }
            }, function (v) {
              var frac = fraction();
              prefs.fontSize = v;
              savePrefs();
              text.style.fontSize = v + 'rem';
              setTimeout(function () { restore(frac); }, 0);
            }));
            el.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.8rem', text: 'Texts here and articles in Wikipedia share this size.' }));
          });
        }

        rp.onClose = function () {
          if (pour) pour.stop();
          sc.removeEventListener('scroll', savePos, false);
          if (ready) {
            var pos = db.peek('pos', {});
            pos[path] = Math.round(fraction() * 1e6) / 1e6;
            db.put('pos', pos);
          }
        };
        ctx.show(rp);
      }

      // back from Receive or a reader: new books may have arrived
      p.onShow = function () {
        if (books && progressNow() !== drawnWith) renderList(); else { renderCont(); p.refreshPager(); }
        load(false);
      };
      renderCont();
      renderChips();
      // { open: {path, title} } opens that book over the list; with only: true
      // (Today, Highlights) the book alone, so Back returns to where it came
      // from (one KindleOS doesn't read keeps the list under it, and says so)
      var o = ctx.params && ctx.params.open;
      if (!(o && o.path && ctx.params.only && ownBook(o.path))) ctx.show(p);
      load(false);
      if (o && o.path) {
        openBook(o.path, o.title || o.path, o.at);
      }
    }
  });
})(window.KOS);

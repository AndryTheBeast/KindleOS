/* Library: the book list, search, sort and type filters, opening books in
 * the Kindle reader, the built-in text reader (pages, text size, the saved
 * place), Continue reading, the Reading hub and KOReader progress.
 *
 * Also the helpers the media and files suites (40-44) share, as ST.mf:
 * every call the shell makes to the kernel is recorded (MF.calls), and a
 * call can be made to fail or answer once (MF.fail, MF.answer) to reach the
 * screens a person sees when KindleOS doesn't answer.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;

  // ------------------------------------------------------------ shared helpers (40-44)

  var MF = ST.mf = {};
  MF.calls = [];
  MF.rules = [];
  var origApi = KOS.api;
  function answerLater(cb, r) {
    setTimeout(function () {
      if (!cb) return;
      if (r.error) cb(new Error(r.error), null, r.status || 0);
      else cb(null, r.data, 200);
    }, 40);
  }
  KOS.api = function (method, path, body, cb, opts) {
    if (path.indexOf('/api/events') !== 0) {
      MF.calls.push({ method: method, path: path, body: body, at: Date.now() });
      if (MF.calls.length > 600) MF.calls.shift();
    }
    for (var i = 0; i < MF.rules.length; i++) {
      var r = MF.rules[i];
      if ((r.method && r.method !== method) || !r.re.test(path)) continue;
      MF.rules.splice(i, 1);
      if (r.slow) { // the real call, only later (the Kindle on a slow day)
        (function (self, a) { setTimeout(function () { origApi.apply(self, a); }, r.slow); })(this, arguments);
        return { abort: function () {} };
      }
      answerLater(cb, r);
      return { abort: function () {} };
    }
    return origApi.apply(this, arguments);
  };
  // the next matching call fails (as if KindleOS didn't answer) or gets data
  MF.fail = function (method, re, msg) { MF.rules.push({ method: method, re: re, error: msg || 'The KindleOS service is not running' }); };
  MF.answer = function (method, re, data) { MF.rules.push({ method: method, re: re, data: data }); };
  MF.slow = function (method, re, ms) { MF.rules.push({ method: method, re: re, slow: ms }); };
  MF.count = function (method, re) {
    var n = 0;
    for (var i = 0; i < MF.calls.length; i++) if (MF.calls[i].method === method && re.test(MF.calls[i].path)) n++;
    return n;
  };
  MF.last = function (method, re) {
    for (var i = MF.calls.length - 1; i >= 0; i--) if (MF.calls[i].method === method && re.test(MF.calls[i].path)) return MF.calls[i];
    return null;
  };
  // counts kept between steps: MF.mark(t, 'name', method, re), then MF.more(t, 'name', ...)
  var marks = {};
  MF.mark = function (t, name, method, re) {
    return t['do']('count ' + name, function () { marks[name] = MF.count(method, re); });
  };
  MF.more = function (t, name, method, re, what) {
    return t.until(function () { return MF.count(method, re) > marks[name]; }, what || ('a new ' + method + ' ' + re));
  };
  MF.noMore = function (t, name, method, re, what) {
    return t.ok(function () { return MF.count(method, re) === marks[name]; }, what || ('no new ' + method + ' ' + re));
  };
  // toasts shown after a mark (the runner's toast() also accepts older ones)
  var tmark = 0;
  MF.markToasts = function (t) { return t['do']('mark toasts', function () { tmark = ST.toasts.length; }); };
  MF.toast = function (t, text, ms) {
    return t.until(function () {
      for (var i = tmark; i < ST.toasts.length; i++) {
        var s = ST.toasts[i].text;
        if (text instanceof RegExp ? text.test(s) : s.indexOf(text) >= 0) return true;
      }
      return false;
    }, 'a new toast “' + text + '”', ms || 7000);
  };
  MF.noToast = function (t, text) {
    return t.ok(function () {
      for (var i = tmark; i < ST.toasts.length; i++) if (ST.toasts[i].text.indexOf(text) >= 0) return false;
      return true;
    }, 'no toast “' + text + '”');
  };
  // the titles of the rows in the top layer (sel: the lists to read)
  MF.titles = function (sel) {
    var out = [], els = ST.layer().querySelectorAll((sel || '.list') + ' .row .r-title');
    for (var i = 0; i < els.length; i++) out.push(ST.norm(els[i].textContent));
    return out;
  };
  MF.rowSub = function (title, sel) {
    var rows = ST.layer().querySelectorAll((sel || '.list') + ' .row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === ST.norm(title)) { var s = rows[i].querySelector('.r-sub'); return s ? ST.norm(s.textContent) : ''; }
    }
    return null;
  };
  // the page title and subtitle on the top page
  MF.title = function () {
    var pages = document.querySelectorAll('#view > .page');
    var pg = pages[pages.length - 1];
    var t = pg && pg.querySelector('.bar-t');
    if (!t) return '';
    var sub = t.querySelector('small');
    return ST.norm((t.firstChild && t.firstChild.nodeType === 3 ? t.firstChild.nodeValue : '') + (sub ? ' ' + sub.textContent : ''));
  };
  // (at the largest text the small words may leave out their last parts)
  MF.titleIs = function (want) {
    var got = MF.title();
    return got === want || KOS.settings.get('textScale') > 1 && !!got && want.indexOf(got + ' · ') === 0;
  };
  MF.enc = encodeURIComponent;
  // A page turn moves the page; the browser then sends 'scroll'. A browser
  // tab in the background never sends it (no rendering), so it is sent here
  // as the browser would.
  MF.scrolled = function (t) {
    return t['do']('the page scrolled', function () {
      var pages = document.querySelectorAll('#view > .page'), sc = pages.length && pages[pages.length - 1].querySelector('.body');
      if (!sc) return false;
      var e = document.createEvent('HTMLEvents');
      e.initEvent('scroll', false, false);
      sc.dispatchEvent(e);
    });
  };
  // files on the sandbox's Kindle
  MF.write = function (t, path, text) {
    return t.api('POST', '/api/fs/write?path=' + MF.enc(path), text, function (d) { return d && d.ok === true; }, { raw: true });
  };
  MF.remove = function (t, path) {
    // to the trash; a file that is already gone is fine
    return t.step('remove ' + path, function (done) {
      KOS.post('/api/fs/delete', { path: path }, function () { done(); });
    });
  };
  MF.exists = function (t, path, want) {
    return t.step((want ? 'exists ' : 'gone ') + path, function (done) {
      var dir = path.replace(/\/[^\/]*$/, ''), name = path.slice(dir.length + 1);
      KOS.get('/api/fs/list?path=' + MF.enc(dir) + '&hidden=1', function (err, list) {
        var found = false;
        U.each(list || [], function (e) { if (e.name === name) found = true; });
        done(found === want ? null : path + (want ? ' is not there' : ' is still there'));
      });
    });
  };
  // binary files (pictures) go up as a Blob
  MF.writeBlob = function (t, path, makeBlob) {
    return t.step('write ' + path, function (done) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', KOS.apiBase + '/api/fs/write?path=' + MF.enc(path), true);
      if (KOS.token) xhr.setRequestHeader('X-KOS-Token', KOS.token);
      xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) done(xhr.status === 200 ? null : 'write ' + path + ': ' + xhr.status);
      };
      xhr.send(makeBlob());
    });
  };
  // MF.png(w, hgt, shade): a plain grey PNG of exactly w × hgt pixels, made
  // byte by byte. Not from a canvas: the Kindle backs a canvas at 1.8× and
  // exports it so (30 × 20 came out 54 × 36, 2026-12-21).
  MF.png = function (w, hgt, shade) {
    var m = /^#?([0-9a-f])([0-9a-f])?/i.exec(shade || '#888'), grey = parseInt(m[1] + (m[2] && (shade || '').length > 4 ? m[2] : m[1]), 16);
    var crcT = [];
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    var out = [];
    function u32(v) { out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); }
    function chunk(type, data) {
      u32(data.length);
      var start = out.length, i;
      for (i = 0; i < 4; i++) out.push(type.charCodeAt(i));
      for (i = 0; i < data.length; i++) out.push(data[i]);
      var crc = 0xffffffff;
      for (i = start; i < out.length; i++) crc = crcT[(crc ^ out[i]) & 255] ^ (crc >>> 8);
      u32((crc ^ 0xffffffff) >>> 0);
    }
    // the rows: filter 0, then one grey byte a pixel
    var raw = [], x, y;
    for (y = 0; y < hgt; y++) { raw.push(0); for (x = 0; x < w; x++) raw.push(grey); }
    // zlib, stored (no compression): 65535 bytes a block
    var z = [0x78, 0x01], a1 = 1, a2 = 0, p = 0;
    for (var j = 0; j < raw.length; j++) { a1 = (a1 + raw[j]) % 65521; a2 = (a2 + a1) % 65521; }
    do {
      var len = Math.min(65535, raw.length - p), last = p + len >= raw.length;
      z.push(last ? 1 : 0, len & 255, len >>> 8, ~len & 255, (~len >>> 8) & 255);
      for (var q = 0; q < len; q++) z.push(raw[p + q]);
      p += len;
    } while (p < raw.length);
    z.push((a2 >>> 8) & 255, a2 & 255, (a1 >>> 8) & 255, a1 & 255);
    out.push(137, 80, 78, 71, 13, 10, 26, 10);
    chunk('IHDR', [(w >>> 24) & 255, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, (hgt >>> 24) & 255, (hgt >>> 16) & 255, (hgt >>> 8) & 255, hgt & 255, 8, 0, 0, 0, 0]);
    chunk('IDAT', z);
    chunk('IEND', []);
    var arr = new Uint8Array(out.length);
    for (var r = 0; r < out.length; r++) arr[r] = out[r];
    // the Kindle's WebKit has no Blob constructor: the raw bytes go up instead
    try { return new Blob([arr], { type: 'image/png' }); } catch (e) { return arr.buffer; }
  };
  // a kv value the suite changes is put back at the end
  MF.kvSave = function (t, app, key, into) {
    return t.step('keep ' + app + '/' + key, function (done) {
      KOS.get('/api/kv/' + app + '/' + key, function (err, v) { into[app + '/' + key] = err ? null : v; done(); });
    });
  };
  MF.kvRestore = function (t, app, key, from) {
    return t.step('put back ' + app + '/' + key, function (done) {
      var v = from[app + '/' + key];
      if (v === undefined || v === null) KOS.kv(app).del(key, function () { done(); });
      else KOS.kv(app).put(key, v, function (e) { done(e ? 'put back ' + key + ': ' + e.message : null); });
    });
  };
  // Settings › Scrolling for the rest of the test (the runner puts it back): 'pages' or 'finger'
  MF.scrolling = function (t, how) { return t['do'](how === 'pages' ? 'pages turn' : 'the finger scrolls', function () { KOS.settings.set('scrollMode', how); }); };
  MF.kvPut = function (t, app, key, v) {
    return t.step('set ' + app + '/' + key, function (done) {
      KOS.kv(app).put(key, v, function (e) { done(e ? e.message : null); });
    });
  };
  MF.kvDel = function (t, app, key) {
    return t.step('clear ' + app + '/' + key, function (done) { KOS.kv(app).del(key, function () { done(); }); });
  };
  // notes added by a test (from Receive, Highlights) are taken out again
  MF.dropNotes = function (t, test) {
    return t.step('take the test notes out of Notes', function (done) {
      KOS.kv('notes').get('items', function (err, items) {
        var keep = [];
        U.each(items || [], function (n) { if (!test(n)) keep.push(n); });
        KOS.kv('notes').put('items', keep, function () { done(); });
      }, []);
    });
  };
  // tap a control whose label is only known when the step runs
  MF.tapLater = function (t, label, what) {
    return t.step(what || 'tap', function (done) {
      var want = label(), end = Date.now() + 6000;
      (function poll() {
        var el = ST['find'](want);
        if (el) { el.click(); return setTimeout(function () { done(); }, 200); }
        if (Date.now() > end) return done((what || 'tap') + ': “' + want + '” is not on screen (screen: ' + ST.textIn().slice(0, 120) + ')');
        setTimeout(poll, 120);
      })();
    });
  };
  MF.current = function (t, id) {
    return t.until(function () { return KOS.shell.current === id; }, 'the app on screen is ' + id);
  };

  // ------------------------------------------------------------ Library

  var T = function (name, fn, o) { ST.test('Library', name, fn, o); };
  var BOOK = 'documents/Self-test Book.epub', STORY = 'documents/Self-test Story.txt', GUIDE = 'documents/Self-test Guide.pdf';
  var HUB = ['The Left Hand of Darkness', 'Meditations', 'A Brief History of Time', 'The Hobbit'];
  var TYPES = ['EPUB', 'AZW', 'MOBI', 'PDF', 'TXT']; // (no KFX: what KindleOS doesn't read is not listed)
  // the line under the list about the books it leaves out
  function leftOut() { var el = ST.layer().querySelector('.lib-left'); return el ? ST.norm(el.textContent) : ''; }
  var ONE_LEFT = 'One more book here is locked, or of a kind KindleOS doesn’t read. It is in the Kindle’s own Library, outside KindleOS.';

  // one row per book is one control; so are the Reading hub's books
  ST.alike('library', /^(The Left Hand of Darkness|Meditations|A Brief History of Time|The Hobbit)$/, 'a book in the Reading hub');
  ST.alike('library', /^Continue reading/, 'the Continue reading card');
  ST.alike('library', /^(?!(Back|Receive from your phone|Sort|Where I look|Add a folder|Author|Series|Folder|Look in .*|Refresh|More|Less|Text size|Read|Beam to another Kindle|About this book|Delete|Move to trash|Options|Recently added|Title \(A–Z\)|Reading|Try again|OK|Cancel|Previous page|Next page|(All|EPUB|AZW|MOBI|PDF|TXT) #|field .*|hold .*|\(no label.*)$)/, 'a book');

  function freshPrefs(t) {
    // a book another suite opened in our own reader counts as being read
    // (Find's test did: seen only in a whole run, 2026-12-23)
    MF.kvDel(t, 'library', 'places');
    return MF.kvPut(t, 'library', 'prefs', { sort: 'recent', type: '', fontSize: 1.15 });
  }
  function bookRows() { return MF.titles('.list:not(.boxed)'); }

  T('Every book on the Kindle is listed with its type and size', function (t) {
    var books = null;
    freshPrefs(t);
    t.api('GET', '/api/books', null, function (d) { books = d; return d && d.length >= 2 ? true : 'books: ' + JSON.stringify(d); })
      .launch('library')
      .see('Self-test Book').see('Self-test Story')
      .until(function () { return bookRows().length === books.length; }, 'one row per book from /api/books')
      .ok(function () { return bookRows().indexOf('Self-test Guide') < 0 || bookRows().join(' | '); }, 'the locked PDF is in no row: KindleOS doesn’t read it')
      .until(function () { return leftOut() === ONE_LEFT || leftOut(); }, 'one line under the list says that a book is left out, and where it is')
      .ok(function () { return ST.daily.barIs('Library ' + books.length + (books.length === 1 ? ' book' : ' books') + ' · Recent'); }, 'the title counts the books, sorted by Recent')
      .ok(function () { return MF.rowSub('Self-test Book') === 'KindleOS · EPUB' || MF.rowSub('Self-test Book'); }, 'the EPUB row says who wrote it, and EPUB')
      .ok(function () { return /^TXT( · \d+%)?$/.test(MF.rowSub('Self-test Story')) || MF.rowSub('Self-test Story'); }, 'the text row says TXT, and how far it is read')
      .ok(function () {
        var f = JSON.parse(localStorage.getItem('kos.libFind') || '[]'), ok = false;
        U.each(f, function (b) { if (b.t === 'Self-test Book' && b.p === BOOK) ok = true; });
        return ok && f.length === books.length;
      }, 'Find’s list of books is kept up to date')
      // the file name gives the author
      .api('POST', '/api/fs/write?path=' + MF.enc('documents/The_Selftest_Tale - Ada Lovelace.epub'), 'x', null, { raw: true })
      .tap('Refresh')
      .see('The Selftest Tale')
      .ok(function () { return MF.rowSub('The Selftest Tale') === 'Ada Lovelace · EPUB' || MF.rowSub('The Selftest Tale'); }, 'the author from the file name');
    MF.remove(t, 'documents/The_Selftest_Tale - Ada Lovelace.epub');
    // Amazon's own codes at the end of a name are not part of it
    var CODES = [['Selftest Code-cdeKey_A0B1C2D3E4F5061728394A5B6C7D8E9F.pdf', 'Selftest Code', 'PDF'],
      ['Selftest Life - Grace Hopper_FEDCBA9876543210FEDCBA9876543210.pdf', 'Selftest Life', 'Grace Hopper · PDF'],
      ['Selftest Robo\u0301tica-cdeKey_0F1E2D3C4B5A69788796A5B4C3D2E1F0.pdf', 'Selftest Rob\u00F3tica', 'PDF'], // (an accent as a sign of its own)
      ['Selftest Store_B000000000.azw3', 'Selftest Store', 'AZW']];
    U.each(CODES, function (c) { t.api('POST', '/api/fs/write?path=' + MF.enc('documents/' + c[0]), 'x', null, { raw: true }); });
    t.tap('Refresh').see('Selftest Store');
    U.each(CODES, function (c) { t.ok(function () { return bookRows().indexOf(c[1]) > -1 && MF.rowSub(c[1]) === c[2] || bookRows().join(' | ') + ' / ' + MF.rowSub(c[1]); }, '“' + c[1] + '”, without its code'); });
    t.type('Search titles, authors', 'rob\u00F3tica').until(function () { return bookRows().join() === 'Selftest Rob\u00F3tica' || bookRows().join(' | '); }, 'found by the letter one types').type('Search titles, authors', '');
    U.each(CODES, function (c) { MF.remove(t, 'documents/' + c[0]); });
    // (really gone: on the Kindle the one with the accent of its own stayed, and spoilt the next
    // test's order. Its browser had rewritten the path in the request; 28 Dec 2026, KOS.exact)
    U.each(CODES, function (c) { MF.exists(t, 'documents/' + c[0], false); });
    t.tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Back leaves the Library for Home');
  });

  T('Search finds titles and authors, any case, and says when nothing matches', function (t) {
    freshPrefs(t);
    MF.write(t, 'documents/Selftest Search - Grace Hopper.txt', 'A searchable text.\n');
    t.launch('library')
      .see('Selftest Search')
      .type('Search titles, authors', 'HOPPER')
      .until(function () { var r = bookRows(); return r.length === 1 && r[0] === 'Selftest Search'; }, 'only the book by Grace Hopper')
      .ok(function () { return MF.rowSub('Selftest Search').indexOf('Grace Hopper') === 0; }, 'its author is shown')
      .type('Search titles, authors', 'self-test sto')
      .until(function () { var r = bookRows(); return r.length === 1 && r[0] === 'Self-test Story'; }, 'only the Story by its title')
      .type('Search titles, authors', 'no book is called this')
      .see('No matches').see('Try a different search or type filter.')
      .type('Search titles, authors', '')
      .until(function () { return bookRows().length >= 3; }, 'every book again');
    MF.remove(t, 'documents/Selftest Search - Grace Hopper.txt');
  });

  T('Sort by title or by date; kept after reopening', function (t) {
    var mod = {};
    freshPrefs(t);
    MF.write(t, 'documents/Selftest Atlas.pdf', 'x'); // (three to put in order)
    t.api('GET', '/api/books', null, function (d) { U.each(d, function (b) { mod[b.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/ - .*$/, '')] = b.modified; }); return true; })
      .launch('library')
      .see('Self-test Book')
      .tap('Refresh').toast(/^\d+ books?$/).wait(500)
      .tap('Sort')
      .see('Sort books').see('Recently added').see('Title (A–Z)')
      .ok(function () { return document.getElementById('toast').style.display !== 'block'; }, 'the message from before does not lie over the choices')
      .tap('$.scrim').noOverlay()          // a menu closes by tapping outside it
      .tap('Sort')
      .tap('Title (A–Z)')
      .until(function () { return ST.daily.barIs('Library ' + bookRows().length + ' books · By title'); }, 'the title says By title')
      .ok(function () {
        var r = bookRows();
        for (var i = 1; i < r.length; i++) if (r[i - 1].toLowerCase() > r[i].toLowerCase()) return false;
        return r.length >= 3;
      }, 'the books are in A–Z order')
      .kv('library', 'prefs', function (v) { return v && v.sort === 'title'; })
      .home()
      .launch('library')
      .until(function () { return ST.daily.barIs('Library ' + bookRows().length + ' books · By title'); }, 'still By title after reopening')
      .tap('Sort')
      .tap('Recently added')
      .until(function () { return ST.daily.barIs('Library ' + bookRows().length + ' books · Recent'); }, 'the title says Recent')
      .ok(function () {
        var r = bookRows();
        for (var i = 1; i < r.length; i++) if ((mod[r[i - 1]] || 0) < (mod[r[i]] || 0)) return r[i - 1] + ' (' + mod[r[i - 1]] + ') before ' + r[i] + ' (' + mod[r[i]] + ')';
        return r.length >= 3;
      }, 'the newest books come first')
      .kv('library', 'prefs', function (v) { return v && v.sort === 'recent'; });
    MF.remove(t, 'documents/Selftest Atlas.pdf');
  });

  // ---- books anywhere on the Kindle (29 Dec 2026: most of the owner's lay in a folder beside
  // documents/, and the Library never showed one of them)

  function fb2(title, who, series, no) {
    return '<?xml version="1.0"?><FictionBook><description><title-info><book-title>' + title + '</book-title>' + (who ? '<author><first-name>' + who.split(' ')[0] + '</first-name><last-name>' + who.split(' ')[1] + '</last-name></author>' : '') +
      (series ? '<sequence name="' + series + '" number="' + no + '"/>' : '') + '</title-info></description><body><section><p>Once upon a time.</p></section></body></FictionBook>';
  }
  function mkdir(t, p) { return t.step('make ' + p, function (done) { KOS.post('/api/fs/mkdir', { path: p }, function () { done(); }); }); }
  function heads() { var out = [], els = ST.layer().querySelectorAll('.section-title'); for (var i = 0; i < els.length; i++) out.push(ST.norm(els[i].textContent)); return out; }
  // the folders on "Where I look": name (books) or name (off)
  function lookRows() {
    var out = [], r = ST.layer().querySelectorAll('.list .row');
    for (var i = 0; i < r.length; i++) { var a = r[i].querySelector('.r-title'), b = r[i].querySelector('.r-sub'); out.push(ST.norm(a.textContent) + ': ' + (b ? ST.norm(b.textContent) : '')); }
    return out;
  }
  function flip(t, title) {
    return t.step('the switch of ' + title, function (done) {
      var r = ST.layer().querySelectorAll('.list .row');
      for (var i = 0; i < r.length; i++) if (ST.norm(r[i].querySelector('.r-title').textContent) === title) { r[i].querySelector('.switch').click(); return setTimeout(done, 300); }
      done('no row ' + title);
    });
  }
  function shelfOn(t) {
    mkdir(t, 'Selftest Shelf'); mkdir(t, 'Selftest Shelf/Deep'); mkdir(t, 'Selftest Tool');
    MF.write(t, 'Selftest Shelf/Deep/lamp two.fb2', fb2('Selftest Lamp B', 'Ada Finch', 'Selftest Lamps', 2));
    MF.write(t, 'Selftest Shelf/lamp one.fb2', fb2('Selftest Lamp Z', 'Ada Finch', 'Selftest Lamps', 1));
    MF.write(t, 'Selftest Shelf/harbour.fb2', fb2('Selftest Harbour', 'Zoe Abbot'));
    MF.write(t, 'documents/harbour.fb2', fb2('Selftest Harbour', 'Zoe Abbot'));
    MF.write(t, 'Selftest Tool/run.lua', 'print(1)');
    MF.write(t, 'Selftest Tool/core.lua', 'print(2)');
    return MF.write(t, 'Selftest Tool/manual.fb2', fb2('Selftest Manual', ''));
  }
  function shelfOff(t) {
    t.step('the folders as before', function (done) { KOS.settings.set({ books: { folders: { 'Selftest Shelf': null, 'Selftest Shelf/Deep': null, 'Selftest Tool': null }, left: true } }, function () { done(); }); });
    MF.remove(t, 'documents/harbour.fb2'); MF.remove(t, 'Selftest Shelf');
    return MF.remove(t, 'Selftest Tool');
  }

  T('Books in a folder of one’s own, beside documents, are in the list; a program’s manual is not; a book in two places is there once', function (t) {
    freshPrefs(t); shelfOn(t);
    t.launch('library').see('Selftest Lamp Z').see('Selftest Lamp B')
      .until(function () { var n = 0; U.each(bookRows(), function (x) { if (x === 'Selftest Harbour') n++; }); return n === 1 || n + ' times'; }, 'the book that lies in two places is one row')
      .ok(function () { return bookRows().indexOf('Selftest Manual') < 0 || bookRows().join(); }, 'the manual of a program is no book')
      .ok(function () { return MF.rowSub('Selftest Lamp B') === 'Ada Finch · Selftest Lamps 2 · FB2' || MF.rowSub('Selftest Lamp B'); }, 'its author, its series and its kind')
      .type('Search titles, authors', 'selftest lamps').until(function () { return bookRows().length === 2 || bookRows().join(); }, 'found by the series’ name').type('Search titles, authors', '')
      .tap('Selftest Lamp Z').until(function () { return !!KOS.reader.page && /Once upon a time/.test(KOS.reader.page.el.textContent); }, 'it opens', 15000).back()
      .step('⋯ of the doubled one', function (done) {
        var rs = ST.layer().querySelectorAll('.list:not(.boxed) .row');
        for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === 'Selftest Harbour') { rs[i].querySelector('button[aria-label="Options"]').click(); return setTimeout(done, 200); }
        done('no row');
      })
      .see('Beam to another Kindle').tap('About this book')
      .until(function () { var x = ST.norm(ST.layer().textContent); return /Also in/.test(x) && /Selftest Shelf\/harbour\.fb2/.test(x) || x.slice(0, 200); }, 'and says where else it lies')
      .tap('$.scrim').noOverlay();
    shelfOff(t);
  });

  T('Sort by author, by series and by folder: under their names, the ones without at the end', function (t) {
    function sorted(how, words, first, ok, what) {
      t.tap('Sort').tap(how).until(function () { return ST.daily.barIs('Library ' + bookRows().length + ' books · ' + words); }, 'the title says ' + words)
        .until(function () { var h = heads(), r = bookRows(); return ok(h, r) === true || h.join(' | ') + ' // ' + r.join(' | '); }, what)
        .kv('library', 'prefs', function (v) { return v && v.sort === first; });
    }
    freshPrefs(t); shelfOn(t);
    t.launch('library').see('Selftest Lamp Z');
    function at(r, x) { for (var i = 0; i < r.length; i++) if (r[i].toLowerCase() === x.toLowerCase()) return i; return -1; }
    sorted('Author', 'By author', 'author', function (h, r) { return at(h, 'Ada Finch') > -1 && at(h, 'Zoe Abbot') > at(h, 'Ada Finch') && at(h, 'No author') === h.length - 1 && at(r, 'Selftest Lamp Z') === at(r, 'Selftest Lamp B') + 1; }, 'the authors from A to Z, a book without one at the end');
    sorted('Series', 'By series', 'series', function (h, r) { return h.length >= 2 && at(h, 'Selftest Lamps') > -1 && at(h, 'In no series') === h.length - 1 && at(r, 'Selftest Lamp B') === at(r, 'Selftest Lamp Z') + 1; }, 'the first book of the series before the second');
    t.ok(function () { return MF.rowSub('Selftest Lamp Z') === 'Ada Finch · Book 1 · FB2' || MF.rowSub('Selftest Lamp Z'); }, 'and which one it is');
    sorted('Folder', 'By folder', 'folder', function (h) { return at(h, 'documents') > -1 && at(h, 'Selftest Shelf') > at(h, 'documents') && at(h, 'Selftest Shelf/Deep') === at(h, 'Selftest Shelf') + 1; }, 'each folder under its name');
    t.home().launch('library').until(function () { return / · By folder$/.test(MF.title()) || KOS.settings.get('textScale') > 1; }, 'kept after reopening');
    shelfOff(t);
  });

  T('Where I look: a folder left out and taken in again, a program’s folder ticked, a folder added, the line about the others switched off', function (t) {
    function row(want) { return function () { var l = lookRows(); return l.indexOf(want) > -1 || l.join(' | '); }; }
    freshPrefs(t); shelfOn(t);
    MF.write(t, 'documents/Selftest Shop.kfx', 'x');
    t.launch('library').see('Selftest Lamp Z').until(function () { return !!leftOut(); }, 'the line about what is left out')
      .tap('Where I look').see('Where I look')
      .until(row('Selftest Shelf: 3 books'), 'the folder and its books')
      .until(row('Selftest Tool: Left out: a program’s folder'), 'a program’s folder is named, and off');
    flip(t, 'Selftest Shelf').until(row('Selftest Shelf: Left out'), 'off');
    flip(t, 'Selftest Tool').until(row('Selftest Tool: 1 book'), 'on');
    flip(t, 'Say what is left out').back()
      .until(function () { var r = bookRows(); return r.indexOf('Selftest Lamp Z') < 0 && r.indexOf('Selftest Manual') > -1 && r.indexOf('Selftest Harbour') > -1 || r.join(' | '); }, 'the Library shows it: the shelf’s are gone, the manual is there, the doubled one is the one in documents')
      .until(function () { return !leftOut() || leftOut(); }, 'and no line about the others')
      .tap('Where I look').tap('Add a folder').see('Which folder?').tap('Selftest Shelf').tap('Deep').tap('Look in “Deep”');
    MF.toast(t, 'The Library looks there too');
    t.until(row('Selftest Shelf/Deep: 1 book'), 'one further down, in a folder that is left out')
      .back().until(function () { return bookRows().indexOf('Selftest Lamp B') > -1 && bookRows().indexOf('Selftest Lamp Z') < 0 || bookRows().join(' | '); }, 'its book alone is in the list')
      .tap('Where I look')
      ['do']('the next look fails', function () { MF.fail('GET', /^\/api\/books\/folders$/, 'No answer'); });
    flip(t, 'Selftest Shelf').see('Couldn’t look').see('No answer').back().back();
    MF.remove(t, 'documents/Selftest Shop.kfx');
    shelfOff(t);
  });

  T('A thousand books: the list opens at once, and is drawn as one comes to it, by finger and page by page, up to the last', function (t) {
    var many = [], from = 0;
    for (var i = 0; i < 1000; i++) many.push({ name: 'n' + i + '.epub', path: 'documents/n' + i + '.epub', title: 'Selftest Row ' + (1000 + i), author: 'Ada Finch', size: 9, modified: 1700000000 - i, kind: 'epub', opens: true });
    function last() { var r = bookRows(); return r[r.length - 1]; }
    freshPrefs(t);
    U.each(['finger', 'pages'], function (how) {
      MF.scrolling(t, how);
      t['do']('a thousand books', function () { MF.answer('GET', /^\/api\/books\?kept=1$/, many); MF.answer('GET', /^\/api\/books$/, many); from = Date.now(); })
        .launch('library')
        .until(function () { return bookRows()[0] === 'Selftest Row 1000' || bookRows().length + ' rows'; }, 'the first is there')
        .ok(function () { return bookRows().length < 200 || bookRows().length + ' rows'; }, 'not all are drawn: what is seen, and some more')
        .ok(function () { var b = document.querySelector('#view > .page:last-child .body'), row = b.querySelector('.list:not(.boxed) .row').offsetHeight; return b.scrollHeight > 990 * row || b.scrollHeight + ' px for rows of ' + row; }, 'but the page is as long as all of them')
        ['do']('a little down', function () { document.querySelector('#view > .page:last-child .body').scrollTop += 3000; });
      MF.scrolled(t).until(function () {
        var b = document.querySelector('#view > .page:last-child .body'), f = b.getBoundingClientRect().bottom, r = b.querySelectorAll('.list:not(.boxed) .row');
        return r[r.length - 1].getBoundingClientRect().bottom > f || 'the last row ends above the foot';
      }, 'the screen is full of rows there');
      t.step('down to the end', function (done) {
        var b = document.querySelector('#view > .page:last-child .body'), end = Date.now() + 90000;
        (function on() {
          b.scrollTop = b.scrollHeight;
          var e = document.createEvent('HTMLEvents'); e.initEvent('scroll', false, false); b.dispatchEvent(e);
          if (last() === 'Selftest Row 1999') return done();
          if (Date.now() > end) return done('ends at ' + last());
          setTimeout(on, 50);
        })();
      })
        // (only the rows near the screen are there: its memory, 29 Dec 2026. That none is missed on the
        // way is the test of a folder of 1,500 files in 41-files.js: the same part)
        .ok(function () { var r = bookRows(), i; for (i = r.length - 20; i < r.length; i++) if (r[i] !== 'Selftest Row ' + (2000 - r.length + i)) return r[i] + ' is number ' + i + ' of ' + r.length; return r.length < 420 || r.length + ' rows'; }, 'the last ones in their order, and not all thousand on the page')
        .home();
    });
  }, { timeout: 300000 });

  T('A filter for each kind of book; kept after reopening', function (t) {
    var extra = ['documents/Selftest Filter.azw3', 'documents/Selftest Filter.mobi', 'documents/Selftest Filter.pdf', 'documents/Selftest Filter.kfx'];
    freshPrefs(t);
    U.each(extra, function (p) { MF.write(t, p, 'x'); });
    t.launch('library')
      .see('Self-test Book');
    MF.markToasts(t);
    t.tap('Refresh');
    MF.toast(t, /^\d+ books$/);
    t.until(function () { return /^2 more books here are locked, or of a kind KindleOS doesn’t read\. They are in the Kindle’s own Library, outside KindleOS\.$/.test(leftOut()) || leftOut(); }, 'the KFX is left out beside the locked PDF, and the line counts both')
      .ok(function () { var c = ST.layer().querySelectorAll('.lib-chips .chip'), s = ''; for (var i = 0; i < c.length; i++) s += c[i].textContent + ' | '; return !/KFX/.test(s) || s; }, 'no filter for a kind that isn’t listed');
    U.each(TYPES, function (ty) {
      t.tap(new RegExp('^' + ty + ' \\d+$'))
        .until(function () {
          var rows = ST.layer().querySelectorAll('.list:not(.boxed) .row .r-sub');
          if (!rows.length) return false;
          for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].textContent).split(' · ').indexOf(ty) < 0) return false;
          return true;
        }, 'only ' + ty + ' books')
        .ok(function () { var on = ST.layer().querySelector('.lib-chips .chip.on'); return on && on.textContent.indexOf(ty + ' ') === 0; }, 'the ' + ty + ' chip is on')
        .ok(function () { return !leftOut() || leftOut(); }, 'the line about the others is not part of one kind’s list')
        .kv('library', 'prefs', function (v) { return v && v.type === ty; });
    });
    t.home()
      .launch('library')
      .until(function () { var on = ST.layer().querySelector('.lib-chips .chip.on'); return on && /^TXT /.test(on.textContent) && bookRows().length === 1 || (on ? on.textContent : 'no chip') + ', ' + bookRows().join(' | '); }, 'still TXT only after reopening')
      .tap(/^All \d+$/)
      .until(function () { return bookRows().length >= 5 && bookRows().indexOf('Selftest Filter') > -1 && !!leftOut(); }, 'every book again, and the line with them')
      .kv('library', 'prefs', function (v) { return v && v.type === ''; });
    U.each(extra, function (p) { MF.remove(t, p); });
  });

  T('⋯: read it, what the Library knows of it, delete it to the trash', function (t) {
    var P = 'documents/The_Selftest_Tale - Ada Lovelace.mobi';
    function dots(title) {
      return t.step('tap ⋯ of ' + title, function (done) {
        var end = Date.now() + 6000;
        (function poll() {
          var rs = ST.layer().querySelectorAll('.list:not(.boxed) .row');
          for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === title) { rs[i].querySelector('button[aria-label="Options"]').click(); return setTimeout(done, 200); }
          if (Date.now() > end) return done('no row ' + title);
          setTimeout(poll, 120);
        })();
      });
    }
    function fact(k) {
      var td = ST.layer().querySelectorAll('.lib-about td.k');
      for (var i = 0; i < td.length; i++) if (td[i].textContent === k) return ST.norm(td[i].nextSibling.textContent);
      return null;
    }
    freshPrefs(t);
    MF.write(t, P, 'x');
    t.launch('library').see('The Selftest Tale');
    dots('The Selftest Tale');
    t.see('Read').see('Beam to another Kindle').see('Delete')
      .tap('About this book')
      .until(function () { return fact('Author') === 'Ada Lovelace' && fact('Kind') === 'MOBI' && fact('Read') === 'Not begun' && fact('File') === 'The_Selftest_Tale - Ada Lovelace.mobi' && /^\w{3} \d+ \w{3}/.test(fact('Added')) || ST.norm(ST.layer().textContent); }, 'author, kind, how far, when it came, its file')
      .tap('$.scrim').noOverlay();
    dots('Self-test Book');
    t.tap('Read')
      .until(function () { return /^Self-test Book/.test(MF.title()) && !!KOS.reader.page; }, 'an EPUB opens here')
      .back();
    dots('The Selftest Tale');
    t.tap('Delete').see('Delete this book?').see('Its highlights stay')
      .tap('Cancel').noOverlay();
    MF.exists(t, P, true);
    dots('The Selftest Tale');
    MF.markToasts(t);
    t.tap('Delete').tap('Move to trash');
    MF.toast(t, 'Moved to trash');
    t.until(function () { return MF.titles().indexOf('The Selftest Tale') < 0; }, 'gone from the list');
    MF.exists(t, P, false);
  });

  // The owner's wish, 28 Dec 2026: a book of Amazon's library opened Amazon's reader from here,
  // which started all of Amazon's programs: over a minute, and the Kindle slow from then on.
  T('What KindleOS doesn’t read is not listed, not found, not gone on with and not opened: nothing asks for Amazon’s reader', function (t) {
    var OPEN = /^\/api\/books\/open$/, KFX = 'documents/Selftest Shop.kfx';
    function card() { return ST.layer().querySelector('.card.action'); }
    function found(path) { var f = JSON.parse(localStorage.getItem('kos.libFind') || '[]'), n = 0; U.each(f, function (b) { if (b.p === path) n++; }); return n; }
    freshPrefs(t);
    MF.write(t, KFX, 'x');
    // (as a KindleOS of before left it: the locked guide was the book to go on with)
    MF.kvPut(t, 'library', 'lastBook', { title: 'Self-test Guide', path: GUIDE, at: Date.now() });
    MF.mark(t, 'open', 'POST', OPEN);
    t.launch('library')
      .see('Self-test Book')
      .until(function () { return /^2 more books here are locked/.test(leftOut()) || leftOut(); }, 'both are counted under the list')
      .ok(function () { var r = bookRows(); return r.indexOf('Self-test Guide') < 0 && r.indexOf('Selftest Shop') < 0 || r.join(' | '); }, 'neither has a row')
      .until(function () { return !card() || !/Self-test Guide/.test(card().textContent) || ST.norm(card().textContent); }, 'the locked one is no book to go on with any more')
      .kv('library', 'lastBook', function (v) { return !v || v.path !== GUIDE; })
      .ok(function () { return found(GUIDE) + found(KFX) === 0 && found(BOOK) === 1 || localStorage.getItem('kos.libFind'); }, 'Find’s list holds neither, and the EPUB once')
      .type('Search titles, authors', 'shop')
      .see('No matches')
      .ok(function () { return !leftOut() || leftOut(); }, 'the line is not part of a search')
      .type('Search titles, authors', '')
      .until(function () { return !!leftOut() && bookRows().length >= 2; }, 'and back with the whole list');
    // asked for by its path (an old link, a highlight made in Amazon's reader): said, nothing started
    MF.markToasts(t);
    t.launch('library', { open: { path: KFX, title: 'Selftest Shop' } });
    MF.toast(t, 'KindleOS doesn’t read this book');
    t.until(function () { return /^Library/.test(MF.title()) || MF.title(); }, 'the list stays')
      .kv('library', 'lastBook', function (v) { return !v || v.path !== KFX; });
    MF.markToasts(t);
    t.launch('library', { open: { path: KFX, title: 'Selftest Shop' }, only: true });
    MF.toast(t, 'KindleOS doesn’t read this book');
    t.until(function () { return /^Library/.test(MF.title()) || MF.title(); }, 'asked for alone: the list all the same, not an empty page')
      // the locked one, by its path: its lock is told, with the way back
      .launch('library', { open: { path: GUIDE, title: 'Self-test Guide' } })
      .see('This book is locked')
      .ok(function () { return !ST['find']('Open it there') && !/Kindle’s own reader/.test(ST.textIn()) || ST.textIn().slice(0, 300); }, 'no other reader is offered')
      .tap('Go back')
      .until(function () { return /^Library/.test(MF.title()) || MF.title(); }, 'Go back: the Library')
      .kv('library', 'lastBook', function (v) { return !v || v.path !== GUIDE; });
    MF.noMore(t, 'open', 'POST', OPEN, 'nothing asked the kernel for Amazon’s reader');
    t.api('POST', '/api/books/open', { path: GUIDE }, function (d, st) { return st === 404 || st + ' ' + JSON.stringify(d); });
    MF.remove(t, KFX);
    // one's own book is still the one to go on with, also after reopening
    t.launch('library').tap('Self-test Story')
      .until(function () { return /^Self-test Story/.test(MF.title()) || MF.title(); }, 'the Story opens')
      .back()
      .until(function () { return card() && /Continue reading\s*Self-test Story/.test(card().textContent) || (card() ? ST.norm(card().textContent) : 'no card'); }, 'Continue reading shows the Story')
      .home()
      .launch('library')
      .until(function () { return card() && /Self-test Story/.test(card().textContent) && leftOut() === ONE_LEFT || leftOut(); }, 'kept after reopening; one book is left out again');
  });

  T('The text reader follows the finger too: how far, and the place kept', function (t) {
    function sc() { var r = ST.layer().querySelector('.lib-reader').parentNode; while (r.parentNode && !(r.scrollHeight > r.clientHeight + 4)) r = r.parentNode; return r; }
    var y = 0;
    freshPrefs(t);
    MF.kvPut(t, 'library', 'pos', {});
    t.launch('library').tap('Self-test Story')
      .until(function () { return /^Self-test Story [1-9]\d?%$/.test(MF.title()) || MF.title(); }, 'how much is read, no pages')
      .ok(function () { return !ST['find']('Next page'); }, 'no page buttons')
      ['do']('scroll a little', function () { sc().scrollTop = y = 137; });
    MF.scrolled(t)
      .kv('library', 'pos', function (v) { return v && v[STORY] > 0 && v[STORY] < 0.2 || JSON.stringify(v); })
      .back()
      .tap(/^Continue reading/)
      .until(function () { return !!ST.layer().querySelector('.lib-reader') && Math.abs(sc().scrollTop - y) < 6 || 'at ' + (ST.layer().querySelector('.lib-reader') ? sc().scrollTop : MF.title()); }, 'the very same place, not a page near it')
      ['do']('scroll to the end', function () { sc().scrollTop = 1e6; })
      .until(function () { return /100%$/.test(MF.title()) || MF.title(); }, 'all of it read');
    MF.kvPut(t, 'library', 'pos', {});
  });

  // Every line of a text turned page by page can be read: whole, on some page,
  // free of the page buttons; no page begins in the middle of a line, the last
  // one neither, and Previous goes back over the same pages
  T('A text page by page: no line is lost or cut, up to the last page, and back again', function (t) {
    freshPrefs(t);
    MF.scrolling(t, 'pages');
    MF.kvPut(t, 'library', 'pos', {});
    t.launch('library').tap('Self-test Story')
      .until(function () { return /^Self-test Story Page 1 of \d+/.test(MF.title()); }, 'the reader is on page 1 of the Story')
      .step('every page, there and back', function (done) {
        var bar = ST.layer().querySelector('.pager'), sc = bar.parentNode, down = bar.querySelector('[aria-label="Next page"]'), up = bar.querySelector('[aria-label="Previous page"]');
        var lines = [], ok = [], tops = [], back = [], bad = [], n, i, was, s0 = sc.getBoundingClientRect(), range = document.createRange();
        (function walk(el) {
          for (var c = el.firstChild; c; c = c.nextSibling) {
            if (c === bar) continue;
            if (c.nodeType === 1) { walk(c); continue; }
            if (c.nodeType !== 3 || !/\S/.test(c.nodeValue)) continue;
            range.selectNodeContents(c);
            KOS.util.each([].slice.call(range.getClientRects()), function (r) { if (r.width > 4) lines.push([r.top - s0.top + sc.scrollTop, r.bottom - s0.top + sc.scrollTop, r.right, el.textContent.slice(0, 14)]); });
          }
        })(sc);
        for (n = 0; n < 200; n++) {
          var at = sc.scrollTop, b = bar.getBoundingClientRect(), high = sc.clientHeight;
          tops.push(at);
          for (i = 0; i < lines.length; i++) {
            var top = lines[i][0] - at, foot = lines[i][1] - at;
            if (top < -4 && foot > 4) bad.push('page ' + (n + 1) + ' cuts a line of “' + lines[i][3] + '” by ' + Math.round(-top) + ' px');
            if (top >= -4 && foot <= high + 1 && !(foot > b.top - s0.top + 2 && lines[i][2] > b.left)) ok[i] = 1;
          }
          was = at;
          down.click();
          if (sc.scrollTop === was) break;
        }
        for (i = 0; i < lines.length; i++) if (!ok[i]) bad.push('a line of “' + lines[i][3] + '” is whole on no page');
        for (n = 0; n < 200; n++) {
          was = sc.scrollTop;
          back.unshift(was);
          up.click();
          if (sc.scrollTop === was) break;
        }
        if (back.join() !== tops.join()) bad.push('forward ' + tops.slice(-6).join() + ', back ' + back.slice(-6).join());
        done(lines.length < 120 ? 'only ' + lines.length + ' lines found' : tops.length < 5 ? 'only ' + tops.length + ' pages' : bad.length ? bad.length + ' faults: ' + bad.slice(0, 4).join('; ') : null);
      });
    MF.kvPut(t, 'library', 'pos', {});
  }, { timeout: 60000 });

  T('The text reader: pages, text size, the saved place', function (t) {
    var two = 0, three = 0; // how far pages 2 and 3 are
    freshPrefs(t);
    MF.scrolling(t, 'pages');
    MF.kvPut(t, 'library', 'pos', {});
    t.launch('library')
      .tap('Self-test Story')
      .until(function () { return /^Self-test Story Page 1 of \d+( · \d+%)?$/.test(MF.title()) || MF.title(); }, 'the reader is on page 1 of the Story')
      .ok(function () { var r = ST.layer().querySelector('.lib-reader'); return r && /Paragraph 1\./.test(r.textContent) && /Paragraph 120\./.test(r.textContent) && r.style.fontSize === '1.15rem'; }, 'the whole text, at 115%')
      .tap('Next page');
    MF.scrolled(t)
      .until(function () { return /Page 2 of/.test(MF.title()); }, 'page 2')
      .tap('Next page');
    MF.scrolled(t)
      .until(function () { return /Page 3 of/.test(MF.title()); }, 'page 3')
      .kv('library', 'pos', function (v) { var at = v && v[STORY]; if (at > three) { three = at; return 'page 3 or still page 2?'; } return three > 0.03; })
      .tap('Previous page');
    MF.scrolled(t)
      .until(function () { return /Page 2 of/.test(MF.title()); }, 'back to page 2')
      .kv('library', 'pos', function (v) { two = v && v[STORY]; return two > 0 && two < three || two + ', and page 3 is at ' + three; }) // (page 3's may still stand there)
      .tap('Text size')
      .see('Text size').see('115%')
      .tap('More')
      .see('125%')
      .kv('library', 'prefs', function (v) { return v && v.fontSize === 1.25; })
      .ok(function () { return document.querySelector('.lib-reader').style.fontSize === '1.25rem'; }, 'the text is bigger')
      .tap('Less')
      .see('115%')
      .kv('library', 'prefs', function (v) { return v && v.fontSize === 1.15; })
      .tap('$.scrim').noOverlay();
    t.tap('Back')
      .until(function () { return /^Library/.test(MF.title()); }, 'back in the Library')
      .kv('library', 'lastBook', function (v) { return v && v.path === STORY; })
      .until(function () { return /^TXT · [1-9]\d?%$/.test(MF.rowSub('Self-test Story')) || MF.rowSub('Self-test Story'); }, 'its row says how far')
      // the saved place: Continue reading opens the text where it was
      .tap(/^Continue reading/)
      .until(function () { return /^Self-test Story Page 2 of/.test(MF.title()) || MF.title(); }, 'the reader opens on page 2 again')
      // Back right after a page turn: the place is that page, now and a second later
      ['do']('a page on, and Back at once', function () { var b = ST.layer().querySelectorAll('[aria-label="Next page"]'); b[b.length - 1].click(); KOS.shell.back(); })
      .wait(1000)
      .kv('library', 'pos', function (v) { return v && v[STORY] > two * 1.5 && v[STORY] < 0.3 || JSON.stringify(v) + ' after ' + two; })
      .tap(/^Continue reading/)
      .until(function () { return /^Self-test Story Page 3 of/.test(MF.title()) || MF.title(); }, 'and on page 3')
      .back();
  });

  T('A book or a text that isn’t there any more is not the one to go on with', function (t) {
    freshPrefs(t);
    MF.kvDel(t, 'library', 'lastBook');
    t.launch('library', { open: { path: 'documents/Self-test Gone.epub', title: 'Self-test Gone' } })
      .see('This book didn’t open', 10000).see('The book isn’t there any more')
      .kv('library', 'lastBook', function (v) { return !v || JSON.stringify(v); })
      .launch('library', { open: { path: 'documents/Self-test Gone.txt', title: 'Self-test Gone' } })
      .see('This text didn’t open', 10000)
      .kv('library', 'lastBook', function (v) { return !v || JSON.stringify(v); });
    // one that was the last, and has gone since
    t.step('the last book was one that is gone', function (done) { KOS.kv('library').put('lastBook', { title: 'Self-test Gone', path: 'documents/Self-test Gone.epub', at: Date.now() }, function () { done(); }); })
      .launch('library', { open: { path: 'documents/Self-test Gone.epub', title: 'Self-test Gone' } })
      .see('This book didn’t open', 10000)
      .kv('library', 'lastBook', function (v) { return !v || JSON.stringify(v); });
  });

  // The Library looks by itself when it opens; on the Kindle that takes seconds. A tap on Refresh in that
  // time did nothing at all, not a word (30 Dec 2026).
  T('Refresh while it still looks by itself: the look under way answers, once', function (t) {
    freshPrefs(t);
    t['do']('a slow look', function () { MF.slow('GET', /^\/api\/books$/, 2500); });
    MF.markToasts(t);
    MF.mark(t, 'looks', 'GET', /^\/api\/books$/);
    t.launch('library')
      .see('Self-test Book');
    MF.more(t, 'looks', 'GET', /^\/api\/books$/, 'it looks by itself');
    MF.mark(t, 'looks', 'GET', /^\/api\/books$/);
    t.tap('Refresh');
    MF.toast(t, /^\d+ books$/, 9000);
    MF.noMore(t, 'looks', 'GET', /^\/api\/books$/, 'and nothing was asked twice');
    // opened again and left alone it says nothing
    t.home();
    MF.markToasts(t);
    t.launch('library').see('Self-test Book').wait(1500);
    MF.noToast(t, ' books');
    t.home();
  });

  // Deleted in Files, taken away on the computer: until 30 Dec 2026 such a book stayed what to go on
  // with, in the Library and on Home, and counted as in progress for good.
  T('A book that was deleted is no book to go on with; put back, it is one again', function (t) {
    var ONE = 'documents/Self-test Going.txt', had = 0;
    function count() { var m = /(\d+) in progress/.exec(MF.rowSub('Reading', '.list.boxed') || ''); return m ? +m[1] : -1; }
    function card() { var c = ST.layer().querySelector('.card.action'); return c ? ST.norm(c.textContent) : ''; }
    freshPrefs(t);
    MF.kvDel(t, 'library', 'lastBook');
    MF.write(t, ONE, 'A few words of a book that goes.');
    t.step('it was being read', function (done) {
      var v = {}; v[ONE] = { pct: 42, at: Date.now(), title: 'Self-test Going' };
      KOS.kv('library').put('places', v, function () { KOS.kv('library').put('lastBook', { title: 'Self-test Going', path: ONE, at: Date.now() }, function () { done(); }); });
    })
      .launch('library')
      .api('GET', '/api/reading', null, function (d) { had = d.books.length; return JSON.stringify(d.books).indexOf(ONE) > 0 || 'not among the ' + had; })
      .until(function () { return /Self-test Going/.test(card()) || card(); }, 'Continue reading offers it')
      .until(function () { return count() === had || count() + ' in progress, not ' + had; }, 'and it counts as in progress')
      .home()
      .api('POST', '/api/fs/delete', { path: ONE }, function (d) { return d && d.ok === true; })
      .launch('library')
      .until(function () { return count() === had - 1 || count() + ' in progress, there were ' + had; }, 'deleted, it isn’t in progress')
      .until(function () { return !/Self-test Going/.test(card()) || card(); }, 'nor what to go on with')
      .kv('library', 'lastBook', function (v) { return !v || JSON.stringify(v); })
      .kv('library', 'places', function (v) { return v && v[ONE] && v[ONE].pct === 42 || JSON.stringify(v); })
      .tap('Reading')
      .until(function () { return /^Reading/.test(MF.title()) && MF.titles().length > 0; }, 'the Reading page')
      .ok(function () { return MF.titles().join('|').indexOf('Self-test Going') < 0 || MF.titles().join(' | '); }, 'hasn’t got it either')
      .home();
    MF.write(t, ONE, 'A few words of a book that goes.');
    t.launch('library')
      .until(function () { return /Self-test Going/.test(card()) || card(); }, 'put back, it is the one to go on with')
      .until(function () { return count() === had || count() + ' in progress'; }, 'and in progress again')
      .home();
    MF.kvDel(t, 'library', 'places');
  });

  T('The Reading hub: streaks, the last 4 weeks, books in progress and finished', function (t) {
    var rep = null, OPEN = /^\/api\/books\/open$/;
    freshPrefs(t);
    MF.kvDel(t, 'library', 'lastBook');
    t.api('GET', '/api/reading', null, function (d) { rep = d; return d && d.sim && d.books.length === 3 && d.finished.length === 1 ? true : JSON.stringify(d).slice(0, 200); })
      .launch('library')
      .until(function () { var c = ST.layer().querySelector('.card.action'); return c && c.textContent.indexOf(rep.books[0].title) >= 0 && !!c.querySelector('.meter'); }, 'Continue reading shows the book in progress, with its progress')
      .until(function () { return (MF.rowSub('Reading', '.list.boxed') || '').indexOf(rep.books.length + ' in progress') > 0; }, 'the Reading row counts the books in progress')
      .tap('Reading')
      .until(function () { return MF.title().indexOf('Reading') === 0 && MF.title().indexOf('streak') > 0; }, 'the Reading page, with the streak')
      .see('Best streak').see('Finished').see('Last 4 weeks').see('In progress').see('Simulator: sample books and history.')
      .ok(function () { var b = ST.layer().querySelectorAll('.card.stat b'); return b.length === 3 && b[0].textContent === String(rep.streak) && b[1].textContent === String(rep.best) && b[2].textContent === String(rep.finished.length); }, 'streak, best and finished as the kernel counts them')
      .ok(function () {
        var days = ST.layer().querySelectorAll('.lib-weeks i'), on = 0, today = 0;
        for (var i = 0; i < days.length; i++) { if (/\bon\b/.test(days[i].className)) on++; if (/today/.test(days[i].className)) today++; }
        var want = 0;
        U.each(rep.days, function (d) { if (d.gain > 0.05) want++; });
        return days.length === 28 && today === 1 && on === want;
      }, '28 days, today ringed, the reading days filled')
      .ok(function () {
        // (on the Kindle the days once slid to the left: its WebKit couldn't read the first day's date)
        var t = ST.layer().querySelector('.lib-weeks .today'), td = t;
        while (td && td.tagName !== 'TD') td = td.parentNode;
        var want = (KOS.time.now().getDay() + 6) % 7;
        return (td && td.cellIndex === want) || 'today is in column ' + (td && td.cellIndex) + ', not ' + want;
      }, 'today sits under its own weekday')
      .ok(function () { return ST.storeKit.inMiddle('.lib-weeks i')(document); }, 'and every day stands in the middle of its circle')
      .ok(function () {
        var want = [];
        U.each(rep.books.concat(rep.finished), function (b) { want.push(b.title); });
        return MF.titles().join('|') === want.join('|');
      }, 'the books in progress, then the finished one')
      .ok(function () { return ST.layer().querySelectorAll('.lib-meter').length === 3; }, 'a progress bar for each book in progress');
    MF.mark(t, 'reading', 'GET', /^\/api\/reading$/);
    t.tap('Refresh');
    MF.more(t, 'reading', 'GET', /^\/api\/reading$/, 'Refresh reads the progress again');
    U.each(HUB, function (title) {
      t.tap(title)
        .until(function () {
          // (sample books: their files aren't there)
          if (/didn’t open/.test(ST.norm(ST.layer().textContent))) return true;
          var c = MF.last('POST', OPEN); return c && /\.azw3$/.test(c.body.path) && c.body.path.indexOf(title) > 0;
        }, title + ' opens')
        .until(function () { return /didn’t open/.test(ST.norm(ST.layer().textContent)) || KOS.ui.hasOverlay(); }, 'and as its file isn’t there, that is said')
        .tapIf('OK').noOverlay()
        .step('back to Reading', function (done) { if (!/^Reading/.test(MF.title())) KOS.shell.back(); setTimeout(done, 300); });
    });
    t.tap('Back')
      .until(function () { return /^Library/.test(MF.title()); }, 'back in the Library')
      // KOReader's own progress files (the hub reads them on the Kindle)
      .kernel('koreader', {}, function (r) { return r.state === 'pass' ? true : r.state + ': ' + r.detail; });
  });

  T('Errors: the kernel not answering, no books, a book the reader can’t open, a missing text', function (t) {
    freshPrefs(t);
    t['do']('the next book list fails', function () { MF.fail('GET', /^\/api\/books(\?kept=1)?$/); })
      .launch('library')
      .see('Couldn’t load your books')
      .until(function () { return /Offline$/.test(MF.title()); }, 'the title says Offline');
    MF.markToasts(t);
    t.tap('Try again')
      .see('Self-test Book');
    MF.toast(t, /^\d+ books$/);
    t['do']('the next book list is empty', function () { MF.answer('GET', /^\/api\/books$/, []); })
      .tap('Refresh')
      .see('No books yet').see('Copy EPUB, PDF, MOBI, AZW3, Word, FB2, RTF, CBZ or TXT files onto the Kindle over USB, into “documents” or a folder of your own.').see('Where I look')
      .ok(function () { return !/Kindle store/.test(ST.textIn()) || ST.textIn().slice(0, 300); }, 'nothing sends the owner to Amazon’s store')
      .until(function () { return leftOut() === ONE_LEFT || leftOut(); }, 'with no book of its own, the line still says that one lies there')
      .ok(function () { return !ST.layer().querySelector('.lib-chips .chip'); }, 'no type filters without books')
      .tap('Refresh')
      .see('Self-test Book')
      // a text that isn't there
      .launch('library', { open: { path: 'documents/Self-test Missing.txt', title: 'Self-test Missing' } })
      .see('This text didn’t open');
    // an empty text, and one too long to show whole
    MF.write(t, 'documents/Selftest Empty.txt', '');
    t.step('write a 3.1 MB text', function (done) {
      var para = new Array(80).join('a long line ') + '\n\n', s = [];
      for (var i = 0; i < 3300; i++) s.push(para);
      KOS.api('POST', '/api/fs/write?path=' + MF.enc('documents/Selftest Long.txt'), s.join(''), function (e) { done(e ? e.message : null); }, { raw: true, timeout: 60000 });
    });
    t.launch('library', { open: { path: 'documents/Selftest Empty.txt', title: 'Selftest Empty' } })
      .see('This file is empty')
      .ok(function () { return MF.title() === 'Selftest Empty' || MF.title(); }, 'and no “100%” over it')
      .kv('library', 'lastBook', function (v) { return !v || v.title !== 'Selftest Empty'; })
      .launch('library', { open: { path: 'documents/Selftest Long.txt', title: 'Selftest Long' } })
      .until(function () { return KOS.reader.page && KOS.reader.page.el.parentNode && KOS.reader.page.reader.at().parts > 20 || 'not yet'; }, 'a text as long as a book opens as one, in parts', 20000)
      ['do']('its end', function () { var r = KOS.reader.page.reader; r.go(r.at().parts - 1, function (f) { return f.pages.length - 1; }); })
      .until(function () { return KOS.reader.page.reader.at().pct >= 99.5 && /a long line/.test(KOS.reader.page.el.textContent) || KOS.reader.page.reader.at().pct; }, 'and nothing of it is left out', 20000)
      .back();
    MF.remove(t, 'documents/Selftest Empty.txt');
    MF.remove(t, 'documents/Selftest Long.txt');
  });

  T('Opened for Receive or Find: a book goes to the reader, a text to the text reader', function (t) {
    freshPrefs(t);
    MF.kvPut(t, 'library', 'pos', {});
    t.launch('library', { open: { path: BOOK, title: 'Self-test Book' } })
      .until(function () { return /^Self-test Book/.test(MF.title()) && KOS.reader.page && KOS.reader.page.reader.at().pages > 0; }, 'an EPUB opens in our own reader')
      .kv('library', 'lastBook', function (v) { return v && v.path === BOOK; })
      .launch('library', { open: { path: STORY, title: 'Self-test Story' } })
      .until(function () { return /^Self-test Story \d+%/.test(MF.title()); }, 'the text reader opens the Story')
      .kv('library', 'lastBook', function (v) { return v && v.path === STORY; })
      .back()
      .until(function () { return /^Library/.test(MF.title()); }, 'Back returns to the Library');
  });

  T('Receive opens from the Library and returns to it', function (t) {
    t.launch('library')
      .see('Self-test Book')
      .tap('Receive from your phone')
      .until(function () { return KOS.shell.current === 'receive'; }, 'Receive is open')
      .see('On your phone')
      .api('POST', '/api/fs/write?path=' + MF.enc('documents/Selftest Arrived.txt'), 'Sent while Receive was open.', null, { raw: true })
      .api('GET', '/api/drop', null, function (d) { return d && d.on === true ? true : 'receiving is ' + JSON.stringify(d).slice(0, 80); })
      .tap('Back')
      .until(function () { return KOS.shell.current === 'library' && /^Library/.test(MF.title()); }, 'back in the Library')
      .see('Selftest Arrived')
      .api('GET', '/api/drop', null, function (d) { return d && d.on === false ? true : 'receiving still runs'; });
    MF.remove(t, 'documents/Selftest Arrived.txt');
  });
})();

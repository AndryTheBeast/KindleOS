/* Files: browsing the Kindle storage, the text and picture viewers, new
 * folders and text files, rename, delete (to .trash), Info, the More menu,
 * and what a person sees when something goes wrong. Uses ST.mf (40-library.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var MF = ST.mf, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Files', name, fn, o); };
  var D = 'documents', SHOTS = 'kindleos/user/Screenshots', MINE = 'kindleos/user', FOLDER = 'documents/Self-test folder';

  // one row per file or folder is one control
  ST.alike('files', /^(?!(Back|New|More|Options|New folder|New text file|Show hidden files|Hide hidden files|Refresh|Screenshots|Go to \/mnt\/us|Open folder|View picture|View text|Read|Read in the Library|Your files|Move to Your files|Show in the Calendar|Beam to another Kindle|Rename|Delete|Info|Cancel|Create|Move to trash|Empty trash|OK|New…|Try again|Previous|Next|Previous page|Next page|field .*|hold .*|\(no label.*)$)/, 'a file or folder');

  function hidden(t, on) { return MF.kvPut(t, 'files', 'prefs', { hidden: on }); }
  function rows() { return MF.titles(); }
  function subOf(name) { return MF.rowSub(name) || ''; }
  // a row's ⋯ button
  function optionsOf(name) {
    var rs = ST.layer().querySelectorAll('.list .row');
    for (var i = 0; i < rs.length; i++) {
      var tt = rs[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === name) return rs[i].querySelector('button[aria-label="Options"]');
    }
    return null;
  }
  function tapOptions(t, name) {
    return t.step('tap ⋯ of ' + name, function (done) {
      var end = Date.now() + 6000;
      (function poll() {
        var b = optionsOf(name);
        if (b) { b.click(); return setTimeout(function () { done(); }, 200); }
        if (Date.now() > end) return done('no ⋯ on the row ' + name);
        setTimeout(poll, 120);
      })();
    });
  }
  function sheetText() { var s = document.querySelector('#overlay .sheet'); return s ? ST.norm(s.textContent) : ''; }
  function infoValue(k) {
    var tds = ST.layer().querySelectorAll('.fm-info td.fm-k');
    for (var i = 0; i < tds.length; i++) if (tds[i].textContent === k) return ST.norm(tds[i].nextSibling.textContent);
    return null;
  }
  // the trash holds a deleted file (in a folder named by the time)
  function inTrash(t, name) {
    return t.step(name + ' is in the trash', function (done) {
      KOS.get('/api/fs/list?path=.trash&hidden=1', function (err, dirs) {
        if (err || !dirs || !dirs.length) return done('no .trash folder');
        var left = dirs.length, found = false;
        U.each(dirs, function (d) {
          KOS.get('/api/fs/list?path=' + MF.enc(d.path) + '&hidden=1', function (e2, list) {
            U.each(list || [], function (x) { if (x.name === name) found = true; });
            if (--left === 0) done(found ? null : name + ' is not in .trash');
          });
        });
      });
    });
  }
  // a deleted seed file goes back where it was
  function fromTrash(t, name, to) {
    return t.step('put ' + name + ' back', function (done) {
      KOS.get('/api/fs/list?path=.trash&hidden=1', function (err, dirs) {
        var left = (dirs || []).length, from = null;
        if (!left) return done('no .trash folder');
        U.each(dirs, function (d) {
          KOS.get('/api/fs/list?path=' + MF.enc(d.path) + '&hidden=1', function (e2, list) {
            U.each(list || [], function (x) { if (x.name === name) from = x.path; });
            if (--left) return;
            if (!from) return done(name + ' is not in .trash');
            KOS.post('/api/fs/rename', { from: from, to: to }, function (e3) { done(e3 ? e3.message : null); });
          });
        });
      });
    });
  }

  T('Browse: folders first, sizes, into a folder and back up', function (t) {
    hidden(t, false);
    t.launch('files')
      .until(function () { return /^Files \d+ folders?/.test(MF.title()); }, 'the storage, counted in the title')
      .see('documents')
      .ok(function () { return subOf('documents').indexOf('Folder') === 0; }, 'documents is a folder')
      .tap('documents')
      .until(function () { return /^documents \d+ folders?, \d+ files? \(\d+(\.\d)? (B|KB|MB)\)$/.test(MF.title()); }, 'documents: its folders and files, and their size')
      .see('/mnt/us/documents')
      .ok(function () {
        var r = rows(), seenFile = false;
        for (var i = 0; i < r.length; i++) {
          var dir = subOf(r[i]).indexOf('Folder') === 0;
          if (dir && seenFile) return false;
          if (!dir) seenFile = true;
        }
        return r.indexOf('Self-test folder') >= 0 && r.indexOf('Self-test Book.epub') >= 0;
      }, 'folders first, then files')
      .ok(function () { return /^Book \(EPUB\) · \d+(\.\d)? (B|KB) · /.test(subOf('Self-test Book.epub')); }, 'a book: its kind and size')
      .ok(function () { return /^Text \(TXT\)/.test(subOf('Self-test Story.txt')) && /^Book \(PDF\)/.test(subOf('Self-test Guide.pdf')); }, 'a text and a PDF: their kinds')
      // the sandbox's files are as old as the run: "Yesterday" once a run has
      // gone past midnight (the Kindle's overnight run, 2026-12-22)
      .ok(function () { return /(Today|Yesterday) \d/.test(subOf('Self-test Book.epub')); }, 'changed today (or yesterday, in a run over midnight)')
      .tap('Self-test folder')
      .until(function () { return /^Self-test folder 2 files/.test(MF.title()); }, 'the folder opens')
      .see('/mnt/us/documents/Self-test folder')
      .ok(function () { return rows().join('|') === 'data.json|notes.md'; }, 'its files, A–Z')
      .ok(function () { return /^Text \(JSON\)/.test(subOf('data.json')) && /^Text \(MD\)/.test(subOf('notes.md')); }, 'their kinds')
      .tap('Back')
      .until(function () { return /^documents /.test(MF.title()); }, 'Back goes up to documents')
      .tap('Back')
      .until(function () { return /^Files /.test(MF.title()); }, 'and up to the storage')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'and Home');
  });

  T('Text files: Markdown, JSON (laid out), a plain text and an empty one', function (t) {
    hidden(t, false);
    MF.write(t, FOLDER + '/empty.txt', '');
    t.launch('files', { path: FOLDER });
    tapOptions(t, 'notes.md');
    t.ok(function () { return /^notes\.mdText \(MD\) · \d+ B · (Today|Yesterday)/.test(sheetText()); }, 'the sheet names the file, its kind, size and date')
      .ok(function () { return /View text/.test(sheetText()) && /Rename/.test(sheetText()) && /Delete/.test(sheetText()) && /Info/.test(sheetText()) && !/reader|Library/.test(sheetText()); }, 'View text, Rename, Delete and Info')
      .tap('View text')
      .until(function () { return /^notes\.md Read only · \d+ B$/.test(MF.title()); }, 'the viewer, read only')
      .until(function () { var p = ST.layer().querySelector('.fm-text'); return p && p.textContent === '# Notes\n\nA text file for the viewer.\n'; }, 'the text as it is')
      .back()
      .tap('data.json')
      .until(function () { var p = ST.layer().querySelector('.fm-text'); return p && p.textContent === '{\n  "self": "test",\n  "n": [\n    1,\n    2,\n    3\n  ]\n}'; }, 'JSON laid out')
      .back()
      .tap('empty.txt')
      .until(function () { return ST.kit.text('.empty h3') === 'This file is empty'; }, 'an empty file says so')
      .back()
      .launch('files', { path: D })
      .tap('Self-test Story.txt')
      .until(function () { var p = ST.layer().querySelector('.fm-text'); return p && /^Self-test Story\n\nParagraph 1\./.test(p.textContent) && /Paragraph 120\./.test(p.textContent); }, 'the whole Story')
      .notSee('Showing the first')
      .back();
    tapOptions(t, 'Self-test Story.txt');
    t.see('View text').tap('Read in the Library')
      .until(function () { return /^Self-test Story (Page \d|\d+%)/.test(MF.title()) && !!ST.layer().querySelector('.lib-reader'); }, 'set like a book, in the Library')
      .back();
    MF.remove(t, FOLDER + '/empty.txt');
    // a big log: the first 400 000 characters
    t.step('write a 410 KB log', function (done) {
      KOS.api('POST', '/api/fs/write?path=' + MF.enc(FOLDER + '/big.log'), new Array(41001).join('0123456789'), function (e) { done(e ? e.message : null); }, { raw: true });
    });
    t.launch('files', { path: FOLDER })
      .tap('big.log')
      .see('Showing the first 391 KB only.')
      .ok(function () { return ST.layer().querySelector('.fm-text').textContent.length === 400000; }, '400 000 characters shown');
    MF.remove(t, FOLDER + '/big.log');
  });

  T('Books open with a tap; Info tells about files and folders', function (t) {
    var OPEN = /^\/api\/books\/open$/;
    hidden(t, false);
    // a locked book, and one of Amazon's own kind: a file like any other, which KindleOS
    // doesn't open, and says so. Nothing starts Amazon's reader (28 Dec 2026).
    MF.write(t, D + '/Selftest Shop.kfx', 'x');
    t.launch('files', { path: D })
      .see('Self-test Guide.pdf').see('Selftest Shop.kfx');
    MF.mark(t, 'open', 'POST', OPEN);
    t.tap('Self-test Guide.pdf')
      .see('This book is locked').see('It has a lock (DRM) or a password, and KindleOS can’t open it.')
      .tap('OK').noOverlay()
      .tap('Selftest Shop.kfx')
      .see('Not a book for KindleOS').see('KindleOS doesn’t read this kind of book.')
      .tap('OK').noOverlay();
    tapOptions(t, 'Self-test Guide.pdf');
    t.see('Book (PDF), locked').see('Beam to another Kindle').see('Info')
      .ok(function () { return !ST['find']('Read') && !ST['find']('Read in the Kindle’s reader') || 'a way to read it'; }, 'no “Read” for a book KindleOS can’t open')
      .tap('$.scrim').noOverlay();
    tapOptions(t, 'Selftest Shop.kfx');
    t.see('Book (KFX)')
      .ok(function () { return !ST['find']('Read') && !ST['find']('Read in the Kindle’s reader') || 'a way to read it'; }, 'nor for Amazon’s kind')
      .tap('$.scrim').noOverlay();
    MF.noMore(t, 'open', 'POST', OPEN, 'nothing asked the kernel for Amazon’s reader');
    MF.remove(t, D + '/Selftest Shop.kfx');
    t.tap('Self-test Book.epub')
      .until(function () { return /^Self-test Book/.test(MF.title()) && KOS.reader.page && KOS.reader.page.reader.at().pages > 0; }, 'an EPUB opens in our own reader')
      .back();
    // what nothing here opens shows what can be done with it
    MF.write(t, FOLDER + '/odd.xyz', 'x');
    t.launch('files', { path: FOLDER })
      .tap('odd.xyz')
      .ok(function () { return /^odd\.xyzXYZ file/.test(sheetText()) && /Rename/.test(sheetText()) && !/View|Read/.test(sheetText()) || sheetText(); }, 'Rename, Delete and Info')
      .tap('$.scrim').noOverlay();
    MF.remove(t, FOLDER + '/odd.xyz');
    // the folders the Kindle looks for by name can be opened, and no more
    t.launch('files');
    tapOptions(t, 'documents');
    t.ok(function () { return /Open folder/.test(sheetText()) && /Info/.test(sheetText()) && !/Rename|Delete/.test(sheetText()) || sheetText(); }, 'documents: no Rename, no Delete')
      .tap('Info').see('it can’t be renamed or deleted')
      .tap('$.scrim').noOverlay()
      .api('POST', '/api/fs/rename', { from: 'documents', to: 'books' }, function (d, status, err) { return status === 403 && /renamed or deleted/.test(err.message) || 'it was let through'; })
      .api('POST', '/api/fs/delete', { path: 'documents' }, function (d, status, err) { return status === 403 && /renamed or deleted/.test(err.message) || 'it was let through'; });
    t.launch('files', { path: D });
    tapOptions(t, 'Self-test Book.epub');
    t.see('Read')
      .tap('Info')
      .see('Name')
      .ok(function () { return infoValue('Name') === 'Self-test Book.epub' && infoValue('Kind') === 'Book (EPUB)' && infoValue('Location') === '/mnt/us/documents/'; }, 'name, kind and place')
      .ok(function () { return /^\d+(\.\d)? (B|KB)( \(\d+ bytes\))?$/.test(infoValue('Size')) && /\d{4}, \d/.test(infoValue('Modified')); }, 'size and date')
      .tap('$.scrim').noOverlay();
    tapOptions(t, 'Self-test folder');
    t.ok(function () { return /^Self-test folderFolder · Today/.test(sheetText()) && /Open folder/.test(sheetText()) && !/View text/.test(sheetText()); }, 'a folder’s sheet')
      .tap('Info')
      .ok(function () { return infoValue('Kind') === 'Folder' && infoValue('Size') === null && infoValue('Location') === '/mnt/us/documents/'; }, 'a folder has no size')
      .tap('$.scrim');
    tapOptions(t, 'Self-test folder');
    t.tap('Open folder')
      .until(function () { return /^Self-test folder /.test(MF.title()); }, 'Open folder opens it');
  });

  T('Pictures: Previous and Next, Info, delete to the trash', function (t) {
    var PICS = 'documents/Self-test pictures';
    hidden(t, false);
    MF.writeBlob(t, PICS + '/a.png', function () { return MF.png(60, 40, '#ccc'); });
    MF.writeBlob(t, PICS + '/b.png', function () { return MF.png(30, 20, '#888'); });
    MF.writeBlob(t, PICS + '/c.png', function () { return MF.png(10, 10, '#444'); });
    MF.write(t, PICS + '/notes.txt', 'not a picture');
    function img() { return ST.layer().querySelector('img.pic-img'); }
    function pos() { var p = ST.layer().querySelector('.pic-pos'); return p ? p.textContent : ''; }
    t.launch('files', { path: SHOTS })
      .tap('Self-test picture 1.png')
      .until(function () { return /^Self-test picture 1\.png \d+ B$/.test(MF.title()) && img() && img().naturalWidth === 60; }, 'the first screenshot, shown')
      .launch('files', { path: PICS })
      .ok(function () { return subOf('a.png').indexOf('Image') === 0; }, 'pictures are Images')
      .tap('b.png')
      .until(function () { return pos() === '2 of 3' && img() && img().naturalWidth === 30; }, 'b.png is 2 of 3 (the text file isn’t a picture)')
      .tap('Previous')
      .until(function () { return pos() === '1 of 3' && /^a\.png/.test(MF.title()) && img().naturalWidth === 60; }, 'Previous: a.png')
      .ok(function () { return !stFind('Previous'); }, 'no Previous on the first')
      .tap('Next')
      .tap('Next')
      .until(function () { return pos() === '3 of 3' && /^c\.png/.test(MF.title()) && img().naturalWidth === 10; }, 'Next, Next: c.png')
      .ok(function () { return !stFind('Next'); }, 'no Next on the last')
      .tap('Info')
      .until(function () { return infoValue('Pixels') === '10 × 10' && infoValue('Name') === 'c.png' && infoValue('Location') === '/mnt/us/documents/Self-test pictures/'; }, 'Info: name, pixels, place')
      .tap('$.scrim')
      .tap('Delete')
      .see('Delete picture?').see('“c.png” will be moved to the .trash folder')
      .tap('Cancel').noOverlay()
      .ok(function () { return pos() === '3 of 3'; }, 'Cancel keeps it');
    MF.markToasts(t);
    t.tap('Delete')
      .tap('Move to trash');
    MF.toast(t, 'Moved to trash');
    t.until(function () { return pos() === '2 of 2' && /^b\.png/.test(MF.title()); }, 'the one before shows');
    MF.exists(t, PICS + '/c.png', false);
    inTrash(t, 'c.png');
    t.tap('Delete').tap('Move to trash')
      .until(function () { return /^a\.png/.test(MF.title()) && !!ST.layer().querySelector('.foot.hidden'); }, 'one left, without Previous and Next')
      .tap('Delete').tap('Move to trash')
      .until(function () { return /^Self-test pictures 1 file/.test(MF.title()); }, 'the last one gone: back in the folder, the list updated')
      .ok(function () { return rows().join('|') === 'notes.txt'; }, 'only the text is left');
    // a file that only looks like a picture
    MF.write(t, PICS + '/broken.png', 'this is not a PNG');
    t.launch('files', { path: PICS })
      .tap('broken.png')
      .see('Can’t show this picture').see('The Kindle’s browser can’t open this file.');
    MF.remove(t, PICS);
  });

  T('New folder and text file, rename, delete; names are checked', function (t) {
    var NEW = D + '/Self-test new';
    hidden(t, false);
    MF.remove(t, NEW);
    MF.remove(t, D + '/Self-test renamed');
    t.launch('files', { path: D })
      .tap('New')
      .see('New folder').see('New text file')
      .tap('New folder')
      .see('Create')
      .type('Folder name', 'Self-test new')
      .tap('Create')
      .see('Self-test new');
    MF.exists(t, NEW, true);
    MF.markToasts(t);
    t.tap('New').tap('New folder').type('Folder name', 'Self-test new').tap('Create');
    // the dialog stays, what was typed with it, and says what is wrong
    t.see('“Self-test new” already exists')
      .ok(function () { return ST.layer().querySelector('input').value === 'Self-test new'; }, 'what was typed is still there')
      .type('Folder name', 'a/b').tap('Create').see('Names can’t contain / or \\').notSee('already exists')
      .tap('Cancel').noOverlay();
    t.tap('New').tap('New folder').type('Folder name', 'Self-test cancelled').tap('Cancel').noOverlay();
    MF.exists(t, D + '/Self-test cancelled', false);
    t.tap('Self-test new')
      .see('Empty folder').see('Nothing here. Hidden files are not shown.')
      .tap('New…')
      .tap('New text file')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'Untitled.txt'; }, 'Untitled.txt is suggested');
    MF.markToasts(t);
    t.type('$input', 'hello')
      .tap('Create');
    MF.toast(t, 'Created hello.txt');
    t.see('hello.txt')
      .api('GET', '/api/fs/read?path=' + MF.enc(NEW + '/hello.txt'), null, function (d, st) { return st === 200 && !d ? true : 'read ' + st; }, { text: true })
      .tap('New').tap('New text file').type('$input', 'hello.txt').tap('Create');
    t.see('“hello.txt” already exists')
      .type('$input', 'x\\y').tap('Create').see('Names can’t contain / or \\')
      .type('$input', 'other.md').tap('Create').noOverlay()
      .see('other.md')
      ;
    // rename
    tapOptions(t, 'hello.txt');
    t.tap('Rename')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'hello.txt'; }, 'the name to change')
      .type('$input', 'renamed.txt')
      .tap('Rename');
    MF.toast(t, 'Renamed to renamed.txt');
    t.until(function () { return rows().join('|') === 'other.md|renamed.txt'; }, 'the new name in the list');
    MF.exists(t, NEW + '/hello.txt', false);
    MF.exists(t, NEW + '/renamed.txt', true);
    // a name that's taken, or has a slash, or didn't change
    MF.markToasts(t);
    tapOptions(t, 'renamed.txt');
    t.tap('Rename').type('$input', 'other.md').tap('Rename');
    t.see('“other.md” already exists');
    MF.exists(t, NEW + '/renamed.txt', true);
    t.type('$input', 'a/b.txt').tap('Rename').see('Names can’t contain / or \\').tap('Cancel').noOverlay();
    MF.mark(t, 'rename', 'POST', /^\/api\/fs\/rename$/);
    tapOptions(t, 'renamed.txt');
    t.tap('Rename').tap('Rename').noOverlay();
    MF.noMore(t, 'rename', 'POST', /^\/api\/fs\/rename$/, 'the same name: nothing to do');
    // delete a file
    tapOptions(t, 'renamed.txt');
    t.tap('Delete')
      .see('Delete file?').see('“renamed.txt” will be moved to the .trash folder in your Kindle storage.')
      .tap('Cancel');
    MF.exists(t, NEW + '/renamed.txt', true);
    MF.markToasts(t);
    tapOptions(t, 'renamed.txt');
    t.tap('Delete').tap('Move to trash');
    MF.toast(t, 'Moved to trash');
    t.until(function () { return rows().join('|') === 'other.md'; }, 'gone from the list');
    inTrash(t, 'renamed.txt');
    // rename and delete a folder
    t.tap('Back')
      .until(function () { return /^documents /.test(MF.title()); }, 'back in documents (listed again)');
    tapOptions(t, 'Self-test new');
    t.tap('Rename').type('$input', 'Self-test renamed').tap('Rename')
      .see('Self-test renamed');
    MF.exists(t, D + '/Self-test renamed/other.md', true);
    tapOptions(t, 'Self-test renamed');
    t.tap('Delete')
      .see('Delete folder?').see('“Self-test renamed” and everything in it will be moved to the .trash folder')
      .tap('Move to trash')
      .until(function () { return rows().indexOf('Self-test renamed') < 0; }, 'the folder is gone');
    inTrash(t, 'Self-test renamed');
  });

  T('The trash: one file deleted for good, then all of it; what a person sees when it can’t be', function (t) {
    var A = 'Self-test for good.txt', B = 'Self-test and this.txt', C = 'Self-test meanwhile.txt', held = null, there = null, kidsOn = null;
    // the folder of the trash that holds a file, opened
    function openIn(name) {
      return t.step('the trash’s folder of ' + name, function (done) {
        there = null;
        KOS.get('/api/fs/list?path=.trash&hidden=1', function (err, dirs) {
          var left = (dirs || []).length;
          if (!left) return done('nothing in the trash');
          U.each(dirs, function (d) {
            KOS.get('/api/fs/list?path=' + MF.enc(d.path) + '&hidden=1', function (e2, l) {
              U.each(l || [], function (x) { if (x.name === name) there = d.path; });
              if (--left) return;
              if (there) KOS.shell.launch('files', { path: there });
              done(there ? null : name + ' is not in the trash');
            });
          });
        });
      }).until(function () { return has(name); }, 'opened');
    }
    function trash(what, ok) {
      return t.step(what, function (done) { KOS.get('/api/fs/trash', function (err, d) { var r = err ? err.message : ok(d); held = d; done(r === true ? null : what + ': ' + (typeof r === 'string' ? r : JSON.stringify(d))); }); });
    }
    function has(n) { return rows().indexOf(n) >= 0; }
    hidden(t, true);
    MF.write(t, D + '/' + A, '12345');
    MF.write(t, D + '/' + B, new Array(3001).join('x'));
    MF.remove(t, D + '/' + A).wait(1100); // (a folder for each second)
    MF.remove(t, D + '/' + B);
    trash('both in the trash', function (d) { return d.files >= 2 && d.bytes >= 3005; });
    // one of them, in its folder of the trash
    t.launch('files', { path: '.trash' }).until(function () { return rows().length >= 2; }, 'a folder for each');
    openIn(A);
    tapOptions(t, A);
    t.tap('Delete').see('Delete for good?').see('“' + A + '” can’t be brought back.').tap('Cancel').noOverlay()
      .ok(function () { return has(A); }, 'Cancel: still there');
    // gone meanwhile (a computer over USB, or the same page twice): it says so
    MF.write(t, D + '/' + C, '1');
    MF.remove(t, D + '/' + C);
    openIn(C);
    tapOptions(t, C);
    t.tap('Delete').see('Delete for good?')
      .step('put back meanwhile', function (done) { KOS.post('/api/fs/rename', { from: there + '/' + C, to: D + '/' + C }, function (err) { done(err ? err.message : null); }); })
      .tap('Delete').see('Delete failed').tap('OK').noOverlay();
    MF.exists(t, D + '/' + C, true);
    openIn(A);
    trash('what is in the trash now', function (d) { return d.files >= 2; });
    MF.markToasts(t);
    tapOptions(t, A);
    t.tap('Delete').tap('Delete');
    MF.toast(t, 'Deleted for good');
    trash('only the other is left', function (d) { return !!held && d.files === held.files - 1 && d.bytes === held.bytes - 5; });
    // all of it, from any folder's menu
    t.launch('files', { path: D }).until(function () { return /^documents /.test(MF.title()); }, 'another folder').wait(400)
      .tap('More').ok(function () { return /Empty trash\s*[\d.]+ (KB|MB)/.test(sheetText()); }, 'the menu says how much it holds')
      .tap(/^Empty trash/).see('Empty the trash?').see('will be deleted for good.').tap('Cancel').noOverlay();
    trash('Cancel: all still there', function (d) { return d.files > 0; });
    MF.markToasts(t);
    t.tap('More').tap(/^Empty trash/).tap('Empty trash');
    MF.toast(t, /^Trash emptied: [\d.]+ (KB|MB) free again$/);
    trash('nothing in it', function (d) { return d.files === 0 && d.bytes === 0; });
    MF.exists(t, D + '/Self-test Book.epub', true);
    t.wait(400).tap('More').ok(function () { return !/Empty trash/.test(sheetText()); }, 'nothing to empty: the menu leaves it out').tap('$.scrim');
    // from inside the trash: the storage comes back
    MF.write(t, D + '/' + A, '1');
    MF.remove(t, D + '/' + A);
    // (a child finds neither: nothing is deleted for good in the Kids profile)
    t.launch('files', { path: '.trash' }).until(function () { return rows().length === 1; }, 'in the trash').wait(400)
      ['do']('as in the Kids profile', function () { kidsOn = KOS.kids.on; KOS.kids.on = function () { return true; }; })
      .tap('More').ok(function () { return !/Empty trash/.test(sheetText()) && /Refresh/.test(sheetText()); }, 'no Empty trash for a child').tap('$.scrim')
      .tap('Options').ok(function () { return !/Delete/.test(sheetText()) && /Rename/.test(sheetText()); }, 'and no Delete in the trash').tap('$.scrim')
      ['do']('and back', function () { KOS.kids.on = kidsOn; })
      .tap('More').tap(/^Empty trash/).see('The file in it (1 B) will be deleted for good.').tap('Empty trash')
      .until(function () { return /^Files /.test(MF.title()) && rows().indexOf('.trash') < 0; }, 'the storage, without a trash');
    // Delete on the trash's own row is the same question
    MF.write(t, D + '/' + A, '1');
    MF.remove(t, D + '/' + A);
    t.launch('files').until(function () { return rows().indexOf('.trash') >= 0; }, 'a trash again');
    tapOptions(t, '.trash');
    t.tap('Delete').see('Empty the trash?').tap('Empty trash').until(function () { return rows().indexOf('.trash') < 0; }, 'emptied, and off the list');
    hidden(t, false);
  });

  T('More: hidden files, Refresh, Screenshots, Go to /mnt/us; kept after reopening', function (t) {
    hidden(t, false);
    MF.write(t, D + '/Self-test trash me.txt', 'x');
    MF.remove(t, D + '/Self-test trash me.txt');
    t.launch('files')
      .ok(function () { return rows().indexOf('.trash') < 0; }, 'hidden files are hidden')
      .tap('More')
      .ok(function () { return /Show hidden files/.test(sheetText()) && /Refresh/.test(sheetText()) && /Screenshots/.test(sheetText()) && !/Go to \/mnt\/us/.test(sheetText()); }, 'the storage’s menu')
      .tap('Show hidden files')
      .until(function () { return rows().indexOf('.trash') >= 0; }, '.trash shows')
      .kv('files', 'prefs', function (v) { return v && v.hidden === true; })
      .home()
      .launch('files')
      .until(function () { return rows().indexOf('.trash') >= 0; }, 'still shown after reopening')
      .tap('.trash')
      .until(function () { return rows().length > 0; }, 'the trash holds what was deleted')
      .tap('More')
      .ok(function () { return /Hide hidden files/.test(sheetText()) && /Go to \/mnt\/us/.test(sheetText()); }, 'Hide hidden files, and the way back up')
      .tap('Go to /mnt/us')
      .until(function () { return /^Files /.test(MF.title()) && document.querySelectorAll('#view > .page').length === 1; }, 'the storage again, as the only page')
      .tap('More')
      .tap('Hide hidden files')
      .until(function () { return rows().indexOf('.trash') < 0; }, '.trash is hidden again')
      .kv('files', 'prefs', function (v) { return v && v.hidden === false; });
    MF.mark(t, 'list', 'GET', /^\/api\/fs\/list\?path=(&|$)/);
    t.tap('More').tap('Refresh');
    MF.more(t, 'list', 'GET', /^\/api\/fs\/list\?path=(&|$)/, 'Refresh lists the folder again');
    t.tap('More')
      .tap('Screenshots')
      .until(function () { return /^Screenshots /.test(MF.title()); }, 'the screenshots folder')
      .see('Self-test picture 1.png')
      .tap('More')
      .ok(function () { return !ST.find({ text: 'Screenshots', 'in': '#overlay' }) && /Go to \/mnt\/us/.test(sheetText()); }, 'no Screenshots item in the screenshots folder')
      .tap('$.scrim')
      .launch('files', { path: D })
      .tap('More')
      .ok(function () { return /^documents/.test(sheetText()); }, 'the menu is named after the folder')
      .tap('Screenshots')
      .until(function () { return /^Screenshots /.test(MF.title()); }, 'Screenshots from another folder');
  });

  T('Errors: a missing folder, a file gone before you act, a folder that can’t be made', function (t) {
    var RACE = D + '/Self-test race';
    hidden(t, false);
    t.launch('files', { path: D + '/No such folder' })
      .see('Can’t open this folder');
    MF.mark(t, 'list', 'GET', /No%20such%20folder/);
    t.tap('Try again');
    MF.more(t, 'list', 'GET', /No%20such%20folder/, 'Try again lists it again');
    t.see('Can’t open this folder');
    // files removed (by a computer over USB, say) while their sheet is open
    t.api('POST', '/api/fs/mkdir?path=' + MF.enc(RACE), {});
    MF.write(t, RACE + '/one.txt', '1');
    MF.write(t, RACE + '/two.txt', '2');
    MF.write(t, RACE + '/three.txt', '3');
    t.launch('files', { path: RACE })
      .see('three.txt');
    tapOptions(t, 'one.txt');
    MF.remove(t, RACE + '/one.txt');
    t.tap('Rename').type('$input', 'uno.txt').tap('Rename')
      .see('Rename failed')
      .tap('OK').noOverlay();
    tapOptions(t, 'two.txt');
    MF.remove(t, RACE + '/two.txt');
    t.tap('Delete').tap('Move to trash')
      .see('Delete failed')
      .tap('OK').noOverlay();
    MF.remove(t, RACE + '/three.txt');
    t.tap('three.txt')
      .see('Couldn’t read file')
      .back();
    // the folder itself replaced by a file: nothing can be made in it
    MF.remove(t, RACE);
    MF.write(t, RACE, 'now a file');
    t.tap('New').tap('New folder').type('Folder name', 'sub').tap('Create')
      .see('Couldn’t create folder')
      .tap('OK').noOverlay()
      .tap('New').tap('New text file').type('$input', 'note.txt').tap('Create')
      .see('Couldn’t create file')
      .tap('OK').noOverlay();
    MF.remove(t, RACE);
  });

  var stFind = ST['find'];
  var getter = KOS.get;
  // The shared part for a list that may be very long (ui.longList), as Files uses it: the page never
  // has more than the rows near the screen, and none is missed on the way (29 Dec 2026: 5,000 rows
  // at once, and the Kindle ended its browser for its memory).
  T('A folder of 1,500 files: screen by screen down and back, in leaps too, every file is there in its place, and the page never holds more than a few screens of them', function (t) {
    var real = KOS.get, N = 1500, files = [], most = 0, i;
    for (i = 0; i < N; i++) files.push({ name: 'ST file ' + (i + 1) + '.txt', path: 'ST/ST file ' + (i + 1) + '.txt', dir: false, size: 10, modified: 1e12 });
    function body() { var l = ST.layer().querySelectorAll('.body'); return l[l.length - 1]; }
    // the numbers of the files on the screen, or what is wrong with them: a hole, a bare place, one out of its turn
    function seen(top, bottom) {
      var b = body(), q = b.getBoundingClientRect(), l = b.querySelectorAll('.row'), out = [], last = null, r, n;
      most = Math.max(most, l.length);
      for (var i = 0; i < l.length; i++) {
        r = l[i].getBoundingClientRect();
        if (r.bottom <= q.top + 1 || r.top >= q.bottom - 1) continue;
        n = +/(\d+)\.txt/.exec(l[i].querySelector('.r-title').textContent)[1];
        if (last && n !== last.n + 1) return n + ' comes after ' + last.n;
        if (last && Math.abs(r.top - last.b) > 1.5) return 'between ' + last.n + ' and ' + n + ' lie ' + Math.round(r.top - last.b) + ' px';
        if (!last && !top && r.top > q.top + 1.5) return 'above ' + n + ' the page is bare for ' + Math.round(r.top - q.top) + ' px';
        last = { n: n, b: r.bottom };
        out.push(n);
      }
      if (!out.length) return 'no row on the screen';
      return !bottom && last.b < q.bottom - 1.5 ? 'under ' + last.n + ' the page is bare for ' + Math.round(q.bottom - last.b) + ' px' : out;
    }
    // to y, and what is there once it is drawn
    function go(y, top, bottom, then) {
      var tries = 0;
      body().scrollTop = y;
      (function again() {
        var s = seen(top, bottom);
        if (typeof s !== 'string' || tries++ > 25) return then(s);
        setTimeout(again, 40);
      })();
    }
    ST.kit.set(t, { scrollMode: 'finger' });
    t.step('the folder', function (done) {
      KOS.get = function (p, cb, o) {
        if (p.indexOf('/api/fs/list?path=ST') !== 0) return real.call(KOS, p, cb, o);
        setTimeout(function () { cb(null, files); }, 20);
        return null;
      };
      KOS.shell.launch('files', { path: 'ST' });
      done();
    }).until(function () { return ST.layer().querySelectorAll('.row').length > 10; }, 'its first files')
      .see('1500 files');
    // (in turns of twenty screens: no step of the Kindle's lasts long)
    var at = 0, next = 1, high = 0, end = false, height = 0;
    for (i = 0; i < 28; i++) t.step('down, screens ' + (i * 10 + 1) + ' and on', function (done) {
      var n = 0;
      if (!high) { high = body().clientHeight; height = body().scrollHeight; }
      (function one() {
        if (end || n++ >= 10) return done();
        go(at, at === 0, at + high >= body().scrollHeight - 60, function (s) {
          if (typeof s === 'string') return done('at ' + at + ' px: ' + s);
          if (s[0] > next) return done('after ' + (next - 1) + ' comes ' + s[0] + ', at ' + at + ' px');
          next = s[s.length - 1] + 1;
          end = next > N;
          at = body().scrollTop + Math.round(high * 0.8);
          setTimeout(one, 0);
        });
      })();
    });
    t.ok(function () { return end || 'the last file seen is ' + (next - 1); }, 'the last file was reached')
      .ok(function () { return Math.abs(body().scrollHeight - height) < 60 || 'the page was ' + height + ' px high at first and is ' + body().scrollHeight; }, 'the page is as high as it said at first')
      .wait(700)
      .ok(function () { var n = body().querySelectorAll('.row').length; return n < 320 || n + ' rows'; }, 'at rest it has the rows near the screen, no more');
    U.each([0.5, 0.1, 0.9, 0.45, 0], function (f) {
      t.step('a leap to ' + f * 100 + '%', function (done) {
        go(Math.round(body().scrollHeight * f), !f, false, function (s) {
          if (typeof s === 'string') return done(s);
          var want = Math.max(1, Math.round(N * f));
          done(Math.abs(s[0] - want) <= 3 ? null : 'the first there is ' + s[0] + ', not ' + want);
        });
      }).wait(400);
    });
    t.ok(function () { return most < 420 || most + ' rows at once'; }, 'never more than a few screens of rows at once')
      .tap('ST file 3.txt').until(function () { return !ST.find('ST file 9.txt'); }, 'a row opens its file')
      .step('as it was', function (done) { KOS.get = real; KOS.shell.home(); setTimeout(done, 200); });
    ST.kit.restore(t);
  }, { timeout: 170000, after: function () { KOS.get = getter; } });
})();

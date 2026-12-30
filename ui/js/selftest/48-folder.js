/* Your files and the folder on the computer (ui/js/yours.js, kernel/userfiles.go, kernel/pcfolder.go):
 * files of each kind come from the stand-in computer (the tool "pcfolder") through the kernel's own
 * rounds and open here; every state of the page; what is made here goes there; older files are brought
 * into the user's folder, taken out before KindleOS is removed, and put back; the Files app's part.
 * The real kosbridge with a real folder is in tools/folder-e2e.js and bridge/folder_test.go.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily || !ST.mf) return;
  var U = KOS.util, D = ST.daily, MF = ST.mf, CODE = '246810', ROOT = 'kindleos/user';
  var T = function (name, fn, o) { ST.test('Your folder', name, function (t) { ST.sa.adult(t); return fn(t); }, o || { timeout: 240000 }); };

  function txt() { return ST.textIn(ST.layer()); }
  function rowOf(title) {
    var r = ST.layer().querySelectorAll('.row'), i, a;
    for (i = 0; i < r.length; i++) if ((a = r[i].querySelector('.r-title')) && ST.norm(a.textContent) === title) return r[i];
    return null;
  }
  function sub(title) { var r = rowOf(title), a = r && r.querySelector('.r-sub'); return r ? a ? ST.norm(a.textContent) : '' : 'no row “' + title + '”'; }
  function swOn(name) { var s = ST.find('switch ' + name); return !!s && U.hasClass(s, 'on'); }
  function computer(t, o) { return t.kernel('computers', o, function (r) { return r.state === 'pass' || r.detail; }); }
  function pc(t, o, check) { return t.kernel('pcfolder', o, function (r) { return r.state !== 'pass' ? r.detail : check ? check(r.data) : true; }); }
  function set(t, o) { return t.api('POST', '/api/settings', o, function () { return true; })['do']('the shell knows it', function () { KOS.settings.apply(o); }); }
  // the folder is known here
  function chosen(t) { ask(t); return said(t, function (d) { return d.folder === 'My Kindle' && d.on && d.state === ''; }, 'the folder is known', 20000); }
  function ask(t) { return t.api('POST', '/api/folder/now', {}, function (d) { return d && d.ok === true || JSON.stringify(d); }); }
  function paired(t) {
    computer(t, { n: 1 }).api('POST', '/api/claude/pair', { address: ST.fixtures, code: CODE }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    return set(t, { pcfolder: { off: false }, notify: { folder: true }, live: { folder: true } });
  }
  function folder(t) { return t.launch('settings', { section: 'folder', only: true }).until(function () { return D.bar() === 'Your folder' && !/Looking…/.test(txt()) || D.bar() + ': ' + txt().slice(0, 100); }, 'the page', 8000); }
  function mine(t) { return t.launch('settings', { section: 'files', only: true }).until(function () { return /^Your files/.test(D.bar()) && !/Looking…/.test(txt()) || D.bar() + ': ' + txt().slice(0, 100); }, 'the page', 12000); }
  // the kernel's last word on the folder
  function said(t, check, what, ms) {
    var d = null;
    return t.until(function () { KOS.get('/api/folder', function (e, x) { d = x; }); return !!d && check(d) || JSON.stringify(d); }, what, ms || 12000);
  }
  function none(t) {
    pc(t, { none: true, files: [], gone: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] });
    computer(t, { n: 1 }).api('POST', '/api/sim/storage', { freeMB: 0 }, function (d, st) { return st === 200 || st; }).api('POST', '/api/claude/unpair', {}, function () { return true; });
    U.each(['Books/Row', 'Books/Harbour.epub', 'Pictures/Hills.png', 'Documents/Bills', 'Documents/List.txt', 'Calendars/Boats.ics'], function (x) { MF.remove(t, ROOT + '/' + x); });
    return set(t, { pcfolder: { off: false }, notify: { folder: true } });
  }
  function liveBtn() { var b = document.querySelectorAll('#view > .page .bar'); return b.length ? b[b.length - 1].querySelector('.lv') : null; } // (the top bar's button)
  function liveText() { var b = liveBtn(); return b ? ST.norm(b.textContent) : ''; }
  function two(d) { var l = d.last.filter(function (x) { return x.p === ROOT + '/Books/Row/Two.epub'; }); return l.length ? l[0].s : 0; }
  function ics(name, days) {
    var d = new Date(KOS.time.now().getTime() + days * 86400000), n = U.ymd(d).replace(/-/g, '');
    return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:' + name + '\r\nBEGIN:VEVENT\r\nUID:st-' + name + '\r\nDTSTART;VALUE=DATE:' + n + '\r\nSUMMARY:Boats out ' + name + '\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  }

  // ------------------------------------------------------------ the folder, as it fills

  T('No computer, an older kosbridge there, no folder chosen yet: each says what to do, and goes on by itself', function (t) {
    none(t);
    folder(t).see('Books, pictures, documents and calendars that you put into a folder on your computer come here by themselves')
      .ok(function () { return sub('No computer connected') === 'Connect the one with your folder' || sub('No computer connected'); }, 'no computer')
      .see('Books are put right').see('Yours go there')
      .tap('No computer connected')
      .until(function () { return D.bar() === 'Connect your computer' || D.bar(); }, 'the page that connects one', 9000)
      .see('kosbridge, a small program there, sends what you put into it, and nothing else of your computer.')
      .until(function () { return /selftest-pc/.test(txt()) || 'no computer in the list'; }, 'the computer is found on the Wi‑Fi', 12000)
      .type('123456', CODE).tap('Connect').toast('Connected to your computer', 12000)
      .until(function () { return D.bar() === 'Your folder' && /Open kosbridge on your computer and choose “Set up the folder”\./.test(txt()) || D.bar() + ': ' + txt().slice(0, 200); }, 'connected: the two steps', 9000);
    // an older kosbridge: it knows no folder
    computer(t, { n: 1, old: true });
    ask(t);
    t.until(function () { return /^Get the new one on your computer, from github\.com/.test(sub('kosbridge there is an older one')) || txt().slice(0, 200); }, 'an older kosbridge', 12000)
      .notSee('Sync now');
    computer(t, { n: 1 });
    ask(t);
    t.until(function () { return /Set up the folder/.test(txt()) || txt().slice(0, 200); }, 'a new one, no folder', 12000)
      .tap('Look again').toast('There is no folder yet: open kosbridge on your computer', 12000);
    // the folder is chosen there: the page turns into the folder's own
    pc(t, { name: 'My Kindle', files: [] });
    t.tap('Look again').until(function () { return /^In step\. Looked today at /.test(sub('“My Kindle”')) || txt().slice(0, 200); }, 'the folder, by its name', 12000)
      .ok(function () { return sub('Nothing yet') === 'Put a book into the folder on your computer' || sub('Nothing yet'); }, 'empty: what to do');
    // and Settings › Your computer has it in its list
    t.launch('settings', { section: 'computer', only: true }).until(function () { return sub('Your folder') === '“My Kindle” · nothing in it yet' || sub('Your folder'); }, 'its row', 9000)
      .tap('Your folder').until(function () { return D.bar() === 'Your folder'; }, 'its page').back();
    none(t);
  });

  T('A book, a picture, a document, a calendar and a text come, each to its place, and open here', function (t) {
    none(t);
    paired(t);
    pc(t, { files: [] });
    chosen(t);
    pc(t, { files: [{ id: 'a', path: ROOT + '/Books/Harbour.epub' }, { id: 'b', path: ROOT + '/Documents/List.txt', text: 'Bread, tea, a lamp.' }, { id: 'c', path: ROOT + '/Calendars/Boats.ics', text: ics('Boats', 2) },
      { id: 'd', path: ROOT + '/Books/Row/Two.epub' }, { id: 'e', path: ROOT + '/Pictures/Hills.png', text: 'png' }] });
    folder(t).tap('Sync now');
    said(t, function (d) { return d.files === 5 && d.state === '' && d.last.length === 5; }, 'five came', 20000)
      .until(function () { return sub('Two') === 'Books › Row · today at ' + sub('Two').slice(-5) && /^Books · today at /.test(sub('Harbour')) || sub('Two') + ' / ' + sub('Harbour'); }, 'where each lies, and when it came', 6000);
    MF.exists(t, ROOT + '/Books/Harbour.epub', true);
    MF.exists(t, ROOT + '/Calendars/Boats.ics', true);
    // it opens from the list, and Back returns to it
    t.tap('Two').until(function () { return KOS.reader.page && KOS.reader.page.el.parentNode && KOS.reader.page.reader.ready(0) || D.bar(); }, 'the book opens', 12000)
      .api('GET', '/api/book/reading', null, function (d) { return d.path === ROOT + '/Books/Row/Two.epub' || JSON.stringify(d); });
    // a newer one of it comes while it lies open: it waits until the book is closed, and then it doesn't wait
    pc(t, { files: [{ id: 'd', path: ROOT + '/Books/Row/Two.epub', text: 'a newer one' }] });
    ask(t).wait(1500);
    said(t, function (d) { return d.state === '' && two(d) > 100; }, 'the open book is left alone');
    // a kernel that began anew is told again
    t.api('POST', '/api/book/reading', { path: '' }, function (d) { return d.path === '' || JSON.stringify(d); })
      ['do']('the kernel is back', function () { KOS.events.emit('kernel', { online: true }); }).wait(300)
      .api('GET', '/api/book/reading', null, function (d) { return d.path === ROOT + '/Books/Row/Two.epub' || JSON.stringify(d); });
    t.back();
    said(t, function (d) { return two(d) === 11; }, 'closed: the newer one takes its place', 9000)
      .api('GET', '/api/book/reading', null, function (d) { return d.path === '' || JSON.stringify(d); });
    t.until(function () { return D.bar() === 'Your folder' || D.bar(); }, 'back in the list')
      .tap('List').until(function () { return /Bread, tea, a lamp\./.test(txt()) || txt().slice(0, 120); }, 'the text opens', 9000)
      .back().until(function () { return D.bar() === 'Your folder' || D.bar(); }, 'back in the list');
    t.tap('Hills').until(function () { var i = ST.layer().querySelector('img.pic-img'); return !!i && i.naturalWidth > 0 || D.bar(); }, 'the picture opens', 9000)
      .back().until(function () { return D.bar() === 'Your folder' || D.bar(); }, 'back in the list');
    // the calendar shows there by itself
    t.api('GET', '/api/calendar/feeds', null, function (d) { var l = (d && d.feeds || d || []).filter(function (f) { return f.name === 'Boats'; }); return l.length === 1 || JSON.stringify(d).slice(0, 300); })
      .tap('Boats')
      .until(function () { return KOS.shell.current === 'calendar' || KOS.shell.current; }, 'the Calendar').back();
    // the Library has the books
    t.launch('library').until(function () { return /Harbour|Two|Self-test Plain|Plain/.test(txt()) || txt().slice(0, 200); }, 'the Library lists them', 12000);
    // a notice says what came; it leads to the page
    t.api('GET', '/api/notify', null, function (d) { return /from your computer|From your computer/i.test(JSON.stringify(d)) || JSON.stringify(d).slice(0, 400); });
    // taken out of the folder there: it goes here too, into the trash
    pc(t, { gone: ['b'] });
    ask(t);
    said(t, function (d) { return d.files === 4 && d.state === ''; }, 'four are left');
    MF.exists(t, ROOT + '/Documents/List.txt', false);
    folder(t).tap('Your files').until(function () { return /^Your files \d+ files, /.test(D.bar()) || D.bar(); }, 'Your files, how much is there', 9000).back();
    none(t);
  });

  T('Many came: five, then all of them; one that is gone says so', function (t) {
    var l = [], i;
    for (i = 1; i <= 24; i++) l.push({ id: 'm' + (i < 10 ? '0' : '') + i, path: ROOT + '/Documents/Bills/Bill ' + (i < 10 ? '0' : '') + i + (i === 24 ? ' with a name so long that it needs a second line on this page' : '') + '.txt', text: 'Bill ' + i });
    function shown() { return MF.titles().filter(function (x) { return /^Bill /.test(x); }).length; }
    none(t);
    paired(t);
    pc(t, { files: l });
    ask(t);
    said(t, function (d) { return d.files === 24 && d.last.length === 20 && d.state === ''; }, 'all are here, the last twenty in the list', 30000);
    folder(t).until(function () { return shown() === 5 || shown() + ' shown'; }, 'five')
      .tap('Show all 20').ok(function () { return shown() === 20 || shown() + ' shown'; }, 'all twenty')
      .ok(function () { var a = rowOf('Bill 24 with a name so long that it needs a second line on this page'); return !!a && a.querySelector('.r-title').scrollWidth <= a.querySelector('.r-title').clientWidth + 1 || (a ? 'it is cut' : 'it isn’t listed'); }, 'a long name is whole')
      .tap('Show less').ok(function () { return shown() === 5 || shown() + ' shown'; }, 'five again');
    MF.remove(t, ROOT + '/Documents/Bills/Bill 23.txt');
    t.tap('Bill 23').toast('It isn’t there any more', 6000);
    none(t);
  });

  T('While they come: the page and the top bar say which, how far and how many; a full Kindle; what waits there', function (t) {
    function pill() { return liveText(); }
    none(t);
    paired(t);
    pc(t, { files: [] });
    chosen(t);
    pc(t, { slow: 5200, files: [{ id: 'a', path: ROOT + '/Books/Row/Long one.epub', text: 'x', kb: 1500 }, { id: 'b', path: ROOT + '/Books/Row/Second.epub', text: 'y', kb: 700 }], waiting: 3, trouble: 1, asks: 1 });
    folder(t).tap('Sync now')
      .until(function () { return sub('Long one.epub') === '1 of 2 · 1.5 MB' && sub('“My Kindle”') === 'Something is coming' || sub('Long one.epub') + ' / ' + sub('“My Kindle”'); }, 'which, of how many, how large', 12000)
      .home().until(function () { return pill() === '1 of 2' || pill() === '2 of 2' || 'top bar: ' + pill(); }, 'the top bar, once it takes longer', 12000)
      ['do']('tap it', function () { liveBtn().click(); })
      .until(function () { return D.bar() === 'Your folder' || D.bar(); }, 'it leads to the page', 6000);
    said(t, function (d) { return d.state === '' && d.files === 2 && d.waiting === 3; }, 'both are here', 30000)
      .until(function () { return sub('Being made ready there') === '3 files' && sub('A file can’t come') === 'kosbridge on your computer says why' && /^You deleted files there/.test(sub('Your computer has a question')) || txt().slice(0, 300); }, 'what waits at the computer', 6000)
      .ok(function () { return pill() === '' || 'still in the top bar: ' + pill(); }, 'the top bar is as before');
    // no room: said, with how much is missing, and the trash is one tap away
    t.api('POST', '/api/sim/storage', { freeMB: 51 }, function (d, st) { return st === 200 || st; });
    pc(t, { files: [{ id: 'h', path: ROOT + '/Books/Row/Heavy.epub', text: 'z', kb: 3000 }] });
    t.tap('Sync now').until(function () { return /^\d+(\.\d)? MB more are needed\. Deleted files wait in the trash of Files$/.test(sub('This Kindle is full')) || sub('This Kindle is full'); }, 'full', 15000);
    MF.exists(t, ROOT + '/Books/Row/Heavy.epub', false);
    t.tap('This Kindle is full').until(function () { return KOS.shell.current === 'files'; }, 'Files').back();
    t.api('POST', '/api/sim/storage', { freeMB: 0 }, function (d, st) { return st === 200 || st; });
    ask(t);
    said(t, function (d) { return d.full === 0 && !d.now && d.state === ''; }, 'room again: it came', 20000);
    MF.exists(t, ROOT + '/Books/Row/Heavy.epub', true);
    none(t);
  });

  T('Asleep, switched off there, switched off here: nothing comes, and each says so', function (t) {
    var rounds = 0;
    none(t);
    paired(t);
    pc(t, { files: [] });
    ask(t);
    said(t, function (d) { return d.folder === 'My Kindle' && d.on; }, 'a folder');
    pc(t, { off: true, files: [{ id: 'b', path: ROOT + '/Documents/List.txt', text: 'late' }] });
    folder(t).tap('Sync now').until(function () { return sub('“My Kindle”') === 'Switched off in kosbridge there' || sub('“My Kindle”'); }, 'off there', 12000);
    MF.exists(t, ROOT + '/Documents/List.txt', false);
    // off here: no question goes out any more
    pc(t, { files: [{ id: 'b', path: ROOT + '/Documents/List.txt', text: 'late' }] });
    t.tap('switch “My Kindle”').setting('pcfolder.off', function (v) { return v === true || String(v); })
      .until(function () { return sub('“My Kindle”') === 'Off: nothing comes, nothing goes' && !/Sync now/.test(txt()) || sub('“My Kindle”'); }, 'off here', 6000);
    pc(t, null, function (d) { rounds = d.rounds; return true; });
    ask(t).wait(900);
    pc(t, null, function (d) { return d.rounds === rounds || (d.rounds - rounds) + ' rounds while it is off'; });
    MF.exists(t, ROOT + '/Documents/List.txt', false);
    t.launch('settings', { section: 'computer', only: true }).until(function () { return sub('Your folder') === 'Off' || sub('Your folder'); }, 'Your computer says so too', 9000);
    // on again: it asks at once
    folder(t).tap('switch “My Kindle”').setting('pcfolder.off', function (v) { return v === false || String(v); })
      .until(function () { return /^Documents · today at /.test(sub('List')) || sub('List') || 'not listed yet'; }, 'it comes at once', 9000);
    MF.exists(t, ROOT + '/Documents/List.txt', true);
    // asleep: the line under the folder says it, and what came stays in the list
    computer(t, { n: 1, asleep: true });
    t.tap('Sync now').until(function () { return /^Your computer |^It /.test(sub('“My Kindle”')) || /doesn’t answer/.test(txt()) || sub('“My Kindle”'); }, 'asleep: said', 20000)
      ['do']('close it', function () { if (KOS.ui.overlayOpen && KOS.ui.overlayOpen()) KOS.ui.closeTopOverlay(); });
    folder(t).ok(function () { return /^Documents · today at /.test(sub('List')) || sub('List'); }, 'what came is still listed');
    // no notice, if that is switched off
    computer(t, { n: 1 });
    t.tap('switch Tell me when files come').setting('notify.folder', function (v) { return v === false || String(v); }).tap('switch Tell me when files come').setting('notify.folder', function (v) { return v === true || String(v); });
    none(t);
  });

  T('What is made here goes there, a deleted file is not sent again, a moved one is found', function (t) {
    none(t);
    paired(t);
    MF.write(t, ROOT + '/Notes/ST idea.txt', 'A lamp for the pier');
    pc(t, { takes: true, files: [{ id: 'b', path: ROOT + '/Documents/List.txt', text: 'one' }] });
    ask(t);
    said(t, function (d) { return d.files === 1 && d.state === ''; }, 'it came');
    t.wait(300);
    ask(t).until((function () { var got = null; return function () { KOS.get('/api/folder', function (e, d) { got = d; }); return !!got && got.state === '' || JSON.stringify(got); }; })(), 'at rest', 9000);
    pc(t, null, function (d) { return d.got.indexOf(ROOT + '/Notes/ST idea.txt') >= 0 || JSON.stringify(d.got); });
    // moved by hand: it stays the same file, and is not sent twice
    t.api('POST', '/api/fs/rename', { from: ROOT + '/Documents/List.txt', to: ROOT + '/Documents/Bills/List 2.txt' }, function (d, s) { return s === 200 || JSON.stringify(d); });
    ask(t).wait(700);
    MF.exists(t, ROOT + '/Documents/List.txt', false);
    pc(t, null, function (d) { var f = (d.have || []).filter(function (x) { return x.i === 'b'; })[0]; return !!f && f.p === ROOT + '/Documents/Bills/List 2.txt' || JSON.stringify(d.have); });
    folder(t).until(function () { return /^Documents › Bills · /.test(sub('List 2')) || sub('List 2'); }, 'listed where it lies now', 9000);
    // deleted here: it stays deleted, and is no row to tap any more
    MF.remove(t, ROOT + '/Documents/Bills/List 2.txt');
    folder(t).until(function () { return sub('List 2') === 'no row “List 2”' && !!rowOf('Nothing yet') || txt().slice(0, 200); }, 'gone from the list', 9000);
    ask(t).wait(700);
    MF.exists(t, ROOT + '/Documents/List.txt', false);
    MF.exists(t, ROOT + '/Documents/Bills/List 2.txt', false);
    MF.remove(t, ROOT + '/Notes/ST idea.txt');
    none(t);
  });

  // ------------------------------------------------------------ Your files

  T('Your files: what is there by kind, older ones brought here with their reading place, taken out before KindleOS is removed, and put back', function (t) {
    var before = 0;
    none(t);
    MF.write(t, 'documents/Articles/ST old one.txt', 'An article from before.');
    MF.writeBlob(t, 'documents/screenshots/st-old.png', function () { return MF.png(60, 40, '#ccc'); });
    mine(t).see('it is “user” in the folder “kindleos”')
      .ok(function () { return /^\d+ files? · /.test(sub('Screenshots')) || sub('Screenshots'); }, 'the screenshots, how many')
      .ok(function () { return MF.titles().indexOf('Screenshots') !== MF.titles().lastIndexOf('Screenshots') || MF.titles().join(); }, 'and the older ones, under From before')
      .ok(function () { return /1 file in documents\/Articles/.test(txt()) || txt().slice(-300); }, 'where they lie')
      .tap('Screenshots').until(function () { return KOS.shell.current === 'files' && /^Screenshots /.test(MF.title()) || MF.title(); }, 'a kind opens its folder').back()
      .tap('Bring them here').see('they move from “documents” into your folder.').see('Nothing is deleted.').tap('Cancel').noOverlay();
    MF.exists(t, 'documents/Articles/ST old one.txt', true);
    t.tap('Bring them here').tap('Bring them').toast(/^\d+ files? brought here$/, 15000)
      .until(function () { return !/From before/i.test(txt()) || 'still there'; }, 'nothing is left from before', 9000);
    MF.exists(t, 'documents/Articles/ST old one.txt', false);
    MF.exists(t, ROOT + '/Articles/ST old one.txt', true);
    MF.exists(t, ROOT + '/Screenshots/st-old.png', true);
    // the way out
    t.api('GET', '/api/user', null, function (d) { before = 0; U.each(d.folders, function (f) { before += f.files; }); return before > 1 && d.left === 0 || JSON.stringify(d); })
      .tap('Before you remove KindleOS').until(function () { return /^Before you remove/.test(D.bar()) || D.bar(); }, 'the page')
      .ok(function () { return sub('Take your files out') === before + ' files and a fresh backup of your notes, tasks and settings go into “KindleOS files”, at the top of the storage' || sub('Take your files out'); }, 'what will go')
      .see('the folder kindleos, the folder kindleos in extensions, and KindleOS.sh in documents')
      .ok(function () { return sub('It doesn’t start by itself') !== 'no row “It doesn’t start by itself”' || /Start with the Kindle is on/.test(txt()) || txt(); }, 'whether it starts by itself')
      .tap('Take my files out').toast(/^\d+ files and a backup are out$/, 20000)
      .until(function () { return sub('Your files are out') === before + ' files in “KindleOS files”, with a backup of your notes, tasks and settings' || sub('Your files are out'); }, 'they are out', 9000)
      .ok(function () { return !ST.find('Take my files out') || 'it can be tapped again'; }, 'no second time');
    MF.exists(t, 'KindleOS files/Articles/ST old one.txt', true);
    MF.exists(t, ROOT + '/Articles/ST old one.txt', false);
    t.api('GET', '/api/fs/list?path=' + MF.enc('KindleOS files'), null, function (l) { return (l || []).some(function (f) { return /backup/i.test(f.name); }) || JSON.stringify(l).slice(0, 300); });
    // a changed mind, from either page
    t.back().until(function () { return sub('Some wait outside') === before + ' files in “KindleOS files”, at the top of the storage' || sub('Some wait outside'); }, 'Your files says where they are', 9000)
      .tap('Put them back').toast(/^\d+ files put back$/, 20000)
      .until(function () { return !/Some wait outside/.test(txt()) || 'it still says they are out'; }, 'all is as before', 9000);
    MF.exists(t, ROOT + '/Articles/ST old one.txt', true);
    MF.exists(t, 'KindleOS files/Articles/ST old one.txt', false);
    t.api('GET', '/api/user', null, function (d) { return d.left === 0 || 'it counts the backup that stays there: ' + d.left; });
    t.tap('Before you remove KindleOS').tap('Take my files out').toast(/^\d+ files and a backup are out$/, 20000).tap('Put them back').toast(/^\d+ files put back$/, 20000)
      .until(function () { return !!rowOf('Take your files out') || txt().slice(0, 200); }, 'the first step again', 9000);
    MF.exists(t, ROOT + '/Screenshots/st-old.png', true);
    MF.remove(t, ROOT + '/Articles/ST old one.txt');
    MF.remove(t, ROOT + '/Screenshots/st-old.png');
    // empty, and a kernel that doesn't answer
    t['do']('nothing there', function () { var get = KOS.get; KOS.get = function (u, cb, o) { if (u !== '/api/user') return get.apply(KOS, arguments); cb(null, { root: ROOT, folders: [{ name: 'Books', path: ROOT + '/Books', files: 0, bytes: 0 }], older: [], left: 0, away: 'KindleOS files', boot: true }); }; });
    mine(t).ok(function () { return /^A book sent from your phone/.test(sub('Nothing yet')) && !rowOf('Books') || txt().slice(0, 200); }, 'nothing yet')
      .tap('From your computer').until(function () { return D.bar() === 'Your folder' || D.bar(); }, 'the folder’s page').back()
      .tap('Before you remove KindleOS').see('A fresh backup of your notes, tasks and settings go')
      ['do']('the switch is caught', function () { var post = KOS.post; KOS.post = function (u, b, cb) { if (u !== '/api/boot') return post.apply(KOS, arguments); ST.state.boot = b; cb({ message: 'the system is read-only' }); }; })
      .tap('Don’t start by itself').see('Couldn’t change it').see('read-only').tap('OK').ok(function () { return ST.state.boot && ST.state.boot.on === false || JSON.stringify(ST.state.boot); }, 'off was asked for');
    t['do']('no answer', function () { var get = KOS.get; KOS.get = function (u, cb, o) { if (u !== '/api/user' && u !== '/api/folder') return get.apply(KOS, arguments); cb({ message: 'no answer' }); }; });
    t.launch('settings', { section: 'files', only: true }).see('Nothing to show just now').tap('Try again').see('KindleOS didn’t answer');
    t.launch('settings', { section: 'folder', only: true }).see('Nothing to show just now').tap('Try again').see('KindleOS didn’t answer').home();
  });

  // ------------------------------------------------------------ in Files

  T('Files: Your files on top of the first page; a book, a picture and a calendar are moved there; a taken name; a calendar opens in the Calendar', function (t) {
    function options(name) {
      return t.until(function () { return !!rowOf(name) || MF.titles().join().slice(0, 200); }, name + ' is listed', 6000)['do']('⋯ of ' + name, function () { var b = rowOf(name).querySelector('button[aria-label="Options"]'); if (!b) return false; b.click(); }).wait(200);
    }
    var F = 'documents/ST loose', feed = '';
    MF.remove(t, F);
    MF.remove(t, ROOT + '/Calendars/loose.ics');
    MF.remove(t, ROOT + '/Books/loose.txt');
    MF.remove(t, ROOT + '/Pictures/loose.png');
    MF.write(t, F + '/loose.txt', 'A loose text');
    MF.write(t, F + '/loose.ics', ics('Loose', 3));
    MF.write(t, F + '/broken.ics', 'not a calendar');
    MF.writeBlob(t, F + '/loose.png', function () { return MF.png(60, 40, '#ccc'); });
    t.launch('files').until(function () { return MF.titles()[0] === 'Your files' || MF.titles().join().slice(0, 100); }, 'on top')
      .tap('Your files').until(function () { return /^Your files /.test(MF.title()) && MF.titles().indexOf('Screenshots') >= 0 || MF.title() + ': ' + MF.titles().join(); }, 'its folders', 6000).back();
    t.launch('files', { path: F }).tap('broken.ics').see('Not a calendar').tap('OK').noOverlay()
      .tap('loose.ics').until(function () { return KOS.shell.current === 'calendar' || KOS.shell.current; }, 'the Calendar', 9000).toast('“Loose” is in the Calendar: 1 upcoming')
      .back().until(function () { return KOS.shell.current === 'files'; }, 'back in Files');
    options('loose.ics').tap('View text').see('BEGIN:VCALENDAR').back();
    options('loose.ics').tap('Show in the Calendar').until(function () { return KOS.shell.current === 'calendar'; }, 'the Calendar', 9000).back();
    MF.markToasts(t);
    options('loose.png').tap('Move to Your files');
    MF.toast(t, 'Now in Your files › Pictures');
    MF.exists(t, ROOT + '/Pictures/loose.png', true);
    MF.exists(t, F + '/loose.png', false);
    options('loose.ics').tap('Move to Your files');
    MF.exists(t, ROOT + '/Calendars/loose.ics', true);
    // the Calendar goes with it, and is there once
    t.api('GET', '/api/calendar/feeds', null, function (d) { var l = (d && d.feeds || d || []).filter(function (f) { return f.name === 'Loose'; }); feed = l[0] && l[0].id; return l.length === 1 || JSON.stringify(d).slice(0, 300); });
    // the name is taken there: nothing is lost
    MF.writeBlob(t, F + '/loose.png', function () { return MF.png(30, 20, '#888'); });
    t.launch('files', { path: F });
    options('loose.png').tap('Move to Your files').see('Couldn’t move it').tap('OK').noOverlay();
    MF.exists(t, F + '/loose.png', true);
    // what lies there already is not offered it again
    t.launch('files', { path: ROOT + '/Pictures' });
    options('loose.png').ok(function () { return !ST.find('Move to Your files') || 'offered'; }, 'it is there already').tap('$.scrim').noOverlay();
    t.step('the calendar is taken away', function (done) { KOS.api('DELETE', '/api/calendar/feeds/' + feed, null, function (e) { done(e ? e.message : null); }); });
    U.each([F, ROOT + '/Calendars/loose.ics', ROOT + '/Pictures/loose.png'], function (x) { MF.remove(t, x); });
  });

  T('A child without Settings sees nothing of it in the top bar, and a tap there would lead nowhere', function (t) {
    var allows = KOS.kids.allows;
    function coming(n) { KOS.events.emit('folder', { paired: true, on: true, state: n ? 'coming' : '', now: n ? { name: 'Books/x.epub', done: 1, size: 9, n: n, of: 3 } : null, last: [] }); }
    t.home()['do']('something comes', function () { coming(1); }).wait(4600)['do']('and goes on', function () { coming(2); KOS.live.soon(); })
      .until(function () { return liveText() === '2 of 3' || 'top bar: ' + liveText(); }, 'the user sees it', 6000)
      ['do']('a child, without Settings', function () { KOS.kids.allows = function (id) { return id !== 'settings'; }; KOS.live.soon(); })
      .until(function () { return !/of 3/.test(liveText()) || 'top bar: ' + liveText(); }, 'the child doesn’t', 6000)
      ['do']('as it was', function () { KOS.kids.allows = allows; coming(0); KOS.live.soon(); })
      .until(function () { return !/of 3/.test(liveText()) || 'top bar: ' + liveText(); }, 'it is over', 6000);
  });
})();

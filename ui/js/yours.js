/*
 * Your own files (KOS.yours), and the folder on your computer they come from.
 *
 *   folder(ctx)   Settings › Your computer › Your folder: what the folder on the computer sends and
 *                 takes (kernel/pcfolder.go does it, kosbridge there keeps the folder)
 *   files(ctx)    Settings › Your files: the folder kindleos/user and what lies in it, older things
 *                 brought there, and the way out before KindleOS is removed (kernel/userfiles.go)
 *   line(st)      the folder in one line, for Settings › Your computer
 *   ROOT          where the user's files lie
 *
 * What is on its way stands in the top bar too, once it takes longer than a moment (KOS.live).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var Y = KOS.yours = { ROOT: 'kindleos/user' };
  var ICON = { Books: 'book', Documents: 'file', Articles: 'news', Pictures: 'image', Screenshots: 'camera', Sketches: 'sketch', Notes: 'notes', Calendars: 'calendar', Music: 'music' };

  function files(n) { return n + (n === 1 ? ' file' : ' files'); }
  function size(n) { return KOS.files.size(n); }
  function base(p) { return String(p).replace(/^.*\//, ''); }
  function stem(p) { return base(p).replace(/\.[^.]+$/, ''); }
  function dir(p) { return p.indexOf('/') < 0 ? '' : p.replace(/\/[^\/]*$/, ''); }
  // the folder a file lies in, as a person says it: "Books", "Books › Row of books", "documents › Papers"
  function place(p) { return (dir(p).indexOf(Y.ROOT) ? dir(p) : dir(p).slice(Y.ROOT.length + 1)).split('/').join(' \u203A '); }
  function when(ms) {
    var d = KOS.time.of(ms), days = Math.round((U.parseYmd(U.ymd(KOS.time.now())) - U.parseYmd(U.ymd(d))) / 86400000);
    return days <= 0 ? 'today at ' + KOS.time.clock(d) : days === 1 ? 'yesterday at ' + KOS.time.clock(d) : 'on ' + KOS.time.dateShort(d).replace(/ /g, '\u00a0');
  }
  function row(icon, title, sub, onclick) { return ui.row({ icon: icon, title: title, titleWrap: true, sub: sub, wrap: true, chevron: !!onclick, onclick: onclick }); }
  function sub(r, t) { var s = r && r.querySelector('.r-sub'); if (s) ui.line(s, t); }
  function look(path) { KOS.shell.launch('files', { path: path }, { stack: true }); }
  function heading(p, t) { p.body.appendChild(h('div', { cls: 'caps section-title', text: t })); }
  function text(p, t, cls) { return p.body.appendChild(h('p', { cls: cls || 'muted pc-line', text: ui.said(t) })); }

  // ------------------------------------------------------------ the folder on the computer

  function need(then, more) {
    more = more || {};
    KOS.computer.need({ what: 'Your folder', head: 'The folder is on your computer', icon: 'folder', asleep: more.asleep, no: more.no,
      line: 'kosbridge, a small program there, sends what you put into it, and nothing else of your computer.' }, then);
  }
  Y.line = function (st) {
    return !st ? 'Checking\u2026' : st.off ? 'Off' : st.old ? 'It needs a newer kosbridge there' : !st.folder ? 'Books, pictures and documents from there' : !st.on ? '\u201C' + st.folder + '\u201D \u00B7 switched off there'
      : '\u201C' + st.folder + '\u201D \u00B7 ' + (st.files ? files(st.files) + ' from it here' : 'nothing in it yet');
  };
  // what is on its way, in steps a slow screen can follow
  function way(n) {
    var tenth = n.size > 4 << 20 ? Math.floor(10 * n.done / n.size) * 10 : 0;
    return (n.of > 1 ? n.n + ' of ' + n.of + ' \u00B7 ' : '') + (tenth ? tenth + '% of ' : '') + size(n.size);
  }

  Y.folder = function (ctx) {
    var p = ui.page({ title: 'Your folder' });
    var st = null, gone = false, drawn = '', rows = {}, all = false, asked = 0;

    function state() {
      return S.get('pcfolder.off', false) ? 'Off: nothing comes, nothing goes' : st.error ? ui.said(st.error)
        : st.state === 'coming' ? 'Something is coming' : st.state === 'going' ? 'Something is going there'
        : !st.on ? 'Switched off in kosbridge there' : st.at ? 'In step. Looked ' + when(st.at) : 'It looks every few minutes';
    }
    function shape() {
      return JSON.stringify(!st ? 0 : [st.paired, st.on, st.old, st.folder, S.get('pcfolder.off', false), !!st.now, st.now && st.now.up, st.waiting, st.trouble, st.asks, st.full, st.files, all,
        st.last.map(function (x) { return x.p + x.at; })]);
    }
    function draw() {
      if (gone) return;
      if (shape() !== drawn) build();
      sub(rows.state, st ? state() : '');
      if (rows.now && st.now) { ui.line(rows.now.querySelector('.r-title'), base(st.now.name)); sub(rows.now, way(st.now)); }
      p.refreshPager();
    }
    function build() {
      drawn = shape();
      rows = {};
      ui.clear(p.body);
      if (!st) return p.body.appendChild(h('div', { cls: 'list boxed' }, ui.row({ icon: 'folder', title: 'Looking\u2026' })));
      if (!st.paired || st.old || !st.folder && !st.on) return begin();
      var l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      rows.state = l.appendChild(ui.row({ icon: 'folder', title: '\u201C' + st.folder + '\u201D', titleWrap: true, sub: '\u2026', wrap: true, endCls: 'narrow',
        end: ui.switchEl(!S.get('pcfolder.off', false), function (v) { S.set('pcfolder.off', !v, function () { if (v) ask(true); draw(); }); }) }));
      if (st.now) rows.now = l.appendChild(ui.row({ icon: st.now.up ? 'upload' : 'download', title: '\u2026', titleWrap: true, sub: '\u2026', wrap: true }));
      if (st.full) l.appendChild(row('info', 'This Kindle is full', size(st.full) + ' more are needed. Deleted files wait in the trash of Files', function () { look(''); }));
      if (st.asks) l.appendChild(row('info', 'Your computer has a question', 'You deleted files there: kosbridge asks whether they go here too'));
      if (st.trouble) l.appendChild(row('info', st.trouble === 1 ? 'A file can\u2019t come' : files(st.trouble) + ' can\u2019t come', 'kosbridge on your computer says why'));
      if (st.waiting) l.appendChild(row('clock', 'Being made ready there', files(st.waiting)));
      if (!S.get('pcfolder.off', false)) p.body.appendChild(h('button', { cls: 'btn block', html: KOS.icon('refresh') + 'Sync now', onclick: function () { need(function () { ask(); }); } }));

      heading(p, 'Came last');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      if (!st.last.length) l.appendChild(row('info', 'Nothing yet', 'Put a book into the folder on your computer'));
      U.each(all ? st.last : st.last.slice(0, 5), function (x) {
        l.appendChild(ui.row({ icon: KOS.files.icon({ name: base(x.p) }), title: stem(x.p), titleWrap: true, sub: place(x.p) + ' \u00B7 ' + when(x.at), chevron: true, onclick: function () { open(x.p); } }));
      });
      if (st.last.length > 5) p.body.appendChild(h('button', { cls: 'btn block', text: all ? 'Show less' : 'Show all ' + st.last.length, onclick: function () { all = !all; draw(); } }));

      heading(p, 'More');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      l.appendChild(row('folder', 'Your files', 'Where they lie on this Kindle', function () { KOS.shell.launch('settings', { section: 'files', only: true }, { stack: true }); }));
      l.appendChild(ui.row({ icon: 'bell', title: 'Tell me when files come', sub: 'In the list of notifications', wrap: true, endCls: 'narrow', end: ui.switchEl(S.get('notify.folder', true) !== false, function (v) { S.set('notify.folder', v); }) }));
      text(p, 'Which folder it is, where each kind goes and how it is made ready is chosen on your computer, in kosbridge\u2019s window. A file you delete here isn\u2019t sent again, and yours there stays.', 'small muted pc-note');
    }
    function begin() {
      text(p, 'Books, pictures, documents and calendars that you put into a folder on your computer come here by themselves, made ready for E-Ink. What you make here goes back into it.');
      var l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      if (!st.paired) l.appendChild(row('laptop', 'No computer connected', 'Connect the one with your folder', function () { need(load, { asleep: true }); }));
      else if (st.old) l.appendChild(row('info', 'kosbridge there is an older one', 'Get the new one on your computer, from github.com/AndryTheBeast/KindleOS/releases'));
      else {
        l.className += ' ticks pc-steps';
        U.each(['Open kosbridge on your computer and choose \u201CSet up the folder\u201D.', 'Put books, pictures and documents into it: they come here within a few minutes.'], function (s, i) {
          l.appendChild(ui.row({ left: h('span', { cls: 'badge', text: String(i + 1) }), title: ui.said(s), wrap: true, cls: 'pc-step' }));
        });
        if (st.error) l.appendChild(row('info', 'It doesn\u2019t answer just now', ui.said(st.error)));
        p.body.appendChild(h('button', { cls: 'btn block', html: KOS.icon('refresh') + 'Look again', onclick: function () { need(function () { ask(); }); } }));
      }
      heading(p, 'What becomes of them');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      U.each([['book', 'Books are put right', 'Page numbers in the middle of the text, broken lines, missing chapters'], ['image', 'Pictures are made for E-Ink', 'The screen\u2019s size, in its 16 grays'],
        ['calendar', 'Calendars show in the Calendar', 'Files that end in .ics'], ['upload', 'Yours go there', 'Notes, sketches, screenshots and backups']], function (x) { l.appendChild(row(x[0], x[1], x[2])); });
    }
    function open(path) {
      if (/\.ics$/i.test(path)) return KOS.shell.launch('calendar', null, { stack: true });
      KOS.api('GET', '/api/fs/list?path=' + encodeURIComponent(dir(path)), null, function (err, list) {
        var is = (list || []).filter(function (e) { return e.path === path; })[0];
        if (gone || !ctx.front(p)) return;
        if (!is) return ui.toast('It isn\u2019t there any more');
        if (KOS.reader.can(is)) KOS.reader.open(ctx, path, stem(path), { file: true });
        else KOS.shell.launch('files', { file: is, beside: list }, { stack: true });
      });
    }
    // asked at once; when the round is over it says how that went
    function ask(quiet) {
      KOS.post('/api/folder/now', {}, function (err) {
        if (err) return ui.toast(err.message);
        asked = quiet ? 0 : KOS.time.now().getTime();
        if (!quiet) ui.toast('Asking your computer\u2026');
      });
    }
    function told(d) {
      if (gone || !d || !d.last) return;
      var was = st;
      st = d;
      draw();
      if (!asked || d.state || d.now) return;
      asked = 0;
      var came = d.last.length && was && (!was.last.length || d.last[0].at !== was.last[0].at);
      ui.toast(d.error ? ui.said(d.error) : !d.folder ? 'There is no folder yet: open kosbridge on your computer' : came ? 'In step: ' + stem(d.last[0].p) + ' came' : d.waiting ? 'In step so far: ' + files(d.waiting) + ' being made ready' : 'In step with your computer');
    }
    function load() {
      KOS.get('/api/folder', function (err, d) {
        if (gone) return;
        if (!err && d) { st = d; return draw(); }
        if (st) return;
        ui.clear(p.body).appendChild(ui.empty('folder', 'Nothing to show just now', 'KindleOS didn\u2019t answer. Try again in a moment.', { icon: 'refresh', label: 'Try again', onclick: load }));
        p.refreshPager();
      });
    }
    KOS.events.on('folder', told);
    p.onShow = load;
    p.onClose = function () { gone = true; KOS.events.off('folder', told); };
    draw();
    ctx.show(p);
    load();
  };

  // ------------------------------------------------------------ Settings › Your files

  Y.files = function (ctx) {
    var p = ui.page({ title: 'Your files' }), st = null, gone = false, drawn = '';

    function draw() {
      var now = JSON.stringify(st);
      if (gone || now === drawn) return;
      drawn = now;
      ui.clear(p.body);
      if (!st) return p.body.appendChild(h('div', { cls: 'list boxed' }, ui.row({ icon: 'folder', title: 'Looking\u2026' })));
      var n = 0, bytes = 0, l;
      U.each(st.folders, function (f) { n += f.files; bytes += f.bytes; });
      p.setTitle('Your files', n ? files(n) + ', ' + size(bytes) : '');
      text(p, 'What you send to this Kindle or make on it as a file lies in one folder, sorted by kind. On a computer, by the cable, it is \u201Cuser\u201D in the folder \u201Ckindleos\u201D.');
      if (st.left) {
        l = p.body.appendChild(h('div', { cls: 'list boxed' }));
        l.appendChild(row('info', 'Some wait outside', files(st.left) + ' in \u201C' + st.away + '\u201D, at the top of the storage', function () { look(st.away); }));
        p.body.appendChild(h('button', { cls: 'btn primary block', html: KOS.icon('undo') + 'Put them back', onclick: back }));
      }
      heading(p, 'What is here');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      U.each(st.folders, function (f) {
        if (f.files) l.appendChild(ui.row({ icon: ICON[f.name] || 'folder', title: f.name, sub: files(f.files) + ' \u00B7 ' + size(f.bytes), chevron: true, onclick: function () { look(f.path); } }));
      });
      if (!n) l.appendChild(row('info', 'Nothing yet', 'A book sent from your phone, a screenshot, a saved article: it comes here'));
      l.appendChild(row('laptop', 'From your computer', 'A folder there that this Kindle keeps in step with', function () { KOS.shell.launch('settings', { section: 'folder', only: true }, { stack: true }); }));
      if (st.older.length) {
        heading(p, 'From before');
        l = p.body.appendChild(h('div', { cls: 'list boxed' }));
        U.each(st.older, function (f) {
          l.appendChild(ui.row({ icon: ICON[f.name] || 'folder', title: f.name, sub: files(f.files) + ' in ' + f.path, wrap: true, chevron: true, onclick: function () { look(f.path); } }));
        });
        p.body.appendChild(h('button', { cls: 'btn block', html: KOS.icon('folder') + 'Bring them here', onclick: bring }));
        text(p, 'Earlier versions of KindleOS kept these in \u201Cdocuments\u201D. Where you were reading and what you marked comes along.', 'small muted pc-note');
      }
      heading(p, 'If you ever leave');
      l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      l.appendChild(row('exit', 'Before you remove KindleOS', 'Your files and a backup go out of its folder first', function () { ctx.show(leavePage()); }));
      p.refreshPager();
    }
    function bring() {
      var n = 0, names = st.older.map(function (f) { n += f.files; return f.name; });
      ui.confirm('Bring ' + files(n) + ' here?', names.join(', ') + ': ' + (n === 1 ? 'it moves' : 'they move') + ' from \u201Cdocuments\u201D into your folder. Nothing is deleted.', 'Bring them', function () {
        KOS.post('/api/user/bring', {}, function (err, r) {
          if (err) ui.alert('That didn\u2019t work', err.message);
          else if (r.stayed) ui.alert(files(r.stayed) + ' stayed', 'They couldn\u2019t be moved, and are where they were. ' + files(r.moved) + ' came.');
          else ui.toast(files(r.moved) + ' brought here');
          load();
        }, { timeout: 120000 });
      });
    }
    function back() {
      KOS.post('/api/user/back', {}, function (err, r) {
        if (err) ui.alert('Not all came back', err.message);
        else ui.toast(files(r.files) + ' put back');
        load();
      }, { timeout: 120000 });
    }
    function load() {
      KOS.get('/api/user', function (err, d) {
        if (gone) return;
        if (!err && d) { st = d; return draw(); }
        if (st) return;
        ui.clear(p.body).appendChild(ui.empty('folder', 'Nothing to show just now', 'KindleOS didn\u2019t answer. Try again in a moment.', { icon: 'refresh', label: 'Try again', onclick: load }));
        p.refreshPager();
      }, { timeout: 60000 });
    }

    // The way out, in the order that loses nothing. Nothing is deleted by it: the last step is the user's.
    function leavePage() {
      var q = ui.page({ title: 'Before you remove KindleOS', short: 'Before you remove it' }), was = '', busy = false, off = false;
      function step(list, n, title, line, done) {
        var r = ui.row({ left: h('span', { cls: 'badge' + (done ? ' yes' : ''), html: done ? KOS.icon('check') : String(n) }), title: title, titleWrap: true, sub: line, wrap: true });
        list.appendChild(r);
        return r;
      }
      function paint() {
        var now = JSON.stringify([st && st.left, st && st.boot, busy]);
        if (off || now === was) return;
        was = now;
        ui.clear(q.body);
        var n = 0, l;
        U.each(st.folders, function (f) { n += f.files; });
        var out = st.left && !n;
        text(q, 'KindleOS is removed by deleting three things. Your files lie inside one of them: take them out first, and nothing of yours is lost.');
        l = q.body.appendChild(h('div', { cls: 'list boxed ticks pc-steps' }));
        step(l, 1, out ? 'Your files are out' : 'Take your files out', out ? files(st.left) + ' in \u201C' + st.away + '\u201D, with a backup of your notes, tasks and settings'
          : (n ? files(n) + ' and a' : 'A') + ' fresh backup of your notes, tasks and settings go into \u201C' + st.away + '\u201D, at the top of the storage', out);
        step(l, 2, st.boot ? 'Stop it from starting by itself' : 'It doesn\u2019t start by itself', st.boot ? 'Start with the Kindle is on: turn it off here' : 'Nothing is left in the Kindle\u2019s own system for that', !st.boot);
        step(l, 3, 'Delete it, by the cable', 'On a computer, delete these from the Kindle: the folder kindleos, the folder kindleos in extensions, and KindleOS.sh in documents', false);
        if (!out) q.body.appendChild(h('button', { cls: 'btn primary block', disabled: busy, html: busy ? 'Taking them out\u2026' : KOS.icon('folder') + 'Take my files out', onclick: take }));
        if (st.boot) q.body.appendChild(h('button', { cls: 'btn block', html: KOS.icon('power') + 'Don\u2019t start by itself', onclick: function () {
          KOS.post('/api/boot', { on: false }, function (err) { if (err) ui.alert('Couldn\u2019t change it', err.message); again(); });
        } }));
        if (st.left) q.body.appendChild(h('button', { cls: 'btn block', html: KOS.icon('undo') + 'Put them back', onclick: function () { back(); setTimeout(again, 600); } }));
        text(q, 'Change your mind at any time: Put them back brings everything to its place again. What you put into the folder on your computer stays there as well.', 'small muted pc-note');
        q.refreshPager();
      }
      function again() { KOS.get('/api/user', function (err, d) { if (!err && d) st = d; paint(); }, { timeout: 60000 }); }
      function take() {
        busy = true;
        paint();
        KOS.post('/api/user/leave', {}, function (err, r) {
          busy = false;
          if (err) ui.alert('Your files are still in KindleOS', err.message);
          else ui.toast(files(r.files) + ' and a backup are out');
          was = '';
          again();
        }, { timeout: 300000 });
      }
      q.onClose = function () { off = true; };
      q.onShow = again;
      paint();
      return q;
    }

    p.onShow = load;
    p.onClose = function () { gone = true; };
    draw();
    ctx.show(p);
    load();
  };

  // ------------------------------------------------------------ in the top bar

  var going = null, since = 0;
  KOS.events.on('folder', function (d) {
    var on = d && d.now && (d.state === 'coming' || d.state === 'going') ? d.now : null;
    if (on && !going) { since = Date.now(); setTimeout(KOS.live.soon, 4100); } // (a small file is here before anybody looks)
    if (!on !== !going) KOS.live.soon();
    going = on;
    if (on) going.at = Date.now();
  });
  KOS.live.add({ id: 'folder', name: 'Files from your computer', app: 'settings', icon: 'download', get: function (now) {
    if (!going || now - since < 4000 || now - going.at > 120000) return null;
    var g = going, tenth = Math.floor(5 * g.done / (g.size || 1)) * 20;
    return { text: g.of > 1 ? g.n + ' of ' + g.of : tenth + '%', icon: g.up ? 'upload' : 'download', title: base(g.name), sub: g.up ? 'Goes to your computer' : 'Comes from your computer', left: 85e7, next: 15000,
      open: function () { KOS.shell.launch('settings', { section: 'folder', only: true }, { stack: true }); } };
  } });
})(window.KOS);

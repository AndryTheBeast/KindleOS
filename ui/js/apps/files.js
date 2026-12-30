/*
 * Files — a file manager over the Kindle's user storage (/mnt/us).
 * Each folder is its own page, so the Back button goes up one folder. A tap
 * opens what it can (a folder, a book, a text, a picture); ⋯ has the rest.
 * Deleting moves things to /mnt/us/.trash; only what is there can be deleted
 * for good (Empty trash, or Delete once more in that folder).
 *
 * kv files: prefs { hidden: bool }
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var TEXT_EXT = { txt: 1, md: 1, json: 1, log: 1, sh: 1, csv: 1, ini: 1, conf: 1, cfg: 1, xml: 1, html: 1, css: 1, js: 1, yml: 1, yaml: 1 };
  var BOOK_EXT = { epub: 1, azw: 1, azw3: 1, mobi: 1, kfx: 1, pdf: 1, prc: 1, cbz: 1, fb2: 1, fbz: 1, docx: 1, rtf: 1, txt: 1 };
  var IMAGE_EXT = { png: 1, jpg: 1, jpeg: 1, gif: 1, bmp: 1, svg: 1 };
  var CODE_EXT = { sh: 1, js: 1, json: 1, py: 1, lua: 1, html: 1, css: 1, xml: 1 };
  var MAX_VIEW = 400000;
  var MINE = 'kindleos/user', SHOTS = MINE + '/Screenshots'; // the user's own folder; where the Screenshot tile saves

  function injectCss() {
    if (document.getElementById('fm-css')) return;
    var css =
      '.fm-text{font-family:"Courier New",Courier,monospace;font-size:0.8rem;line-height:1.45;white-space:pre-wrap;word-wrap:break-word;-webkit-user-select:text}' +
      '.fm-info{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:0.6rem}' +
      '.fm-info td{padding:0.35rem 0;vertical-align:top;word-wrap:break-word}' +
      '.fm-info td.fm-k{width:6.5rem;color:#444;font-weight:bold;font-size:0.8rem}' +
      'body.t-ink .fm-info td.fm-k{color:#bbb}';
    var s = document.createElement('style');
    s.id = 'fm-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function extOf(name) {
    var i = name.lastIndexOf('.');
    return i > 0 ? name.slice(i + 1).toLowerCase() : '';
  }
  function join(dir, name) { return dir ? dir + '/' + name : name; }
  function parentOf(path) { var i = path.lastIndexOf('/'); return i > -1 ? path.slice(0, i) : ''; }
  function baseName(path) { var i = path.lastIndexOf('/'); return i > -1 ? path.slice(i + 1) : path; }

  function size(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n < 10240 ? Math.round(n / 102.4) / 10 : Math.round(n / 1024)) + ' KB';
    if (n < 1073741824) return (Math.round(n / 104857.6) / 10) + ' MB';
    return (Math.round(n / 107374182.4) / 10) + ' GB';
  }
  function when(sec) {
    if (!sec) return '';
    var d = KOS.time.of(sec * 1000), now = KOS.time.now();
    if (U.ymd(d) === U.ymd(now)) return 'Today ' + KOS.time.clock(d);
    if (U.ymd(d) === U.ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday ' + KOS.time.clock(d);
    var s = d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
    return d.getFullYear() === now.getFullYear() ? s : s + ' ' + d.getFullYear();
  }
  function whenLong(sec) {
    if (!sec) return '—';
    var d = KOS.time.of(sec * 1000);
    return KOS.time.dateLong(d, true) + ', ' + KOS.time.clock(d);
  }
  function kindOf(e) {
    if (e.dir) return 'Folder';
    var x = extOf(e.name);
    if (BOOK_EXT[x] && x !== 'txt') return 'Book (' + x.toUpperCase() + ')' + (e.locked ? ', locked' : '');
    if (IMAGE_EXT[x]) return 'Image';
    if (x === 'ics') return 'Calendar';
    if (TEXT_EXT[x]) return 'Text (' + x.toUpperCase() + ')';
    return x ? x.toUpperCase() + ' file' : 'File';
  }
  function iconOf(e) {
    if (e.dir) return 'folder';
    var x = extOf(e.name);
    if (BOOK_EXT[x] && x !== 'txt') return 'book';
    if (IMAGE_EXT[x]) return 'image';
    if (x === 'ics') return 'calendar';
    if (CODE_EXT[x]) return 'code';
    if (TEXT_EXT[x]) return 'notes';
    return 'file';
  }
  KOS.files = { size: size, icon: iconOf }; // (js/yours.js)

  function validName(n) { return n && !/[\/\\]/.test(n) && n !== '.' && n !== '..'; }

  KOS.apps.register({
    id: 'files', name: 'Files', icon: 'folder', category: 'tools',
    description: 'Browse and manage your Kindle storage',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var prefs = U.extend({ hidden: false }, db.peek('prefs', {}));
      var version = 0; // bumped on changes so pages below re-list when shown again

      function changed() { version++; }

      var inTrash = { files: 0, bytes: 0 }; // what is in the trash, asked with each folder
      function askTrash(then) {
        KOS.get('/api/fs/trash', function (err, held) {
          if (!err && held && held.files >= 0) inTrash = held;
          if (then) then(err);
        });
      }

      // ------------------------------------------------------------ folder page

      function folderPage(path) {
        var name = path === MINE ? 'Your files' : path ? baseName(path) : 'Files';
        var crumb = '/mnt/us' + (path ? '/' + path : '');
        if (crumb.length > 44) crumb = '…' + crumb.slice(crumb.length - 43);
        var shownVersion = -1, entries = null;

        var p = ui.page({
          title: name, subtitle: crumb,
          actions: [
            { icon: 'plus', label: 'New', onclick: newMenu },
            { icon: 'more', label: 'More', onclick: moreMenu }
          ]
        });

        function load() {
          shownVersion = version;
          if (!entries) {
            ui.soon(ui.clear(p.body), 'folder');
          }
          KOS.get('/api/fs/list?path=' + encodeURIComponent(path) + (prefs.hidden ? '&hidden=1' : ''), function (err, list) {
            if (err) {
              version++; // the folder above looks again
              shownVersion = version;
              entries = null;
              // (the folder is made with the first screenshot)
              ui.clear(p.body).appendChild(path === SHOTS ?
                ui.empty('camera', 'No screenshots yet', 'Swipe down from the top of the screen and tap Screenshot. The pictures are kept here.') :
                ui.empty('folder', 'Can’t open this folder', 'It isn’t there any more, or can’t be read.', { icon: 'refresh', label: 'Try again', onclick: load }));
              return p.refreshPager();
            }
            entries = list || [];
            render();
            askTrash();
          });
        }

        function render() {
          var top = p.scroller.scrollTop, b = ui.clear(p.body);
          var nd = 0, nf = 0, bytes = 0;
          U.each(entries, function (e) { if (e.dir) nd++; else { nf++; bytes += e.size || 0; } });
          var parts = [];
          if (nd) parts.push(nd + (nd === 1 ? ' folder' : ' folders'));
          if (nf) parts.push(nf + (nf === 1 ? ' file' : ' files') + ' (' + size(bytes) + ')');
          p.setTitle(name, parts.join(', ') || 'Empty');
          if (!entries.length) {
            b.appendChild(ui.empty('folder', 'Empty folder', prefs.hidden ? 'Nothing here.' : 'Nothing here. Hidden files are not shown.',
              { icon: 'plus', label: 'New…', onclick: newMenu }));
            return p.refreshPager();
          }
          if (path) b.appendChild(h('div', { cls: 'small muted', style: 'margin-bottom:0.5rem', text: crumb }));
          if (!path) {
            b.appendChild(h('div', { cls: 'list boxed fm-mine' }, ui.row({ icon: 'folder', title: 'Your files', sub: 'What you send here or make here', chevron: true, onclick: function () { ctx.show(folderPage(MINE)); } })));
          }
          ui.longList(p, b, entries.length, function (i) {
            var e = entries[i], sub = [kindOf(e)];
            if (!e.dir) sub.push(size(e.size || 0));
            if (e.modified) sub.push(when(e.modified));
            return ui.row({
              icon: iconOf(e), title: e.name, sub: sub.join('  ·  '),
              end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (ev) {
                ev.stopPropagation();
                actions(e);
              } }),
              endCls: 'narrow',
              onclick: function () { open(e); }
            });
          }, { top: top });
          p.refreshPager();
        }

        // ---- a tap opens it; what KindleOS can't open shows what can be done

        function own(e) { return KOS.reader.can(e); }
        function book(e) { var x = extOf(e.name); return BOOK_EXT[x] && x !== 'txt'; }
        function open(e) {
          var x = extOf(e.name);
          if (e.dir) return ctx.show(folderPage(e.path));
          if (IMAGE_EXT[x]) return imageViewer(e, entries);
          if (x === 'ics') return inCalendar(e);
          if (own(e)) return KOS.reader.open(ctx, e.path, e.name.replace(/\.[^.]+$/, ''), { file: true });
          if (book(e)) return notHere(e);
          if (TEXT_EXT[x]) return textViewer(e);
          actions(e);
        }

        // A calendar file shows among the Calendar's own, and is looked at again when it changes (kernel/calfeeds.go)
        function inCalendar(e) {
          KOS.post('/api/calendar/feeds/file', { path: e.path }, function (err, f) {
            if (err) return ui.alert('Not a calendar', err.message);
            KOS.shell.launch('calendar', null, { stack: true });
            ui.toast('“' + f.name + '” is in the Calendar: ' + f.count + ' upcoming');
          });
        }

        // Where a file of this kind lies among the user's own; "" for what isn't theirs to sort (a locked book
        // is the shop's) or lies there already.
        function mine(e) {
          var x = extOf(e.name);
          if (e.dir || e.kept || e.locked || (e.path + '/').indexOf(MINE + '/') === 0 || /^\./.test(e.path)) return '';
          return IMAGE_EXT[x] ? 'Pictures' : x === 'ics' ? 'Calendars' : x === 'docx' || x === 'pdf' || x === 'rtf' ? 'Documents' : own(e) ? 'Books' : '';
        }
        function toMine(e) {
          var to = MINE + '/' + mine(e);
          KOS.post('/api/fs/rename', { from: e.path, to: to + '/' + e.name }, function (err) {
            if (err) return ui.alert('Couldn’t move it', err.message);
            changed();
            ui.toast('Now in Your files › ' + baseName(to));
            load();
          });
        }

        // ---- item actions

        function actions(e) {
          var x = extOf(e.name);
          ui.sheet(e.name, function (el, close) {
            el.appendChild(h('div', { cls: 'small muted', style: 'margin:-0.15rem 0 0.25rem', text: kindOf(e) + (e.dir ? '' : '  ·  ' + size(e.size || 0)) + '  ·  ' + when(e.modified) }));
            function item(icon, label, fn) {
              el.appendChild(h('button', { cls: 'menu-item hang', html: KOS.icon(icon) + U.esc(label), onclick: function () { close(); fn(); } }));
            }
            if (e.dir) item('folder', 'Open folder', function () { open(e); });
            else if (IMAGE_EXT[x]) item('image', 'View picture', function () { open(e); });
            else if (x === 'ics') { item('calendar', 'Show in the Calendar', function () { open(e); }); item('text', 'View text', function () { textViewer(e); }); }
            else if (book(e)) { if (own(e)) item('book', 'Read', function () { open(e); }); }
            else {
              if (own(e)) item('book', 'Read', function () { open(e); });
              if (TEXT_EXT[x]) item('text', 'View text', function () { textViewer(e); });
            }
            // (the Library sets a text like a book, and keeps the place)
            if (x === 'txt' && !own(e)) item('book', 'Read in the Library', function () { KOS.shell.launch('library', { open: { path: e.path, title: e.name.replace(/\.[^.]+$/, '') } }, { stack: true }); });
            if (!e.dir && BOOK_EXT[x] && KOS.beam.can()) item('send', 'Beam to another Kindle', function () { KOS.beam(ctx, 'book', e.path, e.name); });
            if (mine(e)) item('folder', 'Move to Your files', function () { toMine(e); });
            if (!e.kept) {
              item('edit', 'Rename', function () { rename(e); });
              // (in the Kids profile nothing is deleted for good: kernel/kids.go)
              if (!KOS.kids.on() || !/^\.trash(\/|$)/.test(e.path)) item('trash', 'Delete', function () { remove(e); });
            }
            item('info', 'Info', function () { info(e); });
          });
        }

        // A name already in this folder: the Kindle's rename would replace
        // that file without a word, and a new folder would quietly be the old one.
        function taken(v) {
          // (the Kindle's disk takes A.TXT and a.txt for the same file)
          for (var i = 0; entries && i < entries.length; i++) if (entries[i].name.toLowerCase() === String(v).toLowerCase()) return true;
          return false;
        }

        function named(v) { return String(v || '').replace(/^\s+|\s+$/g, ''); }
        function txt(v) { v = named(v); return v && v.indexOf('.') < 0 ? v + '.txt' : v; }
        // what is wrong with a new name (an empty one just closes the dialog)
        function wrongName(v) { v = named(v); return !v ? '' : unescape(encodeURIComponent(v)).length > 200 ? 'That name is too long' : !validName(v) ? 'Names can’t contain / or \\' : taken(v) ? '“' + v + '” already exists' : ''; }

        function rename(e) {
          ui.prompt('Rename', { value: e.name, ok: 'Rename', check: function (v) { v = named(v); return v.toLowerCase() === e.name.toLowerCase() ? '' : wrongName(v); } }, function (v) {
            v = named(v);
            if (!v || v === e.name) return;
            KOS.post('/api/fs/rename', { from: e.path, to: join(parentOf(e.path), v) }, function (err) {
              if (err) return ui.alert('Rename failed', err.message);
              changed();
              ui.toast('Renamed to ' + v);
              load();
            });
          });
        }

        // once more, in the trash: for good
        function erase(e) {
          ui.confirm('Delete for good?', '“' + e.name + '”' + (e.dir ? ' and everything in it' : '') + ' can’t be brought back.', 'Delete', function () {
            KOS.post('/api/fs/erase', { path: e.path }, function (err) {
              if (err) return ui.alert('Delete failed', err.message);
              changed();
              ui.toast('Deleted for good');
              load();
            });
          }, true);
        }

        function emptyTrash() {
          var held = inTrash;
          if (!held.files) return ui.toast('The trash is empty');
          ui.confirm('Empty the trash?', (held.files === 1 ? 'The file in it' : 'All ' + held.files + ' files in it') + ' (' + size(held.bytes) + ') will be deleted for good.', 'Empty trash', function () {
            KOS.post('/api/fs/erase', { path: '.trash' }, function (err) {
              if (err) return ui.alert('Couldn’t empty the trash', err.message);
              changed();
              ui.toast('Trash emptied: ' + size(held.bytes) + ' free again');
              if (/^\.trash(\/|$)/.test(path)) return KOS.shell.launch('files'); // (this folder is gone)
              load();
            });
          }, true);
        }

        function remove(e) {
          if (/^\.trash\//.test(e.path)) return erase(e);
          if (e.path === '.trash') return askTrash(function (err) { if (err) ui.alert('Delete failed', err.message); else emptyTrash(); });
          ui.confirm('Delete ' + (e.dir ? 'folder' : 'file') + '?',
            '“' + e.name + '”' + (e.dir ? ' and everything in it' : '') + ' will be moved to the .trash folder in your Kindle storage. You can restore it from there (show hidden files). It takes up room until you empty the trash.',
            'Move to trash', function () {
              KOS.post('/api/fs/delete', { path: e.path }, function (err) {
                if (err) return ui.alert('Delete failed', err.message);
                changed();
                ui.toast('Moved to trash');
                load();
              });
            }, true);
        }

        function info(e) {
          ui.sheet('Info', function (el) {
            var t = h('table', { cls: 'fm-info' });
            var tb = h('tbody');
            function line(k, v) { tb.appendChild(h('tr', null, [h('td', { cls: 'fm-k', text: k }), h('td', { html: ui.breaks(v) })])); }
            line('Name', e.name);
            line('Kind', kindOf(e));
            line('Location', '/mnt/us/' + (parentOf(e.path) ? parentOf(e.path) + '/' : ''));
            if (!e.dir) line('Size', size(e.size || 0) + (e.size >= 1024 ? ' (' + e.size + ' bytes)' : ''));
            line('Modified', whenLong(e.modified));
            if (e.kept) line('Kept', 'The Kindle needs it: it can’t be renamed or deleted');
            t.appendChild(tb);
            el.appendChild(t);
          });
        }

        // A book KindleOS doesn't read (locked, or Amazon's own kind): said, and nothing started.
        // (It went to Amazon's reader until 28 Dec 2026, which started all of Amazon's programs.)
        function notHere(e) {
          ui.alert(e.locked ? 'This book is locked' : 'Not a book for KindleOS', e.locked ? 'It has a lock (DRM) or a password, and KindleOS can’t open it.' : 'KindleOS doesn’t read this kind of book.');
        }

        // ---- create

        function newMenu() {
          ui.menu('New', [
            { icon: 'folder', label: 'New folder', onclick: function () {
              ui.prompt('New folder', { placeholder: 'Folder name', ok: 'Create', check: wrongName }, function (v) {
                v = named(v);
                if (!v) return;
                KOS.post('/api/fs/mkdir?path=' + encodeURIComponent(join(path, v)), {}, function (err) {
                  if (err) return ui.alert('Couldn’t create folder', err.message);
                  changed();
                  load();
                });
              });
            } },
            { icon: 'file', label: 'New text file', onclick: function () {
              ui.prompt('New text file', { value: 'Untitled.txt', ok: 'Create', check: function (v) { return wrongName(txt(v)); } }, function (v) {
                v = txt(v);
                if (!v) return;
                KOS.api('POST', '/api/fs/write?path=' + encodeURIComponent(join(path, v)), '', function (err) {
                  if (err) return ui.alert('Couldn’t create file', err.message);
                  changed();
                  ui.toast('Created ' + v);
                  load();
                }, { raw: true });
              });
            } }
          ]);
        }

        function moreMenu() {
          ui.menu(name, [
            { icon: 'file', label: prefs.hidden ? 'Hide hidden files' : 'Show hidden files', onclick: function () {
              prefs.hidden = !prefs.hidden;
              db.put('prefs', prefs);
              changed();
              load();
            } },
            { icon: 'refresh', label: 'Refresh', onclick: load },
            path !== SHOTS && { icon: 'camera', label: 'Screenshots', onclick: function () { ctx.show(folderPage(SHOTS)); } },
            path && { icon: 'home', label: 'Go to /mnt/us', onclick: function () { KOS.shell.launch('files'); } },
            inTrash.files > 0 && !KOS.kids.on() && { icon: 'trash', label: 'Empty trash', sub: size(inTrash.bytes), onclick: emptyTrash }
          ]);
        }

        p.onShow = function () { if (shownVersion !== version) load(); };
        load();
        return p;
      }

      // ------------------------------------------------------------ picture viewer

      // One picture at a time, fitted to the width; Previous / Next walk the
      // other pictures in the same folder (newest screenshots last).
      function imageViewer(start, siblings) {
        var pics = [];
        U.each(siblings || [start], function (x) { if (!x.dir && IMAGE_EXT[extOf(x.name)]) pics.push(x); });
        var at = 0;
        for (var j = 0; j < pics.length; j++) if (pics[j].path === start.path) at = j;
        var vp = ui.pictures({
          list: pics, at: at,
          title: function (e) { return e.name; },
          sub: function (e) { return size(e.size || 0); },
          src: function (e) { return KOS.url('/api/fs/read?path=' + encodeURIComponent(e.path) + '&v=' + (e.modified || 0)); },
          actions: [
            { icon: 'trash', label: 'Delete', onclick: function () { removePic(); } },
            { icon: 'info', label: 'Info', onclick: function () { infoPic(); } }
          ]
        });
        function removePic() {
          var e = vp.now();
          ui.confirm('Delete picture?', '“' + e.name + '” will be moved to the .trash folder in your Kindle storage.', 'Move to trash', function () {
            KOS.post('/api/fs/delete', { path: e.path }, function (err) {
              if (err) return ui.alert('Delete failed', err.message);
              changed();
              ui.toast('Moved to trash');
              pics.splice(pics.indexOf(e), 1);
              if (!pics.length) return ctx.back();
              vp.redraw();
            });
          }, true);
        }
        function infoPic() {
          var e = vp.now();
          ui.sheet('Info', function (el) {
            var t = h('table', { cls: 'fm-info' });
            var tb = h('tbody');
            function line(k, v) { tb.appendChild(h('tr', null, [h('td', { cls: 'fm-k', text: k }), h('td', { html: ui.breaks(v) })])); }
            line('Name', e.name);
            line('Size', size(e.size || 0));
            if (vp.img.naturalWidth) line('Pixels', vp.img.naturalWidth + ' × ' + vp.img.naturalHeight);
            line('Location', '/mnt/us/' + (parentOf(e.path) ? parentOf(e.path) + '/' : ''));
            line('Modified', whenLong(e.modified));
            t.appendChild(tb);
            el.appendChild(t);
          });
        }
        ctx.show(vp);
      }

      // ------------------------------------------------------------ text viewer

      function textViewer(e) {
        var vp = ui.page({ title: e.name, whole: true, subtitle: 'Read only  ·  ' + size(e.size || 0) });
        var pre = h('div', { cls: 'fm-text', text: 'Loading…' });
        ui.words(vp.body.appendChild(pre), { page: vp, from: e.name });
        KOS.get('/api/fs/read?limit=' + MAX_VIEW + '&path=' + encodeURIComponent(e.path), function (err, data) {
          if (err) {
            ui.clear(vp.body).appendChild(ui.empty('file', 'Couldn’t read file', ui.whole(err.message)));
            return vp.refreshPager();
          }
          var s = String(data === null || data === undefined ? '' : data), cut = (e.size || 0) > MAX_VIEW;
          if (extOf(e.name) === 'json' && !cut) {
            try { s = JSON.stringify(JSON.parse(s), null, 2); } catch (x) {}
          }
          if (!s) {
            ui.clear(vp.body).appendChild(ui.empty('file', 'This file is empty', ''));
            return vp.refreshPager();
          }
          pre.textContent = s;
          if (cut) vp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1rem', text: 'Showing the first ' + size(MAX_VIEW) + ' only.' }));
          vp.refreshPager();
        }, { text: true, timeout: 60000 });
        ctx.show(vp);
      }

      // one file, from another page (js/yours.js), with what lies beside it: Back returns there
      var one = ctx.params.file, x = one && extOf(one.name);
      if (one && IMAGE_EXT[x]) imageViewer(one, ctx.params.beside);
      else if (one && TEXT_EXT[x]) textViewer(one);
      else ctx.show(folderPage(one ? parentOf(one.path) : ctx.params.path || ''));
    }
  });
})(window.KOS);

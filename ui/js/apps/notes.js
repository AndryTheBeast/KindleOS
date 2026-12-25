/*
 * Notes — opened to read (Markdown, boxes to tick, links); the pencil writes.
 * Checklists, [[links]] between
 * notes and sketch pages.
 * The Home widget reads the same storage (kv notes/items).
 *
 * note: { id, title, body, pinned, tags: [], created, updated }   (times in ms)
 *
 * Links: "[[Groceries]]" in a body links to the note whose title is
 * Groceries (case doesn't matter). Nothing else is stored: what links where
 * is read from the bodies, so it can't go out of step. When a note is renamed,
 * the links to it are rewritten as its editor closes.
 * Sketch pages are sketches (kv sketch/items) with note: <note id>.
 *
 * The editor autosaves when a field loses focus and at most every 5 s while
 * typing — never on each keystroke (every save is a kernel write).
 *
 * ctx.params: { id } opens that note (Find, the Home widget); only: true
 * skips the list (Sketch opens a page's note on top of itself).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var AUTOSAVE_MS = 5000;
  // "- [ ] task" / "* [x] done": prefix, mark, gap, text
  var CHECK_RE = /^(\s*[-*+]\s+)\[( |x|X)\](\s?)(.*)$/;
  // [[Title]]: up to 80 characters, no brackets or line breaks inside
  var LINK_SRC = '\\[\\[([^\\[\\]\\n]{1,80})\\]\\]';

  function injectCss() {
    if (document.getElementById('nts-css')) return;
    var css =
      '.nts-edit { position: absolute; left: 0; top: 0; right: 0; bottom: 0; }' +
      '.nts-th { position: absolute; left: 1.1rem; right: 1.1rem; top: 0.9rem; }' +
      '.nts-th .input { font-size: 1.15rem; font-weight: bold; }' +
      '.nts-tw { position: absolute; left: 1.1rem; right: 1.1rem; top: 4.8rem; bottom: 1.15rem; }' +
      '.nts-tw textarea { width: 100%; height: 100%; font-size: 1rem; line-height: 1.45; }' +
      '.nts-tw .nts-end { display: none; height: 1.15rem; } .nts-tw textarea.grown + .nts-end { display: block; }' + // the air under a long one
      // large text and the keyboard: the room goes to the writing (Link and Sketch are in the menu too)
      'body.big-text.kb-on .nts-foot { display: none; }' +
      'body.big-text.kb-on .with-foot.nts-sc { bottom: 0; }' +
      'body.big-text.kb-on .nts-tw { top: 4.4rem; bottom: 0.6rem; }' +
      '.nts-ck { display: table; width: 100%; table-layout: fixed; padding: 0.3rem 0; }' +
      '.nts-ck > span { display: table-cell; vertical-align: middle; }' +
      '.nts-ck .nts-cb { width: 2.4rem; }' +
      'body.a-big .nts-ck .nts-cb { width: 2.8rem; }' + // (as much larger as the box)
      '.nts-ck.on .nts-ct { text-decoration: line-through; color: #767676; }' +
      '.nts-tags { margin-bottom: 0.8rem; }' +
      // a checklist keeps a paragraph's gap (0.6rem) from the text around it
      '.md + .nts-ck, .nts-ck + .md { margin-top: 0.6rem; }' +
      // a link reads as text with a solid underline; one to a note that
      // doesn't exist yet has a dashed one
      '.nts-wl { font-weight: bold; border-bottom: 2px solid #000; }' +
      '.nts-wl.missing { font-weight: normal; border-bottom-style: dashed; }' +
      // the outer buttons line up with the page margins (0.85 + 0.25 = 1.1rem)
      '.nts-foot { padding: 0 0.85rem; }' +
      '.nts-foot > div { padding: 0 0.25rem; }' +
      '.nts-foot .btn { width: 100%; padding-left: 0; padding-right: 0; }' +
      'body.big-text.f-mono .nts-foot .btn { font-size: 0.85rem; }' + // ("Checklist" stood 4 px from its frame)
      'body.big-text .nts-foot .btn .ic { display: none; }' + // three words side by side: the words say it
      // a version in History: the text as it was, wrapped, in the note's size
      '.nts-ver { white-space: pre-wrap; word-wrap: break-word; line-height: 1.45; }' +
      '.nts-ver-t { font-size: 1.15rem; font-weight: bold; margin-bottom: 0.6rem; }' +
      'body.t-ink .nts-wl { border-bottom-color: #fff; }';
    var s = document.createElement('style');
    s.id = 'nts-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function lower(s) { return trim(s).toLowerCase(); }

  // First meaningful line of text, without Markdown markers.
  function firstLine(body, skip) {
    var lines = String(body || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var l = trim(lines[i].replace(/^\s*(#+\s*|[-*+]\s+(\[[ xX]\]\s*)?|>\s*|\d+[.)]\s+)/, '').replace(new RegExp(LINK_SRC, 'g'), '$1'));
      if (l && l !== skip) return l;
    }
    return '';
  }
  function displayTitle(n) { return n.title || firstLine(n.body).slice(0, 60) || 'Untitled'; }

  // ---- links (shared with Find through KOS.noteLinks)

  // The titles a body links to, in order, each once.
  function linksIn(body) {
    var re = new RegExp(LINK_SRC, 'g'), out = [], seen = {}, m;
    while ((m = re.exec(String(body || '')))) {
      var t = trim(m[1]), k = t.toLowerCase();
      if (t && !seen[k]) { seen[k] = 1; out.push(t); }
    }
    return out;
  }
  function byTitle(items, t, exceptId) {
    var k = lower(t);
    if (!k) return null;
    for (var i = 0; i < items.length; i++) if (items[i].id !== exceptId && lower(displayTitle(items[i])) === k) return items[i];
    return null;
  }
  // A line as plain text: no list or heading markers, links as their titles.
  function plainLine(l) {
    return trim(String(l).replace(/^\s*([-*+]\s+(\[[ xX]\]\s*)?|#+\s*|>\s*)/, '').replace(new RegExp(LINK_SRC, 'g'), '$1'));
  }
  // Notes that link to n, each with the line the link is on.
  function backlinks(items, n) {
    var k = lower(displayTitle(n)), out = [];
    if (!k || k === 'untitled') return out;
    U.each(items, function (o) {
      if (o.id === n.id) return;
      var lines = String(o.body || '').split('\n');
      for (var i = 0; i < lines.length; i++) {
        var ls = linksIn(lines[i]);
        for (var j = 0; j < ls.length; j++) {
          if (ls[j].toLowerCase() === k) { out.push({ note: o, line: plainLine(lines[i]) }); return; }
        }
      }
    });
    return out;
  }
  // Rewrites [[old]] (any case) to [[new]] in every other note; returns how many changed.
  function renameLinks(items, oldTitle, newTitle, exceptId) {
    var k = lower(oldTitle), count = 0;
    if (!k || !trim(newTitle)) return 0;
    U.each(items, function (o) {
      if (o.id === exceptId) return;
      var changed = false;
      var b = String(o.body || '').replace(new RegExp(LINK_SRC, 'g'), function (all, t) {
        if (lower(t) !== k) return all;
        changed = true;
        return '[[' + trim(newTitle) + ']]';
      });
      if (changed) { o.body = b; o.updated = Date.now(); count++; }
    });
    return count;
  }
  function sketchesFor(noteId) {
    var list = KOS.kv('sketch').peek('items', []), out = [];
    U.each(list, function (s) { if (s.note === noteId) out.push(s); });
    out.sort(function (a, b) { return (a.created || a.updated || 0) - (b.created || b.updated || 0); });
    return out;
  }
  KOS.noteLinks = { linksIn: linksIn, byTitle: byTitle, backlinks: backlinks, renameLinks: renameLinks, displayTitle: displayTitle };

  // Today → time, this year → "3 Feb", older → "3 Feb 2024".
  function dateLabel(ms) {
    if (!ms) return '';
    var d = new Date(ms + KOS.time.offsetMs), now = KOS.time.now();
    if (U.ymd(d) === U.ymd(now)) return KOS.time.clock(d);
    var s = d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
    return d.getFullYear() === now.getFullYear() ? s : s + ' ' + d.getFullYear();
  }

  // Characters that are not allowed in file names on the Kindle's FAT volume.
  function safeName(s) {
    var n = trim(String(s || '').replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ')).replace(/^\.+/, '');
    return n.slice(0, 60) || 'Untitled';
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  KOS.apps.register({
    id: 'notes', name: 'Notes', icon: 'notes', category: 'essentials',
    description: 'Notes, checklists, links between notes and sketch pages',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var items = db.peek('items', []);

      var p = ui.page({
        title: 'Notes',
        actions: [{ icon: 'plus', label: 'New note', onclick: function () { openNote(null); } }]
      });
      var q = ui.input('', 'Search notes');
      p.body.appendChild(ui.searchField(q));
      p.body.appendChild(h('div', { cls: 'sp' }));
      var listBox = h('div');
      p.body.appendChild(listBox);
      q.addEventListener('keyup', U.debounce(renderList, 350), false);

      function save() { db.put('items', items); }
      function byId(id) {
        for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
        return null;
      }

      // ---------------------------------------------------------- history
      // Each time a note's editor closes, the note as it is then is kept
      // (kv notes/hist-<id>, the last 20, oldest first), unless it's the same
      // as the last one kept. Opening a note with no history keeps it as it
      // was first, so the first round of edits can be undone too.
      var HIST_MAX = 20;
      function history(id) { return db.peek('hist-' + id, []) || []; }
      function snapshot(n) {
        if (!n || !n.id) return;
        var l = history(n.id), last = l[l.length - 1];
        if (last && last.title === (n.title || '') && last.body === (n.body || '')) return;
        l.push({ at: n.updated || Date.now(), title: n.title || '', body: n.body || '' });
        db.put('hist-' + n.id, l.slice(-HIST_MAX));
      }
      // "Today, 14:05", "Yesterday, 09:10", "3 Dec, 18:00"
      function whenLabel(ms) {
        var d = new Date(ms + KOS.time.offsetMs), now = KOS.time.now();
        var yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        var day = U.ymd(d) === U.ymd(now) ? 'Today' : U.ymd(d) === U.ymd(yest) ? 'Yesterday' : dateLabel(ms);
        return day + ', ' + KOS.time.clock(d);
      }
      function words(s) { var m = String(s || '').match(/\S+/g); return m ? m.length : 0; }

      // ---------------------------------------------------------- list

      function matches(n, term) {
        if (!term) return true;
        var hay = (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase();
        return hay.indexOf(term) > -1;
      }

      function renderList() {
        var b = ui.clear(listBox);
        var term = trim(q.value).toLowerCase().replace(/^#/, '');
        var list = items.filter(function (n) { return matches(n, term); });
        list.sort(function (a, b2) {
          if (!!a.pinned !== !!b2.pinned) return a.pinned ? -1 : 1;
          return (b2.updated || 0) - (a.updated || 0);
        });
        p.setTitle('Notes', items.length ? items.length + (items.length === 1 ? ' note' : ' notes') : '');

        if (!list.length) {
          b.appendChild(items.length
            ? ui.empty('search', 'No matches', 'Nothing contains “' + trim(q.value) + '”.')
            : ui.empty('notes', 'No notes yet', 'Jot something down. Your latest note also shows on the Home widget.',
              { icon: 'plus', label: 'New note', onclick: function () { openNote(null); } }));
          KOS.bin.foot('notes', b);
          p.refreshPager();
          return;
        }
        var pinned = list.filter(function (n) { return n.pinned; });
        var rest = list.filter(function (n) { return !n.pinned; });
        if (pinned.length) {
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Pinned' }));
          b.appendChild(section(pinned));
          if (rest.length) b.appendChild(h('div', { cls: 'caps section-title', text: 'Notes' }));
        }
        if (rest.length) b.appendChild(section(rest));
        KOS.bin.foot('notes', b);
        p.refreshPager();
      }

      function section(list) {
        var ul = h('div', { cls: 'list' });
        U.each(list, function (n) {
          var t = displayTitle(n);
          var sub = firstLine(n.body, t);
          var sk = sketchesFor(n.id).length;
          if (sk) sub = plural(sk, 'sketch page', 'sketch pages') + (sub ? '  ·  ' + sub : '');
          if (n.tags && n.tags.length) sub = '#' + n.tags.join(' #') + (sub ? '  ·  ' + sub : '');
          ul.appendChild(ui.row({
            icon: n.pinned ? 'pin' : 'notes', title: t, sub: sub || 'No additional text',
            end: dateLabel(n.updated), onclick: function () { openNote(n); }
          }));
        });
        return ul;
      }

      // ---------------------------------------------------------- link picker

      // A sheet to pick a note: a search field and the best matches. Picking
      // a title that has no note yet is allowed (the link shows dashed).
      function pickNote(exceptId, cb) {
        ui.sheet('Link to a note', function (el, close) {
          var input = ui.input('', 'Search, or a new title');
          var results = h('div', { cls: 'list' });
          el.appendChild(ui.searchField(input));
          el.appendChild(results);
          function choose(t) { close(); cb(t); }
          function render() {
            var term = lower(input.value), shown = 0, exact = false;
            ui.clear(results);
            var list = items.filter(function (n) { return n.id !== exceptId && (!term || lower(displayTitle(n)).indexOf(term) > -1); });
            list.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
            U.each(list, function (n) {
              if (shown >= 5) return;
              var t = displayTitle(n);
              if (lower(t) === term) exact = true;
              shown++;
              results.appendChild(ui.row({ icon: 'notes', title: t, sub: firstLine(n.body, t) || dateLabel(n.updated), onclick: function () { choose(t); } }));
            });
            if (term && !exact) {
              var mk = ui.row({ icon: 'plus', title: trim(input.value), sub: 'A new note: link it now, write it later', onclick: function () { choose(trim(input.value)); } });
              mk.setAttribute('aria-label', 'New note: ' + trim(input.value));
              results.appendChild(mk);
            }
            if (!results.firstChild) results.appendChild(h('p', { cls: 'muted', style: 'padding:0.8rem 0', text: 'No other notes yet. Type a title to link a note you will write later.' }));
          }
          input.addEventListener('keyup', U.debounce(render, 250), false);
          input.addEventListener('keydown', function (e) { if (e.keyCode === 13 && trim(input.value)) choose(trim(input.value)); }, false);
          render();
          setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
        }, { field: true });
      }

      // ---------------------------------------------------------- links page

      function linksPage(note, onOpen) {
        var lp = ui.page({ title: 'Links', subtitle: displayTitle(note), name: true });
        function render() {
          var b = ui.clear(lp.body);
          var cur = byId(note.id) || note;
          var outs = linksIn(cur.body), ins = backlinks(items, cur), sks = sketchesFor(cur.id);
          if (!outs.length && !ins.length && !sks.length) {
            b.appendChild(ui.empty('link', 'No links yet', 'Type [[ in a note to link another note. Notes that link here and this note’s sketch pages show up here too.',
              { icon: 'sketch', label: 'Add a sketch page', onclick: function () { addSketch(cur); } }));
            lp.refreshPager();
            return;
          }
          if (outs.length) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'This note links to' }));
            b.appendChild(linkRows(outs, cur));
          }
          if (ins.length) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'Linked from' }));
            var ul = h('div', { cls: 'list' });
            U.each(ins, function (bl) {
              ul.appendChild(ui.row({ icon: 'notes', title: displayTitle(bl.note), sub: bl.line, chevron: true, onclick: function () { onOpen(bl.note); } }));
            });
            b.appendChild(ul);
          }
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Sketch pages' }));
          if (sks.length) b.appendChild(sketchRows(sks));
          b.appendChild(h('button', { cls: 'btn block', html: KOS.icon('sketch') + 'Add a sketch page', onclick: function () { addSketch(cur); } }));
          lp.refreshPager();
        }
        lp.onShow = render;
        render();
        ctx.show(lp);
        KOS.kv('sketch').get('items', function () { render(); }, []);
      }

      // Rows for the titles a note links to: existing notes open, missing ones offer to be written.
      function linkRows(titles, from) {
        var ul = h('div', { cls: 'list' });
        U.each(titles, function (t) {
          var n = byTitle(items, t, from.id);
          ul.appendChild(n
            ? ui.row({ icon: 'notes', title: displayTitle(n), sub: firstLine(n.body, displayTitle(n)) || 'No additional text', chevron: true, onclick: function () { openNote(n); } })
            : ui.row({ icon: 'plus', title: t, sub: 'Not written yet. Tap to write it.', onclick: function () { openNote(null, t); } }));
        });
        return ul;
      }

      function sketchRows(sks) {
        var ul = h('div', { cls: 'list sk-gallery' });
        U.each(sks, function (s) {
          var img = h('img', { cls: 'sk-thumb', alt: '' });
          var th = KOS.kv('sketch').peek('thumb-' + s.id);
          if (th) img.src = th;
          else KOS.kv('sketch').get('thumb-' + s.id, function (e, v) { if (v) img.src = v; });
          ul.appendChild(ui.row({
            left: img, title: s.title || 'Untitled', sub: dateLabel(s.updated) + '  ·  ' + plural((s.strokes || []).length, 'stroke', 'strokes'),
            chevron: true, onclick: function () { KOS.shell.launch('sketch', { open: s.id, only: true }, { stack: true }); }
          }));
        });
        return ul;
      }

      function addSketch(n) {
        var t = displayTitle(n), count = sketchesFor(n.id).length;
        KOS.shell.launch('sketch', { attach: { note: n.id, title: count ? t + ' (' + (count + 1) + ')' : t }, only: true }, { stack: true });
      }

      // ---------------------------------------------------------- editor

      function openNote(n, newTitle) {
        var isNew = !n;
        var note = n ? U.clone(n) : { id: U.uid(), title: newTitle || '', body: '', pinned: false, tags: [], created: Date.now(), updated: Date.now() };
        if (!note.tags) note.tags = [];
        var stored = !isNew;      // is the note in items yet?
        var savedTitle = n ? note.title : '', savedBody = note.body || '';
        var openedAs = n ? displayTitle(n) : '';   // links to this title follow a rename
        // a note opens to be read; a new or empty one to be written
        var saveTimer = null, preview = !isNew && !!trim(note.body), deleted = false;

        if (stored && !history(note.id).length) snapshot(note);
        var ep = ui.page({ title: isNew ? 'New note' : 'Note', subtitle: isNew ? '' : 'Edited ' + dateLabel(note.updated), padded: false });
        var title = h('input', { cls: 'input', type: 'text', placeholder: 'Title' });
        title.value = note.title;
        var text = ui.grows(h('textarea', { cls: 'input', placeholder: 'Start writing…' }));
        text.value = note.body || '';
        var editBox = h('div', { cls: 'nts-edit' }, [h('div', { cls: 'nts-th' }, title), h('div', { cls: 'nts-tw' }, [text, h('div', { cls: 'nts-end' })])]);
        var previewBox = ui.words(h('div', { cls: 'pad hidden' }), { from: function () { return trim(title.value); } });
        ep.body.appendChild(editBox);
        ep.body.appendChild(previewBox);

        // Under the writing: a line to tick, a link, a drawing.
        var foot = h('div', { cls: 'foot nts-foot' }, [
          h('div', {}, h('button', { cls: 'btn', html: KOS.icon('todo') + 'Checklist', onclick: checklist })),
          h('div', {}, h('button', { cls: 'btn', html: KOS.icon('link') + 'Link', onclick: function () { insertLink(true); } })),
          h('div', {}, h('button', { cls: 'btn', html: KOS.icon('sketch') + 'Sketch', onclick: function () { flush(true); addSketch(current()); } }))
        ]);
        ep.el.appendChild(foot);
        U.addClass(ep.scroller, 'with-foot nts-sc');

        function current() { return byId(note.id) || note; }
        // Open another note on top of this one, after saving this one.
        function go(n2, t) { flush(); openNote(n2, t); }
        // the notes it links to or is linked from, and its sketch pages
        function linkCount() {
          var cur = { id: note.id, title: trim(title.value), body: text.value };
          var seen = {}, n2 = sketchesFor(note.id).length;
          U.each(linksIn(cur.body), function (t) { var o = byTitle(items, t, note.id); seen[o ? 'i' + o.id : 't' + t.toLowerCase()] = 1; });
          U.each(backlinks(items, cur), function (bl) { seen['i' + bl.note.id] = 1; });
          for (var k in seen) if (seen.hasOwnProperty(k)) n2++;
          return n2;
        }
        function layout() {
          U.toggleClass(editBox, 'hidden', preview);
          U.toggleClass(previewBox, 'hidden', !preview);
          U.toggleClass(foot, 'hidden', preview);
          U.toggleClass(ep.scroller, 'with-foot', !preview);
          text.fit();
        }

        function setActions() {
          ep.setActions([
            preview ? { icon: 'edit', label: 'Write', onclick: togglePreview } : { icon: 'check', label: 'Done', onclick: togglePreview },
            { icon: 'pin', label: 'Pin', on: note.pinned, onclick: togglePin },
            { icon: 'more', label: 'More', onclick: moreMenu }
          ]);
        }

        // Writes the note if anything changed (or force). Empty new notes are
        // not kept, unless forced (a sketch page needs a note to belong to).
        function flush(force) {
          clearTimeout(saveTimer);
          saveTimer = null;
          if (deleted) return;
          var t = trim(title.value), b = text.value;
          if (!force && t === savedTitle && b === savedBody) return;
          if (!stored && !t && !trim(b) && !force) return;
          note.title = t || firstLine(b).slice(0, 60);
          note.body = b;
          note.updated = Date.now();
          savedTitle = t; savedBody = b;
          var found = false;
          for (var i = 0; i < items.length; i++) if (items[i].id === note.id) { items[i] = U.clone(note); found = true; }
          if (!found) items.unshift(U.clone(note));
          stored = true;
          save();
          ep.setTitle('Note', 'Saved ' + KOS.time.clock());
        }
        function flushNow() { flush(); }
        // Throttled: the first change starts a 5 s countdown, later ones ride on it.
        function changed() { text.fit(); if (!saveTimer) saveTimer = setTimeout(flushNow, AUTOSAVE_MS); }

        U.each([title, text], function (el) {
          el.addEventListener('input', changed, false);
          el.addEventListener('keyup', changed, false);
          el.addEventListener('blur', flushNow, false);
        });

        // Enter in a list goes on with it: the next box, bullet or number; on
        // an empty one it ends the list.
        var had = text.value.length;
        function goOn() {
          var v = text.value, at = text.selectionStart, more = v.length === had + 1 && v.charAt(at - 1) === '\n';
          had = v.length;
          if (!more) return;
          var from = v.lastIndexOf('\n', at - 2) + 1, m = /^(\s*)([-*+] +\[[ xX]\] ?|[-*+] +|(\d{1,3})([.)]) +)(.*)$/.exec(v.slice(from, at - 1));
          if (!m) return;
          var ins = !trim(m[5]) ? '' : m[1] + (m[3] ? +m[3] + 1 + m[4] + ' ' : m[2].replace(/\[[xX]\] ?/, '[ ] ').replace(/\]$/, '] '));
          text.value = ins ? v.slice(0, at) + ins + v.slice(at) : v.slice(0, from) + v.slice(at);
          text.selectionStart = text.selectionEnd = ins ? at + ins.length : from;
          had = text.value.length;
        }
        // The line with the caret gets a box to tick, or loses it.
        function checklist() {
          var v = text.value, at = document.activeElement === text || text.selectionStart ? text.selectionStart : v.length;
          var from = v.lastIndexOf('\n', at - 1) + 1, to = v.indexOf('\n', from), l = v.slice(from, to < 0 ? v.length : to), m = CHECK_RE.exec(l);
          var now2 = m ? m[4] : '- [ ] ' + l.replace(/^\s*[-*+]\s+/, '');
          text.value = v.slice(0, from) + now2 + v.slice(from + l.length);
          had = text.value.length;
          at = Math.max(from, at + now2.length - l.length);
          try { text.focus(); text.selectionStart = text.selectionEnd = at; } catch (e) {}
          changed();
        }

        // Typing "[[" opens the picker; what you pick completes the link.
        text.addEventListener('input', function () {
          goOn();
          var at = text.selectionStart, v = text.value;
          if (at >= 2 && v.substr(at - 2, 2) === '[[' && v.charAt(at - 3) !== '[' && v.substr(at, 2) !== ']]') insertLink(false);
        }, false);

        // full: insert "[[Title]]" at the caret; otherwise "[[" is typed already.
        function insertLink(full) {
          var at = typeof text.selectionStart === 'number' && document.activeElement === text ? text.selectionStart : text.value.length;
          try { text.blur(); title.blur(); } catch (e) {}
          pickNote(note.id, function (t) {
            var v = text.value, ins = (full ? '[[' : '') + t + ']]';
            if (full && at > 0 && !/\s/.test(v.charAt(at - 1))) ins = ' ' + ins;
            text.value = v.slice(0, at) + ins + v.slice(at);
            had = text.value.length;
            flush();
            try { text.focus(); text.selectionStart = text.selectionEnd = at + ins.length; } catch (e) {}
          });
        }

        // ---- to read: boxes to tick and links to tap

        var linkTitles = [];
        // Markdown with [[links]] as tappable spans. Links are swapped for
        // markers first, so Markdown never sees (or mangles) them.
        function md(src) {
          var s = String(src).replace(new RegExp(LINK_SRC, 'g'), function (all, t) {
            linkTitles.push(trim(t));
            return '\u0001' + (linkTitles.length - 1) + '\u0002';
          });
          return ui.markdown(s).replace(/\u0001(\d+)\u0002/g, function (all, i) {
            var t = linkTitles[+i], ok = byTitle(items, t, note.id);
            return '<span class="nts-wl' + (ok ? '' : ' missing') + '" data-l="' + i + '">' + U.esc(t) + '</span>';
          });
        }

        function renderPreview() {
          var box = ui.clear(previewBox);
          linkTitles = [];
          var t = trim(title.value);
          if (t) box.appendChild(h('h1', { text: t, style: 'margin-bottom:0.6rem' }));
          if (note.tags.length) {
            var tags = h('div', { cls: 'nts-tags chips-cut' });
            U.each(note.tags, function (tg) { tags.appendChild(h('span', { cls: 'chip ghost', text: '#' + tg })); });
            box.appendChild(tags);
          }
          var lines = text.value.split('\n'), chunk = [];
          function flushChunk() {
            if (chunk.length) box.appendChild(h('div', { cls: 'md', html: md(chunk.join('\n')) }));
            chunk = [];
          }
          U.each(lines, function (l, i) {
            var m = CHECK_RE.exec(l);
            if (!m) { chunk.push(l); return; }
            flushChunk();
            box.appendChild(checkItem(i, m));
          });
          flushChunk();
          if (!trim(text.value)) box.appendChild(ui.empty('notes', 'Nothing here yet', '', { icon: 'edit', label: 'Write', onclick: togglePreview }));
          // What this note is connected to, at the end of the page.
          var ins = backlinks(items, current()), sks = sketchesFor(note.id);
          if (ins.length) {
            box.appendChild(h('div', { cls: 'caps section-title', text: 'Linked from' }));
            var ul = h('div', { cls: 'list' });
            U.each(ins, function (bl) {
              ul.appendChild(ui.row({ icon: 'notes', title: displayTitle(bl.note), sub: bl.line, chevron: true, onclick: function () { go(bl.note); } }));
            });
            box.appendChild(ul);
          }
          if (sks.length) {
            box.appendChild(h('div', { cls: 'caps section-title', text: 'Sketch pages' }));
            box.appendChild(sketchRows(sks));
          }
        }

        // Taps on links (also inside checklist rows, which must not toggle).
        previewBox.addEventListener('click', function (e) {
          var el = e.target;
          while (el && el !== previewBox && !(el.className && String(el.className).indexOf('nts-wl') > -1)) el = el.parentNode;
          if (!el || el === previewBox) return;
          e.stopPropagation();
          var t = linkTitles[+el.getAttribute('data-l')], target = byTitle(items, t, note.id);
          if (target) go(target);
          else ui.confirm('Write “' + t + '”?', 'There is no note with this title yet. Start it now; the link works as soon as it is saved.', 'Write it', function () { go(null, t); });
        }, true);

        function checkItem(i, m) {
          var done = m[2] !== ' ';
          var cb = h('span', { cls: 'check' + (done ? ' on' : ''), html: KOS.icon('check') });
          // md() escapes first, so the inline HTML is safe.
          var label = h('span', { cls: 'nts-ct' }, h('span', { cls: 'mid', html: md(m[4]).replace(/^<p>/, '').replace(/<\/p>$/, '') }));
          var row = h('div', { cls: 'nts-ck' + (done ? ' on' : '') }, [h('span', { cls: 'nts-cb' }, cb), label]);
          ui.tap(row, function () {
            var ls = text.value.split('\n'), mm = CHECK_RE.exec(ls[i] || '');
            if (!mm) return;
            done = !done;
            ls[i] = mm[1] + '[' + (done ? 'x' : ' ') + ']' + mm[3] + mm[4];
            text.value = ls.join('\n');
            // Only this row changes on screen.
            U.toggleClass(cb, 'on', done);
            U.toggleClass(row, 'on', done);
            changed();
          });
          return row;
        }

        // To write and back to reading, at the same place in the note.
        function togglePreview() {
          flush();
          var box = ep.scroller, far = box.scrollTop / Math.max(1, box.scrollHeight - box.clientHeight);
          preview = !preview;
          if (preview) {
            try { title.blur(); text.blur(); } catch (e) {}
            renderPreview();
          }
          layout();
          setActions();
          ep.pager.top();
          ep.refreshPager();
          var more = box.scrollHeight - box.clientHeight;
          if (preview || (more > 4 && far < 1)) { if (far > 0) { box.scrollTop = Math.round(far * more); ep.refreshPager(); } } // tap where to write
          else try { text.focus(); text.selectionStart = text.selectionEnd = text.value.length; } catch (e2) {} // on at its end
          KOS.screen.changed(1);
        }

        function togglePin() {
          note.pinned = !note.pinned;
          setActions();
          flush(true);
          ui.toast(note.pinned ? 'Pinned to the top' : 'Unpinned');
        }

        // ---- more actions

        function moreMenu() {
          var n2 = linkCount();
          ui.menu(trim(title.value) || 'Note', [
            !preview && { icon: 'todo', label: 'Checklist', onclick: checklist },
            !preview && { icon: 'link', label: 'Link to a note…', onclick: function () { insertLink(true); } },
            { icon: 'link', label: 'Links and sketch pages' + (n2 ? '\u00A0(' + n2 + ')' : ''), onclick: function () { flush(); linksPage(current(), go); } },
            { icon: 'sketch', label: 'Add a sketch page', onclick: function () { flush(true); addSketch(current()); } },
            { icon: 'tag', label: 'Tags…', onclick: editTags },
            { icon: 'file', label: 'Save as text file', onclick: saveToFile },
            stored && KOS.beam.can() && { icon: 'send', label: 'Beam to another Kindle', onclick: function () { flush(true); var c = current(); KOS.beam(ctx, 'note', c.id, c.title || 'Untitled'); } },
            { icon: 'qr', label: 'Show as QR code', onclick: showQR },
            stored && { icon: 'clock', label: 'History', onclick: function () { flush(); historyPage(); } },
            { icon: 'trash', label: 'Delete note', onclick: confirmDelete }
          ]);
        }

        // Every kept version, newest first; the one that matches the note now
        // is "This version". A version opens read-only, with Restore.
        function historyPage() {
          var hp = ui.page({ title: 'History', subtitle: displayTitle(current()), name: true });
          function draw() {
            var b = ui.clear(hp.body), cur = current(), l = history(note.id).slice().reverse();
            if (!l.length) {
              b.appendChild(ui.empty('clock', 'No versions yet', 'A version is kept each time you close the note.'));
              return hp.refreshPager();
            }
            b.appendChild(h('div', { cls: 'small muted', style: 'margin-bottom:0.7rem', text: 'A version is kept each time you close the note (the last ' + HIST_MAX + ').' }));
            var list = h('div', { cls: 'list' });
            U.each(l, function (v) {
              var same = v.title === (cur.title || '') && v.body === (cur.body || '');
              var n = words(v.body);
              list.appendChild(ui.row({
                icon: same ? 'check' : 'clock', title: whenLabel(v.at),
                sub: (same ? 'This version  ·  ' : '') + n + (n === 1 ? ' word' : ' words') + (v.title ? '  ·  ' + v.title : ''),
                chevron: true, onclick: function () { versionPage(v, same); }
              }));
            });
            b.appendChild(list);
            hp.refreshPager();
          }
          hp.onShow = draw;
          draw();
          ctx.show(hp);
        }
        function versionPage(v, same) {
          var vp = ui.page({ title: 'Version', subtitle: whenLabel(v.at) });
          var box = h('div');
          if (v.title) box.appendChild(h('div', { cls: 'nts-ver-t', text: v.title }));
          box.appendChild(h('div', { cls: 'nts-ver', text: v.body || '' }));
          if (!trim(v.body || '')) box.appendChild(h('div', { cls: 'muted', text: 'This version was empty.' }));
          vp.body.appendChild(box);
          if (!same) {
            vp.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: 'Restore this version', onclick: function () {
              // the note as it is now stays in History, so this can be undone
              snapshot(current());
              title.value = v.title;
              text.value = v.body;
              flush(true);
              snapshot(current());
              had = text.value.length;
              if (preview) renderPreview();
              ctx.back(); // the version
              ctx.back(); // History
              ui.toast('Restored the version from ' + whenLabel(v.at));
            } }));
          } else {
            vp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.6rem', text: 'This is how the note is now.' }));
          }
          ctx.show(vp);
        }

        function editTags() {
          ui.prompt('Tags', { value: note.tags.join(', '), placeholder: 'work, ideas', message: 'Separate tags with commas.' }, function (v) {
            var tags = [];
            U.each(String(v || '').split(/[,\s]+/), function (tg) {
              tg = trim(tg).replace(/^#+/, '');
              if (tg && tags.indexOf(tg) < 0) tags.push(tg);
            });
            note.tags = tags;
            flush(true);
            if (preview) { renderPreview(); ep.refreshPager(); }
          });
        }

        // To a phone: the note (its title, then its text) or one of the links in
        // it, as a QR code (KOS.qrView). A QR code holds about 200 characters.
        function showQR() {
          var t = trim(title.value), body = text.value, links = [], seen = {};
          var whole = t && body.replace(/^\s+/, '').indexOf(t) !== 0 ? t + '\n\n' + body : body;
          whole = trim(whole);
          if (!whole) return ui.need(text, 'Write something first');
          var re = /https?:\/\/[^\s<>"'()\[\]]+/g, m;
          while ((m = re.exec(body)) && links.length < 4) {
            var u = m[0].replace(/[.,;:!?]+$/, '');
            if (!seen[u]) { seen[u] = true; links.push(u); }
          }
          var name = displayTitle({ title: t, body: body });
          function show(what, caption) { KOS.qrView(ctx, { title: 'QR code', sub: name, text: what, caption: caption }); }
          function noteQR() { show(whole, 'Scan with a phone’s camera to take the note'); }
          if (!links.length) return noteQR();
          var opts = [{ icon: 'notes', label: 'The whole note', onclick: noteQR }];
          U.each(links, function (u) {
            opts.push({ icon: 'link', label: u.replace(/^https?:\/\/(www\.)?/, ''), onclick: function () { show(u, u); } });
          });
          ui.menu('Show as QR code', opts);
        }

        function saveToFile() {
          var t = trim(title.value) || firstLine(text.value) || 'Untitled';
          var path = 'documents/Notes/' + safeName(t) + '.txt';
          var content = trim(title.value) ? title.value + '\n\n' + text.value : text.value;
          KOS.api('POST', '/api/fs/write?path=' + encodeURIComponent(path), content, function (err) {
            ui.toast(err ? 'Couldn’t save: ' + err.message : 'Saved to ' + path, 3500);
          }, { raw: true });
        }

        function confirmDelete() {
          var sks = sketchesFor(note.id);
          var msg = displayTitle({ title: trim(title.value), body: text.value });
          if (sks.length) msg += '. ' + (sks.length === 1 ? 'Its sketch page stays' : 'Its ' + sks.length + ' sketch pages stay') + ' in Sketch.';
          msg = msg.replace(/\.?$/, '.') + ' You can put it back from Recently deleted for 30 days.';
          ui.confirm('Delete note?', msg, 'Delete', function () {
            deleted = true;
            clearTimeout(saveTimer);
            var kept = items.filter(function (x) { return x.id === note.id; })[0];
            if (kept) KOS.bin.put('notes', kept, displayTitle(kept));
            items = items.filter(function (x) { return x.id !== note.id; });
            save();
            // its sketch pages become ordinary sketches
            if (sks.length) {
              var all = KOS.kv('sketch').peek('items', []);
              U.each(all, function (s) { if (s.note === note.id) delete s.note; });
              KOS.kv('sketch').put('items', all);
            }
            ctx.back();
          }, true);
        }

        // Renamed? Point the links to the old title at the new one.
        function followRename() {
          if (deleted || !stored) return;
          var now = displayTitle(current());
          if (!openedAs || openedAs === 'Untitled' || lower(now) === lower(openedAs)) return;
          if (byTitle(items, openedAs, note.id)) return;   // another note still has the old title
          var n2 = renameLinks(items, openedAs, now, note.id);
          openedAs = now;
          if (n2) { save(); ui.toast('Updated the links in ' + plural(n2, 'note', 'notes')); }
        }

        ep.onClose = function () { flush(); clearTimeout(saveTimer); followRename(); if (stored && !deleted) snapshot(current()); };
        // Back from a linked note or a sketch: what links here may have changed.
        ep.onShow = function () {
          var cur = byId(note.id);
          if (cur && cur.body !== text.value && cur.updated > note.updated) {
            // another editor (a rename elsewhere) changed this note's links
            text.value = cur.body; had = cur.body.length; savedBody = cur.body; note.body = cur.body; note.updated = cur.updated;
          }
          if (preview) { renderPreview(); ep.refreshPager(); }
        };

        if (preview) renderPreview();
        setActions();
        layout();
        ctx.show(ep);
        if (isNew && !newTitle) setTimeout(function () { try { title.focus(); } catch (e) {} }, 100);
        else if (isNew) setTimeout(function () { try { text.focus(); } catch (e) {} }, 100);
        // Sketch pages are another app's data: fetch the latest once.
        KOS.kv('sketch').get('items', function () { if (preview && sketchesFor(note.id).length) renderPreview(); }, []);
      }

      // The list redraws when an editor closes (Back pops to it).
      // back from Recently deleted (or a note): the list as stored now
      p.onShow = function () { KOS.bin.merge(items, db.peek('items', [])); renderList(); }; // (it always redrew here)
      // { id } opens that note over the list; with only: true (from Sketch)
      // the list is skipped, so Back returns to where you came from.
      var want = ctx.params && ctx.params.id;
      if (!(want && byId(want) && ctx.params.only)) { renderList(); ctx.show(p); }
      if (want && byId(want)) openNote(byId(want));
      else if (want) ui.toast('That note was deleted');
      // Refresh from the kernel in case another device/app changed it.
      db.get('items', function (err, v) {
        if (v && JSON.stringify(v) !== JSON.stringify(items)) { items = v; renderList(); }
      }, []);
      KOS.kv('sketch').get('items', function () { renderList(); }, []);
    }
  });
})(window.KOS);

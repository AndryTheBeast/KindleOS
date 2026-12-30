/*
 * Sketch — finger drawing on a full-page canvas, tuned for E-Ink:
 * segments are drawn directly as the finger moves (no full redraws while
 * drawing), undo/redo replays the stroke list, nothing ever animates.
 *
 * storage (kv sketch):
 *   items        [{ id, title, created, updated, paper, week?, w, h, strokes, note? }]
 *                note: the id of the note this is a sketch page of (see Notes)
 *                paper: blank | lines | grid | dots | check | cornell | week | music
 *                week: the first day (YYYY-MM-DD) of a week planner's week
 *
 * A paper is drawn on its own canvas under the strokes, so the eraser never
 * takes it away; paperShapes() describes it once, for the screen, the
 * thumbnail and the SVG export alike.
 *   thumb-<id>   small PNG data URL for the gallery
 *   prefs        { tool, size, color, paper }
 *
 * stroke: { t: 'p'|'m'|'e' (pen, marker, eraser), c: 0..2 (ink), s: 0..2 (size), p: [x0,y0,x1,y1,...] ints }
 *
 * ctx.params: { open: id } opens that sketch; { attach: { note, title } } starts
 * a sketch page for a note. With only: true (from Notes) the gallery is
 * skipped, so Back returns to where you came from.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var INKS = ['#000000', '#777777', '#ffffff'];
  var INK_NAMES = ['Black', 'Gray', 'White'];
  var WIDTHS = { p: [2, 4, 8], m: [10, 16, 26], e: [16, 32, 56] };
  var PAPERS = ['blank', 'lines', 'grid', 'dots', 'check', 'cornell', 'week', 'music'];
  var PAPER_ICONS = { blank: 'file', lines: 'menu', grid: 'grid', dots: 'dots', check: 'todo', cornell: 'notes', week: 'calendar', music: 'music' };
  var PAPER_NAMES = { blank: 'Blank', lines: 'Lined', grid: 'Grid', dots: 'Dot grid', check: 'Checklist', cornell: 'Cornell notes', week: 'Week planner', music: 'Music staff' };
  var GRID = 40, LINE = 48;

  function injectCss() {
    if (document.getElementById('sk-css')) return;
    var css =
      '.sk-wrap{position:absolute;left:0;top:0;right:0;bottom:0;background:#fff;overflow:hidden}' +
      '.sk-wrap canvas{position:absolute;left:0;top:0}' +
      '.sk-tools{white-space:nowrap;font-size:0;text-align:center}' +
      '.sk-grp{display:inline-block;vertical-align:middle;font-size:1rem;padding:0 0.35rem;border-left:1px dotted #777}' +
      '.sk-grp:first-child{border-left:0}' +
      '.sk-tools .btn-ic{width:2.35rem;height:2.35rem;line-height:2.35rem;border-radius:0.4rem}' +
      '.sk-tools .btn-ic .ic{width:1.3rem;height:1.3rem}' +
      '.sk-sw{position:relative;display:inline-block;vertical-align:middle;width:2.35rem;height:2.35rem;line-height:2.35rem;text-align:center;border:2px solid transparent;border-radius:0.4rem}' +
      '.sk-sw.sk-on{border:2px solid #000}' +
      '.sk-two .sk-tools{white-space:normal}' +
      '.sk-two .sk-grp{white-space:nowrap;border-left:0;margin:0.15rem 0}' +
      '.sk-two .sk-tools .btn-ic,body.a-big .sk-two .sk-tools .btn-ic{width:2.35rem;height:2.35rem;line-height:2.35rem}' +
      '.sk-pen{display:inline-block;vertical-align:middle;background:#000;border-radius:50%}' +
      '.sk-ink{display:inline-block;vertical-align:middle;width:1.35rem;height:1.35rem;border-radius:50%;border:2px solid #000}' +
      'body.t-ink .sk-sw.sk-on{border-color:#fff}' +
      'body.t-ink .sk-pen{background:#fff}' +
      'body.t-ink .sk-ink{border-color:#fff}';
    var s = document.createElement('style');
    s.id = 'sk-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function dateLabel(ms) {
    var d = KOS.time.of(ms), now = KOS.time.now();
    if (U.ymd(d) === U.ymd(now)) return 'Today ' + KOS.time.clock(d);
    var s = d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
    if (d.getFullYear() !== now.getFullYear()) s += ' ' + d.getFullYear();
    return s;
  }

  function widthOf(st) { return (WIDTHS[st.t] || WIDTHS.p)[st.s || 0]; }

  // Draws one stroke onto a 2D context. scale lets thumbnails reuse it.
  // erase: 'cut' (destination-out, transparent ink layer) or 'white'.
  function drawStroke(g, st, scale, erase) {
    var p = st.p;
    if (!p || p.length < 2) return;
    scale = scale || 1;
    g.save();
    if (st.t === 'e') {
      if (erase === 'cut') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.fillStyle = '#000'; }
      else { g.strokeStyle = '#fff'; g.fillStyle = '#fff'; }
    } else {
      g.strokeStyle = INKS[st.c || 0];
      g.fillStyle = INKS[st.c || 0];
    }
    var w = widthOf(st) * scale;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (p.length === 2) {
      g.beginPath();
      g.arc(p[0] * scale, p[1] * scale, w / 2, 0, Math.PI * 2, false);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(p[0] * scale, p[1] * scale);
      for (var i = 2; i < p.length; i += 2) g.lineTo(p[i] * scale, p[i + 1] * scale);
      g.stroke();
    }
    g.restore();
  }

  // The first day of the week that has d in it (Settings › weekStart).
  function weekOf(d) {
    var ws = (+KOS.settings.get('weekStart', 1) || 0) % 7;
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() - ws + 7) % 7));
    return U.ymd(x);
  }

  // A paper as shapes, in the sketch's own coordinates (W × H):
  //   l: lines [x1, y1, x2, y2, colour, width]   r: boxes [x, y, w, h, colour, width]
  //   d: dots [x, y, r, colour]                  t: labels [x, y, text, size, colour]
  function paperShapes(paper, W, H, item) {
    var o = { l: [], r: [], d: [], t: [] }, x, y, i;
    var LABEL = '#666666', RULE = '#aaaaaa', FAINT = '#dddddd';
    if (paper === 'grid') {
      for (x = GRID; x < W; x += GRID) o.l.push([x, 0, x, H, FAINT, 1]);
      for (y = GRID; y < H; y += GRID) o.l.push([0, y, W, y, FAINT, 1]);
    } else if (paper === 'lines') {
      for (y = LINE * 2; y < H; y += LINE) o.l.push([0, y, W, y, RULE, 1]);
    } else if (paper === 'dots') {
      for (y = GRID; y < H; y += GRID) for (x = GRID; x < W; x += GRID) o.d.push([x, y, 1.6, '#888888']);
    } else if (paper === 'check') {
      // a box to tick at the start of each line
      for (y = LINE * 2; y < H; y += LINE) {
        o.l.push([52, y, W, y, RULE, 1]);
        o.r.push([18, y - 30, 20, 20, '#777777', 2]);
      }
    } else if (paper === 'cornell') {
      var head = 72, cue = Math.round(W * 0.3), sum = Math.round(H * 0.8);
      o.l.push([0, head, W, head, RULE, 1], [0, sum, W, sum, RULE, 1], [cue, head, cue, sum, RULE, 1]);
      for (y = head + LINE; y < sum - 8; y += LINE) o.l.push([cue + 1, y, W, y, FAINT, 1]);
      o.t.push([12, 24, 'Topic', 13, LABEL], [12, head + 24, 'Cues', 13, LABEL], [cue + 12, head + 24, 'Notes', 13, LABEL], [12, sum + 24, 'Summary', 13, LABEL]);
    } else if (paper === 'week') {
      var top = 44, rowH = (H - top) / 4, mid = Math.round(W / 2);
      var d0 = U.parseYmd(item && item.week || weekOf(KOS.time.now()));
      var M = KOS.time.MONTHS, D = KOS.time.DAYS;
      o.t.push([12, 28, 'Week of ' + d0.getDate() + ' ' + M[d0.getMonth()] + ' ' + d0.getFullYear(), 15, '#333333']);
      for (i = 0; i < 4; i++) o.l.push([0, Math.round(top + rowH * i), W, Math.round(top + rowH * i), RULE, 1]);
      o.l.push([mid, top, mid, H, RULE, 1]);
      for (i = 0; i < 8; i++) {
        var cx = i % 2 ? mid + 12 : 12, cy = Math.round(top + rowH * Math.floor(i / 2)) + 22;
        if (i === 7) { o.t.push([cx, cy, 'Notes', 13, LABEL]); continue; }
        var dd = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i);
        o.t.push([cx, cy, D[dd.getDay()] + ' ' + dd.getDate(), 13, LABEL]);
      }
    } else if (paper === 'music') {
      // staves of five lines, 10 apart, a staff every 96
      for (y = 56; y + 40 <= H - 16; y += 96) {
        for (i = 0; i < 5; i++) o.l.push([24, y + i * 10, W - 24, y + i * 10, '#777777', 1]);
        o.l.push([24, y, 24, y + 40, '#777777', 1], [W - 24, y, W - 24, y + 40, '#777777', 1]);
      }
    }
    return o;
  }

  // Draws a paper filling w × hgt; scale is the drawing's size over the
  // sketch's (a thumbnail is smaller). 1-pixel lines sit on the pixel grid.
  function drawPaper(g, paper, w, hgt, scale, item) {
    scale = scale || 1;
    var o = paperShapes(paper, w / scale, hgt / scale, item);
    function at(v, lw) { v *= scale; return scale === 1 && lw % 2 === 1 ? Math.floor(v) + 0.5 : v; }
    g.save();
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, hgt);
    U.each(o.l, function (l) {
      g.strokeStyle = l[4];
      g.lineWidth = Math.max(0.5, l[5] * (scale === 1 ? 1 : scale));
      g.beginPath();
      g.moveTo(at(l[0], l[5]), at(l[1], l[5]));
      g.lineTo(at(l[2], l[5]), at(l[3], l[5]));
      g.stroke();
    });
    U.each(o.r, function (r) {
      g.strokeStyle = r[4];
      g.lineWidth = Math.max(0.5, r[5] * scale);
      g.strokeRect(r[0] * scale, r[1] * scale, r[2] * scale, r[3] * scale);
    });
    U.each(o.d, function (d) {
      g.fillStyle = d[3];
      g.beginPath();
      g.arc(d[0] * scale, d[1] * scale, Math.max(0.6, d[2] * scale), 0, Math.PI * 2);
      g.fill();
    });
    U.each(o.t, function (t) {
      g.fillStyle = t[4];
      g.font = 'bold ' + Math.max(4, t[3] * scale) + 'px sans-serif';
      g.fillText(t[2], t[0] * scale, t[1] * scale);
    });
    g.restore();
  }

  function paperSvg(item, w, hgt) {
    var o = paperShapes(item.paper, w, hgt, item), out = [];
    U.each(o.l, function (l) { out.push('<line x1="' + l[0] + '" y1="' + l[1] + '" x2="' + l[2] + '" y2="' + l[3] + '" stroke="' + l[4] + '" stroke-width="' + l[5] + '"/>\n'); });
    U.each(o.r, function (r) { out.push('<rect x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] + '" fill="none" stroke="' + r[4] + '" stroke-width="' + r[5] + '"/>\n'); });
    U.each(o.d, function (d) { out.push('<circle cx="' + d[0] + '" cy="' + d[1] + '" r="' + d[2] + '" fill="' + d[3] + '"/>\n'); });
    U.each(o.t, function (t) { out.push('<text x="' + t[0] + '" y="' + t[1] + '" font-family="sans-serif" font-weight="bold" font-size="' + t[3] + '" fill="' + t[4] + '">' + U.esc(t[2]) + '</text>\n'); });
    return out.join('');
  }
  KOS.sketchPaper = { names: PAPER_NAMES, shapes: paperShapes, svg: paperSvg, weekOf: weekOf }; // for the self-test


  // SVG export, built from the stroke list (eraser strokes paint white).
  function toSvg(item) {
    var w = item.w || 800, hgt = item.h || 1000;
    var out = ['<?xml version="1.0" encoding="UTF-8"?>\n',
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hgt + '" viewBox="0 0 ' + w + ' ' + hgt + '">\n',
      '<title>' + U.esc(item.title || 'Sketch') + '</title>\n',
      '<rect width="100%" height="100%" fill="#ffffff"/>\n', paperSvg(item, w, hgt)];
    U.each(item.strokes || [], function (st) {
      var p = st.p, col = st.t === 'e' ? '#ffffff' : INKS[st.c || 0], sw = widthOf(st);
      if (!p || p.length < 2) return;
      if (p.length === 2) {
        out.push('<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + sw / 2 + '" fill="' + col + '"/>\n');
        return;
      }
      var d = 'M' + p[0] + ' ' + p[1];
      for (var i = 2; i < p.length; i += 2) d += 'L' + p[i] + ' ' + p[i + 1];
      out.push('<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + sw +
        '" stroke-linecap="round" stroke-linejoin="round"/>\n');
    });
    out.push('</svg>\n');
    return out.join('');
  }

  function safeName(s) {
    return String(s || 'Sketch').replace(/[\/\\:*?"<>|]+/g, '-').replace(/^\s+|\s+$/g, '').slice(0, 60) || 'Sketch';
  }

  KOS.apps.register({
    id: 'sketch', name: 'Sketch', icon: 'sketch', category: 'essentials',
    description: 'Draw and doodle with your finger',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var items = db.peek('items', []);
      var prefs = U.extend({ tool: 'p', size: 0, color: 0, paper: 'blank' }, db.peek('prefs', {}));

      var p = ui.page({
        title: 'Sketch',
        actions: [{ icon: 'plus', label: 'New sketch', onclick: function () { openEditor(null); } }]
      });
      // back from Recently deleted (or the editor): the gallery as stored now
      p.onShow = function () { KOS.bin.merge(items, db.peek('items', [])); renderGallery(); };

      var touched = false; // local edits since opening win over the kernel copy
      function saveItems() { touched = true; db.put('items', items); }
      // to Recently deleted, with its thumbnail
      function binSketch(it) {
        var th = db.peek('thumb-' + it.id), extra = null;
        if (th) { extra = {}; extra['thumb-' + it.id] = th; }
        KOS.bin.put('sketch', it, it.title || 'Untitled', extra);
      }
      function byId(id) {
        for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
        return null;
      }
      function noteOf(it) {
        if (!it.note) return null;
        var ns = KOS.kv('notes').peek('items', []);
        for (var i = 0; i < ns.length; i++) if (ns[i].id === it.note) return ns[i];
        return null;
      }
      function strokeCount(it) { var n = it.strokes ? it.strokes.length : 0; return n + (n === 1 ? ' stroke' : ' strokes'); }
      function noteTitle(n) { return KOS.noteLinks ? KOS.noteLinks.displayTitle(n) : (n.title || 'Untitled'); }
      function openNote(n) { KOS.shell.launch('notes', { id: n.id, only: true }, { stack: true }); }

      // ------------------------------------------------------------ gallery

      function renderGallery() {
        var b = ui.clear(p.body);
        p.setTitle('Sketch', items.length ? items.length + (items.length === 1 ? ' drawing' : ' drawings') : '');
        if (!items.length) {
          b.appendChild(ui.empty('sketch', 'No sketches yet', 'Draw with your finger. Sketches are saved here and can be exported as SVG files.',
            { icon: 'plus', label: 'New sketch', onclick: function () { openEditor(null); } }));
          KOS.bin.foot('sketch', b);
          p.refreshPager();
          return;
        }
        var list = items.slice().sort(function (a, c) { return (c.updated || 0) - (a.updated || 0); });
        var ul = h('div', { cls: 'list sk-gallery' });
        U.each(list, function (it) {
          var img = h('img', { cls: 'sk-thumb', alt: '' });
          var thumb = db.peek('thumb-' + it.id);
          if (thumb) img.src = thumb;
          else db.get('thumb-' + it.id, function (err, v) { if (v) img.src = v; });
          var n = noteOf(it);
          ul.appendChild(ui.row({
            left: img, title: it.title || 'Untitled',
            sub: n ? 'In ' + noteTitle(n) + '  ·  ' + dateLabel(it.updated || Date.now())
              : dateLabel(it.updated || Date.now()) + '  ·  ' + strokeCount(it),
            end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (e) {
              e.stopPropagation();
              itemMenu(it);
            } }),
            endCls: 'narrow', onclick: function () { openEditor(it); }
          }));
        });
        b.appendChild(ul);
        KOS.bin.foot('sketch', b);
        p.refreshPager();
      }

      function itemMenu(it) {
        var n = noteOf(it);
        ui.menu(it.title || 'Sketch', [
          n && { icon: 'notes', label: 'Open the note', onclick: function () { openNote(n); } },
          { icon: 'edit', label: 'Rename', onclick: function () {
            ui.prompt('Rename sketch', { value: it.title }, function (v) {
              v = (v || '').replace(/^\s+|\s+$/g, '');
              if (!v) return;
              it.title = v;
              it.updated = Date.now();
              saveItems();
              renderGallery();
            });
          } },
          { icon: 'download', label: 'Export as SVG', onclick: function () { exportSvg(it); } },
          { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete sketch?', '“' + (it.title || 'Untitled') + '” will be deleted. Exported files are kept. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
              binSketch(it);
              items = items.filter(function (x) { return x.id !== it.id; });
              saveItems();
              db.del('thumb-' + it.id);
              renderGallery();
            }, true);
          } }
        ]);
      }

      function exportSvg(it) {
        if (!it.strokes || !it.strokes.length) return ui.toast('Nothing to export yet');
        ui.prompt('Export as SVG', { value: safeName(it.title), message: 'Saved in Your files \u203A Sketches.', ok: 'Export' }, function (name) {
          name = safeName(name);
          var path = KOS.yours.ROOT + '/Sketches/' + name + '.svg';
          KOS.api('POST', '/api/fs/write?path=' + encodeURIComponent(path), toSvg(it), function (err) {
            if (err) ui.alert('Export failed', err.message);
            else ui.toast('Saved ' + name + '.svg');
          }, { raw: true });
        });
      }

      // ------------------------------------------------------------ editor

      function openEditor(existing, attach) {
        var item = existing || {
          id: U.uid(), title: attach ? attach.title : 'Sketch ' + KOS.time.dateShort(), created: Date.now(), updated: Date.now(),
          paper: prefs.paper, w: 0, h: 0, strokes: []
        };
        if (item.paper === 'week' && !item.week) item.week = weekOf(KOS.time.now());
        if (attach) item.note = attach.note;
        var strokes = item.strokes = item.strokes || [];
        var redo = [], cleared = null;
        var dirty = false;
        var paper = item.paper || 'blank';
        var toolBtns = {}, sizeBtns = [], inkBtns = [], paperBtn; // filled by buildTools()

        var ep = ui.page({
          title: item.title, subtitle: PAPER_NAMES[paper] + ' paper', padded: false,
          actions: acts(),
          footer: buildTools()
        });
        // Undo and Redo are gray while there is nothing to undo or redo
        function acts() {
          return [
            { icon: 'undo', label: 'Undo', onclick: undo, off: !strokes.length && !cleared },
            { icon: 'redo', label: 'Redo', onclick: redoStroke, off: !redo.length },
            { icon: 'more', label: 'More', onclick: more }
          ];
        }
        var actsShown = !(strokes.length || cleared) + ' ' + !redo.length;
        function paintActs() {
          var now = !(strokes.length || cleared) + ' ' + !redo.length;
          if (now === actsShown) return; // no redraw of the bar for every line
          actsShown = now;
          ep.setActions(acts());
        }

        // No page flips or pager while drawing.
        ep.scroller.setAttribute('data-noswipe', '1');
        var pagerEl = ep.scroller.querySelector('.pager, .scroll-ind');
        if (pagerEl) pagerEl.style.display = 'none';

        var wrap = h('div', { cls: 'sk-wrap' });
        var bg = h('canvas');
        var cv = h('canvas');
        wrap.appendChild(bg);
        wrap.appendChild(cv);
        ep.body.appendChild(wrap);
        var g = null, ratio = KOS.ui.canvasRatio(), cw = 0, chh = 0;

        // Large text: the tools take two lines and the drawing ends above them
        // (at 140% the last size and every ink were past the side).
        function fitTools() {
          var tl = ep.foot && ep.foot.querySelector('.sk-tools');
          if (!tl || !tl.offsetWidth) return;
          U.removeClass(ep.foot, 'sk-two');
          ep.foot.style.height = ''; ep.scroller.style.bottom = '';
          var last = tl.lastChild, end = ep.foot.getBoundingClientRect();
          if (last.getBoundingClientRect().right <= end.right && tl.firstChild.getBoundingClientRect().left >= end.left) return;
          U.addClass(ep.foot, 'sk-two');
          ep.foot.style.height = (tl.offsetHeight + 12) + 'px';
          ep.scroller.style.bottom = ep.foot.offsetHeight + 'px';
        }
        function setupCanvas() {
          fitTools();
          cw = wrap.clientWidth;
          chh = wrap.clientHeight;
          if (!cw || !chh) return false;
          U.each([bg, cv], function (c) {
            c.width = Math.round(cw * ratio);
            c.height = Math.round(chh * ratio);
            c.style.width = cw + 'px';
            c.style.height = chh + 'px';
          });
          if (!item.w) { item.w = cw; item.h = chh; }
          g = cv.getContext('2d');
          g.setTransform(ratio, 0, 0, ratio, 0, 0);
          var bgc = bg.getContext('2d');
          bgc.setTransform(ratio, 0, 0, ratio, 0, 0);
          drawPaper(bgc, paper, cw, chh, 1, item);
          redrawAll();
          placeMarks();
          return true;
        }
        // The size dots and the ink circles in the middle of their boxes, in
        // whole pixels. On the line (vertical-align: middle) they sat 6.5 px
        // low: the line's middle is half an x-height above its baseline, not
        // the box's middle (the owner saw it on the Kindle, 2026-12-22).
        function placeMarks() {
          U.each(sizeBtns.concat(inkBtns), function (b) {
            var c = b.firstChild;
            if (!c || !b.clientWidth) return;
            // from the sizes as laid out (not whole numbers in every browser)
            var r = b.getBoundingClientRect(), q = c.getBoundingClientRect(), cs = window.getComputedStyle(b);
            var bx = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0), by = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
            c.style.position = 'absolute';
            c.style.left = (r.width - bx - q.width) / 2 + 'px';
            c.style.top = (r.height - by - q.height) / 2 + 'px';
          });
        }

        function redrawAll() {
          if (!g) return;
          g.clearRect(0, 0, cw, chh);
          U.each(strokes, function (st) { drawStroke(g, st, 1, 'cut'); });
        }

        // --- tools footer
        function buildTools() {
          var tools = h('div', { cls: 'sk-grp' });
          U.each([['p', 'edit', 'Pen'], ['m', 'sketch', 'Marker'], ['e', 'eraser', 'Eraser']], function (t) {
            var b = h('button', { cls: 'btn-ic' + (prefs.tool === t[0] ? ' on' : ''), html: KOS.icon(t[1]), 'aria-label': t[2],
              onclick: function () { prefs.tool = t[0]; syncTools(); savePrefs(); } });
            toolBtns[t[0]] = b;
            tools.appendChild(b);
          });
          var sizes = h('div', { cls: 'sk-grp' });
          U.each([0.35, 0.65, 1.0], function (d, i) {
            var b = h('button', { cls: 'sk-sw' + (prefs.size === i ? ' sk-on' : ''), 'aria-label': 'Size ' + (i + 1),
              html: '<span class="sk-pen" style="width:' + d + 'rem;height:' + d + 'rem"></span>',
              onclick: function () { prefs.size = i; syncTools(); savePrefs(); } });
            sizeBtns.push(b);
            sizes.appendChild(b);
          });
          var inks = h('div', { cls: 'sk-grp' });
          U.each(INKS, function (c, i) {
            var b = h('button', { cls: 'sk-sw' + (prefs.color === i ? ' sk-on' : ''), 'aria-label': INK_NAMES[i] + ' ink',
              html: '<span class="sk-ink" style="background:' + c + '"></span>',
              onclick: function () {
                prefs.color = i;
                if (prefs.tool === 'e') prefs.tool = 'p';
                syncTools(); savePrefs();
              } });
            inkBtns.push(b);
            inks.appendChild(b);
          });
          var pap = h('div', { cls: 'sk-grp' });
          paperBtn = h('button', { cls: 'btn-ic', html: KOS.icon(PAPER_ICONS[paper]), 'aria-label': 'Paper', onclick: pickPaper });
          pap.appendChild(paperBtn);
          return h('div', { cls: 'sk-tools' }, [tools, sizes, inks, pap]);
        }
        // Only touch the buttons whose state changed (cheap E-Ink update).
        function syncTools() {
          for (var k in toolBtns) if (toolBtns.hasOwnProperty(k)) {
            if (U.hasClass(toolBtns[k], 'on') !== (prefs.tool === k)) U.toggleClass(toolBtns[k], 'on', prefs.tool === k);
          }
          U.each(sizeBtns, function (b, i) { if (U.hasClass(b, 'sk-on') !== (prefs.size === i)) U.toggleClass(b, 'sk-on', prefs.size === i); });
          U.each(inkBtns, function (b, i) { if (U.hasClass(b, 'sk-on') !== (prefs.color === i)) U.toggleClass(b, 'sk-on', prefs.color === i); });
        }
        function savePrefs() { db.put('prefs', prefs); }

        // The paper under the drawing (never erased); the current one ticked.
        function pickPaper() {
          ui.menu('Paper', PAPERS.map(function (pp) {
            return { icon: pp === paper ? 'check' : null, label: PAPER_NAMES[pp], onclick: function () { setPaper(pp); } };
          }));
        }
        function setPaper(pp) {
          if (pp === paper) return;
          paper = pp;
          item.paper = paper;
          // a week planner is for this week (kept: it stays that week)
          if (paper === 'week' && !item.week) item.week = weekOf(KOS.time.now());
          prefs.paper = paper;
          savePrefs();
          paperBtn.innerHTML = KOS.icon(PAPER_ICONS[paper]);
          ep.setTitle(item.title, PAPER_NAMES[paper] + ' paper');
          var bgc = bg.getContext('2d');
          drawPaper(bgc, paper, cw, chh, 1, item);
          markDirty();
          KOS.screen.changed(1);
        }

        // --- input
        var cur = null, lastX = 0, lastY = 0, lastTouch = 0, mouseDown = false;

        function pos(clientX, clientY) {
          var r = cv.getBoundingClientRect();
          return [Math.round(clientX - r.left), Math.round(clientY - r.top)];
        }
        function begin(xy) {
          if (!g && !setupCanvas()) return;
          end(); // (one whose end never came: the lock, a finger off the edge)
          cur = { t: prefs.tool, c: prefs.tool === 'e' ? 0 : prefs.color, s: prefs.size, p: [xy[0], xy[1]] };
          lastX = xy[0]; lastY = xy[1];
          // a dot, so single taps leave a mark
          drawStroke(g, cur, 1, 'cut');
        }
        function move(xy) {
          if (!cur) return;
          var dx = xy[0] - lastX, dy = xy[1] - lastY;
          if (dx * dx + dy * dy < 4) return; // skip sub-2px jitter
          var seg = { t: cur.t, c: cur.c, s: cur.s, p: [lastX, lastY, xy[0], xy[1]] };
          drawStroke(g, seg, 1, 'cut');
          cur.p.push(xy[0], xy[1]);
          lastX = xy[0]; lastY = xy[1];
        }
        function end() {
          if (!cur) return;
          strokes.push(cur);
          cur = null;
          redo = [];
          markDirty();
        }

        function onTouchStart(e) {
          if (e.touches.length !== 1) return;
          e.preventDefault();
          lastTouch = Date.now();
          begin(pos(e.touches[0].clientX, e.touches[0].clientY));
        }
        function onTouchMove(e) {
          if (!cur) return;
          e.preventDefault();
          lastTouch = Date.now();
          var t = e.touches[0];
          if (t) move(pos(t.clientX, t.clientY));
        }
        function onTouchEnd(e) {
          if (!cur) return;
          e.preventDefault();
          lastTouch = Date.now();
          end();
        }
        function onMouseDown(e) {
          if (Date.now() - lastTouch < 800 || e.button !== 0) return;
          e.preventDefault();
          mouseDown = true;
          begin(pos(e.clientX, e.clientY));
        }
        function onMouseMove(e) { if (mouseDown) move(pos(e.clientX, e.clientY)); }
        function onMouseUp() { if (mouseDown) { mouseDown = false; end(); } }

        cv.addEventListener('touchstart', onTouchStart, false);
        cv.addEventListener('touchmove', onTouchMove, false);
        cv.addEventListener('touchend', onTouchEnd, false);
        cv.addEventListener('touchcancel', onTouchEnd, false);
        cv.addEventListener('mousedown', onMouseDown, false);
        document.addEventListener('mousemove', onMouseMove, false);
        document.addEventListener('mouseup', onMouseUp, false);

        // --- undo / redo / clear
        function undo() {
          if (strokes.length) redo.push(strokes.pop());
          else if (cleared) { strokes.push.apply(strokes, cleared); cleared = null; redo = []; } // the page as it was before Clear
          else return;
          redrawAll();
          markDirty();
        }
        function redoStroke() {
          if (!redo.length) return;
          var st = redo.pop();
          strokes.push(st);
          drawStroke(g, st, 1, 'cut');
          markDirty();
        }
        // no question first: Undo puts it all back
        function clearAll() {
          if (!strokes.length) return;
          cleared = strokes.slice();
          strokes.length = 0;
          redo = [];
          redrawAll();
          markDirty();
          KOS.screen.clean();
          ui.toast('Page cleared', { action: 'Undo', onaction: function () { if (!strokes.length) undo(); } });
        }
        function more() {
          ui.menu(item.title, [
            { icon: 'eraser', label: 'Clear page', onclick: clearAll },
            { icon: 'edit', label: 'Rename', onclick: function () {
              ui.prompt('Rename sketch', { value: item.title }, function (v) {
                v = (v || '').replace(/^\s+|\s+$/g, '');
                if (!v) return;
                item.title = v;
                ep.setTitle(item.title, PAPER_NAMES[paper] + ' paper');
                markDirty();
              });
            } },
            { icon: 'download', label: 'Export as SVG', onclick: function () { save(); exportSvg(item); } },
            { icon: 'refresh', label: 'Refresh the screen', onclick: function () { KOS.screen.flash(); } },
            byId(item.id) && { icon: 'trash', label: 'Delete sketch', onclick: itemMenuDelete }
          ]);
        }
        function itemMenuDelete() {
          ui.confirm('Delete sketch?', '“' + item.title + '” will be deleted. Exported files are kept. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
            binSketch(byId(item.id) || item);
            items = items.filter(function (x) { return x.id !== item.id; });
            saveItems();
            db.del('thumb-' + item.id);
            clearTimeout(saveTimer);
            dirty = false;
            ctx.back();
          }, true);
        }

        // --- saving (debounced; thumbnails rendered off-screen)
        var saveTimer = null;
        function markDirty() {
          paintActs();
          dirty = true;
          clearTimeout(saveTimer);
          saveTimer = setTimeout(save, 2000);
        }
        function save() {
          clearTimeout(saveTimer);
          saveTimer = null;
          if (!dirty) return;
          dirty = false;
          var known = byId(item.id);
          if (!known && !strokes.length) return; // never store empty new sketches
          item.updated = Date.now();
          if (!known) items.push(item);
          else if (known !== item) {
            // the list was reloaded from the kernel while this was open: this copy wins
            for (var i = 0; i < items.length; i++) if (items[i].id === item.id) items[i] = item;
          }
          saveItems();
          try { db.put('thumb-' + item.id, thumbnail()); } catch (e) {}
        }
        function thumbnail() {
          var tw = 160, scale = tw / (item.w || cw || 800), th = Math.round((item.h || chh || 1000) * scale);
          var c = document.createElement('canvas');
          c.width = tw; c.height = th;
          var tg = c.getContext('2d');
          drawPaper(tg, paper, tw, th, scale, item);
          U.each(strokes, function (st) { drawStroke(tg, st, scale, 'white'); });
          return c.toDataURL('image/png');
        }

        ep.onClose = function () {
          cv.removeEventListener('touchstart', onTouchStart, false);
          cv.removeEventListener('touchmove', onTouchMove, false);
          cv.removeEventListener('touchend', onTouchEnd, false);
          cv.removeEventListener('touchcancel', onTouchEnd, false);
          cv.removeEventListener('mousedown', onMouseDown, false);
          document.removeEventListener('mousemove', onMouseMove, false);
          document.removeEventListener('mouseup', onMouseUp, false);
          end(); // the line under way is part of the drawing
          save();
        };
        // Re-attached canvases can lose their bitmap on old WebKit: repaint.
        ep.onShow = function () { setupCanvas(); };

        ctx.show(ep);
        setTimeout(setupCanvas, 0);
      }

      var want = ctx.params || {}, found = want.open && byId(want.open), attach = want.attach && want.attach.note;
      if (!(want.only && (found || attach))) { renderGallery(); ctx.show(p); }
      if (found) openEditor(found);
      else if (attach) openEditor(null, want.attach);
      else if (want.open) ui.toast('That sketch was deleted');
      db.get('items', function (err, v) {
        if (!touched && v && JSON.stringify(v) !== JSON.stringify(items)) { items = v; renderGallery(); }
      }, []);
    }
  });
})(window.KOS);

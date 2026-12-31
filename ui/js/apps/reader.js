/*
 * KindleOS's own book reader (EPUB): pages, contents, the place kept, and how
 * the text is set. Opened by the Library and Files: KOS.reader.open(ctx, path, title, opts).
 *
 * The kernel (kernel/bookread) hands over one part of the book at a time as
 * plain HTML. Here it is laid out once in a long column ("flow"), its lines
 * are measured as drawn, and the column is cut into pages between them: a
 * chapter begins on a fresh page, no line is ever cut, a heading never stands
 * last on a page, one line of a
 * paragraph never stands alone, a picture moves whole to the next page.
 * Turning a page only moves the column. The parts before and after are laid
 * out ahead of time, so a chapter's end turns as fast as any page.
 *
 * Settings › Scrolling says how it is read, as everywhere: page by page, or
 * following the finger. Then the parts beside this one lie above and below it
 * in one long column, and the page that is counted is the one the top of the
 * screen is on.
 *
 * On screen: a tap on the right turns, on the left goes back, at the top opens
 * the menu; swipes turn too. Kept in the Library's own store: "look" (size,
 * font, spacing, margins, justified), "places" (path → where, for Continue
 * reading, the streak and the lock screen: kernel/reading.go) and "marks"
 * (path → [{p, b, f, pct, at, text, name}], the bookmarks), "highs" (path →
 * {title, author, l: [{id, p, u, n, text, note, name, pct, at}]}, the
 * highlights: u and n are the first letter and how many, in the text of part
 * p; kernel/highlights.go puts them beside those of My Clippings.txt) and
 * "pace" (letters read in a minute, for the time left). Searching is the
 * kernel's (booksearch.go), a stretch of the book at a time.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h, U = KOS.util;
  var KEEP = 300; // places kept

  var FONTS = [
    { value: 'book', label: 'Bookerly', css: '"Bookerly","Caecilia",Georgia,serif' },
    { value: 'ember', label: 'Ember', css: '"Amazon Ember","Helvetica Neue",Helvetica,Arial,sans-serif' },
    { value: 'palatino', label: 'Palatino', css: 'Palatino,"Palatino Linotype","Book Antiqua",serif' }
  ];
  var LINES = [{ value: 1.35, label: 'Tight' }, { value: 1.5, label: 'Normal' }, { value: 1.7, label: 'Wide' }];
  var SIDES = [{ value: 1.1, label: 'Narrow' }, { value: 2, label: 'Normal' }, { value: 3.2, label: 'Wide' }];
  // justify null: even, but not in a narrow column. foot: what stands under the page
  var LOOK = { size: 1.2, font: 'book', line: 1.5, side: 2, justify: null, foot: 'page' };
  var PACE = 1200; // letters a minute, until this reader's own pace is known (some 230 words)

  function db() { return KOS.kv('library'); }
  function look() {
    var l = U.extend({}, LOOK, db().peek('look', {}) || {});
    if (!(l.size >= 0.7 && l.size <= 2.6)) l.size = LOOK.size;
    if (!(l.line >= 1.2 && l.line <= 2.2)) l.line = LOOK.line;
    if (!(l.side >= 0.5 && l.side <= 5)) l.side = LOOK.side;
    return l;
  }
  // a book of pages (a PDF, a comic): how they are shown
  var PAGES = { crop: true, whole: false, dark: false };
  function pageLook() { return U.extend({}, PAGES, db().peek('pageLook', {}) || {}); }
  var ZOOM = 3;

  // ------------------------------------------------------------ lines and pages

  var BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,pre,tr,hr';

  // The lines of a laid-out column, from its top: {t, b} where the line's text
  // is, {top} the highest thing on it (a raised number), its block, and which
  // line of the block it is.
  function measure(flow) {
    var base = flow.getBoundingClientRect().top, all = flow.querySelectorAll(BLOCKS), out = [], blocks = [];
    var rg = document.createRange();
    for (var i = 0; i < all.length; i++) {
      var el = all[i], tag = el.tagName, rects, lines = [];
      if (tag !== 'TR' && tag !== 'HR' && el.querySelector(BLOCKS)) continue; // its insides count
      if (tag !== 'TR' && inRow(el, flow)) continue; // a row is one piece
      if (tag === 'TR' || tag === 'HR') rects = [el.getBoundingClientRect()];
      else { rg.selectNodeContents(el); rects = rg.getClientRects(); }
      for (var j = 0; j < rects.length; j++) {
        var r = rects[j];
        if (r.height < 1 || (r.width < 1 && tag !== 'HR')) continue;
        put(lines, r.top - base, r.bottom - base);
      }
      if (!lines.length) continue;
      lines.sort(function (a, b) { return a.t - b.t; });
      var k = blocks.length;
      blocks.push({ el: el, from: out.length, n: lines.length, head: /^H[1-6]$/.test(tag) || U.hasClass(el, 'ttl'), keep: U.hasClass(el, 'pic') && !!el.nextSibling && U.hasClass(el.nextSibling, 'cap'), fresh: tag === 'H1' || el.getAttribute('data-new') === '1' });
      for (j = 0; j < lines.length; j++) { lines[j].block = k; lines[j].at = j; out.push(lines[j]); }
    }
    return { lines: out, blocks: blocks };
  }
  function inRow(el, flow) {
    for (el = el.parentNode; el && el !== flow; el = el.parentNode) if (el.tagName === 'TR') return true;
    return false;
  }
  // a box joins the line whose middle it covers, or that covers its middle
  function put(lines, t, b) {
    var mid = (t + b) / 2;
    for (var i = lines.length - 1; i >= 0 && i >= lines.length - 4; i--) {
      var l = lines[i], m = (l.t + l.b) / 2;
      if ((mid > l.t && mid < l.b) || (m > t && m < b)) {
        if (t < l.top) l.top = t;
        if (b > l.low) l.low = b;
        if (b - t > l.b - l.t) { l.t = t; l.b = b; }
        return;
      }
    }
    lines.push({ t: t, b: b, top: t, low: b });
  }

  // Cuts the lines into pages of height H: [{off, h, line}]: how far the
  // column is moved up, how much of it shows, and the page's first line.
  function paginate(m, H) {
    var L = m.lines, B = m.blocks, pages = [], i = 0;
    // a chapter's first line, unless a title stands right above it ("Part one", then "Chapter 1")
    function begins(k) { var b = L[k].block; return L[k].at === 0 && B[b].fresh && !(b > 0 && B[b - 1].head); }
    if (!L.length) return [{ off: 0, h: H, line: 0 }];
    while (i < L.length) {
      var off = Math.floor(L[i].top), j = i;
      if (L[i].low - off > H) { // a row or a picture taller than the page: shown in pieces
        for (var o = off; o < L[i].low - 1; o += H) pages.push({ off: o, h: Math.min(H, Math.ceil(L[i].low - o)), line: i });
        i++;
        continue;
      }
      while (j < L.length && L[j].low - off <= H && !(j > i && begins(j))) j++;
      if (j < L.length && !(j > i && begins(j))) {
        var fit = j;
        // one line of a paragraph alone at the foot or at the head of a page
        var b = B[L[j].block];
        if (L[j].at === 1 && b.n > 1) j--;
        else if (L[j].at > 0 && L[j].at === b.n - 1 && b.n > 3) j--;
        // a heading stays with what it heads
        while (j - 1 > i && (B[L[j - 1].block].head || B[L[j - 1].block].keep)) j--;
        if (j <= i || (L[j - 1].low - off < H * 0.5 && !B[L[fit - 1].block].keep)) j = fit;
      }
      // shown down to midway to the next line: tails whole, nothing of it
      var end = L[j - 1].low, stop = j < L.length ? (end + L[j].top) / 2 : end + 6;
      pages.push({ off: off, h: Math.min(H, Math.round(Math.min(stop, end + 6) - off)), line: i });
      i = j;
    }
    return pages;
  }

  // ------------------------------------------------------------ the page

  function open(ctx, path, title, opts) {
    opts = opts || {};
    var L = look(), book = null, total = 0, sums = [];
    var as = '', V = pageLook(), zoom = 1; // as 'text': a PDF as running text
    function url(path, tail) { return '/api/book' + (tail || '') + '?path=' + encodeURIComponent(path) + (as ? '&as=' + as : ''); }
    function paged() { return !!(book && book.pages && !as); } // each part is a page, and a picture
    var flows = {};              // part → {el, m, pages}
    var part = 0, at = 0;        // where we are
    var anchor = null;           // the place the reader is at, whatever the size of the text
    var trail = [];              // places links were followed from
    var closed = false, ahead = null, W = 0, H = 0;
    var scrolls = false;         // the finger scrolls (Settings › Scrolling); else pages turn

    var p = ui.page({ title: title, actions: actions(false) });
    function actions(on) {
      var g = KOS.pet && KOS.pet.here('reader');
      // (yields: where the bar is narrow, large text with larger targets, these
      // two go behind ⋯ first. The Companion's button came as a fourth and
      // pushed Contents out of the bar: Contents and the bookmark stay a tap away.)
      return [
        { icon: 'list', label: 'Contents', onclick: contents },
        paged() ? { icon: 'text', label: 'View', yields: !!g, onclick: viewSheet } : { icon: 'text', label: 'Text', yields: !!g, onclick: textSheet },
        g ? { icon: 'pet', label: g.name + ' reads along', yields: true, onclick: petMenu } : null,
        { icon: 'bookmark', label: on ? 'Remove the bookmark' : 'Bookmark this page', on: on, onclick: function () { bookmark(); } }
      ].filter(function (x) { return x; });
    }
    p.fullscreen = true;
    U.addClass(p.el, 'rd');
    p.el.removeChild(p.scroller);
    var view = h('div', { cls: 'rd-view', 'data-noback': '1' });
    var clipEl = h('div', { cls: 'rd-clip', 'data-cut': 'one page of the book shows, the next ones stand beside it' });
    view.appendChild(clipEl);
    // room under a chapter's end while the next one isn't laid out yet: a place
    // near the end came up some lines early, the scrolling stopped short of it
    var tail = h('div', { style: 'position:absolute;left:0;top:0;width:1px;height:1px;visibility:hidden' });
    clipEl.appendChild(tail);
    var left = h('span', { cls: 'rd-ch', 'data-kind': 'the chapter, or the way back' }), right = h('span', { cls: 'rd-pg' });
    var seat = h('span', { cls: 'rd-pet', 'data-kind': 'the Companion under the page' }); // (its switch: Settings › Companion, on as it comes)
    var line = h('div', { cls: 'rd-line' }, [seat, left, right]);
    var msg = h('div', { cls: 'rd-msg muted', text: 'Opening…' });
    // the menu's lower half: the chapter, how far, and the chapters beside it
    var fTitle = h('div', { cls: 'rd-ft' }), fBar = h('i'), fSub = h('div', { cls: 'small muted' }), fTime = h('div', { cls: 'small muted' });
    var prevCh = h('button', { cls: 'btn-ic', html: KOS.icon('back'), 'aria-label': 'Previous chapter', onclick: function () { chapter(-1); } });
    var nextCh = h('button', { cls: 'btn-ic', html: KOS.icon('forward'), 'aria-label': 'Next chapter', onclick: function () { chapter(1); } });
    var foot = h('div', { cls: 'rd-foot' }, [
      h('div', { cls: 'rd-fside' }, [prevCh]),
      h('div', { cls: 'rd-fmid' }, [fTitle, h('div', { cls: 'meter' }, [fBar]), fSub, fTime]),
      h('div', { cls: 'rd-fside' }, [nextCh])
    ]);
    var hide1 = h('div', { cls: 'rd-hide' }), hide2 = h('div', { cls: 'rd-hide' });
    var ribbon = h('div', { cls: 'rd-mark', html: '<svg viewBox="0 0 16 24"><path d="M0 0h16v24l-8-6.5-8 6.5z"/></svg>' });
    U.each([view, line, ribbon, msg, hide1, hide2, foot], function (e) { p.el.appendChild(e); });

    // -------------------------------------------------- scrolling

    var pg = null, finger = false, late = null, GAP = 3, PGAP = 0.8; // rem between two parts, two pages
    var keptTop = null; // how far the page is scrolled, kept for when another page has lain over it
    function wants() { return KOS.settings.get('scrollMode', 'finger') !== 'pages'; }
    // the lift is heard wherever it is: on the bar, off the page
    var LIFTS = ['touchend', 'touchcancel', 'mouseup'];
    function lift() {
      finger = false;
      U.each(LIFTS, function (n) { document.removeEventListener(n, lift, true); });
      clearTimeout(late); late = setTimeout(settled, 60);
    }
    function mode() {
      scrolls = wants();
      if (scrolls && !pg) {
        pg = ui.pager(clipEl);
        clipEl.addEventListener('scroll', function () { if (p.el.parentNode) keptTop = clipEl.scrollTop; clearTimeout(late); late = setTimeout(settled, finger ? 400 : 120); }, false);
        U.each(['touchstart', 'mousedown'], function (e) { view.addEventListener(e, function () { finger = true; U.each(LIFTS, function (n) { document.addEventListener(n, lift, true); }); }, true); });
      }
      if (scrolls) clipEl.removeAttribute('data-noswipe'); else clipEl.setAttribute('data-noswipe', '1');
      if (!scrolls) clipEl.scrollTop = 0;
      U.toggleClass(p.el, 'scrolls', scrolls);
    }
    // While another page lies over the book (Contents, a note, the Companion's) it is off the screen:
    // nothing there has a height, and the browser has forgotten how far it was scrolled. What was so
    // before counts then, and what must be measured waits for the page to be back (onShow). Without it
    // Home from Contents kept the start of the chapter before as the reading place, and a look at
    // the chapters beside the page stacked them at 0 (30 Dec 2026).
    var missed = false;
    function away() { return !document.body.contains(p.el); }
    function topNow() { return away() ? keptTop || 0 : clipEl.scrollTop; }
    function partHigh(f) { return away() ? f.high || 1 : f.el.offsetHeight; }
    // how far the top of the screen is into this part
    function into() { return topNow() - (flows[part].y || 0); }
    // The laid-out parts beside this one, one under the other; what is on the
    // screen stays where it is.
    function stack() {
      if (away()) { missed = true; return; }
      var n = part, y = 0, was = flows[part].y || 0, top = clipEl.scrollTop, k, f, gap = Math.round((paged() ? PGAP : GAP) * rem());
      while (n > 0 && n > part - 1 && flows[n - 1] && flows[n - 1].pages) n--;
      for (k in flows) if (flows.hasOwnProperty(k) && flows[k].el && (+k < n || +k > part + 1)) aside(flows[k]);
      for (; n <= part + 1 && (f = flows[n]) && f.pages; n++) {
        f.el.style.height = f.el.style.overflow = f.el.style.visibility = '';
        f.y = y;
        f.el.style.top = y + 'px';
        f.high = f.el.offsetHeight;
        y += Math.ceil(f.high) + gap;
      }
      if (followed()) tail.style.top = '0';
      else if (flows[part].y !== was) tail.style.top = (parseFloat(tail.style.top) || 0) + flows[part].y - was + 'px';
      // (from where it stood before: with a chapter above taken away the browser
      // had already pulled the shorter page back, and a pull over a chapter's end
      // jumped back by more than a screen: 25 Dec 2026)
      top += flows[part].y - was;
      if (clipEl.scrollTop !== top) clipEl.scrollTop = top;
      pg.update();
      tiles();
    }
    // what comes after this part is laid out (or this is the last)
    function followed() { return part === book.parts.length - 1 || !!(flows[part + 1] && flows[part + 1].pages); }
    function aside(f) { f.y = 0; f.el.style.top = '0'; f.el.style.height = '0'; f.el.style.overflow = 'hidden'; f.el.style.visibility = 'hidden'; }
    // the first line that can be read whole at the top of the screen
    function topLine(f) {
      var t = into(), l = f.m.lines, i = 0;
      while (i < l.length - 1 && l[i].top < t - 2) i++;
      return i;
    }
    // the finger came to rest: where are we now?
    function settled() {
      if (closed || !scrolls || finger || !book || !flows[part] || !flows[part].pages || goal) return;
      for (var n = part + 1; n >= part - 1; n--) {
        var f = flows[n];
        if (!f || !f.pages || f.el.style.visibility === 'hidden') continue;
        if (topNow() >= f.y - H * 0.4 || n === part - 1) { part = n; break; }
      }
      at = pageOfLine(flows[part], topLine(flows[part]));
      anchor = placeOf(flows[part], at);
      save();
      if (away()) { missed = true; return; }
      tiles();
      status();
    }

    // -------------------------------------------------- laying out

    function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }
    function shape() {
      var r = rem(), w = p.el.clientWidth, hh = p.el.clientHeight;
      if (!w || !hh) return false;
      var side = Math.round(L.side * r), top = Math.round(1.5 * r), low = Math.round(2.7 * r);
      line.style.left = line.style.right = ribbon.style.right = side + 'px';
      if (paged()) { side = 0; top = 0; low = Math.round(2.3 * r); } // a page has its own margins
      W = w - 2 * side; H = hh - top - low;
      clipEl.style.left = side + 'px'; clipEl.style.width = W + 'px'; clipEl.style.top = top + 'px';
      return true;
    }
    // about 34 letters to a line and fewer: evened out, the gaps get wider than the words
    function even() { return L.justify === null ? W / (L.size * rem()) >= 18 : L.justify; }
    function dress(el) {
      var f = FONTS[0];
      U.each(FONTS, function (x) { if (x.value === L.font) f = x; });
      el.className = 'rd-flow' + (even() ? ' just' : '');
      el.style.width = W + 'px';
      el.style.fontFamily = f.css;
      // a table's words on the middle of their squares, in the book's own font
      var css = ui.tableRule('.rd-flow', 0.3, f.css), st = document.getElementById('rd-table');
      if (!st) { st = h('style', { id: 'rd-table' }); document.getElementsByTagName('head')[0].appendChild(st); }
      if (st.kosCss !== css) { st.kosCss = css; st.textContent = css; }
      el.style.fontSize = L.size + 'rem';
      el.style.lineHeight = L.line;
    }
    function pictures(el) {
      var im = el.querySelectorAll('img'), scale = W / 700; // a book's pictures are drawn for about 700 dots across
      for (var i = 0; i < im.length; i++) {
        // alone in its paragraph: in the middle, with the short line under it as its caption
        var box = im[i].parentNode, next = box.nextSibling, room = 4;
        if (box.tagName === 'P' && !box.textContent.replace(/\s+/g, '')) {
          U.addClass(box, 'pic');
          if (next && next.tagName === 'P' && U.hasClass(next, 'c') && !next.querySelector('img') && next.textContent.length < 200) {
            U.addClass(next, 'cap');
            room = Math.ceil((1 + next.textContent.length * L.size * rem() * 0.42 / W) * 1.3 * L.size * rem() + 0.5 * L.size * rem());
          }
        }
        var w = +im[i].getAttribute('data-w') || 1, hh = +im[i].getAttribute('data-h') || 1;
        var k = Math.min(w * scale > W * 0.8 ? W / w : scale, W / w, (H - room) / hh);
        im[i].style.width = Math.round(w * k) + 'px';
        im[i].style.height = Math.round(hh * k) + 'px';
        im[i].src = KOS.url(url(path, '/image') + '&f=' + encodeURIComponent(im[i].getAttribute('data-f')));
      }
    }
    // What the contents say is a title is one, also when the book sets it as
    // plain text; and the chapters it lists begin on a fresh page.
    function titles(el, n) {
      U.each(book.toc, function (t) {
        if (t.part !== n || !t.id) return;
        var a = el.querySelector('[id="b-' + t.id.replace(/["\\]/g, '\\$&') + '"]'), b = a;
        while (b && b !== el && !/^(P|H[1-6]|LI|PRE|TR)$/.test(b.tagName)) b = b.parentNode;
        if (!b || b === el) return;
        var text = b.textContent.replace(/\s+/g, ' ');
        if (b.tagName === 'P' && text.length < 120 && b.parentNode === el) U.addClass(b, 'ttl');
        if (!t.level && (b.tagName.charAt(0) === 'H' || U.hasClass(b, 'ttl'))) b.setAttribute('data-new', '1');
      });
    }
    function lay(f) {
      if (paged()) return layPage(f);
      dress(f.el);
      pictures(f.el);
      f.m = measure(f.el);
      f.pages = paginate(f.m, H);
    }
    // part n laid out, then(f); f is null when it can't be had
    function flow(n, then) {
      if (flows[n]) {
        if (flows[n].el && !flows[n].wait.length) return then(flows[n]);
        return flows[n].wait.push(then);
      }
      var mine = flows[n] = { wait: [then] };
      mine.ask = KOS.get(url(path, '/part') + '&n=' + n, function (err, d) {
        mine.ask = null;
        if (closed || flows[n] !== mine) return;
        if (err || !d) { delete flows[n]; U.each(mine.wait, function (fn) { fn(null, err); }); return; }
        // Another page lies over the book (Contents, a note, the Companion's):
        // off the screen nothing can be measured, and a chapter fetched ahead
        // came back with no lines at all, one empty page. It is laid out when
        // the book is back (onShow). (27 Dec 2026)
        function build() {
          mine.build = null;
          if (closed || flows[n] !== mine) return;
          mine.el = h('div', { cls: 'rd-flow' });
          mine.el.innerHTML = d.html; // cleaned by the kernel (bookread/clean.go)
          ui.lists(mine.el);
          mine.el.style.visibility = 'hidden';
          if (scrolls) { mine.el.style.height = '0'; mine.el.style.overflow = 'hidden'; }
          clipEl.appendChild(mine.el);
          mine.n = n;
          mine.chars = mine.el.textContent.length;
          if (paged() && mine.chars < 200) mine.chars = 1500; // a scan doesn't say how much there is to read
          if (!paged()) titles(mine.el, n);
          U.each(highs(), function (x) { x = here(x); if (x.p === n) ink(mine, x); });
          lay(mine);
          // a page is there when its picture is: the one before stays on the screen until then
          if (paged()) painted(mine, ready); else ready();
        }
        function ready() {
          if (flows[n] !== mine || closed) return;
          var l = mine.wait;
          mine.wait = [];
          U.each(l, function (fn) { fn(mine); });
        }
        if (document.body.contains(p.el)) build(); else mine.build = build;
      });
    }
    // part n is laid out, and its picture is there
    function shown(n) { return !!(flows[n] && flows[n].pages && !flows[n].wait.length); }
    // only this part and the two beside it stay laid out, and the one a jump
    // is waiting for (goal): on a slow Kindle it can take longer than this
    var goal = null;
    function tidy() {
      for (var n in flows) if (flows.hasOwnProperty(n) && Math.abs(n - part) > 1 && !(goal && goal.n === +n)) {
        drop(n);
      }
    }
    function drop(n) {
      var f = flows[n];
      delete flows[n];
      if (f && f.ask) try { f.ask.abort(); } catch (e) {} // the kernel stops drawing it
      if (!f || !f.el) return;
      U.each(f.el.getElementsByTagName('img'), function (im) { im.onload = im.onerror = null; im.src = 'data:,'; }); // its memory goes back now
      if (f.el.parentNode) clipEl.removeChild(f.el);
    }

    // -------------------------------------------------- pages that are pictures

    // how wide a blank is in the unseen words' letters, as a part of their size
    var blank = 0;
    function blankOf(like) {
      if (!blank) {
        var e = h('span', { cls: 'tw', style: 'font-size:100px;visibility:hidden', text: 'x          x' });
        like.parentNode.appendChild(e);
        var w = e.offsetWidth;
        e.textContent = 'xx';
        blank = (w - e.offsetWidth) / 1000;
        like.parentNode.removeChild(e);
      }
      return blank;
    }

    // A page as the kernel gives it (bookread/pages.go): its size and where its
    // printing ends, and its words. Here it is made as wide as the screen; the
    // picture comes in one piece, or in several when it is larger than that.
    function layPage(f) {
      var el = f.el, one = el.querySelector('.pg'), box = el.querySelector('.pgw');
      if (!f.page) {
        var k0 = one.getAttribute('data-ink').split(' ');
        f.page = { n: +one.getAttribute('data-n'), w: +one.getAttribute('data-w') || 1, h: +one.getAttribute('data-h') || 1, ink: [+k0[0], +k0[1], +k0[2], +k0[3]], words: [], miss: !!one.getAttribute('data-miss') };
        var sp = one.querySelectorAll('.tw');
        for (var i = 0; i < sp.length; i++) { var b = sp[i].getAttribute('data-b').split(' '); f.page.words.push({ el: sp[i], x: +b[0], w: +b[1], y: +b[2], s: +b[3], sp: / $/.test(sp[i].textContent) }); }
      }
      if (!box) { box = h('div', { cls: 'pgw' }); el.replaceChild(box, one); box.appendChild(one); }
      if (f.page.miss && !f.page.words.length && !box.querySelector('.pgm')) {
        var pdf = book.kind === 'pdf';
        box.appendChild(h('div', { cls: 'pgm' }, [ui.empty('image', 'This page can\u2019t be shown', pdf ? 'It is a picture of a kind KindleOS doesn\u2019t know yet.' : 'Its picture is damaged.')]));
      }
      var q = f.page, c = V.crop ? q.ink : [0, 0, 1, 1], cw = (c[2] - c[0]) * q.w, ch = (c[3] - c[1]) * q.h, dots = ui.canvasRatio();
      // as wide as the screen; whole when that is asked for, or nearly fits anyway;
      // and three words on a page aren't blown up
      var k = Math.min(W / cw, 1.6 * W / q.w);
      if (ch * k > H && (V.whole || ch * k < 1.15 * H || !q.n)) k = H / ch; // (and the cover)
      q.K = Math.round(q.w * k * zoom * dots); // the page's width in dots
      k = q.k = q.K / dots / q.w;
      q.x = Math.round(c[0] * q.w * k * dots) / dots; q.y = Math.round(c[1] * q.h * k * dots) / dots;
      q.cw = Math.ceil(cw * k); q.ch = Math.ceil(ch * k);
      q.left = Math.max(0, Math.round((W - q.cw) / 2));
      el.className = 'rd-flow rd-pages' + (V.crop ? '' : ' edges');
      el.style.width = Math.max(W, q.cw) + 'px';
      box.style.width = q.cw + 'px';
      box.style.height = q.ch + 'px';
      box.style.marginLeft = q.left + 'px';
      one.style.cssText = 'left:' + -q.x + 'px;top:' + -q.y + 'px;width:' + q.w * k + 'px;height:' + q.h * k + 'px';
      // each piece of text as wide as its words are in the picture (the blank after them isn't counted)
      var l = q.words, wide = [], j, gap = l.length ? blankOf(l[0].el) : 0;
      for (j = 0; j < l.length; j++) l[j].el.style.cssText = 'left:' + (l[j].x * k).toFixed(1) + 'px;top:' + (l[j].y * k).toFixed(1) + 'px;font-size:' + (l[j].s * k).toFixed(1) + 'px';
      for (j = 0; j < l.length; j++) wide.push(l[j].el.offsetWidth - (l[j].sp ? gap * l[j].s * k : 0));
      for (j = 0; j < l.length; j++) if (wide[j] > 0) l[j].el.style.webkitTransform = l[j].el.style.transform = 'scaleX(' + (l[j].w * k / wide[j]).toFixed(3) + ')';
      f.m = pageLines(f);
      f.pages = paginate(f.m, H);
      if (!scrolls && q.cw > W + 1) { // zoomed in, page by page: from left to right, then down
        var all = [];
        U.each(f.pages, function (o) { for (var x = 0; x < q.cw - 8; x += W) all.push({ off: o.off, h: o.h, line: o.line, x: Math.min(x, q.cw - W) }); });
        f.pages = all;
      }
      cutPage(f);
    }
    // The page in rows, for the places in it: a row of words each, and what is
    // between them in slices. The same ones whatever its size.
    function pageLines(f) {
      var q = f.page, rows = [], out = [], y = V.crop ? q.ink[1] * q.h : 0, end = V.crop ? q.ink[3] * q.h : q.h, slice = q.h / 50, i;
      U.each(q.words, function (w) { rows.push([w.y - 0.1 * w.s, w.y + 1.15 * w.s]); });
      rows.sort(function (a, b) { return a[0] - b[0]; });
      var l = [];
      U.each(rows, function (r) {
        var z = l[l.length - 1];
        if (z && r[0] < z[1] - 0.3 * (r[1] - r[0])) z[1] = Math.max(z[1], r[1]); else l.push([r[0], r[1]]);
      });
      function add(t, b) { out.push({ t: (t - y) * q.k, b: (b - y) * q.k, top: (t - y) * q.k, low: (b - y) * q.k, block: 0, at: out.length }); }
      function fill(t, b) { var n = Math.max(1, Math.round((b - t) / slice)), s = (b - t) / n; for (var j = 0; j < n; j++) add(t + j * s, t + (j + 1) * s); }
      var from = y;
      for (i = 0; i < l.length; i++) {
        var a = Math.max(from, l[i][0]), z = Math.min(end, l[i][1]);
        if (z <= a) continue;
        if (a - from > slice) { fill(from, a); from = a; }
        if (z - a > 4 * slice) fill(from, z); else add(from, z); // (columns whose lines don't meet)
        from = z;
      }
      if (end - from > 0.01 || !out.length) fill(from, Math.max(end, from + 1));
      return { lines: out, blocks: [{ el: f.el, from: 0, n: out.length, head: false, keep: false, fresh: false }] };
    }
    // the pieces its picture comes in
    function cutPage(f) {
      var q = f.page, dots = ui.canvasRatio(), tw = Math.round(q.cw * dots), th = Math.round(q.ch * dots), one = f.el.querySelector('.pg');
      var x0 = Math.round(q.x * dots), y0 = Math.round(q.y * dots), a = tw, b = th, x, y;
      if (tw * th > 3.2e6) { a = Math.round(W * dots); b = Math.round(H * dots / 2); }
      var was = f.tiles || [];
      f.tiles = [];
      f.old = (f.old || []).concat(was.filter(function (t) { return t.im && t.ok; })); // shown until the new ones are there
      U.each(was, function (t) { if (t.im && !t.ok) { t.im.onload = t.im.onerror = null; if (t.im.parentNode) t.im.parentNode.removeChild(t.im); } });
      U.each(f.old, function (t) { place(t.im, t.x * q.w * q.k, t.y * q.w * q.k, t.w * q.w * q.k, t.h * q.w * q.k); });
      for (y = 0; y < th; y += b) for (x = 0; x < tw; x += a) {
        var w = Math.min(a, tw - x), hh = Math.min(b, th - y);
        f.tiles.push({ page: one, px: x / dots, py: y / dots, x: (x0 + x) / q.K, y: (y0 + y) / q.K, w: w / q.K, h: hh / q.K, src: '&n=' + q.n + '&k=' + q.K + '&x=' + (x0 + x) + '&y=' + (y0 + y) + '&w=' + w + '&h=' + hh, css: [(x0 + x) / dots, (y0 + y) / dots, w / dots, hh / dots] });
      }
    }
    // (on whole dots: between two pieces the paper showed as a hair)
    function place(im, x, y, w, hh) {
      var dots = ui.canvasRatio();
      function on(v) { return Math.round(v * dots) / dots; }
      im.style.cssText = 'left:' + on(x) + 'px;top:' + on(y) + 'px;width:' + (on(x + w) - on(x)) + 'px;height:' + (on(y + hh) - on(y)) + 'px';
    }
    // the pieces that show, and a little around them, are asked for; those far off go
    var toldMiss = false;
    function tiles() {
      if (!paged() || closed) return;
      for (var n in flows) if (flows.hasOwnProperty(n) && flows[n].tiles) wantTiles(flows[n]);
      var g = flows[part] && flows[part].page;
      if (g && g.miss && g.words.length && !toldMiss) { // once in a book
        toldMiss = true;
        ui.toast('A picture on this page can\u2019t be shown here');
      }
    }
    function wantTiles(f) {
      var one = f.tiles.length === 1, r = clipEl.getBoundingClientRect(), b = f.el.querySelector('.pgw').getBoundingClientRect(), far = f.n !== part && !scrolls;
      var dx = b.left - r.left, dy = b.top - r.top;
      if (f.n !== part && f.el.style.visibility === 'hidden') { dx = 0; dy = f.n < part ? H - f.page.ch : 0; far = true; } // beside this one: its end or its beginning is next
      U.each(f.tiles, function (t) {
        var x = t.px + dx, y = t.py + dy, m = far ? 0 : H / 2;
        var near = one || (x < W + m / 2 && x + t.css[2] > -m / 2 && y < H + m && y + t.css[3] > -m);
        if (near && !t.im) loadTile(f, t);
        else if (!near && t.im && (y > 2.5 * H || y + t.css[3] < -1.5 * H || Math.abs(x) > 2.5 * W)) {
          t.im.onload = t.im.onerror = null;
          t.im.src = 'data:,';
          if (t.im.parentNode) t.im.parentNode.removeChild(t.im);
          t.im = null; t.ok = false;
        }
      });
    }
    function loadTile(f, t) {
      var im = t.im = new Image();
      im.setAttribute('data-kind', 'a page of the book');
      function done() {
        if (closed || t.im !== im) return;
        t.ok = true;
        im.onload = im.onerror = null;
        var up = f.tiles.filter(function (o) { return o.im && !o.ok; }).length;
        if (!up && f.old && f.old.length) { U.each(f.old, function (o) { if (o.im.parentNode) o.im.parentNode.removeChild(o.im); o.im.src = 'data:,'; }); f.old = []; }
        if (!up && f.then) { var g = f.then; f.then = null; g(); }
      }
      im.onload = function () { place(im, t.css[0], t.css[1], t.css[2], t.css[3]); t.page.insertBefore(im, t.page.firstChild); done(); };
      im.onerror = function () { t.bad = true; done(); };
      im.src = KOS.url(url(path, '/page') + t.src + (V.dark ? '&dark=1' : '') + (KOS.tone.step() !== 2 ? '&tone=' + KOS.tone.step() : '') + (KOS.settings.get('theme') === 'ink' ? '&turn=1' : ''));
    }
    // then(): the pieces of f that show are there (or can't be had)
    function painted(f, then) {
      f.then = then;
      wantTiles(f);
      if (!f.tiles.filter(function (t) { return t.im && !t.ok; }).length) { f.then = null; then(); }
    }
    function pageCount() { return 'Page ' + (part + 1) + ' of ' + book.pages; }
    // the printed page we are at, from 0: also in the running text. There several begin on one screen:
    // the one that was asked for is the one we are at as long as its beginning is on the screen (page 3
    // shown as text and as pages again was page 2, where it began low on the screen: 31 Dec 2026).
    var told = -1;
    function printed() {
      if (!book || !book.pages) return -1;
      if (!as) return part;
      var f = flows[part], best = -1, i, l;
      if (f && f.pages) {
        var top = f.el.getBoundingClientRect().top, y = scrolls ? into() : f.pages[at].off;
        l = f.el.querySelectorAll('a[id="b-pg' + told + '"]');
        if (l.length) {
          var mid = l[0].getBoundingClientRect();
          mid = (mid.top + mid.bottom) / 2 - top;
          if (mid >= y - 2 && mid < (scrolls || at === f.pages.length - 1 ? y + H : f.pages[at + 1].off)) return told;
        }
        l = f.el.querySelectorAll('a[id^="b-pg"]');
        for (i = 0; i < l.length; i++) if (l[i].getBoundingClientRect().top - top <= y + 0.35 * H) best = +l[i].id.slice(4);
      }
      for (i = 0; best < 0 && i < book.pageParts.length; i++) if (book.pageParts[i] === part) best = i;
      return Math.max(0, best);
    }
    function toPage(n) {
      n = Math.max(0, Math.min(book.pages - 1, n));
      if (!as) return go(n, function () { return 0; });
      told = n;
      go(book.pageParts[n], function (f) { return pageOfID(f, 'pg' + n); });
    }
    // a bookmark or a highlight made in the pages, looked at in the running text, or the other way round
    function here(x) {
      if (!book || !book.pages || (x.as || '') === as) return x;
      var pn = Math.max(0, Math.min(book.pages - 1, x.pg === undefined ? x.p : x.pg)), y = U.extend({}, x);
      y.p = as ? book.pageParts[pn] : pn;
      y.b = 0; y.f = 0; y.u = 0;
      y.id0 = 'pg' + pn;
      return y;
    }
    function lookAhead() {
      clearTimeout(ahead);
      ahead = setTimeout(function () {
        if (closed) return;
        tidy();
        if (part + 1 < book.parts.length) flow(part + 1, joined);
        if (part > 0) flow(part - 1, joined);
      }, 500);
    }

    // a part beside this one is ready: under or over it, but never under a moving finger
    function joined() {
      if (closed || !scrolls || !flows[part] || !flows[part].pages) return;
      if (finger) { setTimeout(joined, 300); return; }
      stack();
    }

    // -------------------------------------------------- places

    // a place is a block of the part and how far into it: it stays the same
    // place when the text gets larger
    function placeOf(f, n) {
      var ln = f.m.lines[scrolls ? topLine(f) : f.pages[n].line];
      if (!ln) return { p: part, b: 0, f: 0 };
      return { p: part, b: ln.block, f: Math.round(ln.at / f.m.blocks[ln.block].n * 1000) / 1000 };
    }
    function lineAt(f, pl) {
      var b = f.m.blocks[Math.min(pl.b || 0, f.m.blocks.length - 1)];
      return b ? b.from + Math.min(b.n - 1, Math.floor((pl.f || 0) * b.n + 0.01)) : 0;
    }
    function pageAt(f, pl) {
      if (pl.id0 && as) return pageOfID(f, pl.id0);
      var i = lineAt(f, pl);
      if (f.m.lines[i]) exact = f.m.lines[i].top;
      return pageOfLine(f, i);
    }
    // where in the part the place just asked for is, for the finger's way of reading (go, relay)
    var exact = null;
    // the first line on the screen where a chapter's last ones stand above the
    // next, whose part this already counts as: kept, so that they aren't
    // skipped when the book is opened again
    function firstSeen() {
      var f = scrolls && flows[part - 1];
      if (!f || !f.pages || f.el.style.visibility === 'hidden' || topNow() > flows[part].y - 3) return null;
      var t = topNow() - f.y, l = f.m.lines, i = l.length;
      while (i > 0 && l[i - 1].top >= t - 2) i--;
      return i < l.length ? { p: part - 1, b: l[i].block, f: Math.round(l[i].at / f.m.blocks[l[i].block].n * 1000) / 1000 } : null;
    }
    function pageOfLine(f, ln) {
      for (var i = f.pages.length - 1; i > 0; i--) if (f.pages[i].line <= ln) return i;
      return 0;
    }
    function pageOfID(f, id) {
      var a = id && f.el.querySelector('[id="b-' + id.replace(/["\\]/g, '\\$&') + '"]');
      exact = null;
      if (!a) return 0;
      var y = a.getBoundingClientRect(), base = f.el.getBoundingClientRect().top, t = (y.top + y.bottom) / 2 - base;
      exact = y.top - base;
      for (var i = f.pages.length - 1; i > 0; i--) if (f.pages[i].off <= t + 1) return i;
      return 0;
    }
    function percent() {
      var f = flows[part];
      if (!f || !f.pages) return 0; // the book is there, its first page still on its way
      if (part === book.parts.length - 1 && (scrolls ? into() + H >= partHigh(f) - 2 : at === f.pages.length - 1)) return 100;
      return Math.min(99.9, (sums[part] + book.parts[part] * (scrolls ? Math.max(0, Math.min(1, into() / Math.max(1, partHigh(f)))) : at / f.pages.length)) / total * 100);
    }
    // the line of the contents we are under
    function entry(from) {
      var best = -1, f = flows[part];
      for (var i = 0; i < book.toc.length; i++) {
        var t = book.toc[i];
        if (t.part < part || (t.part === part && (!t.id || pageOfID(f, t.id) <= from))) best = i;
        else if (t.part > part) break;
      }
      return best;
    }

    // -------------------------------------------------- showing

    // to: scrolled there exactly; without it (and turning pages) the page's first line is at the top
    function show(n, keep, to) {
      var f = flows[part], k;
      at = Math.max(0, Math.min(f.pages.length - 1, n));
      var one = f.pages[at];
      if (scrolls) {
        clipEl.style.height = H + 'px';
        stack();
        to = Math.floor(typeof to === 'number' ? to : one.off);
        to = f.y + (f.m.lines[0] && to > f.m.lines[0].top ? to : 0); // the part's first line: with the room over it
        if (!followed()) tail.style.top = to + H - 1 + 'px';
        clipEl.scrollTop = to;
        pg.update();
      } else {
        f.el.style.left = -(one.x || 0) + 'px';
        for (k in flows) if (flows.hasOwnProperty(k) && flows[k].el && flows[k] !== f) flows[k].el.style.visibility = 'hidden';
        f.el.style.top = -one.off + 'px';
        clipEl.style.height = one.h + 'px';
        f.el.style.visibility = '';
      }
      if (!keep) { anchor = placeOf(f, at); save(); }
      tiles();
      status();
    }
    // the line below, the menu and the ribbon say where we are
    function status() {
      var f = flows[part];
      var pc = percent(), e = entry(at), name = e >= 0 ? book.toc[e].title : book.title || (book.pages ? title : '');
      walked(f);
      var left1 = toRead(f), t1 = lasts(left1.chapter);
      right.textContent = (L.foot === 'time' ? t1 + ' left' : paged() ? pageCount() : (at + 1) + ' of ' + f.pages.length) + '  ·  ' + Math.floor(pc) + '%';
      footLeft(name, e);
      fTitle.textContent = name;
      fBar.style.width = Math.max(1, pc) + '%';
      // (each half whole here too: "Page 1 of 10 · 34% of / the book" in Mono at 140 %, 27 Dec 2026)
      fSub.innerHTML = U.esc((paged() ? pageCount() : 'Page ' + (at + 1) + ' of ' + f.pages.length) + '  \u00B7  ').replace(/ /g, '&nbsp;') + '<wbr>' + (Math.floor(pc) + '% of the book').replace(/ /g, '&nbsp;');
      // (each half stays whole when the line is too long for both)
      fTime.innerHTML = ('Left: ' + t1 + ' in this chapter  \u00B7  ').replace(/ /g, '&nbsp;') + '<wbr>' + (lasts(left1.book) + ' in the book').replace(/ /g, '&nbsp;');
      var on = !!marksHere().length;
      if (on !== marked) { marked = on; U.toggleClass(ribbon, 'on', on); p.setActions(actions(on)); }
      if (menuOpen()) cover();
      U.each([prevCh, nextCh], function (b, i) { b.setAttribute('aria-label', (i ? 'Next ' : 'Previous ') + (paged() && !book.toc.length ? 'page' : 'chapter')); });
      prevCh.disabled = step(-1) === null;
      nextCh.disabled = step(1) === null;
      lookAhead();
    }
    // The left of the line under the page: the way back, a word of the
    // Companion's at a chapter's end, or the chapter's name. It has all the room
    // the right leaves it (it kept 9.5 rem free whatever stood there, and names
    // were cut beside "3 of 9 · 12%"). A word of the Companion's is never cut:
    // the short one, or the chapter's name as ever.
    function footLeft(name, e) {
      var word = trail.length ? null : footWord(e);
      left.textContent = trail.length ? '‹ Back to where you were' : word ? word[0] : name;
      U.toggleClass(left, 'link', !!trail.length);
      left.style.right = Math.ceil(right.offsetWidth + 1.2 * rem()) + 'px';
      if (trail.length && left.scrollWidth > left.clientWidth) left.textContent = '‹ Back'; // large text: no room for all of it
      if (word && left.scrollWidth > left.clientWidth) { left.textContent = word[1]; if (left.scrollWidth > left.clientWidth) left.textContent = name; }
    }
    // -------------------------------------------------- how long it still takes

    // how far into the part the page is, 0 to 1
    function deep(f) { return scrolls ? Math.max(0, Math.min(1, into() / Math.max(1, partHigh(f)))) : f.pages[at].line / Math.max(1, f.m.lines.length); }
    // letters from here to the end of the chapter (the next line of the contents) and of the book
    function toRead(f) {
      var d = deep(f), rest = (1 - d) * f.chars, each = book.parts[part] > 0 ? f.chars / book.parts[part] : 1, next = step(1), out = { chapter: rest, book: rest };
      for (var n = part + 1; n < book.parts.length; n++) {
        out.book += book.parts[n] * each;
        if (!next || n < next.part) out.chapter += book.parts[n] * each;
      }
      if (next && next.part === part) out.chapter = Math.max(0, f.pages[pageOfID(f, next.id)].line / Math.max(1, f.m.lines.length) - d) * f.chars;
      return out;
    }
    var pace = +db().peek('pace', 0) || 0, step0 = null;
    function lasts(chars) {
      var m = Math.round(chars / (pace || PACE));
      return m < 1 ? '1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');
    }
    // a page read from its top to its foot says how fast (a jump, a pause and a page only turned over don't)
    function walked(f) {
      var c = deep(f) * f.chars, now = Date.now(), was = step0;
      if (paged()) pageWalked(f, now);
      if (was && was.p === part && Math.abs(was.c - c) < 1) return;
      step0 = { p: part, c: c, t: now };
      if (!was) return;
      if (was.p !== part) {
        if (part === was.p + 1 && percent() >= 99.5) tellPet(); // a last chapter of one page
        return;
      }
      var d = c - was.c, v = d / ((now - was.t) / 60000);
      if (d > 0 && d < 1.7 * f.chars / f.pages.length && now - was.t < 300000 && v > 150 && v < 5000) {
        pace = pace ? pace * 0.92 + v * 0.08 : PACE * 0.7 + v * 0.3;
        if (!paged()) readWith(d / Math.max(1, f.chars / f.pages.length), now - was.t);
      }
      if (percent() >= 99.5) tellPet(); // the last page: it hears of it now
    }
    // A book of pages (a PDF, a comic) has pictures, and letters only sometimes:
    // the next page, or the next screen of this one, after a while on it, was
    // read. Four seconds for a whole page is leafing.
    var step1 = null;
    function pageWalked(f, now) {
      var sh = scrolls ? Math.max(0, Math.min(1, into() / Math.max(1, partHigh(f)))) : at / Math.max(1, f.pages.length), was = step1;
      if (was && was.p === part && Math.abs(was.sh - sh) < 0.01) return;
      step1 = { p: part, sh: sh, t: now };
      if (!was) return;
      var on = was.p === part ? sh - was.sh : part === was.p + 1 ? 1 - was.sh : 0, ms = now - was.t;
      if (on > 0.05 && on <= 1 && ms > 4000 * on && ms < 600000) readWith(on, ms);
    }

    // -------------------------------------------------- the Companion reads along

    // (ui/js/petaround.js, kernel/petread.go.) What is read is counted for it,
    // ten pages at a time and when the book is closed. Behind its button in the
    // menu: who is who up to this page, and questions about the chapter. Under
    // the page it sits only when wanted, with a word at a chapter's end.
    var along = { pages: 0, ms: 0, end: false }, seated = '', petThere = null;
    function names(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]; }
    function readWith(pages, ms) {
      along.pages += pages;
      along.ms += ms;
      if (along.pages >= 10) tellPet();
    }
    function tellPet() {
      var f = flows[part];
      if (!book || !f || !f.pages || !KOS.pet) return;
      var pct = percent(), ends = pct >= 99.5 && !along.end;
      if (along.pages < 0.5 && !ends) return;
      if (ends) along.end = true;
      KOS.pet.read({ path: path, title: book.title || title, author: book.author || '', pages: Math.round(along.pages), minutes: Math.round(along.ms / 6000) / 10,
        percent: Math.round(pct * 10) / 10, left: Math.round(toRead(f).book / (pace || PACE)) });
      along.pages = 0;
      along.ms = 0;
    }
    // the letters of the part that stand before el
    function lettersBefore(f, el) {
      var w = document.createTreeWalker(f.el, NodeFilter.SHOW_TEXT, null, false), n, u = 0;
      while ((n = w.nextNode())) {
        if (el.compareDocumentPosition(n) & 20) break; // (4: it follows el, 16: it is in el)
        u += n.nodeValue.length;
      }
      return u;
    }
    // How far has been read: the part, and the letters of it up to the foot of
    // this page. Of a paragraph that goes on overleaf, the share of its lines
    // that are on this page: full lines hold more than their share, so this
    // never reaches past the foot. (-1: all of the part.)
    function readTo() {
      var f = flows[part], l = f.m.lines, end;
      if (paged() || !l.length) return { part: part, u: -1 };
      if (scrolls) { var low = into() + H; for (end = l.length; end > 0 && l[end - 1].low > low + 1; end--) { /* the first line that is not whole on the screen */ } }
      else end = at + 1 < f.pages.length ? f.pages[at + 1].line : l.length;
      if (end >= l.length) return { part: part, u: -1 };
      var ln = l[end], b = f.m.blocks[ln.block];
      return { part: part, u: lettersBefore(f, b.el) + (ln.at ? Math.floor(b.el.textContent.length * ln.at / b.n) : 0) };
    }
    function chapterOf(n) {
      var name = '';
      U.each(book.toc, function (t) { if (t.part <= n) name = t.title; });
      return name;
    }
    function whoURL(to, more) { return '/api/pet/who?path=' + encodeURIComponent(path) + (as ? '&as=' + as : '') + '&part=' + to.part + '&u=' + to.u + (more || ''); }
    // it reads on to this page, a little at a time: said(share) meanwhile, then done(err, answer)
    function readOn(url, alive, said, done) {
      KOS.get(url, function (err, d) {
        if (!alive()) return;
        if (err || !d) return done(err || new Error('No answer.'));
        if (!d.done) { said(d.of > 0 ? d.next / d.of : 0); return readOn(url, alive, said, done); }
        done(null, d);
      });
    }
    function petMenu() {
      var g = KOS.pet.here('reader');
      if (!g || !book) return;
      ui.menu(g.name + ' reads along', [
        { label: 'Who is who', kind: 'Who is who', sub: 'Up to this page, and no further', onclick: whoPage },
        { label: 'Ask me about this chapter', kind: 'Quiz', sub: 'Questions from the book’s own words', onclick: function () { quizPage(0); } },
        { label: 'Reading together', kind: 'Reading together', sub: 'Pages, your streak and the words you looked up', onclick: function () { tellPet(); KOS.shell.launch('pet', { page: 'reading' }, { stack: true }); } },
        { label: 'Talk with ' + g.name, kind: 'Talk', sub: 'The book waits where it is', onclick: function () { tellPet(); KOS.pettalk.go(); } }
      ]);
    }
    function whoPage() {
      var g = KOS.pet.here('reader'), to = readTo(), c = ui.page({ title: 'Who is who' }), gone = false;
      c.onClose = function () { gone = true; };
      function leave() { menu(false); KOS.shell.back(); }
      function wait(share) {
        ui.clear(c.body);
        c.body.appendChild(ui.empty('pet', (g ? g.name : 'It') + ' reads on to your page', share > 0 ? Math.round(share * 100) + '% of the way' : 'A moment…'));
        c.refreshPager();
      }
      function there(x, what) {
        var ch = chapterOf(x.part);
        var r = ui.row({ title: U.quote(x.text), titleWrap: true, sub: what + (ch ? '  ·  ' + ch : ''), cls: 'rd-found tap', chevron: true });
        r.setAttribute('data-kind', what);
        return r;
      }
      function one(x) {
        ui.sheet(x.name, function (el, close) {
          var l = h('div', { cls: 'list boxed' });
          function row(at, what) {
            var r = there(at, what);
            ui.tap(r, function () { close(); leave(); toHit(at); });
            l.appendChild(r);
          }
          if (x.first) row(x.first, 'First met');
          if (x.last && (!x.first || x.last.part !== x.first.part || x.last.at !== x.first.at)) row(x.last, 'Last seen');
          el.appendChild(l);
          el.appendChild(h('div', { cls: 'small muted rd-who-n', text: 'Named ' + x.n + (x.n === 1 ? ' time' : ' times') + ' so far' + (x['with'] && x['with'].length ? ', most often with ' + names(x['with']) + '.' : '.') }));
        });
      }
      function list(title, l) {
        if (!l || !l.length) return;
        c.body.appendChild(h('div', { cls: 'caps section-title', text: title }));
        var box = h('div', { cls: 'list boxed' });
        U.each(l, function (x) {
          // (how often at the row's end, as a value: under the name it stood before whom it is named with, and that line broke before its last name in Mono at 140 %)
          box.appendChild(ui.row({ title: x.name, sub: x['with'] && x['with'].length ? 'With ' + names(x['with'].slice(0, 2)) : '', wrap: true, end: x.n === 1 ? 'Once' : x.n + ' times', chevron: true, onclick: function () { one(x); } }));
        });
        c.body.appendChild(box);
      }
      function start() {
        wait(0);
        readOn(whoURL(to), function () { return !gone; }, wait, function (err, d) {
          ui.clear(c.body);
          if (err) c.body.appendChild(ui.empty('pet', 'It lost its place', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: start }));
          else if (!(d.people || []).length && !(d.others || []).length) c.body.appendChild(ui.empty('pet', 'Nobody yet', 'A name comes up here once it has been read a few times.'));
          else {
            c.body.appendChild(h('div', { cls: 'small muted rd-who-top', text: 'Up to the page you are on. Nothing from later in the book.' }));
            list('People', d.people);
            list('Places and other names', d.others);
          }
          c.refreshPager();
        });
      }
      ctx.show(c);
      start();
    }
    // Questions about the chapter, as far as it was read. round: another set of them.
    function quizPage(round) {
      var g = KOS.pet.here('reader'), to = readTo(), e = entry(at), from = e >= 0 && book.toc[e].part <= part ? book.toc[e].part : part;
      var c = ui.page({ title: 'Questions' }), gone = false, day = Math.floor(Date.now() / 86400000);
      c.onClose = function () { gone = true; };
      function leave() { menu(false); KOS.shell.back(); }
      function wait(share) {
        ui.clear(c.body);
        c.body.appendChild(ui.empty('pet', (g ? g.name : 'It') + ' thinks of questions', share > 0 ? Math.round(share * 100) + '% of the way' : 'A moment\u2026'));
        c.refreshPager();
      }
      function start() {
        wait(0);
        readOn(whoURL(to, '&quiz=1&from=' + from + '&seed=' + (day * 31 + part * 7 + round)), function () { return !gone; }, wait, function (err, d) {
          var asks = !err && d.quiz && d.quiz.asks || [];
          ui.clear(c.body);
          if (err) c.body.appendChild(ui.empty('pet', 'It lost its place', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: start }));
          else if (!asks.length) c.body.appendChild(ui.empty('pet', 'Too little to ask about', 'A few pages more of this chapter, and ' + (g ? g.name : 'it') + ' has questions.'));
          else {
            return KOS.pet.round(c, {
              title: 'Questions',
              asks: asks.map(function (a) {
                return { ask: a.ask, text: a.text ? U.quote(a.text) : '', right: a.right, where: a.where,
                  choices: a.kind === 'first' ? a.choices.map(function (x) { return U.quote(x); }) : a.choices };
              }),
              whereLabel: 'Read it there',
              where: function (a) { leave(); toHit(a.where); },
              again: function () { KOS.shell.back(); quizPage(round + 1); },
              leave: leave, leaveLabel: 'Back to the book',
              done: function (right, of, answers, say) {
                KOS.post('/api/pet/who', { right: right, of: of }, function (err2, r) {
                  if (gone || err2 || !r) return;
                  say(r.say + (r.leaves ? ' ' + r.leaves + (r.leaves === 1 ? ' new leaf.' : ' new leaves.') : ''));
                  KOS.pet.changed();
                });
              }
            });
          }
          c.refreshPager();
        });
      }
      ctx.show(c);
      start();
    }
    // Under the page: its picture where the chapter's name begins, as it is now.
    function seatIt() {
      var g = KOS.pet && KOS.pet.here('foot'), key = g ? [g.name, g.kind, g.age, g.mood, g.wish, g.asleep].join('|') : '';
      U.toggleClass(p.el, 'rd-with', !!g);
      if (key === seated) return;
      seated = key;
      seat.innerHTML = '';
      if (!g) return;
      // (a portrait is a tenth higher than wide: the seat is made so; one picture a change, never one a page)
      var px = Math.round(seat.offsetWidth * ui.panelRatio());
      if (px > 0) KOS.get('/api/pet/glance?w=' + px, function (err, r) {
        if (err || !r || !r.pet || !r.pet.picture || seated !== key || closed) return;
        seat.innerHTML = r.pet.picture;
        var el = seat.firstChild;
        if (!el || !el.getAttribute) return;
        el.style.width = (+el.getAttribute('width') / ui.panelRatio()) + 'px';
        el.style.height = (+el.getAttribute('height') / ui.panelRatio()) + 'px';
        if (r.pet.label) seat.setAttribute('aria-label', r.pet.label);
      });
    }
    // its word at a chapter's end: on the last page before the next line of the contents, and on the book's last
    function footWord(e) {
      var g = KOS.pet && KOS.pet.here('foot'), f = flows[part];
      if (!g || !f || !f.pages || paged()) return '';
      var lastOfPart = scrolls ? into() + H >= partHigh(f) - 2 : at === f.pages.length - 1;
      var end = part === book.parts.length - 1 && lastOfPart, next = step(1), over = end;
      if (!over && next && book.toc.length) {
        if (next.part === part) over = !scrolls && pageOfID(f, next.id) === at + 1;
        else over = lastOfPart && next.part === part + 1;
      }
      // (what it makes of whom the chapter named most: asked for a page before, so that it is there with
      // the chapter's last page, and that page is drawn once; at a part's end alone, for a part's text goes on
      // behind a chapter that ends in its middle, and what is not read yet is not spoken of)
      if (!scrolls && !g.asleep && f.kosMind === undefined && at >= f.pages.length - 2) mindOf(f, end);
      if (!over) return null;
      return f.kosMind && e % 3 !== 2 ? [f.kosMind, KOS.pet.words.chapter(g, e, end, true)] : [KOS.pet.words.chapter(g, e, end), KOS.pet.words.chapter(g, e, end, true)];
    }
    function mindOf(f, end) {
      f.kosMind = '';
      if (/^de/.test(String(book.lang || book.language || ''))) return; // (every noun has a capital there)
      var name = KOS.pet.names(f.el ? f.el.textContent : '');
      if (name) KOS.pet.mind(path, name, end || part === book.parts.length - 1, function (text) { if (!closed) f.kosMind = text; });
    }
    // what is known of it has changed (it hatched, Quiet, a switch in Settings, its app locked)
    function petChanged(g) {
      var there = g && KOS.pet.here('reader') ? g.name : null, was = petThere;
      petThere = there;
      if (closed || !book) return;
      if (there !== was) p.setActions(actions(!!marked));
      seatIt();
      // (not status(): that would take this for a page turned, and count the pace anew)
      if (flows[part] && flows[part].pages) { var e = entry(at); footLeft(e >= 0 ? book.toc[e].title : book.title || (book.pages ? title : ''), e); }
    }

    // -------------------------------------------------- highlights

    function highs() { return ((db().peek('highs', {}) || {})[path] || { l: [] }).l || []; }
    function setHighs(l) {
      var all = U.extend({}, db().peek('highs', {}) || {});
      l.sort(function (a, b) { return a.p - b.p || a.u - b.u; });
      if (l.length) all[path] = { title: title, author: (book && book.author) || '', l: l.slice(0, 1000) }; else delete all[path];
      db().put('highs', all);
    }
    function highOf(id) { var out = null; U.each(highs(), function (x) { if (x.id === id) out = x; }); return out; }
    function bare(t) { return t.replace(/[\s\u00AD]+/g, ''); }
    // where a highlight's words are: at its letters, or (the book was cleaned
    // differently since) the place nearest to them with the same words
    function rangeOf(f, x) {
      var r = stretch(f, x.u, x.n), want = bare(x.text);
      if (r && bare(r.toString()) === want) return r;
      var t = f.el.textContent, i = -1, best = -1, first = x.text.split(/\s/)[0];
      while ((i = t.indexOf(first, i + 1)) >= 0) if (bare(t.substr(i, x.n + 40)).indexOf(want) === 0 && (best < 0 || Math.abs(i - x.u) < Math.abs(best - x.u))) best = i;
      return best < 0 ? null : stretch(f, best, x.n);
    }
    // the letters before a range's start, in its part's text
    function lettersTo(f, node, off) {
      var w = document.createTreeWalker(f.el, NodeFilter.SHOW_TEXT, null, false), n, u = 0;
      while ((n = w.nextNode())) { if (n === node) return u + off; u += n.nodeValue.length; }
      return -1;
    }
    function ink(f, x) {
      var r = rangeOf(f, x);
      if (!r) return;
      var w = document.createTreeWalker(f.el, NodeFilter.SHOW_TEXT, null, false), n, on = false, l = [];
      while ((n = w.nextNode())) {
        if (n === r.startContainer) on = true;
        if (on) l.push([n, n === r.startContainer ? r.startOffset : 0, n === r.endContainer ? r.endOffset : n.nodeValue.length]);
        if (n === r.endContainer) break;
      }
      U.each(l, function (a) {
        if (a[2] <= a[1] || !/\S/.test(a[0].nodeValue.slice(a[1], a[2]))) return;
        var one = document.createRange(), e = h('span', { cls: 'rd-hl' + (x.note ? ' noted' : ''), 'data-h': x.id });
        one.setStart(a[0], a[1]);
        one.setEnd(a[0], a[2]);
        one.surroundContents(e);
      });
    }
    function rub(id) {
      U.each(Object.keys(flows), function (k) {
        if (!flows[k].el) return;
        var l = flows[k].el.querySelectorAll('.rd-hl'), i, up;
        for (i = 0; i < l.length; i++) {
          if (l[i].getAttribute('data-h') !== id) continue;
          up = l[i].parentNode;
          while (l[i].firstChild) up.insertBefore(l[i].firstChild, l[i]);
          up.removeChild(l[i]);
          up.normalize();
        }
      });
    }
    // Highlighted: the words between the two handles. What they lie over
    // becomes one highlight with them, and a note on it stays.
    function highlight(s) {
      var f = flows[part], r = s.range, u, end, k, gone = [], note = '';
      for (k in flows) if (flows.hasOwnProperty(k) && flows[k].el && flows[k].el.contains(r.startContainer.parentNode)) { f = flows[k]; break; }
      var p1 = k === undefined ? part : +k;
      if (!f.el.contains(r.endContainer.parentNode)) return ui.toast('Highlight one chapter at a time');
      u = lettersTo(f, r.startContainer, r.startOffset);
      end = lettersTo(f, r.endContainer, r.endOffset);
      if (u < 0 || end <= u) return;
      // held inside a highlight: what can be done with it (at the top of the
      // page a tap opens the reader's own menu)
      var over = null;
      U.each(highs(), function (x) { if ((x.as || '') === as && x.p === p1 && x.u <= u && x.u + x.n >= end) over = x.id; });
      if (over) return highMenu(over);
      U.each(highs(), function (x) {
        if ((x.as || '') !== as || x.p !== p1 || x.u >= end || x.u + x.n <= u) return;
        u = Math.min(u, x.u); end = Math.max(end, x.u + x.n);
        if (x.note) note += (note ? '\n' : '') + x.note;
        gone.push(x.id);
      });
      U.each(gone, rub);
      r = stretch(f, u, end - u);
      var e = entry(at), x = { id: U.uid(), p: p1, u: u, n: end - u, text: r.toString().replace(/\u00AD/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, ''), as: as || undefined, pg: as ? printed() : undefined, name: e >= 0 ? book.toc[e].title : '', pct: Math.round(percent() * 10) / 10, at: Date.now() };
      if (note) x.note = note;
      setHighs(highs().filter(function (y) { return gone.indexOf(y.id) < 0; }).concat([x]));
      ink(f, x);
      ui.toast('Highlighted', { action: 'Note', onaction: function () { noteOn(x.id); } });
    }
    function unhighlight(id, then) {
      var was = highs(), x = highOf(id);
      rub(id);
      setHighs(was.filter(function (y) { return y.id !== id; }));
      if (then) then();
      ui.toast('Highlight removed', { action: 'Undo', onaction: function () {
        setHighs(highs().concat([x]));
        inked(x);
        if (then) then();
      } });
    }
    function noteOn(id, then) {
      var x = highOf(id);
      if (!x) return;
      ui.prompt(x.note ? 'Your note' : 'Add a note', { message: U.quote(x.text.length > 120 ? x.text.slice(0, 117) + '\u2026' : x.text), value: x.note || '', placeholder: 'Your note', multiline: true, ok: 'Keep' }, function (v) {
        x.note = v.replace(/^\s+|\s+$/g, '');
        if (!x.note) delete x.note;
        setHighs(highs().map(function (y) { return y.id === id ? x : y; }));
        rub(id);
        inked(x);
        if (then) then();
      });
    }
    function inked(x) { x = here(x); if (flows[x.p] && flows[x.p].el) ink(flows[x.p], x); }
    function from() { return title + (book.author ? ', ' + book.author : ''); } // for a note
    // a tap on highlighted words
    function highMenu(id) {
      var x = highOf(id);
      if (!x) return;
      ui.sheet('Highlight', function (el, close) {
        el.appendChild(h('div', { cls: 'wd-w wd-long', text: U.quote(x.text) }));
        if (x.note) el.appendChild(h('div', { cls: 'rd-hnote', text: x.note }));
        function item(icon, label, fn) { el.appendChild(h('button', { cls: 'menu-item hang', html: KOS.icon(icon) + U.esc(label), onclick: function () { close(); fn(); } })); }
        item('edit', x.note ? 'Change the note' : 'Add a note', function () { noteOn(id); });
        if (KOS.apps.get('notes') && KOS.kids.allows('notes')) item('notes', 'Copy to Notes', function () { ui.words.note(x.text + (x.note ? '\n\n' + x.note : ''), from()); });
        item('copy', 'Copy', function () { KOS.clip.put(x.text); ui.toast('Copied: hold a text field to paste it'); });
        item('trash', 'Remove the highlight', function () { unhighlight(id); });
      });
    }
    // to a highlight: the page its first words are on
    function toHigh(x) {
      x = here(x);
      go(x.p, function (f) {
        var r = rangeOf(f, x);
        if (!r) return 0;
        var y = r.getClientRects()[0] || r.getBoundingClientRect(), t = (y.top + y.bottom) / 2 - f.el.getBoundingClientRect().top, n = 0;
        for (var i = f.pages.length - 1; i > 0 && !n; i--) if (f.pages[i].off <= t) n = i;
        exact = Math.max(0, t - H / 3);
        return n;
      });
    }

    // -------------------------------------------------- bookmarks

    var marked = false;
    function marks() { return (db().peek('marks', {}) || {})[path] || []; }
    function setMarks(l) {
      var all = U.extend({}, db().peek('marks', {}) || {});
      if (l.length) all[path] = l.slice(0, 300); else delete all[path];
      db().put('marks', all);
    }
    function without(l, gone) { // the store hands out copies: told apart by when they were made
      return l.filter(function (m) { for (var i = 0; i < gone.length; i++) if (gone[i].at === m.at && gone[i].p === m.p) return false; return true; });
    }
    // the bookmarks on this page, whatever the size of the text is now
    function marksHere() {
      var f = flows[part];
      return marks().filter(function (m) {
        if ((m.as || '') !== as || m.p !== part) return false;
        if (!scrolls) return pageAt(f, m) === at;
        var l = f.m.lines[lineAt(f, m)], t = into(); // its line is on the screen
        return !!l && l.low > t && l.top < t + H - 4;
      });
    }
    function firstWords() {
      var f = flows[part], ln = f.m.lines[scrolls ? topLine(f) : f.pages[at].line];
      if (paged() && f.page.words.length < 4) return 'Page ' + (part + 1);
      if (!ln) return 'Page ' + (at + 1);
      var b = f.m.blocks[ln.block], t = b.el.textContent.replace(/\s+/g, ' ').replace(/^ | $/g, ''), next = f.m.blocks[ln.block + 1];
      if (ln.at) t = '…' + t.slice(Math.floor(t.length * ln.at / b.n)).replace(/^\S* /, '');
      else if (t.length < 40 && next) t += (t ? ' · ' : '') + next.el.textContent.replace(/\s+/g, ' ');
      return t ? (t.length > 110 ? t.slice(0, 110).replace(/ \S*$/, '') + '…' : t) : 'A picture';
    }
    function bookmark() {
      if (!book || !flows[part] || !flows[part].pages) return;
      var here = marksHere(), l = marks();
      if (here.length) setMarks(without(l, here));
      else {
        var e = entry(at), pl = placeOf(flows[part], at);
        l = l.concat([{ p: pl.p, b: pl.b, f: pl.f, pct: Math.round(percent() * 10) / 10, at: Date.now(), as: as || undefined, pg: as ? printed() : undefined, text: firstWords(), name: e >= 0 ? book.toc[e].title : '' }]);
        l.sort(function (a, b) { return a.p - b.p || a.b - b.b || a.f - b.f; });
        setMarks(l);
      }
      ui.toast(here.length ? 'Bookmark removed' : 'Bookmarked');
      status();
    }

    // -------------------------------------------------- found words

    var hit = null; // the word shown white on black
    function unhit() {
      if (hit && hit.parentNode) {
        var up = hit.parentNode;
        while (hit.firstChild) up.insertBefore(hit.firstChild, hit);
        up.removeChild(hit);
        up.normalize();
      }
      hit = null;
    }
    // the letters from..from+len of a part's text → a range, or null
    function stretch(f, from, len) {
      var w = document.createTreeWalker(f.el, NodeFilter.SHOW_TEXT, null, false), n, u = 0, r = document.createRange(), on = false;
      while ((n = w.nextNode())) {
        var end = u + n.nodeValue.length;
        if (!on && from < end) { r.setStart(n, from - u); on = true; }
        if (on && from + len <= end) { r.setEnd(n, from + len - u); return r; }
        u = end;
      }
      return null;
    }
    function toHit(x) {
      if (anchor) trail.push(anchor);
      go(x.part, function (f) {
        unhit();
        var r = stretch(f, x.at, x.len);
        if (!r) return 0;
        var y = r.getBoundingClientRect(), t = (y.top + Math.min(y.bottom, y.top + 40)) / 2 - f.el.getBoundingClientRect().top, n = 0;
        for (var i = f.pages.length - 1; i > 0 && !n; i--) if (f.pages[i].off <= t) n = i;
        exact = Math.max(0, t - H / 3);
        if (r.startContainer === r.endContainer) { hit = h('span', { cls: 'rd-hit' }); r.surroundContents(hit); }
        return n;
      });
    }

    // go to part n: where(f) says which page
    function go(n, where, keep) {
      var mine = goal = { n: n };
      // what was fetched ahead and isn't it, stands in its way
      if (paged()) { clearTimeout(ahead); for (var o in flows) if (flows.hasOwnProperty(o) && +o !== n && +o !== part && (!flows[o].el || flows[o].wait.length || flows[o].then)) drop(+o); }
      flow(n, function (f, err) {
        if (goal !== mine) return; // somewhere else was asked for since
        goal = null;
        if (!f) return ui.alert('This part can’t be shown', err ? err.message : '');
        part = n;
        msg.style.display = 'none';
        exact = null;
        var pgn = where(f);
        show(pgn, keep, exact);
        // A jump leaves the pages it came from far behind. Where pages are pictures they go at once,
        // megabytes each, and not with the look ahead half a second later, which every further jump
        // puts off: seven pages gone to one after another kept seven pages' pictures (the self-test
        // "Under a finger", 28 Dec 2026, whose wait before it had never waited).
        if (paged()) tidy();
      });
    }
    function turn(d) {
      // (a page that is laid out but not shown yet, its picture still on the way, can't be turned: the turn
      // was made on it unseen, and undone when the picture came. 30 Dec 2026)
      if (!book || !shown(part)) return;
      unhit();
      if (scrolls) return screenful(d);
      var n = at + d;
      if (n >= 0 && n < flows[part].pages.length) show(n);
      else if (n < 0 && part > 0) go(part - 1, function (f) { return f.pages.length - 1; });
      else if (n > 0 && part < book.parts.length - 1) go(part + 1, function () { return 0; });
      else return ui.toast(d < 0 ? 'This is the first page' : 'The end of the book');
      KOS.screen.changed(0.5);
    }
    // the finger's way: on by what fits, from the first line that couldn't be read whole
    function screenful(d) {
      var f = flows[part], l = f.m.lines, t = into(), to = null, i;
      if (d > 0) {
        for (i = 0; i < l.length && to === null; i++) if (l[i].low > t + H + 1) to = l[i].top <= t + 2 ? t + H : l[i].top;
        if (to === null) {
          if (part < book.parts.length - 1) go(part + 1, function () { return 0; });
          else return ui.toast('The end of the book');
        }
      } else {
        for (i = 0; i < l.length && to === null; i++) if (l[i].top >= t - H) to = l[i].top;
        if (t <= 4) {
          if (part > 0) return go(part - 1, function (g) { exact = Math.max(0, g.el.offsetHeight - H); return g.pages.length - 1; });
          return ui.toast('This is the first page');
        }
        if (to === null || to >= t - 2) to = t - H;
      }
      if (to !== null) {
        clipEl.scrollTop = f.y + Math.max(0, Math.floor(to));
        pg.update();
        clearTimeout(late);
        settled();
      }
      KOS.screen.changed(0.5);
    }
    // the contents' line before or after the one we are under, or null
    function step(d) {
      if (!book.toc.length) return part + d >= 0 && part + d < book.parts.length ? { part: part + d } : null;
      var e = entry(at), first = e < 0 ? 0 : e, t = book.toc[first];
      if (d < 0) {
        // from inside a chapter: its first page; from there: the one before
        var start = t.part === part && at <= pageOfID(flows[part], t.id);
        if (e >= 0 && !start) return t;
        for (e--; e >= 0; e--) if (book.toc[e].part !== t.part || book.toc[e].id !== t.id) return book.toc[e];
        return null;
      }
      return book.toc[e + 1] || null;
    }
    function chapter(d) {
      var t = step(d);
      if (t) { trail = []; go(t.part, function (f) { return pageOfID(f, t.id); }); }
    }

    var save = U.debounce(function () { if (!closed) keep(); }, 1500);
    function keep() {
      if (!book || !anchor || !flows[part] || !flows[part].pages) return;
      var all = db().peek('places', {}) || {}, n = 0, old = null;
      var seen = firstSeen() || anchor;
      all[path] = { p: seen.p, b: seen.b, f: seen.f, pct: Math.round(percent() * 10) / 10, at: Date.now(), title: title, author: book.author || '' };
      if (as) all[path].as = as;
      if (zoom !== 1) all[path].z = zoom;
      for (var k in all) if (all.hasOwnProperty(k)) { n++; if (old === null || all[k].at < all[old].at) old = k; }
      if (n > KEEP) delete all[old];
      db().put('places', all);
      if (pace && Math.abs(pace - (+db().peek('pace', 0) || 0)) >= 1) db().put('pace', Math.round(pace));
    }

    // -------------------------------------------------- touch

    // the menu lies over the page's first and last lines: none shows by half
    function cover() {
      var f = flows[part], y0 = p.el.getBoundingClientRect().top, a = p.bar.getBoundingClientRect().bottom - y0, b = foot.getBoundingClientRect().top - y0;
      var from = f.pages[at], to = f.pages[at + 1], up = a, down = b, big = 4 * rem(), dy = clipEl.getBoundingClientRect().top - y0 - (scrolls ? into() : from.off);
      for (var i = scrolls ? 0 : from.line; i < (to && !scrolls ? to.line : f.m.lines.length); i++) {
        var l = f.m.lines[i], t = l.top + dy, w = l.low + dy;
        if (w - t > big) continue; // a picture
        if (t < a && w > a) up = Math.max(up, w + 2);
        if (t < b && w > b) down = Math.min(down, t - 2);
      }
      hide1.style.top = '0'; hide1.style.height = up + 'px';
      hide2.style.top = down + 'px'; hide2.style.height = (b - down + 1) + 'px';
    }
    function menu(on) {
      U.toggleClass(p.el, 'menu', on);
      if (on) { p.refreshBar(); p.centreTitle(); if (flows[part] && flows[part].pages) cover(); }
      KOS.screen.changed(0.5);
    }
    function menuOpen() { return U.hasClass(p.el, 'menu'); }
    function tapAt(x, y, target) {
      if (menuOpen()) return menu(false);
      var r = p.el.getBoundingClientRect(), across = (x - r.left) / r.width, top = y - r.top < r.height * 0.15, high = null;
      for (var a = target; a && a !== view; a = a.parentNode) {
        if (a.tagName === 'A' && U.hasClass(a, 'ln')) return note(a);
        if (U.hasClass(a, 'rd-hl')) high = a.getAttribute('data-h');
      }
      if (top) return menu(true);
      // a page full of highlighted words still turns: their menu is in the middle then
      if (high && (across > 0.3 && across < 0.7 || tall(high) < r.height * 0.25)) return highMenu(high);
      turn(across < 0.3 ? -1 : 1);
    }
    function tall(id) {
      var l = view.querySelectorAll('.rd-hl'), a = 1e9, z = -1e9;
      U.each(l, function (e) { if (e.getAttribute('data-h') === id) { var b = e.getBoundingClientRect(); a = Math.min(a, b.top); z = Math.max(z, b.bottom); } });
      return z - a;
    }
    // Hold a word: look it up, copy it, find it elsewhere in the book, ...
    ui.words(view, {
      root: function () { return clipEl; },
      when: function () { if (!book || !flows[part] || !flows[part].pages || menuOpen()) return false; unhit(); return true; },
      lang: function () { return String(book.lang || '').slice(0, 2).toLowerCase(); },
      from: from,
      keep: function (s) { return KOS.kids.on() ? null : { icon: 'highlight', label: 'Highlight', run: function () { highlight(s); } }; },
      looked: function (w, m) { if (KOS.pet && book && m && m.g) KOS.pet.keepWord(m.w && m.w.toLowerCase() !== w.toLowerCase() ? m.w : w, m.g, book.title || title); },
      search: function (q) { tab = 'search'; found = { q: q.replace(/\u2019/g, "'"), hits: [], next: 0, fresh: true }; contents(); }
    });

    // A number or a star that leads further on is a note: it is shown here, in a
    // sheet. Any other link (a title, a page earlier in the book) goes there.
    function byID(el, id) { return el.querySelector('[id="b-' + id.replace(/["\\]/g, '\\$&') + '"]'); }
    function note(a) {
      var n = +a.getAttribute('data-p'), id = a.getAttribute('data-i'), sign = a.textContent.replace(/\s+/g, '');
      if (!id || n < part || !/^[\[(]?(\d{1,4}|[*\u2020\u2021\u00A7]{1,3}|[a-z]|[ivxlc]{1,6})[\])]?\.?$/i.test(sign)) return follow(a);
      if (n === part) {
        var t = byID(flows[part].el, id);
        return t && a.compareDocumentPosition(t) & 4 ? noteIn(flows[part].el) : follow(a);
      }
      if (flows[n] && flows[n].el) return noteIn(flows[n].el);
      var here = anchor;
      KOS.get(url(path, '/part') + '&n=' + n, function (err, d) {
        if (closed || ui.hasOverlay() || anchor !== here) return; // the page was turned meanwhile
        noteIn(err || !d ? null : h('div', { html: d.html }));
      });
      function noteIn(el) {
        var text = el && noteText(el, id);
        if (!text) return follow(a);
        var shut = ui.sheet(/\d/.test(sign) ? 'Note ' + sign.replace(/\D/g, '') : 'Note', function (s, close) {
          dress(text);
          U.addClass(text, 'rd-note');
          text.style.width = 'auto';
          s.appendChild(text);
          s.appendChild(h('button', { cls: 'btn block', text: 'Go to the note', onclick: function () { close(); follow(a); } }));
        });
        if (U.hasClass(text.parentNode, 'sheet-body')) { shut(); follow(a); } // too long for a sheet (it scrolls): read it in its place
      }
    }
    // the note that starts at id, without its way back; null when it is a title
    function noteText(el, id) {
      var b = byID(el, id), l = [], k;
      while (b && b !== el && !/^(P|H[1-6]|LI|PRE|TD|TH)$/.test(b.tagName)) b = b.parentNode;
      if (!b || b === el || b.tagName.charAt(0) === 'H' || U.hasClass(b, 'ttl')) return null;
      // more than one paragraph: up to where the next note starts, if one does
      for (k = b.nextSibling; k && l.length < 8 && !/^H/.test(k.tagName || ''); k = k.nextSibling) {
        if (k.nodeType === 1 && k.querySelector('[id^="b-"]')) break;
        l.push(k);
      }
      if (b.parentNode.tagName !== 'LI' && !(k && k.nodeType === 1 && k.querySelector('[id^="b-"]'))) l = [];
      var out = h('div'), i, x;
      l.unshift(b);
      for (i = 0; i < l.length; i++) {
        x = l[i].cloneNode(true);
        if (/^(LI|TD|TH)$/.test(x.tagName || '')) x = h('div', { html: x.innerHTML });
        out.appendChild(x);
      }
      var links = out.querySelectorAll('a, img');
      for (i = 0; i < links.length; i++) {
        x = links[i];
        if (x.tagName === 'A' && !/^\s*([\u2190-\u21FF\u23CE\u2B05^\uFE0E\uFE0F\s]+|\[?(go )?back\]?|return)\s*$/i.test(x.textContent)) while (x.firstChild) x.parentNode.insertBefore(x.firstChild, x);
        x.parentNode.removeChild(x);
      }
      return out.textContent.replace(/\s+/g, '').length > 1 ? out : null;
    }
    function follow(a) {
      var n = +a.getAttribute('data-p'), id = a.getAttribute('data-i');
      if (!(n >= 0 && n < book.parts.length)) return;
      trail.push(anchor);
      if (trail.length > 20) trail.shift();
      go(n, function (f) { return pageOfID(f, id); });
      KOS.screen.changed(0.5);
    }
    ui.tap(left, function (e) {
      if (!trail.length) return tapAt(e.clientX, e.clientY, null);
      e.stopPropagation();
      var b = trail.pop();
      go(b.p, function (f) { return pageAt(f, b); });
    });
    p.el.addEventListener('click', function (e) {
      if (!document.documentElement.contains(e.target)) return; // a button that was just redrawn (the bookmark)
      if (!book || foot.contains(e.target) || (p.bar && p.bar.contains(e.target)) || left.contains(e.target) || U.hasClass(e.target, 'btn')) return;
      tapAt(e.clientX, e.clientY, e.target);
    }, false);
    var sx = null, sy = 0, quiet = 0;
    // two fingers drawn apart or together: larger, smaller (a book of pages)
    var pinch = null;
    function between(t) { var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY; return Math.sqrt(dx * dx + dy * dy); }
    p.el.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      pinch.now = between(e.touches);
    }, false);
    p.el.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2 && paged()) {
        var r = clipEl.getBoundingClientRect();
        pinch = { from: between(e.touches), now: 0, x: ((e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left) / W, y: ((e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top) / H };
      }
      if (e.touches.length !== 1) { sx = null; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, false);
    p.el.addEventListener('touchend', function (e) {
      if (pinch) {
        var by = pinch;
        if (e.touches.length) return;
        pinch = null;
        quiet = Date.now();
        if (by.now && by.from > 20 && Math.abs(by.now / by.from - 1) > 0.12) {
          var z = zoom * by.now / by.from;
          zoomTo(z > zoom ? Math.max(z, zoom + 0.25) : Math.min(z, zoom - 0.25), by.x, by.y);
          ui.toast(Math.round(zoom * 100) + '%');
        }
        return;
      }
      if (sx === null || !e.changedTouches.length || !book) return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy, r = rem();
      var topEdge = sy - p.el.getBoundingClientRect().top <= 1.6 * r; // quick settings' (gestures.js)
      sx = null;
      if (Math.abs(dx) > 2 * r && Math.abs(dx) > 1.3 * Math.abs(dy)) turn(dx < 0 ? 1 : -1);
      else if (!scrolls && Math.abs(dy) > 3 * r && !topEdge) turn(dy < 0 ? 1 : -1);
      else return;
      quiet = Date.now(); // the click the swipe ends with isn't a tap
    }, false);
    p.el.addEventListener('click', function (e) { if (Date.now() - quiet < 400) { quiet = 0; e.stopPropagation(); e.preventDefault(); } }, true);
    function key(e) {
      if (ui.hasOverlay() || !p.el.parentNode) return;
      if (e.keyCode === 39 || e.keyCode === 34 || e.keyCode === 32) turn(1);
      else if (e.keyCode === 37 || e.keyCode === 33) turn(-1);
      else return;
      e.preventDefault();
    }
    document.addEventListener('keydown', key, false);

    // -------------------------------------------------- contents and text

    // One page to find the way: Contents, Bookmarks, Highlights and Search. It opens where
    // it was left while the book is open, and so do the results of a search.
    var tab = 'contents', found = null; // {q, hits, next, err}
    function contents() {
      if (!book) return;
      var c = ui.page({ title: 'Contents' }), box = h('div', { cls: 'rd-way' });
      c.body.appendChild(ui.seg([{ value: 'contents', label: 'Contents' }, { value: 'marks', label: 'Bookmarks' }, { value: 'highs', label: 'Highlights' }, { value: 'search', label: 'Search' }], tab, function (v) { tab = v; draw(); }));
      c.body.appendChild(box);
      function leave() { trail = []; menu(false); KOS.shell.back(); }
      function draw() {
        ui.clear(box);
        c.setTitle({ contents: 'Contents', marks: 'Bookmarks', highs: 'Highlights', search: 'Search' }[tab]);
        c.scroller.scrollTop = 0;
        if (tab === 'contents') chapters(c, box, leave);
        else if (tab === 'marks') markList(c, box, leave);
        else if (tab === 'highs') highList(c, box, leave);
        else searchList(c, box);
        c.refreshPager();
      }
      c.onClose = function () { if (found) found.on = null; };
      draw();
      ctx.show(c);
      if (tab === 'contents') setTimeout(c.toNow, 0);
    }
    // its chapter, and how far into the book (one from an older copy may lack it)
    function placed(m) { return [m.name, m.pct >= 0 ? Math.floor(m.pct) + '%' : ''].filter(function (x) { return x; }).join('  ·  '); }
    function markList(c, box, leave) {
      var l = h('div', { cls: 'list' });
      U.each(marks(), function (m) {
        l.appendChild(ui.row({ title: m.text, titleWrap: true, sub: placed(m), onclick: function () {
          leave();
          var w = here(m);
          go(w.p, function (f) { return pageAt(f, w); });
        }, end: h('button', { cls: 'btn-ic', html: KOS.icon('close'), 'aria-label': 'Remove this bookmark', onclick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          var was = marks();
          function put(list) { setMarks(list); ui.clear(box); markList(c, box, leave); c.refreshPager(); if (flows[part] && flows[part].pages) marked = null; }
          put(without(was, [m]));
          ui.toast('Bookmark removed', { action: 'Undo', onaction: function () { put(was); } });
        } }) }));
      });
      box.appendChild(l.firstChild ? l : ui.empty('bookmark', 'No bookmarks', 'Tap the top of a page, then the bookmark, to keep the page here.'));
    }
    function highList(c, box, leave) {
      function again() { ui.clear(box); highList(c, box, leave); c.refreshPager(); }
      var l = h('div', { cls: 'list' });
      U.each(highs(), function (x) {
        var row = ui.row({ title: U.quote(x.text.length > 220 ? x.text.slice(0, 220).replace(/ \S*$/, '') + '\u2026' : x.text), titleWrap: true, sub: placed(x), cls: 'rd-found', onclick: function () { leave(); toHigh(x); },
          end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (e) {
            e.stopPropagation();
            ui.menu('Highlight', [
              { icon: 'edit', label: x.note ? 'Change the note' : 'Add a note', onclick: function () { noteOn(x.id, again); } },
              { icon: 'copy', label: 'Copy', onclick: function () { KOS.clip.put(x.text); ui.toast('Copied: hold a text field to paste it'); } },
              { icon: 'trash', label: 'Remove the highlight', onclick: function () { unhighlight(x.id, again); } }
            ]);
          } }), endCls: 'narrow' });
        if (x.note) row.querySelector('.r-main').insertBefore(h('div', { cls: 'rd-hnote', text: x.note }), row.querySelector('.r-sub'));
        l.appendChild(row);
      });
      box.appendChild(l.firstChild ? l : ui.empty('highlight', 'No highlights', 'Hold a word, stretch the mark over the passage, then tap Highlight. The Highlights app brings them back to you.'));
    }
    function searchList(c, box) {
      var q = ui.input(found ? found.q : '', 'Search in this book'), out = h('div');
      q.setAttribute('aria-label', 'Search in this book');
      box.appendChild(ui.searchField(q, 'rd-search'));
      box.appendChild(out);
      q.addEventListener('keyup', function (e) {
        var t = q.value.replace(/^\s+|\s+$/g, '');
        if (e.keyCode !== 13 || !t) return;
        q.blur();
        found = { q: t, hits: [], next: 0, on: fill };
        list();
        more(found);
      }, false);
      function more(s) {
        KOS.get(url(path, '/search') + '&q=' + encodeURIComponent(s.q) + '&from=' + s.next, function (err, d) {
          if (closed || found !== s) return;
          if (err) { s.next = -1; s.err = err.message; } else {
            s.hits = s.hits.concat(d.hits);
            s.next = s.hits.length >= 500 ? -1 : d.next;
          }
          if (s.on) s.on();
          if (s.next >= 0) more(s);
        }, { timeout: 60000 });
      }
      var shown = 0, l = null, head = null, SOME = 40;
      function list() {
        ui.clear(out);
        shown = 0;
        l = h('div', { cls: 'list' });
        head = h('div', { cls: 'caps section-title' });
        out.appendChild(head);
        out.appendChild(l);
        fill();
      }
      function fill() {
        var s = found, n = s.hits.length;
        if (s.next < 0 && !n) {
          ui.clear(out);
          out.appendChild(s.err ? ui.empty('search', 'Couldn’t search', s.err) : ui.empty('search', 'Not in this book', 'Try fewer letters, or another word.'));
          return c.refreshPager();
        }
        head.textContent = !n ? 'Searching: at ' + Math.floor((sums[s.next] || 0) / total * 100) + '%' : (n >= 500 ? 'The first 500 places' : n === 1 ? '1 place' : n + ' places') + (s.next < 0 ? '' : ' so far: at ' + Math.floor((sums[s.next] || 0) / total * 100) + '%');
        add(Math.max(shown, Math.min(n, SOME))); // also takes “Show more” away when that was all
        c.refreshPager();
      }
      function add(to) {
        var last = l.lastChild;
        if (last && U.hasClass(last, 'more')) l.removeChild(last);
        for (; shown < to; shown++) l.appendChild(hitRow(found.hits[shown]));
        if (shown < found.hits.length) l.appendChild(ui.row({ cls: 'more', icon: 'down', title: 'Show more', onclick: function () { SOME = shown + 40; add(Math.min(found.hits.length, SOME)); c.refreshPager(); } }));
      }
      function hitRow(x) {
        var name = '';
        U.each(book.toc, function (t) { if (t.part <= x.part && !(t.part === x.part && t.id && name)) name = t.title; });
        var row = ui.row({ title: ' ', titleWrap: true, sub: (name ? name + '  ·  ' : '') + Math.floor(sums[x.part] / total * 100) + '%', cls: 'rd-found', onclick: function () { menu(false); KOS.shell.back(); toHit(x); } });
        var t = ui.clear(row.querySelector('.r-title'));
        t.appendChild(document.createTextNode(x.before));
        t.appendChild(h('b', { text: x.hit }));
        t.appendChild(document.createTextNode(x.after));
        return row;
      }
      if (found) {
        found.on = fill;
        list();
        if (found.fresh) { found.fresh = false; more(found); } // from a word held on the page
      }
    }
    function chapters(c, box, leave) {
      var now = entry(at), rowNow = null;
      if (book.pages) box.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'search', title: 'Go to a page', sub: 'You are at ' + (printed() + 1) + ' of ' + book.pages, chevron: true, onclick: function () {
        ui.prompt('Go to a page', { message: 'From 1 to ' + book.pages, value: '', type: 'number', placeholder: String(printed() + 1), ok: 'Go' }, function (v) {
          v = parseInt(v, 10);
          if (!(v >= 1 && v <= book.pages)) return ui.toast('Pages go from 1 to ' + book.pages);
          leave();
          trail.push(anchor);
          toPage(v - 1);
        });
      } })]));
      if (!book.toc.length) { if (!book.pages) box.appendChild(ui.empty('list', 'No contents', 'This book doesn’t list its chapters. The arrows in the menu go from part to part.')); }
      else {
        var l = h('div', { cls: 'list' });
        U.each(book.toc, function (t, i) {
          var pc = Math.floor(sums[t.part] / total * 100);
          var row = ui.row({ title: t.title, end: paged() ? String(t.part + 1) : pc + '%', wrap: true, onclick: function () {
            leave();
            go(t.part, function (f) { return pageOfID(f, t.id); });
          } });
          if (t.level) row.style.paddingLeft = (1.2 * Math.min(4, t.level)) + 'rem';
          if (i === now) { U.addClass(row, 'rd-now'); rowNow = row; }
          l.appendChild(row);
        });
        box.appendChild(l);
      }
      c.toNow = function () {
        if (!rowNow) return;
        var sc = c.scroller, y = rowNow.getBoundingClientRect().top - sc.getBoundingClientRect().top;
        if (y > sc.clientHeight * 0.7) sc.scrollTop = y - sc.clientHeight * 0.4;
        c.refreshPager();
      };
    }

    function relay() {
      if (!book || !anchor || !shape()) return;
      var seen = firstSeen(); // (the chapter whose last lines stand at the top, not the next one)
      if (seen) { part = seen.p; anchor = seen; exact = null; }
      mode();
      for (var n in flows) if (flows.hasOwnProperty(n) && +n !== part && flows[n].el) drop(n); // one still on its way is laid out when it comes
      var f = flows[part];
      if (!f || !f.el) return;
      lay(f);
      var n1 = pageAt(f, anchor);
      show(n1, true, exact);
    }
    // the paper has turned black or white: the pictures of the pages too
    var offTheme = KOS.settings.onChange(function (patch) {
      if (closed || !('theme' in patch || 'contrast' in patch) || !paged() || !flows[part]) return;
      U.each((flows[part].tiles || []).concat(flows[part].old || []), function (t) {
        if (!t.im) return;
        t.im.onload = t.im.onerror = null;
        if (t.im.parentNode) t.im.parentNode.removeChild(t.im);
        t.im.src = 'data:,'; t.im = null; t.ok = false;
      });
      flows[part].old = [];
      relay();
    });
    function piece(name, el) { return h('div', { cls: 'rd-set' }, [h('div', { cls: 'caps section-title', text: name }), el]); }
    function asPiece() { return piece('Shown as', ui.seg([{ value: '', label: 'Pages' }, { value: 'text', label: 'Text' }], as, function (v) { showAs(v); })); }
    function footPiece() { return piece('Under the page', ui.seg([{ value: 'page', label: 'Page' }, { value: 'time', label: 'Time left in the chapter' }], L.foot, function (v) { L.foot = v; db().put('look', L); if (flows[part] && flows[part].pages) status(); })); }
    // a book of pages has its own look: only how much of it shows can be changed
    function viewSheet() {
      function set(k) { return function (v) { V[k] = v; db().put('pageLook', V); relay(); }; }
      menu(false);
      ui.sheet('View', function (el) {
        if (book.text) el.appendChild(asPiece());
        el.appendChild(piece('Size', ui.stepper(zoom, { min: 1, max: ZOOM, step: 0.25, format: function (v) { return Math.round(v * 100) + '%'; } }, U.debounce(function (v) { zoomTo(v, 0, 0); }, 250))));
        el.appendChild(piece('At 100%', ui.seg([{ value: false, label: 'As wide as the screen' }, { value: true, label: 'The whole page' }], V.whole, set('whole'))));
        el.appendChild(piece('Margins', ui.seg([{ value: true, label: 'Cut off' }, { value: false, label: 'As printed' }], V.crop, set('crop'))));
        el.appendChild(piece('Print', ui.seg([{ value: false, label: 'As it is' }, { value: true, label: 'Darker' }], V.dark, set('dark'))));
        el.appendChild(footPiece());
      });
    }
    // z times as large; x and y (0 to 1 of the screen) stay where they are
    function zoomTo(z, x, y) {
      var was = zoom, sx = clipEl.scrollLeft;
      zoom = Math.max(1, Math.min(ZOOM, Math.round(z * 4) / 4));
      if (zoom === was || !paged() || !flows[part] || !flows[part].pages) return;
      x = x || 0; y = y || 0; // (nothing said: from the left edge, where a line begins)
      var up = scrolls ? into() : 0, k = zoom / was, wide = flows[part].page.cw;
      relay();
      if (scrolls) {
        clipEl.scrollLeft = wide > W || zoom > was ? Math.round((sx + x * W) * k - x * W) : 0;
        clipEl.scrollTop = flows[part].y + Math.max(0, Math.round((up + y * H) * k - y * H));
        settled();
      }
      KOS.screen.changed(0.5);
    }
    // a PDF's pages as they are printed, or its words as running text; at the same place
    function showAs(v) {
      if (v === as || !book) return;
      var n = printed(), old = [as, book];
      keep();
      as = v;
      KOS.api('GET', url(path), null, function (err, d) {
        if (closed) return;
        if (err || !d) { as = old[0]; return ui.alert('This can\u2019t be shown as text', err ? err.message : ''); }
        for (var k in flows) if (flows.hasOwnProperty(k)) drop(k);
        clipEl.scrollLeft = 0;
        msg.style.display = ''; // "Opening…": the words of a large PDF take a moment
        trail = []; hit = null; found = null; part = 0; at = 0; step0 = null; marked = null;
        begin(d);
        toPage(n);
      }, { timeout: 60000 });
    }
    function textSheet() {
      function set(k) { return function (v) { L[k] = v; db().put('look', L); relay(); }; }
      menu(false);
      ui.sheet('Text', function (el) {
        if (book && as) el.appendChild(asPiece());
        el.appendChild(piece('Size', ui.stepper(L.size, { min: 0.8, max: 2.4, step: 0.1, format: function (v) { return Math.round(v / LOOK.size * 100) + '%'; } }, U.debounce(set('size'), 250))));
        el.appendChild(piece('Font', ui.seg(FONTS, L.font, set('font'))));
        el.appendChild(piece('Lines', ui.seg(LINES, L.line, set('line'))));
        el.appendChild(piece('Margins', ui.seg(SIDES, L.side, set('side'))));
        el.appendChild(piece('Right edge', ui.seg([{ value: true, label: 'Even' }, { value: false, label: 'Ragged' }], even(), set('justify'))));
        el.appendChild(footPiece());
      });
    }

    // -------------------------------------------------- open and close

    p.refreshBar = p.refreshPager;
    var size = '';
    p.refreshPager = function () { // shown (again), or the text size of the whole system changed
      p.refreshBar();
      if (size && U.hasClass(document.body, 'kb-on')) return; // a note is being written over the page: it stays as it is
      if (!shape()) return;
      var now = [p.el.clientWidth, p.el.clientHeight, rem(), wants()].join();
      if (now !== size) { size = now; relay(); }
    };
    p.onShow = function () {
      reading(path, p);
      p.refreshPager();
      // By finger: off the screen the browser forgets how far a page was
      // scrolled. Back from Contents, a note's page or the Companion's, the
      // book stood at the top of the chapter before (27 Dec 2026).
      if (scrolls && pg && keptTop !== null && flows[part] && flows[part].pages && clipEl.scrollTop !== keptTop) { clipEl.scrollTop = keptTop; pg.update(); }
      // parts that came while another page lay over the book are laid out now
      // (after the place is back: a chapter laid above this one moves the page by its own height from where it stands)
      for (var k in flows) if (flows.hasOwnProperty(k) && flows[k].build) flows[k].build();
      if (missed) { missed = false; joined(); settled(); }
      if (marked === null && flows[part] && flows[part].pages) status(); // a bookmark was taken away in the list
      if (KOS.pet) petChanged(KOS.pet.peek()); // (back from Settings, or from its room)
    };
    p.onClose = function () {
      closed = true;
      if (KOS.reader.by === p) reading('', null); // (not when another book is open already)
      offTheme();
      clearTimeout(ahead);
      clearTimeout(late);
      document.removeEventListener('keydown', key, false);
      keep();
      tellPet();
      if (opts.onclose) opts.onclose();
    };
    p.reader = { // for the self-test and the lab's measurements
      at: function () { return { part: part, page: at, pages: flows[part] && flows[part].pages ? flows[part].pages.length : 0, pct: book ? percent() : 0, parts: book ? book.parts.length : 0, place: anchor }; },
      // (why a turn has not come: the part that is waited for, the finger on it, how far it is scrolled and could be)
      why: function () { return { goal: goal ? goal.n : -1, finger: !!finger, away: away(), top: clipEl.scrollTop, room: clipEl.scrollHeight - clipEl.clientHeight, high: H, on: step1 }; },
      go: go, highlight: highlight, pace: function (v) { if (v !== undefined) pace = v; return pace; }, turn: turn, flow: function () { return flows[part]; }, ready: shown, height: function () { return H; }, scrolls: function () { return scrolls; }, into: into, clip: clipEl, zoom: function (z, x, y) { if (z) zoomTo(z, x, y); return zoom; }, as: function (v) { if (v !== undefined) showAs(v); return as; }, printed: printed, toPage: toPage, menu: menu, book: function () { return book; },
      // the Companion's part: as if this page had been open for ms; what is counted and not yet told; the place "Who is who" reads to
      ago: function (ms) { if (step0) step0.t -= ms; if (step1) step1.t -= ms; }, along: function () { return { pages: along.pages, ms: along.ms, end: along.end }; }, readWith: readWith, tell: tellPet, readTo: readTo
    };
    KOS.reader.page = p;

    // the book d is the one shown
    function begin(d) {
      book = d;
      total = 0;
      sums = [];
      U.each(book.parts, function (n) { sums.push(total); total += n; });
      p.setActions(actions(false));
      if (!shape()) return false;
      mode();
      clipEl.style.overflowX = '';
      size = [p.el.clientWidth, p.el.clientHeight, rem(), scrolls].join();
      seatIt();
      return true;
    }

    ctx.show(p);
    reading(path, p);
    if (KOS.pet) KOS.pet.watch(p.el, petChanged);
    var before = (db().peek('places', {}) || {})[path];
    if (before && before.as === 'text') as = 'text';
    KOS.api('GET', url(path), null, function (err, d, code) {
      if (closed) return;
      if (err || !d) {
        ui.clear(msg);
        U.removeClass(msg, 'muted');
        // (locked, or of a kind KindleOS doesn't read: said as that. No other reader is offered:
        // Amazon's meant starting Amazon's programs, a minute and more on the Kindle; 28 Dec 2026)
        if (code === 423 || code === 415) {
          msg.appendChild(ui.empty('lock', code === 423 ? 'This book is locked' : 'Not for this reader', ui.whole(err.message), { label: 'Go back', onclick: function () { KOS.shell.back(); } }));
          if (opts.failed) opts.failed();
          return;
        }
        msg.appendChild(ui.empty('book', 'This book didn’t open', err ? ui.whole(err.message) : '', { label: 'Go back', onclick: function () { KOS.shell.back(); } }));
        if (opts.failed) opts.failed();
        return;
      }
      if (opts.opened) opts.opened();
      book = d;
      // opened by its file's name: from here on the book's own, as in the Library
      if (opts.file && d.title) { title = d.title; p.setTitle(title); }
      var was = before;
      if (was && !(was.p >= 0 && was.p < book.parts.length)) was = null; // another edition of it
      if (was && was.z > 1 && was.z <= ZOOM && paged()) zoom = was.z;
      if (!begin(d)) return;
      if (was) anchor = { p: was.p, b: was.b, f: was.f }; // kept until a page is turned, also when the text has another size now
      var to = opts.at && opts.at.text && opts.at.p >= 0 && (book.pages || opts.at.p < book.parts.length) ? opts.at : null;
      if (to) toHigh(to);
      else if (!was && opts.pct > 1 && opts.pct < 99) { // as far as it was read in another reader
        var u = opts.pct / 100 * total, n = 0;
        while (n < book.parts.length - 1 && sums[n + 1] <= u) n++;
        go(n, function (f) { return Math.floor((u - sums[n]) / Math.max(1, book.parts[n]) * f.pages.length); });
        ui.toast('Opened at ' + Math.round(opts.pct) + '%, as far as you were');
      } else go(was ? was.p : 0, function (f) { return was ? pageAt(f, was) : 0; }, !!was);
      if (!db().peek('readerHint')) {
        db().put('readerHint', true);
        ui.toast(scrolls ? 'Scroll with the finger, or tap the right to go on; the top is the menu' : 'Tap the right to turn, the left to go back, the top for the menu', 6000);
      }
    }, { timeout: 60000 });
  }

  // Which book lies open: the kernel can't know (one that is read slowly asks for nothing in half an
  // hour), and a newer one from the computer's folder must not take its place meanwhile.
  function reading(path, by) {
    KOS.reader.by = by;
    if (KOS.reader.now === path) return;
    KOS.reader.now = path;
    KOS.post('/api/book/reading', { path: path }, function () { /* the next book says it again */ });
  }
  KOS.events.on('kernel', function (st) { // a kernel that began anew doesn't know it
    var is = KOS.reader.now;
    if (!st.online || !is) return;
    KOS.reader.now = null;
    reading(is, KOS.reader.by);
  });
  setTimeout(function () { if (KOS.reader.now === undefined) reading('', null); }, 4000); // (a page that began anew has none open)

  KOS.reader = {
    // a book of a list (it says itself whether it opens: kernel/bookmeta.go), or only its path
    can: function (b) { return b && b.kind ? !!b.opens : /\.(epub|mobi|azw3?|prc|pdf|cbz|fb2|fbz|fb2\.zip|docx|rtf|md|html?)$/i.test(b && b.path || b); },
    open: open,
    _: { measure: measure, paginate: paginate }
  };
})(window.KOS);

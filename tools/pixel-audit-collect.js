/* A kind's 4th field: 1 = text, centred by its capitals (descenders left out).
   Pixel audit, part 1 (see tools/pixel-audit.js): runs in the KindleOS page
   (the Kindle's shell through `lab shell op=eval`, or the simulator) and
   returns the boxes of every visible control as JSON, for the picture taken
   right after it. ES5, no line comments: ev.sh sends it as one line. */
var KINDS = [
  ['switch', '.switch', 'switch'],
  ['check', '.check', 'xy'],
  ['seg', '.seg > button', 'xy', 1],
  ['stepper value', '.stepper .st-val', 'y', 1],
  ['icon button', '.btn-ic', 'xy'],
  ['button', '.btn', 'xy', 1],
  ['row icon', '.row .r-ic', 'y'],
  ['row code', '.cvt-code.on', 'xy', 1],
  ['tile icon', '.st-ic', 'xy'],
  ['number card', '.card.stat', 'y'],
  ['tab title', '.bar-tab', 'y', '.bar-t'],
  ['bar button', '.sk-btn', 'xy'],
  ['chip', '.chip', 'xy', 1],
  ['quick tile', '.qs-tile > *', 'xy'],
  ['app icon', '.app .a-ic', 'xy'],
  ['key', '.kb-k', 'xy', 1],
  ['pager', '.pager', 'y', 1],
  ['menu item', '.menu-item', 'y', 1],
  ['calculator key', '.keys td', 'xy', 'auto'],
  ['date or time', '.pk td', 'xy', 'auto'],
  /* every other button (an app's own: Sketch's size dots and inks sat 6.5 px
     low and no kind above saw them); text or a mark, as it holds */
  ['other button', 'button', 'xy', 'auto'],
  /* and whatever else has a frame, a ground of its own or a cell round one
     line or one drawing (a game's flags sat 5 px low, a player's figures 3 px
     lower than the given ones: no kind above had them, 2026-12-24) */
  ['box', 'body *', 'xy', 'auto']
];
var out = { w: window.innerWidth, h: window.innerHeight, items: [] }, taken = [];
/* The box of a drawing. The Kindle's WebKit gives an svg the box of its shapes
   without their lines (6 px short for a 2.7 px line at 1.7rem, 2026-12-26): its own is
   worked out from the shapes' place in the viewBox. */
function drawingBox(e) {
  var q = e.getBoundingClientRect(), cs = window.getComputedStyle(e), w = parseFloat(cs.width), v = (e.getAttribute('viewBox') || '').split(' ');
  if (!/^svg$/i.test(e.tagName) || !e.getBBox || v.length !== 4 || !(w > q.width + 1.5)) return q;
  var b = e.getBBox(), k = w / v[2], l = q.left - (b.x - v[0]) * k, t = q.top - (b.y - v[1]) * k, hh = parseFloat(cs.height);
  return { left: l, top: t, width: w, height: hh, right: l + w, bottom: t + hh };
}
function px(v) { return parseFloat(v) || 0; }
/* partly scrolled out of its list: half an icon has no middle */
function cutOff(e, r) {
  for (var p = e.parentNode; p && p !== document.body && p.nodeType === 1; p = p.parentNode) {
    if (!/hidden|auto|scroll/.test(window.getComputedStyle(p).overflowY)) continue;
    var q = p.getBoundingClientRect();
    if (r.top < q.top - 1 || r.bottom > q.bottom + 1) return true;
  }
  return false;
}
/* an element's own text, not its children's (a title, not its subtitle) */
function ownText(e) {
  var s = '';
  for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) s += c.nodeValue;
  return s.replace(/\s+/g, ' ').replace(/^ | $/g, '');
}
/* a box round one line of text or one drawing, and nothing else: 'xy' if that
   is centred across too, 'y' if it only stands in the middle of the height */
function boxed(el, r) {
  if (/^(svg|img|canvas|input|textarea|select|iframe|table|tr|tbody|body)$/i.test(el.tagName) || el.ownerSVGElement || r.height > 400) return '';
  /* a scene (data-scene: a room drawn with what stands in it, and places to touch laid over it) is no
     sign standing in a box: where its ink lies is the drawing's own business. Its places are controls and
     are measured as such. (The pet's room with the lamp off was "a dark box with its content 19 px low"
     once the biggest text made the room lower than 400: 27 Dec 2026.) A picture in a tile is still measured. */
  if (el.getAttribute('data-scene') !== null) return '';
  for (var i = 0; i < taken.length; i++) if (taken[i].contains(el) || el.contains(taken[i])) return '';
  var cs = window.getComputedStyle(el), cell = cs.display === 'table-cell' && cs.verticalAlign === 'middle';
  var framed = px(cs.borderTopWidth) && px(cs.borderBottomWidth) && px(cs.borderLeftWidth) && px(cs.borderRightWidth);
  var ground = !/^(transparent|rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)|rgb\(0, 0, 0\))$/.test(cs.backgroundColor) || cs.backgroundColor === 'rgb(0, 0, 0)' && window.getComputedStyle(document.body).backgroundColor !== 'rgb(0, 0, 0)';
  if (!cell && !framed && !ground || cs.visibility === 'hidden') return '';
  /* a bare cell may have more room on one side by design (under a rule) */
  if (cell && !framed && Math.abs(px(cs.paddingTop) - px(cs.paddingBottom)) > 3) return '';
  var svg = el.querySelectorAll('svg, img, canvas, input, textarea, .ic'), text = /\S/.test(el.textContent || ''), one = text ? textOf(el) : null;
  if (text ? svg.length : svg.length !== 1 || !/^svg$/i.test(svg[0].tagName) && !/(^| )ic( |$)/.test(svg[0].className)) return '';
  if (text && !/[A-Za-z0-9\u00C0-\u052F]/.test(el.textContent)) return ''; /* a dash for "nothing" stands where a dash stands */
  if (text) {
    var g = document.createRange(); g.selectNodeContents(el);
    var q = g.getBoundingClientRect(), fs = px(window.getComputedStyle(one).fontSize);
    if (q.height > fs * 2 || q.right > r.right + 1 || lastTextOf(el) !== one) return '';
    if (!cell && r.height > fs * 4 && cs.textAlign !== 'center') return '';
  }
  return cs.textAlign === 'center' || cs.textAlign === '-webkit-center' ? 'xy' : 'y';
}
/* the element holding the first real text (its font is the text's font) */
function textOf(el) {
  for (var c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return el;
    if (c.nodeType === 1) { var t = textOf(c); if (t) return t; }
  }
  return null;
}
function lastTextOf(el) {
  for (var c = el.lastChild; c; c = c.previousSibling) {
    if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return el;
    if (c.nodeType === 1) { var t = lastTextOf(c); if (t) return t; }
  }
  return null;
}
function baseOf(e, end) {
  var i = document.createElement('i');
  i.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  e.insertBefore(i, end ? null : e.firstChild); /* end: the last line's */
  var y = i.getBoundingClientRect().top;
  e.removeChild(i);
  return y;
}
/* a search field's magnifier: its ink against the first letter's, both read
   from the picture (a capital or a figure, so nothing hangs below the line) */
var srs = document.querySelectorAll('.search');
for (var sr = 0; sr < srs.length; sr++) {
  var sf = srs[sr].querySelector('input'), si = srs[sr].querySelector('.ic'), sx = sf && (sf.value || sf.placeholder || '').charAt(0);
  if (!si || !/[A-IK-PR-Z0-9]/.test(sx)) continue;
  var sB = sf.getBoundingClientRect(), sI = si.getBoundingClientRect(), sS = window.getComputedStyle(sf);
  if (sI.width < 4 || sB.top < 0 || sB.bottom > out.h || sf === document.activeElement) continue;
  var sAt = document.elementFromPoint(sB.left + sB.width / 2, sB.top + sB.height / 2);
  if (sAt !== sf) continue;
  var sG = document.createElement('canvas').getContext('2d');
  sG.font = sS.fontStyle + ' ' + sS.fontWeight + ' ' + sS.fontSize + ' ' + sS.fontFamily;
  var sL = sB.left + (parseFloat(sS.borderLeftWidth) || 0) + parseFloat(sS.paddingLeft), sW = parseFloat(sS.borderBottomWidth) || 0;
  out.items.push({ kind: 'magnifier', label: sf.value || sf.placeholder, x: sB.left, y: sB.top, w: sB.width, h: sB.height, b: [0, 0, 0, 0],
    pair: [[sI.left, sI.width], [sL, sG.measureText(sx).width], sB.top + (parseFloat(sS.borderTopWidth) || 0) + 1, sB.bottom - sW - 1] });
}
/* an icon with words beside it (a menu row, a line of text): its middle
   against the middle of the capitals, from the page's own boxes */
var ics = document.querySelectorAll('.ic');
for (var a = 0; a < ics.length; a++) {
  var ie = ics[a], ir = drawingBox(ie), pe = ie.parentNode, tn = null;
  if (ir.width < 4 || ir.top < 0 || ir.bottom > out.h || !KOS.ui.inkOf) continue;
  var at = document.elementFromPoint((ir.left + ir.right) / 2, (ir.top + ir.bottom) / 2);
  if (!at || !(at === ie || ie.contains(at) || at.contains(ie))) continue;
  for (var sib = ie.nextSibling || ie.previousSibling, turn = ie.nextSibling ? 0 : 1; sib && !tn; sib = turn ? sib.previousSibling : sib.nextSibling) {
    if (sib.nodeType === 3 && /\S/.test(sib.nodeValue)) tn = sib;
    else if (sib.nodeType === 1 && window.getComputedStyle(sib).display === 'inline' && /\S/.test(sib.textContent || '')) tn = sib;
    else if (sib.nodeType === 1 && window.getComputedStyle(sib).display !== 'inline') break;
  }
  if (!tn || /\bhang\b/.test(pe.className || '') && pe.offsetHeight > 3 * ir.height) continue; /* two lines: the icon is on the row's middle (menu item icon) */
  var rg = document.createRange(); rg.selectNodeContents(tn);
  var tr = rg.getClientRects()[0];
  if (!tr || tr.bottom < ir.top || tr.top > ir.bottom) continue;
  var ps = window.getComputedStyle(tn.nodeType === 1 ? tn : pe), hh = KOS.ui.inkOf(ps.fontStyle + ' ' + ps.fontWeight + ' ' + ps.fontSize + ' ' + ps.fontFamily, 'H');
  var pb = document.createElement('i');
  pb.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  if (tn.nodeType === 1) tn.insertBefore(pb, tn.firstChild); else pe.insertBefore(pb, tn);
  var by = pb.getBoundingClientRect().top;
  pb.parentNode.removeChild(pb);
  if (hh) out.items.push({ kind: 'icon beside text', label: (pe.textContent || '').replace(/\s+/g, ' ').slice(0, 24), x: ir.left, y: ir.top, w: ir.width, h: ir.height, b: [0, 0, 0, 0], dy: Math.round(((ir.top + ir.bottom) / 2 - (by - hh.above / 2)) * 10) / 10 });
}
/* Even gaps, from the page's boxes: (1) repeated things of one kind (rows,
   tiles, chips, keys) stand at even distances, down and across; (2) a box
   with a border all round has the same room above its content as below, and
   the same left as right; (3) the page's blocks have the same room at both
   sides. One item for each box found uneven. */
var one = out.w / 536; /* 1 px of the 536 px page */
function kidsOf(e) {
  var o = [];
  for (var c = e.firstElementChild; c; c = c.nextElementSibling) {
    var cs = window.getComputedStyle(c);
    if (cs.display === 'none' || cs.visibility === 'hidden' || /absolute|fixed/.test(cs.position)) continue;
    var r = c.getBoundingClientRect();
    if (r.width < 3 || r.height < 3) continue;
    o.push({ e: c, r: r, cls: String(c.className && c.className.baseVal === undefined ? c.className : '').replace(/\b(on|off|sel|done|now|today|first|last|dim|past|out|alt)\b/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '') });
  }
  return o;
}
function gapItem(e, what) {
  var r = e.getBoundingClientRect();
  out.items.push({ kind: 'gaps', label: (String(e.className && e.className.baseVal === undefined ? e.className : '') || e.tagName) + ': ' + (e.textContent || '').replace(/\s+/g, ' ').slice(0, 24), x: Math.max(0, r.left), y: Math.max(0, r.top), w: r.width, h: r.height, b: [0, 0, 0, 0], gaps: what });
}
/* a message, or the page buttons (page by page: the next page shows what they
   cover), lie over it: what is under them can't be measured */
function underToast(r) {
  for (var pg = document.querySelectorAll('.pager'), i = 0; i < pg.length; i++) {
    var p = pg[i].getBoundingClientRect();
    if (p.height > 0 && r !== p && r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top && !(r.left >= p.left && r.right <= p.right && r.top >= p.top && r.bottom <= p.bottom)) return true;
  }
  var t = document.getElementById('toast'), b = t && t.style.display !== 'none' && t.firstChild ? t.getBoundingClientRect() : null;
  return !!b && b.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
}
function spread(l) { return Math.max.apply(null, l) - Math.min.apply(null, l); }
function say(l) { var o = []; for (var i = 0; i < l.length; i++) o.push(Math.round(l[i] * 10) / 10); return o.join(' '); }
var tops = document.querySelectorAll('#overlay > *'), root = tops.length ? tops[tops.length - 1] : document.body;
var boxes = root.querySelectorAll('div,section,ul,button,table,tbody,tr,label');
/* (a control in KINDS is measured by its ink below, which counts more than its
   boxes: a tile's words sit low in theirs) */
var byInk = [];
for (var ki = 0; ki < KINDS.length; ki++) for (var kl = root.querySelectorAll(KINDS[ki][1]), kn = 0; kn < kl.length; kn++) byInk.push(kl[kn]);
for (var bi = 0; bi < boxes.length && bi < 900; bi++) {
  var be = boxes[bi], br = be.getBoundingClientRect();
  if (br.width < 20 || br.height < 12 || br.bottom < 0 || br.top > out.h || br.left < -1 || br.right > out.w + 1) continue;
  var mx = Math.min(Math.max((br.left + br.right) / 2, 1), out.w - 2), my = Math.min(Math.max((br.top + br.bottom) / 2, 1), out.h - 2), hit = document.elementFromPoint(mx, my);
  if (!hit || !(be === hit || be.contains(hit) || hit.contains(be))) continue;
  var bs = window.getComputedStyle(be), ks = kidsOf(be), m, g2;
  /* 1: runs of the same kind */
  var down = [], across = [];
  for (m = 1; m < ks.length; m++) {
    var p0 = ks[m - 1], p1 = ks[m];
    if (!p1.cls || p0.cls !== p1.cls) { down.push(null); across.push(null); continue; }
    down.push(p1.r.top >= p0.r.bottom - 1 && Math.abs(p1.r.left - p0.r.left) < 1.5 ? p1.r.top - p0.r.bottom : null);
    across.push(Math.abs(p1.r.top - p0.r.top) < 1.5 && p1.r.left >= p0.r.right - 1 ? p1.r.left - p0.r.right : null);
  }
  g2 = [];
  for (m = 0; m <= down.length; m++) { if (m < down.length && down[m] !== null) g2.push(down[m]); else { if (g2.length > 1 && spread(g2) > 1.2 * one) gapItem(be, 'between rows ' + say(g2)); g2 = []; } }
  for (m = 0; m <= across.length; m++) { if (m < across.length && across[m] !== null) g2.push(across[m]); else { if (g2.length > 1 && spread(g2) > 1.2 * one && !be.querySelector('.btn-ic.on + .btn-ic.on')) gapItem(be, 'between columns ' + say(g2)); g2 = []; } }
  /* 2: the room inside a bordered box */
  var bw = [px(bs.borderTopWidth), px(bs.borderRightWidth), px(bs.borderBottomWidth), px(bs.borderLeftWidth)];
  if (bw[0] && bw[1] && bw[2] && bw[3] && ks.length && !/hidden|auto|scroll/.test(bs.overflowY) && br.top >= 0 && br.bottom <= out.h && be.tagName !== 'BUTTON' && byInk.indexOf(be) < 0) {
    var rn = document.createRange(); rn.selectNodeContents(be);
    var q2 = rn.getBoundingClientRect(), hid = 0, inner = be.querySelectorAll('*');
    /* (lines hidden by a clamp count in the range, not on the screen: take the children's own boxes) */
    for (m = 0; m < inner.length; m++) if (inner[m].scrollHeight > inner[m].clientHeight + 2 && /hidden/.test(window.getComputedStyle(inner[m]).overflowY)) hid = 1;
    if (hid) { var u1 = 1e9, u2 = -1e9; for (m = 0; m < ks.length; m++) { u1 = Math.min(u1, ks[m].r.top); u2 = Math.max(u2, ks[m].r.bottom); } q2 = { top: u1, bottom: u2 }; }
    var t = q2.top - br.top - bw[0], b2 = br.bottom - bw[2] - q2.bottom;
    /* (a tile kept as tall as its neighbours has its spare room at the bottom) */
    var kept = px(bs.minHeight) && br.height < px(bs.minHeight) + 1.5 && t < b2;
    if (Math.abs(t - b2) > 2.5 * one && !kept) gapItem(be, 'inside ' + say([t]) + ' above, ' + say([b2]) + ' below');
    var l2 = 1e9, r2 = 1e9, blocky = true;
    for (m = 0; m < ks.length; m++) { if (/inline/.test(window.getComputedStyle(ks[m].e).display)) blocky = false; l2 = Math.min(l2, ks[m].r.left - br.left - bw[3]); r2 = Math.min(r2, br.right - bw[1] - ks[m].r.right); }
    if (blocky && Math.abs(l2 - r2) > 1.2 * one) gapItem(be, 'inside ' + say([l2]) + ' left, ' + say([r2]) + ' right');
  }
  /* 5: a dark strip along the top of a round frame needs round corners of its
     own: the Kindle clips it square (a dialog's title stuck out, 2026-12-22) */
  if (bw[0] && ks.length && px(bs.borderTopLeftRadius) > 4 * one && !/\bseg\b/.test(be.className)) {
    var k1 = window.getComputedStyle(ks[0].e), fill = /rgba?\((\d+), (\d+), (\d+)(, 0)?\)/.exec(k1.backgroundColor);
    if (fill && !fill[4] && +fill[1] < 128 && Math.abs(ks[0].r.top - br.top - bw[0]) < 2 && Math.abs(ks[0].r.left - br.left - bw[3]) < 2 && px(k1.borderTopLeftRadius) < 2) gapItem(be, 'a square dark corner over a round frame');
  }
  /* 3: the page's own sides */
  if (/\bpad\b/.test(be.className)) for (m = 0; m < ks.length; m++) {
    var kd = window.getComputedStyle(ks[m].e).display;
    if (kd !== 'block' && kd !== 'table' || ks[m].e.tagName === 'UL' || ks[m].e.tagName === 'OL') continue; /* a list's points hang in its margin */
    /* (a row of columns reaches past the page by its last gutter) */
    var km = window.getComputedStyle(ks[m].e), sl = ks[m].r.left - Math.min(0, px(km.marginLeft)) - br.left, sr = br.right - ks[m].r.right - Math.min(0, px(km.marginRight));
    if (Math.abs(sl - sr) > 1.2 * one && ks[m].r.width > br.width * 0.6) gapItem(ks[m].e, 'sides ' + say([sl]) + ' left, ' + say([sr]) + ' right');
  }
}
/* 4: a heading keeps clear of what is above it (more than its own words are
   from their line: the shell gives it 1.4rem) */
/* where what is drawn ends (0: nothing is): a wrapper's own padding and an
   empty spacer are room, not something above */
function drawnEnd(el) {
  var cs = window.getComputedStyle(el), r = el.getBoundingClientRect(), own = px(cs.borderBottomWidth) > 0 || !/^(transparent|rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\))$/.test(cs.backgroundColor) || /^(img|svg|canvas|input|textarea|select|button)$/i.test(el.tagName);
  for (var n = el.firstChild; n && !own; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) own = true;
  if (own) return r.bottom;
  var e = 0;
  for (var c = 0; c < el.children.length; c++) if (el.children[c].getBoundingClientRect().height > 3) e = Math.max(e, drawnEnd(el.children[c]));
  return e;
}
var hd = root.querySelectorAll('.section-title');
for (var hi = 0; hi < hd.length; hi++) {
  var hr = hd[hi].getBoundingClientRect(), up = hd[hi], above = null;
  if (hr.height < 3 || hr.top < 0 || hr.bottom > out.h) continue;
  /* (the first of a sheet stands under the sheet's own title) */
  if (hd[hi].previousElementSibling && /^H2$/.test(hd[hi].previousElementSibling.tagName)) continue;
  while (up && up !== root && !above) {
    for (var pv = up.previousElementSibling; pv && !above; pv = pv.previousElementSibling) { var pr = pv.getBoundingClientRect(); if (pr.height > 3 && pr.width > 3 && !/absolute|fixed/.test(window.getComputedStyle(pv).position)) { var de = drawnEnd(pv); if (de) above = { bottom: de }; } }
    up = up.parentNode;
    if (up && /\bbody\b/.test(up.className)) break;
  }
  if (above && above.bottom <= hr.top + 1 && hr.top - above.bottom < 0.9 * px(window.getComputedStyle(document.documentElement).fontSize)) gapItem(hd[hi], 'only ' + say([hr.top - above.bottom]) + ' above this heading');
}
/* 5: a box with a frame doesn't touch the words above it ("Where I look", "Top bar": 29 Dec 2026) */
var fr = root.querySelectorAll('.list.boxed, .card, .btn.block, .btn-row, .seg, textarea');
for (var fi = 0; fi < fr.length; fi++) {
  var fb = fr[fi].getBoundingClientRect(), fp = fr[fi].previousElementSibling;
  while (fp && fp.getBoundingClientRect().height < 3) fp = fp.previousElementSibling;
  if (!fp || fb.height < 3 || fb.top < 0 || fb.bottom > out.h || !/^(P|DIV|SPAN)$/.test(fp.tagName) || !/\S/.test(fp.textContent) || /absolute|fixed/.test(window.getComputedStyle(fp).position)) continue;
  var fe = drawnEnd(fp);
  if (fe && fb.top - fe > -1 && fb.top - fe < 0.35 * px(window.getComputedStyle(document.documentElement).fontSize)) gapItem(fr[fi], 'only ' + say([fb.top - fe]) + ' between this box and what stands above it');
}
/* 6: a plain list begins with a line of its own: it doesn't stand on the box, card or button above it
   ("Your files" on top of Files stood on it with 0 px: seen by eye on the Kindle, 30 Dec 2026) */
var pl = root.querySelectorAll('.list');
for (var pi = 0; pi < pl.length; pi++) {
  var lr = pl[pi].getBoundingClientRect(), at6 = pl[pi], up6 = null;
  if (/\bboxed\b/.test(pl[pi].className) || !px(window.getComputedStyle(pl[pi]).borderTopWidth) || lr.height < 3 || lr.top < 0 || lr.top > out.h) continue;
  while (at6 && at6 !== root && !up6 && !/\bbody\b/.test(at6.className)) {
    for (var p6 = at6.previousElementSibling; p6 && !up6; p6 = p6.previousElementSibling) if (p6.getBoundingClientRect().height > 3 && drawnEnd(p6)) up6 = p6;
    at6 = at6.parentNode;
  }
  while (up6 && !/\b(boxed|card|btn|btn-row|seg)\b/.test(up6.className)) up6 = up6.lastElementChild;
  if (up6 && Math.abs(lr.top - up6.getBoundingClientRect().bottom) < 0.35 * px(window.getComputedStyle(document.documentElement).fontSize)) gapItem(pl[pi], 'only ' + say([lr.top - up6.getBoundingClientRect().bottom]) + ' between this list and the box above it');
}
for (var k = 0; k < KINDS.length; k++) {
  var els = document.querySelectorAll(KINDS[k][1]), n = 0;
  for (var i = 0; i < els.length && n < (KINDS[k][0] === 'box' || KINDS[k][0] === 'square' ? 300 : 40); i++) {
    var el = els[i], r = (/(^| )pk-said( |$)/.test(el.className) ? el.parentNode : el).getBoundingClientRect(); /* the word of a stepper has no box of its own: its cell */
    if (r.width < 4 || r.height < 4 || r.top < 0 || r.left < 0 || r.bottom > out.h || r.right > out.w || cutOff(el, r)) continue;
    if (underToast(r) || KINDS[k][0] === 'square' && el.querySelector('table') || (KINDS[k][0] === 'row icon' && el.querySelector('img, .cvt-code'))) continue; /* a picture is no mark to centre */
    /* wholly on show: its middle and four corners (2 px in) are its own */
    var pts = [[(r.left + r.right) / 2, (r.top + r.bottom) / 2], [r.left + 2, r.top + 2], [r.right - 3, r.top + 2], [r.left + 2, r.bottom - 3], [r.right - 3, r.bottom - 3]], seen = true;
    for (var p = 0; p < pts.length && seen; p++) {
      var hit = document.elementFromPoint(pts[p][0], pts[p][1]);
      seen = !!hit && (hit === el || el.contains(hit) || hit.contains(el));
    }
    if (!seen) continue;
    /* (with large text the bar's rule runs over the foot of its buttons) */
    var bar = KINDS[k][0] === 'icon button' && el.parentNode.parentNode, line = bar && /^bar$/.test(bar.className) ? bar.getBoundingClientRect().bottom - px(window.getComputedStyle(bar).borderBottomWidth) : 0;
    if (line && line < r.bottom) r = { left: r.left, right: r.right, width: r.width, top: r.top + (r.bottom - line), bottom: line, height: r.height - 2 * (r.bottom - line) };
    if (taken.indexOf(el) >= 0) continue;
    /* a kind of mode "none" is only taken: what stands in it is no sign to centre (the squares of a chess
       board: the pieces stand on one floor, the letters in the corners; the app's own self-test looks at both) */
    if (KINDS[k][2] === 'none') { taken.push(el); continue; }
    var alone = KINDS[k][0] === 'box' ? boxed(el, r) : 'xy';
    if (!alone) continue;
    taken.push(el);
    if (alone === 'y') { /* it may begin at the very edge of its cell: the room round the words themselves */
      var ag = document.createRange(); ag.selectNodeContents(el);
      var ar = ag.getBoundingClientRect();
      r = { left: Math.max(0, ar.left - 8), right: Math.min(out.w, ar.right + 8), top: r.top, bottom: r.bottom, height: r.height };
      r.width = r.right - r.left;
    }
    var isText = KINDS[k][3] === 'auto' ? (textOf(el) ? 1 : 0) : KINDS[k][3];
    var cs = window.getComputedStyle(el);
    if (cs.visibility === 'hidden' || px(cs.opacity) === 0 && cs.opacity !== '') continue;
    /* text: its own ink above the baseline (so the picture's ink top gives
       the baseline) and the font's capital height: words in a row share a
       baseline, and the eye centres them between it and the capitals */
    var cap = 0, capH = 0, te = null, more = 0;
    if (isText && KOS.ui.inkOf) {
      te = typeof isText === 'string' ? el.querySelector(isText) : textOf(el);
      var tcs = te && window.getComputedStyle(te), font = te && tcs.fontStyle + ' ' + tcs.fontWeight + ' ' + tcs.fontSize + ' ' + tcs.fontFamily;
      /* (a J stands on the line in the sans font and hangs below it in the serif) */
      var J = te && /J/.test(ownText(te)) && KOS.ui.inkOf(font, 'J');
      var txt = te && ownText(te).replace(J && J.below < 2 ? /[gjpqyQ,;|()\[\]{}@$\/\\_]/g : /[gjpqyQJ,;|()\[\]{}@$\/\\_]/g, '');
      /* (an accent stands over the letters, and is not counted) */
      var accents = txt && KOS.ui.plainLetters && /[\u00C0-\u024F\u0370-\u052F\u1E00-\u1FFF]/.test(txt) && KOS.ui.plainLetters(txt);
      if (accents) txt = accents;
      if (txt) {
        var ink = KOS.ui.inkOf(font, txt), H = KOS.ui.inkOf(font, /^[\d\s.,:%\u00B0+\u2212-]*\d[\d\s.,:%\u00B0+\u2212-]*$/.test(txt) && !/Georgia/.test(font) && /^(box|stepper value|date or time|calculator key)$/.test(KINDS[k][0]) ? '8' : 'H'); /* (figures alone in a cell: by their own height, in Mono they are taller than capitals; on a button they stand on the line of the words beside it) */
        /* (a symbol alone on its key is centred by its own ink) */
        if (KINDS[k][3] === 'auto' && (ownText(te).length === 1 || /^\|/.test(ownText(te)))) ink = H = null;
        /* (letters with a tail are left out below the line, not above it: a Q is as tall as the rest) */
        cap = ink ? KOS.ui.inkOf(font, ownText(te)).above : 0;
        /* (a tab title is centred by its own ink, ui.inkCentre: no capH) */
        capH = H && typeof isText !== 'string' ? H.above : accents && ink ? ink.above : 0;
        /* a second line under the first (a grade and when it comes back): how
           far below the first line's baseline the last one's is */
        var le = typeof isText === 'string' ? null : lastTextOf(el);
        if (cap && le && (le === te || !te.contains(le))) more = baseOf(le, true) - baseOf(te);
        /* (a small letter set a little low, as in log2, is the same line) */
        if (more < 6 || le !== te && le.getBoundingClientRect().top < te.getBoundingClientRect().bottom - 6) more = 0;
      }
    }
    /* a comma or a point stays on the line of the letters: across only */
    /* (and a letter with a tail on the line of the other keys) */
    var low = isText && /^[.,;:_gjpqyQJ]$/.test((el.textContent || '').replace(/\s/g, ''));
    /* old-style figures (Georgia's, in the simulator's serif: 3 hangs, 1 is
       low) have no even height: across only. The Kindle's Bookerly has even ones */
    if (te && font && /[0-9]/.test(ownText(te))) {
      var f1 = KOS.ui.inkOf(font, '1'), f6 = KOS.ui.inkOf(font, '6');
      if (f1 && f6 && f6.above - f1.above > 2) low = true;
    }
    if (low && alone === 'y') continue;
    /* text with an icon beside it: the icon is checked on its own */
    var icr = null, ic = isText && el.querySelector('.ic, svg');
    if (ic) { var q = drawingBox(ic); icr = { x: q.left, y: q.top, w: q.width, h: q.height }; }
    /* an icon over its words (a held word's panel): each centred across, the two together up and down */
    var over = ic && te && q.bottom <= te.getBoundingClientRect().top + 3 ? 1 : 0;
    var label = el.getAttribute('aria-label') || (el.textContent || '').replace(/\s+/g, ' ').slice(0, 24);
    /* an icon with a word under it: a letter's tail is left out here too, and
       every icon counts as tall as the usual one (20 of its 24 lines): the tiles
       of a row stand alike, though a sun is taller than a Wi-Fi sign (that each
       is in the middle of its own square is the Icons suite's to say) */
    var hang = 0, first = 0, last = !isText && el.querySelector('.ic') && el.querySelector('span');
    if (last && KOS.ui.inkOf && ownText(last)) {
      var lcs = window.getComputedStyle(last), tail = KOS.ui.inkOf(lcs.fontStyle + ' ' + lcs.fontWeight + ' ' + lcs.fontSize + ' ' + lcs.fontFamily, ownText(last));
      hang = tail && tail.below > 1 ? tail.below : 0;
      var sq = drawingBox(el.querySelector('.ic')); /* (its square, not its shapes: on the Kindle a bowl's sign stood 9 px lower by its shapes than a drop's, 27 Dec 2026) */
      if (sq.bottom <= last.getBoundingClientRect().top + 3) first = (sq.top + sq.bottom) / 2 - sq.height * 10 / 24;
    }
    /* an icon alone: named by what holds it (an app's tile, a row) */
    if (!label && el.parentNode) label = (el.parentNode.getAttribute('aria-label') || el.parentNode.textContent || '').replace(/\s+/g, ' ').slice(0, 24);
    /* a dialog's black strip begins at the frame's own line, which is as black: that is what is seen */
    var pcs = window.getComputedStyle(el.parentNode), edge = KINDS[k][0] === 'box' && el.tagName === 'H2' && pcs.borderTopColor === cs.backgroundColor && Math.abs(r.top - el.parentNode.getBoundingClientRect().top - px(pcs.borderTopWidth)) < 1 ? px(pcs.borderTopWidth) : 0;
    out.items.push({ kind: KINDS[k][0], mode: alone === 'y' ? 'y' : low ? 'x' : KINDS[k][2], text: !!isText, cap: cap, capH: capH, more: more, hang: hang, first: first, ic: icr, over: over, on: /\bon\b/.test(el.className), label: label,
      x: r.left, y: r.top - edge, w: r.width, h: r.height + edge, rad: /%/.test(cs.borderTopLeftRadius) ? Math.min(r.width, r.height) * px(cs.borderTopLeftRadius) / 100 : px(cs.borderTopLeftRadius),
      /* the chosen last tab is dark up to its frame */
      end: KINDS[k][0] === 'seg' && /\bon\b/.test(el.className) && !el.nextElementSibling ? el.parentNode.getBoundingClientRect().right - px(window.getComputedStyle(el.parentNode).borderRightWidth) : 0,
      b: alone === 'y' ? [px(cs.borderTopWidth), 0, px(cs.borderBottomWidth), 0] : [px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth), px(cs.borderLeftWidth)] });
    n++;
  }
}
/* A slider's icon and grip: each in the middle of the bar, and as far from its
   end of the bar (of the filled part) on one side as on the other, with the
   same room as above and below (within a tenth of the bar) */
var sls = document.querySelectorAll('.slider');
for (var sx = 0; sx < sls.length; sx++) {
  var sr = sls[sx].getBoundingClientRect(), fr = sls[sx].querySelector('.sl-f').getBoundingClientRect(), s2 = px(window.getComputedStyle(sls[sx]).borderTopWidth);
  if (sr.top < 0 || sr.bottom > out.h || cutOff(sls[sx], sr) || underToast(sr)) continue;
  var sIn = { l: sr.left + s2, t: sr.top + s2, h: sr.height - 2 * s2 }, sic = drawingBox(sls[sx].querySelector('.ic')), sgr = sls[sx].querySelector('.sl-f i').getBoundingClientRect();
  var sName = (sls[sx].getAttribute('aria-label') || '') + ' ' + sls[sx].getAttribute('aria-valuetext');
  var side = 2 * ((sic.left + sic.right) / 2 - sIn.l), part = fr.width > 1 && fr.width < side;
  if (!part) out.items.push({ kind: 'slider icon', mode: 'xy', text: false, cap: 0, capH: 0, more: 0, ic: null, over: 0, on: false, label: sName, x: sIn.l, y: sIn.t, w: side, h: sIn.h, rad: 0, end: 0, b: [0, 0, 0, 0] });
  if (sgr.width && fr.right - sic.right > 6) out.items.push({ kind: 'slider grip', mode: 'xy', text: false, cap: 0, capH: 0, more: 0, ic: null, over: 0, on: false, label: sName, x: sgr.left - (fr.right - sgr.right), y: sIn.t, w: 2 * (fr.right - sgr.right) + sgr.width, h: sIn.h, rad: 0, end: 0, b: [0, 0, 0, 0] });
  /* the same room at the side as above and below */
  if (Math.abs((sic.left - sIn.l) - (sic.top - sIn.t)) > 0.1 * sIn.h) gapItem(sls[sx], 'the icon has ' + say([sic.left - sIn.l]) + ' beside it and ' + say([sic.top - sIn.t]) + ' above');
  if (sgr.width && Math.abs((fr.right - sgr.right) - (sgr.top - sIn.t)) > 0.1 * sIn.h) gapItem(sls[sx], 'the grip has ' + say([fr.right - sgr.right]) + ' beside it and ' + say([sgr.top - sIn.t]) + ' above');
}
/* Words, marks and figures centred on the page itself, with no box of their
   own: a chip kept its margin to the next one and sat 8 px left, big figures
   with tight letter spacing 5 px right (Focus, 2026-12-23), and nothing above
   looked at them. Each block whose text is centred and that holds no other
   block, across only, in the room it is centred in. */
var mid = root.querySelectorAll('div,p,td,th,h1,h2,h3,li'), mn = 0;
for (var ci = 0; ci < mid.length && mn < 60; ci++) {
  var ce = mid[ci], mr = ce.getBoundingClientRect();
  if (mr.width < 30 || mr.height < 8 || mr.top < 0 || mr.left < 0 || mr.bottom > out.h || mr.right > out.w + 1) continue;
  var ms = window.getComputedStyle(ce);
  if (ms.textAlign !== 'center' && ms.textAlign !== '-webkit-center' || !/block|table-cell|list-item/.test(ms.display) || ms.visibility === 'hidden' || cutOff(ce, mr) || underToast(mr)) continue;
  for (var an = ce, own2 = false; an && an !== root && !own2; an = an.parentNode) own2 = taken.indexOf(an) >= 0;
  /* (a gray tile is a picture of its own: black or white words on gray aren't measured here) */
  var mbg = /^rgb\((\d+)/.exec(ms.backgroundColor);
  if (mbg && +mbg[1] > 40 && +mbg[1] < 250) continue;
  if (own2 || !(ce.textContent || '').replace(/\s/g, '') && !ce.querySelector('svg,img,i')) continue;
  var held = ce.querySelectorAll('*'), plain = !ce.querySelector('canvas,input,table,img');
  for (var hj = 0; hj < held.length && plain; hj++) { var hcs = window.getComputedStyle(held[hj]); if (/^(block|table|list-item)$/.test(hcs.display) && held[hj].getBoundingClientRect().height > 0 && !held[hj].ownerSVGElement && held[hj].tagName.toLowerCase() !== 'svg' || /absolute|fixed/.test(hcs.position) || hcs.float !== 'none' && hcs.cssFloat !== 'none') plain = false; }
  if (!plain) continue;
  /* a control of its own in the middle (a chip, a button): by its frame */
  var ctl = ce.children.length === 1 && taken.indexOf(ce.children[0]) >= 0 && !/\S/.test(ownText(ce)) ? ce.children[0].getBoundingClientRect() : null;
  if (ctl) { var cd = ctl.left - mr.left - px(ms.paddingLeft) - (mr.right - px(ms.paddingRight) - ctl.right); if (Math.abs(cd) > 2.5 * one) gapItem(ce, 'its button ' + say([cd / 2]) + ' off the middle'); continue; }
  for (var hk = 0, inner = false; hk < held.length; hk++) if (taken.indexOf(held[hk]) >= 0) inner = true;
  if (inner) continue;
  /* its room: without its own frame and padding */
  var rx = mr.left + px(ms.borderLeftWidth) + px(ms.paddingLeft), rw = mr.right - px(ms.borderRightWidth) - px(ms.paddingRight) - rx;
  /* (a block set in by its margins is centred when the margins are even) */
  var mh = document.elementFromPoint(Math.min(out.w - 2, rx + rw / 2), mr.top + mr.height / 2);
  if (rw < 20 || !mh || !(mh === ce || ce.contains(mh) || mh.contains(ce))) continue;
  out.items.push({ kind: 'centred words', mode: 'x', text: true, cap: 0, capH: 0, more: 0, ic: null, over: 0, on: false,
    label: (ce.textContent || '').replace(/\s+/g, ' ').slice(0, 24) || String(ce.className), x: rx, y: mr.top + px(ms.borderTopWidth), w: rw, h: mr.height - px(ms.borderTopWidth) - px(ms.borderBottomWidth), rad: 0, end: 0, b: [0, 0, 0, 0] });
  mn++;
}
return JSON.stringify(out);

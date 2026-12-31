#!/usr/bin/env node
/* Pixel audit, part 2: is every control's content centred in it, on the
 * Kindle's own picture? (NEXT-SESSION rule 14.) The simulator's Chrome keeps
 * fractions of a pixel; the Kindle's browser drops each length's fraction on
 * its own, so a control even in the simulator can be a pixel off on the
 * Kindle (the switch knob: 7 px above, 9 below, 2026-12-21).
 *
 *   node tools/pixel-audit.js picture.png boxes.json [--all]
 *
 * boxes.json is what tools/pixel-audit-collect.js returned for the same
 * screen. For each control: its content is the ink inside it that doesn't
 * touch its edge (the border and the box's own fill are left out), and the
 * gaps from that content to the box's inner edges are compared, left/right
 * and top/bottom (as the control's mode says: xy, x, y, or switch: top,
 * bottom and the knob's own side). A bordered box has exact edges: a 1 px
 * difference is reported. A box with no border has no drawn edge to measure
 * from, so there 3 px. A 1 px difference is an odd number of spare pixels
 * (one side must take the extra one): not reported. Text is measured from
 * its capitals' height to its baseline (ascenders and descenders left out),
 * across with 4 px of slack (letters' own side spacing). --all lists all.
 * Centred words on several lines are judged line by line, by the middle one
 * of them: each line is centred by itself, and one that ends in a comma has
 * its ink to one side by the comma's own spacing.
 */
'use strict';
const fs = require('fs'), { readPng } = require('./png.js');

function audit(P, it, k) {
  // an icon beside words: the page's own boxes say how far apart their
  // middles are (3 px of the picture is a miss)
  if (it.gaps) return { it, g: { left: 0, right: 0, top: 0, bottom: 0 }, bad: ['gaps: ' + it.gaps], box: [Math.round(it.x * k), Math.round(it.y * k), Math.round(it.w * k), Math.round(it.h * k)], content: [0, 0] };
  if (it.pair) {
    // two things side by side: the middle of their ink, up and down
    const [, , y0, y1] = it.pair, bg = P.g[Math.round((y0 + 1) * k) * P.w + Math.round((it.pair[0][0] + 1) * k)];
    const mid = ([x, w]) => {
      let t = -1, b = -1;
      for (let y = Math.round(y0 * k); y < Math.round(y1 * k); y++) {
        let n = 0;
        for (let q = Math.round(x * k); q < Math.round((x + w) * k); q++) if (Math.abs(P.g[y * P.w + q] - bg) > 85) n++;
        if (n > 1) { if (t < 0) t = y; b = y; }
      }
      return t < 0 ? null : (t + b + 1) / 2;
    };
    const m1 = mid(it.pair[0]), m2 = mid(it.pair[1]);
    if (m1 === null || m2 === null) return null;
    const d = m1 - m2;
    return { it, g: { left: 0, right: 0, top: d, bottom: 0 }, bad: Math.abs(d) >= 2.5 ? [`icon ${Math.abs(d)} px ${d > 0 ? 'low' : 'high'} of the letters`] : [], box: [Math.round(it.x * k), Math.round(it.y * k), Math.round(it.w * k), Math.round(it.h * k)], content: [0, 0] };
  }
  if (it.dy !== undefined) {
    const d = Math.round(it.dy * k * 10) / 10;
    return { it, g: { left: 0, right: 0, top: d, bottom: 0 }, bad: Math.abs(d) >= 3 ? [`icon ${Math.abs(d)} px ${d > 0 ? 'low' : 'high'} of its text`] : [], box: [Math.round(it.x * k), Math.round(it.y * k), Math.round(it.w * k), Math.round(it.h * k)], content: [0, 0] };
  }
  // the box in the picture's pixels
  const L = Math.round(it.x * k), T = Math.round(it.y * k), R = Math.round((it.x + it.w) * k) - 1, B = Math.round((it.y + it.h) * k) - 1;
  const W = R - L + 1, H = B - T + 1;
  if (W < 4 || H < 4 || R >= P.w || B >= P.h) return null;
  const dark = (x, y) => P.g[(T + y) * P.w + L + x] < 128;
  // the box's fill: the majority just inside its border, at the four mid-edges
  const bw = it.b.map(v => Math.round(v * k));
  const probes = [[bw[3] + 1, H >> 1], [W - bw[1] - 2, H >> 1], [W >> 1, bw[0] + 1], [W >> 1, H - bw[2] - 2]];
  const fillDark = probes.filter(([x, y]) => dark(x, y)).length > 2;
  // the ring of a rounded border breaks up at its corners (gray, smoothed):
  // nothing outside the corner's inner circle is content
  const rad = (it.rad || 0) * k, far = rad - Math.max(...bw) - 1.5;
  const out = (x, y) => {
    const cx = x < rad ? rad - x : x > W - 1 - rad ? x - (W - 1 - rad) : 0, cy = y < rad ? rad - y : y > H - 1 - rad ? y - (H - 1 - rad) : 0;
    return cx > 0 && cy > 0 && far > 0 && cx * cx + cy * cy > far * far;
  };
  const fg = (x, y) => dark(x, y) !== fillDark && !(rad && out(x, y) && x > 0 && y > 0 && x < W - 1 && y < H - 1);
  // ink components; those touching the box's edge are its border (or a
  // neighbour's), the rest is the content
  const signs = [], figs = it.kind === 'pager' && !it.icon && /^\d+ \/ \d+$/.test(it.label) ? it.label : ''; // (page buttons: "5 / 5" between two arrows)
  const lab = new Int32Array(W * H).fill(-1), rows = new Int32Array(H); let cl = 1e9, ct = 1e9, cr = -1, cb = -1;
  const stack = [], rim = it.b.some(Boolean) ? Math.max(...bw) + 1 : 0; // (a box at half a pixel, a gray border: its ink starts a little inside)
  for (let y0 = 0; y0 < H; y0++) for (let x0 = 0; x0 < W; x0++) {
    if (lab[y0 * W + x0] !== -1 || !fg(x0, y0)) continue;
    let touches = false; const pts = [];
    stack.push(y0 * W + x0); lab[y0 * W + x0] = 1;
    while (stack.length) {
      const q = stack.pop(), x = q % W, y = (q / W) | 0; pts.push(q);
      if (x <= rim || y <= rim || x >= W - 1 - rim || y >= H - 1 - rim) touches = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nq = ny * W + nx;
        if (lab[nq] === -1 && fg(nx, ny)) { lab[nq] = 1; stack.push(nq); }
      }
    }
    // (centred words have no frame: a letter that ends on the block's last column is a letter. "…at the
    // end of" filled its line to the pixel, its f was taken for a border, and the line read 9 px left of
    // the middle: 27 Dec 2026. What goes from top to bottom or far along a side is still a neighbour's line)
    if (touches && it.kind === 'centred words' && !it.b.some(Boolean)) {
      let x0 = W, x1 = -1, y0 = H, y1 = -1;
      for (const q of pts) { const x = q % W, y = (q / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (y0 > 0 && y1 < H - 1 && x1 - x0 < W / 3 && y1 - y0 < H - 2) touches = false;
    }
    if (touches) continue;
    // a button's icon: measured apart from its text
    if (it.ic && !it.icon) {
      let sx = 0, sy = 0; for (const q of pts) { sx += q % W; sy += (q / W) | 0; }
      const gx = L + sx / pts.length, gy = T + sy / pts.length;
      if (gx >= it.ic.x * k - 1 && gx <= (it.ic.x + it.ic.w) * k + 1 && gy >= it.ic.y * k - 1 && gy <= (it.ic.y + it.ic.h) * k + 1) continue;
    }
    if (it.icon) {
      let sx = 0, sy = 0; for (const q of pts) { sx += q % W; sy += (q / W) | 0; }
      const gx = L + sx / pts.length, gy = T + sy / pts.length;
      if (!(gx >= it.ic.x * k - 1 && gx <= (it.ic.x + it.ic.w) * k + 1 && gy >= it.ic.y * k - 1 && gy <= (it.ic.y + it.ic.h) * k + 1)) continue;
    }
    if (figs && pts.length > 8) signs.push(pts.reduce((a, q) => { const x = q % W, y = (q / W) | 0; return [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], y)]; }, [W, H, 0]));
    for (const q of pts) { const x = q % W, y = (q / W) | 0; rows[y]++; lab[q] = 2; cl = Math.min(cl, x); cr = Math.max(cr, x); ct = Math.min(ct, y); cb = Math.max(cb, y); }
  }
  if (cr < 0) return { it, none: true };
  // text is centred as the OS centres it (ui.inkCentre): from the top of its
  // ink to its baseline, descenders left out; the baseline is the ink's top
  // plus the label's own ink above the baseline, measured on the Kindle
  // (the figures of the page buttons, by their own ink: the slash is taller and
  // hangs below the line, and the second arrow is a control beside them)
  const own = figs.replace(/\s/g, '').length, slash = figs.indexOf(' ');
  const digits = figs && signs.length === own + 1 ? signs.sort((a, b) => a[0] - b[0]).slice(0, own).filter((s, i) => i !== slash) : null;
  if (digits) { ct = Math.min(...digits.map((s) => s[1])); cb = Math.max(...digits.map((s) => s[2])); }
  if (it.hang) cb -= Math.round(it.hang * k);
  if (it.first) ct = Math.round(it.first * k) - T;
  if (it.text && it.cap && !digits) {
    // (without a letter that hangs below the line, the ink's end is nearer the
    // truth: a tall b or l is drawn up to 2 px taller than it is measured)
    const flat = !/[gjpqyQJ%#,;()\[\]{}|@$/\u00C0-\u1FFF]/.test(it.label) && !it.ic, from = ct + Math.round(it.cap * k) - 1;
    // (figures and a degree sign end on the line for certain: at the page's size Mono's bold ° stands lower than in the measuring)
    // (a round capital is measured taller than it is drawn: a browser draws no
    // overshoot at a small size, and the Mono "Games" stood 25 rows where 27 were
    // measured. Where the reckoned baseline falls into the thin ink of a tail and
    // the letters' feet are in the picture up to 3 rows above it, the feet are right)
    let feet = from;
    if (!flat && !it.more) {
      let peak = 0; for (let y = ct; y <= cb; y++) peak = Math.max(peak, rows[y] || 0);
      const thin = (y) => (rows[y] || 0) < 0.15 * peak;
      // (with a degree sign the measuring is further out: Mono's bold ° is drawn 4 rows lower at the page's size,
      // and "°F, mph" was reckoned 4 rows low, into the tails of its p and its comma: 27 Dec 2026)
      const reach = /\u00B0/.test(it.label) ? 6 : 3;
      // (the row under the feet holds the round letters' overshoot, neither thin nor full: it is passed over.
      // Mono's bold "Doesn't repeat" at 140 %: its capitals stood 97 above and 96 below, and were reckoned
      // 2 rows low, 98 and 94: 28 Dec 2026)
      if (peak > 12 && thin(from)) for (let y = from - 1; y >= from - reach && y > ct; y--) { if (rows[y] >= 0.5 * peak) { feet = y; break; } }
    }
    cb = flat && Math.abs(cb - from) <= 3 || /^[-\u2212\d\s]*\d\u00B0$/.test(it.label) ? cb : feet; // the baseline
    if (it.more) cb = from; // two lines: the first one's baseline for its top
    if (it.capH) ct = cb + 1 - Math.round(it.capH * k); // the capitals' top
    if (it.more) cb += Math.round(it.more * k); // and the last one's for the bottom
  }
  // the inner edges: where the border's ink ends, along the content's middle
  // row and column (no border: the box itself)
  const my = (ct + cb) >> 1, mx = (cl + cr) >> 1;
  // (a box that starts at a fraction of a pixel may be drawn one pixel over:
  // then its border begins one pixel further in)
  const edge = (from, to, step, at) => {
    let i = from;
    if (i !== to && !at(i) && at(i + step)) i += step;
    while (i !== to && at(i)) i += step;
    return at(from) || i !== from ? i : from;
  };
  // (a dark fill hides a dark border: then the gaps are measured from the
  // box's outer edge, the border counted on every side alike)
  const isBorderInk = (x, y) => !fillDark && dark(x, y) && lab[y * W + x] !== 2;
  const iL = bw[3] ? edge(0, cl, 1, x => isBorderInk(x, my)) : 0;
  const iR = bw[1] ? edge(W - 1, cr, -1, x => isBorderInk(x, my)) : W - 1;
  const iT = bw[0] ? edge(0, ct, 1, y => isBorderInk(mx, y)) : 0;
  const iB = bw[2] ? edge(H - 1, cb, -1, y => isBorderInk(mx, y)) : H - 1;
  // a line on one side only (a menu row's dotted one) that the middle column
  // missed: its width still isn't room
  const uneven = bw[0] !== bw[2];
  const eT = uneven && !iT ? bw[0] : iT, eB = uneven && iB === H - 1 ? H - 1 - bw[2] : iB;
  const g = { left: cl - iL, right: iR - cr, top: ct - eT, bottom: eB - cb };
  // a 1 px difference is an odd number of spare pixels: one side must take
  // the extra one (listed as odd, not off); 2 px is a miss of a whole pixel.
  // A box with no border has no drawn edge to measure from: 3 px there.
  const bordered = bw.some(Boolean), tol = bordered ? 2 : 3;
  const bad = [];
  let dx = g.left - g.right; const dy = g.top - g.bottom;
  // centred words on several lines: each line is centred by itself, so the block is off when its
  // lines are, as a rule (the middle one of them), not when its widest two end in different letters:
  // a line that ends in a comma, or begins with a j, has its ink up to 4 px to one side (Mono's comma
  // 7 px), and the widest line on the left need not be the widest on the right (27 Dec 2026)
  if (it.kind === 'centred words') {
    const lines = []; let cur = null;
    for (let y = 0; y < H; y++) {
      let a = -1, b = -1;
      if (rows[y]) for (let x = 0; x < W; x++) if (lab[y * W + x] === 2) { if (a < 0) a = x; b = x; }
      if (a < 0) { if (cur) lines.push(cur); cur = null; continue; }
      if (!cur) cur = { l: a, r: b, n: 0 };
      cur.l = Math.min(cur.l, a); cur.r = Math.max(cur.r, b); cur.n++;
    }
    if (cur) lines.push(cur);
    const tall = lines.map((l) => l.n).sort((a, b) => a - b)[lines.length >> 1] || 0;
    const each = lines.filter((l) => l.n >= 0.4 * tall).map((l) => (l.l - iL) - (iR - l.r)).sort((a, b) => a - b);
    if (each.length > 1) dx = each.length % 2 ? each[each.length >> 1] : (each[each.length / 2 - 1] + each[each.length / 2]) / 2;
    // (two lines of three end in a full stop or a comma: the one that ends in a letter says where the block
    // stands. Such a sign only ever leaves room on the right: 30 Dec 2026, Cooking's empty page in Mono)
    if (each.length > 2 && dx < 0 && each[each.length - 1] <= 2 && each[each.length - 1] >= -2) dx = each[each.length - 1];
  }
  // text beside an icon: the pair is centred across, not the text alone
  const mode = it.over ? 'x' : it.ic && !it.icon ? 'y' : it.mode;
  // text across: the letters' own side spacing differs (a P against an r),
  // so only a plain miss counts
  const tolX = it.text ? Math.max(tol, 4) : tol;
  if (mode === 'xy' || mode === 'x') if (Math.abs(dx) >= tolX) bad.push(`left ${g.left} vs right ${g.right}`);
  // text up and down: round letters overshoot, the canvas smooths a little
  // differently from the page: up to ±1.5 px of noise, so 4 px is a miss
  const tolY = it.text ? Math.max(tol, 4) : tol;
  if (mode !== 'x') if (Math.abs(dy) >= tolY) bad.push(`top ${g.top} vs bottom ${g.bottom}`);
  if (it.end) {
    let light = 0;
    for (let x = R + 1; x < Math.round(it.end * k) && x < P.w; x++) if ((P.g[((T + B) >> 1) * P.w + x] < 128) !== fillDark) light++;
    if (light) bad.push(`gaps: ${light} px of another colour between the last tab and its frame`);
  }
  if (it.mode === 'switch') {
    const side = it.on ? g.right : g.left;
    if (Math.abs(side - g.top) >= tol) bad.push(`knob side ${side} vs top ${g.top}`);
  }
  // A tile's word by itself. Its pictogram is centred on its own, and the two together hid a word
  // that stood a pixel to one side (the Companion's "Wash": 59 left, 57 right on the Kindle's own
  // picture, 28 Dec 2026, while the page's own reckoning said it was in the middle). The word is
  // the last band of ink; 2 px of difference is one whole pixel out. A word too long for its tile
  // begins at the tile's edge and is not judged.
  if (it.kind === 'quick tile') {
    let a = -1, b = -1, y = H - 1;
    while (y >= 0 && !rows[y]) y--;
    for (; y >= 0 && rows[y]; y--) for (let x = 0; x < W; x++) if (lab[y * W + x] === 2) { if (a < 0 || x < a) a = x; if (x > b) b = x; }
    if (a >= 0 && y > 0) {
      const l = a - iL, r = iR - b;
      if (Math.min(l, r) >= 0.07 * W && Math.abs(l - r) >= 2) bad.push(`its word: left ${l} vs right ${r}`);
    }
  }
  return { it, g, bad, box: [L, T, W, H], content: [cr - cl + 1, cb - ct + 1] };
}

const [png, boxes] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const all = process.argv.includes('--all');
if (!png || !boxes) { console.error('usage: node tools/pixel-audit.js picture.png boxes.json [--all]'); process.exit(2); }
const P = readPng(png);
let J = JSON.parse(fs.readFileSync(boxes, 'utf8'));
if (typeof J === 'string') J = JSON.parse(J); // the lab returns the JSON as a string
const k = P.w / J.w;
// a button's icon is a control of its own: centred up and down in the button
const items = [];
for (const it of J.items) {
  items.push(it);
  if (it.ic) items.push(Object.assign({}, it, { kind: it.kind + ' icon', mode: 'y', text: false, cap: 0, icon: true }));
}
const res = items.map(it => audit(P, it, k)).filter(Boolean);
// an icon over its words: as far from the top as the words' baseline is from
// the bottom (each icon fills its square a little differently: 8 px). A sign
// much shorter than its square (an arrow up beside an arrow left: 19 px of 59
// against 39, on the Kindle, 27 Dec 2026) counts from where a whole one would
// begin: the signs of a row stand alike by their squares, not by their ink.
res.forEach((r, i) => {
  const n = res[i + 1];
  // an icon beside its words, in the middle of a button: the two together. Each alone passed while
  // the words were wider than the button's room and ran out at the right (57 left, 39 right of
  // "All about your computer" in a dialog at 140 %, out of the dialog altogether in Mono: found by
  // eye, 29 Dec 2026). An icon fills its square a little less than words fill theirs: 6 at most.
  if (r.it.kind === 'button' && !r.it.over && !r.it.icon && r.g && n && n.g && n.it.icon && n.it.label === r.it.label && n.g.left < r.g.left) {
    const d = n.g.left - r.g.right;
    if (Math.abs(d) >= 11) r.bad.push(`icon and words: left ${n.g.left} vs right ${r.g.right}`);
  }
  if (!(r.it.over && !r.it.icon && r.g && n && n.g && n.it.icon && n.it.label === r.it.label)) return;
  const whole = n.it.ic.h * k * 20 / 24, top = n.g.top - Math.max(0, Math.round((whole - n.content[1]) / 2));
  if (Math.abs(top - r.g.bottom) >= 8) r.bad.push(`icon ${n.g.top} from the top${top !== n.g.top ? ' (' + top + ' by its square)' : ''} vs words ${r.g.bottom} from the bottom`);
});
let off = 0;
const kinds = {};
for (const r of res) {
  const key = r.it.kind; kinds[key] = kinds[key] || { n: 0, off: 0 }; kinds[key].n++;
  if (r.none) { if (all) console.log(`  ${key} "${r.it.label}": no content found`); continue; }
  if (r.bad.length) { off++; kinds[key].off++; }
  if (r.bad.length || all) console.log(`${r.bad.length ? 'OFF' : 'ok '} ${key} "${r.it.label}"${r.it.on ? ' (on)' : ''} at ${r.box[0]},${r.box[1]} ${r.box[2]}x${r.box[3]}: content ${r.content.join('x')}, gaps L${r.g.left} R${r.g.right} T${r.g.top} B${r.g.bottom}${r.bad.length ? '  <- ' + r.bad.join('; ') : ''}`);
}
console.log(`\n${res.length} controls, ${off} off centre (scale ${k.toFixed(3)}): ` + Object.keys(kinds).map(x => `${x} ${kinds[x].n - kinds[x].off}/${kinds[x].n}`).join(', '));
process.exit(off ? 1 : 0);
